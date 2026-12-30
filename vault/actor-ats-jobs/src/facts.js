// What a job says about level, years of experience, kind of employment and work arrangement. Null when it is not said: nothing is guessed from the company or pay.
import { plain } from './match.js';

const LEVEL = [ // first fit wins
    ['Internship', /\b(intern|interns|internship|praktikum|praktikant\w*|werkstudent\w*|working student|stagiaire?|stage|co-?op|becari[oa]|apprentice\w*|ausbildung|azubi|duales studium)\b/],
    ['Executive', /\b(chief (?!of staff)[a-z]+( [a-z]+)? officer|(c[etfomi]o|cpo|cro|ciso)(?! (support|consultant|office|advisory|services))|(?<!(assistant|associate) )vice president|[se]?vp|president|managing director|geschaftsfuhrer\w*)\b/],
    ['Director', /\b(director|head of|bereichsleiter\w*|directeur|directrice)\b/],
    ['Manager', /\b(?<!(account|product|project|program|programme|success|community|office|content|campaign|partner|partnerships|relationship|case|category|brand|marketing|growth|social media|property|delivery|projekt|produkt|event|events|client|territory|channel|alliance|alliances|development|enablement|compensation|risk|change|release|portfolio|proposal|vendor|contract|contracts|grants|asset|data|customer|solution|solutions|scrum|commodity|sourcing|media|crm|seo|ppc|key account) )(manager|supervisor|teamleiter\w*|team lead|team leader|foreman)\b/],
    ['Lead', /\b(lead|principal|staff (?!accountant|nurse|assistant|attorney|writer|pharmacist|physician|therapist|auditor)[a-z]+|distinguished)\b/],
    ['Senior', /\b(senior|sr|expert|iii|iv)\b/],
    ['Entry', /\b(junior|jr|entry[ -]level|graduate|trainee|new grad|berufseinsteiger\w*|absolvent\w*)\b/],
    ['Mid', /\b(mid[ -]?level|intermediate|ii)\b/],
];
export const LEVELS = ['Internship', 'Entry', 'Mid', 'Senior', 'Lead', 'Manager', 'Director', 'Executive'];
const YEAR = '(?:years?|yrs?|jahren?|jaar|ans|anos)';
const NUM = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10 };
const N = `(\\d{1,2}|${Object.keys(NUM).join('|')})`;
const YEARS = new RegExp(`\\b${N}(?:\\s*\\(\\d{1,2}\\))?\\s*(?:\\+|plus)?\\s*(?:(?:-|–|—|to|bis|a|tot)\\s*${N}\\s*\\+?\\s*)?(?:or more |full )?${YEAR}\\b['’]?([^.\\n;]{0,90})`, 'g');
/** Fewest years of experience asked for. The first number that is about the applicant's experience, not the company's age. */
export function yearsIn(description) {
    const t = plain(description);
    for (const m of t.matchAll(YEARS)) {
        const lead = t.slice(Math.max(0, m.index - 50), m.index).split(/[.\n;]/).pop();
        // "- 5+ years in procurement": a line of the requirements that starts with the number, or "you have 5+ years managing".
        const line = /(^|\n)\s*[-•*·]?\s*$/.test(t.slice(Math.max(0, m.index - 12), m.index)) || /\b(have|need|bring|minimum|at least|require\w*)( of)? $/.test(lead);
        if (!(line && /^\s*(in|as|managing|leading|building|working|selling|running|designing|developing|owning|of [a-z]+ing)\b/.test(m[3])) && !/experien|erfahrung|ervaring|experience|background|track record|working (in|with|as|on)|in (a |an )?(similar|related)/.test(m[3])
            && !/(experience|erfahrung|ervaring)\W+(of |von |de |:|at least |minimum |mindestens )*$/.test(lead)) continue;
        if (/\b(we have|we've|with over|our|wir|unsere?|company|firm|founded|combined|collective|history|last|past|next|within|age|aged)\b/.test(lead) || /^\s*(old|ago|of age|of (combined|collective))/.test(m[3])) continue;
        const n = NUM[m[1]] ?? Number(m[1]);
        if (n <= 20) return n;
    }
    return null;
}
/** Level from the title, otherwise from the years asked for. */
export function levelOf(title, years = null) {
    const t = plain(title).replace(/[.,/()|–—:]/g, ' ').replace(/\s+/g, ' ');
    const hit = LEVEL.find(([, r]) => r.test(t));
    if (hit) return hit[0];
    return years === null ? null : years < 2 ? 'Entry' : years < 5 ? 'Mid' : 'Senior';
}
const KIND = [
    ['Internship', /\b(intern|internship|praktik\w*|werkstudent\w*|working student|stage|stagiaire?|co-?op|trainee\w*|apprentice\w*)\b/],
    ['Contract', /\b(contract|contractor|freelance\w*|freie mitarbeit|fixed[ -]term|zzp|1099)\b/],
    ['Temporary', /\b(temporary|temp|seasonal|befristet\w*|saison\w*)\b/],
    ['Part-time', /\b(part[ -]?time|teilzeit|deeltijd|temps partiel|tiempo parcial|parttime)\b/],
    ['Full-time', /\b(full[ -]?time|vollzeit|voltijd|temps plein|tiempo completo|fulltime|cdi|permanent|regular)\b/],
];
export const KINDS = ['Full-time', 'Part-time', 'Contract', 'Temporary', 'Internship'];
/** All kinds of employment named in a short label such as "Full-time or part-time". */
export const kindsIn = (label) => { const t = plain(label); return KIND.filter(([, r]) => r.test(t)).map(([k]) => k); };
/** Kind of employment for boards that do not say it: the title, or full/part time when the text names only one of them. */
export function kindOf(title, description) {
    const k = kindsIn(title).filter((x) => x !== 'Temporary' || /temporary|seasonal/i.test(title));
    if (k.length && !/\b(contracts?) (manager|administrator|specialist|analyst|negotiator|counsel|attorney|lead|director)|\bcontracts\b|regular/i.test(title)) return k[0];
    const t = plain(description); const full = /\b(full[ -]time|vollzeit|temps plein)\b/.test(t); const part = /\b(part[ -]time|teilzeit|temps partiel)\b/.test(t);
    return full !== part ? (full ? 'Full-time' : 'Part-time') : null;
}
/** Work arrangement for boards that do not say it. Only plain statements about this job count. */
export function arrangementOf(description) {
    const t = plain(description);
    const hybrid = /\b(this (is a|role is|position is)( a)? (\w+ )?hybrid|(?<!\bor )hybrid (role|position|work schedule|working|schedule|model)(?! may)|\b[1-4]\+? (days?|x) (a|per|each) week (in|at|from) (the|our)[^.\n]{0,25}office|\b[1-4]\+? days? in[- ](the )?office)\b/.test(t);
    const remote = /\b(this (is a|role is|position is)( a)? (fully |100% )?remote|(fully|100%) remote (role|position|job)|(?<!\bor )remote (role|position)(?! may))\b/.test(t);
    const site = /\b(this (is an|role is|position is)( an)? (fully )?(on-?site|in[- ](person|office))|(on-?site|in-person|in-office) (role|position)|5 days (a|per) week (in|at) (the|our))\b/.test(t);
    return hybrid + remote + site === 1 ? (hybrid ? 'Hybrid' : remote ? 'Remote' : 'On-site') : null;
}
/** Adds level, years, kind and arrangement to what a job's text gives. */
export function enrich(job, extra) {
    const d = extra.description ?? ''; const years = yearsIn(d);
    const w = extra.workplaceType ?? job.workplaceType ?? arrangementOf(d);
    return { ...extra, workplaceType: w, remote: w === 'Remote', employmentType: extra.employmentType ?? job.employmentType ?? kindOf(job.title, d), seniority: levelOf(job.title, years), yearsOfExperience: years };
}
