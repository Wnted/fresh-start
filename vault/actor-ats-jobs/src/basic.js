// Small helpers. This file and careersite.js are the same in actor-hiring-signals and actor-ats-jobs: change both.
export const iso = (x) => { const d = new Date(typeof x === 'string' ? x.replace(' UTC', 'Z').replace(/^(\S+) (\S+Z)$/, '$1T$2') : x); return x == null || Number.isNaN(+d) ? null : d.toISOString().slice(0, 10); };
const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
export const unescape = (t) => t.replace(/&(#x?[\da-f]+|\w+);/gi, (m, e) => {
    if (e[0] !== '#') return ENT[e.toLowerCase()] ?? m;
    const n = /^#x/i.test(e) ? parseInt(e.slice(2), 16) : Number(e.slice(1));
    return n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : m;
});
export const join = (a, by = ', ') => [...new Set(a.map((x) => x?.trim()).filter(Boolean))].join(by) || null;
export const label = (host) => { const p = host.toLowerCase().split('.'); return p.length > 2 && /^(co|com|org|net|ac)$/.test(p.at(-2)) ? p.at(-3) : p.at(-2); };
export const plain = (s) => s.toLowerCase().replace(/[^a-z0-9]/g, '');
/** Is the short name part of the long one? Three letters turn up inside other words (ada in canada), so they must start it or follow go, get... */
export const within = (long, short) => (short.length > 3 ? long.includes(short) : short.length === 3 && (long.startsWith(short) || new RegExp(`^(go|get|the|join|team|try|use|my|weare)${short}`).test(long)));
export function careerLinks(html, base) {
    const out = new Set();
    for (const [, href, text] of html.matchAll(/<a\b[^>]*?href=["']([^"']+)["'][^>]*>([\s\S]{0,200}?)<\/a>/gi)) {
        if (!/career|jobs?\b|join[- ]?(us|our|the)|hiring|work[- ](with|for|at)[- ]|vacanc|vacature|karriere|stellen(angebote|markt)|offene[- ]stellen|recrutement|nous[- ]rejoindre|lavora[- ]con|empleo|trabaja|lediga|open[- ]?(roles|positions)/i.test(`${href} ${text.replace(/<[^>]+>/g, ' ')}`)) continue;
        try { const u = new URL(href, base); if (/^https?:$/.test(u.protocol)) { u.hash = ''; out.add(u.href); } } catch { /* bad link */ }
    }
    return [...out];
}
/** Pages about the company on its own website: some small companies link their job board only there. */
export function aboutLinks(html, base) {
    const out = new Set(); const h = new URL(base).hostname;
    for (const [, href] of html.matchAll(/<a\b[^>]*?href=["']([^"'#?]+)["']/gi)) {
        try { const u = new URL(href, base); if (u.hostname === h && /^\/([a-z]{2}\/)?(about([-_]?us)?|company|team|our-team|ueber-uns|uber-uns|unternehmen|over-ons)\/?$/i.test(u.pathname)) out.add(u.href.replace(/\/$/, '')); } catch { /* bad link */ }
    }
    return [...out].slice(0, 2);
}
/** Some websites only work with "www.": the address to try when there was no connection at all (a refusal such as 403 is an answer). */
export const withWww = (url, error) => { const u = new URL(url); if (error?.name === 'TimeoutError' || /^www\./.test(u.hostname) || u.hostname.split('.')[0] !== label(u.hostname)) return null; u.hostname = `www.${u.hostname}`; return u.href; };
/** No such address, or nothing answers there a second time: asking again only costs time. k = tries before this one. */
export const noHost = (error, k) => /^(ENOTFOUND|ECONNREFUSED)$/.test(error?.cause?.code) || (k > 0 && error?.cause?.code === 'UND_ERR_CONNECT_TIMEOUT');
/** datadoghq.com -> datadog, getharvest.com -> harvest: what many companies add to their name to get a free address. */
export const shorter = (name) => { const s = name.replace(/(.{4,})(hq|app|inc)$/, '$1').replace(/^(get|try|use|join)-?(?=.{4,})/, ''); return s === name ? null : s; };
