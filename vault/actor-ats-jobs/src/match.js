const STOP = new Set(['and', 'the', 'of', 'for', 'in', 'to', 'a', 'an', 'at', 'with', 'or', 'on', 'de']);
export const plain = (s) => String(s ?? '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
/** Words of a text without accents, punctuation and filler words. Keeps c++, c#, .net and node.js whole. */
export const words = (s) => (plain(s).match(/\.net\b|[a-z0-9]+(?:\.js)?(?:\+\+|#)?|[^\s\x00-\x7f]+/g) ?? []).filter((w) => !STOP.has(w));

const COUNTRIES = {
    us: ['united states', 'usa', 'u.s.', 'us', 'united states of america'], uk: ['united kingdom', 'uk', 'england', 'scotland', 'wales', 'great britain', 'gb'],
    canada: ['canada'], germany: ['germany', 'deutschland'], austria: ['austria', 'osterreich'], switzerland: ['switzerland', 'schweiz', 'suisse'], france: ['france'], spain: ['spain', 'espana'], belgium: ['belgium', 'belgie', 'belgique'], netherlands: ['netherlands', 'nederland'], uae: ['united arab emirates', 'uae'],
};
// Larger cities, for job boards that name only the city. Names that are also well known elsewhere are left out.
const CITIES = {
    germany: 'berlin hamburg munchen munich koln cologne frankfurt stuttgart dusseldorf leipzig dortmund essen bremen dresden hannover hanover nurnberg nuremberg duisburg bochum wuppertal bielefeld bonn munster mannheim karlsruhe augsburg wiesbaden monchengladbach braunschweig kiel chemnitz aachen magdeburg freiburg krefeld lubeck mainz erfurt rostock kassel potsdam saarbrucken oldenburg osnabruck heidelberg darmstadt regensburg wurzburg ingolstadt ulm heilbronn pforzheim wolfsburg gottingen reutlingen koblenz jena trier erlangen walldorf',
    austria: 'wien graz linz salzburg innsbruck klagenfurt', switzerland: 'zurich basel lausanne winterthur luzern lucerne zug',
    netherlands: 'amsterdam rotterdam utrecht eindhoven groningen tilburg almere breda nijmegen arnhem haarlem amersfoort apeldoorn enschede zwolle leiden maastricht dordrecht zoetermeer den-haag the-hague s-hertogenbosch den-bosch',
    uk: 'london manchester birmingham leeds glasgow edinburgh liverpool bristol sheffield cardiff belfast nottingham leicester southampton newcastle-upon-tyne milton-keynes oxford cambridge reading brighton',
    france: 'paris lyon marseille toulouse bordeaux nantes lille strasbourg montpellier rennes grenoble', spain: 'madrid barcelona sevilla bilbao malaga zaragoza', belgium: 'brussels bruxelles brussel antwerpen antwerp gent ghent leuven',
};
for (const [k, v] of Object.entries(CITIES)) CITIES[k] = v.split(' ').map((x) => x.replace(/-/g, ' '));
const SAME = [['munchen', 'munich'], ['koln', 'cologne'], ['wien', 'vienna'], ['zurich', 'zuerich'], ['nurnberg', 'nuremberg'], ['hannover', 'hanover'], ['den haag', 'the hague'], ['antwerpen', 'antwerp'], ['gent', 'ghent'], ['brussels', 'brussel', 'bruxelles'], ['luzern', 'lucerne'], ['sevilla', 'seville'], ['lisbon', 'lisboa'], ['milan', 'milano'], ['rome', 'roma'], ['prague', 'praha'], ['warsaw', 'warszawa'], ['copenhagen', 'kobenhavn']];
/** "Berlin", "Office Berlin" -> Germany. "London, Ontario" and "Cambridge, MA" name their region, so the city alone proves nothing. */
const cityIn = (loc, country) => String(loc).split(/[;|/•]/).some((p) => !/,/.test(p) && !inUS(p) && CITIES[country].some((c) => has(plain(p), c)));
const STATES = 'al alabama ak alaska az arizona ar arkansas ca california co colorado ct connecticut de delaware fl florida ga georgia hi hawaii id idaho il illinois in indiana ia iowa ks kansas ky kentucky la louisiana me maine md maryland ma massachusetts mi michigan mn minnesota ms mississippi mo missouri mt montana ne nebraska nv nevada nh new-hampshire nj new-jersey nm new-mexico ny new-york nc north-carolina nd north-dakota oh ohio ok oklahoma or oregon pa pennsylvania ri rhode-island sc south-carolina sd south-dakota tn tennessee tx texas ut utah vt vermont va virginia wa washington wv west-virginia wi wisconsin wy wyoming dc district-of-columbia'.split(' ').map((x) => x.replace(/-/g, ' '));
const CODES = new Set(STATES.filter((_, i) => i % 2 === 0));
// Places abroad whose country code looks like a US state: Berlin, DE - Bangalore, IN - Tel Aviv, IL - Toronto, CA.
const ABROAD = /\b(berlin|munich|munchen|hamburg|frankfurt|cologne|koln|dusseldorf|stuttgart|leipzig|dresden|bangalore|bengaluru|mumbai|delhi|hyderabad|pune|chennai|gurgaon|gurugram|noida|kolkata|ahmedabad|jaipur|kochi|tel aviv|tel-aviv|jerusalem|herzliya|haifa|ramat gan|toronto|vancouver|montreal|ottawa|calgary|waterloo|edmonton|quebec|bogota|medellin|jakarta|casablanca|india|germany|israel|canada|colombia|on, ca|bc, ca|qc, ca|ab, ca)\b/;
const has = (text, phrase) => { const p = phrase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); return new RegExp(`(^|[^a-z0-9])${p}(?![a-z0-9])`).test(text); };

/** Is a job in the US? Looks for the country, a full state name or ", CA" at the end of a part. */
export function inUS(loc) {
    if (COUNTRIES.us.some((c) => has(plain(loc), c))) return true;
    return String(loc).split(/[;|/•]| or | and /).some((p) => {
        const m = /,\s*([A-Z]{2})(?:\s+\d{5})?\s*(?:\(.*\))?$/.exec(p.trim());
        if (m && CODES.has(m[1].toLowerCase()) && !ABROAD.test(plain(p))) return true;
        // Georgia alone may be the country.
        return STATES.some((s, i) => i % 2 && s !== 'georgia' && has(plain(p), s));
    });
}
/** Does a location text match one wanted place? */
export function inPlace(loc, want) {
    const w = plain(want).trim(); const l = plain(loc);
    if (!w) return true;
    if (COUNTRIES.us.includes(w)) return inUS(loc);
    for (const [k, v] of Object.entries(COUNTRIES)) if (v.includes(w)) return v.some((x) => has(l, x)) || (!!CITIES[k] && cityIn(loc, k));
    const same = SAME.find((a) => a.includes(w));
    if (same) return same.some((x) => has(l, x));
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
    if (f.remoteOnly && !job.remote) return false;
    if (f.locations.length && !f.locations.some((p) => inPlace(job.location ?? '', p))) return false;
    if (f.since && (!job.postedAt || job.postedAt < f.since)) return false;
    return true;
}
/** Order boards: those whose known titles and places fit the search first, then larger ones. */
export function rank(index, ats, f) {
    const id = new Map(index.words.map((w, i) => [w, i]));
    const T = f.titles.map((p) => words(p).map((w) => [id.get(w), id.get(`${w}s`)]));
    // A country also counts when a board only shows its cities.
    const L = f.locations.flatMap((p) => { const k = Object.keys(COUNTRIES).find((c) => COUNTRIES[c].includes(plain(p).trim())); return [words(p).map((w) => id.get(w)), ...(CITIES[k] ?? []).filter((c) => !c.includes(' ')).map((c) => [id.get(c)])]; });
    const share = (phrases, set) => Math.max(0, ...phrases.map((p) => (p.length ? p.filter((w) => [w].flat().some((x) => set.has(x))).length / p.length : 0)));
    return index.boards.map(([slug, name, n, , t, l]) => {
        const ts = T.length ? share(T, new Set(t)) : 1;
        return { ats, slug, name, n, score: (ts === 1 ? 4 : ts) + (L.length ? share(L, new Set(l)) : 0) + Math.min(n, 500) / 1000 };
    }).sort((a, b) => b.score - a.score);
}
