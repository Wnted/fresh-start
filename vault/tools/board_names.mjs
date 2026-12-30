// Real company names for the Ashby and Gem indexes (their APIs give none): the title of the public board page. Usage: board_names.mjs ashby|gem [seconds]
// Never while build_index.mjs runs for the same system: both write the index. Afterwards: build_names.mjs. Start again to go on.
import { readFileSync, writeFileSync } from 'node:fs';
import { pack, unpack } from '../actor-ats-jobs/src/index-file.js';
const [ats, secs = 55] = process.argv.slice(2); const F = new URL(`../actor-ats-jobs/src/index-${ats}.json.br`, import.meta.url);
const end = Date.now() + 1000 * secs; const [HOST, GAP] = { ashby: ['jobs.ashbyhq.com', 330], gem: ['jobs.gem.com', 330] }[ats];
const ix = unpack(readFileSync(F)); const save = () => writeFileSync(F, pack(ix));
const ENT = { amp: '&', quot: '"', apos: "'", lt: '<', gt: '>', nbsp: ' ' };
const clean = (t) => t.replace(/&#x([\da-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16))).replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(+d)).replace(/&(\w+);/g, (m, e) => ENT[e] ?? m).replace(/\s+/g, ' ').trim();
// The 7th field says that the name was read from the page, so it is not read again.
const q = ix.boards.filter((b) => !b[6]); let next = Date.now(); let ok = 0; const bad = {}; let saved = Date.now(); console.log(ats, 'to do', q.length);
await Promise.all(Array.from({ length: 4 }, async () => { while (q.length && Date.now() < end) {
    const b = q.shift(); const at = Math.max(Date.now(), next); next = at + GAP; await new Promise((r) => setTimeout(r, at - Date.now()));
    try {
        const r = await fetch(`https://${HOST}/${encodeURIComponent(b[0])}`, { headers: { 'User-Agent': 'Mozilla/5.0 (compatible; CareerSiteJobs/1.0)' }, signal: AbortSignal.timeout(20000) });
        if (!r.ok) { bad[r.status] = (bad[r.status] ?? 0) + 1; await r.body?.cancel(); if (r.status === 429) next = Date.now() + 15000; continue; }
        let h = ''; const d = new TextDecoder(); for await (const c of r.body) { h += d.decode(c, { stream: true }); if (/<\/title>/i.test(h) || h.length > 3e5) break; }
        const t = clean(/<title[^>]*>([^<]*)<\/title>/i.exec(h)?.[1] ?? ''); const name = (ats === 'gem' ? t.replace(/ careers$/i, '').replace(/ \(ats\)$/i, '') : t.replace(/ Jobs$/, ''));
        if (!name || name.length > 80 || /^(jobs?|not found|page not found|error.*|lever|ashby|gem|careers)$/i.test(name)) { bad.title = (bad.title ?? 0) + 1; continue; }
        b[1] = name; b[6] = 1; ok++;
    } catch (e) { bad[e.name] = (bad[e.name] ?? 0) + 1; }
    if (Date.now() - saved > 30000) { saved = Date.now(); save(); }
} }));
save(); console.log(ats, 'names read', ok, bad, 'left', ix.boards.filter((b) => !b[6]).length);
