"""Writes output schema + dataset fields into each .actor/actor.json (needed to be listed in the Store). Usage: python3 tools/schemas.py
Apify rejects rows that break `fields`, so every field may be null and nothing is required."""
import json, os
S, N, B = "string", "number", "boolean"
A, O, OA = ("array", {"type": "string"}), ("object", None), ("array", {"type": "object"})
WHO = dict(contactName=(S, "Company officer on the FMCSA registration."), phone=(S, "Phone number on file."), email=(S, "Email address on file."),
    street=(S, "Physical street address."), city=(S, "City."), state=(S, "Two-letter state code."), zip=(S, "ZIP code."))
SIZE = dict(powerUnits=(N, "Number of trucks and tractors."), drivers=(N, "Number of drivers."), cargo=(A, "Cargo types the carrier registered."), usdotRegistered=(S, "Date the USDOT number was registered (YYYY-MM-DD)."))
POL = dict(insurer=(S, "Liability insurance company on file."), policyNumber=(S, "Liability policy number."), policyEffective=(S, "Policy effective date (YYYY-MM-DD)."),
    liabilityLimitUsd=(N, "Liability coverage on file in USD."), requiredLiabilityUsd=(N, "Minimum liability coverage required in USD."))
NAME = dict(usdotNumber=(S, "USDOT number."), legalName=(S, "Legal name of the carrier."), dbaName=(S, "Trade name (doing business as)."))
MISS = dict(found=(B, "False when nothing was found. Such rows are free."), error=(S, "Why there is no result."))
F = {
 "actor-carrier-signals": ("Leads", "leads", "Trucking companies with their buying signal, contact details, fleet and insurance.", dict(
    signal=(S, "new_authority, pending_authority, insurance_suspended or insurance_renewal."), signalDate=(S, "Date of the signal (YYYY-MM-DD)."), signalDetail=(S, "What happened."),
    **NAME, docketNumber=(S, "MC, FF or MX number."), **WHO, cellPhone=(S, "Cell phone on file."), authorityType=(S, "Type of operating authority."), authorityStatus=(S, "Current authority status."), usdotStatus=(S, "Active, Inactive, Pending or Out of service. Empty when FMCSA has no census record yet."),
    **SIZE, hazmat=(B, "Carries hazardous materials."), operation=(S, "Interstate, Intrastate, or Intrastate with hazardous materials."), **POL, retrievedAt=(S, "Date the data was read."), source=(S, "Link to the FMCSA company snapshot."))),
 "actor-carrier-check": ("Carriers", "carriers", "One row per carrier with authority, insurance, safety rating, risk flags and changes.", dict(
    input=(S, "The number or company name you entered."), **MISS, nameMatch=(S, "For a company name: exact, or starts with. Empty for numbers."), totalMatches=(N, "For a company name: how many carriers match it."), **NAME, flags=(A, "Risk flags, for example NO_ACTIVE_AUTHORITY or CANCELLATION_SCHEDULED."), usdotStatus=(S, "Active, Inactive, Pending or Out of service."), usdotStatusFrom=(S, "Where the USDOT status was read: FMCSA company page, last check or census."),
    authorities=(OA, "Each operating authority with docket number, type and status."), **POL, meetsMinimumLiability=(B, "Coverage on file is at least the required minimum."),
    cancellationEffective=(S, "Date a filed insurance cancellation takes effect."), safetyRating=(S, "Satisfactory, Conditional or Unsatisfactory."), safetyRatingDate=(S, "Date of the safety rating."),
    **SIZE, lastMcs150=(S, "Date of the last MCS-150 update."), **WHO, changes=(OA, "Changed fields since the last run, with the value before and after."), checkedAt=(S, "Date of this check."))),
 "actor-hiring-signals": ("Companies", "companies", "One row per company with open roles, new and closed roles and hiring signals.", dict(
    company=(S, "The website or link you entered."), **MISS, signals=(A, "Hiring signals, for example LEADERSHIP_HIRE or OPEN_ROLES_UP."), openRoles=(N, "Number of open roles."),
    postedLast30Days=(N, "Open roles posted in the last 30 days, if the job board shows dates."), rolesByTeam=(O, "Number of open roles per team."), newRoles=(OA, "Roles that opened since the last run."),
    closedRoles=(A, "Titles of roles that closed since the last run."), keywordMatches=(OA, "Roles that match your keywords."), previousCheck=(S, "Date of the last run for this company."),
    jobBoard=(S, "Job board system, for example greenhouse, or careersite for the company's own career site."), jobBoardId=(S, "Name of the company on that job board, or the address of its career site."), checkedAt=(S, "Time of this check."), roles=(OA, "All open roles, if you asked for them."))),
 "actor-ats-jobs": ("Jobs", "jobs", "One row per open job with company, location, salary, description and apply link.", dict(
    id=(S, "Id of the job, with the job board system in front."), title=(S, "Job title."), company=(S, "Company name."), location=(S, "Locations, separated by a semicolon."), workplaceType=(S, "Remote, Hybrid or On-site, if known."),
    remote=(B, "True for fully remote jobs."), department=(S, "Department or team."), employmentType=(S, "For example Full-time or Internship, if known."), postedAt=(S, "Date the job was first published (YYYY-MM-DD)."), url=(S, "Link to the job."), applyUrl=(S, "Link to apply."),
    salaryMin=(N, "Lowest salary, if published."), salaryMax=(N, "Highest salary, if published."), salaryCurrency=(S, "Currency code, for example USD."), salaryPeriod=(S, "year, month, week, day or hour."), description=(S, "Full job description as text."),
    otherLocations=(A, "Other places of the same job. Only with Same job in several cities only once."),
    source=(S, "Job board system: greenhouse, ashby, workable, personio, recruitee, teamtailor, bamboohr, pinpoint, jazzhr, gem or lever, or careersite for the company's own career site."), seniority=(S, "Internship, Entry, Mid, Senior, Lead, Manager, Director or Executive, if the title or the years asked for say it."), yearsOfExperience=(N, "Fewest years of experience asked for, if the text says it."), retrievedAt=(S, "Time the job was read."), error=(S, "Why a company you entered gave no result. Such rows are free."))),
 "actor-transcribe": ("Transcripts", "transcripts", "One row per episode or file with the full text, times and subtitles.", dict(
    input=(S, "The link you entered."), podcast=(S, "Name of the podcast."), title=(S, "Title of the episode or name of the file."), publishedAt=(S, "Date the episode was published (YYYY-MM-DD)."), episodeUrl=(S, "Web page of the episode."), sourceUrl=(S, "Web page of the post or video, when the file comes from another scraper's dataset."), audioUrl=(S, "Link to the audio or video file."),
    language=(S, "Language code, when it could be determined."), text=(S, "Full transcript with punctuation and paragraphs."), wordCount=(N, "Number of words."), speakerCount=(N, "Number of different voices found, when speakers are told apart."), durationSeconds=(N, "Length of the whole file."), transcribedSeconds=(N, "Length of the part that was transcribed."), complete=(B, "False when only the first part was transcribed because of your limits."),
    segments=(OA, "Short lines with start and end time in seconds."), transcriptSource=(S, "podcast = the transcript the show publishes itself, speech recognition = made by this Actor."), words=(OA, "Every word with start and end time in seconds, when chosen."), srt=(S, "Subtitles in SRT format."), vtt=(S, "Subtitles in VTT format."), transcribedAt=(S, "Time of the transcription."), error=(S, "Why there is no transcript. Such rows are free."))),
}
def field(v):
    t, d = v; items = None
    if isinstance(t, tuple): t, items = t
    return {"type": [t, "null"], "description": d, **({"items": items} if items else {})}
for a, (title, view, desc, fs) in F.items():
    p = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", a, ".actor", "actor.json")
    j = json.load(open(p)); ds = j["storages"]["dataset"]
    bad = [x for x in ds["views"][view]["transformation"]["fields"] if x not in fs]
    assert not bad, (a, bad)
    ds["fields"] = {"$schema": "http://json-schema.org/draft-07/schema#", "type": "object", "properties": {k: field(v) for k, v in fs.items()}, "additionalProperties": True}
    j["output"] = {"actorOutputSchemaVersion": 1, "title": title, "description": desc, "properties": {view: {"type": "string", "title": title, "description": desc, "template": "{{links.apiDefaultDatasetUrl}}/items"}}}
    json.dump(j, open(p, "w"), indent=1, ensure_ascii=False)
