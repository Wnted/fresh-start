// Product 4: does a typed company NAME find the right company? usage: node name_match.mjs <yc-oss companies/all.json> <how many> [seed]
// Truth = the job board that the company's website links to. Also counts names of the index with several boards.
import { readFileSync } from 'node:fs';
const S = new URL('../actor-ats-jobs/src/', import.meta.url).href;
const { unpack } = await import(`${S}index-file.js`); const { READ, parseCompany, searchSite } = await import(`${S}sources.js`); const { rank } = await import(`${S}match.js`);
const known = Object.keys(READ).flatMap((a) => { try { return rank(unpack(readFileSync(new URL(`${S}index-${a}.json.br`))), a, { titles: [], locations: [] }); } catch { return []; } });
const page = async (u) => { try { const r = await fetch(u, { headers: { 'User-Agent': 'Mozilla/5.0 (compatible; CareerSiteJobs/1.0)' }, signal: AbortSignal.timeout(8000) }); if (r.ok) return { url: r.url, html: (await r.text()).slice(0, 5e6) }; } catch { /* no site */ } return null; };
const all = JSON.parse(readFileSync(process.argv[2])).filter((c) => c.status === 'Active' && c.website && c.team_size >= 10);
let x = Number(process.argv[4] ?? 1); const rnd = () => (x = (x * 48271) % 2147483647) / 2147483647;
const hit = all.map((c) => ({ c, l: parseCompany(c.name, known) })).filter((o) => o.l.length);
console.log(`${all.length} companies, name in the list: ${hit.length}, with several boards: ${hit.filter((o) => o.l.length > 1).length}`);
const todo = hit.sort(() => rnd() - 0.5).slice(0, Number(process.argv[3])); const n = {}; const id = (b) => `${b.ats}/${b.slug}`.toLowerCase();
const end = Date.now() + 80000;
await Promise.all(Array.from({ length: 25 }, async () => { while (todo.length && Date.now() < end) {
    const { c, l } = todo.pop(); let h; try { h = new URL(c.website).hostname; } catch { continue; }
    const b = (await searchSite(h, page)).board; const w = `${l.length > 1 ? 'several' : 'one'} ${!b ? 'nolink' : l.some((y) => id(y) === id(b)) ? 'right' : 'other'}`; n[w] = (n[w] ?? 0) + 1;
    if (b && !w.endsWith('right')) console.log(c.name, h, 'list:', l.map((y) => `${id(y)} ${y.n}`).join(', '), 'website:', id(b));
} }));
console.log(n);
