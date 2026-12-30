import test from 'node:test'; import assert from 'node:assert/strict';
import { cleanName, inPlace, matches, matchesText, notPublic, places, rank, titleHas, words } from '../src/match.js';
import { arrangementOf, enrich, kindOf, kindsIn, levelOf, yearsIn } from '../src/facts.js';
import { READ, UNDATED, boardOfSite, mentions, ownSite, parseCompany, siteName, salaryIn, text } from '../src/sources.js';
import { pack, unpack } from '../src/index-file.js';
const F = { titles: [], exclude: [], locations: [], since: null };
test('titles', () => {
    assert.ok(titleHas('Senior Account Executive, Mid-Market', 'account executive')); assert.ok(titleHas('Software Engineers', 'engineer'));
    assert.ok(!titleHas('Engineering Manager', 'engineer')); assert.ok(titleHas('C++ Developer', 'c++')); assert.ok(!titleHas('C Developer', 'c++')); assert.ok(!titleHas('x', '  '));
    assert.deepEqual(words('Développeur .NET / Node.js (C#)'), ['developpeur', '.net', 'node.js', 'c#']);
});
test('places', () => {
    for (const [l, w, r] of [['San Francisco, CA', 'United States', true], ['Remote - US', 'usa', true], ['Toronto, Canada', 'us', false], ['Austin, Texas', 'TX', true], ['Austin, TX', 'texas', true], ['London, UK', 'United Kingdom', true],
        ['London, UK', 'us', false], ['Tbilisi, Georgia', 'united states', false], ['Sydney, Australia', 'us', false], ['New York, NY; London', 'new york', true], ['New York City', 'New York, NY', true], ['Austin, TX', 'Austin, TX', true], ['München', 'munchen', true],
        ['Milan, Italy', 'us', false], ['Boston, MA or Remote', 'us', true], ['Berlin, DE', 'us', false], ['Bangalore, IN', 'us', false], ['Toronto, ON, CA', 'us', false], ['Dover, DE', 'us', true], ['Portland, OR', 'Portland, ME', false], ['Indianapolis, IN (Hybrid)', 'united states', true], ['Newark, New Jersey', 'us', true]]) {
        assert.equal(inPlace(l, w), r, `${l} / ${w}`);
    }
});
test('a city alone proves its country only when no other region is named', () => {
    for (const [l, w, r] of [['Berlin', 'Germany', true], ['Büro München', 'Deutschland', true], ['Sofia; Köln', 'germany', true], ['London, Ontario', 'uk', false], ['Cambridge, MA', 'uk', false], ['London', 'united kingdom', true], ['Berlin', 'France', false], ['Berlin, Connecticut', 'germany', false],
        ['München', 'Munich', true], ['Vienna, Austria', 'Wien', true], ['Paris, TX', 'france', false], ['Wien', 'Austria', true], ['Den Haag', 'Netherlands', true], ['Essential Office', 'germany', false]]) assert.equal(inPlace(l, w), r, `${l} / ${w}`);
});
test('filters', () => {
    const j = { title: 'Senior Engineer', location: 'Paris, France', workplaceType: 'Hybrid', remote: false, postedAt: '2026-12-20' };
    assert.ok(matches(j, F)); assert.ok(!matches(j, { ...F, exclude: ['senior'] })); assert.ok(!matches(j, { ...F, workplace: ['Remote'], })); assert.ok(!matches(j, { ...F, since: '2026-12-21' })); assert.ok(matches(j, { ...F, since: '2026-12-20', locations: ['Spain', 'France'] }));
    assert.ok(!matches({ ...j, postedAt: null }, { ...F, since: '2026-01-01' })); assert.ok(!matches({ ...j, location: null }, { ...F, locations: ['France'] }));
});
test('remote as a location', () => { const f = { ...F, locations: ['Remote'] }; assert.ok(matches({ title: 'A', location: 'Boston', remote: true }, f)); assert.ok(!matches({ title: 'A', location: 'Boston', remote: false }, f)); });
test('salary', () => {
    assert.deepEqual(salaryIn('range is $120,000 - $150,500 USD per year'), { salaryMin: 120000, salaryMax: 150500, salaryCurrency: 'USD', salaryPeriod: 'year' });
    assert.equal(salaryIn('£60k–£80k').salaryMax, 80000); assert.equal(salaryIn('CA$100,000 to CA$130,000').salaryCurrency, 'CAD'); assert.deepEqual(salaryIn('$25 - $30.50 per hour'), { salaryMin: 25, salaryMax: 30.5, salaryCurrency: 'USD', salaryPeriod: 'hour' }); assert.equal(salaryIn('€18/hour').salaryMax, 18); assert.equal(salaryIn('saves $5 per hour'), null); assert.equal(salaryIn('$30 lunch'), null); assert.equal(salaryIn('raised $50 million and 10,000 users'), null); assert.equal(salaryIn('$100,000—$120,000 CAD').salaryCurrency, 'CAD');
});
test('text', () => assert.equal(text('<p>A &amp; B</p><ul><li>one</li><li>two</li></ul>'), 'A & B\n\n- one\n- two'));
test('rank puts fitting boards first', () => {
    const ix = { words: ['engineer', 'nurse', 'paris'], boards: [['big', null, 400, 1, [1], []], ['fit', null, 3, 1, [0], [2]]] };
    { const [b] = rank({ words: ['x'], boards: [['eu:olx', 'OLX', 5, 1, [0], []]] }, 'lever', { titles: [], locations: [] }); assert.equal(b.slug, 'olx'); assert.equal(b.eu, true); }
    assert.equal(rank(ix, 'ashby', { titles: ['engineer'], locations: ['Paris'] })[0].slug, 'fit'); assert.equal(rank(ix, 'ashby', { titles: [], locations: [] })[0].slug, 'big'); assert.equal(rank({ words: ['nurse', 'niederlande'], boards: [['big', null, 400, 1, [0], []], ['nl', null, 3, 1, [0], [1]]] }, 'ashby', { titles: ['nurse'], locations: ['NL'] })[0].slug, 'nl');
});
test('companies', () => {
    const k = [{ ats: 'ashby', slug: 'Base-Power', name: null }, { ats: 'greenhouse', slug: 'figma', name: 'Figma' }];
    assert.equal(parseCompany('figma.com', k)[0].slug, 'figma'); assert.equal(parseCompany('base power', k)[0].ats, 'ashby'); assert.deepEqual(parseCompany('https://jobs.eu.lever.co/abc/123', k), [{ ats: 'lever', slug: 'abc', eu: true }]);
    assert.deepEqual(parseCompany('https://job-boards.greenhouse.io/anthropic/jobs/1', k), [{ ats: 'greenhouse', slug: 'anthropic' }]); assert.equal(parseCompany('nobody', k).length, 0);
});
test('readers', async () => {
    const g = await READ.greenhouse('x', async () => ({ jobs: [{ id: 1, title: ' AE ', location: { name: 'Remote - US' }, content: '&lt;p&gt;Pay $100,000 - $120,000&lt;/p&gt;', first_published: '2026-12-01T10:00:00-05:00', departments: [{ name: 'Sales' }], absolute_url: 'u' }] }));
    assert.equal(g[0].remote, true); assert.equal(g[0].more().salaryMin, 100000); assert.equal(g[0].more().description, 'Pay $100,000 - $120,000'); assert.equal(await READ.lever('x', async () => null), null);
    const a = await READ.ashby('x-y', async () => ({ jobs: [{ id: 1, title: 'A', isRemote: true, workplaceType: 'Hybrid', location: 'Berlin', address: { postalAddress: { addressCountry: 'Germany' } }, descriptionPlain: 'd' }, { id: 2, title: 'B', isListed: false }] }));
    assert.equal(a.length, 1); assert.equal(a[0].remote, false); assert.equal(a[0].location, 'Berlin, Germany'); assert.equal(a[0].company, 'X Y');
});
test('links of the other systems', () => {
    for (const [u, ats, slug] of [['https://bunq.recruitee.com/o/x', 'recruitee', 'bunq'], ['https://apply.workable.com/huggingface/', 'workable', 'huggingface'], ['https://abc-gmbh.jobs.personio.de/job/1', 'personio', 'abc-gmbh'], ['https://abc.jobs.personio.com', 'personio', 'abc'], ['https://habyt.bamboohr.com/careers/1', 'bamboohr', 'habyt'], ['https://tt.teamtailor.com/jobs', 'teamtailor', 'tt'], ['https://nypl.pinpointhq.com/en/postings', 'pinpoint', 'nypl']]) assert.deepEqual(parseCompany(u, []), [{ ats, slug }], u);
    assert.deepEqual(parseCompany('https://apply.workable.com/j/81B46579FE', []), []);
});
test('readers of the other systems', async () => {
    const [r] = await READ.recruitee('x', async () => ({ offers: [{ id: 1, title: 'A', company_name: 'X BV', locations: [{ city: 'Utrecht', state: 'Utrecht', country: 'Netherlands' }], employment_type_code: 'parttime_fixed_term', published_at: '2026-12-15 10:26:39 UTC', salary: { min: '3000', max: '4000', currency: 'EUR', period: 'month' }, description: '<p>a</p>', requirements: '<p>b</p>', careers_url: 'u' }] }));
    assert.equal(r.location, 'Utrecht, Netherlands'); assert.equal(r.employmentType, 'Part-time'); assert.equal(r.postedAt, '2026-12-15'); assert.deepEqual([r.more().salaryMin, r.more().salaryPeriod], [3000, 'month']); assert.match(r.more().description, /a\n+b/);
    const w = await READ.workable('x', async () => ({ name: 'X', jobs: [{ shortcode: 'A', title: 'T', city: 'Paris', country: 'France' }, { shortcode: 'A', title: 'T', city: 'Lyon', country: 'France' }] }));
    assert.equal(w.length, 1); assert.equal(w[0].location, 'Paris, France; Lyon, France');
    const xml = '<workzag-jobs><position><id>7</id><subcompany>X &amp; Y GmbH</subcompany><office>Berlin</office><additionalOffices><office>Köln</office></additionalOffices><name>Real title</name><jobDescriptions><jobDescription><name>Tasks</name><value><![CDATA[<ul><li>one</li></ul>]]></value></jobDescription></jobDescriptions><employmentType>permanent</employmentType><schedule>part-time</schedule><createdAt>2026-03-05T12:39:00+00:00</createdAt></position></workzag-jobs>';
    const [p] = await READ.personio('x', async () => xml);
    assert.equal(p.title, 'Real title'); assert.equal(p.company, 'X & Y GmbH'); assert.equal(p.location, 'Berlin; Köln'); assert.equal(p.employmentType, 'Part-time'); assert.equal(p.more().description, 'Tasks\n- one'); assert.equal(await READ.personio('x', async () => '<html>'), null);
    const feed = (d) => `<workzag-jobs><position><id>5</id><name>A</name><jobDescriptions>${d}</jobDescriptions></position></workzag-jobs>`; const asked = [];
    const [o] = await READ.personio('x', async (u) => { asked.push(u); return feed(/language=en/.test(u) ? '<jobDescription><name>Role</name><value><![CDATA[<p>English</p>]]></value></jobDescription>' : ''); });
    assert.equal(o.late, true); assert.equal((await o.more()).description, 'Role\nEnglish'); await o.more(); assert.equal(asked.length, 2);
    const [z] = await READ.personio('x', async (u) => { if (/language/.test(u)) throw new Error('busy'); return feed(''); }); assert.equal((await z.more()).description, '');
    const [n] = await READ.pinpoint('x', async () => ({ data: [{ id: 1, title: 'T', workplace_type: 'onsite', employment_type_text: 'Full Time', location: { city: 'New York', province: 'New York' }, compensation_visible: false, compensation_minimum: 5, description: 'd' }] }));
    assert.equal(n.location, 'New York'); assert.equal(n.workplaceType, 'On-site'); assert.equal(n.more().salaryMin, null);
});
test('countries by city, state code and foreign name', () => {
    for (const [l, w, r] of [['San Francisco', 'United States', true], ['Baldwin NY', 'us', true], ['Austin, Tx', 'us', true], ['Remote - Philippines', 'us', false], ['Bangalore', 'India', true], ['IN-Karnataka-Bangalore', 'india', true], ['Munich, Bavière, Allemagne', 'Germany', true], ['Palma, Spanien', 'spain', true],
        ['Albuquerque, New Mexico', 'Mexico', false], ['Santa Fe, NM', 'us', true], ['Belfast, Northern Ireland', 'Ireland', false], ['Belfast, Northern Ireland', 'UK', true], ['Toronto', 'Canada', true], ['Toronto', 'us', false], ['Dublin, OH', 'Ireland', false], ['Dublin', 'Ireland', true], ['Melbourne, FL', 'australia', false],
        ['Seoul, Korea', 'South Korea', true], ['Prague', 'Czech Republic', true], ['Tbilisi, Georgia', 'us', false], ['Milano MI', 'us', false], ['Berlin DE', 'us', false], ['San Jose, Costa Rica', 'us', false], ['Remote', 'us', false], ['Sydney', 'Australia', true], ['Vancouver, WA', 'us', true], ['Vancouver, BC', 'us', false], ['Calgary, AB', 'Canada', true], ['Montréal, Québec', 'canada', true], ['Ontario, CA', 'canada', false], ['Berlin, Hamburg, Köln', 'Germany', true], ['Utrecht', 'NL', true], ['Lyon, France', 'FR', true], ['Dover, Delaware', 'DE', true], ['Indiana', 'India', false], ['Atlanta, Georgia', 'us', true]]) assert.equal(inPlace(l, w), r, `${l} / ${w}`);
});
test('keywords and salary', () => {
    const j = { title: 'Engineer' }; const x = { description: 'We use Python, and AWS.', salaryMin: 50, salaryMax: 60, salaryPeriod: 'hour' };
    assert.ok(matchesText(j, x, {})); assert.ok(matchesText(j, x, { keywords: ['cobol', 'python aws'] })); assert.ok(!matchesText(j, x, { keywords: ['python gcp'] }));
    assert.ok(matchesText(j, x, { minSalary: 120000 })); assert.ok(!matchesText(j, x, { minSalary: 130000 })); assert.ok(!matchesText(j, { description: '' }, { minSalary: 1 }));
});
test('teamtailor and bamboohr', async () => {
    const [t] = await READ.teamtailor('x', async () => '<rss><channel><title>A &amp; B</title><item><title>Säljare</title><description>&lt;p&gt;hej&lt;/p&gt;</description><pubDate>Fri, 18 Dec 2026 09:13:51 +0100</pubDate><link>https://x/jobs/1</link><remoteStatus>fully</remoteStatus><guid>g</guid><tt:locations><tt:location><tt:name>HQ</tt:name><tt:city>Oslo</tt:city><tt:country>Norway</tt:country></tt:location></tt:locations><tt:department>Sales</tt:department></item></channel></rss>');
    assert.deepEqual([t.title, t.location, t.remote, t.postedAt, t.department, t.more().description], ['Säljare', 'Oslo, Norway', true, '2026-12-18', 'Sales', 'hej']); assert.equal(await READ.teamtailor('x', async () => null), null);
    const get = async (u) => (u.endsWith('/list') ? { result: [{ id: '5', jobOpeningName: 'Estimator', departmentLabel: 'Ops', employmentStatusLabel: 'Full-Time', location: { city: 'Damascus', state: 'Oregon' }, atsLocation: { country: null }, locationType: '2' }] } : { result: { jobOpening: { description: '<p>d</p>', compensation: '$30 - $40/hr', datePosted: '2026-12-04', location: { addressCountry: 'United States' } } } });
    const [b] = await READ.bamboohr('dc', get); const m = await b.more();
    assert.deepEqual([b.location, b.workplaceType, b.employmentType, m.location, m.postedAt, m.salaryMax, m.salaryPeriod], ['Damascus, Oregon', 'Hybrid', 'Full-time', 'Damascus, Oregon, United States', '2026-12-04', 40, 'hour']);
    assert.ok(matches({ ...b }, { ...F, since: '2026-12-01' })); assert.equal(await READ.bamboohr('dc', async () => null), null);
});
test('newest jobs and different titles of a company go first', async () => {
    const { bestFirst } = await import('../src/match.js'); const j = (id, title, postedAt) => ({ id, title, postedAt });
    assert.deepEqual(bestFirst([j(1, 'Nurse', '2023-01-01'), j(2, 'Nurse', '2026-01-01'), j(3, 'Cook', '2024-01-01'), j(4, 'Driver', null)]).map((x) => x.id), [2, 3, 4, 1]);
});
test('websites with any ending, and career sites on the company\'s own address', async () => {
    const k = [{ ats: 'recruitee', slug: 'idealo', name: 'idealo internet GmbH' }];
    for (const t of ['idealo.de', 'https://www.idealo.de/karriere', 'jobs.idealo.com', 'idealo.co.uk']) assert.equal(parseCompany(t, k)[0]?.slug, 'idealo', t);
    for (const t of ['notidealo.de', 'idealo.other.com', 'https://jobs.lever.co', 'Acme, Inc.']) assert.equal(parseCompany(t, k).length, 0, t);
    assert.equal(siteName('jobs.acme.co.uk'), 'acme'); const ask = (o) => async (u) => o[u] ?? null;
    assert.deepEqual(await ownSite('https://jobs.a.com/o/x', ask({ 'https://jobs.a.com/api/offers/': '{"offers":[]}' })), { ats: 'recruitee', slug: 'jobs.a.com' });
    const tt = { 'https://jobs.a.com/jobs.rss?per_page=1': '<rss xmlns:tt="https://teamtailor.com/locations">' };
    assert.deepEqual(await ownSite('jobs.a.com', ask(tt)), { ats: 'teamtailor', slug: 'jobs.a.com' }); assert.ok((await ownSite('jobs.a.com', ask({ ...tt, 'https://jobs.a.com/robots.txt': 'search=no' }))).optedOut);
    for (const t of ['a.com', 'www.a.com', 'openai', 'https://jobs.lever.co/a']) assert.equal(await ownSite(t, async () => { throw new Error('asked'); }), null, t);
});
test('level and years of experience', () => {
    for (const [s, l] of [['Senior Account Executive', 'Senior'], ['Engineering Manager', 'Manager'], ['Account Manager', null], ['Senior Product Manager', 'Senior'], ['Vice President, Sales', 'Executive'], ['Head of Growth', 'Director'], ['Staff Software Engineer', 'Lead'], ['Staff Accountant', null], ['Praktikant (m/w/d)', 'Internship'], ['Software Engineer II', 'Mid'], ['Project Manager - CTO Support', null], ['Internal Auditor', null]]) assert.equal(levelOf(s), l, s);
    assert.deepEqual([levelOf('Engineer', 1), levelOf('Engineer', 3), levelOf('Engineer', 5), levelOf('Junior Engineer', 5)], ['Entry', 'Mid', 'Senior', 'Entry']);
    for (const [s, n] of [['- 5+ years of experience in sales', 5], ['We are looking for 5+ years of practical experience in Java', 5], ['- 4 to 7 years in procurement', 4], ['You have\n- 3+ years managing engineers', 3], ['Seven (7) years of IT experience', 7], ['Mindestens 2 Jahre Berufserfahrung', 2], ['Werkervaring: 3-6 jaar', 3],
        ['We have over 20 years of experience', null], ['Our team has 15 years of experience', null], ['Must be at least 18 years of age', null], ['Seit 12 Jahren begeistert Kremer', null], ['a 4 year degree', null]]) assert.equal(yearsIn(s), n, s);
});
test('kind and place from the text', () => {
    assert.deepEqual(kindsIn('Full-time or part-time'), ['Part-time', 'Full-time']); assert.deepEqual(kindsIn('freelance'), ['Contract']);
    assert.equal(kindOf('Nurse', 'This full-time role'), 'Full-time'); assert.equal(kindOf('Nurse', 'full-time or part-time'), null); assert.equal(kindOf('Contract Manager', ''), null); assert.equal(kindOf('Engineer (Contract)', ''), 'Contract');
    assert.equal(arrangementOf('This is a hybrid role based in Prague'), 'Hybrid'); assert.equal(arrangementOf('3 days a week in our office'), 'Hybrid'); assert.equal(arrangementOf('5 days a week in our office'), 'On-site'); assert.equal(arrangementOf('we may accommodate a remote or hybrid position'), null); assert.equal(arrangementOf('This role is remote.'), 'Remote'); assert.equal(arrangementOf('We build remote sensors'), null);
});
test('filters on what the text says', () => {
    const j = { title: 'Account Executive', location: 'Delhi, India', workplaceType: null, employmentType: null }; const m = enrich(j, { description: 'This is a hybrid role. Full-time. 5+ years of experience in sales.' });
    assert.deepEqual([m.workplaceType, m.employmentType, m.seniority, m.yearsOfExperience, m.remote], ['Hybrid', 'Full-time', 'Senior', 5, false]);
    for (const [f, r] of [[{ workplace: ['Hybrid'] }, true], [{ workplace: ['Remote'] }, false], [{ kinds: ['Full-time'] }, true], [{ kinds: ['Contract'] }, false], [{ levels: ['Senior', 'Lead'] }, true], [{ levels: ['Entry'] }, false], [{ withSalary: true }, false]]) assert.equal(matches(j, { ...F, ...f }) && matchesText(j, m, f), r, JSON.stringify(f));
    assert.ok(!matches(j, { ...F, notIn: ['India'] })); assert.ok(matches(j, { ...F, notIn: ['Germany'] })); assert.ok(!matches({ ...j, employmentType: 'Part-time' }, { ...F, kinds: ['Full-time'] }));
});
test('departments', () => {
    const f = (departments) => ({ titles: [], exclude: [], locations: [], departments }); const j = (department) => ({ title: 'X', department });
    for (const [d, w, o] of [['Sales & Marketing', ['sales'], true], ['Engineering', ['Sales', 'engineering'], true], ['Presales', ['sales'], false], [null, ['sales'], false], [null, [], true], ['Data Science', ['science data'], true], ['Data', ['data science'], false]]) assert.equal(matches(j(d), f(w)), o, `${d} ${w}`);
});
test('JazzHR pages and Gem', async () => {
    const list = `<title>X &amp; Y - Career Page</title><script>"resumator"</script><ul><li class="list-group-item"><h3><a href="https://x.applytojob.com/apply/Ab1/Sales-Rep"> Sales Rep </a></h3><ul><li><i class='fa fa-map-marker'></i>Austin, TX</li><li><i class='fa fa-sitemap'></i>Sales</li></ul></li><li class="list-group-item"><a href="https://x.applytojob.com/apply/Cd2/Nurse">Nurse (Remote)</a></li></ul>`;
    const page = `<div class="job-attributes-container"><div><i class='fa fa-clock-o'></i>Contracted </div></div><div class='col description' id="job-description"><div>Pay $20 - $25 per hour</div><p>End</p></div><div>Apply here</div>`;
    const l = await READ.jazzhr('x', async (u) => (/Ab1/.test(u) ? page : /Cd2/.test(u) ? '<html>' : list));
    assert.deepEqual(l.map((j) => [j.id, j.title, j.company, j.location, j.department, j.remote]), [['jazzhr:Ab1', 'Sales Rep', 'X & Y', 'Austin, TX', 'Sales', false], ['jazzhr:Cd2', 'Nurse (Remote)', 'X & Y', null, null, true]]);
    const m = await l[0].more(); assert.equal(m.description, 'Pay $20 - $25 per hour\nEnd'); assert.deepEqual([m.salaryMax, m.salaryPeriod, m.employmentType], [25, 'hour', 'Contract']);
    await assert.rejects(l[1].more()); assert.equal(await READ.jazzhr('x', async () => '<html>'), null);
    assert.ok(!matches(l[0], { titles: [], exclude: [], locations: [], since: '2026-01-01' })); // no date: not read in vain
    const [g] = await READ.gem('x-y', async () => [{ id: 'q', title: 'T ', location: { name: 'Paris' }, offices: [{ location: { name: 'Paris' } }], location_type: 'hybrid', employment_type: 'full_time', first_published_at: '2026-06-04T02:17:41Z', content: '<p>a</p>', absolute_url: 'u' }]);
    assert.deepEqual([g.title, g.location, g.workplaceType, g.employmentType, g.postedAt, g.more().description], ['T', 'Paris', 'Hybrid', 'Full-time', '2026-06-04', 'a']);
    assert.deepEqual(parseCompany('https://jobs.gem.com/felix/am9', []), [{ ats: 'gem', slug: 'felix' }]); assert.deepEqual(parseCompany('https://x.applytojob.com/apply/Ab1', []), [{ ats: 'jazzhr', slug: 'x' }]);
});
test('systems without dates are named', async () => {
    assert.ok(UNDATED.every((a) => READ[a]));
    const l = await READ.pinpoint('x', async () => ({ data: [{ id: 1, title: 'Nurse', url: 'u' }] })); assert.equal(l[0].postedAt, null); assert.ok(!matches(l[0], { titles: [], exclude: [], locations: [], since: '2026-01-01' }));
});

test('company list file: what is packed comes back, the order of words aside', () => {
    const o = { words: ['berlin', 'unused', 'engineer', 'data'], boards: [['a', 'A', 3, 20000, [3, 2], [0], 1], ['eu:b', null, 1, 20001, [2], []]] };
    const r = unpack(pack(o)); const say = (x) => x.boards.map((b) => [...b.slice(0, 4), b[4].map((i) => x.words[i]).sort(), b[5].map((i) => x.words[i]).sort(), ...b.slice(6)]);
    assert.deepEqual(say(r), say(o)); assert.equal(r.words.length, 3);
});

const cs = await import('../src/careersite.js'); const { linkedBoards, searchSite, siteOf } = await import('../src/sources.js');
const SF = (o = '') => `<html><meta property="og:title" content="Assistant Engineer (Albany)"><div itemtype="http://schema.org/JobPosting"><span class="joblayouttoken-label" role="heading">Posting Start Date: </span> <span lang="en-US">12/22/26 </span><span class="joblayouttoken-label">Job Family: </span> <span>Building </span>${o}<span itemprop="description"><span>Part one</span> more</span><span itemprop="description">[[LEGAL]]Part two</span></div>`;
test('career site: labels, city in the address and text in parts', () => {
    const u = 'https://careers.a.com/job/Albany-Assistant-Engineer-%28Albany%29-NY-12201/1460706400/'; const j = cs.posting(SF(), true, u);
    assert.deepEqual([j.location, j.posted, j.department, text(j.html)], ['Albany, NY', '2026-12-22', 'Building', 'Part one more\nPart two']);
    assert.equal(cs.placeInAddress('https://a.com/job/Essen-Product-Sales-Manager-%28mwd%29-NW-45128/1379197555/', 'Product Sales Manager (m/w/d)'), 'Essen');
    assert.equal(cs.placeInAddress('https://a.com/job/Product-Sales-Manager/1379197555/', 'Product Sales Manager'), null);
    assert.equal(cs.posting(SF('<span class="joblayouttoken-label">Standort: </span> <span>Ulm</span>'), true, u).location, 'Ulm');
});
test('career site: country codes of SuccessFactors', () => { const p = (a) => cs.posting(`<script src="https://rmkcdn.successfactors.com/a.js"></script><div itemtype="http://schema.org/JobPosting"><meta itemprop="title" content="Cook"><meta itemprop="streetAddress" content="${a}"></div>`, true).location; assert.deepEqual([p('Budapest, HU, 1037'), p('Mason, IL, US, 45040'), p('Ulm')], ['Budapest, Hungary', 'Mason, IL, United States', 'Ulm']); });
test('career site as a job board: full jobs, a large site in part with the fitting jobs first', async () => {
    const n = 450; const seen = []; const ld = (i) => `<script type="application/ld+json">${JSON.stringify({ '@type': 'JobPosting', title: i === 449 ? 'Cook' : 'Nurse', description: '&lt;p&gt;Hi&lt;/p&gt;', employmentType: ['FULL_TIME'], hiringOrganization: { name: 'Acme' }, jobLocation: { address: { addressLocality: 'Ulm', addressCountry: 'DE' } }, baseSalary: { currency: 'EUR', value: { minValue: 40000, maxValue: 50000, unitText: 'YEAR' } } })}</script>`;
    const get = async (u) => { if (/robots/.test(u)) return null; if (/sitemap/.test(u)) return { url: u, body: Array.from({ length: n }, (_, i) => `<loc>https://jobs.acme.com/job/${i === 449 ? 'cook' : 'nurse'}/${1000000 + i}</loc>`).join('') }; seen.push(u); return { url: u, body: ld(Number(u.split('/').pop()) - 1000000) }; };
    const l = await READ.careersite('jobs.acme.com', get, false, { first: (u) => /cook/.test(u) });
    assert.equal(l.length, 400); assert.match(seen[0], /cook/); assert.match(l.note, /Only 400 of 450/);
    let k = 0; const few = await READ.careersite('jobs.acme.com', get, false, { enough: (x) => x.title === 'Nurse' && x.more().salaryMax === 50000 && ++k >= 10 }); assert.ok(few.length >= 10 && few.length < 15 && !few.note);
    const j = l[0]; const m = j.more(); assert.deepEqual([j.id, j.title, j.company, j.location, j.employmentType, m.salaryMax, m.salaryPeriod, m.description], ['careersite:jobs.acme.com:1000449', 'Cook', 'Acme', 'Ulm, Germany', 'Full-time', 50000, 'year', 'Hi']);
});
test('websites that are not in the list', async () => {
    assert.deepEqual([siteOf('https://www.acme.com/x'), siteOf('Acme Inc'), siteOf('jobs.lever.co/acme')], ['www.acme.com', null, null]);
    const h = '<a href="https://boards.greenhouse.io/other">x</a><a href="https://jobs.ashbyhq.com/acme-hq/1?a=1">y</a>'; assert.deepEqual(linkedBoards(h, 'acme.com').map((b) => `${b.ats}/${b.slug}`), ['ashby/acme-hq']); assert.deepEqual(linkedBoards(h, 'zebra.com'), []);
    const page = async (u) => (u === 'https://acme.com' ? { url: u, html: '<a href="/careers">Careers</a>' } : u === 'https://acme.com/careers' ? { url: u, html: '<a href="https://jobs.big.com/a">All jobs</a>' } : /jobs\.big\.com/.test(u) ? { url: u, html: '' } : null);
    assert.deepEqual(await searchSite('acme.com', page), { hosts: ['acme.com'], visited: ['acme.com', 'jobs.big.com'] });
});
test('one website gives one board', () => {
    const l = [{ ats: 'greenhouse', slug: 'ramp', n: 1 }, { ats: 'ashby', slug: 'Ramp', n: 120 }, { ats: 'lever', slug: 'ramp-uk', n: 900 }];
    assert.equal(boardOfSite(l, null, 'ramp.com').ats, 'ashby'); assert.equal(boardOfSite(l, { ats: 'greenhouse', slug: 'RAMP' }, 'ramp.com').n, 1);
    assert.equal(boardOfSite(l, { ats: 'gem', slug: 'ramp' }, 'ramp.com').ats, 'gem'); assert.equal(boardOfSite([l[2]], null, 'ramp.com').slug, 'ramp-uk');
});
test('a job board that is only linked on the about page', async () => {
    const { searchSite } = await import('../src/sources.js');
    const site = { 'https://acme.ai': '<a href="/company">About</a>', 'https://acme.ai/company': '<a href="https://jobs.ashbyhq.com/acme/1">Jobs</a>' };
    assert.equal((await searchSite('acme.ai', async (u) => (site[u] ? { url: u, html: site[u] } : null))).board?.slug, 'acme');
});
test('a board that mentions the website is not only a namesake', () => {
    const by = (x, host = 'acme.com') => { const m = mentions(host); m.see(null); m.see(x); m.see({ a: 'other' }); return m.found; };
    for (const x of ['write to jobs@acme.com.', { jobs: [{ content: '<a href="https://www.acme.com/x">' }] }, 'see acme.com', ['https://jobs.acme.com']]) assert.ok(by(x));
    for (const x of ['notacme.com', 'https://acme.com.au', 'https://acme.community', 'https://acme.recruitee.com', 'acme']) assert.ok(!by(x));
    assert.ok(by('https://acme.co.uk/', 'www.acme.co.uk'));
});
test('a board link inside escaped page data ends at the quote', () => {
    assert.deepEqual(linkedBoards('<div data-x="{&quot;url&quot;:&quot;https://jobs.ashbyhq.com/triomics&quot;,&quot;target&quot;:1}">', 'triomics.com').map((b) => `${b.ats}/${b.slug}`), ['ashby/triomics']);
});

test('regions, names of boards, boards for staff only', () => {
    const at = (l, p) => places(p).some((x) => inPlace(l, x));
    for (const l of ['Berlin', 'Remote, EMEA', 'London', 'Dublin, Ireland', 'Warsaw, Poland']) assert.ok(at(l, 'Europe'), l);
    for (const l of ['Paris, TX', 'Poland, OH', 'Toronto, ON', 'New York', 'Tel Aviv, Israel']) assert.ok(!at(l, 'Europe'), l);
    assert.ok(!at('London', 'EU')); assert.ok(at('Zurich', 'DACH')); assert.ok(at('Sao Paulo, Brazil', 'latam')); assert.ok(at('Austin, TX', 'North America')); assert.ok(at('Sydney', 'APAC'));
    assert.ok(inPlace('Germany, DE', 'Germany')); assert.ok(inPlace('Toronto, Canada, CA', 'Canada')); assert.deepEqual(places('Berlin'), ['Berlin']);
    for (const [n, s, w] of [['Careers at KKR', 'stage', 'KKR'], ['Rubrik Job Board', 'rubrik', 'Rubrik'], ['Graphcore Early Careers', 'graphcore-early-careers', 'Graphcore'], ['Backblaze External Website', 'backblaze', 'Backblaze'], ['Form3 - External', 'form3', 'Form3'], ['Career Team', 'careerteam', 'Career Team'], ['MrBeast Contract Jobs', 'aplayers', 'MrBeast Contract Jobs'], ['Stripe', 'stripe', 'Stripe']]) assert.equal(cleanName(n, s), w);
    assert.ok(notPublic('Optiver Private Jobs')); assert.ok(notPublic('SanMar-Internal')); assert.ok(!notPublic('Internal Medicine Group')); assert.ok(!notPublic('Private Equity Co'));
});
