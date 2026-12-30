# Trucking leads: new MC authority, lapsed insurance and policy renewals (FMCSA)

Most FMCSA lists give you every carrier. This one gives you the carriers for whom **something just happened**, so you call at the moment they need to buy.

| Signal | What happened | Useful for |
|---|---|---|
| **New authority granted** | FMCSA activated the MC authority | Factoring, ELD, fuel cards, load boards, dispatch |
| **Authority pending** | Applied, not active yet | Insurance agents, BOC-3 and compliance services |
| **Insurance lapsed** | Authority suspended because cover ended, and none that meets the minimum is on file now | Insurance agents |
| **Renewal coming up** | Anniversary of the current liability policy falls in your window | Insurance agents |

## What you get
Company and DBA name, contact name, email, phone, address, USDOT and MC number, authority type and status, USDOT status, power units, drivers, cargo types, hazmat, interstate or intrastate, insurer, policy number, policy start date, liability limit and the legal minimum. A field is `null` when FMCSA has no value.

```json
{
  "signal": "insurance_renewal",
  "signalDate": "2027-02-12",
  "usdotNumber": "0000000",
  "docketNumber": "MC000000",
  "legalName": "EXAMPLE TRUCKING LLC",
  "contactName": "JANE EXAMPLE",
  "email": "office@example.com",
  "phone": "5555550100",
  "state": "NC",
  "powerUnits": 3,
  "drivers": 4,
  "cargo": ["General freight", "Refrigerated food"],
  "insurer": "EXAMPLE INSURANCE COMPANY",
  "policyEffective": "2026-02-12",
  "liabilityLimitUsd": 1000000,
  "authorityStatus": "Active",
  "usdotStatus": "Active"
}
```

## Live data
FMCSA retired its old Licensing & Insurance tables on May 14, 2026, and they no longer change. This Actor reads the **Motus tables that replaced them**, which are updated daily, plus the Company Census File.

Every lead is checked again before it is delivered. A carrier that was reinstated or has bought cover since its suspension is left out, and you are not charged for it.

**Companies with an inactive USDOT number are left out too.** That matters most for lapsed insurance: in a count of 1,198 suspended carriers in December 2026, 4 in 10 had an inactive number. For this signal the Actor also looks at FMCSA's own company page, because the census is some days behind. Want them anyway? Turn on **Also companies with an inactive USDOT number**.

## Fresh leads every morning
1. Set your signals, states, cities or ZIP codes, words in the company name, fleet size, number of drivers, cargo types, area of operation or hazmat.
2. Turn on **Only leads not delivered before**.
3. Save it as a task and add a daily schedule. Connect Google Sheets, a webhook, Zapier or Make if you like.

You never pay twice for the same lead.

To reach carriers a little later, for example 30 to 60 days after their authority was granted, set **Days back** to 60 and **At least this many days ago** to 30. For one fixed period, such as last month, fill in **From date** and **To date** instead.

## Price
You pay per lead delivered. Set **Maximum leads** or a maximum cost per run to stay in budget.

## Good to know
- **Renewal dates are estimates.** FMCSA publishes when a policy started, not when it ends. Trucking policies usually run 12 months, so the anniversary is used.
- Carriers that operate only within one state, or haul only their own goods, often need no federal authority and do not appear.
- Many carriers with a pending authority are too new for the census: about 6 in 10 in a count of December 2026. Those leads have name, address and phone, but no email, contact name or fleet size. Turn on **Only with email** to leave them out.
- Phone and email are what the carrier gave FMCSA.
- These are public US government records. You are responsible for following the rules on calls, texts and email (TCPA, Do Not Call, CAN-SPAM). This Actor is not affiliated with FMCSA or US DOT.

<!-- api -->
## Use it from code or an AI agent
```bash
curl -X POST "https://api.apify.com/v2/actors/{{ACTOR~}}/run-sync-get-dataset-items" \
  -H "Authorization: Bearer YOUR_APIFY_TOKEN" -H "Content-Type: application/json" \
  -d '{"signals": ["insurance_renewal"], "states": ["TX"], "requireEmail": true, "maxResults": 100}'
```
This waits for the rows, up to 5 minutes. For longer runs start the Actor and read its dataset afterwards: the **API** tab has code for Python and JavaScript. AI agents can use it through Apify's MCP server: `https://mcp.apify.com/?tools={{ACTOR}}`.

## Questions
**Where do the leads come from?** From the public FMCSA Motus tables and the Company Census File, read during your run.

**Can I get only new trucking companies in my state?** Yes. Choose **New authority granted** and set your states.

**What do 1,000 leads cost?** $10. You pay only for leads that are delivered.
<!-- /api -->

## Problems or wishes
Open an issue on the **Issues** tab.
