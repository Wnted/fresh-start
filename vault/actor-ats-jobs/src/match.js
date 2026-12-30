import { kindsIn } from './facts.js';

const STOP = new Set(['and', 'the', 'of', 'for', 'in', 'to', 'a', 'an', 'at', 'with', 'or', 'on', 'de']);
export const plain = (s) => String(s ?? '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
/** Words of a text without accents, punctuation and filler words. Keeps c++, c#, .net and node.js whole. */
export const words = (s) => (plain(s).match(/\.net\b|[a-z0-9]+(?:\.js)?(?:\+\+|#)?|[^\s\x00-\x7f]+/g) ?? []).filter((w) => !STOP.has(w));

const COUNTRIES = {
    us: ['united states', 'usa', 'u.s.', 'us', 'united states of america'], uk: ['united kingdom', 'uk', 'england', 'scotland', 'wales', 'great britain', 'gb'],
    canada: ['canada'], germany: ['germany', 'deutschland'], austria: ['austria', 'osterreich'], switzerland: ['switzerland', 'schweiz', 'suisse'], france: ['france'], spain: ['spain', 'espana'], belgium: ['belgium', 'belgie', 'belgique'], netherlands: ['netherlands', 'nederland'], uae: ['united arab emirates', 'uae'],
};
// Every other country, with its name in the languages the boards use ("Allemagne", "Spanien").
const CODE = {}; // nl -> netherlands, only for what the buyer types; codes that are also US states mean the state
const REGION = { us: 'US', uk: 'GB', canada: 'CA', germany: 'DE', austria: 'AT', switzerland: 'CH', france: 'FR', spain: 'ES', belgium: 'BE', netherlands: 'NL', uae: 'AE' };
const ISO = 'AE AF AL AM AO AR AT AU AZ BA BD BE BG BH BO BR BW BY CA CH CI CL CM CN CO CR CY CZ DE DK DO DZ EC EE EG ES ET FI FR GB GE GH GR GT HK HN HR HU ID IE IL IN IQ IS IT JM JO JP KE KH KR KW KZ LB LK LT LU LV MA MD ME MK MM MT MU MX MY NG NI NL NO NP NZ OM PA PE PH PK PL PR PT PY QA RO RS RU RW SA SE SG SI SK SN SV TH TN TR TW TZ UA UG US UY UZ VE VN ZA ZM ZW'.split(' ');
const NAMES = ['en', 'de', 'fr', 'es', 'nl', 'it', 'pt', 'pl'].map((l) => new Intl.DisplayNames([l], { type: 'region' }));
const MORE = { KR: ['south korea', 'korea'], CZ: ['czech republic', 'czechia'], TR: ['turkey', 'turkiye'], HK: ['hong kong'], VN: ['vietnam', 'viet nam'], MK: ['macedonia'], CI: ['ivory coast'] };
for (const iso of ISO) {
    const names = [...NAMES.map((n) => plain(n.of(iso))), ...(MORE[iso] ?? [])];
    const k = Object.keys(REGION).find((x) => REGION[x] === iso) ?? names[0];
    CODE[iso.toLowerCase()] = k;
    COUNTRIES[k] = [...new Set([...(COUNTRIES[k] ?? []), ...names])];
}
// Larger cities, for job boards that name only the city. Names that are also well known elsewhere are left out.
const CITIES = {
    germany: 'berlin hamburg munchen munich koln cologne frankfurt stuttgart dusseldorf leipzig dortmund essen bremen dresden hannover hanover nurnberg nuremberg duisburg bochum wuppertal bielefeld bonn munster mannheim karlsruhe augsburg wiesbaden monchengladbach braunschweig kiel chemnitz aachen magdeburg freiburg krefeld lubeck mainz erfurt rostock kassel potsdam saarbrucken oldenburg osnabruck heidelberg darmstadt regensburg wurzburg ingolstadt ulm heilbronn pforzheim wolfsburg gottingen reutlingen koblenz jena trier erlangen walldorf',
    austria: 'wien graz linz salzburg innsbruck klagenfurt', switzerland: 'zurich basel lausanne winterthur luzern lucerne zug',
    netherlands: 'amsterdam rotterdam utrecht eindhoven groningen tilburg almere breda nijmegen arnhem haarlem amersfoort apeldoorn enschede zwolle leiden maastricht dordrecht zoetermeer den-haag the-hague s-hertogenbosch den-bosch',
    uk: 'london manchester birmingham leeds glasgow edinburgh liverpool bristol sheffield cardiff belfast nottingham leicester southampton newcastle-upon-tyne milton-keynes oxford cambridge reading brighton',
    france: 'paris lyon marseille toulouse bordeaux nantes lille strasbourg montpellier rennes grenoble', spain: 'madrid barcelona sevilla bilbao malaga zaragoza', belgium: 'brussels bruxelles brussel antwerpen antwerp gent ghent leuven',
    us: 'san-francisco sf nyc new-york-city brooklyn manhattan queens bronx staten-island los-angeles chicago houston austin dallas fort-worth san-antonio el-paso seattle bellevue boston denver boulder atlanta miami orlando tampa jacksonville philadelphia pittsburgh phoenix scottsdale tempe san-diego san-jose-ca san-mateo palo-alto mountain-view menlo-park redwood-city sunnyvale santa-clara santa-monica oakland sacramento irvine las-vegas salt-lake-city lehi minneapolis detroit cleveland cincinnati indianapolis nashville raleigh charlotte baltimore washington-dc washington-d.c. new-orleans st.-louis kansas-city milwaukee omaha bay-area silicon-valley',
    canada: 'toronto montreal vancouver calgary ottawa edmonton winnipeg quebec mississauga', india: 'bangalore bengaluru mumbai pune hyderabad chennai gurgaon gurugram noida new-delhi delhi kolkata ahmedabad',
    ireland: 'dublin cork galway limerick', australia: 'sydney melbourne brisbane perth adelaide canberra', poland: 'warsaw warszawa krakow cracow wroclaw gdansk poznan katowice', italy: 'milan milano rome roma torino turin bologna', portugal: 'lisbon lisboa porto',
    sweden: 'stockholm goteborg gothenburg malmo', denmark: 'copenhagen kobenhavn aarhus', norway: 'oslo', finland: 'helsinki espoo', czechia: 'prague praha brno', israel: 'tel-aviv jerusalem herzliya haifa', japan: 'tokyo osaka', brazil: 'sao-paulo rio-de-janeiro', mexico: 'mexico-city guadalajara monterrey', romania: 'bucharest cluj', hungary: 'budapest', singapore: 'singapore',
};
for (const [k, v] of Object.entries(CITIES)) CITIES[k] = v.split(' ').map((x) => x.replace(/-/g, ' '));
const SAME = [['munchen', 'munich'], ['koln', 'cologne'], ['wien', 'vienna'], ['zurich', 'zuerich'], ['nurnberg', 'nuremberg'], ['hannover', 'hanover'], ['den haag', 'the hague'], ['antwerpen', 'antwerp'], ['gent', 'ghent'], ['brussels', 'brussel', 'bruxelles'], ['luzern', 'lucerne'], ['sevilla', 'seville'], ['lisbon', 'lisboa'], ['milan', 'milano'], ['rome', 'roma'], ['prague', 'praha'], ['warsaw', 'warszawa'], ['copenhagen', 'kobenhavn']];
/** "Berlin", "Office Berlin" -> Germany. "London, Ontario" and "Cambridge, MA" name their region, so the city alone proves nothing. */
const CA_PROVINCE = /,\s*(ON|BC|AB|QC|MB|SK|NS|NB)(?![A-Za-z])|\b(Alberta|British Columbia|Manitoba|Saskatchewan|Nova Scotia|New Brunswick|Newfoundland)\b|,\s*(Ontario|Qu[eé]bec)\b/;
const cityIn = (loc, country) => String(loc).split(/[;|/•]/).some((p) => p.split(',').every((x) => has(plain(x), CITIES[country])) && (country === 'us' ? !abroad(p) : !inUS(p)));
/** Names a country other than the US (the country Georgia may be the state). */
const OTHERS = Object.keys(COUNTRIES).filter((k) => k !== 'us' && k !== 'georgia').flatMap((k) => COUNTRIES[k]);
const abroad = (p) => has(named(p), OTHERS);
/** Text for country names: New Mexico is not Mexico, Northern Ireland is not Ireland. */
const named = (loc) => plain(loc).replace(/\bnew mexico\b/g, 'nm').replace(/\bnorthern ireland\b/g, 'united kingdom');
/** "Poland, OH" and "Peru, IL" are towns in the US; "Germany, DE" is the country. */
const TOWN = /(?<=^|[;|/•]\s*)([a-z ]+), ([a-z]{2})(?![a-z])/g;
const STATES = 'al alabama ak alaska az arizona ar arkansas ca california co colorado ct connecticut de delaware fl florida ga georgia hi hawaii id idaho il illinois in indiana ia iowa ks kansas ky kentucky la louisiana me maine md maryland ma massachusetts mi michigan mn minnesota ms mississippi mo missouri mt montana ne nebraska nv nevada nh new-hampshire nj new-jersey nm new-mexico ny new-york nc north-carolina nd north-dakota oh ohio ok oklahoma or oregon pa pennsylvania ri rhode-island sc south-carolina sd south-dakota tn tennessee tx texas ut utah vt vermont va virginia wa washington wv west-virginia wi wisconsin wy wyoming dc district-of-columbia'.split(' ').map((x) => x.replace(/-/g, ' '));
const STATE_NAMES = STATES.filter((s, i) => i % 2 && s !== 'georgia');
const CODES = new Set(STATES.filter((_, i) => i % 2 === 0));
// Places abroad whose country code looks like a US state: Berlin, DE - Bangalore, IN - Tel Aviv, IL - Toronto, CA.
const ABROAD = /\b(?!vancouver, wa)(berlin|munich|munchen|hamburg|frankfurt|cologne|koln|dusseldorf|stuttgart|leipzig|dresden|bangalore|bengaluru|mumbai|delhi|hyderabad|pune|chennai|gurgaon|gurugram|noida|kolkata|ahmedabad|jaipur|kochi|tel aviv|tel-aviv|jerusalem|herzliya|haifa|ramat gan|toronto|vancouver|montreal|ottawa|calgary|waterloo|edmonton|quebec|milano|roma|torino|napoli|bogota|medellin|jakarta|casablanca|india|germany|israel|canada|colombia|on, ca|bc, ca|qc, ca|ab, ca)\b/;
const RX = new Map();
/** One of the phrases stands in the text as whole words. */
const has = (text, phrases) => {
    let r = RX.get(phrases);
    if (!r) RX.set(phrases, r = new RegExp(`(^|[^a-z0-9])(?:${[phrases].flat().map((p) => p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})(?![a-z0-9])`));
    return r.test(text);
};

// Regions a buyer can type instead of every country.
const REGIONS = {
    eu: 'AT BE BG CY CZ DE DK EE ES FI FR GR HR HU IE IT LT LU LV MT NL PL PT RO SE SI SK', dach: 'DE AT CH', benelux: 'BE NL LU', nordics: 'SE NO DK FI IS', baltics: 'EE LV LT', 'north america': 'US CA MX',
    'latin america': 'MX AR BO BR CL CO CR EC GT HN JM NI PA PE PY SV UY VE', 'middle east': 'AE BH IL JO KW LB OM QA SA TR', africa: 'AO CM DZ EG ET GH KE MA NG SN TN TZ UG ZA ZM ZW',
    asia: 'BD CN HK ID IN JP KH KR KZ LK MM MY NP PH PK SG TH TW UZ VN',
};
REGIONS.europe = `${REGIONS.eu} GB CH NO IS UA RS BA AL MK ME MD BY`; REGIONS.apac = `${REGIONS.asia} AU NZ`; REGIONS.emea = `${REGIONS.europe} ${REGIONS['middle east']} ${REGIONS.africa}`;
const ALIAS = { 'european union': 'eu', scandinavia: 'nordics', 'nordic countries': 'nordics', latam: 'latin america', 'asia pacific': 'apac', 'asia-pacific': 'apac', mena: 'middle east' };
/** "Europe" -> Europe and all its countries; any other place stays as it is. A job that only says "Remote, Europe" or "EMEA" fits too. */
export function places(p) {
    const w = plain(p).trim().replace(/^the /, ''); const r = ALIAS[w] ?? w; if (!Object.hasOwn(REGIONS, r)) return [p];
    const own = { europe: ['emea', 'european union', 'eu'], eu: ['european union', 'europe'], 'latin america': ['latam'], apac: ['asia pacific', 'asia'], nordics: ['scandinavia'] }[r] ?? [];
    return [...new Set([p, r, ...own, ...REGIONS[r].split(' ').map((c) => COUNTRIES[CODE[c.toLowerCase()]][0])])];
}
/** Greenhouse and Gem boards are often called "Careers at KKR" or "Rubrik Job Board": the company is KKR, Rubrik. "Ace Careers" can be a real name, so there the board's address has to agree. */
export function cleanName(name, slug = '') {
    const n = String(name ?? '').trim(); const key = (x) => plain(x).replace(/[^a-z0-9]/g, '');
    const m = /^(?:welcome to )?(?:careers?|jobs?|employment opportunities|job board)\s*(?:\bat\b|@|\bfor\b|\|)\s*(.{2,})$/i.exec(n); if (m) return m[1].replace(/^the /i, '').trim();
    const bare = (x) => x.replace(/[\s–-]+(?:early|university|corporate|hot|extra|experienced|public)$/i, '').trim(); // "Graphcore Early Careers"
    const b = /^(.{2,}?)[\s|:–-]*(?:\b(?:global |external )?job board|\bcareer(?:s|'s)? (?:page|site)|\bexternal website|\(external\)|[-–|]\s*(?:external|all jobs|careers|job postings?))$/i.exec(n); if (b) return bare(b[1]);
    const c = /^(.{2,}?)\s+(?:careers|jobs|career opportunities)$/i.exec(n); return c && key(c[1]).length > 2 && key(slug).startsWith(key(bare(c[1]))) ? bare(c[1]) : n;
}
/** Boards for the company's own staff or invited people: not open to everybody, so not searched. */
export const notPublic = (name) => /\binternal\b(?! medicine)|\bprivate (job|board)|\binvitation only\b|\bnot advertised\b|\bhidden \(/i.test(name ?? '');

/** Is a job in the US? Looks for the country, a full state name or ", CA" at the end of a part. */
export function inUS(loc) {
    if (has(plain(loc), COUNTRIES.us)) return true;
    return String(loc).split(/[;|/•]| or | and /).some((p) => {
        // ", CA" and "Baldwin NY"
        const m = /(?:,\s*|[a-z.]\s+)([A-Z]{2}|(?<=,\s*)[A-Z][a-z])(?:\s+\d{5})?\s*(?:\(.*\))?$/.exec(p.trim());
        if (m && CODES.has(m[1].toLowerCase()) && !ABROAD.test(plain(p))) return true;
        // Georgia alone may be the country.
        return has(plain(p), STATE_NAMES) || (/,\s*georgia\b/i.test(p) && has(plain(p), ['atlanta', 'savannah', 'augusta', 'alpharetta', 'marietta', 'athens', 'macon']));
    }) || cityIn(loc, 'us');
}
/** Does a location text match one wanted place? */
export function inPlace(loc, want) {
    let w = plain(want).trim(); const l = plain(loc);
    if (CODE[w] && !CODES.has(w)) w = COUNTRIES[CODE[w]][0];
    if (!w) return true;
    if (COUNTRIES.us.includes(w)) return inUS(loc);
    for (const [k, v] of Object.entries(COUNTRIES)) if (w !== 'georgia' && v.includes(w)) return has(named(loc).replace(TOWN, (x, c, st) => (CODES.has(st) && CODE[st] !== k ? '' : x)), v) || (k === 'canada' && CA_PROVINCE.test(loc)) || (!!CITIES[k] && cityIn(loc, k));
    const same = SAME.find((a) => a.includes(w));
    if (same) return has(l, same);
    const i = STATES.indexOf(w);
    if (i >= 0 && w !== 'georgia') { const code = STATES[i - (i % 2)].toUpperCase(); return has(l, STATES[i - (i % 2) + 1]) || new RegExp(`,\\s*${code}(?![A-Za-z])`).test(loc); }
    const cs = w.split(',').map((p) => p.trim()).filter(Boolean);
    // "New York, NY" also finds a location that only says "New York".
    if (cs.length === 2 && CODES.has(cs[1]) && has(l, cs[0]) && !/,/.test(loc)) return true;
    return cs.every((t) => (t.length === 2 && CODES.has(t) ? inPlace(loc, t) : has(l, t)));
}
/** All words of one search phrase are in the title. "engineer" also finds "engineers", "engineering" does not find "engineer". */
export function titleHas(title, phrase) {
    const t = words(title); const p = words(phrase);
    return p.length > 0 && p.every((x) => t.some((y) => y === x || y === `${x}s`));
}
export function matches(job, f) {
    if (f.titles.length && !f.titles.some((p) => titleHas(job.title, p))) return false;
    if (f.exclude.some((p) => titleHas(job.title, p))) return false;
    if (f.departments?.length && !f.departments.some((p) => titleHas(job.department, p))) return false;
    if (f.workplace?.length && job.workplaceType && !f.workplace.includes(job.workplaceType)) return false;
    if (f.kinds?.length && job.employmentType && !kindsIn(job.employmentType).some((k) => f.kinds.includes(k))) return false;
    if (f.notIn?.length && job.location && f.notIn.some((p) => inPlace(job.location, p))) return false;
    if (f.locations.length && !f.locations.some((p) => inPlace(job.location ?? '', p) || (job.remote && /^\s*remote\s*$/i.test(p)))) return false;
    if (f.since && (!job.late || job.late === 'undated') && (!job.postedAt || job.postedAt < f.since)) return false;
    return true;
}
/** Filters that need the description or salary, checked last. A keyword line fits when all its words are in the title or description. */
export function matchesText(job, extra, f) {
    // What the board did not say was looked up in the text (facts.js). Still unknown does not fit a filter.
    if (f.workplace?.length && !f.workplace.includes(extra.workplaceType)) return false;
    if (f.kinds?.length && !kindsIn(extra.employmentType).some((k) => f.kinds.includes(k))) return false;
    if (f.levels?.length && !f.levels.includes(extra.seniority)) return false;
    if (f.withSalary && !extra.salaryMax && !extra.salaryMin) return false;
    if (f.notIn?.length && extra.location && f.notIn.some((p) => inPlace(extra.location, p))) return false;
    if (f.minSalary) {
        const top = extra.salaryMax ?? extra.salaryMin; const year = { year: 1, month: 12, week: 52, day: 260, hour: 2080 }[extra.salaryPeriod];
        if (!top || !year || top * year < f.minSalary) return false;
    }
    if (!f.keywords?.length) return true;
    const t = new Set(words(`${job.title} ${extra.description ?? ''}`));
    return f.keywords.some((k) => { const p = words(k); return p.length > 0 && p.every((x) => t.has(x) || t.has(`${x}s`)); });
}
/** Order boards: those whose known titles and places fit the search first, then larger ones. */
export function rank(index, ats, f) {
    const id = new Map(index.words.map((w, i) => [w, i]));
    const T = f.titles.map((p) => words(p).map((w) => [id.get(w), id.get(`${w}s`)]));
    // A country also counts when a board only shows its cities.
    const L = f.locations.flatMap((p) => { const q = plain(p).trim(); const k = (!CODES.has(q) && CODE[q]) || Object.keys(COUNTRIES).find((c) => COUNTRIES[c].includes(q)); return [words(p).map((w) => id.get(w)), ...[...(COUNTRIES[k] ?? []), ...(CITIES[k] ?? [])].filter((c) => !c.includes(' ')).map((c) => [id.get(c)])]; });
    const share = (phrases, set) => Math.max(0, ...phrases.map((p) => (p.length ? p.filter((w) => [w].flat().some((x) => set.has(x))).length / p.length : 0)));
    const dressed = ats === 'greenhouse' || ats === 'gem';
    return index.boards.filter((b) => !dressed || !notPublic(b[1])).map(([slug, name, n, , t, l]) => {
        const ts = T.length ? share(T, new Set(t)) : 1;
        // "eu:acme": the board is on Lever's European host.
        const eu = slug.startsWith('eu:');
        return { ats, slug: eu ? slug.slice(3) : slug, ...(eu ? { eu } : {}), name: dressed && name ? cleanName(name, slug) : name, n, score: (ts === 1 ? 4 : ts) + (L.length ? share(L, new Set(l)) : 0) + Math.min(n, 500) / 1000 };
    }).sort((a, b) => b.score - a.score);
}

/** Order in which one company's jobs are taken: newest first, and every different title once before the same title in another city. */
export function bestFirst(jobs) {
    const n = new Map();
    return [...jobs].sort((a, b) => String(b.postedAt ?? '').localeCompare(String(a.postedAt ?? '')))
        .map((j) => { const t = plain(j.title); const c = n.get(t) ?? 0; n.set(t, c + 1); return [c, j]; })
        .sort((a, b) => a[0] - b[0]).map(([, j]) => j);
}
