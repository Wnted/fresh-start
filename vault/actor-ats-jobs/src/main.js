import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { unpack } from './index-file.js';
import { Actor, log } from 'apify';
import { matches, matchesText, places, plain, rank, bestFirst } from './match.js';
import { KINDS, LEVELS, enrich } from './facts.js';
import { READ, UNDATED, boardOfSite, mentions, ownSite, parseCompany, searchSite, siteOf } from './sources.js';
import { label, noHost, shorter, withWww } from './basic.js';
import { careerSite, unpack as gunzip } from './careersite.js';

await Actor.init();
const input = (await Actor.getInput()) ?? {};
const list = (x) => [...new Set((x ?? []).map((s) => String(s).trim()).filter(Boolean))];
const words = (x) => list((x ?? []).flatMap((s) => String(s).split(/[,;\n]/))); // "sales, marketing" in one line are two
// "full time" and "Full-time" are the same choice; an unknown one stops the run instead of finding nothing.
const choice = (x, all) => list(x).map((s) => { const k = (y) => plain(y).replace(/[^a-z]/g, ''); const c = all.find((a) => k(a) === k(s)); if (!c) wrong.push(`"${s}" is not one of: ${all.join(', ')}`); return c; }).filter(Boolean);
const wrong = [];
const { maxResults = 100, maxCompanies = 500, postedWithinDays = 0, onlyNew = false, includeDescription = true, oncePerTitle = false } = input;
const f = {
    titles: words(input.jobTitles), exclude: words(input.excludeTitles), departments: words(input.departments), locations: list(input.locations).flatMap(places), notIn: list(input.excludeLocations).flatMap(places), workplace: choice(input.workplaceTypes, ['Remote', 'Hybrid', 'On-site']), kinds: choice(input.employmentTypes, KINDS), levels: choice(input.experienceLevels, LEVELS), withSalary: input.onlyWithSalary ?? false, keywords: words(input.keywords), minSalary: input.minSalary ?? 0,
    since: postedWithinDays > 0 ? new Date(Date.now() - postedWithinDays * 864e5).toISOString().slice(0, 10) : null,
};
const systems = choice(input.jobBoards, Object.keys(READ).filter((a) => a !== 'careersite'));
if (wrong.length) await Actor.fail(`Please check your input: ${wrong.join('; ')}`);
const sleep = (ms) => new Promise((s) => setTimeout(s, ms));
// Reads per API: Greenhouse and Lever ask for a slow pace, so we keep to it.
const PACE = { greenhouse: { gap: 450, at: 3 }, lever: { gap: 1100, at: 1 }, ashby: { gap: 0, at: 4 }, recruitee: { gap: 250, at: 3 }, workable: { gap: 1000, at: 2 }, personio: { gap: 400, at: 3 }, pinpoint: { gap: 300, at: 2 }, teamtailor: { gap: 250, at: 3 }, bamboohr: { gap: 200, at: 4 }, jazzhr: { gap: 250, at: 4 }, gem: { gap: 250, at: 3 }, careersite: { gap: 100, at: 4 } };
// Every career site is a system of its own: a busy one must not slow down or stop the others.
const lane = (b) => { if (b.ats !== 'careersite') return b.ats; const l = `careersite ${b.slug}`; PACE[l] ??= { gap: 100 }; return l; };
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
            const r = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0 (compatible; CareerSiteJobs/1.0)', Accept: asText ? '*/*' : 'application/json' }, signal: AbortSignal.timeout(asText === 'raw' ? 20000 : 45000) });
            if (r.status !== 429) refused[ats] = 0;
            if (r.redirected && /^https:\/\/(www\.bamboohr\.com|[^/]+\.bamboohr\.com\/(login|settings\/account\/expired)\.php)/.test(r.url)) { await r.body?.cancel(); return null; } // closed account, or its job page is switched off
            if (r.ok && asText === 'raw') return { url: r.url, body: gunzip(Buffer.from(await r.arrayBuffer())) };
            if (r.ok) return await (asText ? r.text() : r.json());
            await r.body?.cancel();
            if (r.status === 404 || (r.status === 410 && asText === 'raw')) return null;
            last = `HTTP ${r.status}`;
            if (r.status === 429) {
                refused[ats] = (refused[ats] ?? 0) + 1; PACE[ats].gap = Math.min(4000, PACE[ats].gap * 1.5);
                next[ats] = Math.max(next[ats], Date.now() + 5000 * 2 ** Math.min(k, 2));
                if (refused[ats] >= 6) busy.add(ats);
            }
            else if (r.status < 500) break;
        } catch (e) { last = e.message; if (asText === 'raw' && noHost(e, k)) break; }
        await sleep(1000 * 2 ** k);
    }
    throw new Error(busy.has(ats) ? 'the job board system is busy' : last ?? 'stopped');
}

let stop = false; let limit = false; let found = 0; let read = 0; let failed = 0; let unpaid = 0;
const indexFile = (a) => new URL(`./index-${a}.json.br`, import.meta.url);
const known = Object.keys(READ).filter((a) => existsSync(indexFile(a))).flatMap((a) => rank(unpack(readFileSync(indexFile(a))), a, f)).sort((a, b) => b.score - a.score);
// Boards found through a website typed by the buyer -> how sure the match is: { how: 'linked' } or, matched by name, { how: 'name only', m } until the board's own text mentions the website.
const bySite = new Map(); const idOf = (b) => `${b.ats}/${b.slug}`.toLowerCase();
let boards; const several = new Map(); const unknown = []; const companies = list(input.companies);
// One big employer would fill a whole search, so there is a limit unless the buyer names companies or sets it.
const maxPerCompany = input.maxPerCompany ?? (companies.length ? 0 : 25);
if (companies.length) {
    boards = [];
    const ask = async (u) => { try { const r = await fetch(u, { headers: { 'User-Agent': 'Mozilla/5.0 (compatible; CareerSiteJobs/1.0)' }, signal: AbortSignal.timeout(15000) }); if (r.ok) return await r.text(); await r.body?.cancel(); } catch { /* no such site */ } return null; };
    // A pasted link of a company in the list: its real name is known.
    const nameOf = new Map(known.map((b) => [`${b.ats}/${b.slug}`.toLowerCase(), b]));
    // Pasted Teamtailor links: respect robots.txt, as the company list does.
    const open = async (b) => b.ats !== 'teamtailor' || known.includes(b) || !/search=no/i.test(await ask(`https://${b.slug}.teamtailor.com/robots.txt`) ?? '');
    const page = async (u) => { try { const r = await fetch(u, { headers: { 'User-Agent': 'Mozilla/5.0 (compatible; CareerSiteJobs/1.0)', Accept: 'text/html' }, signal: AbortSignal.timeout(15000) }); if (r.ok && /html/.test(r.headers.get('content-type') ?? '')) return { url: r.url, html: (await r.text()).slice(0, 5e6) }; await r.body?.cancel(); } catch (e) { const w = withWww(u, e); if (w) return page(w); } return null; };
    const why = new Map();
    // A website that is not in the list: a board it links to, or its own career site.
    const search = async (s) => {
        const host = siteOf(s); if (!host) return [];
        const r = await searchSite(host, page); if (r.board) return (await open(r.board)) ? [nameOf.get(`${r.board.ats}/${r.board.slug}`.toLowerCase()) ?? r.board] : [];
        const c = await careerSite(r, (u) => get(u, lane({ ats: 'careersite', slug: new URL(u).hostname }), 'raw')); if (c.board) return [c.board];
        // datadoghq.com -> board "datadog", only when its jobs are on this website.
        const name = shorter(label(host)); const l = name ? JSON.parse(await ask(`https://boards-api.greenhouse.io/v1/boards/${name}/jobs`) ?? '{}').jobs ?? [] : [];
        if (l.length && new RegExp(`^https?://([\\w-]+\\.)*${host.replace(/^www\./, '').replace(/\./g, '\\.')}/`, 'i').test(l[0].absolute_url)) return [nameOf.get(`greenhouse/${name}`) ?? { ats: 'greenhouse', slug: name, eu: false }];
        why.set(s, c.elsewhere ? `Only a career site with another name was found, maybe of the parent company. If it is the right one, enter it instead: https://${c.elsewhere}` : r.visited.length ? 'No job board or career site with readable job data was found on this website. If you know the link of its job board, enter that instead.' : 'Website could not be opened.');
        return [];
    };
    // A board of the list only shares the website's name: shield.com is not Shield AI. The website's own link decides, if that board has jobs. Not for one match in a long list: it takes seconds per website.
    const byName = (b, host) => { if (bySite.get(idOf(b))?.how !== 'linked') bySite.set(idOf(b), { how: 'name only', m: mentions(host) }); return b; };
    const isLinked = (b) => { bySite.set(idOf(b), { how: 'linked' }); return b; };
    const rightBoard = async (l, host) => {
        const linked = (await Promise.race([searchSite(host, page), sleep(10000)]))?.board; const c = boardOfSite(l, linked, host);
        if (!linked) return byName(c, host); if (l.includes(c)) return isLinked(c);
        let empty = null;
        try { const jobs = await open(c) ? await READ[c.ats](c.slug, (u, asText) => get(u, c.ats, asText), c.eu) : null; if (jobs?.length) return isLinked(nameOf.get(`${c.ats}/${c.slug}`.toLowerCase()) ?? c); if (jobs) empty = `${c.ats}/${c.slug}`; } catch { /* not readable: keep the list's */ }
        // The website's own board exists but is empty now: another board of that name needs proof (hive.co is not Hive on Lever).
        const b = byName(boardOfSite(l, null, host), host); const site = bySite.get(idOf(b)); if (empty && site.how !== 'linked') Object.assign(site, { empty, host }); return b;
    };
    // A typed name, not a link: about 1 in 20 finds a namesake, so its rows say so too.
    const isName = (s) => !/\/|^\S+\.\S+\.[a-z]{2,}$/i.test(s);
    const asked = new Map(); const find = (s) => { if (!asked.has(s)) asked.set(s, lookUp(s)); return asked.get(s); };
    const lookUp = async (s) => { const o = await ownSite(s, ask); if (o) return o.optedOut ? [] : [isLinked(o)]; let l = parseCompany(s, known).map((b) => nameOf.get(`${b.ats}/${b.slug}`.toLowerCase()) ?? b); const host = siteOf(s); if (l.length && host && (l.length > 1 || companies.length <= 100)) l = [await rightBoard(l, host)]; else if (host) for (const b of l) byName(b, host); else if (isName(s)) { for (const b of l) if (!bySite.has(idOf(b))) bySite.set(idOf(b), { how: 'name only' }); if (l.length > 1) several.set(s, l); } const ok = await Promise.all(l.map(open)); if (l.length) return l.filter((_, i) => ok[i]); const own = await search(s); own.forEach(isLinked); return own; };
    const looked = new Map(); const todo = [...companies]; // side by side: every own address is a few requests
    await Promise.all(Array.from({ length: 8 }, async () => { while (todo.length) { const c = todo.shift(); looked.set(c, [await Promise.all(c.split(/[,;\n]+/).map((s) => s.trim()).filter(Boolean).map(find)), await find(c)]); } }));
    for (const c of companies) {
        const names = c.split(/[,;\n]+/).map((s) => s.trim()).filter(Boolean); const [parts, whole] = looked.get(c);
        // A pasted list when every part is known or an address, so one unknown company does not lose the others; "Acme, Inc." stays one name.
        const many = names.length > 1 && parts.some((p) => p.length) && parts.every((p, i) => p.length || /^\S+\.[a-z]{2,}(\/\S*)?$/i.test(names[i]));
        for (const [name, b] of many ? names.map((n, i) => [n, parts[i]]) : [[c, whole]]) {
            if (b.length) { boards.push(...b); if (several.has(name)) unknown.push({ company: name, error: `This name fits ${b.length} job boards, maybe of different companies. All were searched: ${b.map((y) => `${y.ats}/${y.slug}`).join(', ')}. Enter the website or the job board link to get only one.` }); } else unknown.push({ company: name, error: why.get(name) ?? 'Not in the company list. Paste the link of its job board instead (Greenhouse, Lever, Ashby, Recruitee, Workable, Personio, Teamtailor, BambooHR, Pinpoint, JazzHR or Gem), or its website.' });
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
const key = createHash('sha256').update(JSON.stringify([f.titles, f.exclude, f.locations, f.notIn, f.workplace, f.kinds, f.levels, f.withSalary, companies, f.keywords, f.minSalary, f.departments, ...(oncePerTitle ? [true] : [])].map((x) => (Array.isArray(x) ? x.map(plain).sort() : x)))).digest('hex').slice(0, 40);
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
// The address of a job page usually holds its title: on a large career site the fitting ones are read first.
const inTitle = (u) => { let t = new URL(u).pathname; try { t = decodeURIComponent(t); } catch { /* keep */ } return matches({ title: t.replace(/[^\p{L}\d]+/gu, ' ') }, { titles: f.titles, exclude: [], departments: [], locations: [], notIn: [], workplace: [], kinds: [], levels: [] }); };
// Twice what can be delivered is enough to choose the newest from; reading on would only cost time.
const enough = () => { let n = 0; const t = new Set(); const want = 2 * Math.min(maxResults - found, maxPerCompany || Infinity) + 10; return (j) => { if (!seen.has(j.id) && matches(j, f) && (!needText || matchesText(j, enrich(j, j.more()), f)) && !(oncePerTitle && t.has(plain(j.title)))) { n++; t.add(plain(j.title)); } return n >= want; }; };
async function one(b) {
    let jobs; const site = bySite.get(idOf(b));
    const see = async (u, asText) => { const r = await get(u, lane(b), asText); site?.m?.see(r); return r; };
    if (busy.has(b.ats) && !companies.length) { failed++; return; }
    // Delivered before a restart: reading a career site again takes minutes, and an early stop could choose other jobs than before.
    if (b.ats === 'careersite' && [...gave].some((id) => id.startsWith(`careersite:${b.slug}:`))) { read++; unpaid++; return; }
    try { jobs = await READ[b.ats](b.slug, see, b.eu, { first: inTitle, enough: enough() }); } catch (e) {
        if (stop) return;
        failed++; log.debug(`${b.ats}/${b.slug}: ${e.message}`);
        if (companies.length) await free({ company: b.name ?? b.slug, error: `${b.ats === 'careersite' ? 'Career site' : 'Job board'} could not be read (${e.message}).${e.permanent ? '' : ' Try again later.'}` });
        return;
    }
    if (stop) return;
    read++; unpaid++;
    if (!jobs) { if (companies.length) await free({ company: b.name ?? b.slug, error: 'This job board does not exist (any more).' }); return; }
    if (jobs.note) await free({ company: b.slug, error: `${jobs.note}.` });
    if (gave.size && jobs.some((x) => gave.has(x.id))) { // a board is delivered in one push
        // The other cities of titles sold before the restart must not come as new next time.
        if (oncePerTitle) { const sold = new Set(jobs.filter((x) => gave.has(x.id)).map((x) => plain(x.title))); for (const x of jobs) if (x.title && sold.has(plain(x.title)) && matches(x, f)) seen.add(x.id); }
        return;
    }
    const hits = []; const fits = jobs.filter((x) => x.title && !seen.has(x.id) && !dup.has(x.id) && matches(x, f)); const titles = new Set();
    for (const j of bestFirst(fits)) {
        if (dup.has(j.id) || (oncePerTitle && titles.has(plain(j.title)))) continue;
        if (j.late || needText) {
            if (stop) return;
            let m; try { m = enrich(j, await j.more()); } catch (e) { log.debug(`${j.id}: ${e.message}`); continue; } // unread jobs are not sold
            if (f.since && !((m.postedAt ?? j.postedAt) >= f.since)) continue;
            if (!matchesText(j, m, f)) continue;
            j.more = () => m; j.done = true; if (j.late) j.company = b.name ?? j.company;
        }
        if (b.name && ['ashby', 'lever', 'pinpoint', 'gem'].includes(b.ats)) j.company = b.name; // their APIs give no name
        dup.add(j.id); hits.push(j); titles.add(plain(j.title));
        if (hits.length >= maxResults - found || (maxPerCompany && hits.length >= maxPerCompany)) break;
    }
    if (stop) return;
    if ((input.onlySureMatches || site?.empty) && site?.m && !site.m.found && hits.length) { for (const j of hits) dup.delete(j.id); await free(site.empty ? { company: site.host, error: `The job board this website links to (${site.empty}) has no open jobs now. Left out: ${b.ats}/${b.slug}, which only has the same name.` } : { company: b.name ?? b.slug, error: `Left out: this job board (${b.ats}/${b.slug}) only has the same name as the website you entered. If it is the right one, enter the link of the job board.` }); return; }
    const take = hits.slice(0, Math.max(0, maxResults - found));
    if (!take.length) return;
    // The same title in other cities: one paid row that names the other places.
    const copies = new Map(); if (oncePerTitle) for (const j of take) { const l = fits.filter((x) => x.id !== j.id && plain(x.title) === plain(j.title)); copies.set(j.id, l.map((x) => x.id)); j.otherLocations = [...new Set(l.map((x) => x.location).filter((x) => x && x !== j.location))]; }
    found += take.length; // reserve before waiting, other readers run at the same time
    if (found >= maxResults) stop = true;
    const now = new Date().toISOString();
    const res = await pushPaid(take.map(({ more, late, done, ...j }) => { const { description, ...m } = done ? more() : enrich(j, more()); return { ...j, ...m, ...(includeDescription ? { description } : {}), ...(site ? { websiteMatch: site.m?.found ? 'mentioned' : site.how } : {}), source: b.ats, retrievedAt: now }; })).catch((e) => { found -= take.length; throw e; });
    // Without a price (first test run, own use) nothing is charged but every row is delivered.
    const n = limit || Actor.getChargingManager().getPricingInfo().isPayPerEvent ? Math.min(take.length, res?.chargedCount ?? take.length) : take.length;
    found -= take.length - n;
    for (const j of take.slice(0, n)) for (const i of [j.id, ...(copies.get(j.id) ?? [])]) seen.add(i);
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
