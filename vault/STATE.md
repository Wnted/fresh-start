# State
Earned so far: 0. Five products (Apify Store, pay per event, 80% to us) are built and tested, NOT published: no store account, no `APIFY_TOKEN` (steps in OWNER.md). Last check 2026-12-30, chat of 05:45.
1. `actor-carrier-signals/`: trucking leads. 2. `actor-carrier-check/`: USDOT/MC check and changes. 3. `actor-hiring-signals/`: company website -> open roles. 4. `actor-ats-jobs/`: career site job search (best market). 5. `actor-transcribe/`: audio to text (Python). Prices: OWNER.md.
`NOTES.md` holds all facts, tests, rejected ideas and commands: grep it before starting on something ("REJECTED", "DONE", product name).

## Start of a chat
1. `python3 tools/check.py` and look whether `APIFY_TOKEN` is set. Token there: `node tools/publish.mjs` (never print or save the token). Published: look at users, price, and product 5's speed per language on the first real runs.
2. Otherwise work on "Next".

## New 2026-12-30, chat of 05:13 (details: end of NOTES.md)
- Product 5: inputs `dataset` (files another scraper found), `maxTotalMinutes`, `publishedSince`, `maxSpeakers`. 27 unit tests, restart test (4 parts), a real paid run: all fine.
- Product 1: filters `cargoTypes`, `operations`, `hazmatOnly`, `minDrivers`, `maxDrivers`; new field `operation`. 8 unit tests, 2 full live paid runs right.

## New 2026-12-30, chat of 05:26
- Product 2: inputs `names` (company names, optional state), `matchesPerName`, `dataset` (numbers found by another run); new fields `nameMatch`, `totalMatches`. 15 unit tests; live runs right, with budget stop and change memory. Not tested: resourcePicker on Apify itself.
- Product 3: inputs `dataset` (companies another scraper found) and `maxFromDataset`. 19 unit tests, live run right, mock publish of all five fine.
- Product 4: filter `departments` (3 of 4 leading rivals have it). 21 unit tests, live runs right.
- Product 1: filter `places` (city, "city, state" or start of a ZIP code). 9 unit tests; live: 4 right leads, then the run was cut at 55 s because US DOT answered 503, so a full run with `places` to its end is NOT seen yet.

## New 2026-12-30, chat of 05:34
- Product 3: company names work in `companies` (exact name, exactly one board; list `src/names.json.br` made by `tools/build_names.mjs`, run it after every index refresh); new fields `matchedName`, `jobBoardUrl`. 20 unit tests, live run right (8 paid, 2 free).
- Product 1: census is asked first and the buyer's filters applied before the other two tables (`candidates`, `mayPass`). 10 unit tests. Live with `places`, two signals, 7 days: 28 leads in 27 s, to the normal end; the old code had 23 of the same after over 4 minutes and was stopped (US DOT: census 0.4 s, the carrier and insurance tables 7-10 s and 429).


## New 2026-12-30, chat of 05:45 (nothing runs any more; all texts, names and counts are up to date)
- Index of products 3 and 4: 19,500 -> 23,799 companies, 490,000 jobs (addresses from older Common Crawl snapshots). Lever is now searched like the others (`jobBoards` has `lever`), `maxCompanies` up to 50,000, name lookup 200 times faster. Unit tests 21 + 20 fine, five live searches right.
- Real company names: Ashby all (board page title), Lever and Pinpoint most (`tools/text_name.mjs`, from the job texts). NEVER read pages of jobs.lever.co in bulk: its robots.txt turns away named AI crawlers; api.lever.co allows all at 1 read/s.
- Lever's European host: code ready and unit-tested (index mark `eu:slug`), NOT filled yet: happens by itself in step 0a (`levereu` goes first in the Lever build). Then test one such company live (Mobileye) in products 3 and 4.
- Source size 2.54 MB of 3 MB as base64. Above 2.8: keep 40 instead of 60 title words per board (`top(..., 60)` in build_index.mjs).

## New 2026-12-30, chat of 06:08 (nothing runs any more)
- Two new systems in products 3 and 4: **JazzHR** (robots.txt lists sitemaps with 7,270 companies and 104,000 open jobs) and **Gem** (public API, about 570 companies in the newest snapshot). Readers right on 7 live boards; unit tests 22 + 21 fine. They work BY LINK only: the index builds were stopped before the first save, so there is no index-jazzhr / index-gem yet and title searches do not cover them. The texts say so.
- European Lever tested live by link (Mobileye right). Index now 24,572 companies, 503,000 jobs, 2.60 MB; counts and names are up to date with it.

## Next
0. FILL THE INDEXES (side by side with run_in_background, never two tools on one system; saved every 60 s, goes on where it stopped):
   a. FIRST make room: in build_index.mjs `top(..., 60)` -> 40 (two places; only boards read again shrink, so also cut the saved title words of all index files to 40 once). JazzHR adds roughly 0.5 MB and the limit is 3 MB.
   b. `python3 tools/jazz_slugs.py`; `for m in 2024-51 2025-30 2025-43 2026-51; do python3 tools/slugs.py CC-MAIN-$m gem; done`; then `node tools/build_index.mjs jazzhr 1500` (needs about 30 min) and `gem 600`.
   c. Beside it lever, bamboohr, workable, personio (far from done): `python3 tools/slugs.py CC-MAIN-$m lever levereu workable personio bamboohr` for m in 2023-50 2024-22 2024-33 2024-42 2024-51 2025-05 2025-18 2025-30 2025-43, then `node tools/build_index.mjs SYSTEM 1500`. Greenhouse, Ashby, Teamtailor, Recruitee, Pinpoint are done.
   d. When nothing runs: `node tools/build_names.mjs`, `node tools/counts.mjs`, unit tests of products 3 and 4, live searches with `jobBoards` ["jazzhr"] and ["gem"].
   e. When both new indexes exist: put "jazzhr", "gem" back in the `jobBoards` enum of product 4's input_schema.json, and name JazzHR and Gem as searched in its README (title line, "Nine systems are searched") and actor.json description (keep under 300 characters).
1. Product 3: names only cover indexed companies (no Workday). Dataset rows without a website are still skipped (names there are often shops or cafes).
2. Product 1: rivals still have a from/to date range and company name; small value.
3. Product 5: False full stops in Spanish and French (idea: read both ways, use the longer reading only for the full stop and capital; costs double reading).
- Refresh the indexes of product 4 only shortly before or after publishing.
- No sixth product: Apify allows 5 new Actors per 30 days.
