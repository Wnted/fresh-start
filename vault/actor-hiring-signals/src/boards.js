// Official public job board APIs. Each returns [{id,title,department,location,url,postedAt}] or null when the board does not exist.
const enc = encodeURIComponent;
export const iso = (x) => { const d = new Date(typeof x === 'string' ? x.replace(' UTC', 'Z').replace(/^(\S+) (\S+Z)$/, '$1T$2') : x); return x == null || Number.isNaN(+d) ? null : d.toISOString().slice(0, 10); };
const job = (id, title, department, location, url, posted) => ({ id: String(id), title: (title ?? '').trim(), department: department || null, location: location || null, url: url || null, postedAt: iso(posted) });

const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
export const unescape = (t) => t.replace(/&(#x?[\da-f]+|\w+);/gi, (m, e) => {
    if (e[0] !== '#') return ENT[e.toLowerCase()] ?? m;
    const n = /^#x/i.test(e) ? parseInt(e.slice(2), 16) : Number(e.slice(1));
    return n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : m;
});
const tag = (xml, t) => unescape(new RegExp(`<${t}>(?:\\s*<!\\[CDATA\\[)?([\\s\\S]*?)(?:\\]\\]>\\s*)?</${t}>`).exec(xml)?.[1] ?? '').trim() || null;
export const join = (a, by = ', ') => [...new Set(a.map((x) => x?.trim()).filter(Boolean))].join(by) || null;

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
    // slug = name on recruitee.com, or the company's own career site address (with a dot).
    recruitee: async (s, get) => {
        const r = await get(`https://${s.includes('.') ? s : `${s}.recruitee.com`}/api/offers/`);
        return r?.offers ? r.offers.map((j) => job(j.id, j.title, j.department, j.location, j.careers_url, j.published_at ?? j.created_at)) : null;
    },
    workable: async (s, get) => {
        const r = await get(`https://apply.workable.com/api/v1/widget/accounts/${enc(s)}`);
        return r?.jobs ? r.jobs.map((j) => job(j.shortcode, j.title, j.department, [j.city, j.country].filter(Boolean).join(', '), j.url, j.published_on)) : null;
    },
    personio: async (s, get) => {
        const x = await get(`https://${s}.jobs.personio.de/xml`, null, true);
        if (!x?.includes('<workzag-jobs')) return null;
        return [...x.matchAll(/<position>([\s\S]*?)<\/position>/g)].map(([, p]) => {
            const b = p.replace(/<(jobDescriptions|jobDescriptionCombined)>[\s\S]*?<\/\1>/g, '');
            return job(tag(b, 'id'), tag(b, 'name'), tag(b, 'department'), join([...b.matchAll(/<office>([^<]*)<\/office>/g)].map((m) => unescape(m[1])), '; '), `https://${s}.jobs.personio.de/job/${tag(b, 'id')}`, tag(b, 'createdAt'));
        });
    },
    // slug = name on teamtailor.com, or the company's own career site address (with a dot).
    teamtailor: async (s, get) => {
        const base = `https://${s.includes('.') ? s : `${s}.teamtailor.com`}`;
        if (/search=no/i.test(await get(`${base}/robots.txt`, null, true) ?? '')) throw Object.assign(new Error('This career site asks automated readers to stay away (robots.txt)'), { permanent: true });
        const items = new Map();
        for (let o = 0; ; o += 200) {
            const x = await get(`${base}/jobs.rss?per_page=200&offset=${o}`, null, true);
            if (!x?.includes('<rss')) { if (o) throw new Error('job board stopped answering halfway'); return null; }
            const p = [...x.matchAll(/<item>([\s\S]*?)<\/item>/g)].map((m) => m[1]);
            const before = items.size;
            for (const i of p) items.set(tag(i, 'guid'), i);
            if (p.length < 200 || items.size === before) break;
        }
        return [...items].map(([id, i]) => {
            const b = i.replace(/<description>[\s\S]*?<\/description>/, '');
            return job(id, tag(b, 'title'), tag(b, 'tt:department'), join([...b.matchAll(/<tt:location>([\s\S]*?)<\/tt:location>/g)].map((m) => join([tag(m[1], 'tt:city') ?? tag(m[1], 'tt:name'), tag(m[1], 'tt:country')])), '; '), tag(b, 'link'), tag(b, 'pubDate'));
        });
    },
    // The list has no dates.
    bamboohr: async (s, get) => {
        const r = await get(`https://${s}.bamboohr.com/careers/list`);
        return Array.isArray(r?.result) ? r.result.map((j) => job(j.id, j.jobOpeningName, j.departmentLabel, join([j.location?.city || j.atsLocation?.city, j.location?.state || j.atsLocation?.state || j.atsLocation?.province, j.atsLocation?.country]), `https://${s}.bamboohr.com/careers/${j.id}`, null)) : null;
    },
    // No dates here either.
    pinpoint: async (s, get) => {
        const r = await get(`https://${s}.pinpointhq.com/postings.json`);
        return Array.isArray(r?.data) ? r.data.map((j) => job(j.id, j.title, j.job?.department?.name, join([j.location?.city || j.location?.name, j.location?.province]), j.url, null)) : null;
    },
    // A web page without dates.
    jazzhr: async (s, get) => {
        const x = await get(`https://${s}.applytojob.com/apply`, null, true);
        if (!x?.includes('resumator')) return null;
        const clean = (t) => unescape((t ?? '').replace(/<[^>]+>/g, '')).replace(/\s+/g, ' ').trim() || null;
        return x.split(/<li class=["']list-group-item["']>/).slice(1).flatMap((p) => {
            const m = /<a href=["'][^"']*\/apply\/(\w+)(\/[^"'?]*)?[^"']*["'][^>]*>([\s\S]*?)<\/a>/.exec(p);
            const icon = (n) => clean(new RegExp(`fa-${n}['"]></i>([\\s\\S]*?)</li>`).exec(p)?.[1]);
            return m ? [job(m[1], clean(m[3]), icon('sitemap'), icon('map-marker'), `https://${s}.applytojob.com/apply/${m[1]}${m[2] ?? ''}`, null)] : [];
        });
    },
    gem: async (s, get) => {
        const r = await get(`https://api.gem.com/job_board/v0/${enc(s)}/job_posts/`);
        return Array.isArray(r) ? r.map((j) => job(j.id, j.title, j.departments?.[0]?.name, j.location?.name, j.absolute_url, j.first_published_at ?? j.created_at)) : null;
    },
};

// Names are bounded and start at a word start: without that, long texts without spaces (images inside a page) take minutes.
const PATTERNS = [
    ['greenhouse', /(?:job-boards|boards|boards-api)(?:\.eu)?\.greenhouse\.io\/(?:v1\/boards\/)?(?:embed\/job_(?:board|app)(?:\/js)?\?(?:[^"'\s]*?&(?:amp;)?)?for=)?([\w-]+)/gi],
    ['lever', /(?:jobs|api)\.(eu\.)?lever\.co\/(?:v0\/postings\/)?([\w.-]+)/gi],
    ['ashby', /(?:jobs\.ashbyhq\.com|api\.ashbyhq\.com\/posting-api\/job-board)\/([\w.%-]+)/gi],
    ['recruitee', /(?<![\w-])([\w-]{1,63})\.recruitee\.com/gi],
    ['workable', /apply\.workable\.com\/(?:api\/v1\/widget\/accounts\/)?([\w-]+)/gi],
    ['personio', /(?<![\w-])([\w-]{1,63})\.jobs\.personio\.(?:de|com)/gi],
    ['teamtailor', /(?<![\w-])([\w-]{1,63})\.teamtailor\.com/gi],
    ['bamboohr', /(?<![\w-])([\w-]{1,63})\.bamboohr\.com/gi],
    ['pinpoint', /(?<![\w-])([\w-]{1,63})\.pinpointhq\.com/gi],
    ['jazzhr', /(?<![\w-])([\w-]{1,63})\.applytojob\.com/gi],
    ['gem', /(?:jobs\.gem\.com|api\.gem\.com\/job_board\/v0)\/([\w.-]+)/gi],
];
/** Career site on the company's own address that runs on Teamtailor or Recruitee: the address itself is the board. */
export const ownSite = (url, html) => {
    const ats = /teamtailor-cdn\.com/i.test(html) ? 'teamtailor' : /careers\.recruiteecdn\.com/i.test(html) && /window\.recruitee\b/.test(html) ? 'recruitee' : null;
    return ats ? { ats, slug: new URL(url).hostname, eu: false } : null;
};
const WORKDAY = /(?<![\w-])([\w-]{1,63})\.(wd\d+)\.myworkdayjobs\.com\/(?:wday\/cxs\/[\w-]+\/)?(?:[a-z]{2}-[a-z]{2}\/)?([\w-]+)|(wd\d+\.myworkdaysite\.com)\/(?:[a-z]{2}-[a-z]{2}\/)?recruiting\/([\w-]+)\/([\w-]+)/gi;
const NOT_A_BOARD = new Set(['embed', 'api', 'www', 'js', 'v1', 'v0', 'static', 'assets', 'cdn', 'j', 'internal', 'favicon.ico', 'robots.txt', 'careers', 'jobs', 'support', 'docs', 'oneclick-ui', 'app', 'help', 'documentation', 'resources', 'images', 'partners', 'tt', 'career', 'integrations', 'developers', 'status', 'careers-analytics', 'landing', 'tagging-server', 'trends']);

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
    if (ats === 'careersite') return `https://${slug}`;
    if (ats === 'recruitee') return `https://${slug.includes('.') ? slug : `${slug}.recruitee.com`}`;
    const sub = { personio: 'jobs.personio.de', teamtailor: 'teamtailor.com', bamboohr: 'bamboohr.com', pinpoint: 'pinpointhq.com', jazzhr: 'applytojob.com' }[ats];
    if (sub) return `https://${slug.includes('.') ? slug : `${slug}.${sub}`}${ats === 'bamboohr' ? '/careers' : ats === 'jazzhr' ? '/apply' : ''}`;
    return `https://${{ greenhouse: 'boards.greenhouse.io', lever: eu ? 'jobs.eu.lever.co' : 'jobs.lever.co', ashby: 'jobs.ashbyhq.com', workable: 'apply.workable.com', gem: 'jobs.gem.com' }[ats]}/${enc(slug)}`;
};

/** Links on a page that look like the careers page. */
export function careerLinks(html, base) {
    const out = new Set();
    for (const [, href, text] of html.matchAll(/<a\b[^>]*?href=["']([^"']+)["'][^>]*>([\s\S]{0,200}?)<\/a>/gi)) {
        if (!/career|jobs?\b|join[- ]?(us|our|the)|hiring|work[- ](with|for|at)[- ]|vacanc|vacature|karriere|stellen(angebote|markt)|offene[- ]stellen|recrutement|nous[- ]rejoindre|lavora[- ]con|empleo|trabaja|lediga|open[- ]?(roles|positions)/i.test(`${href} ${text.replace(/<[^>]+>/g, ' ')}`)) continue;
        try { const u = new URL(href, base); if (/^https?:$/.test(u.protocol)) { u.hash = ''; out.add(u.href); } } catch { /* bad link */ }
    }
    return [...out];
}
