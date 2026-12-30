# State
Earned so far: 0. Five products (Apify Store, pay per event, 80% to us) are built and tested, NOT published: no store account, no `APIFY_TOKEN` (steps in OWNER.md). Last check 2026-12-30, chat after 09:40 (all unit tests of the five products and the mock publish fine).
1. `actor-carrier-signals/`: trucking leads. 2. `actor-carrier-check/`: USDOT/MC check and changes. 3. `actor-hiring-signals/`: company website -> open roles. 4. `actor-ats-jobs/`: career site job search (best market). 5. `actor-transcribe/`: audio to text (Python). Prices: OWNER.md.
`NOTES.md` holds all facts, tests, rejected ideas and commands: grep it before starting on something ("REJECTED", "DONE", product name).

## Start of a chat
1. `python3 tools/check.py` and look whether `APIFY_TOKEN` is set. Token there: `node tools/publish.mjs` (never print or save the token). Published: look at users, price, and product 5's speed per language on the first real runs.
2. Otherwise work on "Next".

## New 2026-12-30, chat of 07:15 (texts, names and counts are up to date; details at the end of NOTES.md)
- Index: about 32,900 companies, 619,000 jobs. JazzHR (6,687) and Personio (2,908) are DONE, like Greenhouse, Ashby, BambooHR, Gem. Texts say 32,500.
- New index file format (`actor-ats-jobs/src/index-file.js`): 2.39 MB of 3 MB with 40 title words. Never cut to 25 words (loses 16 to 31% of fitting companies).
- Tests 32 (product 4), 33 (product 3), 13 (product 1) fine; live paid runs and mock publish of all five fine.

## New 2026-12-30, chat after 09:28 (products 1 and 2, tested live)
- Product 1 sold carriers whose USDOT number is already inactive (40% of lapsed-insurance signals). Now left out (input `includeInactive`), lapsed leads are checked on FMCSA's own page before charging, new field `usdotStatus`.
- Product 2 reads the USDOT status from the same page (`usdotStatusFrom`), new flag `OUT_OF_SERVICE`.
- Both refuse outdated answers of the US DOT data service (false status and a falsely charged change before). Details at the end of NOTES.md.
- `python3 tools/safer_check.py <rows>` compares leads with the live FMCSA page.

## Next
All five products are ready; what stops income is only the account (OWNER.md). Open work, best first:
N1. DONE/REJECTED 2026-12-30: European websites from Wikidata hardly link to supported boards (NOTES.md, end). Do not look for more website lists.
N2. DONE/REJECTED 2026-12-30: product 5, stops inside pieces (rare, "word,." fixed) and names from the episode text (NOTES.md, end).
N4. Do this next: rivals and prices again with `tools/store_scan.py` for the five products (last looked at 2026-12-29/30): new sellers, price moves, features buyers ask for in rivals' open issues. Build only what several buyers ask for.
N3. From 2027-01-25: `python3 tools/renewal_truth.py compare` shows how often policies really are replaced around their anniversary (`due` against `other`, base saved 2026-12-30). Clear difference: put the number in product 1's README. No difference: the renewal signal is weak, say so or drop it.
Rules:
- `src/careersite.js` and `src/basic.js` are IDENTICAL in products 3 and 4; `pageStatus` in lib.js is the same in products 1 and 2: change one, copy to the other.
- Refresh the indexes of product 4 only shortly before or after publishing.
- No sixth product: Apify allows 5 new Actors per 30 days.
- Slow checks: `tools/live.sh <cases file>` runs live paid tests side by side (60 s each, small limits); run it beside the unit tests and the mock publish in one command.
