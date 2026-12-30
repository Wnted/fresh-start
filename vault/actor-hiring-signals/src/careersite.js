// Career sites on the company's own address: robots.txt -> sitemap -> job pages that carry schema.org JobPosting data
// (JSON-LD or microdata), which companies publish so that search engines can read their jobs.
import { gunzipSync } from 'node:zlib';
import { iso, join, unescape } from './boards.js';

export const MAX_ROLES = 400;
const MAX_MAPS = 25;
const MAX_MS = 150000; // for one site: a slow one must not hold up the whole run
const stop = (m) => Object.assign(new Error(m), { permanent: true });

/** Rules of robots.txt for us: group "hiringsignals" if there is one, else "*". */
export function robots(text) {
    const groups = []; let g = null; const maps = [];
    for (const line of String(text ?? '').split(/\r?\n/)) {
        const m = /^\s*([\w-]+)\s*:\s*(.*?)\s*(?:#.*)?$/.exec(line); if (!m) continue;
        const k = m[1].toLowerCase(); const v = m[2];
        if (k === 'sitemap') { maps.push(v); continue; }
        if (k === 'user-agent') { if (!g || g.rules.length || g.delay) groups.push(g = { agents: [], rules: [], delay: 0 }); g.agents.push(v.toLowerCase()); } else if (!g) continue;
        else if (k === 'crawl-delay') g.delay = Number(v) || 0;
        else if ((k === 'allow' || k === 'disallow') && v) g.rules.push({ allow: k === 'allow', len: v.length, re: new RegExp(`^${v.replace(/[.+?^{}()|[\]\\]/g, '\\$&').replace(/\*+/g, '.*').replace(/\$(?!$)/g, '\\$')}`) });
    }
    const own = groups.filter((x) => x.agents.includes('hiringsignals')); const mine = own.length ? own : groups.filter((x) => x.agents.includes('*'));
    const rules = mine.flatMap((x) => x.rules);
    return {
        maps, delay: Math.max(0, ...mine.map((x) => x.delay)),
        ok: (url) => { const u = new URL(url); const p = u.pathname + u.search; const hit = rules.filter((r) => r.re.test(p)).sort((a, b) => b.len - a.len || b.allow - a.allow)[0]; return !hit || hit.allow; },
    };
}

const WORD = /^(jobs?|careers?|karriere|stellen\w*|vacanc\w*|vacatures?|positions?|openings?|job-?openings?|opportunit\w*|offres?|emplois?|empleos?|job-?details?|job-?search|requisitions?)$/i;
/** Address of one job: a word such as jobs or vacancies, and something specific after it. */
export function jobLike(url) {
    let p; try { p = new URL(url).pathname; } catch { return false; }
    const s = p.split('/').filter(Boolean); const at = s.findIndex((x) => WORD.test(x));
    return at >= 0 && at < s.length - 1 && s.slice(at + 1).some((x) => x.length >= 6) && !/\.(?!html?$|aspx?$|php$)\w{2,4}$/i.test(p) && !/\/(categor(y|ies)|locations?|teams?|departments?|stories|blog|news|faq|events?)(\/|$)/i.test(p);
}
/** Number in the address that stays the same in every language. Five digits can be a ZIP code. */
export const jobNumber = (url) => (decodeURIComponentSafe(new URL(url).pathname + new URL(url).search).match(/[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}|\d{6,}/gi) ?? []).at(-1)?.toLowerCase() ?? null;
function decodeURIComponentSafe(s) { try { return decodeURIComponent(s); } catch { return s; } }
const locale = (url) => new URL(url).pathname.split('/').slice(1, 4).filter((x) => /^[a-z]{2}([-_][a-z]{2})?$/i.test(x)).join('/').toLowerCase();
export const jobId = (url) => jobNumber(url) ?? decodeURIComponentSafe(new URL(url).pathname).replace(/\/$/, '');

/** The same job in several languages counts once: by its number, or else only the language with the most jobs is read. */
export function oneLanguage(urls) {
    const by = new Map(); for (const u of [...new Set(urls)].sort()) { const l = locale(u); by.set(l, [...(by.get(l) ?? []), u]); }
    const groups = [...by].sort(([a, x], [b, y]) => y.length - x.length || /en/.test(b) - /en/.test(a) || a.localeCompare(b));
    if (groups.length < 2) return groups[0]?.[1] ?? [];
    const out = [...groups[0][1]]; const known = new Set(out.map(jobNumber));
    for (const [, l] of groups.slice(1)) for (const u of l) { const n = jobNumber(u); if (n && !known.has(n)) out.push(u); }
    return out;
}

const list = (x) => (Array.isArray(x) ? x : x == null ? [] : [x]);
const str = (x) => (typeof x === 'string' ? unescape(unescape(x)).replace(/<[^>]+>/g, ' ').replace(/[\s\u00ad]+/g, ' ').trim() || null : null);
const place = (l) => { const a = l?.address ?? l; if (typeof a === 'string') return str(a); const c = a?.addressCountry; return join([str(a?.addressLocality), str(a?.addressRegion), str(typeof c === 'object' ? c?.name : c)]); };
/** The one job a page describes, or null. A page with several jobs is a list, not a job. */
export function posting(html) {
    const found = [];
    const walk = (x, d = 0) => { if (!x || typeof x !== 'object' || d > 6) return; if (Array.isArray(x)) { x.forEach((y) => walk(y, d + 1)); return; } if (list(x['@type']).includes('JobPosting')) found.push(x); else for (const k of ['@graph', 'mainEntity', 'itemListElement', 'item']) walk(x[k], d + 1); };
    for (const [, t] of html.matchAll(/<script\b[^>]{0,300}ld\+json[^>]{0,300}>([\s\S]*?)<\/script>/gi)) {
        if (!t.includes('JobPosting')) continue;
        const s = t.replace(/^\s*(?:<!--|\/\/\s*<!\[CDATA\[|<!\[CDATA\[)/, '').replace(/(?:-->|(?:\/\/\s*)?\]\]>)\s*$/, '');
        try { walk(JSON.parse(s)); } catch { try { walk(JSON.parse(s.replace(/[\u0000-\u001f]+/g, ' '))); } catch { /* broken data */ } }
    }
    if (found.length > 1) return null;
    if (found.length) {
        const j = found[0]; const org = j.hiringOrganization;
        const title = str(j.title ?? j.name); if (!title) return null;
        return { title, department: str(list(j.occupationalCategory).find((x) => typeof x === 'string' && !/^[\d.,\s-]+$/.test(x))), location: join(list(j.jobLocation).slice(0, 10).map(place), '; '), posted: iso(j.datePosted), until: iso(j.validThrough || null), org: str(typeof org === 'object' ? org?.name : org) };
    }
    if ((html.match(/itemtype=["']https?:\/\/schema\.org\/JobPosting["']/gi) ?? []).length !== 1) return null;
    const prop = (n) => { const m = new RegExp(`<(\\w+)\\b[^>]{0,400}\\bitemprop=["']${n}["']([^>]{0,400})>([^<]{0,300})`, 'i').exec(html); return m ? str(/\bcontent=["']([^"']*)["']/i.exec(m[0].slice(0, m[0].indexOf('>') + 1))?.[1] ?? m[3]) : null; };
    const title = prop('title') ?? str(/<meta\b[^>]{0,200}property=["']og:title["'][^>]{0,50}content="([^"]{1,300})"/i.exec(html)?.[1]); if (!title) return null;
    return { title, department: null, location: join([prop('addressLocality'), prop('addressRegion'), prop('addressCountry')]) ?? prop('address') ?? prop('streetAddress'), posted: iso(prop('datePosted')), until: iso(prop('validThrough')), org: prop('hiringOrganization') };
}

/** Addresses of all jobs in the sitemaps of a site. raw(url) gives {url,body}, null when it does not exist, and throws when it could not be read. */
export async function jobAddresses(host, raw) {
    const root = `https://${host}`; const rb = await raw(`${root}/robots.txt`); const rules = robots(rb && !/<html/i.test(rb.body) ? rb.body : '');
    const bare = (h) => h.replace(/^www\./, '');
    const rank = (u) => (/job|career|karriere|vaca|stell/i.test(u) ? 0 : /product|image|video|news|blog|categor|store|article/i.test(u) ? 2 : 1);
    const order = (l) => [...new Set(l)].sort((a, b) => rank(a) - rank(b));
    let queue = order(rules.maps.length ? rules.maps : [`${root}/sitemap.xml`]); const seen = new Set(); const urls = []; let cut = false;
    while (queue.length && seen.size < MAX_MAPS) {
        const next = queue.splice(0, Math.min(4, MAX_MAPS - seen.size)).filter((u) => /^https?:/i.test(u) && !seen.has(u) && rules.ok(u)); next.forEach((u) => seen.add(u));
        for (const m of await Promise.all(next.map((u) => raw(u)))) {
            if (!m) continue;
            const locs = [...m.body.matchAll(/<loc>\s*(?:<!\[CDATA\[)?\s*([^<\]\s]+)/gi)].map((x) => unescape(x[1]));
            if (/<sitemapindex/i.test(m.body.slice(0, 2000))) queue = order([...queue, ...locs]);
            else for (const u of locs) if (jobLike(u) && bare(new URL(u).hostname) === bare(host) && rules.ok(u)) urls.push(u);
        }
    }
    // What was left out may hold jobs: then "closed" could be wrong.
    if (queue.some((u) => rank(u) === 0 && !seen.has(u))) cut = true;
    return { urls: oneLanguage(urls), delay: rules.delay, cut };
}
export const unpack = (body) => (body[0] === 31 && body[1] === 139 ? gunzipSync(body, { maxOutputLength: 6e7 }) : body).toString();

/** Is this a career site with job data? Looks at a few pages. Gives the company names found on them, or null. */
export async function probe(host, raw) {
    const { urls } = await jobAddresses(host, raw); if (!urls.length) return null;
    const pick = [...new Set([0, 0.2, 0.4, 0.6, 0.8, 0.99].map((f) => urls[Math.floor(f * urls.length)]))];
    const l = (await Promise.all(pick.map(async (u) => { try { const p = await raw(u); return p && posting(p.body); } catch { return null; } }))).filter(Boolean);
    return l.length * 3 >= pick.length ? { orgs: [...new Set(l.map((j) => j.org).filter(Boolean))] } : null;
}

/** All open jobs. pages = what is remembered from the last run ({address: job or 0}); it is brought up to date here, so only new pages are read. */
export async function readCareerSite(host, raw, pages = {}, today = new Date().toISOString().slice(0, 10), ms = MAX_MS) {
    const { urls, delay, cut } = await jobAddresses(host, raw);
    if (!urls.length) throw new Error('The sitemap of this career site lists no jobs at the moment');
    if (cut || urls.length > MAX_ROLES) throw stop(`This career site lists ${cut ? 'too many pages' : `${urls.length} job pages`}. Career sites without a supported job board are read up to ${MAX_ROLES} roles`);
    const old = new Map(Object.entries(pages)); for (const k of Object.keys(pages)) delete pages[k];
    const empty = urls.filter((u) => old.get(u) === 0).length;
    const todo = [];
    for (const u of urls) { const p = old.get(u); if (p === undefined || (p === 0 && empty <= 30) || (p && p.until && p.until < today)) todo.push(u); else pages[u] = p; }
    if (delay && todo.length * delay > 240) throw stop(`This career site asks for ${delay} seconds between pages, too slow for its ${todo.length} job pages`);
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    let failed = null; const end = Date.now() + ms;
    await Promise.all(Array.from({ length: delay ? 1 : 4 }, async () => {
        while (todo.length && !failed) {
            if (Date.now() > end) { failed = stop(`This career site answers slowly: ${todo.length} of its ${urls.length} job pages are left. What was read is kept, so run it again to finish`); break; }
            const u = todo.shift();
            try { const p = await raw(u); pages[u] = (p && posting(p.body)) || 0; } catch (e) { failed = e; }
            if (delay) await wait(delay * 1000);
        }
    }));
    if (failed) throw failed;
    const jobs = new Map(); let any = false; const same = new Set();
    for (const u of urls) {
        const j = pages[u]; if (!j) continue; any = true;
        if (j.until && j.until < today) continue;
        const id = jobId(u); if (jobs.has(id)) continue;
        // Without numbers a job can be listed twice in the same language group: same title, place and day.
        const twin = jobNumber(u) ? null : `${j.title}|${j.location}|${j.posted}`; if (twin && same.has(twin)) continue; same.add(twin);
        jobs.set(id, { id, title: j.title, department: j.department ?? null, location: j.location ?? null, url: u, postedAt: j.posted ?? null });
    }
    if (!any) throw new Error('The job pages of this career site hold no job data at the moment');
    return [...jobs.values()];
}
