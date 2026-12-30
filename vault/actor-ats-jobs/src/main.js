import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { brotliDecompressSync } from 'node:zlib';
import { Actor, log } from 'apify';
import { matches, matchesText, plain, rank, bestFirst } from './match.js';
import { READ, parseCompany } from './sources.js';

await Actor.init();
const input = (await Actor.getInput()) ?? {};
const list = (x) => [...new Set((x ?? []).map((s) => String(s).trim()).filter(Boolean))];
const { maxResults = 100, maxCompanies = 500, postedWithinDays = 0, remoteOnly = false, onlyNew = false, includeDescription = true } = input;
const f = {
    titles: list(input.jobTitles), exclude: list(input.excludeTitles), locations: list(input.locations), remoteOnly, keywords: list(input.keywords), minSalary: input.minSalary ?? 0,
    since: postedWithinDays > 0 ? new Date(Date.now() - postedWithinDays * 864e5).toISOString().slice(0, 10) : null,
};
const sleep = (ms) => new Promise((s) => setTimeout(s, ms));
// Reads per API: Greenhouse and Lever ask for a slow pace, so we keep to it.
const PACE = { greenhouse: { gap: 450, at: 3 }, lever: { gap: 1100, at: 1 }, ashby: { gap: 0, at: 4 }, recruitee: { gap: 250, at: 3 }, workable: { gap: 1000, at: 2 }, personio: { gap: 400, at: 3 }, pinpoint: { gap: 300, at: 2 }, teamtailor: { gap: 250, at: 3 }, bamboohr: { gap: 200, at: 4 } };
const next = {};
// A system that keeps answering 429 is read slower, and after 6 refusals in a row its other boards are skipped, so one busy system cannot hold up the run.
const refused = {}; const busy = new Set();
async function get(url, ats, asText) {
    let last;
    for (let k = 0; k < 4 && !stop && !busy.has(ats); k++) {
        const at = Math.max(Date.now(), next[ats] ?? 0); next[ats] = at + PACE[ats].gap;
        await sleep(Math.max(0, at - Date.now()));
        if (stop || busy.has(ats)) break;
        try {
            const r = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0 (compatible; CareerSiteJobs/1.0)', Accept: asText ? '*/*' : 'application/json' }, signal: AbortSignal.timeout(45000) });
            if (r.status !== 429) refused[ats] = 0;
            if (r.redirected && new URL(r.url).hostname === 'www.bamboohr.com') { await r.body?.cancel(); return null; } // closed account
            if (r.ok) return await (asText ? r.text() : r.json());
            await r.body?.cancel();
            if (r.status === 404) return null;
            last = `HTTP ${r.status}`;
            if (r.status === 429) {
                refused[ats] = (refused[ats] ?? 0) + 1; PACE[ats].gap = Math.min(4000, PACE[ats].gap * 1.5);
                next[ats] = Math.max(next[ats], Date.now() + 5000 * 2 ** Math.min(k, 2));
                if (refused[ats] >= 6) busy.add(ats);
            }
            else if (r.status < 500) break;
        } catch (e) { last = e.message; }
        await sleep(1000 * 2 ** k);
    }
    throw new Error(busy.has(ats) ? 'the job board system is busy' : last ?? 'stopped');
}

let stop = false; let limit = false; let found = 0; let read = 0; let failed = 0; let unpaid = 0;
const indexFile = (a) => new URL(`./index-${a}.json.br`, import.meta.url);
const known = Object.keys(READ).filter((a) => existsSync(indexFile(a))).flatMap((a) => rank(JSON.parse(brotliDecompressSync(readFileSync(indexFile(a)))), a, f)).sort((a, b) => b.score - a.score);
let boards; const companies = list(input.companies);
// One big employer would fill a whole search, so there is a limit unless the buyer names companies or sets it.
const maxPerCompany = input.maxPerCompany ?? (companies.length ? 0 : 25);
if (companies.length) {
    boards = [];
    for (const c of companies) {
        const b = parseCompany(c, known);
        if (b.length) boards.push(...b); else await Actor.pushData({ company: c, error: 'Not in the company list. Paste the link of its job board instead (Greenhouse, Lever, Ashby, Recruitee, Workable, Personio, Teamtailor, BambooHR or Pinpoint).' });
    }
    boards = [...new Map(boards.map((b) => [`${b.ats}/${b.slug}`, b])).values()];
} else boards = known.slice(0, maxCompanies);

// Memory for "only new": one list of delivered job ids per search.
const store = onlyNew ? await Actor.openKeyValueStore('career-site-jobs-seen') : null;
const key = createHash('sha256').update(JSON.stringify([f.titles, f.exclude, f.locations, remoteOnly, companies, f.keywords, f.minSalary].map((x) => (Array.isArray(x) ? x.map(plain).sort() : x)))).digest('hex').slice(0, 40);
const seen = new Set(store ? (await store.getValue(key)) ?? [] : []);
const dup = new Set();

// Paid rows go out one push at a time: the SDK trims a push to the buyer's budget before it charges, so pushes at the same moment would hand out unpaid rows.
let line = Promise.resolve();
const pushPaid = (rows) => { const r = line.then(() => (limit ? { chargedCount: 0, eventChargeLimitReached: true } : Actor.pushData(rows, 'job'))); line = r.catch(() => {}); return r; };

async function charge(force) {
    while (unpaid >= 100 || (force && unpaid > 0)) {
        unpaid = Math.max(0, unpaid - 100);
        const r = await Actor.charge({ eventName: 'companies-searched' });
        if (r?.eventChargeLimitReached) { limit = stop = true; }
    }
}
async function one(b) {
    let jobs;
    if (busy.has(b.ats) && !companies.length) { failed++; return; }
    try { jobs = await READ[b.ats](b.slug, (u, asText) => get(u, b.ats, asText), b.eu); } catch (e) {
        if (stop) return;
        failed++; log.debug(`${b.ats}/${b.slug}: ${e.message}`);
        if (companies.length) await Actor.pushData({ company: b.name ?? b.slug, error: `Job board could not be read (${e.message}). Try again later.` });
        return;
    }
    if (stop) return;
    read++; unpaid++;
    if (!jobs) { if (companies.length) await Actor.pushData({ company: b.name ?? b.slug, error: 'This job board does not exist (any more).' }); return; }
    const hits = [];
    for (const j of bestFirst(jobs.filter((x) => x.title && !seen.has(x.id) && !dup.has(x.id) && matches(x, f)))) {
        if (dup.has(j.id)) continue;
        if (j.late || f.keywords.length || f.minSalary) {
            if (stop) return;
            let m; try { m = await j.more(); } catch (e) { log.debug(`${j.id}: ${e.message}`); continue; } // unread jobs are not sold
            if (f.since && !((m.postedAt ?? j.postedAt) >= f.since)) continue;
            if (!matchesText(j, m, f)) continue;
            j.more = () => m; if (j.late) j.company = b.name ?? j.company;
        }
        dup.add(j.id); hits.push(j);
        if (hits.length >= maxResults - found || (maxPerCompany && hits.length >= maxPerCompany)) break;
    }
    if (stop) return;
    const take = hits.slice(0, Math.max(0, maxResults - found));
    if (!take.length) return;
    found += take.length; // reserve before waiting, other readers run at the same time
    if (found >= maxResults) stop = true;
    const now = new Date().toISOString();
    const res = await pushPaid(take.map(({ more, late, ...j }) => { const { description, ...m } = more(); return { ...j, ...m, ...(includeDescription ? { description } : {}), source: b.ats, retrievedAt: now }; }));
    // Without a price (first test run, own use) nothing is charged but every row is delivered.
    const n = limit || Actor.getChargingManager().getPricingInfo().isPayPerEvent ? Math.min(take.length, res?.chargedCount ?? take.length) : take.length;
    found -= take.length - n;
    for (const j of take.slice(0, n)) seen.add(j.id);
    if (res?.eventChargeLimitReached) limit = stop = true;
}
const total = boards.length;
await Promise.all(Object.entries(PACE).flatMap(([ats, p]) => {
    const q = boards.filter((b) => b.ats === ats);
    return Array.from({ length: p.at }, async () => {
        while (q.length && !stop) { await one(q.shift()); if (!stop) await charge(false); if (read % 25 === 0) await Actor.setStatusMessage(`${found} jobs found, ${read} of ${total} companies searched`); }
    });
}));
if (!limit) await charge(true);
if (store) await store.setValue(key, [...seen].slice(-100000));
await Actor.exit(`${found} jobs found, ${read} companies searched${failed ? `, ${failed} could not be read` : ''}${limit ? '. Stopped at your maximum cost per run' : ''}.`);
