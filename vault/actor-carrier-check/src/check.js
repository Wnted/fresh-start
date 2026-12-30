import { dot, docket, num, iso, currentPolicy, coverage, cargoOf, states } from './lib.js';
/** "USDOT 123", "123" -> dot; "MC-123", "FF123", "MX123" -> docket; anything else -> null. */
export function parseId(raw) {
    const t = String(raw ?? '').trim().toUpperCase().replace(/(\d)\.0+$/, '$1'); // Excel writes 2217388.0
    if (/\d\D+\d/.test(t)) return null; // two numbers in one line must never become a third one
    const s = t.replace(/[\s#:.-]/g, '');
    let m = s.match(/^(?:US)?(?:DOT)?0*(\d{1,9})$/); if (m) return { dot: m[1] };
    m = s.match(/^(MC|FF|MX)0*(\d{1,10})$/); return m ? { docket: m[1] + m[2] } : null;
}
/** Pasted lists: "123, MC456; 789" -> three numbers. 1,234,567 stays one text, because it can not be told what is meant. */
export const split = (s) => (/^\D*\d{1,3}(,\d{3})+$/.test(s.trim()) ? [s] : s.split(/[,;|\/\n\t]+/)).map((x) => x.trim()).filter(Boolean);
/** "Swift Transportation, AZ" -> { name, state }. Only a two-letter code or full state name after the last comma counts, so "Smith, Inc" stays a name. */
export function parseName(raw) {
    const text = String(raw ?? '').trim(); const m = text.match(/^(.*\S)\s*,\s*([A-Za-z .]+)$/);
    const st = m && !/^(co|inc|llc|ltd|lp|corp)\.?$/i.test(m[2].trim()) ? states([m[2]]) : null;
    return st?.ok.length === 1 && !st.bad.length ? { text, name: m[1], state: st.ok[0] } : { text, name: text, state: null };
}
const words = (s) => String(s ?? '').toUpperCase().replace(/['’.]/g, '').split(/[^A-Z0-9]+/).filter((w) => w && w !== 'AND');
const ENDS = new Set(['INC', 'LLC', 'LTD', 'CORP', 'CO', 'LP', 'LLP', 'INCORPORATED', 'CORPORATION', 'COMPANY', 'LIMITED', 'LC', 'PLLC']);
/** Words that make up the name, without "Inc", "LLC" and the like at the end. */
export const core = (s) => { const w = words(s); while (w.length > 1 && ENDS.has(w.at(-1))) w.pop(); return w; };
/** SQL patterns. FMCSA writes "J B HUNT" or "J.B. HUNT", so short words may be split; the exact comparison is done in rank(). */
export const pattern = (name) => `${core(String(name).replace(/['’]/g, ' ')).map((w) => (w.length < 4 ? [...w].join('%') : w)).join('%')}%`;
/** Best matches first: same name, then names that begin with it; active and larger carriers before others. */
export function rank(name, rows) {
    const want = core(name).join('');
    const kind = (r) => { let k = 0; for (const n of [r.legal_name, r.dba_name]) { const w = core(n); if (!w.length) continue; if (w.join('') === want) k = 2; else { let s = ''; for (const x of words(n)) { s += x; if (s === want) k = Math.max(k, 1); } } } return k; };
    return rows.map((r) => ({ r, k: kind(r) })).filter((x) => x.k)
        .sort((a, b) => b.k - a.k || (b.r.status_code === 'A') - (a.r.status_code === 'A') || (num(b.r.power_units) ?? 0) - (num(a.r.power_units) ?? 0) || Number(a.r.dot_number) - Number(b.r.dot_number))
        .map((x) => ({ dot: dot(x.r.dot_number), nameMatch: x.k === 2 ? 'exact' : 'starts with' }));
}
const DOTS = ['usdotnumber', 'usdot', 'dotnumber', 'dot', 'usdotno', 'dotno']; const MCS = ['mcnumber', 'mc', 'docketnumber', 'docket', 'mcno', 'mcmxffnumber', 'mcmxffnumbers'];
/** A row of another dataset -> "123" or "MC456", or null. A USDOT number is preferred, because an MC number can move to another carrier. */
export function fromRow(row) {
    const f = new Map(Object.entries(row ?? {}).map(([k, v]) => [k.toLowerCase().replace(/[^a-z]/g, ''), v]));
    const get = (keys) => keys.map((k) => f.get(k)).filter((v) => ['string', 'number'].includes(typeof v)).map((v) => String(v).trim());
    for (const v of get(DOTS)) if (parseId(v)?.dot) return v;
    for (const v of get(MCS)) { const id = parseId(v); if (id?.docket) return v; if (id) return `MC${id.dot}`; }
    return null;
}
const REQ = (c) => num(c.min_cov_amount) ?? 0;
/** `live`: status on FMCSA's own company page, which is days ahead of the census. `before`: status of the last check, used when the page does not answer, so that no false change is reported. */
export function report(input, d, carriers, census, ins, today, live = null, before = null) {
    const usdotStatus = live ?? before ?? { A: 'Active', I: 'Inactive', P: 'Pending' }[census?.status_code] ?? null;
    const c = census ?? {}; const active = carriers.filter((x) => x.op_auth_status === 'Active');
    const hauls = active.filter((x) => /Motor Carrier/i.test(x.op_auth_type ?? ''));
    const required = Math.max(0, ...(hauls.length ? hauls : carriers).map(REQ));
    const policy = currentPolicy(ins, today); const total = coverage(ins, today); const covered = total > 0 && total >= required;
    const next = policy && ins.filter((x) => x.ins_form_code === 'BMC-35' && x.policy_no === policy.policy_no && x.effective_date > today).map((x) => x.effective_date).sort()[0];
    const flags = [];
    if (usdotStatus === 'Inactive') flags.push('USDOT_INACTIVE');
    if (usdotStatus === 'Out of service') flags.push('OUT_OF_SERVICE');
    if (carriers.length && !active.length) flags.push('NO_ACTIVE_AUTHORITY');
    if (!carriers.length) flags.push('NO_AUTHORITY_ON_FILE');
    if (hauls.length && !covered) flags.push('LIABILITY_BELOW_MINIMUM_OR_MISSING');
    if (next) flags.push('CANCELLATION_SCHEDULED');
    if (c.safety_rating === 'U') flags.push('SAFETY_UNSATISFACTORY');
    if (c.safety_rating === 'C') flags.push('SAFETY_CONDITIONAL');
    const a = active[0] ?? carriers[0] ?? {};
    return {
        input, found: true, usdotNumber: d, legalName: c.legal_name ?? a.legal_name ?? null, dbaName: c.dba_name ?? a.dba_name ?? null,
        flags, usdotStatus, usdotStatusFrom: live ? 'FMCSA company page' : before ? 'last check' : usdotStatus ? 'census, can be some days old' : null,
        authorities: carriers.map((x) => ({ docketNumber: docket(x.docket_number) || null, type: x.op_auth_type ?? null, status: x.op_auth_status ?? null }))
            .sort((x, y) => JSON.stringify(x).localeCompare(JSON.stringify(y))),
        insurer: policy?.insurance_company_name ?? null, policyNumber: policy?.policy_no ?? null, policyEffective: iso(policy?.effective_date),
        liabilityLimitUsd: total || null, requiredLiabilityUsd: required || null, meetsMinimumLiability: carriers.length ? covered : null, cancellationEffective: iso(next),
        safetyRating: { S: 'Satisfactory', C: 'Conditional', U: 'Unsatisfactory' }[c.safety_rating] ?? null, safetyRatingDate: iso(c.safety_rating_date),
        powerUnits: num(c.power_units), drivers: num(c.total_drivers), cargo: cargoOf(c), usdotRegistered: iso(c.add_date), lastMcs150: iso(c.mcs150_date),
        contactName: c.company_officer_1 ?? null, phone: c.phone ?? a.bus_telno ?? null, email: c.email_address?.toLowerCase() ?? null,
        street: c.phy_street ?? null, city: c.phy_city ?? null, state: c.phy_state ?? null, zip: c.phy_zip ?? null, checkedAt: iso(today),
    };
}
const WATCH = ['legalName', 'flags', 'usdotStatus', 'authorities', 'insurer', 'policyNumber', 'liabilityLimitUsd', 'cancellationEffective', 'safetyRating', 'phone', 'email', 'street'];
export const snapshot = (r) => Object.fromEntries(WATCH.map((k) => [k, r[k] ?? null]));
export const diff = (old, r) => (old ? WATCH.filter((k) => JSON.stringify(old[k] ?? null) !== JSON.stringify(r[k] ?? null)).map((k) => ({ field: k, before: old[k] ?? null, after: r[k] ?? null })) : []);
