// Pure helpers and signal definitions. All dates are YYYYMMDD strings.
export const T = { hist: 'yu5v-wbh6', carrier: 'inys-ebih', insur: 'c5y8-a4uz', census: 'az4n-8mr2' };
export const ymd = (d) => d.toISOString().slice(0, 10).replaceAll('-', '');
export const addDays = (d, n) => new Date(d.getTime() + n * 864e5);
export const iso = (s) => (/^\d{8}/.test(s ?? '') ? `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6, 8)}` : null);
export const dot = (s) => String(s ?? '').replace(/^0+/, '');
export const docket = (s) => String(s ?? '').replaceAll('-', '').toUpperCase();
/** SOQL for "changed between `back` and `min` days ago", both days included. */
export const changed = (now, back, min) => `status_change_date>='${ymd(addDays(now, -back))}'${min > 0 ? ` AND status_change_date<'${ymd(addDays(now, 1 - min))}'` : ''}`;
/** Exact dates win over "days back": gives { back, min } in days before today, or { error }. */
export function period(now, { fromDate, toDate, daysBack = 7, minDaysAgo = 0 }) {
    const ago = (s) => { const d = new Date(`${s}T00:00:00Z`); return /^\d{4}-\d\d-\d\d$/.test(s) && !Number.isNaN(+d) && ymd(d) === s.replaceAll('-', '') ? Math.floor(now / 864e5) - d / 864e5 : null; };
    const from = fromDate?.trim(); const to = toDate?.trim();
    for (const s of [from, to]) if (s && ago(s) === null) return { error: `Not a date: ${s}. Write it like 2026-12-01.` };
    if (to && !from) return { error: 'With "To date", also fill in "From date".' };
    if (from && ago(from) < 0) return { error: '"From date" is in the future.' };
    const back = from ? ago(from) : daysBack; const min = from ? Math.max(0, to ? ago(to) : 0) : minDaysAgo;
    return min > back ? { error: from ? '"To date" is before "From date".' : 'minDaysAgo must not be greater than daysBack.' } : { back, min };
}
export const chunk = (a, n) => Array.from({ length: Math.ceil(a.length / n) }, (_, i) => a.slice(i * n, i * n + n));
export const num = (s) => (s === undefined || s === null || s === '' || Number.isNaN(Number(s)) ? null : Number(s));

export const AUTH_SIGNALS = {
    new_authority: { where: "reason='Granted' AND op_auth_status='Active'", status: 'Active' },
    pending_authority: { where: "reason='Initial Status' AND op_auth_status='Pending'", status: 'Pending' },
    insurance_suspended: { where: "op_auth_status='Inactive' AND reason like 'Involuntary Suspension%insurance%'", status: 'Inactive' },
};

const CARGO = { crgo_genfreight: 'General freight', crgo_household: 'Household goods', crgo_metalsheet: 'Metal: sheets, coils, rolls', crgo_motoveh: 'Motor vehicles', crgo_drivetow: 'Drive/tow away', crgo_logpole: 'Logs, poles, lumber', crgo_bldgmat: 'Building materials', crgo_mobilehome: 'Mobile homes', crgo_machlrg: 'Machinery, large objects', crgo_produce: 'Fresh produce', crgo_liqgas: 'Liquids/gases', crgo_intermodal: 'Intermodal containers', crgo_passengers: 'Passengers', crgo_oilfield: 'Oilfield equipment', crgo_livestock: 'Livestock', crgo_grainfeed: 'Grain, feed, hay', crgo_coalcoke: 'Coal/coke', crgo_meat: 'Meat', crgo_garbage: 'Garbage/refuse', crgo_usmail: 'US mail', crgo_chem: 'Chemicals', crgo_drybulk: 'Dry bulk', crgo_coldfood: 'Refrigerated food', crgo_beverages: 'Beverages', crgo_paperprod: 'Paper products', crgo_utility: 'Utilities', crgo_farmsupp: 'Farm supplies', crgo_construct: 'Construction', crgo_waterwell: 'Water well' };
export const CARGO_TYPES = Object.values(CARGO);
const OPERATION = { A: 'Interstate', B: 'Intrastate, hazmat', C: 'Intrastate' };
export const cargoOf = (c) => Object.entries(CARGO).filter(([k]) => c[k] === 'X').map(([, v]) => v);

/** Anniversaries falling in [today+from, today+to]: Map 'MMDD' -> 'YYYYMMDD'. Feb 29 policies renew on Feb 28 in common years. */
export function renewalDays(today, from, to) {
    const m = new Map();
    for (let i = from; i <= to; i++) {
        const s = ymd(addDays(today, i));
        m.set(s.slice(4), s);
        if (s.slice(4) === '0228' && ymd(addDays(today, i + 1)).slice(4) === '0301') m.set('0229', s);
    }
    return m;
}

const inForce = (rows, today) => rows.filter((r) => ['BMC-91', 'BMC-91X'].includes(r.ins_form_code) && r.effective_date <= today
    // A cancellation (BMC-35) ends a filing, unless the same policy was filed again with a later effective date.
    && !rows.some((x) => x.ins_form_code === 'BMC-35' && x.policy_no === r.policy_no && x.effective_date <= today && x.effective_date >= r.effective_date));

/** Newest primary liability policy in force. */
export const currentPolicy = (rows, today) => inForce(rows, today).filter((r) => r.ins_class_code !== 'E')
    .sort((a, b) => b.effective_date.localeCompare(a.effective_date))[0] ?? null;

/** Total liability on file: largest primary plus largest excess filing. */
export function coverage(rows, today) {
    const best = (k) => Math.max(0, ...inForce(rows, today).filter((r) => (r.ins_class_code === 'E') === k).map((r) => num(r.max_cov_amount) ?? 0));
    return best(false) + best(true);
}
/** True when liability on file meets the federal minimum: such a carrier has already bought cover. */
export const isCovered = (rows, required, today) => coverage(rows, today) > 0 && coverage(rows, today) >= (required ?? 0);

/** Status right now must still match the signal, so carriers reinstated since are not sold as suspended. */
export const stillTrue = (ev, carriers, want) => carriers.some((c) => docket(c.docket_number) === docket(ev.docket_number)
    && c.op_auth_type === ev.op_auth_type && c.op_auth_status === want);

const plain = (s) => String(s ?? '').toUpperCase().replace(/['’]/g, '').replace(/[^A-Z0-9]+/g, ' ').trim();
const flat = (s) => String(s ?? '').toUpperCase().replace(/[^A-Z0-9]+/g, ' ').trim().replace(/^(ST|SAINT) /, 'SAINT ').replace(/^(FT|FORT) /, 'FORT ');
/** "Dallas", "Dallas, TX" or the first digits of a ZIP code ("750") -> [{ city, state }, { zip }]. "750, 751" are two. */
export const places = (list) => (list ?? []).flatMap((s) => { const t = String(s ?? '').trim(); return /^[\d\s,;-]+$/.test(t) ? t.split(/[\s,;]+/).map((z) => z.replace(/-.*/, '')) : [t]; }).filter(Boolean).map((t) => {
    if (/^\d+$/.test(t)) return { zip: t.slice(0, 5) };
    const m = t.match(/^(.+?)\s*,\s*([^,]+)$/); const st = m && states([m[2]]);
    return st?.ok.length === 1 && !st.bad.length ? { city: flat(m[1]), state: st.ok[0] } : { city: flat(t) };
});
/** Words of a company name, compared from the start of a word: "truck" fits "ABC TRUCKING LLC". */
export const names = (list) => (list ?? []).map(plain).filter(Boolean);
const inPlace = (lead, p) => (p.zip ? String(lead.zip ?? '').startsWith(p.zip) : flat(lead.city) === p.city && (!p.state || lead.state === p.state));

export function passes(lead, f) {
    if (f.states?.length && !f.states.includes(lead.state)) return false;
    if (f.names?.length && !f.names.some((n) => ` ${plain(lead.legalName)} | ${plain(lead.dbaName)} `.includes(` ${n}`))) return false;
    if (f.places?.length && !f.places.some((p) => inPlace(lead, p))) return false;
    if (f.minPowerUnits != null && !(lead.powerUnits >= f.minPowerUnits)) return false;
    if (f.maxPowerUnits != null && !(lead.powerUnits != null && lead.powerUnits <= f.maxPowerUnits)) return false;
    if (f.minDrivers != null && !(lead.drivers >= f.minDrivers)) return false;
    if (f.maxDrivers != null && !(lead.drivers != null && lead.drivers <= f.maxDrivers)) return false;
    if (f.cargoTypes?.length && !f.cargoTypes.some((t) => lead.cargo.includes(t))) return false;
    if (f.hazmatOnly && !lead.hazmat) return false;
    if (f.operations?.length && !f.operations.includes(lead.operation)) return false;
    if (f.requireEmail && !lead.email) return false;
    if (f.requirePhone && !lead.phone) return false;
    if (f.authorityTypes?.length && !f.authorityTypes.some((t) => lead.authorityType?.toLowerCase().includes(t))) return false;
    return true;
}

const USDOT = { A: 'Active', I: 'Inactive', P: 'Pending' };
/** FMCSA's own company page is days ahead of the census. Gives 'Active', 'Inactive', 'Out of service' or null when the page says none of these. */
export function pageStatus(html) {
    if (/RECORD INACTIVE/i.test(html)) return 'Inactive';
    const cell = html.match(/>USDOT Status:[\s\S]*?<TD[^>]*>([\s\S]*?)<\/TD>/i)?.[1].replace(/<!--[\s\S]*?-->|<[^>]+>|&nbsp;/g, ' ').trim().toUpperCase() ?? '';
    return cell.startsWith('ACTIVE') ? 'Active' : cell.startsWith('INACTIVE') ? 'Inactive' : cell.startsWith('OUT') ? 'Out of service' : null;
}

export function toLead(signal, ev, carrier, census, policy, renews, today) {
    const c = census ?? {}; const a = carrier ?? {};
    return {
        signal, signalDate: iso(renews ?? ev.status_change_date), signalDetail: renews ? 'Estimated renewal: anniversary of the current liability policy' : ev.reason,
        usdotNumber: dot(ev.usdot_number), docketNumber: docket(ev.docket_number ?? a.docket_number) || null,
        legalName: a.legal_name ?? c.legal_name ?? null, dbaName: a.dba_name ?? c.dba_name ?? null,
        contactName: c.company_officer_1 ?? null, email: c.email_address?.toLowerCase() ?? null,
        phone: c.phone ?? a.bus_telno ?? null, cellPhone: c.cell_phone ?? null,
        street: c.phy_street ?? a.bus_street_po ?? null, city: c.phy_city ?? a.bus_city ?? null,
        state: c.phy_state ?? a.bus_state_code ?? null, zip: c.phy_zip ?? a.bus_zip_code ?? null,
        authorityType: ev.op_auth_type ?? a.op_auth_type ?? null, authorityStatus: a.op_auth_status ?? null, usdotStatus: USDOT[c.status_code] ?? null,
        powerUnits: num(c.power_units), drivers: num(c.total_drivers), cargo: cargoOf(c), hazmat: c.hm_ind ? c.hm_ind === 'Y' : null, operation: OPERATION[c.carrier_operation] ?? null,
        usdotRegistered: iso(c.add_date),
        insurer: policy?.insurance_company_name ?? null, policyNumber: policy?.policy_no ?? null,
        policyEffective: iso(policy?.effective_date), liabilityLimitUsd: num(policy?.max_cov_amount),
        requiredLiabilityUsd: num(a.min_cov_amount), retrievedAt: iso(today),
        source: `https://safer.fmcsa.dot.gov/query.asp?searchtype=ANY&query_type=queryCarrierSnapshot&query_param=USDOT&query_string=${dot(ev.usdot_number)}`,
    };
}

// Filters that need only the census. The address and phone can also come from the carrier table, so a missing one is not a no yet.
const CENSUS = ['states', 'places', 'minPowerUnits', 'maxPowerUnits', 'minDrivers', 'maxDrivers', 'cargoTypes', 'hazmatOnly', 'operations', 'requireEmail'];
/** False only when the census alone already rules this carrier out. */
export function mayPass(ev, census, f) {
    if (!f.includeInactive && census?.status_code === 'I') return false;
    const own = Object.fromEntries(CENSUS.map((k) => [k, f[k]]));
    const c = census ?? {};
    if (!c.phy_state) delete own.states;
    if (!c.phy_state || !c.phy_city || !c.phy_zip) delete own.places;
    return passes(toLead('', ev, null, census, null, null, null), own);
}

const STATES = { ALABAMA: 'AL', ALASKA: 'AK', ARIZONA: 'AZ', ARKANSAS: 'AR', CALIFORNIA: 'CA', COLORADO: 'CO', CONNECTICUT: 'CT', DELAWARE: 'DE', FLORIDA: 'FL', GEORGIA: 'GA', HAWAII: 'HI', IDAHO: 'ID', ILLINOIS: 'IL', INDIANA: 'IN', IOWA: 'IA', KANSAS: 'KS', KENTUCKY: 'KY', LOUISIANA: 'LA', MAINE: 'ME', MARYLAND: 'MD', MASSACHUSETTS: 'MA', MICHIGAN: 'MI', MINNESOTA: 'MN', MISSISSIPPI: 'MS', MISSOURI: 'MO', MONTANA: 'MT', NEBRASKA: 'NE', NEVADA: 'NV', 'NEW HAMPSHIRE': 'NH', 'NEW JERSEY': 'NJ', 'NEW MEXICO': 'NM', 'NEW YORK': 'NY', 'NORTH CAROLINA': 'NC', 'NORTH DAKOTA': 'ND', OHIO: 'OH', OKLAHOMA: 'OK', OREGON: 'OR', PENNSYLVANIA: 'PA', 'RHODE ISLAND': 'RI', 'SOUTH CAROLINA': 'SC', 'SOUTH DAKOTA': 'SD', TENNESSEE: 'TN', TEXAS: 'TX', UTAH: 'UT', VERMONT: 'VT', VIRGINIA: 'VA', WASHINGTON: 'WA', 'WEST VIRGINIA': 'WV', WISCONSIN: 'WI', WYOMING: 'WY', 'DISTRICT OF COLUMBIA': 'DC', 'PUERTO RICO': 'PR' };
/** "Texas", "tx, CA" -> ['TX', 'CA']. Unknown texts are given back apart, so the run can say so. */
export function states(list) {
    const all = [...new Set((list ?? []).flatMap((s) => String(s ?? '').toUpperCase().split(/[,;\n]+/)).map((s) => s.trim().replace(/\s+/g, ' ')).filter(Boolean).flatMap((s) => (/^[A-Z]{2}( [A-Z]{2})+$/.test(s) ? s.split(' ') : [STATES[s] ?? s])))];
    return { ok: all.filter((s) => /^[A-Z]{2}$/.test(s)), bad: all.filter((s) => !/^[A-Z]{2}$/.test(s)) };
}
