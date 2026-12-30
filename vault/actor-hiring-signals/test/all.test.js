import test from 'node:test'; import assert from 'node:assert/strict';
import { BOARDS, boardUrl, careerLinks, findBoard, ownSite, workdayDate } from '../src/boards.js';
import { byName, nameIndex, plainName } from '../src/names.js';
import { fits, fromRow, named, namedBoard, ownBoard, parseInput, resolve, split } from '../src/resolve.js';
import { analyse, isLeader, team } from '../src/signals.js';
const from = (o) => async (u) => o[u] ?? null;
test('finds boards in links and pages', () => {
    for (const [t, ats, slug] of [['https://boards.greenhouse.io/embed/job_board/js?for=ramp', 'greenhouse', 'ramp'], ['https://jobs.lever.co/palantir/123', 'lever', 'palantir'], ['https:\\/\\/jobs.ashbyhq.com\\/linear', 'ashby', 'linear'],
        ['https://acme.recruitee.com/o/x', 'recruitee', 'acme'], ['https://apply.workable.com/acme/', 'workable', 'acme'], ['https://acme.jobs.personio.com/job/1', 'personio', 'acme'], ['https://acme.teamtailor.com/jobs', 'teamtailor', 'acme'],
        ['<script src="https://acme.bamboohr.com/js/embed.js">', 'bamboohr', 'acme'], ['https://acme.pinpointhq.com', 'pinpoint', 'acme'], ['https://x.wd5.myworkdayjobs.com/en-US/Careers', 'workday', 'x.wd5.myworkdayjobs.com/x/Careers']]) {
        const b = findBoard(t); assert.equal(b?.ats, ats, t); assert.equal(b.slug, slug, t);
    }
    for (const t of ['https://www.bamboohr.com', 'https://app.teamtailor.com', 'https://images.teamtailor-cdn.com/a.png', 'https://acme.com/jobs']) assert.equal(findBoard(t), null, t);
    assert.equal(findBoard('https://jobs.eu.lever.co/acme').eu, true);
});
test('board addresses lead back to the same board', () => {
    for (const ats of Object.keys(BOARDS).filter((a) => a !== 'workday')) { const b = { ats, slug: 'acme', eu: false }; assert.deepEqual(findBoard(boardUrl(b)), b, ats); }
    assert.equal(boardUrl({ ats: 'teamtailor', slug: 'jobs.acme.com' }), 'https://jobs.acme.com');
});
test('reads Personio, Teamtailor, BambooHR and Pinpoint', async () => {
    const p = await BOARDS.personio('a', from({ 'https://a.jobs.personio.de/xml': '<workzag-jobs><position><id>7</id><office>Köln</office><additionalOffices><office>Bonn</office></additionalOffices><department>R&amp;D</department><name><![CDATA[Dev]]></name><jobDescriptions><jobDescription><name>Wrong</name></jobDescription></jobDescriptions><createdAt>2026-12-01T10:00:00+00:00</createdAt></position></workzag-jobs>' }));
    assert.deepEqual(p, [{ id: '7', title: 'Dev', department: 'R&D', location: 'Köln; Bonn', url: 'https://a.jobs.personio.de/job/7', postedAt: '2026-12-01' }]);
    const rss = '<rss><channel><title>A</title><item><title>Chef</title><description>&lt;title&gt;</description><pubDate>Tue, 01 Dec 2026 09:00:00 +0100</pubDate><link>https://jobs.a.com/jobs/1</link><guid>g1</guid><tt:locations><tt:location><tt:city>Oslo</tt:city><tt:country>Norway</tt:country></tt:location></tt:locations><tt:department>Food</tt:department></item></channel></rss>';
    const t = await BOARDS.teamtailor('jobs.a.com', from({ 'https://jobs.a.com/jobs.rss?per_page=200&offset=0': rss }));
    assert.deepEqual(t, [{ id: 'g1', title: 'Chef', department: 'Food', location: 'Oslo, Norway', url: 'https://jobs.a.com/jobs/1', postedAt: '2026-12-01' }]);
    const b = await BOARDS.bamboohr('a', from({ 'https://a.bamboohr.com/careers/list': { result: [{ id: 3, jobOpeningName: ' Vet ', departmentLabel: 'Care', location: { city: 'Rome', state: null }, atsLocation: { country: 'Italy' } }] } }));
    assert.deepEqual(b[0], { id: '3', title: 'Vet', department: 'Care', location: 'Rome, Italy', url: 'https://a.bamboohr.com/careers/3', postedAt: null });
    const q = await BOARDS.pinpoint('a', from({ 'https://a.pinpointhq.com/postings.json': { data: [{ id: 1, title: 'X', url: 'u', location: { city: 'Leeds' }, job: {} }] } }));
    assert.equal(q[0].location, 'Leeds');
    for (const a of ['personio', 'teamtailor', 'bamboohr', 'pinpoint']) assert.equal(await BOARDS[a]('gone', from({})), null, a);
});
test('Teamtailor: opt-out in robots.txt is respected, long lists are paged', async () => {
    await assert.rejects(BOARDS.teamtailor('a', from({ 'https://a.teamtailor.com/robots.txt': 'Content-Signal: search=no' })), (e) => e.permanent);
    const page = (a, n) => `<rss>${Array.from({ length: n }, (_, i) => `<item><guid>${a + i}</guid><title>t</title></item>`).join('')}</rss>`; const u = 'https://a.teamtailor.com/jobs.rss?per_page=200&offset=';
    assert.equal((await BOARDS.teamtailor('a', from({ [`${u}0`]: page(0, 200), [`${u}200`]: page(200, 5) }))).length, 205);
    await assert.rejects(BOARDS.teamtailor('a', from({ [`${u}0`]: page(0, 200) })));
});
test('Workday dates', () => {
    const n = Date.parse('2026-12-30T00:00:00Z');
    assert.equal(workdayDate('Posted 6 Days Ago', n).slice(0, 10), '2026-12-24'); assert.equal(workdayDate('Posted Yesterday', n).slice(0, 10), '2026-12-29'); assert.equal(workdayDate('Posted 30+ Days Ago', n), null);
});
test('input and name check', () => {
    assert.equal(parseInput('www.Ramp.com').host, 'ramp.com'); assert.ok(parseInput('Ramp Inc').error); assert.equal(parseInput('https://jobs.lever.co/x1').board.slug, 'x1');
    assert.ok(fits({ ats: 'greenhouse', slug: 'rampnetwork' }, ['ramp.com'])); assert.ok(!fits({ ats: 'greenhouse', slug: 'maintainx' }, ['autodesk.com'])); assert.ok(fits({ ats: 'ashby', slug: 'acme' }, ['acme.co.uk']));
});
test('resolve: careers page, foreign board, own Teamtailor site', async () => {
    const page = (o) => async (u) => (o[u] ? { url: u, html: o[u] } : null); const none = async () => null; const r = (h, o) => resolve(parseInput(h), page(o), none);
    assert.equal((await r('acme.com', { 'https://acme.com/': '<a href="/work">Careers</a>', 'https://acme.com/work': 'https://acme.bamboohr.com/careers' })).board.ats, 'bamboohr');
    const f = await r('acme.com', { 'https://acme.com/': 'https://jobs.lever.co/other' }); assert.equal(f.board, null); assert.equal(f.other.slug, 'other');
    const cdn = '<img src="https://images.teamtailor-cdn.com/x">';
    assert.deepEqual((await r('acme.com', { 'https://acme.com/': 'hi', 'https://career.acme.com': cdn })).board, { ats: 'teamtailor', slug: 'career.acme.com', eu: false });
    assert.equal((await r('acme.com', { 'https://acme.com/': '<a href="https://jobs.partner.com/">Jobs</a>', 'https://jobs.partner.com/': cdn })).board, null);
    assert.equal(ownSite('https://a.com', 'x'), null); assert.equal((await r('acme.com', {})).reached, false);
});
test('a guessed Greenhouse board needs proof', async () => {
    const u = 'https://boards-api.greenhouse.io/v1/boards/acme/jobs'; const g = (url, company_name) => from({ [u]: { jobs: [{ absolute_url: url, company_name }] } });
    assert.ok(await ownBoard('acme.com', g('https://www.acme.com/j/1', 'x'))); assert.equal(await ownBoard('acme.com', g('https://boards.greenhouse.io/acme/1', 'Acme')), null); assert.ok(await ownBoard('acme.com', g('https://boards.greenhouse.io/acme/1', 'Acme'), true));
});
test('career links', () => assert.deepEqual(careerLinks('<a href="/about">About</a><a href="/x#y">Join us</a><a href="mailto:jobs@a.com">jobs</a>', 'https://a.com/'), ['https://a.com/x']));
test('teams and leaders', () => {
    for (const [t, w] of [['Account Executive, AI Sales', 'sales'], ['Security Engineer', 'security'], ['Data Scientist', 'data'], ['Softwareentwickler', 'engineering'], ['Chef', 'other']]) assert.equal(team({ title: t }), w, t);
    assert.ok(isLeader('VP Sales') && isLeader('Head of Data') && isLeader('CFO')); assert.ok(!isLeader('Executive Assistant to the CEO') && !isLeader('Art Director') && !isLeader('Engineer'));
});
test('signals and memory', () => {
    const j = (id, title, postedAt = null) => ({ id, title, department: null, postedAt }); const day = '2026-12-30';
    const a = analyse([j('1', 'Engineer', '2026-12-20'), j('2', 'VP Sales', '2026-12-20')], null, day, ['sales']);
    assert.deepEqual(a.signals, ['LEADERSHIP_HIRE', 'KEYWORD_MATCH']); assert.equal(a.postedLast30Days, 2); assert.ok(a.changed);
    const same = analyse([j('1', 'Engineer'), j('2', 'VP Sales')], a.snapshot, day); assert.equal(same.changed, false); assert.deepEqual(same.signals, []); assert.equal(same.postedLast30Days, null);
    const b = analyse([j('1', 'Engineer'), j('3', 'Accountant')], a.snapshot, day); assert.deepEqual(b.closedRoles, ['VP Sales']); assert.deepEqual(b.newRoles.map((x) => x.id), ['3']); assert.ok(b.signals.includes('FIRST_OPEN_ROLE_FINANCE'));
    assert.deepEqual(analyse([], a.snapshot, day).signals, ['HIRING_STOPPED']); assert.deepEqual(analyse([j('1', 'Cook')], analyse([], null, day).snapshot, day).signals, ['HIRING_STARTED']);
});
test('a board found by name needs a link to the website in its own text', async () => {
    const g = 'https://boards-api.greenhouse.io/v1/boards/acme'; const jobs = { jobs: [{ id: 1, absolute_url: 'https://boards.greenhouse.io/acme/1' }] };
    const by = (text) => namedBoard('acme.com', from({ [`${g}/jobs`]: jobs, [`${g}/jobs/1`]: { content: text } }));
    assert.equal((await by('see https://www.acme.com/about')).slug, 'acme'); assert.ok(await by('mail jobs@acme.com.'));
    for (const t of ['we are Acme', 'https://acme.com.au', 'https://notacme.com', 'https://acme.community']) assert.equal(await by(t), null, t);
    assert.equal((await namedBoard('acme.com', from({ 'https://api.ashbyhq.com/posting-api/job-board/acme': { jobs: [{ descriptionHtml: '<a href="https://acme.com">' }] } }))).ats, 'ashby');
    assert.equal((await namedBoard('acme.com', from({ 'https://api.lever.co/v0/postings/acme?mode=json&limit=5': [{ description: '//acme.com/x' }] }))).ats, 'lever');
    assert.equal(await namedBoard('acme.com', async () => { throw new Error('busy'); }), null);
});
test('named boards of other systems, and boards without proof', async () => {
    const px = 'https://acme.jobs.personio.de/xml'; const xml = (t) => ({ [px]: `<workzag-jobs><position><id>1</id>${t}</position></workzag-jobs>` });
    assert.equal((await namedBoard('acme.de', from(xml('mail jobs@acme.de')))).ats, 'personio');
    let same = null; const maybe = (b) => { same = b; };
    assert.equal(await namedBoard('acme.de', from(xml('Acme Energy')), { maybe }), null); assert.equal(same.ats, 'personio');
    assert.equal((await namedBoard('acme.de', from(xml('Acme')), { named: new Set(['personio']) })).slug, 'acme');
    assert.equal((await namedBoard('acme.de', from(xml('https://acme.net/x')), { hosts: ['acme.de', 'acme.net'] })).ats, 'personio');
    assert.equal((await namedBoard('acme.de', from({ 'https://acme.recruitee.com/api/offers/': { offers: [{ description: '//acme.de' }] } }))).ats, 'recruitee');
    const tt = (rules) => from({ 'https://acme.teamtailor.com/robots.txt': rules, 'https://acme.teamtailor.com/jobs.rss?per_page=20': '<rss><item>https://acme.de</item>' });
    assert.equal((await namedBoard('acme.de', tt('User-agent: *'))).ats, 'teamtailor'); assert.equal(await namedBoard('acme.de', tt('Content-Signal: search=no')), null);
});
test('long texts without spaces are quick', () => { const t = Date.now(); findBoard('a'.repeat(2e6)); findBoard('https://x.com/' + 'Ab-9'.repeat(3e5)); assert.ok(Date.now() - t < 1500, `${Date.now() - t} ms`); });
test('pasted lists and email addresses', () => {
    assert.deepEqual(split('stripe.com, openai.com;a.io\nb.de'), ['stripe.com', 'openai.com', 'a.io', 'b.de']); assert.deepEqual(split('https://a.com/x,y, b.com'), ['https://a.com/x,y', 'b.com']);
    assert.deepEqual(split('Acme, Inc.'), ['Acme, Inc.']); assert.deepEqual(split(' '), []); assert.equal(parseInput('jobs@acme.com').url, 'https://acme.com/');
});
test('an investor linking other companies\' boards does not get a board of the same name', async () => {
    const page = (html) => async (u) => (u === 'https://cherry.vc/' ? { url: u, html } : null);
    const get = from({ 'https://boards-api.greenhouse.io/v1/boards/cherry/jobs': { jobs: [{ id: 1, absolute_url: 'https://boards.greenhouse.io/cherry/1' }] } });
    const r = await resolve(parseInput('cherry.vc'), page('https://boards.greenhouse.io/xometry/jobs/1'), get); assert.equal(r.board, null); assert.equal(r.other.slug, 'xometry');
    assert.equal((await resolve(parseInput('cherry.vc'), page('fetch("https://api.greenhouse.io/")'), get)).board.slug, 'cherry');
});
test('three-letter names must start the other name', () => {
    const f = (slug, host) => fits({ ats: 'lever', slug }, [host]);
    for (const [s, h] of [['canada', 'ada.com'], ['ada', 'canada.com'], ['ab', 'abc.com']]) assert.ok(!f(s, h), `${s} ${h}`);
    for (const [s, h] of [['adahealth', 'ada.com'], ['abc', 'getabc.com'], ['the-abc', 'abc.com'], ['gomotive', 'motive.com'], ['ro', 'ro.co']]) assert.ok(f(s, h), `${s} ${h}`);
});
test('Recruitee on the company\'s own address, also with another ending', async () => {
    const cdn = '<img src="https://careers.recruiteecdn.com/x.png"><script>window.recruitee = {}</script><script src="https://careers-analytics.recruitee.com/a.js">'; const none = async () => null;
    const r = (h, url) => resolve(parseInput(h), async (u) => (u === `https://jobs.${h}` ? { url, html: cdn } : null), none);
    const b = (await r('acme.de', 'https://jobs.acme.com/')).board; assert.deepEqual(b, { ats: 'recruitee', slug: 'jobs.acme.com', eu: false }); assert.equal(boardUrl(b), 'https://jobs.acme.com');
    assert.equal((await r('acme.de', 'https://jobs.other.com/')).board, null); assert.equal((await r('abc.de', 'https://jobs.abc.com/')).board, null);
    assert.equal(ownSite('https://www.acme.com', '<img src="https://careers.recruiteecdn.com/x.png">'), null);
    const j = await BOARDS.recruitee('jobs.acme.com', from({ 'https://jobs.acme.com/api/offers/': { offers: [{ id: 1, title: 'Cook', careers_url: 'https://jobs.acme.com/o/cook' }] } })); assert.equal(j[0].title, 'Cook');
});
test('dataset rows', () => {
    for (const [r, o] of [[{ website: 'https://www.acme.com/about' }, 'https://www.acme.com/about'], [{ title: 'A', url: 'https://www.google.com/maps/place/x', website: 'acme.com' }, 'acme.com'], [{ url: 'https://www.linkedin.com/company/acme' }, null], [{ company: 'Acme', url: 'https://uk.linkedin.com/jobs/1' }, null],
        [{ company: { name: 'A', domain: 'acme.io' } }, 'acme.io'], [{ 'Company Website': 'acme.co.uk' }, 'acme.co.uk'], [{ url: 'https://jobs.lever.co/palantir' }, 'https://jobs.lever.co/palantir'], [{ website: '', domain: 'netflix.com' }, 'netflix.com'], [{ website: 'none' }, null], [{ website: 'https://maps.google.co.uk/x' }, null], [{}, null], [null, null]]) assert.equal(fromRow(r), o, JSON.stringify(r));
});
test('company names: exact, one board only', () => {
    for (const n of ['Acme, Inc.', 'ACME', 'Acme GmbH', 'Acme B.V.', 'Ac-me Ltd']) assert.equal(plainName(n), 'acme', n);
    assert.equal(plainName('Café & Co.'), 'cafe&'.replace('&', 'and')); assert.equal(plainName('Inc.'), 'inc');
    const m = nameIndex({ greenhouse: [['acme1', 'Acme, Inc.'], ['two', 'Twice']], ashby: [['linear'], ['twice']] }); const find = (s) => byName(s, m);
    assert.deepEqual(named('Acme', find), { text: 'Acme', board: { ats: 'greenhouse', slug: 'acme1', eu: false }, matchedName: 'Acme, Inc.' });
    assert.equal(named('Linear', find).matchedName, 'linear'); assert.match(named('Twice', find).error, /boards\.greenhouse\.io\/two , https:\/\/jobs\.ashbyhq\.com\/twice/);
    assert.deepEqual(named('Olx', (t) => byName(t, nameIndex({ lever: [['eu:olx', 'OLX']] }))).board, { ats: 'lever', slug: 'olx', eu: true });
    for (const n of ['Acm', 'Acme Health', '', '?']) assert.match(named(n, find).error, /No known/);
    assert.equal(parseInput('OOS Management Corp').board.slug, 'oosmanagementcorp'); assert.ok(parseInput('No Such Company 123').error); assert.equal(parseInput('ramp.com').host, 'ramp.com');
});
test('JazzHR and Gem boards', async () => {
    const { BOARDS: B, findBoard: find, boardUrl: url } = await import('../src/boards.js');
    const l = await B.jazzhr('x', async () => `resumator<li class="list-group-item"><a href="https://x.applytojob.com/apply/Ab1/Sales-Rep"> Sales &amp; Rep </a><ul><li><i class='fa fa-map-marker'></i>Austin, TX</li></ul></li>`);
    assert.deepEqual(l, [{ id: 'Ab1', title: 'Sales & Rep', department: null, location: 'Austin, TX', url: 'https://x.applytojob.com/apply/Ab1/Sales-Rep', postedAt: null }]); assert.equal(await B.jazzhr('x', async () => '<html>'), null);
    const [g] = await B.gem('x', async () => [{ id: 1, title: 'T', departments: [{ name: 'D' }], first_published_at: '2026-06-04T02:17:41Z' }]); assert.deepEqual([g.department, g.postedAt], ['D', '2026-06-04']);
    assert.equal(url(find('see https://x.applytojob.com/apply/Ab1')), 'https://x.applytojob.com/apply'); assert.equal(url(find('https://jobs.gem.com/felix/q')), 'https://jobs.gem.com/felix');
});
