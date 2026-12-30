#!/usr/bin/env python3
"""Store texts: names, titles, SEO (into actor.json / tools/seo.json) and the API + FAQ part of each README. Edit here, run again.
{{ACTOR}} is replaced by user/name when publish.mjs uploads."""
import json, os, re
V = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
L = {
 'actor-ats-jobs': dict(name='career-site-jobs-api', title='Career Site Jobs API: Greenhouse, Ashby, BambooHR & more',
  seo='Career Site Jobs API: Greenhouse, Ashby & more', desc='Search live jobs from 32,500+ company career sites by title, location, level, salary and remote. Full descriptions, apply links. $2 per 1,000.',
  input={'jobTitles': ['data engineer'], 'locations': ['Germany'], 'maxResults': 100},
  faq=[('Is there a jobs API without a login to each site?', 'Yes. You only need an Apify account. One call searches all the job board systems named above, and you never log in to any of them.'),
       ('Can I get all open jobs of one company?', 'Yes. Put its name, website or job board link in **Only these companies** and leave the job titles empty.'),
       ('Does it read LinkedIn or Indeed?', "No. It reads the companies' own job boards, so the apply links go straight to the employer."),
       ('How fresh are the jobs?', 'They are read during your run.')]),
 'actor-transcribe': dict(name='audio-to-text-transcriber', title='Audio & Video to Text: Podcast Transcription, MP3 to Text, SRT',
  seo='Audio to Text & Podcast Transcription, MP3, SRT', desc='Transcribe podcasts, MP3, MP4 and other audio or video files to text, SRT and VTT. Paste an RSS feed or file link. Speaker labels. $0.006 per minute.',
  input={'files': ['https://example.com/interview.mp3'], 'maxMinutesPerFile': 0, 'formats': ['segments', 'srt']},
  faq=[('How do I turn an MP3 into text?', 'Upload it, or paste its link under **Audio or video files**, and start. Dropbox and Google Drive share links work too. MP4, M4A, WAV and other formats work the same way.'),
       ('How do I transcribe a whole podcast?', 'Paste its RSS feed or Apple Podcasts link and raise **Episodes per podcast**. **Only episodes published since** takes a date or a time such as 7 days.'),
       ('Can I make subtitles?', 'Yes. Choose `srt` or `vtt` as an output format.'),
       ('Can I get a time for every word?', 'Yes. Choose `words` as an output format: each word comes with its start and end time and, with speaker labels on, its speaker.'),
       ('Do I need an OpenAI key?', 'No. The speech models run inside the Actor.')]),
 'actor-hiring-signals': dict(name='hiring-signals-company-monitor', title='Hiring Signals: Company Jobs Monitor & New Role Alerts',
  seo='Hiring Signals API: Company Jobs Monitor', desc='Paste company websites and see open roles by team, new and closed jobs since the last run, and leadership hires. One row per company, $0.01 per report.',
  input={'companies': ['ramp.com', 'linear.app'], 'keywords': ['salesforce']},
  faq=[('Do I need to know which job board a company uses?', 'No. Paste the website and the Actor looks for the board.'),
       ('Can I check the companies from a lead list or a Google Maps scraper?', 'Yes. Choose that run\'s dataset under **Dataset with companies**.'),
       ('Can I get every open role, not only the new ones?', 'Yes. Turn on **Include every open role**.'),
       ('What does it cost to watch 500 companies every week?', 'At most $5 for the first run. Later, $0.01 for each company that changed and $0.002 for each that did not. Companies without a result are free.')]),
 'actor-carrier-signals': dict(name='trucking-insurance-leads-fmcsa', title='Trucking Leads: New MC Authority & Insurance Renewals (FMCSA)',
  seo='Trucking Leads: New MC Authority & Renewals', desc='Trucking company leads from live FMCSA data: new MC authority, lapsed insurance and policy renewals, with email, phone, fleet size and insurer. $0.01 each.',
  input={'signals': ['insurance_renewal'], 'states': ['TX'], 'requireEmail': True, 'maxResults': 100},
  faq=[('Where do the leads come from?', 'From the public FMCSA Motus tables and the Company Census File, read during your run.'),
       ('Can I get only new trucking companies in my state?', 'Yes. Choose **New authority granted** and set your states.'),
       ('What do 1,000 leads cost?', '$10. You pay only for leads that are delivered.')]),
 'actor-carrier-check': dict(name='fmcsa-carrier-check-monitor', title='FMCSA Carrier Check: USDOT & MC Lookup, Insurance Alerts',
  seo='FMCSA Carrier Lookup API: USDOT, MC, Insurance', desc='Look up USDOT, MC or company name in bulk: authority, liability insurance on file, scheduled cancellations and safety rating. Alerts when one changes.',
  input={'carriers': ['MC571435', '80806'], 'onlyChanges': False},
  faq=[('Can I search by company name?', 'Yes. Put names in **Company names**, with a state if you know it. Numbers are safer, because many carriers share a name.'),
       ('Can I look up MC and DOT numbers together?', 'Yes. Write MC numbers with `MC` in front, and USDOT numbers as plain digits.'),
       ('How do I hear when a carrier loses its insurance?', 'Turn on **Only report changes** and add a daily schedule with a webhook or an email integration.'),
       ('What do 1,000 checks cost?', '$5, and $1 for 1,000 carriers that did not change in monitoring mode.')]),
}
seo = {}
for d, x in L.items():
    p = f'{V}/{d}/.actor/actor.json'; a = json.load(open(p)); schema = json.load(open(f'{V}/{d}/.actor/input_schema.json'))['properties']
    assert set(x['input']) <= set(schema), (d, 'unknown input'); assert len(x['title']) <= 63 and len(x['seo']) <= 50 and len(x['desc']) <= 156, (d, len(x['title']), len(x['seo']), len(x['desc']))
    a['name'], a['title'] = x['name'], x['title']
    open(p, 'w').write(json.dumps(a, indent=4, ensure_ascii=False) + '\n')
    seo[d] = {'seoTitle': x['seo'], 'seoDescription': x['desc']}
    body = json.dumps(x['input'])
    part = f"""<!-- api -->
## Use it from code or an AI agent
```bash
curl -X POST "https://api.apify.com/v2/actors/{{{{ACTOR~}}}}/run-sync-get-dataset-items" \\
  -H "Authorization: Bearer YOUR_APIFY_TOKEN" -H "Content-Type: application/json" \\
  -d '{body}'
```
This waits for the rows, up to 5 minutes. For longer runs start the Actor and read its dataset afterwards: the **API** tab has code for Python and JavaScript. AI agents can use it through Apify's MCP server: `https://mcp.apify.com/?tools={{{{ACTOR}}}}`.

## Questions
""" + '\n'.join(f'**{q}** {t}\n' for q, t in x['faq']) + '<!-- /api -->\n\n'
    r = f'{V}/{d}/README.md'; t = re.sub(r'<!-- api -->.*?<!-- /api -->\n\n', '', open(r).read(), flags=re.S)
    assert '## Problems or wishes' in t
    open(r, 'w').write(t.replace('## Problems or wishes', part + '## Problems or wishes'))
json.dump(seo, open(f'{V}/tools/seo.json', 'w'), indent=1)
print('ok')
