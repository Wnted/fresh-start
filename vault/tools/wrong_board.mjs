// Product 3: which board does each website get, and does the board's own text mention that website? node tools/wrong_board.mjs a.com b.com ... (NOPROOF rows need a look)
import { parseInput, resolve, readBoard } from '../actor-hiring-signals/src/resolve.js';
import { boardUrl } from '../actor-hiring-signals/src/boards.js';
const H = { 'User-Agent': 'Mozilla/5.0 (compatible; HiringSignals/1.0)', 'Accept-Language': 'en-US' };
const get = async (u, body, t) => { const r = await fetch(u, { ...(body ? { method: 'POST', body: JSON.stringify(body) } : {}), headers: { ...H, ...(body ? { 'Content-Type': 'application/json' } : {}) }, signal: AbortSignal.timeout(30000) }); if (r.status === 404) return null; if (!r.ok) throw new Error(`HTTP ${r.status}`); return t ? r.text() : r.json(); };
const page = async (u) => { try { const r = await fetch(u, { headers: H, signal: AbortSignal.timeout(10000) }); if (!r.ok || !/html/.test(r.headers.get('content-type') ?? '')) return null; return { url: r.url, html: (await r.text()).slice(0, 5e6) }; } catch { return null; } };
const q = process.argv.slice(2);
const text = async (b) => { const g = (u, t) => get(u, null, t).catch(() => null);
  if (b.ats === 'greenhouse') return JSON.stringify([await g(`https://boards-api.greenhouse.io/v1/boards/${b.slug}`), (await g(`https://boards-api.greenhouse.io/v1/boards/${b.slug}/jobs?content=true`))?.jobs?.slice(0, 40)]);
  if (b.ats === 'lever') return JSON.stringify(await g(`https://api.${b.eu ? 'eu.' : ''}lever.co/v0/postings/${b.slug}?mode=json&limit=40`));
  if (b.ats === 'ashby') return JSON.stringify(await g(`https://api.ashbyhq.com/posting-api/job-board/${b.slug}`));
  return (await g(boardUrl(b), true)) ?? ''; };
await Promise.all(Array.from({ length: 20 }, async () => { while (q.length) { const h = q.shift(); try {
  const x = parseInput(h); const r = await resolve(x, page, get);
  if (!r.board) { console.log(`-        ${h}${r.other ? ` other=${boardUrl(r.other)}` : r.same ? ` same=${boardUrl(r.same)}` : ''}`); continue; }
  const [t, jobs] = await Promise.all([text(r.board), readBoard(r.board, get).catch(() => null)]);
  console.log(`${t.toLowerCase().includes(x.host) ? 'ok     ' : 'NOPROOF'}  ${h} -> ${boardUrl(r.board)} ${jobs?.length ?? 'none'} | ${jobs?.[0]?.title ?? ''}`);
} catch (e) { console.log(`ERR ${h} ${e.message}`); } } }));
process.exit(0);
