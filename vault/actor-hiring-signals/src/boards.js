// Official public job board APIs. Each returns [{id,title,department,location,url,postedAt}] or null when the board does not exist.
const enc = encodeURIComponent;
const iso = (x) => { const d = new Date(typeof x === 'string' ? x.replace(' UTC', 'Z').replace(/^(\S+) (\S+Z)$/, '$1T$2') : x); return x == null || Number.isNaN(+d) ? null : d.toISOString().slice(0, 10); };
const job = (id, title, department, location, url, posted) => ({ id: String(id), title: (title ?? '').trim(), department: department || null, location: location || null, url: url || null, postedAt: iso(posted) });

/** "Posted 6 Days Ago" -> date. "30+" has no exact date. */
export function workdayDate(s, now = Date.now()) {
    const m = /today/i.test(s) ? 0 : /yesterday/i.test(s) ? 1 : Number(/(\d+) days? ago/i.exec(s)?.[1] ?? NaN);
    return Number.isNaN(m) ? null : new Date(now - m * 864e5).toISOString();
}
export const BOARDS = {
    // slug = host/tenant/site. The list is paged and can shift while we read it, so an incomplete read is repeated and never returned.
    workday: async (s, get) => {
        const [host, tenant, site] = s.split('/');
        const base = `https://${host}/${/myworkdaysite/i.test(host) ? `recruiting/${tenant}/` : ''}${site}`;
        const found = new Map(); let total = 0;
        for (let round = 0; round < 2; round++) {
            let rows = 0;
            for (let o = 0; !o || o < total; o += 20) {
                const r = await get(`https://${host}/wday/cxs/${tenant}/${site}/jobs`, { appliedFacets: {}, limit: 20, offset: o, searchText: '' });
                if (!r?.jobPostings) { if (o) throw new Error('job board stopped answering halfway'); return null; }
                if (!o) total = r.total ?? 0; // later pages say 0
                if (total >= 2000) throw Object.assign(new Error('This Workday site has 2,000 or more roles, more than Workday lists'), { permanent: true });
                rows += r.jobPostings.length;
                for (const j of r.jobPostings) if (j.externalPath) found.set(j.externalPath, j);
            }
            if (found.size >= total) break;
            if (round && rows < total) throw new Error('job board changed while reading');
        }
        return [...found].map(([p, j]) => ({
            ...job(/_([^_/]+)$/.exec(p)?.[1] ?? p, j.title, null, j.locationsText, base + p, workdayDate(j.postedOn ?? '')),
            ...(/30\+/.test(j.postedOn ?? '') ? { postedOver30DaysAgo: true } : {}),
        }));
    },
    greenhouse: async (s, get) => {
        const [r, dep] = await Promise.all([get(`https://boards-api.greenhouse.io/v1/boards/${enc(s)}/jobs`), get(`https://boards-api.greenhouse.io/v1/boards/${enc(s)}/departments`)]);
        if (!r) return null;
        const by = new Map((dep?.departments ?? []).flatMap((d) => d.jobs.map((j) => [j.id, d.name])));
        return r.jobs.map((j) => job(j.id, j.title, by.get(j.id), j.location?.name, j.absolute_url, j.first_published));
    },
    lever: async (s, get, eu) => {
        const r = await get(`https://api.${eu ? 'eu.' : ''}lever.co/v0/postings/${enc(s)}?mode=json`);
        return Array.isArray(r) ? r.map((j) => job(j.id, j.text, j.categories?.department ?? j.categories?.team, j.categories?.location, j.hostedUrl, j.createdAt)) : null;
    },
    ashby: async (s, get) => {
        const r = await get(`https://api.ashbyhq.com/posting-api/job-board/${enc(s)}`);
        return r ? r.jobs.filter((j) => j.isListed !== false).map((j) => job(j.id, j.title, j.department ?? j.team, j.location, j.jobUrl, j.publishedAt)) : null;
    },
    smartrecruiters: async (s, get) => {
        const all = [];
        for (let o = 0; ; o += 100) {
            const r = await get(`https://api.smartrecruiters.com/v1/companies/${enc(s)}/postings?limit=100&offset=${o}`);
            if (!r?.content) { if (o) throw new Error('job board stopped answering halfway'); return null; }
            // This API also answers "0 jobs" for companies that do not exist.
            if (!r.totalFound) return null;
            all.push(...r.content.map((j) => job(j.id, j.name, j.department?.label ?? j.function?.label, j.location?.fullLocation?.replace(/, ,/g, ','), `https://jobs.smartrecruiters.com/${enc(s)}/${j.id}`, j.releasedDate)));
            if (!r.content.length || o + 100 >= r.totalFound) return all;
        }
    },
    recruitee: async (s, get) => {
        const r = await get(`https://${s}.recruitee.com/api/offers/`);
        return r?.offers ? r.offers.map((j) => job(j.id, j.title, j.department, j.location, j.careers_url, j.published_at ?? j.created_at)) : null;
    },
    workable: async (s, get) => {
        const r = await get(`https://apply.workable.com/api/v1/widget/accounts/${enc(s)}`);
        return r?.jobs ? r.jobs.map((j) => job(j.shortcode, j.title, j.department, [j.city, j.country].filter(Boolean).join(', '), j.url, j.published_on)) : null;
    },
};

const PATTERNS = [
    ['greenhouse', /(?:job-boards|boards|boards-api)(?:\.eu)?\.greenhouse\.io\/(?:v1\/boards\/)?(?:embed\/job_(?:board|app)(?:\/js)?\?(?:[^"'\s]*?&(?:amp;)?)?for=)?([\w-]+)/gi],
    ['lever', /(?:jobs|api)\.(eu\.)?lever\.co\/(?:v0\/postings\/)?([\w.-]+)/gi],
    ['ashby', /(?:jobs\.ashbyhq\.com|api\.ashbyhq\.com\/posting-api\/job-board)\/([\w.%-]+)/gi],
    ['smartrecruiters', /(?:jobs|careers)\.smartrecruiters\.com\/([\w-]+)/gi],
    ['smartrecruiters', /api\.smartrecruiters\.com\/v1\/companies\/([\w-]+)/gi],
    ['recruitee', /([\w-]+)\.recruitee\.com/gi],
    ['workable', /apply\.workable\.com\/(?:api\/v1\/widget\/accounts\/)?([\w-]+)/gi],
];
const WORKDAY = /([\w-]+)\.(wd\d+)\.myworkdayjobs\.com\/(?:wday\/cxs\/[\w-]+\/)?(?:[a-z]{2}-[a-z]{2}\/)?([\w-]+)|(wd\d+\.myworkdaysite\.com)\/(?:[a-z]{2}-[a-z]{2}\/)?recruiting\/([\w-]+)\/([\w-]+)/gi;
const NOT_A_BOARD = new Set(['embed', 'api', 'www', 'js', 'v1', 'v0', 'static', 'assets', 'cdn', 'j', 'internal', 'favicon.ico', 'robots.txt', 'careers', 'jobs', 'support', 'docs', 'oneclick-ui']);

/** The job board linked most often in a text, or null. Boards for which prefer() is true go first. */
export function findBoard(text, prefer = () => false) {
    const n = new Map();
    for (const [ats, re] of PATTERNS) {
        for (const m of String(text).replace(/\\\//g, '/').replace(/\\u002F/gi, '/').matchAll(re)) {
            const eu = ats === 'lever' && !!m[1];
            let slug = ats === 'lever' ? m[2] : m[1];
            try { slug = decodeURIComponent(slug); } catch { /* keep as is */ }
            if (NOT_A_BOARD.has(slug.toLowerCase())) continue;
            const k = `${ats}|${slug.toLowerCase()}`;
            const o = n.get(k) ?? { ats, slug, eu, c: 0 };
            o.c++; n.set(k, o);
        }
    }
    for (const m of String(text).replace(/\\\//g, '/').replace(/\\u002F/gi, '/').matchAll(WORKDAY)) {
        const site = m[3] ?? m[6];
        if (/^(wday|login|[a-z]{2}-[a-z]{2})$/i.test(site)) continue;
        const slug = m[1] ? `${m[1]}.${m[2]}.myworkdayjobs.com/${m[1]}/${site}` : `${m[4]}/${m[5]}/${site}`;
        const k = `workday|${slug.toLowerCase()}`;
        const o = n.get(k) ?? { ats: 'workday', slug, eu: false, c: 0 };
        o.c++; n.set(k, o);
    }
    const best = [...n.values()].sort((a, b) => prefer(b) - prefer(a) || b.c - a.c)[0];
    return best ? { ats: best.ats, slug: best.slug, eu: best.eu } : null;
}

/** Public address of a board. */
export const boardUrl = ({ ats, slug, eu }) => {
    if (ats === 'workday') { const [h, t, s] = slug.split('/'); return `https://${h}/${/myworkdaysite/i.test(h) ? `recruiting/${t}/` : ''}${s}`; }
    if (ats === 'recruitee') return `https://${slug}.recruitee.com`;
    return `https://${{ greenhouse: 'boards.greenhouse.io', lever: eu ? 'jobs.eu.lever.co' : 'jobs.lever.co', ashby: 'jobs.ashbyhq.com', smartrecruiters: 'jobs.smartrecruiters.com', workable: 'apply.workable.com' }[ats]}/${enc(slug)}`;
};

/** Links on a page that look like the careers page. */
export function careerLinks(html, base) {
    const out = new Set();
    for (const [, href, text] of html.matchAll(/<a\b[^>]*?href=["']([^"']+)["'][^>]*>([\s\S]{0,200}?)<\/a>/gi)) {
        if (!/career|jobs?\b|join-?us|hiring|vacatures|karriere|open-?(roles|positions)/i.test(`${href} ${text.replace(/<[^>]+>/g, ' ')}`)) continue;
        try { const u = new URL(href, base); if (/^https?:$/.test(u.protocol)) { u.hash = ''; out.add(u.href); } } catch { /* bad link */ }
    }
    return [...out];
}
