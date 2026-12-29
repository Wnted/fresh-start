import { BOARDS, findBoard, careerLinks } from './boards.js';

export function parseInput(text) {
    const s = String(text).trim();
    const board = findBoard(s);
    if (board) return { text: s, board };
    if (/\s/.test(s) || !/\./.test(s)) return { text: s, error: 'Give a company website or job board link, not a name.' };
    try {
        const u = new URL(/^https?:\/\//i.test(s) ? s : `https://${s}`);
        if (!/^https?:$/.test(u.protocol) || !/\.[a-z][a-z0-9-]*$/i.test(u.hostname)) throw new Error();
        return { text: s, url: u.href, host: u.hostname.replace(/^www\./, '') };
    } catch { return { text: s, error: 'Not a valid website.' }; }
}

const label = (host) => { const p = host.toLowerCase().split('.'); return p.length > 2 && /^(co|com|org|net|ac)$/.test(p.at(-2)) ? p.at(-3) : p.at(-2); };
const plain = (s) => s.toLowerCase().replace(/[^a-z0-9]/g, '');
/** Does the board's name fit the website? Careers pages also link boards of subsidiaries, partners and customers. */
export function fits(board, hosts) {
    const names = (board.ats === 'workday' ? board.slug.split('/').slice(1) : [board.slug]).map(plain);
    return hosts.some((h) => [plain(label(h)), plain(h)].some((w) => names.some((n) => n === w || (Math.min(n.length, w.length) >= 3 && (n.includes(w) || w.includes(n))))));
}
/** Greenhouse board named like the website. Only accepted with proof: its jobs live on the company's own site,
 *  or (sameName) the site already links to a sister board and the company name is the same. */
export async function ownBoard(host, get, sameName = false) {
    const name = label(host);
    let r; try { r = await get(`https://boards-api.greenhouse.io/v1/boards/${encodeURIComponent(name)}/jobs`); } catch { return null; }
    const j = r?.jobs?.[0]; if (!j) return null;
    let h = ''; try { h = new URL(j.absolute_url).hostname; } catch { /* no link */ }
    const onSite = h === host || h.endsWith(`.${host}`);
    return onSite || (sameName && (j.company_name ?? '').toLowerCase().replace(/[^a-z0-9]/g, '') === name) ? { ats: 'greenhouse', slug: name, eu: false } : null;
}

/** Finds the job board of a company. get(url) returns JSON, page(url) returns {url,html}; both null when missing. */
export async function resolve(x, page, get) {
    if (x.board) return { board: x.board };
    const r = await linked(x, page);
    const b = r.board; const sister = b?.ats === 'greenhouse' && b.slug.toLowerCase() !== label(x.host) && b.slug.toLowerCase().startsWith(label(x.host));
    if (b && !sister) return r;
    const own = await ownBoard(x.host, get, sister);
    return own ? { board: own } : r;
}
async function linked(x, page) {
    const tried = new Set(); let reached = false; let other = null; const hosts = [x.host];
    const ok = (b) => fits(b, hosts);
    const check = (b) => { if (b && !ok(b)) { other ??= b; return null; } return b; };
    const look = async (u) => {
        if (tried.has(u) || tried.size >= 9) return null;
        tried.add(u);
        const direct = check(findBoard(u)); if (direct) return { board: direct };
        const p = await page(u); if (!p) return null;
        reached = true;
        if (u === x.url) hosts.push(new URL(p.url).hostname.replace(/^www\./, '')); // renamed company: the homepage redirects
        const board = check(findBoard(p.url)) ?? check(findBoard(p.html, ok));
        return { board, page: p };
    };
    const first = await look(x.url); if (first?.board) return first;
    const root = `https://${x.host}`;
    const level1 = first?.page ? careerLinks(first.page.html, first.page.url).slice(0, 3) : [];
    const level2 = [];
    for (const u of [...level1, `${root}/careers`, `${root}/jobs`, `https://careers.${x.host}`]) {
        const r = await look(u); if (r?.board) return r;
        if (r?.page) level2.push(...careerLinks(r.page.html, r.page.url));
    }
    for (const u of level2.slice(0, 4)) { const r = await look(u); if (r?.board) return r; }
    return { board: null, reached, other };
}
export const readBoard = (b, get) => BOARDS[b.ats](b.slug, get, b.eu);
