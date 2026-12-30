// The company's own spelling of its name, from its job texts: a run of 1-6 words that joined together equals the slug ("insomniacookies" -> "Insomnia Cookies"). Null when it is written fewer than 2 times.
const flat = (s) => s.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
export function textName(slug, texts) {
    const count = new Map(); const targets = new Set([flat(slug), flat(slug.replace(/-\d$/, ''))].filter((t) => t.length > 2));
    for (const t of texts) {
        const w = [...t.matchAll(/[\p{L}\p{N}][\p{L}\p{N}&.+-]*/gu)].map((m) => [m[0], m.index]);
        for (let i = 0; i < w.length; i++) {
            let s = '';
            for (let k = i; k < Math.min(w.length, i + 6); k++) {
                if (k > i && !/^ ?$/.test(t.slice(w[k - 1][1] + w[k - 1][0].length, w[k][1]))) break; // only words side by side
                s += flat(w[k][0]); if (![...targets].some((x) => x.startsWith(s))) break;
                if (targets.has(s)) { const n = t.slice(w[i][1], w[k][1] + w[k][0].length).replace(/[.\-+&]+$/, ''); if (/\p{Lu}|\p{N}/u.test(n)) count.set(n, (count.get(n) ?? 0) + 1); }
            }
        }
    }
    const best = [...count].sort((a, b) => b[1] - a[1])[0];
    return best && best[1] >= 2 ? best[0] : null;
}
