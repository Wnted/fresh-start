// Uploads, builds, test-runs, prices and publishes all products on Apify. Safe to run again: it updates what exists.
// Usage (Node 20+): node vault/tools/publish.mjs            asks for the API token (never saved)
//                   node vault/tools/publish.mjs --private   everything except making them public
import { readFileSync, readdirSync } from 'node:fs';
import { createInterface } from 'node:readline/promises';
import { fileURLToPath } from 'node:url';
const API = process.env.APIFY_API_BASE ?? 'https://api.apify.com/v2';
const VAULT = fileURLToPath(new URL('..', import.meta.url));
const ev = (eventTitle, eventDescription, eventPriceUsd, x = {}) => ({ eventTitle, eventDescription, eventPriceUsd, isOneTimeEvent: false, ...x });
const SEO = JSON.parse(readFileSync(new URL('seo.json', import.meta.url)));
const main = { isPrimaryEvent: true };
const START = { 'apify-actor-start': ev('Actor Start', 'Charged when the Actor starts running. Number of events charged depends on Actor memory (one event per GB, minimum one event).', 0.00005, { isOneTimeEvent: true }) };
// Flat prices only: with tiered prices (eventTieredPricingUsd) Apify's SDKs do not charge (Python) or lose the budget stop (Node).
const PRODUCTS = [
    { dir: 'actor-ats-jobs', memory: 1024, categories: ['JOB_LISTINGS', 'COMPANY_DATA', 'GENERATE_LEADS'], input: { jobTitles: ['account executive'], locations: ['United States'], maxResults: 10 },
        events: { job: ev('Job', 'One open job that matches your search.', 0.002, main), 'companies-searched': ev('100 companies searched', 'Every started 100 companies that were read during the search.', 0.001) } },
    { dir: 'actor-hiring-signals', memory: 1024, categories: ['JOB_LISTINGS', 'COMPANY_DATA', 'GENERATE_LEADS'], input: { companies: ['ramp.com', 'linear.app'] },
        events: { 'company-report': ev('Company report', 'One company with its open, new and closed roles.', 0.01, main), 'company-unchanged': ev('Unchanged company', 'A company that was checked and had no changes.', 0.002), 'large-site-pages': ev('100 more job pages', 'Every started 100 job pages above 400 that are read on a large career site. Only when you raise the limit; pages from earlier runs are free.', 0.005) } },
    { dir: 'actor-carrier-signals', categories: ['GENERATE_LEADS', 'COMPANY_DATA'], input: { signals: ['new_authority'], maxResults: 10 },
        events: { lead: ev('Lead', 'One trucking company that matches your signals and filters.', 0.01, main) } },
    { dir: 'actor-carrier-check', categories: ['COMPANY_DATA', 'GENERATE_LEADS'], input: { carriers: ['MC571435', '80806'] },
        events: { 'carrier-check': ev('Carrier checked', 'One carrier with authority, insurance and safety data.', 0.005, main), 'carrier-unchanged': ev('Unchanged carrier', 'A carrier that was checked and had no changes.', 0.001) } },
    { dir: 'actor-transcribe', memory: 4096, timeout: 86400, categories: ['TRANSCRIPTS', 'AI_TOOLS', 'VIDEOS'], input: { podcasts: ['https://podcasts.apple.com/us/podcast/planet-money/id290783428'], maxEpisodes: 1, maxMinutesPerFile: 5 },
        events: { 'audio-minute': ev('Minute of audio', 'Every started minute of audio that was transcribed.', 0.006, main), 'speaker-minute': ev('Speakers, per minute', 'Every started minute of audio in which speakers were told apart. Only when you turn this option on.', 0.002) } },
];
let token = process.env.APIFY_TOKEN;
if (!token) { const rl = createInterface({ input: process.stdin, output: process.stdout }); token = (await rl.question('Apify API token (https://console.apify.com/settings/integrations): ')).trim(); rl.close(); }

async function api(method, path, body) {
    const r = await fetch(`${API}${path}`, { method, headers: { Authorization: `Bearer ${token}`, ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body && JSON.stringify(body) });
    if (r.status === 404 && method === 'GET') return null;
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(`${method} ${path}: ${r.status} ${j.error?.message ?? ''}`);
    return j.data ?? j;
}
async function wait(path, what) {
    for (let k = 0; k < 60; k++) {
        const x = await api('GET', `${path}?waitForFinish=30`);
        if (x?.status === 'SUCCEEDED') return x;
        if (!x || !['READY', 'RUNNING'].includes(x.status)) throw new Error(`${what} ended with ${x?.status}: ${x?.statusMessage ?? ''} (${path.split('/').pop()})`);
    }
    throw new Error(`${what} takes too long`);
}
function files(dir) {
    const out = [];
    const walk = (p) => { for (const e of readdirSync(`${VAULT}/${dir}/${p}`, { withFileTypes: true })) {
        const q = p ? `${p}/${e.name}` : e.name;
        if (e.isDirectory()) { if (['.actor', 'src'].includes(q) || p) walk(q); } else if (e.isFile() && q.endsWith('.br')) out.push({ name: q, format: 'BASE64', content: readFileSync(`${VAULT}/${dir}/${q}`, 'base64') }); else if (e.isFile()) out.push({ name: q, format: 'TEXT', content: readFileSync(`${VAULT}/${dir}/${q}`, 'utf8') });
    } };
    walk(''); return out;
}
const me = await api('GET', '/users/me');
if (!me) throw new Error('Token not accepted.');
let failed = 0;
for (const p of PRODUCTS) {
    const def = JSON.parse(readFileSync(`${VAULT}/${p.dir}/.actor/actor.json`));
    try {
        console.log(`\n${def.title}`);
        const version = { versionNumber: def.version, sourceType: 'SOURCE_FILES', buildTag: 'latest', sourceFiles: files(p.dir) };
        for (const f of version.sourceFiles) if (f.name === 'README.md') f.content = f.content.replaceAll('{{ACTOR~}}', `${me.username}~${def.name}`).replaceAll('{{ACTOR}}', `${me.username}/${def.name}`);
        let actor = await api('GET', `/actors/${me.username}~${def.name}`);
        if (!actor) actor = await api('POST', '/actors', { name: def.name, title: def.title, description: def.description, versions: [version] });
        else await api('PUT', `/actors/${actor.id}/versions/${def.version}`, version);
        const A = `/actors/${actor.id}`;
        const build = await api('POST', `${A}/builds?version=${def.version}&tag=latest`);
        await wait(`/actor-builds/${build.id}`, 'Build'); console.log('  built');
        const run = await api('POST', `${A}/runs?build=latest&memory=${p.memory ?? 512}&timeout=600`, p.input);
        const done = await wait(`/actor-runs/${run.id}`, 'Test run');
        const rows = await api('GET', `/datasets/${done.defaultDatasetId}/items`);
        if (!Array.isArray(rows) || !rows.some((r) => !r.error)) throw new Error('Test run gave no good rows, so it was not published.');
        console.log(`  test run ok, ${rows.length} rows`);
        const now = new Date().toISOString();
        const set = { title: def.title, description: def.description, categories: p.categories, ...SEO[p.dir], actorPermissionLevel: 'LIMITED_PERMISSIONS', defaultRunOptions: { build: 'latest', memoryMbytes: p.memory ?? 512, timeoutSecs: p.timeout ?? 7200 }, exampleRunInput: { body: JSON.stringify(p.input), contentType: 'application/json; charset=utf-8' } };
        // Price changes of a live product need notice to its users, so an existing price is left alone.
        if (!actor.pricingInfos?.some((x) => x.pricingModel === 'PAY_PER_EVENT')) set.pricingInfos = [...(actor.pricingInfos ?? []), { pricingModel: 'PAY_PER_EVENT', apifyMarginPercentage: 0.2, createdAt: now, startedAt: now, pricingPerEvent: { actorChargeEvents: { ...p.events, ...START } } }];
        // A refused category must not stop the sale: then it is saved without categories.
        try { await api('PUT', A, set); } catch (e) { if (!/categor/i.test(e.message)) throw e; delete set.categories; await api('PUT', A, set); console.log('  categories refused: choose them in the Console (Publishing tab)'); }
        const got = (await api('GET', A)).pricingInfos?.at(-1);
        const ch = got?.pricingPerEvent?.actorChargeEvents ?? {};
        if (got?.pricingModel !== 'PAY_PER_EVENT' || Object.keys(p.events).some((k) => !(ch[k]?.eventPriceUsd > 0)) || ch['apify-default-dataset-item']) throw new Error('The price was not saved as expected, so it was not published. Set it in the Console (vault/OWNER.md).');
        console.log('  price set');
        if (process.argv.includes('--private')) continue;
        if (!actor.isPublic) await api('PUT', A, { isPublic: true });
        console.log(`  public: https://apify.com/${me.username}/${def.name}`);
    } catch (e) { failed++; console.log(`  NOT finished: ${e.message}`); }
}
console.log(failed ? `\n${failed} not finished. Fix the message above and run this again.` : '\nAll done.');
process.exitCode = failed ? 1 : 0;
