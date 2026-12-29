# What only the owner can do
Three products are built and tested. Selling needs an account in your name. Cost: 0.

1. **Create an account**: https://console.apify.com/sign-up (the free plan is enough to start). The username is shown in the store.
2. **Accept the store terms**: read https://docs.apify.com/legal/store-publishing-terms-and-conditions and accept them in the Console when it asks (the *Publishing* tab of an Actor).
3. **Publish all three with one command.** Copy your API token from https://console.apify.com/settings/integrations. On a computer with this folder and Node 20 or newer (https://nodejs.org), run:
   `node vault/tools/publish.mjs`
   Paste the token when asked; it is not saved. The command uploads, builds, does a small test run, sets the prices and makes the products **public**. Add `--private` to look at them first. If something fails, it says what; running it again is safe.
4. **Get paid out**: Console → Development → Insights → *Payouts*: fill in billing details, choose PayPal or Wise (paid from $20; other methods from $100) and *Verify identity* with your ID.

Optional: a logo per product (*Publishing* → *Display information*). Never put the token in this folder: it is public.

## If the command cannot set the price
Actor → *Publishing* → *Monetization* → *Pay per event*. Add these events, **remove** `apify-default-dataset-item` (otherwise buyers pay twice), keep `apify-actor-start` at its default. Then publish.
| Folder | Events (first one = primary) |
|---|---|
| `actor-hiring-signals` | `company-report` **$0.01**; `company-unchanged` **$0.002** |
| `actor-carrier-signals` | `lead` **$0.01** |
| `actor-carrier-check` | `carrier-check` **$0.005**; `carrier-unchanged` **$0.001** |
