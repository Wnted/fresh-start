import { BOARDS, boardUrl, findBoard, careerLinks, ownSite } from './boards.js';
import { byName } from './names.js';
import { probe, readCareerSite } from './careersite.js';

/** Pasted lists: "a.com, b.com" -> two companies, only when every part looks like an address. */
export function split(text) {
    const s = String(text ?? '').trim(); const p = s.split(s.includes('/') ? /[\s;]+|,\s+/ : /[\s,;]+/).map((x) => x.replace(/,$/, '')).filter(Boolean);
    return p.length > 1 && p.every((x) => /\w\.\w/.test(x)) ? p : s ? [s] : [];
}
export function parseInput(text) {
    const s = String(text).trim().replace(/^[^\s/@]+@(?=[^\s/@]+$)/, ''); // jobs@acme.com -> acme.com
    const board = findBoard(s);
    if (board) return { text: s, board };
    if (/\s/.test(s) || !/\./.test(s)) return named(s);
    try {
        const u = new URL(/^https?:\/\//i.test(s) ? s : `https://${s}`);
        if (!/^https?:$/.test(u.protocol) || !/\.[a-z][a-z0-9-]*$/i.test(u.hostname)) throw new Error();
        return { text: s, url: u.href, host: u.hostname.replace(/^www\./, '') };
    } catch { return { text: s, error: 'Not a valid website.' }; }
}

/** A company name works only when exactly one known job board has it: names are not unique, and a guess would be sold as a fact. */
export function named(s, find = byName) {
    const l = /:\/\//.test(s) ? [] : find(s).map((b) => ({ ats: b.ats, slug: b.slug, eu: b.eu ?? false, name: b.name }));
    if (l.length === 1) { const { name, ...board } = l[0]; return { text: s, board, matchedName: name ?? board.slug }; }
    return { text: s, error: l.length ? `Several job boards have this company name. Use the link of the right one: ${l.slice(0, 5).map(boardUrl).join(' , ')}` : 'No known job board has exactly this company name. Give the company website or job board link instead.' };
}

const SITES = ['website', 'companywebsite', 'websiteurl', 'companywebsiteurl', 'domain', 'companydomain', 'homepage', 'homepageurl', 'careersurl', 'careerspage', 'careerspageurl', 'companyurl', 'site', 'url'];
// Profile and directory pages say nothing about the company's own website.
const NOT_OWN = /(^|\.)(linkedin|facebook|instagram|twitter|x|youtube|tiktok|google|goo|maps|yelp|crunchbase|glassdoor|indeed|apollo|wikipedia|yellowpages|trustpilot|linktr|bit|wa|t)\.(com|co|org|gl|ee|ly|me|[a-z]{2}|co\.[a-z]{2}|com\.[a-z]{2})$/i;
/** A row of another dataset -> company website or job board link as text, or null. Also looks inside `company` and `organization`. */
export function fromRow(row) {
    for (const o of [row, row?.company, row?.organization]) {
        if (!o || typeof o !== 'object') continue;
        const f = new Map(Object.entries(o).map(([k, v]) => [k.toLowerCase().replace(/[^a-z]/g, ''), v]));
        for (const k of SITES) {
            const v = f.get(k); if (typeof v !== 'string' || !v.trim()) continue;
            const x = parseInput(v); if (x.board || (x.host && !NOT_OWN.test(x.host))) return x.text;
        }
    }
    return null;
}

const label = (host) => { const p = host.toLowerCase().split('.'); return p.length > 2 && /^(co|com|org|net|ac)$/.test(p.at(-2)) ? p.at(-3) : p.at(-2); };
const plain = (s) => s.toLowerCase().replace(/[^a-z0-9]/g, '');
/** Is the short name part of the long one? Three letters turn up inside other words (ada in canada), so they must start it or follow go, get... */
const within = (long, short) => (short.length > 3 ? long.includes(short) : short.length === 3 && (long.startsWith(short) || new RegExp(`^(go|get|the|join|team|try|use|my|weare)${short}`).test(long)));
/** Does the board's name fit the website? Careers pages also link boards of subsidiaries, partners and customers. */
export function fits(board, hosts) {
    const names = (board.ats === 'workday' ? board.slug.split('/').slice(1) : [board.slug]).map(plain);
    return hosts.some((h) => [plain(label(h)), plain(h)].some((w) => names.some((n) => n === w || (n.length > w.length ? within(n, w) : within(w, n)))));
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

/** Boards named like the website, for companies whose site hides or blocks the link. Proof needed: the board's own text links to this
 *  website, or the website mentions that job system (named). Without proof the first one goes to maybe(), to show and not to charge. */
export async function namedBoard(host, get, { hosts = [host], named = new Set(), maybe = () => {} } = {}) {
    const name = label(host); if (!/^[\w-]{3,}$/.test(name)) return null;
    const proof = new RegExp(`[/@.](?:${[...new Set(hosts)].map((h) => h.replace(/[.]/g, '\\.')).join('|')})(?![\\w-]|\\.\\w)`, 'i');
    const says = (x) => proof.test(typeof x === 'string' ? x : JSON.stringify(x ?? ''));
    const ask = async (...a) => { try { return await get(...a); } catch { return null; } };
    const some = async (rows, text) => { for (const j of rows) if (says(await text(j))) return true; return false; };
    const gh = `https://boards-api.greenhouse.io/v1/boards/${name}`;
    // Each gives null when there is no such board (or it is empty), else whether its text proves the owner.
    const SYSTEMS = {
        greenhouse: async () => { const l = (await ask(`${gh}/jobs`))?.jobs ?? []; return l.length ? says(l[0].absolute_url) || says((await ask(gh))?.content) || some(l.slice(0, 3), async (j) => (await ask(`${gh}/jobs/${j.id}`))?.content) : null; },
        ashby: async () => { const l = (await ask(`https://api.ashbyhq.com/posting-api/job-board/${name}`))?.jobs ?? []; return l.length ? l.slice(0, 20).some((j) => says(j.descriptionHtml)) : null; },
        lever: async () => { const l = await ask(`https://api.lever.co/v0/postings/${name}?mode=json&limit=5`); return Array.isArray(l) && l.length ? l.some((j) => says([j.description, j.additional, j.lists])) : null; },
        ...(name.includes('_') ? {} : {
            personio: async () => { const x = await ask(`https://${name}.jobs.personio.de/xml`, null, true); return x?.includes('<position>') ? says(x) : null; },
            recruitee: async () => { const l = (await ask(`https://${name}.recruitee.com/api/offers/`))?.offers ?? []; return l.length ? l.slice(0, 20).some((j) => says([j.description, j.requirements, j.careers_url])) : null; },
            // robots.txt first, as in readBoard: some of these sites ask automated readers to stay away.
            teamtailor: async () => {
                const t = `https://${name}.teamtailor.com`; const rules = await ask(`${t}/robots.txt`, null, true);
                const x = rules && !/search=no/i.test(rules) ? await ask(`${t}/jobs.rss?per_page=20`, null, true) : null;
                return x?.includes('<item>') ? says(x.slice(x.indexOf('<item>'))) : null;
            },
        }),
    };
    let first = null;
    for (const [ats, look] of Object.entries(SYSTEMS)) {
        const p = await look(); if (p === null) continue;
        const b = { ats, slug: name, eu: false };
        if (p || named.has(ats)) return b;
        first ??= b;
    }
    if (first) maybe(first);
    return null;
}

/** Finds the job board of a company. get(url) returns JSON, page(url) returns {url,html}; both null when missing. */
export async function resolve(x, page, get, raw = null) {
    if (x.board) return { board: x.board };
    const r = await linked(x, page);
    const b = r.board; const sister = b?.ats === 'greenhouse' && b.slug.toLowerCase() !== label(x.host) && b.slug.toLowerCase().startsWith(label(x.host));
    if (b && !sister) return r;
    let same = null;
    const own = await ownBoard(x.host, get, sister) ?? (b ? null : await namedBoard(x.host, get, { ...r, maybe: (m) => { same = m; } }));
    if (own) return { board: own };
    return { ...r, same, ...(raw && !b ? await careerSite(r, raw) : {}) };
}
/** Last try: a career site of its own with job data on its pages. A site under another name (the parent company's) is only shown, not charged. */
export async function careerSite({ hosts = [], visited = [] }, raw) {
    const words = [...new Set(hosts.map((h) => plain(label(h))))]; let elsewhere = null;
    const near = (h) => words.some((w) => plain(label(h)) === w) ; const jobs = (h) => /job|career|karriere|werken/i.test(h);
    for (const h of [...new Set(visited)].sort((a, b) => jobs(b) - jobs(a) || near(b) - near(a)).slice(0, 5)) {
        let p; try { p = await probe(h, raw); } catch { continue; }
        if (!p) continue;
        const orgs = p.orgs.map(plain);
        // Jobs of several employers, none of them this company: an investor's, recruiter's or job portal's list.
        if (orgs.length >= 3 && !orgs.some((n) => words.some((w) => n === w || within(n, w)))) continue;
        const names = [plain(label(h)), ...orgs];
        if (words.some((w) => names.some((n) => n === w || within(n, w)))) return { board: { ats: 'careersite', slug: h, eu: false } };
        elsewhere ??= h;
    }
    return elsewhere ? { elsewhere } : {};
}
async function linked(x, page) {
    const tried = new Set(); const visited = new Set(); let reached = false; let other = null; const hosts = [x.host]; const named = new Set();
    const ok = (b) => fits(b, hosts);
    const check = (b) => { if (b && !ok(b)) { other ??= b; return null; } return b; };
    // Only on the company's own domain (or the same name with another ending: jobs.acme.com for acme.de), not on a site it links to.
    const own = (p) => { const b = ownSite(p.url, p.html); return b && hosts.some((h) => b.slug === h || b.slug.endsWith(`.${h}`) || (label(h).length > 3 && label(b.slug) === label(h))) ? b : null; };
    const look = async (u) => {
        if (tried.has(u) || tried.size >= 13) return null;
        tried.add(u);
        const direct = check(findBoard(u)); if (direct) return { board: direct };
        const p = await page(u); if (!p) return null;
        reached = true; visited.add(new URL(p.url).hostname);
        for (const [m] of p.html.matchAll(/personio|recruitee|teamtailor|greenhouse(?=\.io)|ashby(?=hq)|lever(?=\.co\b)/gi)) named.add(m.toLowerCase());
        if (u === x.url) hosts.push(new URL(p.url).hostname.replace(/^www\./, '')); // renamed company: the homepage redirects
        const board = check(findBoard(p.url)) ?? own(p) ?? check(findBoard(p.html, ok));
        return { board, page: p };
    };
    const first = await look(x.url); if (first?.board) return first;
    const root = `https://${x.host}`;
    const level1 = first?.page ? careerLinks(first.page.html, first.page.url).slice(0, 3) : [];
    const level2 = [];
    for (const u of level1) {
        const r = await look(u); if (r?.board) return r;
        if (r?.page) level2.push(...careerLinks(r.page.html, r.page.url));
    }
    // Usual addresses, asked side by side: dead websites would take minutes one after another.
    for (const r of await Promise.all([`${root}/careers`, `${root}/jobs`, `${root}/karriere`, `https://karriere.${x.host}`, `https://careers.${x.host}`, `https://career.${x.host}`, `https://jobs.${x.host}`].map(look))) {
        if (r?.board) return r;
        if (r?.page) level2.push(...careerLinks(r.page.html, r.page.url));
    }
    for (const u of level2.slice(0, 4)) { const r = await look(u); if (r?.board) return r; }
    // Investors and recruiters link boards of other companies: there the name of a job system says nothing about their own board.
    return { board: null, reached, other, hosts, visited: [...visited], named: other ? new Set() : named };
}
export const readBoard = (b, get, raw, pages) => (b.ats === 'careersite' ? readCareerSite(b.slug, raw, pages) : BOARDS[b.ats](b.slug, get, b.eu));
