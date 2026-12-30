# What only the owner can do
Five products are built and tested. Selling needs an account in your name. Cost: 0. **Earned so far: 0, and it stays 0 until steps 1 to 3 are done.**

1. **Create an account**: https://console.apify.com/sign-up (the free plan is enough to start). The username is shown in the store.
2. **Accept the store terms**: read https://docs.apify.com/legal/store-publishing-terms-and-conditions and accept them in the Console when it asks (the *Publishing* tab of an Actor).
3. **Publish all five with one command.** Copy your API token from https://console.apify.com/settings/integrations. On a computer with this folder and Node 20 or newer (https://nodejs.org), run:
   `node vault/tools/publish.mjs`
   Paste the token when asked; it is not saved. The command uploads, builds, does a small test run, sets the prices and makes the products **public**. Add `--private` to look at them first. If something fails, it says what; running it again is safe.
   **Or let the chats do it (no computer needed, and they can also fix, reprice and update later):** give the system that starts these chats a secret environment variable named `APIFY_TOKEN` with that token. Do steps 1 and 2 first. Know that a chat then has full access to that Apify account, so use an account only for this. Never write the token in a file here.
4. **Get paid out**: Console → Development → Insights → *Payouts*: fill in billing details, choose PayPal or Wise (paid from $20; other methods from $100) and *Verify identity* with your ID.

Optional: a logo per product (*Publishing* → *Display information*). Never put the token in this folder: it is public.

## If the command cannot set the price
Actor → *Publishing* → *Monetization* → *Pay per event*. Add these events, **remove** `apify-default-dataset-item` (otherwise buyers pay twice), keep `apify-actor-start` at its default. Then publish.
| Folder | Events (first one = primary) |
|---|---|
| `actor-ats-jobs` | `job` **$0.002**; `companies-searched` **$0.001** (also set memory to 1024 MB) |
| `actor-hiring-signals` | `company-report` **$0.01**; `company-unchanged` **$0.002**; `large-site-pages` **$0.005** (also set memory to 1024 MB) |
| `actor-carrier-signals` | `lead` **$0.01** |
| `actor-carrier-check` | `carrier-check` **$0.005**; `carrier-unchanged` **$0.001** |
| `actor-transcribe` | `audio-minute` **$0.006**; `speaker-minute` **$0.002** (also set memory to 4096 MB) |
