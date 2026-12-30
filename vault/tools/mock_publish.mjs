// Runs publish.mjs against a small fake Apify. Usage: node mock_publish.mjs  (REFUSE=1: the fake refuses our categories)
import { createServer } from 'node:http'; import { spawn } from 'node:child_process';
const actors = {}; let bad = [];
const s = createServer((q, r) => { let b = ''; q.on('data', (c) => b += c); q.on('end', () => {
    const u = q.url.split('?')[0], j = b ? JSON.parse(b) : {}; const out = (d, c = 200) => { r.writeHead(c); r.end(JSON.stringify(c < 400 ? (Array.isArray(d) ? d : { data: d }) : { error: { message: d } })); };
    if (u === '/users/me') return out({ username: 'tester' });
    if (u === '/actors') { const a = { id: 'id' + Object.keys(actors).length, ...j }; actors[a.id] = a;
        const t = j.versions[0].sourceFiles.find((f) => f.name === 'README.md').content; if (/\{\{/.test(t) || !t.includes(`tester/${j.name}`) || !t.includes(`tester~${j.name}`)) bad.push(j.name + ': README placeholder'); return out(a); }
    if (/builds$|runs$/.test(u)) return out({ id: 'x' });
    if (/actor-(builds|runs)/.test(u)) return out({ status: 'SUCCEEDED', defaultDatasetId: 'd' });
    if (/datasets/.test(u)) return out([{ ok: 1 }]);
    const a = actors[u.split('/')[2]]; if (!a) return out('none', 404);
    if (q.method === 'PUT') { if (process.env.REFUSE && j.categories) return out('Invalid categories', 400); Object.assign(a, j); }
    out(a); }); });
s.listen(0, () => { const p = spawn(process.execPath, [new URL('publish.mjs', import.meta.url).pathname], { env: { ...process.env, APIFY_TOKEN: 'fake', APIFY_API_BASE: `http://127.0.0.1:${s.address().port}` }, stdio: 'inherit' });
    p.on('exit', (c) => { for (const a of Object.values(actors)) console.log(a.name, Object.entries(a.pricingInfos.at(-1).pricingPerEvent.actorChargeEvents).map(([k, e]) => `${k} ${e.eventPriceUsd}`).join(', '), '| public', a.isPublic, '|', a.seoTitle, '|', a.categories); console.log('exit', c, 'problems', bad); s.close(); }); });
