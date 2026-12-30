// Builds actor-ats-jobs/src/index-<ats>.json.br (compressed because Apify takes at most 3 MB of source files): living boards with company name, job count, title words and location words, used to read the most promising boards first.
// Usage: node build_index.mjs greenhouse|ashby|workable|recruitee|personio|pinpoint|teamtailor|bamboohr|lever|jazzhr|gem [seconds]   Candidates: $TMPDIR/cc (tools/slugs.py). Starts from the saved index: boards refreshed longest ago and unknown ones come first.
// Greenhouse answers 429 above ~3 reads/s: keep the pace, do not work around it.
import { readFileSync, writeFileSync, readdirSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { pack, unpack } from '../actor-ats-jobs/src/index-file.js';
import { words } from '../actor-ats-jobs/src/match.js';
import { textName } from './text_name.mjs';
import { notReal } from './not_real.mjs';
import { READ } from '../actor-ats-jobs/src/sources.js';
const [ats, secs = 55] = process.argv.slice(2);
const T = process.env.TMPDIR; const end = Date.now() + 1000 * secs;
const OUT = fileURLToPath(new URL(`../actor-ats-jobs/src/index-${ats}.json.br`, import.meta.url));
const today = Math.floor(Date.now() / 864e5);
const DEAD = fileURLToPath(new URL(`./dead-${ats}.json`, import.meta.url)); // kept in the vault: a new chat does not read them again
const dead = new Set(existsSync(DEAD) ? JSON.parse(readFileSync(DEAD)) : []);
const real = new Map(); // names read by board_names.mjs
const idx = new Map(); // slug -> [name, jobs, day checked, title words, location words]
if (existsSync(OUT)) { const o = unpack(readFileSync(OUT)); for (const [s, name, n, day, t, l, page] of o.boards) { if (notReal(s)) continue; idx.set(s, [name, n, day, t.map((i) => o.words[i]), l.map((i) => o.words[i])]); if (page) real.set(s, name); } }
const cand = new Map();
if (existsSync(`${T}/cc`)) for (const f of readdirSync(`${T}/cc`).filter((x) => x.endsWith(`-${ats}.json`)).sort().reverse().map((x, i) => [x, i])) {
    // Recent months count more, so living boards come first.
    for (const [s, n] of Object.entries(JSON.parse(readFileSync(`${T}/cc/${f[0]}`)))) cand.set(s, (cand.get(s) ?? 0) + Math.min(n, 50) / (1 + f[1]));
}
// Lever's European host (slugs.py levereu): marked "eu:" in the index.
if (ats === 'lever' && existsSync(`${T}/cc`)) for (const f of readdirSync(`${T}/cc`).filter((x) => x.endsWith('-levereu.json'))) for (const [s, n] of Object.entries(JSON.parse(readFileSync(`${T}/cc/${f}`)))) cand.set(`eu:${s}`, (cand.get(`eu:${s}`) ?? 1e6) + n);
const have = new Set([...idx.keys()].map((s) => s.toLowerCase()));
const q = [...[...cand].filter(([s]) => !have.has(s.toLowerCase()) && !dead.has(s) && !notReal(s)).sort((a, b) => b[1] - a[1]).map(([s]) => s), ...[...idx].filter(([, v]) => v[2] < today).sort((a, b) => a[1][2] - b[1][2]).map(([s]) => s)];
if (process.env.NAMES) q.unshift(...[...idx.keys()].filter((x) => !real.has(x) && !q.includes(x)));
console.log(ats, 'known', idx.size, 'to do', q.length);
const url = { greenhouse: (s) => `https://boards-api.greenhouse.io/v1/boards/${encodeURIComponent(s)}/jobs`, ashby: (s) => `https://api.ashbyhq.com/posting-api/job-board/${encodeURIComponent(s)}` }[ats];
const GAP = { greenhouse: 400, ashby: 0, recruitee: 250, workable: 2500, personio: 400, pinpoint: 300, teamtailor: 250, bamboohr: 200, lever: 1100, jazzhr: 250, gem: 250 }[ats]; const stat = {}; let next = Date.now(); let pause = 0; let saved = Date.now();
const top = (a, n) => { const m = new Map(); for (const w of a) m.set(w, (m.get(w) ?? 0) + 1); return [...m].sort((x, y) => y[1] - x[1]).slice(0, n).map(([w]) => w); };
function save() {
    const ids = new Map(); const id = (w) => { if (!ids.has(w)) ids.set(w, ids.size); return ids.get(w); };
    // Ashby ids ignore capitals: keep one, preferring the one with capitals (it gives the better company name).
    const one = new Map(); for (const [s, v] of [...idx].sort((a, b) => (a[0] < b[0] ? 1 : -1))) one.set(s.toLowerCase(), [s, v]);
    const boards = [...one.values()].sort((a, b) => b[1][1] - a[1][1]).map(([s, [name, n, day, t, l]]) => [s, real.get(s) ?? name, n, day, t.map(id), l.map(id), ...(real.has(s) ? [1] : [])]);
    writeFileSync(OUT, pack({ words: [...ids.keys()], boards })); writeFileSync(DEAD, JSON.stringify([...dead]));
}
await Promise.all(Array.from({ length: 8 }, async () => { while (q.length && Date.now() < end) {
    const s = q.shift();
    if (Date.now() - saved > 60000) { saved = Date.now(); save(); }
    const at = Math.max(Date.now(), next, pause); next = at + GAP;
    await new Promise((x) => setTimeout(x, at - Date.now()));
    try {
        if (!url) { // the other systems: use the product's own reader
            let code = 0;
            // Teamtailor companies can ask not to be shown in search (Content-Signal in robots.txt): leave them out.
            if (ats === 'teamtailor' && /search=no/i.test(await (await fetch(`https://${s}.teamtailor.com/robots.txt`, { signal: AbortSignal.timeout(20000) })).text())) { stat.optout = (stat.optout ?? 0) + 1; idx.delete(s); dead.add(s); continue; }
            const jobs = await READ[ats](s.replace(/^eu:/, ''), async (u, asText) => { const r = await fetch(u, { headers: { 'User-Agent': 'Mozilla/5.0 (compatible; CareerSiteJobs/1.0)' }, signal: AbortSignal.timeout(20000) }); code = r.status; if (/^https:\/\/(www\.bamboohr\.com|[^/]+\.bamboohr\.com\/(login|settings\/account\/expired)\.php)/.test(r.url)) { await r.body?.cancel(); return null; } if (r.ok) return asText ? r.text() : r.json(); await r.body?.cancel(); return null; }, s.startsWith('eu:'));
            stat[code] = (stat[code] ?? 0) + 1;
            if (code === 429 || code >= 500) { q.push(s); pause = Date.now() + 8000; } else if (!jobs?.length) { idx.delete(s); dead.add(s); } else {
                let name = jobs[0].company;
                if (['lever', 'pinpoint'].includes(ats) && !real.has(s)) { const t = textName(s.replace(/^eu:/, ''), (await Promise.all(jobs.slice(0, 25).map((x) => x.more()))).map((x) => x.description ?? '')); if (t) { name = t; real.set(s, t); } }
                if (ats === 'bamboohr') { if (idx.get(s)?.[0]) name = idx.get(s)[0]; else { const c = await fetch(`https://${s}.bamboohr.com/careers/company-info`, { headers: { 'User-Agent': 'Mozilla/5.0 (compatible; CareerSiteJobs/1.0)' }, signal: AbortSignal.timeout(20000) }); if (c.ok) name = (await c.json()).result?.name?.trim() || name; else await c.body?.cancel(); } }
                idx.set(s, [name, jobs.length, today, top(jobs.flatMap((x) => [...new Set(words(x.title))]), 40), top(jobs.flatMap((x) => [...new Set(words(x.location))]), 25)]);
            }
            continue;
        }
        const r = await fetch(url(s), { headers: { 'User-Agent': 'Mozilla/5.0 (compatible; CareerSiteJobs/1.0)' }, signal: AbortSignal.timeout(20000) });
        stat[r.status] = (stat[r.status] ?? 0) + 1;
        if (r.status === 404) { dead.add(s); idx.delete(s); await r.body?.cancel(); continue; }
        if (!r.ok) { await r.body?.cancel(); q.push(s); pause = Date.now() + 8000; continue; }
        const j = (await r.json()).jobs.filter((x) => x.isListed !== false);
        if (!j.length) { idx.delete(s); dead.add(s); continue; }
        idx.set(s, [j[0].company_name?.trim() ?? null, j.length, today, top(j.flatMap((x) => [...new Set(words(x.title))]), 40), top(j.flatMap((x) => [...new Set(words(typeof x.location === 'string' ? x.location : x.location?.name))]), 25)]);
    } catch (e) { stat[e.name] = (stat[e.name] ?? 0) + 1; }
} }));
save();
console.log(stat, 'boards', idx.size, 'jobs', [...idx.values()].reduce((a, v) => a + v[1], 0));
