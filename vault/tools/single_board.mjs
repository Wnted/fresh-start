// Product 4: is the only board with a website's name really that company's? usage: node single_board.mjs <how many> [seed]
// Takes random names of the index as <name>.com and compares with the board that the website itself links to.
import { readFileSync } from 'node:fs';
const S = new URL('../actor-ats-jobs/src/', import.meta.url).href;
const { unpack } = await import(`${S}index-file.js`); const { READ, parseCompany, searchSite } = await import(`${S}sources.js`); const { rank } = await import(`${S}match.js`);
const known = Object.keys(READ).flatMap((a) => { try { return rank(unpack(readFileSync(new URL(`${S}index-${a}.json.br`))), a, { titles: [], locations: [] }); } catch { return []; } });
const page = async (u) => { try { const r = await fetch(u, { headers: { 'User-Agent': 'Mozilla/5.0 (compatible; CareerSiteJobs/1.0)' }, signal: AbortSignal.timeout(8000) }); if (r.ok) return { url: r.url, html: (await r.text()).slice(0, 5e6) }; } catch { /* no site */ } return null; };
let x = Number(process.argv[3] ?? 1); const rnd = () => (x = (x * 48271) % 2147483647) / 2147483647;
const todo = Array.from({ length: Number(process.argv[2]) }, () => known[Math.floor(rnd() * known.length)]).filter((b) => /^[a-z0-9-]{4,}$/i.test(b.slug)).map((b) => `${b.slug.toLowerCase()}.com`);
const n = { same: 0, other: 0, nolink: 0, nosite: 0 };
await Promise.all(Array.from({ length: 25 }, async () => { while (todo.length) {
    const h = todo.pop(); const l = parseCompany(h, known); if (l.length !== 1) continue;
    const t = Date.now(); const r = await searchSite(h, page); const id = (b) => `${b.ats}/${b.slug}`.toLowerCase();
    const w = r.board ? (id(r.board) === id(l[0]) ? 'same' : 'other') : r.visited.length ? 'nolink' : 'nosite'; n[w]++;
    if (w === 'other') console.log(h, 'list:', id(l[0]), l[0].name, l[0].n, 'website:', id(r.board), `${Date.now() - t} ms`);
} }));
console.log(n);
