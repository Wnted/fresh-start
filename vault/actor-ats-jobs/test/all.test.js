import test from 'node:test'; import assert from 'node:assert/strict';
import { inPlace, matches, matchesText, rank, titleHas, words } from '../src/match.js';
import { READ, parseCompany, salaryIn, text } from '../src/sources.js';
const F = { titles: [], exclude: [], locations: [], remoteOnly: false, since: null };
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
    const j = { title: 'Senior Engineer', location: 'Paris, France', remote: false, postedAt: '2026-12-20' };
    assert.ok(matches(j, F)); assert.ok(!matches(j, { ...F, exclude: ['senior'] })); assert.ok(!matches(j, { ...F, remoteOnly: true })); assert.ok(!matches(j, { ...F, since: '2026-12-21' })); assert.ok(matches(j, { ...F, since: '2026-12-20', locations: ['Spain', 'France'] }));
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
