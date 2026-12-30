import { Actor, log } from 'apify';
import { T, ymd, dot, docket, chunk, pageStatus } from './lib.js';
import { parseId, split, report, snapshot, diff, parseName, core, pattern, rank, fromRow } from './check.js';

await Actor.init();
const { carriers: raw = [], names = [], matchesPerName = 1, dataset, onlyChanges = false, appToken } = (await Actor.getInput()) ?? {};
const today = ymd(new Date());

async function soql(id, query) {
    let last; let old = 0;
    for (let k = 0; k < 12; k++) {
        try {
            const r = await fetch(`https://data.transportation.gov/resource/${id}.json?$query=${encodeURIComponent(query)}`, {
                headers: appToken ? { 'X-App-Token': appToken } : {}, signal: AbortSignal.timeout(k < 2 ? 25000 : 60000) });
            // For some time after the daily update a part of the answers comes from yesterday's copy, with the wrong status. The service marks them.
            if (r.ok && r.headers.get('x-soda2-data-out-of-date') === 'true' && old < 10) { await r.body?.cancel(); old++; k--; await new Promise((s) => setTimeout(s, 300 + 150 * old)); continue; }
            if (r.ok) { if (old >= 10) log.warning('US DOT still answers with data from before its last update.'); return await r.json(); }
            last = `HTTP ${r.status} ${(await r.text()).slice(0, 200)}`;
            if (r.status < 500 && r.status !== 429) break;
        } catch (e) { last = e.message; }
        log.warning(`US DOT data service is busy, trying again (${last.slice(0, 80)})`);
        await new Promise((s) => setTimeout(s, Math.min(12000, 1000 * 2 ** k) * (0.7 + Math.random() * 0.6)));
    }
    throw new Error(`US DOT data service failed: ${last}`);
}
const inn = (a) => a.map((x) => `'${x}'`).join(',');
const group = (rows, k) => Map.groupBy(rows, (r) => dot(r[k]));

const inputs = [...new Set(raw.flatMap((s) => split(String(s ?? ''))))].map((text) => ({ text, id: parseId(text) }));
const wanted = [...new Map(names.map(parseName).filter((x) => x.text).map((x) => [x.text, x])).values()];
if (dataset) {
    let found = 0; let total = 0; const seen = new Set(inputs.map((x) => x.text));
    try {
        const d = await Actor.openDataset(dataset, { forceCloud: Actor.isAtHome() });
        await d.forEach((row) => { total++; const text = fromRow(row); if (!text) return; found++; if (!seen.has(text)) { seen.add(text); inputs.push({ text, id: parseId(text) }); } });
    } catch (e) { await Actor.exit(`The dataset could not be read. Choose it in the input, so that this Actor may read it (${e.message}).`, { exitCode: 1 }); }
    log.info(`${found} of ${total} dataset rows have a USDOT or MC number.`);
    if (!found && !inputs.length && !wanted.length) await Actor.exit('No row of this dataset has a USDOT or MC number.', { exitCode: 1 });
}
if (!inputs.length && !wanted.length) await Actor.exit('Add at least one USDOT number, MC number, company name or dataset.', { exitCode: 1 });
const store = onlyChanges ? await Actor.openKeyValueStore('carrier-check-last') : null;
let checked = 0; let changed = 0; let missing = 0; let same = 0; let limit = false; const done = new Set();
// Apify can move a run to another server: it then starts again with the same dataset. Rows already there were paid, so they are not sold twice.
// Carriers without a change give no row, so they are kept in a list.
const kv = await Actor.openKeyValueStore(); const unchanged = (await kv.getValue('UNCHANGED')) ?? [];
const rows = (await (await Actor.openDataset()).getData({ fields: ['input', 'usdotNumber', 'error'] })).items;
const delivered = new Set(rows.filter((r) => !r.error).map((r) => String(r.usdotNumber))); const ready = new Set([...unchanged, ...delivered]); const told = new Set(rows.filter((r) => r.error).map((r) => r.input));
changed = rows.length - told.size; checked = changed + unchanged.length; missing = told.size;
const miss = async (input, error) => { if (!told.has(input)) { missing++; await Actor.pushData({ input, found: false, error }); } };

let pageFails = 0;
async function live(d) {
    for (let k = 0; k < 2 && pageFails < 6; k++) {
        try {
            const r = await fetch(`https://safer.fmcsa.dot.gov/query.asp?searchtype=ANY&query_type=queryCarrierSnapshot&query_param=USDOT&query_string=${d}`, { signal: AbortSignal.timeout(12000) });
            if (r.ok) { const s = pageStatus(await r.text()); pageFails = 0; return s; }
        } catch { /* tried again below */ }
        await new Promise((s) => setTimeout(s, 800));
    }
    if (++pageFails === 6) log.warning('The FMCSA company page does not answer. The USDOT status now comes from the census, which can be some days old.');
    return null;
}
/** Four at a time, to be gentle with FMCSA's website. */
async function liveAll(ids) {
    const out = new Map(); const todo = [...ids];
    await Promise.all(Array.from({ length: 4 }, async () => { for (let d; (d = todo.shift());) out.set(d, await live(d)); }));
    return out;
}

async function batchRun(batch) {
    const mcs = batch.filter((x) => x.id.docket).map((x) => x.id.docket);
    if (mcs.length) {
        const rows = await soql(T.carrier, `SELECT docket_number,usdot_number WHERE docket_number in(${inn(mcs.flatMap((m) => [m, `${m.slice(0, 2)}-${m.slice(2)}`]))}) LIMIT 5000`);
        const map = new Map(rows.map((r) => [docket(r.docket_number), dot(r.usdot_number)]));
        for (const x of batch) if (x.id.docket) x.id.dot = map.get(x.id.docket);
    }
    const ids = [...new Set(batch.map((x) => x.id.dot).filter(Boolean))];
    const pages = liveAll(ids);
    const [car, cen, ins] = ids.length ? (await Promise.all([
        soql(T.carrier, `SELECT * WHERE usdot_number in(${inn(ids)}) LIMIT 5000`),
        soql(T.census, `SELECT * WHERE dot_number in(${inn(ids)}) LIMIT 1000`),
        soql(T.insur, `SELECT * WHERE usdot_number in(${inn(ids)}) LIMIT 10000`),
    ])).map((r, n) => group(r, n === 1 ? 'dot_number' : 'usdot_number')) : [new Map(), new Map(), new Map()];
    const status = await pages;
    for (const { text, id, nameMatch = null, totalMatches = null } of batch) {
        const d = id.dot;
        if (!d || (!car.has(d) && !cen.has(d))) { await miss(text, 'No such number in the FMCSA files.'); continue; }
        if (done.has(d)) { same++; log.info(`${text} is the same carrier as an earlier number (USDOT ${d}): reported once.`); continue; }
        done.add(d);
        const old = store ? await store.getValue(`DOT-${d}`) : null;
        const r = { ...report(text, d, car.get(d) ?? [], cen.get(d)?.[0], ins.get(d) ?? [], today, status.get(d), old?.usdotStatus), nameMatch, totalMatches };
        // The run may have stopped between the paid row and its memory: without this the same change would be sold again next time.
        if (ready.has(d)) { if (store && delivered.has(d)) await store.setValue(`DOT-${d}`, snapshot(r)); continue; }
        const changes = diff(old, r);
        let res;
        if (!store || !old || changes.length) { changed++; res = await Actor.pushData({ ...r, changes }, 'carrier-check'); } else res = await Actor.charge({ eventName: 'carrier-unchanged' });
        // Not delivered because the buyer's limit was already reached: keep the old memory so the change is reported next time.
        if (res?.eventChargeLimitReached && res.chargedCount === 0) { limit = true; if (!store || !old || changes.length) changed--; return; }
        checked++;
        if (store && old && !changes.length) { unchanged.push(d); await kv.setValue('UNCHANGED', unchanged); }
        if (store) await store.setValue(`DOT-${d}`, snapshot(r));
        if (res?.eventChargeLimitReached) { limit = true; return; }
    }
}
for (const x of inputs.filter((y) => !y.id)) await miss(x.text, 'Not a USDOT, MC, FF or MX number. Company names go in the field Company names.');
const NAMES_MAX = 50000;
/** Several names share one query: the data service allows only a few requests at a time. */
async function find(group) {
    const where = group.map(({ name, state }) => { const p = pattern(name); return `((legal_name like '${p}' OR dba_name like '${p}')${state ? ` AND phy_state='${state}'` : ''})`; }).join(' OR ');
    const rows = await soql(T.census, `SELECT dot_number,legal_name,dba_name,phy_state,status_code,power_units WHERE ${where} LIMIT ${NAMES_MAX}`);
    if (rows.length === NAMES_MAX) {
        if (group.length > 1) { for (const w of group) await find([w]); return; }
        await miss(group[0].text, 'Too many carriers have a name like this. Write more of the name.'); return;
    }
    for (const { text, name, state } of group) {
        const hits = rank(name, state ? rows.filter((r) => r.phy_state === state) : rows);
        if (!hits.length) await miss(text, `No carrier name in the FMCSA files begins with this${state ? ` in ${state}` : ''}.`);
        for (const h of hits.slice(0, matchesPerName)) inputs.push({ text, id: { dot: h.dot }, nameMatch: h.nameMatch, totalMatches: hits.length });
    }
}
try {
    const short = (w) => core(w.name).join('').length < 3;
    for (const w of wanted.filter(short)) await miss(w.text, 'This name is too short to search for.');
    for (const g of chunk(wanted.filter((w) => !short(w)), 15)) await find(g);
    for (const b of chunk(inputs.filter((x) => x.id), 150)) { await batchRun(b); if (limit) break; await Actor.setStatusMessage(`${checked} of ${inputs.length} carriers checked`); }
} catch (e) { log.error(e.message); await Actor.fail(`${e.message}. ${checked} carriers were checked before this.`); }
await Actor.exit(`${checked} carriers checked${store ? `, ${changed} new or changed` : ''}${same ? `, ${same} numbers belong to a carrier already in the list` : ''}${missing ? `, ${missing} not found` : ''}${limit ? '. Stopped at your maximum cost per run' : ''}.`);
