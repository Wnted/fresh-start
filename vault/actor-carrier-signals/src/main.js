import { Actor, log } from 'apify';
import { T, AUTH_SIGNALS, states, places, names, period, ymd, changed, dot, docket, chunk, renewalDays, currentPolicy, isCovered, stillTrue, passes, pageStatus, mayPass, toLead } from './lib.js';

await Actor.init();
const i = (await Actor.getInput()) ?? {};
const { signals = ['new_authority'], renewalFromDays = 30, renewalToDays = 45, maxResults = 100, onlyNew = false, appToken } = i;
const st = states(i.states); const f = { ...i, states: st.ok, places: places(i.places), names: names(i.nameContains) };
// Without this a typing error would give leads from every state, or none.
if (st.bad.length) await Actor.exit(`Unknown state: ${st.bad.join(', ')}. Use two-letter codes, for example TX.`, { exitCode: 1 });
const { back, min, error: badPeriod } = period(new Date(), i);
if (badPeriod) await Actor.exit(badPeriod, { exitCode: 1 });
if (renewalToDays < renewalFromDays) await Actor.exit('renewalToDays must be equal to or greater than renewalFromDays.', { exitCode: 1 });

const now = new Date(); const today = ymd(now);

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
const PAGE = 5000;
async function* events(signal) {
    for (let o = 0; ; o += PAGE) {
        let rows;
        if (signal === 'insurance_renewal') {
            const days = [...renewalDays(now, renewalFromDays, renewalToDays).keys()];
            rows = await soql(T.insur, `SELECT docket_number,usdot_number,policy_no,effective_date WHERE ins_form_code in('BMC-91','BMC-91X') AND effective_date<='${today}' AND (${days.map((d) => `effective_date like '%${d}'`).join(' OR ')}) ORDER BY effective_date DESC,usdot_number,policy_no LIMIT ${PAGE} OFFSET ${o}`);
        } else {
            rows = await soql(T.hist, `SELECT docket_number,usdot_number,op_auth_type,op_auth_status,reason,status_change_date WHERE ${AUTH_SIGNALS[signal].where} AND ${changed(now, back, min)} ORDER BY status_change_date DESC,usdot_number,docket_number,op_auth_type LIMIT ${PAGE} OFFSET ${o}`);
        }
        yield* chunk(rows, 300);
        if (rows.length < PAGE) return;
    }
}
// The census has the address, fleet and contact data, so carriers outside the buyer's filters are dropped before the other two tables are asked.
async function* candidates(signal) {
    let hold = []; const cen = new Map();
    for await (const batch of events(signal)) {
        const ids = [...new Set(batch.map((e) => dot(e.usdot_number)).filter((d) => /^\d+$/.test(d)))];
        if (!ids.length) continue;
        const found = group(await soql(T.census, `SELECT * WHERE dot_number in(${ids.map((d) => `'${d}'`).join(',')}) LIMIT 1000`), 'dot_number');
        for (const e of batch) {
            const d = dot(e.usdot_number); const c = found.get(d)?.[0];
            if (!/^\d+$/.test(d) || done.has(`${signal}:${d}`) || !mayPass(e, c, f)) continue;
            hold.push(e); cen.set(d, c);
        }
        while (hold.length >= 150) yield [hold.splice(0, 150), cen];
        if (!hold.length) cen.clear();
    }
    if (hold.length) yield [hold, cen];
}
const group = (rows, k) => Map.groupBy(rows, (r) => dot(r[k]));

let seenStore; let seen = new Set();
if (onlyNew) {
    seenStore = await Actor.openKeyValueStore('carrier-signals-seen');
    seen = new Set((await seenStore.getValue('SEEN')) ?? []);
}
const done = new Set(); let count = 0; let limit = false;
// Apify can move a run to another server: it then starts again with the same dataset. Rows already there were paid, so they are not sold twice.
for (const r of (await (await Actor.openDataset()).getData({ fields: ['signal', 'usdotNumber', 'signalDate'] })).items) {
    count++; done.add(`${r.signal}:${r.usdotNumber}`); seen.add(`${r.signal}:${r.usdotNumber}:${r.signalDate}`);
}
// Saved during the run too: a run that is aborted or times out has delivered leads that must not come again.
const remember = async () => { if (seenStore) await seenStore.setValue('SEEN', [...seen].slice(-300000)); };
Actor.on('persistState', remember); Actor.on('aborting', remember);

// Most carriers whose insurance lapsed in the last days are already inactive on FMCSA's own page, while the census still calls them active.
let pageFails = 0;
async function live(lead) {
    if (lead.signal !== 'insurance_suspended' || pageFails >= 6) return lead;
    for (let k = 0; k < 2; k++) {
        try {
            const r = await fetch(lead.source, { signal: AbortSignal.timeout(12000) });
            const s = r.ok ? pageStatus(await r.text()) : null;
            if (s) { pageFails = 0; return { ...lead, usdotStatus: s }; }
        } catch { /* tried again below */ }
        await new Promise((s) => setTimeout(s, 800));
    }
    if (++pageFails === 6) log.warning('The FMCSA company page does not answer. The USDOT status now comes from the census, which can be some days old.');
    return lead;
}

async function run(signal) {
    const days = signal === 'insurance_renewal' ? renewalDays(now, renewalFromDays, renewalToDays) : null;
    for await (const [batch, cen] of candidates(signal)) {
        const ids = [...new Set(batch.map((e) => dot(e.usdot_number)))];
        const list = ids.map((d) => `'${d}'`).join(',');
        const [car, ins] = (await Promise.all([
            soql(T.carrier, `SELECT * WHERE usdot_number in(${list}) LIMIT 5000`),
            soql(T.insur, `SELECT * WHERE usdot_number in(${list}) LIMIT 10000`),
        ])).map((r) => group(r, 'usdot_number'));
        const ready = [];
        for (const e of batch) {
            const d = dot(e.usdot_number); const cs = car.get(d) ?? [];
            const policy = currentPolicy(ins.get(d) ?? [], today);
            let renews = null; let carrier;
            if (days) {
                carrier = cs.find((c) => c.op_auth_status === 'Active');
                if (!carrier || !policy || policy.policy_no !== e.policy_no || policy.effective_date !== e.effective_date) continue;
                renews = days.get(e.effective_date.slice(4));
                if (e.effective_date.slice(0, 4) >= renews.slice(0, 4)) continue;
            } else {
                if (!stillTrue(e, cs, AUTH_SIGNALS[signal].status)) continue;
                carrier = cs.find((c) => docket(c.docket_number) === docket(e.docket_number) && c.op_auth_type === e.op_auth_type);
                if (signal === 'insurance_suspended' && isCovered(ins.get(d) ?? [], Number(carrier.min_cov_amount) || 0, today)) continue;
            }
            const lead = toLead(signal, e, carrier, cen.get(d), policy, renews, today);
            const key = `${signal}:${d}`;
            const seenKey = `${key}:${lead.signalDate}`;
            if (done.has(key) || seen.has(seenKey) || !passes(lead, f)) continue;
            done.add(key); ready.push([lead, seenKey]);
        }
        for (const four of chunk(ready, 4)) for (const [lead, seenKey] of await Promise.all(four.map(async ([l, k]) => [await live(l), k]))) {
            if (['Inactive', 'Out of service'].includes(lead.usdotStatus) && !f.includeInactive) continue;
            const r = await Actor.pushData(lead, 'lead');
            // Not delivered because the buyer's limit was already reached: do not remember it, so it comes next time.
            if (r?.eventChargeLimitReached && r.chargedCount === 0) { limit = true; return; }
            count++; seen.add(seenKey);
            if (r?.eventChargeLimitReached) { limit = true; log.info('Your maximum cost per run was reached.'); }
            if (limit || count >= maxResults) return;
        }
        await Actor.setStatusMessage(`${count} leads found`);
    }
}
let error;
try {
    for (const s of [...new Set(signals)]) { if (limit || count >= maxResults) break; log.info(`Checking ${s}`); await run(s); }
} catch (e) { error = e; }
// Saved even after an error: these leads were delivered and must not be charged again next time.
await remember();
if (error) await Actor.fail(`${error.message}. ${count} leads were delivered before this.`);
await Actor.exit(count || limit ? `${count} leads delivered.${limit ? ' Stopped at your maximum cost per run.' : ''}` : 'No carriers matched. Try more days, more states or fewer filters.');
