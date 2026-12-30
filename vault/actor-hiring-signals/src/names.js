import { readFileSync } from 'node:fs';
import { brotliDecompressSync } from 'node:zlib';

const LEGAL = /[\s,]+(incorporated|inc|llc|l\.l\.c|ltd|limited|corp|corporation|plc|gmbh|gmbh & co\.? kg|ag|se|b\.?v|n\.?v|s\.?a|s\.?a\.?s|s\.?r\.?l|s\.?p\.?a|ab|oy|a\/s|aps|co)\.?$/i;
/** "Acme, Inc." and "ACME" -> "acme". The legal form at the end does not tell companies apart. */
export function plainName(s) {
    let t = String(s ?? '').normalize('NFKD').replace(/\p{M}/gu, '').replace(/[®™©]/g, '').trim();
    for (let old; old !== t;) { old = t; t = t.replace(LEGAL, ''); }
    return t.toLowerCase().replace(/&/g, 'and').replace(/[^\p{L}\p{N}]/gu, '');
}
/** Map of plain name -> [{ ats, slug, name }]. A board without a known name counts under its address. */
export function nameIndex(raw) {
    const m = new Map();
    for (const [ats, list] of Object.entries(raw)) {
        for (const [id, name] of list) { const eu = id.startsWith('eu:'); const slug = eu ? id.slice(3) : id; const k = plainName(name ?? slug); if (k) m.set(k, [...(m.get(k) ?? []), { ats, slug, eu, name: name ?? null }]); }
    }
    return m;
}
let index;
/** Boards whose company name is exactly this one. More than one: the caller must not choose. */
export function byName(text, m = (index ??= nameIndex(JSON.parse(brotliDecompressSync(readFileSync(new URL('./names.json.br', import.meta.url))))))) {
    return m.get(plainName(text)) ?? [];
}
