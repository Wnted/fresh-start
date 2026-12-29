// One-off: old index-*.json -> index-*.json.br. Add --delete to remove the .json files afterwards (only when no old builder is running).
import { readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { brotliCompressSync } from 'node:zlib';
const D = new URL('../actor-ats-jobs/src/', import.meta.url); let sum = 0; let boards = 0;
for (const f of readdirSync(D).filter((x) => /^index-.*\.json$/.test(x))) {
    const b = readFileSync(new URL(f, D)); const z = brotliCompressSync(b); boards += JSON.parse(b).boards.length; sum += z.length;
    writeFileSync(new URL(`${f}.br`, D), z); if (process.argv[2] === '--delete') rmSync(new URL(f, D));
    console.log(f, b.length, '->', z.length);
}
console.log('boards', boards, 'bytes', sum, 'as base64', Math.ceil(sum * 4 / 3));
