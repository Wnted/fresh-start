// Boards that company websites link to and the company list lacks. usage: node site_boards.mjs <yc-oss companies/all.json> <part> <of parts>  (side by side; each part ends within 75 s)
import { readFileSync } from 'node:fs';
const S = new URL('../actor-ats-jobs/src/', import.meta.url).href;
const { unpack } = await import(`${S}index-file.js`); const { READ, searchSite } = await import(`${S}sources.js`); const { rank } = await import(`${S}match.js`);
const have = new Set(Object.keys(READ).flatMap((a) => { try { return rank(unpack(readFileSync(new URL(`${S}index-${a}.json.br`))), a, { titles: [], locations: [] }).map((b) => `${a}/${b.slug}`.toLowerCase()); } catch { return []; } }));
const page = async (u) => { try { const r = await fetch(u, { headers: { 'User-Agent': 'Mozilla/5.0 (compatible; CareerSiteJobs/1.0)' }, signal: AbortSignal.timeout(6000) }); if (r.ok) return { url: r.url, html: (await r.text()).slice(0, 3e6) }; } catch { /* no site */ } return null; };
const [, , file, part, parts] = process.argv;
const todo = JSON.parse(readFileSync(file)).filter((c) => c.status === 'Active' && c.website && c.team_size >= 10).filter((_, i) => i % parts === part % parts);
const n = { sites: todo.length, done: 0, linked: 0, missing: 0 }; const end = Date.now() + 68000;
await Promise.all(Array.from({ length: 25 }, async () => { while (todo.length && Date.now() < end) {
    let h; try { h = new URL(todo.pop().website).hostname; } catch { continue; }
    const b = (await Promise.race([searchSite(h, page), new Promise((s) => setTimeout(s, 15000))]))?.board; n.done++; if (!b) continue; n.linked++;
    if (!have.has(`${b.ats}/${b.slug}`.toLowerCase())) { n.missing++; console.log(`${b.ats}/${b.slug}`); }
} }));
console.error(JSON.stringify(n)); process.exit(0);
