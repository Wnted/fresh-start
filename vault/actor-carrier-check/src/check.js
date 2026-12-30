import { dot, docket, num, iso, currentPolicy, coverage, cargoOf } from './lib.js';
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
const REQ = (c) => num(c.min_cov_amount) ?? 0;
export function report(input, d, carriers, census, ins, today) {
    const c = census ?? {}; const active = carriers.filter((x) => x.op_auth_status === 'Active');
    const hauls = active.filter((x) => /Motor Carrier/i.test(x.op_auth_type ?? ''));
    const required = Math.max(0, ...(hauls.length ? hauls : carriers).map(REQ));
    const policy = currentPolicy(ins, today); const total = coverage(ins, today); const covered = total > 0 && total >= required;
    const next = policy && ins.filter((x) => x.ins_form_code === 'BMC-35' && x.policy_no === policy.policy_no && x.effective_date > today).map((x) => x.effective_date).sort()[0];
    const flags = [];
    if (c.status_code === 'I') flags.push('USDOT_INACTIVE');
    if (carriers.length && !active.length) flags.push('NO_ACTIVE_AUTHORITY');
    if (!carriers.length) flags.push('NO_AUTHORITY_ON_FILE');
    if (hauls.length && !covered) flags.push('LIABILITY_BELOW_MINIMUM_OR_MISSING');
    if (next) flags.push('CANCELLATION_SCHEDULED');
    if (c.safety_rating === 'U') flags.push('SAFETY_UNSATISFACTORY');
    if (c.safety_rating === 'C') flags.push('SAFETY_CONDITIONAL');
    const a = active[0] ?? carriers[0] ?? {};
    return {
        input, found: true, usdotNumber: d, legalName: c.legal_name ?? a.legal_name ?? null, dbaName: c.dba_name ?? a.dba_name ?? null,
        flags, usdotStatus: { A: 'Active', I: 'Inactive', P: 'Pending' }[c.status_code] ?? null,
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
