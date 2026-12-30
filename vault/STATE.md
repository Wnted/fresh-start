# State
Earned so far: 0. Five products (Apify Store, pay per event, 80% to us) are built and tested, NOT published: no store account, no `APIFY_TOKEN` (steps in OWNER.md). Last check 2026-12-30, chat of 08:23.
1. `actor-carrier-signals/`: trucking leads. 2. `actor-carrier-check/`: USDOT/MC check and changes. 3. `actor-hiring-signals/`: company website -> open roles. 4. `actor-ats-jobs/`: career site job search (best market). 5. `actor-transcribe/`: audio to text (Python). Prices: OWNER.md.
`NOTES.md` holds all facts, tests, rejected ideas and commands: grep it before starting on something ("REJECTED", "DONE", product name).

## Start of a chat
1. `python3 tools/check.py` and look whether `APIFY_TOKEN` is set. Token there: `node tools/publish.mjs` (never print or save the token). Published: look at users, price, and product 5's speed per language on the first real runs.
2. Otherwise work on "Next".

## New 2026-12-30, chat of 07:15 (texts, names and counts are up to date; details at the end of NOTES.md)
- Index: about 32,800 companies, 618,000 jobs. JazzHR (6,687) and Personio (2,908) are DONE, like Greenhouse, Ashby, BambooHR, Gem. Texts say 32,500.
- New index file format (`actor-ats-jobs/src/index-file.js`): 2.39 MB of 3 MB with 40 title words. Never cut to 25 words (loses 16 to 31% of fitting companies).
- Tests 24 (product 4), 28 (product 3), 11 (product 1) fine; live paid runs and mock publish of all five fine.

## Next
00. DONE 2026-12-30 (08:23 chat): product 3 reads career sites on the company's own address (`jobBoard: careersite`, `src/careersite.js`): sitemap + schema.org job data, up to 400 roles. About 1 in 6 formerly missed companies now work. Details at the end of NOTES.md.
0a. NEXT (planned, no code yet): the same for product 4 (`actor-ats-jobs`), only for websites the buyer enters in `companies` that give "Not in the company list" today.
   - Share `careersite.js`: move `iso`, `join`, `unescape` out of product 3's `boards.js` into a small `src/basic.js` (boards.js re-exports them), then keep both files identical in 3 and 4. Let `posting()` also return description, employmentType and baseSalary, but do NOT keep those in product 3's page memory.
   - Product 4: new reader `READ.careersite(slug, get)`; also needs an entry in `PACE`, but no index file. In `find` (main.js), when nothing was found and the input is an address: try that host, the career links on its homepage, and careers./jobs./karriere./career. + domain; use the guards in product 3's `careerSite` (own name, 3+ foreign employers = left out).
   - A search may deliver what was read when the time limit ends (no "closed" there). Shape of a job: copy the `teamtailor` reader. Keep `careersite` out of the "all systems" search. Then README, input text, schemas.py `source`, unit tests, live paid run, mock publish.
0b. Later: large career sites (400+ roles, about 24 of 108 missed companies) as a paid option in product 3: reading them costs more than $0.01.
0. LEVER DONE 2026-12-30 (1,478 companies; all known addresses read, dead ones in tools/dead-lever.json). All indexes are filled; Workable answers 429 from here, leave it.
1. Product 3: names only cover indexed companies (no Workday). Dataset rows without a website are still skipped (names there are often shops or cafes).
2. Product 1: DONE 2026-12-30 (07:50 chat): `fromDate`/`toDate`, `nameContains`. 13 unit tests, live paid run right (15 leads = 15 charges).
3. Product 5: False full stops in Spanish and French (idea: read both ways, use the longer reading only for the full stop and capital; costs double reading).
- Refresh the indexes of product 4 only shortly before or after publishing.
- No sixth product: Apify allows 5 new Actors per 30 days.
- Slow checks: run independent ones side by side in one command (example at the end of NOTES.md), small limits, about a minute.
