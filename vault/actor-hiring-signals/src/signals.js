const TEAMS = [
    ['engineering', /engineer|developer|software|devops|\bsre\b|architect|programmer|entwickler/i],
    ['data', /\bdata\b|machine learning|\bml\b|\bai\b|analytics|scientist/i],
    ['sales', /sales|account (executive|manager)|business development|\b[sb]dr\b|revenue|partnerships?|vertrieb/i],
    ['marketing', /marketing|growth|brand|content|\bseo\b|communications|demand gen/i],
    ['product', /product (manager|owner|lead|designer)|head of product|designer|\bux\b/i],
    ['customer', /customer|support|success|implementation|onboarding/i],
    ['finance', /finance|financial|accountant|accounting|controller|payroll|\btax\b|treasury/i],
    ['people', /recruit|talent|people (ops|operations|partner)|human resources|\bhr\b/i],
    ['legal', /legal|counsel|compliance|privacy|regulatory/i],
    ['security', /security|infosec|\bsoc\b/i],
    ['operations', /operations|logistics|supply chain|warehouse|procurement|facilities|office manager/i],
];
// "Account Executive, AI Sales" is sales: these titles are judged before the general list.
const FIRST = [['sales', /account (executive|manager|director)|\bsales\b|\b[sb]dr\b|business development/i], ['security', /security engineer|security analyst/i], ['data', /data (engineer|scientist|analyst)|machine learning/i]];
export const team = (j) => (FIRST.find(([, r]) => r.test(j.title)) ?? TEAMS.find(([, r]) => r.test(j.title)) ?? TEAMS.find(([, r]) => r.test(j.department ?? '')) ?? ['other'])[0];
export const isLeader = (t) => /\b(chief|c[eftomprs]o|vp|svp|evp|vice president|head of|(?<!(art|creative|funeral) )director)\b/i.test(t) && !/assistant to|executive assistant|chief of staff/i.test(t);

const count = (a) => a.reduce((o, x) => ({ ...o, [x]: (o[x] ?? 0) + 1 }), {});
const days = (d, today) => Math.round((Date.parse(today) - Date.parse(d)) / 864e5);

/** old: snapshot of the last run or null. Never called when the board could not be read. */
export function analyse(jobs, old, today, keywords = []) {
    const tagged = [...new Map(jobs.map((j) => [j.id, { ...j, team: team(j) }])).values()];
    const known = old ? new Map(old.jobs) : null;
    const added = known ? tagged.filter((j) => !known.has(j.id)) : [];
    const ids = new Set(tagged.map((j) => j.id));
    const closed = known ? [...known].filter(([id]) => !ids.has(id)).map(([, title]) => title) : [];
    const dated = tagged.filter((j) => j.postedAt || j.postedOver30DaysAgo);
    const recent = dated.filter((j) => j.postedAt && days(j.postedAt, today) <= 30);
    const byTeam = count(tagged.map((j) => j.team));
    const kw = keywords.map((k) => k.toLowerCase().trim()).filter(Boolean);
    const matches = tagged.filter((j) => kw.some((k) => `${j.title} ${j.department ?? ''}`.toLowerCase().includes(k)));
    const signals = [];
    const pool = known ? added : recent;
    if (pool.some((j) => isLeader(j.title))) signals.push('LEADERSHIP_HIRE');
    if (known) {
        for (const t of new Set(added.map((j) => j.team))) if (t !== 'other' && !(old.teams ?? {})[t]) signals.push(`FIRST_OPEN_ROLE_${t.toUpperCase()}`);
        if (known.size >= 5 && tagged.length >= known.size * 1.25) signals.push('OPEN_ROLES_UP');
        if (known.size >= 5 && tagged.length <= known.size * 0.75) signals.push('OPEN_ROLES_DOWN');
        if (known.size && !tagged.length) signals.push('HIRING_STOPPED');
        if (!known.size && tagged.length) signals.push('HIRING_STARTED');
    }
    if (kw.length && (known ? matches.some((j) => !known.has(j.id)) : matches.length)) signals.push('KEYWORD_MATCH');
    return {
        openRoles: tagged.length, postedLast30Days: dated.length ? recent.length : null, rolesByTeam: byTeam, signals,
        newRoles: added, closedRoles: closed, keywordMatches: matches, previousCheck: old?.date ?? null, all: tagged,
        changed: !old || added.length > 0 || closed.length > 0,
        snapshot: { date: today, jobs: tagged.map((j) => [j.id, j.title]), teams: byTeam },
    };
}
