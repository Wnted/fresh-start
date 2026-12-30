import { Actor, log } from 'apify';
import { T, ymd, dot, docket, chunk } from './lib.js';
import { parseId, split, report, snapshot, diff } from './check.js';

await Actor.init();
const { carriers: raw = [], onlyChanges = false, appToken } = (await Actor.getInput()) ?? {};
const today = ymd(new Date());

async function soql(id, query) {
    let last;
    for (let k = 0; k < 12; k++) {
        try {
            const r = await fetch(`https://data.transportation.gov/resource/${id}.json?$query=${encodeURIComponent(query)}`, {
                headers: appToken ? { 'X-App-Token': appToken } : {}, signal: AbortSignal.timeout(k < 2 ? 25000 : 60000) });
            if (r.ok) return await r.json();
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
if (!inputs.length) await Actor.exit('Add at least one USDOT or MC number.', { exitCode: 1 });
const store = onlyChanges ? await Actor.openKeyValueStore('carrier-check-last') : null;
let checked = 0; let changed = 0; let missing = 0; let same = 0; let limit = false; const done = new Set();
// Apify can move a run to another server: it then starts again with the same dataset. Rows already there were paid, so they are not sold twice.
// Carriers without a change give no row, so they are kept in a list.
const kv = await Actor.openKeyValueStore(); const unchanged = (await kv.getValue('UNCHANGED')) ?? [];
const rows = (await (await Actor.openDataset()).getData({ fields: ['input', 'usdotNumber', 'error'] })).items;
const delivered = new Set(rows.filter((r) => !r.error).map((r) => String(r.usdotNumber))); const ready = new Set([...unchanged, ...delivered]); const told = new Set(rows.filter((r) => r.error).map((r) => r.input));
changed = rows.length - told.size; checked = changed + unchanged.length; missing = told.size;
const miss = async (input, error) => { if (!told.has(input)) { missing++; await Actor.pushData({ input, found: false, error }); } };

async function batchRun(batch) {
    const mcs = batch.filter((x) => x.id.docket).map((x) => x.id.docket);
    if (mcs.length) {
        const rows = await soql(T.carrier, `SELECT docket_number,usdot_number WHERE docket_number in(${inn(mcs.flatMap((m) => [m, `${m.slice(0, 2)}-${m.slice(2)}`]))}) LIMIT 5000`);
        const map = new Map(rows.map((r) => [docket(r.docket_number), dot(r.usdot_number)]));
        for (const x of batch) if (x.id.docket) x.id.dot = map.get(x.id.docket);
    }
    const ids = [...new Set(batch.map((x) => x.id.dot).filter(Boolean))];
    const [car, cen, ins] = ids.length ? (await Promise.all([
        soql(T.carrier, `SELECT * WHERE usdot_number in(${inn(ids)}) LIMIT 5000`),
        soql(T.census, `SELECT * WHERE dot_number in(${inn(ids)}) LIMIT 1000`),
        soql(T.insur, `SELECT * WHERE usdot_number in(${inn(ids)}) LIMIT 10000`),
    ])).map((r, n) => group(r, n === 1 ? 'dot_number' : 'usdot_number')) : [new Map(), new Map(), new Map()];
    for (const { text, id } of batch) {
        const d = id.dot;
        if (!d || (!car.has(d) && !cen.has(d))) { await miss(text, 'No such number in the FMCSA files.'); continue; }
        if (done.has(d)) { same++; log.info(`${text} is the same carrier as an earlier number (USDOT ${d}): reported once.`); continue; }
        done.add(d);
        const r = report(text, d, car.get(d) ?? [], cen.get(d)?.[0], ins.get(d) ?? [], today);
        // The run may have stopped between the paid row and its memory: without this the same change would be sold again next time.
        if (ready.has(d)) { if (store && delivered.has(d)) await store.setValue(`DOT-${d}`, snapshot(r)); continue; }
        const old = store ? await store.getValue(`DOT-${d}`) : null;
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
for (const x of inputs.filter((y) => !y.id)) await miss(x.text, 'Not a USDOT, MC, FF or MX number.');
try {
    for (const b of chunk(inputs.filter((x) => x.id), 150)) { await batchRun(b); if (limit) break; await Actor.setStatusMessage(`${checked} of ${inputs.length} carriers checked`); }
} catch (e) { log.error(e.message); await Actor.fail(`${e.message}. ${checked} carriers were checked before this.`); }
await Actor.exit(`${checked} carriers checked${store ? `, ${changed} new or changed` : ''}${same ? `, ${same} numbers belong to a carrier already in the list` : ''}${missing ? `, ${missing} not found` : ''}${limit ? '. Stopped at your maximum cost per run' : ''}.`);
