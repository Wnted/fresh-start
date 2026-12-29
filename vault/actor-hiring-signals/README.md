# Hiring signals: watch companies' job boards for new roles

Paste company websites. Get **one row per company**: how many roles are open, in which teams, and what is **new or closed since your last run**.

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

## Watch a list every week
1. Paste your companies and turn on **Only report changes**.
2. Save it as a task and add a schedule.
3. Connect a webhook, Zapier, Make or Google Sheets.

The first run reports every company. After that you get only those with new or closed roles. Unchanged companies cost much less.

## Which companies work
Companies that use **Greenhouse, Lever, Ashby, SmartRecruiters, Workable, Recruitee or Workday**. The Actor finds the company's job board from its website and reads it through the public job board API.

- Workday: sites with 2,000 or more open roles are not supported, and Workday sometimes refuses to answer. You then get an error for that company, free of charge. If the company's own site hides the link, paste it, for example `https://salesforce.wd12.myworkdayjobs.com/Slack`.
- Home-made career pages are not supported.
- Some sites load their job links in a way that cannot be seen. Paste the job board link itself, for example `https://jobs.lever.co/palantir`.
- If a website only links a job board with a different name (a subsidiary, or a company that was renamed), you get its link in `error` instead of possibly wrong data. Paste that link if it is the right one.
- Companies without a result are listed with `found: false` and the reason, **free of charge**.

## Good to know
- Teams are worked out from the job title, so a few unusual titles land in `other`.
- `postedAt` comes from the job board. Workday gives no department and only says "30+ days" for older roles, shown as `postedOver30DaysAgo`. Some companies keep a posting open for years.
- If a job board cannot be read, you get an error for that company. It is never reported as "stopped hiring".
- All runs in your account share the same memory of the last check.
- An open role shows that a company is hiring, not that it wants to buy.
- Not affiliated with the job board providers.

## Problems or wishes
Open an issue on the **Issues** tab.
