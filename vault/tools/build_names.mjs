// Company names -> job boards for product 3, from product 4's indexes. Run again after every refresh of the indexes, when no build is running.
// First drops copies: one company with several addresses for the same board (same name, job count, title and location words). They go to dead-<ats>.json, so a refresh does not bring them back.
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { brotliCompressSync } from 'node:zlib';
import { cleanName, notPublic } from '../actor-ats-jobs/src/match.js';
import { pack, unpack } from '../actor-ats-jobs/src/index-file.js';
const D = new URL('../actor-ats-jobs/src/', import.meta.url); const out = {}; let n = 0;
for (const f of readdirSync(D).filter((x) => /^index-.*\.json\.br$/.test(x))) {
    const u = new URL(f, D); const o = unpack(readFileSync(u)); const got = new Map(); const gone = [];
    const same = ([, name, n, , t, l]) => JSON.stringify([name, n, [...t].sort(), [...l].sort()]);
    // The shortest address stays, it is mostly the main one.
    for (const b of [...o.boards].sort((x, y) => x[0].length - y[0].length)) { if (!b[1] || b[2] < 5) continue; const k = same(b); if (got.has(k)) gone.push(b[0]); else got.set(k, b); }
    if (!gone.length) continue;
    const out = new Set(gone); o.boards = o.boards.filter((b) => !out.has(b[0])); writeFileSync(u, pack(o));
    const d = new URL(`./dead-${f.slice(6, -8)}.json`, import.meta.url); writeFileSync(d, JSON.stringify([...new Set([...(existsSync(d) ? JSON.parse(readFileSync(d)) : []), ...gone])]));
    console.log(f, 'copies dropped:', gone.join(' '));
}
for (const f of readdirSync(D).filter((x) => /^index-.*\.json\.br$/.test(x))) {
    // Without a name only the slug is known. A name that says the same as the slug is not stored twice.
    const ats = f.slice(6, -8); const dressed = ats === 'greenhouse' || ats === 'gem'; // "Careers at KKR" -> KKR, as in product 4
    const l = out[ats] = unpack(readFileSync(new URL(f, D))).boards.filter((b) => !dressed || !notPublic(b[1])).map(([s, name]) => (name ? [s, dressed ? cleanName(name, s) : name] : [s])); n += l.length;
}
const z = brotliCompressSync(JSON.stringify(out)); writeFileSync(new URL('../actor-hiring-signals/src/names.json.br', import.meta.url), z); console.log(n, 'companies', z.length, 'bytes');
