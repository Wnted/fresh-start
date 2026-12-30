# Career site jobs: search Greenhouse, Lever, Ashby, Workable, BambooHR, Personio, Teamtailor, Recruitee, Pinpoint, JazzHR and Gem job boards

Search open jobs by **title and location** across more than **32,500 companies** (about 618,000 open jobs, December 2026). Jobs are read **live from the companies' own job boards** during your run, so you do not get old copies.

Made for job boards, recruiters, sales teams that look for hiring companies, and job seekers with an alert.

## What you get
One row per job: `title`, `company`, `location`, `workplaceType`, `remote`, `department`, `employmentType`, `salaryMin`, `salaryMax`, `salaryCurrency`, `salaryPeriod`, `seniority`, `yearsOfExperience`, `postedAt`, `url`, `applyUrl` and the full `description` as text.

## Price
- **$2 per 1,000 jobs**, description and salary included
- $0.001 per started 100 companies searched

A search for 100 common jobs usually needs few companies. A rare title can need all of them, which costs a few cents. Set a maximum cost per run and the run stops there.

## Daily alerts with only new jobs
1. Fill in your search and turn on **Only new jobs since the last run**.
2. Save it as a task and add a schedule.
3. Connect a webhook, Zapier, Make or Google Sheets.

The memory belongs to the search: the same titles, locations and companies share it.

## How the search works
- A job is found when its title has all words of one of your lines. `engineer` also finds `engineers`, but not `engineering`.
- Eleven systems are searched: **Greenhouse, Ashby, Workable, BambooHR, Personio, Teamtailor, Recruitee, Pinpoint, Lever, JazzHR and Gem**. Personio and Recruitee bring many companies in Germany, the Netherlands and the rest of Europe.
- Companies whose known jobs fit your search are read first. The run stops at your maximum number of jobs or companies. Raise **Maximum number of companies** to find more.
- At most 25 jobs per company, so one big employer does not fill your list. The newest ones go first, and different titles before the same title in another city. Change it with **Maximum number of jobs per company**. There is no limit when you name companies.
- Locations understand countries, US states and cities: `Texas` also finds `Austin, TX`, and `Germany` also finds an office that is only called `Berlin`. Regions work too: `Europe`, `EU`, `DACH`, `Benelux`, `Nordics`, `Baltics`, `EMEA`, `North America`, `LATAM`, `Middle East`, `Africa`, `Asia` and `APAC`.
- **Same job in several cities only once**: one paid row per company and title instead of one per city; `otherLocations` names the other places.
- Job boards that companies call internal, private or by invitation only are not searched.
- **Words in the description** keeps jobs that mention what you need, for example `python aws`. **Minimum yearly salary** keeps jobs that publish at least that pay.
- **Filters**: department or team; remote, hybrid or on-site; experience level; employment type; only jobs that show a salary; job board system; and lists of titles, locations and companies to leave out.
- Level, years of experience and, where the board does not say it, employment type and work arrangement are read from the job's own title and text by fixed rules, not by AI. When the text does not say it, the field is empty, and the job is left out if you filter on it.
- Country names work in several languages, and `Remote` as a location finds all remote jobs.
- For certain companies only, enter their names, websites or job board links. Recruitee and Teamtailor career sites on a company's own address (like `jobs.idealo.com`) work too. A website is the safest choice: different companies can share a name, and the run checks which job board the website links to. When it finds no link, the board with the same name is used. When the linked board has no open jobs, a free row says so instead of giving you jobs of a namesake. The field `websiteMatch` says how sure this is: `linked` (the website links to the board or is the career site itself), `mentioned` (matched by name, and the job board's own texts mention the website) or `name only` (nothing but the name fits: usually right, but check it, as another company can have the same name). Companies you enter by name instead of website are always `name only`: in a test about 1 in 20 of them had another job board than the one found, and a free row tells you when a name fits several boards. For websites, to get a free row instead of such jobs, switch on **Leave out companies matched by name only**. In lists of more than 100 companies this is only checked when several boards fit.
- **A company that is not in the list?** Enter its website. The run looks for the job board it links to, or reads the company's own career site when its pages carry standard job data (schema.org), as many large employers' sites do. Up to 400 job pages per site are read, those that fit your job titles first, and reading ends when there are enough for your limits. When a site was only read in part, a free row says so. Sites without such data give a free row with the reason.

## Good to know
- When a job board system refuses requests because it is busy, its companies are skipped so your run still ends. The final message says how many could not be read.
- This is not every job on the internet: it covers the companies in the list, many of them technology companies and startups.
- Salary is only filled when the company publishes it. For Greenhouse, Workable, Personio, Teamtailor, BambooHR, JazzHR and Gem it is read from the text, as yearly or hourly pay.
- Ashby, Lever, Pinpoint and Gem do not give the company's name with their jobs. It comes from the company's own page or job texts where possible. Otherwise it is made from the job board address and may be written a little differently.
- `postedAt` is the first publishing date. Some companies keep a job open for years: use **Posted within the last days**. Pinpoint and JazzHR give no date, so they are not searched (and not charged) when you use that filter.
- Most systems are read slowly on purpose, to respect their limits. Large searches can take several minutes.
- A company's own career site (`source`: `careersite`) can take 2 to 3 minutes. Some of these sites publish no date, place or salary: then the field is empty.
- Not affiliated with any of these systems.

<!-- api -->
## Use it from code or an AI agent
```bash
curl -X POST "https://api.apify.com/v2/actors/{{ACTOR~}}/run-sync-get-dataset-items" \
  -H "Authorization: Bearer YOUR_APIFY_TOKEN" -H "Content-Type: application/json" \
  -d '{"jobTitles": ["data engineer"], "locations": ["Germany"], "maxResults": 100}'
```
This waits for the rows, up to 5 minutes. For longer runs start the Actor and read its dataset afterwards: the **API** tab has code for Python and JavaScript. AI agents can use it through Apify's MCP server: `https://mcp.apify.com/?tools={{ACTOR}}`.

## Questions
**Is there a jobs API without a login to each site?** Yes. You only need an Apify account. One call searches all the job board systems named above, and you never log in to any of them.

**Can I get all open jobs of one company?** Yes. Put its name, website or job board link in **Only these companies** and leave the job titles empty.

**Does it read LinkedIn or Indeed?** No. It reads the companies' own job boards, so the apply links go straight to the employer.

**How fresh are the jobs?** They are read during your run.
<!-- /api -->

## Problems or wishes
Open an issue on the **Issues** tab.
