// Product 4: how often does a board's own text mention the website it was matched to by name? usage: node site_proof.mjs <how many> [seed]
// Rows: what the website links (same board, other board, no link, site not opened); columns: board text mentions the website or not.
import { readFileSync } from 'node:fs';
const S = new URL('../actor-ats-jobs/src/', import.meta.url).href;
const { unpack } = await import(`${S}index-file.js`); const { READ, parseCompany, searchSite, mentions } = await import(`${S}sources.js`); const { rank } = await import(`${S}match.js`);
const known = Object.keys(READ).flatMap((a) => { try { return rank(unpack(readFileSync(new URL(`${S}index-${a}.json.br`))), a, { titles: [], locations: [] }); } catch { return []; } });
const H = { 'User-Agent': 'Mozilla/5.0 (compatible; CareerSiteJobs/1.0)' };
const page = async (u) => { try { const r = await fetch(u, { headers: H, signal: AbortSignal.timeout(8000) }); if (r.ok) return { url: r.url, html: (await r.text()).slice(0, 5e6) }; } catch { /* no site */ } return null; };
const at = {}; // a slow pace per system, as the product keeps
const get = async (u, asText) => { const h = new URL(u).hostname.split('.').slice(-2).join('.'); const t = Math.max(Date.now(), at[h] ?? 0); at[h] = t + 1100; await new Promise((s) => setTimeout(s, t - Date.now())); const r = await fetch(u, { headers: H, signal: AbortSignal.timeout(20000) }); if (!r.ok) throw new Error(r.status); return asText ? r.text() : r.json(); };
let x = Number(process.argv[3] ?? 1); const rnd = () => (x = (x * 48271) % 2147483647) / 2147483647;
const todo = Array.from({ length: Number(process.argv[2]) }, () => known[Math.floor(rnd() * known.length)]).filter((b) => /^[a-z0-9-]{4,}$/i.test(b.slug) && b.ats !== 'workable').map((b) => `${b.slug.toLowerCase()}.com`);
const n = {}; const end = Date.now() + 38000; // no new companies after this; ends for sure after 50 s with what is counted
setTimeout(() => { console.log(n); process.exit(); }, 50000);
await Promise.all(Array.from({ length: 25 }, async () => { while (todo.length && Date.now() < end) {
    const h = todo.pop(); const l = parseCompany(h, known); if (l.length !== 1) continue; const [b] = l;
    const r = await searchSite(h, page); const id = (y) => `${y.ats}/${y.slug}`.toLowerCase();
    const w = r.board ? (id(r.board) === id(b) ? 'same' : 'other') : r.visited.length ? 'nolink' : 'nosite';
    let p = 'unread'; try { const m = mentions(h); const jobs = await READ[b.ats](b.slug, async (...a) => { const y = await get(...a); m.see(y); return y; }, b.eu); if (!jobs?.length) p = 'empty'; else { for (const j of jobs.filter((y) => y.late).slice(0, 3)) await j.more(); p = m.found ? 'mentioned' : 'silent'; } } catch { /* unread */ }
    n[`${w} ${p}`] = (n[`${w} ${p}`] ?? 0) + 1; if (w === 'other' || (w === 'nolink' && p === 'silent')) console.log(w, p, h, id(b), b.name, b.n, r.board ? id(r.board) : '');
} }));
console.log(n);
process.exit();
