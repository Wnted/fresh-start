// The company list files (index-*.json.br). In memory: { words, boards: [slug, name, jobs, day checked, title word ids, place word ids, name was read (1)?] }.
// On disk the word ids are numbered by frequency, sorted and stored as steps: about 21% smaller. The order of a company's words is not kept.
import { brotliCompressSync, brotliDecompressSync } from 'node:zlib';

export function pack({ words, boards }) {
    const n = new Map();
    for (const b of boards) for (const l of [b[4], b[5]]) for (const i of l) n.set(i, (n.get(i) ?? 0) + 1);
    const order = [...n].sort((a, b) => b[1] - a[1]).map(([i]) => i); const id = new Map(order.map((w, i) => [w, i]));
    const steps = (l) => l.map((i) => id.get(i)).sort((a, b) => a - b).map((x, i, s) => (i ? x - s[i - 1] : x));
    return brotliCompressSync(JSON.stringify([order.map((i) => words[i]), boards.map(([s, name, jobs, day, , , ...r]) => [s, name, jobs, day, ...r]), boards.map((b) => steps(b[4])), boards.map((b) => steps(b[5]))]));
}

export function unpack(raw) {
    const o = JSON.parse(brotliDecompressSync(raw));
    if (!Array.isArray(o)) return o; // format until 2026-12-30
    const [words, boards, T, L] = o; const ids = (l) => { let at = 0; return l.map((x) => (at += x)); };
    return { words, boards: boards.map(([s, name, jobs, day, ...r], i) => [s, name, jobs, day, ids(T[i]), ids(L[i]), ...r]) };
}
