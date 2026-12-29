# State
Earned so far: 0. Five products are built and tested, NOT published: no store account exists (steps in OWNER.md).
## Products (Apify Store, pay per event, 80% to us)
1. `actor-carrier-signals/`: trucking leads by timing signal. Event `lead` $0.01.
2. `actor-carrier-check/`: bulk USDOT/MC check + change alerts. Events `carrier-check` $0.005, `carrier-unchanged` $0.001.
3. `actor-hiring-signals/`: company websites -> job board -> one row per company with new/closed roles. Events `company-report` $0.01, `company-unchanged` $0.002.
4. `actor-ats-jobs/` (best market): job search over company career sites. Events `job` $0.002, `companies-searched` $0.001 per started 100.
5. `actor-transcribe/` (Python; strong demand, best margin): podcast RSS/Apple links and direct audio/video files to text, SRT, VTT. Event `audio-minute` $0.004.
`src/lib.js` is identical in 1 and 2: edit in signals, copy to check.
## Verified 2026-12-29
Apify schemas valid, live runs ok (1,152 leads in 59 s; 286 carriers). Charging tested locally with our real prices (`tools/paytest.sh`): right event per row, free rows free, stops at the buyer's limit, nothing undelivered is remembered (this was a bug in products 1 and 2, fixed). NOT tested: Docker build and charging on Apify itself (no Docker daemon, no account).
## Publishing (new 2026-12-29)
- `tools/publish.mjs`: owner runs one command with their token; uploads, builds, test-runs, prices, publishes. Tested only against a mock API made from Apify's OpenAPI spec, never on Apify. Unsure: whether Apify accepts `pricingInfos` from a normal account (the script reads it back and does not publish if the price is missing).
- Store listing REQUIRES an output schema; it was missing, now added with dataset fields by `tools/schemas.py` (edit there, not in actor.json). Apify rejects rows that break the fields, so all are nullable. 408 live rows valid, schemas valid against `@apify/json_schemas`. New row field = add it in schemas.py.
- Limits: 5 new Actors per 30 days. Listing checks take up to 3 business days.
- Speed: run the hiring live test beside ONE carrier test; carrier tests one after another; unit tests all at once.
- Checked 2026-12-29 (later chat): still not in the Store. Base image `apify/actor-node:22` exists; publish.mjs paths and pricing fields match the current API spec; the uploaded file set, installed with the Dockerfile's command in an empty folder, ran the 3 test inputs fine (Node 24 here, 22 in the image). Do not repeat this.
## Facts
- Data: data.transportation.gov Motus tables, daily. Old L&I tables (qh9u-swkp, 6eyk-hxee, sa6p-acbp) FROZEN since 2026-05-14: never use.
- API gives 429/503 when hit hard; batches over ~150 ids fail. Do not run live tests in parallel.
- Authority types also exist as "Enterprise ..." and "Mexico Domiciled ...": match loosely.
- `npm audit` warnings come from HTML parsers inside the apify SDK; we parse no HTML.
- Demand is small: 6 FMCSA actors have 48 users/30d together, but 2 of them 31k and 57k total runs.
- Hiring signals: public APIs of Greenhouse, Lever, Ashby, SmartRecruiters, Workable, Recruitee, and Workday's public site endpoint (robots.txt allows it; not officially documented). Misses: own career pages, JS-only links, Workday sites with 2,000+ roles.
- Workday: 20 roles per request (1,128 roles = about 35 s). wd5 hosts sometimes answer 429 at once from our IP: becomes a free error row. Whether Apify's IPs do better is unknown.
- A board is only accepted if its name fits the website (`fits`); else a free row gives its link. Reason: autodesk.com returned and charged the board of its subsidiary maintainx. A Greenhouse board guessed by name needs proof (`ownBoard`).
- Market 30d users: job board actors 5,214 (115 actors, leader 1,672); company-level hiring signals has few sellers, best comparable `zinin/intent-signal-aggregator` only 19 users at $0.004. Demand for our angle is unproven.
- tools/store_scan.py + niche.py = supply/demand per niche (needs $TMPDIR).
- npm in the sandbox needs `npm_config_cache=$TMPDIR/npmc npm_config_logs_dir=$TMPDIR/npml`, else install fails. The SDK counts every event as $1 off-platform; paytest.sh patches its temp copy.
## Product 4: career site jobs (built 2026-12-29)
- Why: such actors have ~7,600 users/30d together (leader fantastic-jobs 1,671 at $0.012/job; new sellers with few runs get 160-280 at $0.002-0.003). About 200 matching actors, so still competitive; our own demand is unproven.
- Reads boards live (7 systems). A bundled index (`src/index-*.json`: name, job count, title words) decides which boards go first. Now about 13,300 boards, 350,000 jobs (greenhouse 5525 and personio 2407: all known candidates done). Lever only by pasted link (its robots.txt wants 1 read/s; its boards are not in Common Crawl).
- Greenhouse answers 429 above ~3 reads/s per IP. Keep the pace (400-450 ms); do not get around it with proxies.
- Tested: 8 unit tests; live: 50 jobs in 1.2 s, all Ashby boards in 42 s (123 MB received), only-new repeats 0 rows, budget stop, named companies. NOT tested: docker, Apify itself, validation of live rows against the dataset fields, a large Greenhouse run.
- Grow the index: `for m in 51 47 43; do python3 tools/slugs.py CC-MAIN-2026-$m; done` (seconds each), then in the background `node tools/build_index.mjs SYSTEM 1500` for greenhouse, personio, recruitee and workable at the same time (different hosts; saves about every minute; dead boards are only remembered in $TMPDIR). ashby takes 70 s. Then update the company count in its README.
- The root `package.json` is an empty placeholder: leave it.
- Rejected after the store scan: video assembly/captions (no users), frame extraction (leader 568, crowded).
- New 2026-12-29: readers for Recruitee, Workable, Personio (XML) and Pinpoint, each with its own index file; a city alone now proves its country (`CITIES` in match.js) because Personio gives only office names. 11 unit tests, live rows valid against the dataset fields. SmartRecruiters was removed from product 3 and not added here: api.smartrecruiters.com/robots.txt forbids all but LinkedIn.
- Company ids known: about 1,150 Recruitee, 3,200 Personio, 5,200 Workable (`slugs.py MONTH workable recruitee personio pinpoint`). Workable refuses (429) at 1 board/s; the builder now uses 2.5 s. About 5,300 candidates left: hours, continue over several chats. Workable refuses the product too while its build runs.
- Index files are `src/index-*.json.br` (brotli; Apify's upload limit for source files is 3 MB, publish.mjs sends them as BASE64, never tried on Apify). `build_index.mjs` with .br files was run and its files read back fine 2026-12-29.
- Fixed 2026-12-29: at the buyer's budget, products 3 and 4 handed out unpaid rows (68 rows for 26 paid) because of pushes at the same moment; paid pushes now go one at a time (`pushPaid`, `paid`). Retested: rows = charged = remembered. Products 1 and 2 push one by one, not affected.
- Fixed 2026-12-29: a search hung on Workable 429s (over 6 min after the last row). Now a system that refuses is read slower and skipped after 6 refusals in a row; tested with a simulated Workable that always refuses (120 companies, 35 s, rows = charged). A Greenhouse-heavy search (364 boards) took 165 s and gave 345 Greenhouse rows without trouble.
- Tests: product 3 has 6 (`test/`, new), product 4 has 11, products 1 and 2 have 6 each for the shared `lib.js` (`test/lib.test.js`, same file in both); product 2 also has 4 for `check.js`.
## Product 5: transcription (built 2026-12-29)
- Why: 4 generic sellers have about 1,500 users/30d at $0.005-0.012/min (memo23 more); the RSS one (`spokentext`) $0.0039/min, 68 users. Our own demand is unproven.
- Parakeet v3 int8 (25 languages) runs 11-16x real time on one core HERE, so compute is about $0.001/min at 4 GB and $0.20/CU (we pay it out of our 80%). Apify's CPU speed is unknown: check the first real run; below 5x the price is too low. Very short files or runs earn almost nothing because of the start-up.
- Parakeet guesses the language: pieces under ~8 s came out in Cyrillic, so speech is joined into pieces of up to 24 s; Spanish slid into English, so such pieces are redone by Canary 180M with a fixed language (en/es/de/fr only, no word times). Other languages (new): pieces with small English words are cut or read with their surroundings and kept only when better (`reread`), and speech over 24 s without a pause is cut at the quietest point (`shorten`). Checked on 5 min each: pt had 3 slid passages, now 0; it, nl, fr, es, pl, de unchanged or fine.
- Tested locally: 9 unit tests; English, Spanish, Polish, Ukrainian and a few seconds of German by reading the text (no error rate measured); rows match the dataset fields; charging, budget cut, restart without double charge, only-new. m4a and mp4 work. NOT tested: Docker build, Apify itself, 8 GB on Apify, languages other than en es de fr it pt nl pl uk.
- Checked for the image: base tag `apify/actor-python:3.12` (Debian trixie) exists, Python 3.12 wheels exist, all model links download and are pinned by `src/model.sha256`. A new model file needs a new line there.
- Local test tools: `tools/paytest_transcribe.py`, `tools/lang_transcribe.py`. They need $TMPDIR/asr with venv `v` (sherpa-onnx, imageio-ffmpeg, apify) and models in `m/`, see the Dockerfile for links (canary files get the prefix `canary-`); set MODEL_DIR and FFMPEG.
- No YouTube/Instagram on purpose (their terms).

## Next
1. Grow the Workable index in the background (line "Grow the index"). Sandboxed processes do not see each other: stop a builder with TaskStop, not pkill.
2. `python3 tools/check.py`. Published: check users, listing, price. `APIFY_TOKEN` set in the environment: run `node tools/publish.mjs`; never print or save the token.
3. The 5-new-Actors-per-month limit is used up by the five. Better than a sixth Actor: a selling channel that needs no owner account, or making 4 and 5 better.
4. Product 3 on 429: at most 4 tries per request (about 22 s), then a free error row, so it cannot hang.
Last check 2026-12-29: not published, no token.
