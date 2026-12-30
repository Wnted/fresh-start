# Hiring signals: watch companies' job boards for new roles

Paste company websites or names. Get **one row per company**: how many roles are open, in which teams, and what is **new or closed since your last run**.

Made for sales teams, recruiters, agencies and investors who follow a list of accounts.

## What you get
- `openRoles`, `rolesByTeam` and `postedLast30Days`
- `newRoles` with title, department, location, link and date
- `closedRoles`: titles that disappeared since the last run
- `keywordMatches`: open roles with your words in the title or department, such as Salesforce or payroll
- `signals`, see below

| Signal | Meaning |
|---|---|
| `LEADERSHIP_HIRE` | A director, VP, head or C-level role is new (first run: posted in the last 30 days) |
| `FIRST_OPEN_ROLE_SALES` and other teams | A team with no open role last time now has one |
| `OPEN_ROLES_UP`, `OPEN_ROLES_DOWN` | At least 25% more or fewer open roles than last time |
| `HIRING_STARTED`, `HIRING_STOPPED` | Went from no open roles to some, or the other way round |
| `KEYWORD_MATCH` | A new role has one of your keywords (first run: any open role) |

## Use the companies another scraper found
Choose its results under **Dataset with companies**. Fields such as `website`, `domain` or `companyWebsite` are read, each company once. Rows with only a LinkedIn or Google Maps link are skipped.

## Only have company names?
Enter the name as it is. It is looked up in a list of about 32,500 companies with a job board. Only exactly the same name counts (capitals and endings such as Inc. or GmbH do not matter), and `matchedName` and `jobBoardUrl` show which company was read. Two companies can share a name, so check these once.

If several job boards have the name, you get their links to choose from. If none has it, enter the website. Both are free of charge.

## Watch a list every week
1. Paste your companies and turn on **Only report changes**.
2. Save it as a task and add a schedule.
3. Connect a webhook, Zapier, Make or Google Sheets.

The first run reports every company. After that you get only those with new or closed roles. Unchanged companies cost much less.

## Which companies work
Companies that use **Greenhouse, Lever, Ashby, Workable, Recruitee, Personio, Teamtailor, BambooHR, Pinpoint, JazzHR, Gem or Workday**, and many with a career site of their own (see below). The Actor finds the job board from the website and reads it through the public job board API.

- Workday: sites with 2,000 or more open roles are not supported, and many Workday sites refuse automated readers (in our tests most of them). Then the company's own career site is read instead, if it publishes its jobs there (6 of 10 companies in our test, most of them with more than 400 roles, see below). Otherwise you get an error for that company, free of charge. If the company's own site hides the link, paste it, for example `https://salesforce.wd12.myworkdayjobs.com/Slack`.
- BambooHR, Pinpoint and JazzHR give no posting dates: `postedLast30Days` is empty, and leadership hires are only signalled from the second run on.
- Teamtailor and Recruitee career sites on the company's own address work too. Sites that ask automated readers to stay away in their robots.txt are skipped, free of charge.
- **Career sites on the company's own address**, such as `careers.crowe.com` or `jobs.festo.com`, work without one of these systems if they publish their jobs for search engines (a sitemap, and job pages with schema.org job data). In our test this worked for about 1 in 6 companies without a supported job board; more had such data but over 400 roles. `jobBoard` is then `careersite`.
  - Sites that list jobs of several other employers, such as those of investors, are left out.
  - Up to 400 roles. Larger sites give a free error with their number of job pages. To read them, raise **Most roles per career site** (up to 5,000): every started 100 pages above 400 cost $0.005, once. Later runs read only new pages.
  - Their data is as good as the company makes it: location or date can be missing, and some sites renew the posting date of old roles, so `postedLast30Days` can be too high there.
  - If the list is empty or cannot be read, you get a free error and never `HIRING_STOPPED`.
  - The first check of such a site reads every job page and can take a minute or two. Later checks read only the new ones. If a site is too slow, you get a free error and the next run goes on where this one stopped.
  - Rules in the site's robots.txt are followed.
- Other home-made career pages are not supported.
- Some sites hide or block their job links. Then a Greenhouse, Ashby, Lever, Personio, Recruitee or Teamtailor board with the company's name is used, but only if the board's own text links to the website or the website mentions that job system and links no other company's board. A board with the right name but without such proof is only shown in `error`, free of charge. If nothing is found, paste the job board link itself, for example `https://jobs.lever.co/palantir`.
- If a website only links a job board with a different name (a subsidiary, or a company that was renamed), you get its link in `error` instead of possibly wrong data. Paste that link if it is the right one.
- Companies without a result are listed with `found: false` and the reason, **free of charge**.

## Good to know
- Teams are worked out from the job title, so a few unusual titles land in `other`.
- `postedAt` comes from the job board. Workday gives no department and only says "30+ days" for older roles, shown as `postedOver30DaysAgo`. Some companies keep a posting open for years.
- If a job board cannot be read, you get an error for that company. It is never reported as "stopped hiring".
- All runs in your account share the same memory of the last check.
- An open role shows that a company is hiring, not that it wants to buy.
- Not affiliated with the job board providers.

<!-- api -->
## Use it from code or an AI agent
```bash
curl -X POST "https://api.apify.com/v2/actors/{{ACTOR~}}/run-sync-get-dataset-items" \
  -H "Authorization: Bearer YOUR_APIFY_TOKEN" -H "Content-Type: application/json" \
  -d '{"companies": ["ramp.com", "linear.app"], "keywords": ["salesforce"]}'
```
This waits for the rows, up to 5 minutes. For longer runs start the Actor and read its dataset afterwards: the **API** tab has code for Python and JavaScript. AI agents can use it through Apify's MCP server: `https://mcp.apify.com/?tools={{ACTOR}}`.

## Questions
**Do I need to know which job board a company uses?** No. Paste the website and the Actor looks for the board.

**Can I check the companies from a lead list or a Google Maps scraper?** Yes. Choose that run's dataset under **Dataset with companies**.

**Can I get every open role, not only the new ones?** Yes. Turn on **Include every open role**.

**What does it cost to watch 500 companies every week?** At most $5 for the first run. Later, $0.01 for each company that changed and $0.002 for each that did not. Companies without a result are free. Career sites with more than 400 roles are only read if you raise the limit: one with 1,000 roles then costs $0.03 more the first time.
<!-- /api -->

## Problems or wishes
Open an issue on the **Issues** tab.
