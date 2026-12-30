# FMCSA carrier check: authority, insurance and change alerts

Paste USDOT numbers, MC numbers or company names and see who is allowed to haul and who has liability insurance on file. Or schedule it daily and hear only about **carriers that changed**.

Made for freight brokers, shippers, factoring companies and insurance agents.

## What it checks
| Flag | Meaning |
|---|---|
| `NO_ACTIVE_AUTHORITY` | Has authority records, none active |
| `NO_AUTHORITY_ON_FILE` | No for-hire authority in the Motus files |
| `LIABILITY_BELOW_MINIMUM_OR_MISSING` | Active motor carrier, but liability on file is missing or under the federal minimum |
| `CANCELLATION_SCHEDULED` | The insurer has filed a cancellation with a future date |
| `USDOT_INACTIVE` | The USDOT number is inactive |
| `OUT_OF_SERVICE` | FMCSA has put the carrier under an out-of-service order |
| `SAFETY_CONDITIONAL`, `SAFETY_UNSATISFACTORY` | FMCSA safety rating |

You also get every authority with its status, insurer, policy number, total liability (primary plus excess), safety rating, power units, drivers, cargo, address, phone and email.

An empty `flags` list means none of the problems above was found. It is not an approval of the carrier.

## Three ways to say which carriers
- **Numbers:** USDOT, MC, FF or MX.
- **Company names:** `Landstar Ranger` or `Landstar Ranger, FL`. It finds legal and trade names that are the same or begin with your text. You get the best match, or up to 50 per name. `totalMatches` says how many carriers share the name, so check the address when it is more than 1.
- **A dataset:** choose the results of another run, for example of a load board scraper. Fields such as `usdotNumber`, `dotNumber` or `mcNumber` are read.

## Daily monitoring
1. Paste your carrier list and turn on **Only report changes**.
2. Save it as a task and add a daily schedule.
3. Connect a webhook, Zapier, Make or Google Sheets.

The first run reports every carrier. After that you get only carriers that changed, with the value before and after in `changes`. Unchanged carriers cost much less.

## Live data
FMCSA stopped updating its old Licensing & Insurance tables on May 14, 2026. This Actor reads the **Motus tables that replaced them**, updated daily. Cancelled policies are not counted as cover. The USDOT status is read from FMCSA's own company page, because the census can be some days behind; `usdotStatusFrom` says where it came from.

## Good to know
- Data is updated once a day, so a change made today may show tomorrow. For a load you are about to book, also confirm on FMCSA's own site and with the insurer.
- FMCSA publishes liability filings. Cargo insurance is filed only by some carriers, so it is not judged here.
- If the government service is down, the run fails and says so. It never reports a guess.
- Numbers and names that are not found are listed with `found: false`, free of charge.
- Not affiliated with FMCSA or US DOT.

<!-- api -->
## Use it from code or an AI agent
```bash
curl -X POST "https://api.apify.com/v2/actors/{{ACTOR~}}/run-sync-get-dataset-items" \
  -H "Authorization: Bearer YOUR_APIFY_TOKEN" -H "Content-Type: application/json" \
  -d '{"carriers": ["MC571435", "80806"], "onlyChanges": false}'
```
This waits for the rows, up to 5 minutes. For longer runs start the Actor and read its dataset afterwards: the **API** tab has code for Python and JavaScript. AI agents can use it through Apify's MCP server: `https://mcp.apify.com/?tools={{ACTOR}}`.

## Questions
**Can I search by company name?** Yes. Put names in **Company names**, with a state if you know it. Numbers are safer, because many carriers share a name.

**Can I look up MC and DOT numbers together?** Yes. Write MC numbers with `MC` in front, and USDOT numbers as plain digits.

**How do I hear when a carrier loses its insurance?** Turn on **Only report changes** and add a daily schedule with a webhook or an email integration.

**What do 1,000 checks cost?** $5, and $1 for 1,000 carriers that did not change in monitoring mode.
<!-- /api -->

## Problems or wishes
Open an issue on the **Issues** tab.
