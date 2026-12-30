import { createHash } from 'node:crypto';
import { Actor, log } from 'apify';
import { boardUrl } from './boards.js';
import { careerSite, fromRow, parseInput, split, resolve, readBoard } from './resolve.js';
import { noHost, withWww } from './basic.js';
import { analyse } from './signals.js';
import { MAX_ROLES, unpack } from './careersite.js';

await Actor.init();
const { companies = [], dataset, maxFromDataset = 500, keywords = [], onlyChanges = false, includeAllRoles = false, maxRolesPerSite = MAX_ROLES } = (await Actor.getInput()) ?? {};
const today = new Date().toISOString().slice(0, 10);
const UA = { 'User-Agent': 'Mozilla/5.0 (compatible; HiringSignals/1.0)' };
const sleep = (ms) => new Promise((s) => setTimeout(s, ms));

/** JSON of a job board API. null = does not exist. Throws when it could not be read, so a failure never looks like "no jobs". */
async function get(url, body, asText) {
    let last;
    for (let k = 0; k < 4; k++) {
        try {
            const r = await fetch(url, { ...(body ? { method: 'POST', body: JSON.stringify(body) } : {}), headers: { ...UA, Accept: asText ? '*/*' : 'application/json', 'Accept-Language': 'en-US', ...(body ? { 'Content-Type': 'application/json' } : {}) }, signal: AbortSignal.timeout(60000) });
            if (r.redirected && /^https:\/\/(www\.bamboohr\.com|[^/]+\.bamboohr\.com\/(login|settings\/account\/expired)\.php)/.test(r.url)) { await r.body?.cancel(); return null; } // closed account, or its job page is switched off
            if (r.ok) return await (asText ? r.text() : r.json());
            await r.body?.cancel();
            if (r.status === 404) return null;
            last = `HTTP ${r.status}`;
            if (r.status < 500 && r.status !== 429) break;
        } catch (e) { last = e.message; }
        await sleep(1500 * 2 ** k);
    }
    throw new Error(`Job board could not be read (${last})`);
}
/** robots.txt, sitemap or job page of a career site. null = does not exist. Throws when it could not be read. */
async function raw(url) {
    let last;
    for (let k = 0; k < 3; k++) {
        try {
            const r = await fetch(url, { headers: { ...UA, Accept: '*/*' }, signal: AbortSignal.timeout(20000) });
            if (r.ok) return { url: r.url, body: unpack(Buffer.from(await r.arrayBuffer())) };
            await r.body?.cancel();
            if (r.status === 404 || r.status === 410) return null;
            last = `HTTP ${r.status}`;
            if (r.status < 500 && r.status !== 429) break;
        } catch (e) { last = e.message; if (noHost(e, k)) break; }
        await sleep(1500 * 2 ** k);
    }
    throw new Error(`Career site could not be read (${last})`);
}
async function page(url) {
    try {
        const r = await fetch(url, { headers: { ...UA, Accept: 'text/html' }, signal: AbortSignal.timeout(20000) });
        if (!r.ok || !/html/.test(r.headers.get('content-type') ?? '')) { await r.body?.cancel(); return null; }
        return { url: r.url, html: (await r.text()).slice(0, 5e6) };
    } catch (e) { const w = withWww(url, e); return w ? page(w) : null; }
}

const inputs = [...new Set(companies.flatMap(split))].map(parseInput);
if (dataset) {
    let total = 0; let found = 0; let added = 0; const hosts = new Set(inputs.map((x) => x.host ?? x.text));
    try {
        await (await Actor.openDataset(dataset, { forceCloud: Actor.isAtHome() })).forEach((row) => {
            total++; const text = fromRow(row); if (!text) return; found++;
            const x = parseInput(text); const h = x.host ?? x.text; if (hosts.has(h) || added >= maxFromDataset) return;
            hosts.add(h); added++; inputs.push(x);
        });
    } catch (e) { await Actor.exit(`The dataset could not be read. Choose it in the input, so that this Actor may read it (${e.message}).`, { exitCode: 1 }); }
    log.info(`${found} of ${total} dataset rows have a company website, ${added} different companies taken${added >= maxFromDataset ? ' (your limit)' : ''}.`);
    if (!inputs.length) await Actor.exit('No row of this dataset has a company website.', { exitCode: 1 });
}
if (!inputs.length) await Actor.exit('Add at least one company website or name, or a dataset.', { exitCode: 1 });
const store = await Actor.openKeyValueStore('hiring-signals-last');
const key = (x) => createHash('sha256').update(x.host ?? `${x.board.ats}/${x.board.slug}`.toLowerCase()).digest('hex').slice(0, 40);
// Paid events go out one at a time: the SDK checks the buyer's budget before it charges, so events at the same moment would hand out unpaid rows.
let line = Promise.resolve();
const paid = (fn) => { const r = line.then(() => (limit ? { chargedCount: 0, eventChargeLimitReached: true } : fn())); line = r.catch(() => {}); return r; };
let checked = 0; let reported = 0; let missed = 0; let limit = false;
const seen = new Set();
// Apify can move a run to another server: it then starts again with the same dataset. Rows already there were paid, so they are not sold twice.
// Companies without a change give no row, so they are kept in a list.
const kv = await Actor.openKeyValueStore(); const unchanged = (await kv.getValue('UNCHANGED')) ?? [];
const rows = (await (await Actor.openDataset()).getData({ fields: ['company', 'found'] })).items;
const ready = new Set([...unchanged, ...rows.map((r) => r.company)]);
reported = rows.filter((r) => r.found).length; checked = reported + unchanged.length; missed = rows.length - reported;

// Job pages of career sites that are being read now: saved during the run too, so a moved or aborted run goes on from there.
const reading = new Map();
const keep = async () => { for (const [k, pages] of reading) if (Object.keys(pages).length) await store.setValue(`${k}-pages`, pages); };
Actor.on('persistState', keep); Actor.on('aborting', keep);
async function one(x) {
    const miss = async (error) => { missed++; await Actor.pushData({ company: x.text, found: false, error }); };
    if (x.error) return miss(x.error);
    const k = key(x); let part = null;
    if (seen.has(k)) return null;
    seen.add(k);
    try {
        const old = await store.getValue(k);
        let board = old?.board; const pages = ((!board || board.ats === 'careersite') && await store.getValue(`${k}-pages`)) || {}; part = pages; reading.set(k, pages);
        let jobs = null;
        // An own career site that no longer works may have moved to a job board: then it is looked for again.
        if (board) try { jobs = await readBoard(board, get, raw, pages, maxRolesPerSite); } catch (e) { if (board.ats !== 'careersite') throw e; }
        if (!jobs) {
            const r = await resolve(x, page, get, raw);
            if (!r.board) return await miss(r.same ? `A job board with this name exists, but nothing shows that it belongs to this website. If it is the right one, use this link instead of the website: ${boardUrl(r.same)}` : r.elsewhere ? `Only a career site with another name was found, maybe of the parent company. If it is the right one, use it instead of the website: https://${r.elsewhere}` : r.reached === false ? 'Website could not be opened.' : r.other ? `Only a job board with another name is linked. If it is the right one, use this link instead of the website: ${boardUrl(r.other)}` : 'No supported job board is linked on this website.');
            board = r.board;
            try { jobs = await readBoard(board, get, raw, pages, maxRolesPerSite); } catch (e) {
                // Many Workday sites refuse readers, while the company publishes the same jobs on its own career site.
                const own = board.ats === 'workday' && x.host ? (await careerSite({ hosts: r.hosts, visited: [...r.visited, `careers.${x.host}`, `jobs.${x.host}`] }, raw)).board : null;
                if (!own) throw e;
                board = own; jobs = await readBoard(board, get, raw, pages, maxRolesPerSite);
            }
            if (!jobs) return await miss(`The linked ${board.ats} job board is empty or does not exist.`);
        }
        // Another board than last time (company switched system): start a new baseline.
        const same = old && old.board.ats === board.ats && old.board.slug === board.slug;
        const { all, changed, snapshot, ...r } = analyse(jobs, same ? old : null, today, keywords);
        if (limit) return null;
        let res;
        if (!onlyChanges || changed) {
            reported++;
            res = await paid(() => Actor.pushData({ company: x.text, found: true, ...r, jobBoard: board.ats, jobBoardId: board.slug, jobBoardUrl: boardUrl(board), matchedName: x.matchedName ?? null, checkedAt: new Date().toISOString(), ...(includeAllRoles ? { roles: all } : {}) }, 'company-report'));
        } else res = await paid(() => Actor.charge({ eventName: 'company-unchanged' }));
        // Not delivered because the buyer's limit was reached: keep the old memory so the change is reported next time.
        if (res?.eventChargeLimitReached && res.chargedCount === 0) { limit = true; if (!onlyChanges || changed) reported--; return null; }
        checked++;
        // Large career site: after the report, so nobody pays for pages without getting the company. Remembered pages are free.
        const extra = Math.ceil(((jobs.read ?? 0) - MAX_ROLES) / 100);
        if (extra > 0 && !res?.eventChargeLimitReached) { const c = await paid(() => Actor.charge({ eventName: 'large-site-pages', count: extra })); if (c?.eventChargeLimitReached) limit = true; }
        if (onlyChanges && !changed) { unchanged.push(x.text); await kv.setValue('UNCHANGED', unchanged); }
        await store.setValue(k, { ...snapshot, board });
        if (board.ats === 'careersite') await store.setValue(`${k}-pages`, pages);
        if (res?.eventChargeLimitReached) limit = true;
    } catch (e) {
        // Job pages that were read before it failed are kept, so the next run goes on from there.
        if (part && Object.keys(part).length) await store.setValue(`${k}-pages`, part);
        log.warning(`${x.text}: ${e.message}`); await miss(`${e.message}.${e.permanent ? '' : ' Try again later.'}`); } finally { reading.delete(k); }
    return null;
}
const queue = inputs.filter((x) => !ready.has(x.text));
await Promise.all(Array.from({ length: 8 }, async () => {
    while (queue.length && !limit) { await one(queue.shift()); await Actor.setStatusMessage(`${checked + missed} of ${inputs.length} companies done`); }
}));
await Actor.exit(`${checked} companies checked, ${reported} reported${missed ? `, ${missed} without result (free)` : ''}${limit ? '. Stopped at your maximum cost per run' : ''}.`);
