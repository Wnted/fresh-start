// Public job board feeds of Greenhouse, Ashby, Lever, Recruitee, Workable, Personio, Teamtailor, BambooHR, Pinpoint, JazzHR and Gem -> one common job shape. A reader returns null when the board does not exist.
import { cleanName } from './match.js';
import { MAX_MS, readCareerSite } from './careersite.js';
import { aboutLinks, careerLinks, label, plain, within } from './basic.js';
const enc = encodeURIComponent;
const day = (x) => { const d = new Date(x ?? NaN); return Number.isNaN(+d) ? null : d.toISOString().slice(0, 10); };
const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', mdash: '—', ndash: '–', rsquo: '’', lsquo: '‘', ldquo: '“', rdquo: '”', bull: '•', hellip: '…', pound: '£', euro: '€' };
export const unescape = (s) => String(s ?? '').replace(/&(#x?[\da-f]+|\w+);/gi, (m, e) => {
    if (e[0] !== '#') return ENT[e.toLowerCase()] ?? m;
    const n = /^#x/i.test(e) ? parseInt(e.slice(2), 16) : Number(e.slice(1));
    return n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : m;
});
/** HTML -> readable text with line breaks and list dashes. */
export const text = (html) => unescape(String(html ?? '').replace(/<li[^>]*>/gi, '\n- ').replace(/<(br|\/p|\/div|\/h\d|\/ul|\/ol|\/tr)[^>]*>/gi, '\n').replace(/<[^>]+>/g, '')).replace(/[ \t\u00a0]+/g, ' ').replace(/ ?\n ?/g, '\n').replace(/\n{3,}/g, '\n\n').trim();

const CUR = { $: 'USD', '£': 'GBP', '€': 'EUR' };
/** Hourly pay such as "$25.50 - $30 per hour". */
function hourlyIn(t) {
    const m = /(US|CA|C|A|AU)?([$£€])\s?(\d{1,3}(?:\.\d{1,2})?)(?:\s*(?:-|–|—|to|and)\s*(?:US|CA|C|A|AU)?[$£€]?\s?(\d{1,3}(?:\.\d{1,2})?))?\s*(USD|CAD|AUD|GBP|EUR)?\s*(?:\/|per|an)\s?(?:hour|hr)\b/i.exec(t);
    if (!m) return null;
    const min = Number(m[3]); const max = m[4] ? Number(m[4]) : min; const pre = (m[1] ?? '').toUpperCase();
    if (min < 7 || max < min || max > min * 5 || max > 500) return null;
    return { salaryMin: min, salaryMax: max, salaryCurrency: m[5]?.toUpperCase() ?? (m[2] === '$' && /^CA?$/.test(pre) ? 'CAD' : m[2] === '$' && /^AU?$/.test(pre) ? 'AUD' : CUR[m[2]]), salaryPeriod: 'hour' };
}
/** Yearly salary range written in a text, for example "$120,000 - $150,000 USD". Null when there is none or it is not clear. */
export function salaryIn(t) {
    const m = /(?:(US|CA|C|A|AU)?([$£€]))\s?(\d{2,3}(?:,\d{3})|\d{2,3}(?=\s?k))(?:\.\d\d)?\s?(k)?\s*(?:USD|CAD|AUD|GBP|EUR)?\s*(?:-|–|—|to|and)\s*(?:US|CA|C|A|AU)?[$£€]?\s?(\d{2,3}(?:,\d{3})|\d{2,3}(?=\s?k))(?:\.\d\d)?\s?(k)?\s*(USD|CAD|AUD|NZD|SGD|GBP|EUR)?/i.exec(t);
    if (!m) return hourlyIn(t);
    const n = (x, k) => Number(x.replace(/,/g, '')) * (k ? 1000 : 1);
    const min = n(m[3], m[4]); const max = n(m[5], m[6]);
    if (min < 15000 || max < min || max > min * 5) return null;
    const pre = (m[1] ?? '').toUpperCase();
    return { salaryMin: min, salaryMax: max, salaryCurrency: m[7]?.toUpperCase() ?? (m[2] === '$' && /^CA?$/.test(pre) ? 'CAD' : m[2] === '$' && /^AU?$/.test(pre) ? 'AUD' : CUR[m[2]]), salaryPeriod: 'year' };
}
const NO = { salaryMin: null, salaryMax: null, salaryCurrency: null, salaryPeriod: null };
export const nice = (slug) => (slug.includes('.') ? siteName(slug) : slug).replace(/[-_]+/g, ' ').replace(/\b[a-z]/g, (c) => c.toUpperCase()).trim();
const TYPE = { fulltime: 'Full-time', parttime: 'Part-time', intern: 'Internship', internship: 'Internship', contract: 'Contract', contractor: 'Contract', contracted: 'Contract', parttimetofulltime: 'Full-time or part-time', temporary: 'Temporary' };
const kind = (s) => (s ? TYPE[s.toLowerCase().replace(/[^a-z]/g, '')] ?? s : null);
const PERIOD = { '1 YEAR': 'year', '1 MONTH': 'month', '1 WEEK': 'week', '1 DAY': 'day', '1 HOUR': 'hour' };
const place = (s) => (s && s !== 'unspecified' ? { onsite: 'On-site', hybrid: 'Hybrid', remote: 'Remote' }[s.toLowerCase().replace(/[^a-z]/g, '')] ?? null : null);

/** City, state, country without doubles: "New York, New York" -> "New York". */
const spot = (...p) => p.map((x) => x?.trim()).filter((x, i, a) => x && a.indexOf(x) === i).join(', ') || null;
const utc = (s) => (typeof s === 'string' ? s.replace(/^(\S+) (\S+) UTC$/, '$1T$2Z') : s);
const pay = (min, max, currency, period) => {
    const p = /year|annual/i.test(period) ? 'year' : /month/i.test(period) ? 'month' : /week/i.test(period) ? 'week' : /da(y|ily)/i.test(period) ? 'day' : /hour/i.test(period) ? 'hour' : null;
    const n = (x) => (Number(x) > 0 ? Number(x) : null);
    return n(min) || n(max) ? { salaryMin: n(min), salaryMax: n(max), salaryCurrency: currency || null, salaryPeriod: p } : NO;
};

export const READ = {
    // slug = address of a company's own career site. Only for companies the buyer names; there is no list of them.
    careersite: async (slug, get, _, { first = () => true, enough } = {}) => {
        const full = ({ data: j, ...x }) => ({
            id: `careersite:${slug}:${x.id}`, title: x.title, company: j.org || nice(slug), location: x.location, workplaceType: j.remote ? 'Remote' : j.hybrid ? 'Hybrid' : null, remote: j.remote,
            department: x.department, employmentType: [...new Set(j.kinds.map((k) => (/^(other|per.?diem|volunteer)$/i.test(k) ? null : kind(k))).filter(Boolean))].join(', ') || null, postedAt: x.postedAt, url: x.url, applyUrl: x.url,
            more: () => { const d = text(/&lt;\/?(p|div|ul|li|br|h\d|strong|b|span)\b/i.test(j.html ?? '') ? unescape(j.html) : j.html); const v = j.pay?.value; const p = pay(v?.minValue ?? v?.value ?? (typeof v === 'object' ? null : v), v?.maxValue ?? v?.value ?? (typeof v === 'object' ? null : v), j.pay?.currency ?? v?.currency, v?.unitText ?? ''); return { ...NO, ...(p.salaryMin || p.salaryMax ? p : salaryIn(d)), description: d || null }; },
        });
        const l = await readCareerSite(slug, (u) => get(u, 'raw'), {}, undefined, MAX_MS, { first, enough: enough && ((x) => enough(full(x))) });
        const out = l.map(full);
        out.note = l.note; return out;
    },
    greenhouse: async (slug, get) => {
        const r = await get(`https://boards-api.greenhouse.io/v1/boards/${enc(slug)}/jobs?content=true`);
        return r?.jobs ? r.jobs.map((j) => {
            const location = j.location?.name?.trim() || null;
            const w = /\bhybrid\b/i.test(location) ? 'Hybrid' : /\bremote\b/i.test(`${location} ${j.title}`) && !/\b(not|non)[ -]remote/i.test(j.title) ? 'Remote' : null;
            return {
                id: `greenhouse:${j.id}`, title: j.title?.trim(), company: cleanName(j.company_name, slug) || nice(slug), location, workplaceType: w, remote: w === 'Remote',
                department: j.departments?.[0]?.name || null, employmentType: null, postedAt: day(j.first_published), url: j.absolute_url, applyUrl: j.absolute_url,
                more: () => { const d = text(unescape(j.content)); return { ...NO, ...salaryIn(d), description: d }; },
            };
        }) : null;
    },
    ashby: async (slug, get) => {
        const r = await get(`https://api.ashbyhq.com/posting-api/job-board/${enc(slug)}?includeCompensation=true`);
        return r?.jobs ? r.jobs.filter((j) => j.isListed !== false).map((j) => {
            const w = place(j.workplaceType) ?? (j.isRemote ? 'Remote' : null);
            const c = j.compensation?.summaryComponents?.find((x) => x.compensationType === 'Salary' && x.minValue);
            const country = j.address?.postalAddress?.addressCountry; const loc = j.location?.trim();
            return {
                id: `ashby:${j.id}`, title: j.title?.trim(), company: nice(slug), workplaceType: w, remote: w === 'Remote',
                location: [[loc, country && !loc?.toLowerCase().includes(country.toLowerCase()) ? country : null].filter(Boolean).join(', '), ...(j.secondaryLocations ?? []).map((x) => x.location)].filter(Boolean).join('; ') || null,
                department: j.department ?? j.team ?? null, employmentType: kind(j.employmentType), postedAt: day(j.publishedAt), url: j.jobUrl, applyUrl: j.applyUrl ?? j.jobUrl,
                more: () => ({ ...NO, ...(c ? { salaryMin: c.minValue, salaryMax: c.maxValue ?? null, salaryCurrency: c.currencyCode, salaryPeriod: PERIOD[c.interval] ?? c.interval ?? null } : {}), description: j.descriptionPlain?.trim() || text(j.descriptionHtml) }),
            };
        }) : null;
    },
    lever: async (slug, get, eu) => {
        const r = await get(`https://api.${eu ? 'eu.' : ''}lever.co/v0/postings/${enc(slug)}?mode=json`);
        return Array.isArray(r) ? r.map((j) => {
            const w = place(j.workplaceType); const s = j.salaryRange;
            return {
                id: `lever:${j.id}`, title: j.text?.trim(), company: nice(slug), workplaceType: w, remote: w === 'Remote',
                location: (j.categories?.allLocations?.length ? j.categories.allLocations : [j.categories?.location]).filter(Boolean).join('; ') || null,
                department: j.categories?.department ?? j.categories?.team ?? null, employmentType: kind(j.categories?.commitment), postedAt: day(j.createdAt), url: j.hostedUrl, applyUrl: j.applyUrl ?? j.hostedUrl,
                more: () => ({ ...NO, ...(s?.min ? { salaryMin: s.min, salaryMax: s.max ?? null, salaryCurrency: s.currency, salaryPeriod: /year/.test(s.interval) ? 'year' : /hour/.test(s.interval) ? 'hour' : /month/.test(s.interval) ? 'month' : null } : {}), description: [j.descriptionPlain, ...(j.lists ?? []).map((l) => `${l.text}\n${text(l.content)}`), j.additionalPlain].filter(Boolean).join('\n\n').trim() }),
            };
        }) : null;
    },
    recruitee: async (slug, get) => {
        const r = await get(`https://${slug.includes('.') ? slug : `${slug}.recruitee.com`}/api/offers/`);
        return r?.offers ? r.offers.map((j) => {
            const w = j.remote ? 'Remote' : j.hybrid ? 'Hybrid' : j.on_site ? 'On-site' : null; const s = j.salary;
            return {
                id: `recruitee:${j.id}`, title: j.title?.trim(), company: j.company_name?.trim() || nice(slug), workplaceType: w, remote: w === 'Remote',
                location: (j.locations ?? []).map((l) => spot(l.city || l.name, l.state, l.country)).filter(Boolean).join('; ') || j.location || null,
                department: j.department || null, employmentType: kind(j.employment_type_code?.split('_')[0]), postedAt: day(utc(j.published_at ?? j.created_at)), url: j.careers_url, applyUrl: j.careers_apply_url ?? j.careers_url,
                more: () => ({ ...pay(s?.min, s?.max, s?.currency, s?.period), description: text([j.description, j.requirements].filter(Boolean).join('<br>')) }),
            };
        }) : null;
    },
    workable: async (slug, get) => {
        const r = await get(`https://apply.workable.com/api/v1/widget/accounts/${enc(slug)}?details=true`);
        // A job with several places comes once per place.
        return r?.jobs ? [...new Map(r.jobs.map((j) => [j.shortcode, j])).values()].map((j) => ({
            id: `workable:${j.shortcode}`, title: j.title?.trim(), company: r.name?.trim() || nice(slug), workplaceType: j.telecommuting ? 'Remote' : null, remote: !!j.telecommuting,
            location: [...new Set([...r.jobs.filter((x) => x.shortcode === j.shortcode).map((x) => spot(x.city, x.state, x.country)), ...(j.locations ?? []).map((l) => spot(l.city, l.region, l.country))])].filter(Boolean).join('; ') || null,
            department: j.department || null, employmentType: kind(j.employment_type), postedAt: day(j.published_on), url: j.url, applyUrl: j.application_url ?? j.url,
            more: () => { const d = text(j.description); return { ...NO, ...salaryIn(d), description: d }; },
        })) : null;
    },
    personio: async (slug, get) => {
        const x = await get(`https://${slug}.jobs.personio.de/xml`, true);
        if (!x?.includes('<workzag-jobs')) return null;
        const describe = (p) => [...p.matchAll(/<jobDescription>([\s\S]*?)<\/jobDescription>/g)].map((m) => `${unescape(/<name>([\s\S]*?)<\/name>/.exec(m[1])?.[1] ?? '').replace(/^\s*<!\[CDATA\[|\]\]>\s*$/g, '').trim()}\n${text(/<!\[CDATA\[([\s\S]*?)\]\]>/.exec(m[1].replace(/<name>[\s\S]*?<\/name>/, ''))?.[1])}`.trim()).filter(Boolean).join('\n\n');
        // The normal feed leaves out the text of jobs written in another language than the site's own. The English feed has most of them.
        let en; const english = () => (en ??= get(`https://${slug}.jobs.personio.de/xml?language=en`, true).then((t) => new Map([...(t ?? '').matchAll(/<position>([\s\S]*?)<\/position>/g)].map(([, p]) => [/<id>(\d+)<\/id>/.exec(p)?.[1], describe(p)])), () => new Map()));
        return [...x.matchAll(/<position>([\s\S]*?)<\/position>/g)].map(([, p]) => {
            const body = p.replace(/<(jobDescriptions|jobDescriptionCombined)>[\s\S]*?<\/\1>/g, '');
            const tag = (t, from = body) => unescape(new RegExp(`<${t}>(?:\\s*<!\\[CDATA\\[)?([\\s\\S]*?)(?:\\]\\]>\\s*)?</${t}>`).exec(from)?.[1] ?? '').trim() || null;
            const id = tag('id'); const url = `https://${slug}.jobs.personio.de/job/${id}`; const title = tag('name');
            const location = [...new Set([...body.matchAll(/<office>([^<]*)<\/office>/g)].map((m) => unescape(m[1]).trim()))].filter(Boolean).join('; ') || null;
            const w = /\bhybrid\b/i.test(location) ? 'Hybrid' : /\bremote\b/i.test(location) ? 'Remote' : null;
            const type = tag('employmentType'); const time = tag('schedule');
            return {
                id: `personio:${id}`, title, company: tag('subcompany') ?? nice(slug), location, workplaceType: w, remote: w === 'Remote', department: tag('department'),
                employmentType: { intern: 'Internship', trainee: 'Trainee', freelance: 'Contract', temporary: 'Temporary' }[type] ?? { 'full-time': 'Full-time', 'part-time': 'Part-time', 'full-or-part-time': 'Full-time or part-time' }[time] ?? null,
                postedAt: day(tag('createdAt')), url, applyUrl: url,
                ...(p.includes('<jobDescription>') ? { more: () => { const d = describe(p); return { ...NO, ...salaryIn(d), description: d }; } }
                    : { late: true, more: async () => { const d = (await english()).get(id) ?? ''; return { ...NO, ...salaryIn(d), description: d }; } }),
            };
        });
    },
    teamtailor: async (slug, get) => {
        const items = [];  let name = null;
        for (let o = 0; o < 3000; o += 200) {
            const x = await get(`https://${slug.includes('.') ? slug : `${slug}.teamtailor.com`}/jobs.rss?per_page=200&offset=${o}`, true);
            if (!x?.includes('<rss')) return null;
            name ??= unescape(/<channel>\s*<title>([\s\S]*?)<\/title>/.exec(x)?.[1] ?? '').trim();
            const p = [...x.matchAll(/<item>([\s\S]*?)<\/item>/g)].map((m) => m[1]); items.push(...p);
            if (p.length < 200) break;
        }
        return items.map((p) => {
            const tag = (t, from = p) => unescape(new RegExp(`<${t}>(?:\\s*<!\\[CDATA\\[)?([\\s\\S]*?)(?:\\]\\]>\\s*)?</${t}>`).exec(from)?.[1] ?? '').trim() || null;
            const url = tag('link'); const w = { fully: 'Remote', hybrid: 'Hybrid', onsite: 'On-site', temporary: 'Hybrid' }[tag('remoteStatus')] ?? null;
            return {
                id: `teamtailor:${tag('guid')}`, title: tag('title'), company: name || nice(slug), workplaceType: w, remote: w === 'Remote',
                location: [...new Set([...p.matchAll(/<tt:location>([\s\S]*?)<\/tt:location>/g)].map((m) => spot(tag('tt:city', m[1]) ?? tag('tt:name', m[1]), tag('tt:country', m[1]))))].filter(Boolean).join('; ') || null,
                department: tag('tt:department'), employmentType: null, postedAt: day(tag('pubDate')), url, applyUrl: url,
                more: () => { const d = text(tag('description')); return { ...NO, ...salaryIn(d), description: d }; },
            };
        });
    },
    // The list has no date, pay or description: more() reads the job's own page, so it is only called for jobs that fit.
    bamboohr: async (slug, get) => {
        const r = await get(`https://${slug}.bamboohr.com/careers/list`);
        return Array.isArray(r?.result) ? r.result.map((j) => {
            const w = { 0: 'On-site', 1: 'Remote', 2: 'Hybrid' }[j.locationType] ?? null; const a = j.atsLocation; const url = `https://${slug}.bamboohr.com/careers/${j.id}`;
            const location = spot(j.location?.city || a?.city, j.location?.state || a?.state || a?.province, a?.country);
            return {
                id: `bamboohr:${slug}/${j.id}`, title: j.jobOpeningName?.trim(), company: nice(slug), location, workplaceType: w, remote: w === 'Remote',
                department: j.departmentLabel || null, employmentType: kind(j.employmentStatusLabel), postedAt: null, late: true, url, applyUrl: url,
                more: async () => {
                    const d = (await get(`${url}/detail`))?.result?.jobOpening;
                    if (!d) throw new Error('the job is gone');
                    const t = text(d.description);
                    return { ...NO, ...(salaryIn(d.compensation ?? '') ?? salaryIn(t)), postedAt: day(d.datePosted), location: spot(location, d.location?.addressCountry), description: t };
                },
            };
        }) : null;
    },
    pinpoint: async (slug, get) => {
        const r = await get(`https://${slug}.pinpointhq.com/postings.json`);
        return Array.isArray(r?.data) ? r.data.map((j) => {
            const w = place(j.workplace_type); const l = j.location;
            return {
                id: `pinpoint:${j.id}`, title: j.title?.trim(), company: nice(slug), workplaceType: w, remote: w === 'Remote', location: l ? spot(l.city || l.name, l.province) : null,
                department: j.job?.department?.name || null, employmentType: kind(j.employment_type_text), postedAt: null, url: j.url, applyUrl: j.url,
                more: () => ({ ...(j.compensation_visible ? pay(j.compensation_minimum, j.compensation_maximum, j.compensation_currency, j.compensation_frequency) : NO), description: text([j.description, ...['key_responsibilities', 'skills_knowledge_expertise', 'benefits'].flatMap((k) => (j[k] ? [`${j[`${k}_header`] ?? ''}`, j[k]] : []))].filter(Boolean).join('<br>')) }),
            };
        }) : null;
    },
    // A web page, no feed per company. It has no dates; text, pay and kind of job are on the job's own page.
    jazzhr: async (slug, get) => {
        const x = await get(`https://${slug}.applytojob.com/apply`, true);
        if (!x?.includes('resumator')) return null;
        const company = unescape(/<title>([\s\S]*?)(?: - Career Page)?\s*<\/title>/.exec(x)?.[1] ?? '').trim() || nice(slug);
        return x.split(/<li class=["']list-group-item["']>/).slice(1).flatMap((p) => {
            const m = /<a href=["'][^"']*\/apply\/(\w+)(\/[^"'?]*)?[^"']*["'][^>]*>([\s\S]*?)<\/a>/.exec(p); if (!m) return [];
            const icon = (n, from = p) => text(new RegExp(`fa-${n}['"]></i>([\\s\\S]*?)</(?:li|div)>`).exec(from)?.[1]) || null;
            const location = icon('map-marker'); const title = text(m[3]); const url = `https://${slug}.applytojob.com/apply/${m[1]}${m[2] ?? ''}`;
            const w = /\bhybrid\b/i.test(`${location} ${title}`) ? 'Hybrid' : /\bremote\b/i.test(`${location} ${title}`) && !/\b(not|non)[ -]remote/i.test(title) ? 'Remote' : null;
            return [{
                id: `jazzhr:${m[1]}`, title, company, location, workplaceType: w, remote: w === 'Remote', department: icon('sitemap'), employmentType: null, postedAt: null, late: 'undated', url, applyUrl: url,
                more: async () => {
                    const h = await get(url, true); const i = h?.search(/<div[^>]*id=["']job-description["'][^>]*>/) ?? -1;
                    if (i < 0) throw new Error('the job is gone');
                    // The description's own <div>: count opening and closing ones.
                    let n = 0; let end = h.length; for (const t of h.slice(i).matchAll(/<(\/)?div\b/gi)) { n += t[1] ? -1 : 1; if (!n) { end = i + t.index; break; } }
                    const d = text(h.slice(i, end)); const head = h.slice(h.indexOf('job-attributes-container"'), i);
                    return { ...NO, ...(salaryIn(icon('(?:money|usd|dollar)', head) ?? '') ?? salaryIn(d)), ...(kind(icon('clock-o', head)) ? { employmentType: kind(icon('clock-o', head)) } : {}), description: d };
                },
            }];
        });
    },
    gem: async (slug, get) => {
        const r = await get(`https://api.gem.com/job_board/v0/${enc(slug)}/job_posts/`);
        return Array.isArray(r) ? r.map((j) => {
            const w = place(j.location_type);
            return {
                id: `gem:${j.id}`, title: j.title?.trim(), company: nice(slug), workplaceType: w, remote: w === 'Remote',
                location: [...new Set([j.location?.name?.trim(), ...(j.offices ?? []).map((o) => o.location?.name?.trim())])].filter(Boolean).join('; ') || null,
                department: j.departments?.[0]?.name || null, employmentType: kind(j.employment_type), postedAt: day(j.first_published_at ?? j.created_at), url: j.absolute_url, applyUrl: j.absolute_url,
                more: () => { const d = text(j.content) || (j.content_plain ?? '').trim(); return { ...NO, ...salaryIn(d), description: d }; },
            };
        }) : null;
    },
};
const hostOf = (s) => /^(?:https?:\/\/)?((?:[a-z0-9-]+\.)+[a-z]{2,})(?:[:/?#]\S*)?$/i.exec(String(s).trim())?.[1].toLowerCase() ?? null;
/** jobs.acme.co.uk -> acme */
export function siteName(host) { const p = host.split('.'); return (p.length > 2 && /^(co|com|org|net|ac)$/.test(p.at(-2)) ? p.at(-3) : p.at(-2)) ?? host; }
/** Systems whose job boards show no posting dates at all. */
export const UNDATED = ['pinpoint', 'jazzhr'];
const SYSTEM = /(^|\.)(greenhouse\.io|lever\.co|ashbyhq\.com|workable\.com|recruitee\.com|bamboohr\.com|teamtailor\.com|personio\.(de|com)|pinpointhq\.com|applytojob\.com|gem\.com)$/;
/** Career site on the company's own address (jobs.acme.com) that runs on Recruitee or Teamtailor: the address itself is the board.
 *  ask(url) returns the text or null. Teamtailor sites can ask automated readers to stay away in robots.txt: { optedOut: true }. */
export async function ownSite(s, ask) {
    const h = hostOf(s); if (!h || SYSTEM.test(h) || h.replace(/^www\./, '').split('.').length < 3) return null;
    const o = await ask(`https://${h}/api/offers/`);
    try { if (Array.isArray(JSON.parse(o).offers)) return { ats: 'recruitee', slug: h }; } catch { /* another system */ }
    const x = await ask(`https://${h}/jobs.rss?per_page=1`);
    if (!x?.includes('<rss') || !/teamtailor/i.test(x)) return null;
    return /search=no/i.test(await ask(`https://${h}/robots.txt`) ?? '') ? { optedOut: true } : { ats: 'teamtailor', slug: h };
}
const k = (x) => String(x ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');
const tables = new WeakMap();
/** Name or address without signs -> its boards, made once per list: a long list of companies is looked up at once. */
function byKey(known) {
    let m = tables.get(known);
    if (!m) { tables.set(known, m = new Map()); for (const b of known) for (const n of new Set([k(b.slug), k(b.name)])) if (n) { if (m.has(n)) m.get(n).push(b); else m.set(n, [b]); } }
    return m;
}
/** A job board link, website or the board's own short name -> boards to try. */
export function parseCompany(s, known) {
    const t = String(s).trim();
    const l = /(?:job-boards|boards|boards-api)(?:\.eu)?\.greenhouse\.io\/(?:v1\/boards\/)?(?:embed\/job_board(?:\/js)?\?for=)?([\w-]+)/i.exec(t);
    if (l) return [{ ats: 'greenhouse', slug: l[1].toLowerCase() }];
    const v = /(?:jobs|api)\.(eu\.)?lever\.co\/(?:v0\/postings\/)?([\w.-]+)/i.exec(t);
    if (v) return [{ ats: 'lever', slug: v[2], eu: !!v[1] }];
    const a = /(?:jobs\.ashbyhq\.com|posting-api\/job-board)\/([^/?#\s]+)/i.exec(t);
    if (a) { let x = a[1]; try { x = decodeURIComponent(x); } catch { /* keep */ } return [{ ats: 'ashby', slug: x }]; }
    const h = /([\w-]+)\.(recruitee\.com|bamboohr\.com|teamtailor\.com|jobs\.personio\.(?:de|com)|pinpointhq\.com)/i.exec(t);
    if (h) return [{ ats: h[2].split('.').at(-2).replace('hq', ''), slug: h[1].toLowerCase() }];
    const z = /([\w-]+)\.applytojob\.com/i.exec(t);
    if (z) return [{ ats: 'jazzhr', slug: z[1].toLowerCase() }];
    const g = /(?:jobs\.gem\.com|api\.gem\.com\/job_board\/v0)\/([\w.-]+)/i.exec(t);
    if (g) return [{ ats: 'gem', slug: g[1] }];
    const o = /apply\.workable\.com\/(?:api\/v1\/widget\/accounts\/)?(?!j\/)([\w-]+)/i.exec(t);
    if (o) return [{ ats: 'workable', slug: o[1].toLowerCase() }];
    const w = k(t.replace(/^https?:\/\//i, '').replace(/^www\./i, '').replace(/\.(com|io|ai|co|org|net|dev|app)(\/.*)?$/i, ''));
    const by = (n) => (n ? byKey(known).get(n) ?? [] : []);
    const r = by(w); const host = r.length ? null : hostOf(t);
    return host && !SYSTEM.test(host) ? by(k(siteName(host))) : r; // acme.de, jobs.acme.com
}
/** Address typed by the buyer -> host name, or null for a company name or a job board link. */
export const siteOf = (s) => { const h = /\s/.test(String(s).trim()) ? null : hostOf(s); return h && /\.[a-z][a-z0-9-]+$/i.test(h) && !SYSTEM.test(h) ? h : null; };
/** One website, several boards with its name (Ramp and RAMP are two companies): the board the website links to, else the one whose address is the website's name, else the largest. */
export function boardOfSite(boards, linked, host) {
    const id = (b) => `${b.ats}/${b.slug}`.toLowerCase();
    if (linked) return boards.find((b) => id(b) === id(linked)) ?? linked;
    const w = plain(label(host)); const own = boards.filter((b) => plain(b.slug) === w);
    return [...(own.length ? own : boards)].sort((x, y) => (y.n ?? 0) - (x.n ?? 0))[0];
}
/** Do the texts and links of a board (everything read from it goes to see()) mention this website? Then the board is not only a namesake. */
export function mentions(host) {
    const own = new RegExp(`[/@.\\s"'>(]${host.replace(/^www\./, '').replace(/\./g, '\\.')}(?![\\w-]|\\.\\w)`, 'i');
    return { found: false, see(x) { if (!this.found && x) this.found = own.test(typeof x === 'string' ? x : JSON.stringify(x)); } };
}
/** Boards of known systems that a page links or embeds and whose name fits the website: other ones may belong to a partner or an investment. */
export function linkedBoards(html, host) {
    const w = plain(label(host)); const out = new Map();
    for (const [u] of html.matchAll(/(?:https?:)?\/\/[^\s"'<>\\]+/g)) {
        const h = hostOf(u.replace(/^\/\//, 'https://')); if (!h || !SYSTEM.test(h)) continue;
        for (const b of parseCompany(u.split(/&(?:quot|#0*3[49]|#x2[27]|lt|gt);/i)[0].replace(/&amp;/g, '&'), [])) { const n = plain(b.slug); if (n === w || within(n, w) || within(w, n)) out.set(`${b.ats}/${b.slug}`, b); }
    }
    return [...out.values()].slice(0, 1);
}
/** Looks on a company's website for its job board, or for the addresses where its own career site may be. page(url) gives {url,html} or null. */
export async function searchSite(host, page) {
    const bare = host.replace(/^www\./, ''); const visited = new Set(); const links = []; const about = [];
    const look = async (u) => { const p = await page(u); if (!p) return null; visited.add(new URL(p.url).hostname); links.push(...careerLinks(p.html, p.url)); if (visited.size === 1 && !about.length) about.push(...aboutLinks(p.html, p.url)); const here = linkedBoards(`${p.url} ${p.html}`, bare); return here[0] ?? null; };
    const home = await look(`https://${host}`); if (home) return { board: home };
    const sub = bare.split('.').length > 2 ? [] : ['careers', 'jobs', 'career', 'karriere'].map((x) => `https://${x}.${bare}`);
    const own = [...new Set(links)].filter((u) => !SYSTEM.test(new URL(u).hostname)).slice(0, 3);
    for (const b of await Promise.all([...new Set([...own, ...sub, `https://${host}/careers`])].map(look))) if (b) return { board: b };
    // Career pages often lead on to the real career site: links to addresses not seen yet.
    const more = new Map(); for (const u of new Set(links)) { const h = new URL(u).hostname; if (!visited.has(h) && !SYSTEM.test(h) && !more.has(h)) more.set(h, u); }
    for (const b of await Promise.all([...more.values()].slice(0, 4).map(look))) if (b) return { board: b };
    for (const b of await Promise.all(about.map(look))) if (b) return { board: b };
    return { hosts: [bare], visited: [...visited] };
}
