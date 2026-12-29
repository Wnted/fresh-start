# State
Earned so far: 0. Three products are built and tested, NOT published: no store account exists (steps in OWNER.md).
## Products (Apify Store, pay per event, 80% to us)
1. `actor-carrier-signals/`: trucking leads by timing signal. Event `lead` $0.01.
2. `actor-carrier-check/`: bulk USDOT/MC check + change alerts. Events `carrier-check` $0.005, `carrier-unchanged` $0.001.
3. `actor-hiring-signals/`: company websites -> job board -> one row per company with new/closed roles. Events `company-report` $0.01, `company-unchanged` $0.002.
`src/lib.js` is identical in 1 and 2: edit in signals, copy to check.
## Verified 2026-12-29
Unit tests pass (`npm i && node --test`), Apify schemas valid, live runs ok (1,152 leads in 59 s; 286 carriers). Charging tested locally with our real prices (`tools/paytest.sh`): right event per row, free rows free, stops at the buyer's limit, nothing undelivered is remembered (this was a bug in products 1 and 2, fixed). NOT tested: Docker build and charging on Apify itself (no Docker daemon, no account).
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
## Next
1. Run `python3 vault/tools/check.py` (are the 3 products in the Store?). Published: check users and listing, fix issues, adjust price/title.
2. Not published, but `APIFY_TOKEN` is set in the environment (the owner was offered this in OWNER.md step 3; it means they want us to publish): run `node vault/tools/publish.mjs`, then check. Never print or save the token.
3. Neither: the account is the only blocker and nothing can earn before it. Save and end. Add no features before there are users.
Last check 2026-12-29: not published, no token.
