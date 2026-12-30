// Company and job counts from the indexes -> written into both READMEs and seo.json (rounded down). Also shows the biggest boards per system (spam check) and the packed size (Apify: 3 MB of source files as base64). Run after every index refresh, before build_names.mjs. "show" = only print.
import { readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { brotliDecompressSync } from 'node:zlib';
const R = new URL('../', import.meta.url); const D = new URL('actor-ats-jobs/src/', R); let c = 0, j = 0, size = 0;
for (const f of readdirSync(D)) { const raw = readFileSync(new URL(f, D)); size += raw.length * 4 / 3; if (!/^index-/.test(f)) continue;
    const b = JSON.parse(brotliDecompressSync(raw)).boards; const n = b.reduce((a, x) => a + x[2], 0); c += b.length; j += n;
    console.log(f.slice(6, -8), b.length, n, '|', [...b].sort((x, y) => y[2] - x[2]).slice(0, 6).map((x) => `${x[1] ?? x[0]} ${x[2]}`).join(', ')); }
const co = (Math.floor(c / 500) * 500).toLocaleString('en-US'); const jo = (Math.floor(j / 1000) * 1000).toLocaleString('en-US');
console.log('companies', c, '->', co, 'jobs', j, '->', jo, 'base64 MB', (size / 1e6).toFixed(2));
if (process.argv[2] !== 'show') for (const [f, re, to] of [
    ['actor-ats-jobs/README.md', /\*\*[\d,]+ companies\*\* \(about [\d,]+ open jobs/, `**${co} companies** (about ${jo} open jobs`],
    ['actor-hiring-signals/README.md', /list of about [\d,]+ companies/, `list of about ${co} companies`],
    ['tools/seo.json', /from [\d,]+\+ company career sites/, `from ${co}+ company career sites`]]) {
    const u = new URL(f, R); const s = readFileSync(u, 'utf8'); if (!re.test(s)) throw new Error(`text not found in ${f}`); writeFileSync(u, s.replace(re, to)); }
