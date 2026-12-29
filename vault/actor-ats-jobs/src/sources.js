// Public job board feeds of Greenhouse, Ashby, Lever, Recruitee, Workable, Personio and Pinpoint -> one common job shape. A reader returns null when the board does not exist.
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
/** Yearly salary range written in a text, for example "$120,000 - $150,000 USD". Null when there is none or it is not clear. */
export function salaryIn(t) {
    const m = /(?:(US|CA|C|A|AU)?([$£€]))\s?(\d{2,3}(?:,\d{3})|\d{2,3}(?=\s?k))(?:\.\d\d)?\s?(k)?\s*(?:USD|CAD|AUD|GBP|EUR)?\s*(?:-|–|—|to|and)\s*(?:US|CA|C|A|AU)?[$£€]?\s?(\d{2,3}(?:,\d{3})|\d{2,3}(?=\s?k))(?:\.\d\d)?\s?(k)?\s*(USD|CAD|AUD|NZD|SGD|GBP|EUR)?/i.exec(t);
    if (!m) return null;
    const n = (x, k) => Number(x.replace(/,/g, '')) * (k ? 1000 : 1);
    const min = n(m[3], m[4]); const max = n(m[5], m[6]);
    if (min < 15000 || max < min || max > min * 5) return null;
    const pre = (m[1] ?? '').toUpperCase();
    return { salaryMin: min, salaryMax: max, salaryCurrency: m[7]?.toUpperCase() ?? (m[2] === '$' && /^CA?$/.test(pre) ? 'CAD' : m[2] === '$' && /^AU?$/.test(pre) ? 'AUD' : CUR[m[2]]), salaryPeriod: 'year' };
}
const NO = { salaryMin: null, salaryMax: null, salaryCurrency: null, salaryPeriod: null };
export const nice = (slug) => slug.replace(/[-_]+/g, ' ').replace(/\b[a-z]/g, (c) => c.toUpperCase()).trim();
const TYPE = { fulltime: 'Full-time', parttime: 'Part-time', intern: 'Internship', internship: 'Internship', contract: 'Contract', contractor: 'Contract', temporary: 'Temporary' };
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
    greenhouse: async (slug, get) => {
        const r = await get(`https://boards-api.greenhouse.io/v1/boards/${enc(slug)}/jobs?content=true`);
        return r?.jobs ? r.jobs.map((j) => {
            const location = j.location?.name?.trim() || null;
            const w = /\bhybrid\b/i.test(location) ? 'Hybrid' : /\bremote\b/i.test(`${location} ${j.title}`) && !/\b(not|non)[ -]remote/i.test(j.title) ? 'Remote' : null;
            return {
                id: `greenhouse:${j.id}`, title: j.title?.trim(), company: j.company_name?.trim() || nice(slug), location, workplaceType: w, remote: w === 'Remote',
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
        const r = await get(`https://${slug}.recruitee.com/api/offers/`);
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
                more: () => { const d = [...p.matchAll(/<jobDescription>([\s\S]*?)<\/jobDescription>/g)].map((m) => `${tag('name', m[1]) ?? ''}\n${text(/<!\[CDATA\[([\s\S]*?)\]\]>/.exec(m[1])?.[1])}`.trim()).join('\n\n'); return { ...NO, ...salaryIn(d), description: d }; },
            };
        });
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
};
/** A job board link or the board's own short name -> boards to try. */
export function parseCompany(s, known) {
    const t = String(s).trim();
    const l = /(?:job-boards|boards|boards-api)(?:\.eu)?\.greenhouse\.io\/(?:v1\/boards\/)?(?:embed\/job_board(?:\/js)?\?for=)?([\w-]+)/i.exec(t);
    if (l) return [{ ats: 'greenhouse', slug: l[1].toLowerCase() }];
    const v = /(?:jobs|api)\.(eu\.)?lever\.co\/(?:v0\/postings\/)?([\w.-]+)/i.exec(t);
    if (v) return [{ ats: 'lever', slug: v[2], eu: !!v[1] }];
    const a = /(?:jobs\.ashbyhq\.com|posting-api\/job-board)\/([^/?#\s]+)/i.exec(t);
    if (a) { let x = a[1]; try { x = decodeURIComponent(x); } catch { /* keep */ } return [{ ats: 'ashby', slug: x }]; }
    const h = /([\w-]+)\.(recruitee\.com|jobs\.personio\.(?:de|com)|pinpointhq\.com)/i.exec(t);
    if (h) return [{ ats: h[2].split('.').at(-2).replace('hq', ''), slug: h[1].toLowerCase() }];
    const o = /apply\.workable\.com\/(?:api\/v1\/widget\/accounts\/)?(?!j\/)([\w-]+)/i.exec(t);
    if (o) return [{ ats: 'workable', slug: o[1].toLowerCase() }];
    const k = (x) => String(x ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');
    const w = k(t.replace(/^https?:\/\//i, '').replace(/^www\./i, '').replace(/\.(com|io|ai|co|org|net|dev|app)(\/.*)?$/i, ''));
    return w ? known.filter((b) => k(b.slug) === w || k(b.name) === w) : [];
}
