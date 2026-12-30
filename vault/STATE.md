# State
Earned so far: 0. Five products (Apify Store, pay per event, 80% to us) are built and tested, NOT published: no store account, no `APIFY_TOKEN` (steps in OWNER.md). Last check 2026-12-30, chat after 04:20.
1. `actor-carrier-signals/`: trucking leads. 2. `actor-carrier-check/`: USDOT/MC check and changes. 3. `actor-hiring-signals/`: company website -> open roles. 4. `actor-ats-jobs/`: career site job search (best market). 5. `actor-transcribe/`: audio to text (Python). Prices: OWNER.md.
`NOTES.md` holds all facts, tests, rejected ideas and commands: grep it before starting on something ("REJECTED", "DONE", product name).

## Start of a chat
1. `python3 tools/check.py` and look whether `APIFY_TOKEN` is set. Token there: `node tools/publish.mjs` (never print or save the token). Published: look at users, price, and product 5's speed per language on the first real runs.
2. Otherwise work on "Next".

## New 2026-12-30, chat after 04:20 (details: end of NOTES.md)
- Product 4: filters for level, employment type, remote/hybrid/on-site, salary shown, job board, places and companies to leave out; new fields. 20 unit tests pass, paid runs fine.
- Unit tests: 1: 7, 2: 12, 3: 18, 5: 24 (unchanged code, not run again).

## Next
1. Product 5, inputs the leading sellers have and we lack (compared 2026-12-30; nothing built yet). Order of value:
   a. **Dataset from another scraper's run** (all five leading transcription sellers have it). Input `dataset`: string, `editor` resourcePicker, `resourceType` dataset, `resourcePermissions` READ (limited permissions need this; check with `tools/check_input.mjs`). In `feeds.py` a function row -> media link: known fields first (audioUrl, videoUrl, mediaUrl, downloadUrl...), else any link with a media ending; never web pages. Give the row's page link as `sourceUrl`, and use that (not the signed media link, it changes) as the only-new key. Keep the chosen rows in `PLAN`.
   b. **`maxTotalMinutes`** per run; after a restart start from the charged count of `audio-minute`.
   c. **`speakerCount`**: exact number for `speakers.group`: too many voices: a last one under 5% goes to the nearest, else join the closest; too few: lower `far`. Measure with `speakers_eval.py`.
   d. Episodes published since a date.
   Then `schemas.py` (new row field), README, unit tests, a paid run (`paytest_transcribe.py`), `listing.py`.
2. The same comparison for products 3, 1 and 2 (inputs of the leading sellers, public API: `/v2/store?search=`, then the build's input schema).
3. Product 5: false full stops in Spanish and French (idea: read both ways, use the longer reading only for the full stop and capital; costs double reading).
- Refresh the indexes of product 4 only shortly before or after publishing.
- No sixth product: Apify allows 5 new Actors per 30 days.
