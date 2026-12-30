import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { unpack } from './index-file.js';
import { Actor, log } from 'apify';
import { matches, matchesText, plain, rank, bestFirst } from './match.js';
import { KINDS, LEVELS, enrich } from './facts.js';
import { READ, UNDATED, ownSite, parseCompany } from './sources.js';

await Actor.init();
const input = (await Actor.getInput()) ?? {};
const list = (x) => [...new Set((x ?? []).map((s) => String(s).trim()).filter(Boolean))];
const words = (x) => list((x ?? []).flatMap((s) => String(s).split(/[,;\n]/))); // "sales, marketing" in one line are two
// "full time" and "Full-time" are the same choice; an unknown one stops the run instead of finding nothing.
const choice = (x, all) => list(x).map((s) => { const k = (y) => plain(y).replace(/[^a-z]/g, ''); const c = all.find((a) => k(a) === k(s)); if (!c) wrong.push(`"${s}" is not one of: ${all.join(', ')}`); return c; }).filter(Boolean);
const wrong = [];
const { maxResults = 100, maxCompanies = 500, postedWithinDays = 0, onlyNew = false, includeDescription = true } = input;
const f = {
    titles: words(input.jobTitles), exclude: words(input.excludeTitles), departments: words(input.departments), locations: list(input.locations), notIn: list(input.excludeLocations), workplace: choice(input.workplaceTypes, ['Remote', 'Hybrid', 'On-site']), kinds: choice(input.employmentTypes, KINDS), levels: choice(input.experienceLevels, LEVELS), withSalary: input.onlyWithSalary ?? false, keywords: words(input.keywords), minSalary: input.minSalary ?? 0,
    since: postedWithinDays > 0 ? new Date(Date.now() - postedWithinDays * 864e5).toISOString().slice(0, 10) : null,
};
const systems = choice(input.jobBoards, Object.keys(READ));
if (wrong.length) await Actor.fail(`Please check your input: ${wrong.join('; ')}`);
const sleep = (ms) => new Promise((s) => setTimeout(s, ms));
// Reads per API: Greenhouse and Lever ask for a slow pace, so we keep to it.
const PACE = { greenhouse: { gap: 450, at: 3 }, lever: { gap: 1100, at: 1 }, ashby: { gap: 0, at: 4 }, recruitee: { gap: 250, at: 3 }, workable: { gap: 1000, at: 2 }, personio: { gap: 400, at: 3 }, pinpoint: { gap: 300, at: 2 }, teamtailor: { gap: 250, at: 3 }, bamboohr: { gap: 200, at: 4 }, jazzhr: { gap: 250, at: 4 }, gem: { gap: 250, at: 3 } };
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
            if (r.redirected && /^https:\/\/(www\.bamboohr\.com|[^/]+\.bamboohr\.com\/(login|settings\/account\/expired)\.php)/.test(r.url)) { await r.body?.cancel(); return null; } // closed account, or its job page is switched off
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
const known = Object.keys(READ).filter((a) => existsSync(indexFile(a))).flatMap((a) => rank(unpack(readFileSync(indexFile(a))), a, f)).sort((a, b) => b.score - a.score);
let boards; const unknown = []; const companies = list(input.companies);
// One big employer would fill a whole search, so there is a limit unless the buyer names companies or sets it.
const maxPerCompany = input.maxPerCompany ?? (companies.length ? 0 : 25);
if (companies.length) {
    boards = [];
    const ask = async (u) => { try { const r = await fetch(u, { headers: { 'User-Agent': 'Mozilla/5.0 (compatible; CareerSiteJobs/1.0)' }, signal: AbortSignal.timeout(15000) }); if (r.ok) return await r.text(); await r.body?.cancel(); } catch { /* no such site */ } return null; };
    // A pasted link of a company in the list: its real name is known.
    const nameOf = new Map(known.map((b) => [`${b.ats}/${b.slug}`.toLowerCase(), b]));
    // Pasted Teamtailor links: respect robots.txt, as the company list does.
    const open = async (b) => b.ats !== 'teamtailor' || known.includes(b) || !/search=no/i.test(await ask(`https://${b.slug}.teamtailor.com/robots.txt`) ?? '');
    const find = async (s) => { const o = await ownSite(s, ask); if (o) return o.optedOut ? [] : [o]; const l = parseCompany(s, known).map((b) => nameOf.get(`${b.ats}/${b.slug}`.toLowerCase()) ?? b); const ok = await Promise.all(l.map(open)); return l.filter((_, i) => ok[i]); };
    const looked = new Map(); const todo = [...companies]; // side by side: every own address is a few requests
    await Promise.all(Array.from({ length: 8 }, async () => { while (todo.length) { const c = todo.shift(); looked.set(c, [await Promise.all(c.split(/[,;\n]+/).map((s) => s.trim()).filter(Boolean).map(find)), await find(c)]); } }));
    for (const c of companies) {
        const names = c.split(/[,;\n]+/).map((s) => s.trim()).filter(Boolean); const [parts, whole] = looked.get(c);
        // A pasted list when every part is known or an address, so one unknown company does not lose the others; "Acme, Inc." stays one name.
        const many = names.length > 1 && parts.some((p) => p.length) && parts.every((p, i) => p.length || /^\S+\.[a-z]{2,}(\/\S*)?$/i.test(names[i]));
        for (const [name, b] of many ? names.map((n, i) => [n, parts[i]]) : [[c, whole]]) {
            if (b.length) boards.push(...b); else unknown.push({ company: name, error: 'Not in the company list. Paste the link of its job board instead (Greenhouse, Lever, Ashby, Recruitee, Workable, Personio, Teamtailor, BambooHR, Pinpoint, JazzHR or Gem).' });
        }
    }
    boards = [...new Map(boards.map((b) => [`${b.ats}/${b.slug}`, b])).values()];
} else {
    const no = new Set(words(input.excludeCompanies).flatMap((c) => parseCompany(c, known).map((b) => `${b.ats}/${b.slug}`)));
    // Systems without any dates can give nothing when a date is asked: reading them would cost the buyer time and money.
    boards = known.filter((b) => !no.has(`${b.ats}/${b.slug}`) && (!systems.length || systems.includes(b.ats)) && !(f.since && UNDATED.includes(b.ats))).slice(0, maxCompanies);
    if (!boards.length && f.since && systems.length && systems.every((a) => UNDATED.includes(a))) await Actor.fail('Pinpoint and JazzHR job boards give no posting dates. Leave "Posted within the last days" empty to search them.');
}

// Memory for "only new": one list of delivered job ids per search.
const store = onlyNew ? await Actor.openKeyValueStore('career-site-jobs-seen') : null;
const key = createHash('sha256').update(JSON.stringify([f.titles, f.exclude, f.locations, f.notIn, f.workplace, f.kinds, f.levels, f.withSalary, companies, f.keywords, f.minSalary, f.departments].map((x) => (Array.isArray(x) ? x.map(plain).sort() : x)))).digest('hex').slice(0, 40);
const seen = new Set(store ? (await store.getValue(key)) ?? [] : []);
const dup = new Set();
const needText = f.keywords.length || f.minSalary || f.workplace.length || f.kinds.length || f.levels.length || f.withSalary;
// Apify can move a run to another server: it then starts again with the same dataset. Rows already there were paid, so they are not sold twice.
const before = (await (await Actor.openDataset()).getData({ fields: ['id', 'company', 'error'] })).items;
const gave = new Set(before.filter((r) => r.id).map((r) => r.id)); const told = new Set(before.filter((r) => r.error).map((r) => r.company));
const free = async (row) => { if (!told.has(row.company)) { told.add(row.company); await Actor.pushData(row); } };
for (const id of gave) seen.add(id);
found = gave.size; stop = found >= maxResults;
unpaid = -100 * Actor.getChargingManager().getChargedEventCount('companies-searched'); // these are read again, but not charged again
// Saved during the run too: a run that is aborted or times out has delivered rows that must not come again.
const remember = async () => { if (store) await store.setValue(key, [...seen].slice(-100000)); };
Actor.on('persistState', remember); Actor.on('aborting', remember);
for (const row of unknown) await free(row);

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
        if (companies.length) await free({ company: b.name ?? b.slug, error: `Job board could not be read (${e.message}). Try again later.` });
        return;
    }
    if (stop) return;
    read++; unpaid++;
    if (!jobs) { if (companies.length) await free({ company: b.name ?? b.slug, error: 'This job board does not exist (any more).' }); return; }
    if (gave.size && jobs.some((x) => gave.has(x.id))) return; // a board is delivered in one push
    const hits = [];
    for (const j of bestFirst(jobs.filter((x) => x.title && !seen.has(x.id) && !dup.has(x.id) && matches(x, f)))) {
        if (dup.has(j.id)) continue;
        if (j.late || needText) {
            if (stop) return;
            let m; try { m = enrich(j, await j.more()); } catch (e) { log.debug(`${j.id}: ${e.message}`); continue; } // unread jobs are not sold
            if (f.since && !((m.postedAt ?? j.postedAt) >= f.since)) continue;
            if (!matchesText(j, m, f)) continue;
            j.more = () => m; j.done = true; if (j.late) j.company = b.name ?? j.company;
        }
        if (b.name && ['ashby', 'lever', 'pinpoint', 'gem'].includes(b.ats)) j.company = b.name; // their APIs give no name
        dup.add(j.id); hits.push(j);
        if (hits.length >= maxResults - found || (maxPerCompany && hits.length >= maxPerCompany)) break;
    }
    if (stop) return;
    const take = hits.slice(0, Math.max(0, maxResults - found));
    if (!take.length) return;
    found += take.length; // reserve before waiting, other readers run at the same time
    if (found >= maxResults) stop = true;
    const now = new Date().toISOString();
    const res = await pushPaid(take.map(({ more, late, done, ...j }) => { const { description, ...m } = done ? more() : enrich(j, more()); return { ...j, ...m, ...(includeDescription ? { description } : {}), source: b.ats, retrievedAt: now }; })).catch((e) => { found -= take.length; throw e; });
    // Without a price (first test run, own use) nothing is charged but every row is delivered.
    const n = limit || Actor.getChargingManager().getPricingInfo().isPayPerEvent ? Math.min(take.length, res?.chargedCount ?? take.length) : take.length;
    found -= take.length - n;
    for (const j of take.slice(0, n)) seen.add(j.id);
    if (res?.eventChargeLimitReached) limit = stop = true;
}
const total = boards.length; let error;
await Promise.all(Object.entries(PACE).flatMap(([ats, p]) => {
    const q = boards.filter((b) => b.ats === ats);
    return Array.from({ length: p.at }, async () => {
        while (q.length && !stop) { await one(q.shift()); if (!stop) await charge(false); if (read % 25 === 0) await Actor.setStatusMessage(`${found} jobs found, ${read} of ${total} companies searched`); }
    });
})).catch((e) => { error = e; stop = true; });
await line; // a row that is being delivered must be remembered too
if (!limit && !error) await charge(true);
await remember();
if (error) await Actor.fail(`${error.message}. ${found} jobs were delivered before this.`);
await Actor.exit(`${found} jobs found, ${read} companies searched${failed ? `, ${failed} could not be read` : ''}${limit ? '. Stopped at your maximum cost per run' : ''}.`);
