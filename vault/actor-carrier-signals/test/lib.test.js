import test from 'node:test'; import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { CARGO_TYPES, chunk, coverage, currentPolicy, docket, dot, iso, isCovered, num, passes, renewalDays, states, stillTrue, toLead, places, pageStatus, mayPass, changed, names, period } from '../src/lib.js';
const pol = (policy_no, effective_date, max_cov_amount = '750', x = {}) => ({ ins_form_code: 'BMC-91X', policy_no, effective_date, max_cov_amount, ...x }); const T = '20261230';
test('small helpers', () => {
    assert.equal(iso('20260102'), '2026-01-02'); assert.equal(iso(undefined), null); assert.equal(dot('00123'), '123'); assert.equal(docket('mc-12'), 'MC12'); assert.deepEqual(chunk([1, 2, 3], 2), [[1, 2], [3]]); assert.equal(num(''), null); assert.equal(num('0'), 0); assert.equal(num('x'), null);
});
test('renewal days cross the year and include Feb 29', () => {
    const m = renewalDays(new Date('2026-12-30T00:00:00Z'), 1, 3); assert.deepEqual([...m], [['1231', '20261231'], ['0101', '20270101'], ['0102', '20270102']]);
    assert.equal(renewalDays(new Date('2027-02-27T00:00:00Z'), 0, 2).get('0229'), '20270228'); assert.equal(renewalDays(new Date('2028-02-27T00:00:00Z'), 0, 2).get('0229'), '20280229');
});
test('current policy: newest in force, cancelled and future ones out', () => {
    assert.equal(currentPolicy([pol('A', '20250101'), pol('B', '20260101')], T).policy_no, 'B');
    const cancel = { ins_form_code: 'BMC-35', policy_no: 'B', effective_date: '20260601' };
    assert.equal(currentPolicy([pol('A', '20250101'), pol('B', '20260101'), cancel], T).policy_no, 'A'); assert.equal(currentPolicy([pol('B', '20260101'), cancel, pol('B', '20260701')], T).effective_date, '20260701');
    assert.equal(currentPolicy([pol('C', '20270101')], T), null); assert.equal(currentPolicy([pol('B', '20260101'), { ...cancel, effective_date: '20270101' }], T).policy_no, 'B');
});
test('coverage adds the largest primary and excess', () => {
    const r = [pol('A', '20260101', '750'), pol('B', '20260101', '1000'), pol('E', '20260101', '4000', { ins_class_code: 'E' })];
    assert.equal(coverage(r, T), 5000); assert.ok(isCovered(r, 5000, T)); assert.ok(!isCovered(r, 5001, T)); assert.ok(!isCovered([], 0, T));
});
test('filters and status now', () => {
    const l = { state: 'TX', powerUnits: 5, email: 'a', phone: null, authorityType: 'Enterprise Motor Carrier of Property' };
    assert.ok(passes(l, {})); assert.ok(passes(l, { states: ['TX'], minPowerUnits: 5, maxPowerUnits: 5, requireEmail: true, authorityTypes: ['motor carrier'] }));
    for (const f of [{ states: ['CA'] }, { minPowerUnits: 6 }, { maxPowerUnits: 4 }, { requirePhone: true }, { authorityTypes: ['broker'] }]) assert.ok(!passes(l, f), JSON.stringify(f));
    assert.ok(!passes({ ...l, powerUnits: null }, { maxPowerUnits: 9 }));
    const ev = { docket_number: 'MC-1', op_auth_type: 'X' }; const c = { docket_number: 'MC1', op_auth_type: 'X', op_auth_status: 'Active' }; assert.ok(stillTrue(ev, [c], 'Active')); assert.ok(!stillTrue(ev, [c], 'Inactive'));
});
test('filters on drivers, cargo, operation and hazmat', () => {
    const l = { drivers: 4, cargo: ['Meat', 'Produce'], operation: 'Interstate', hazmat: false };
    for (const f of [{ minDrivers: 4, maxDrivers: 4 }, { cargoTypes: ['Meat', 'Chemicals'] }, { cargoTypes: [] }, { operations: ['Interstate'] }, { hazmatOnly: false }]) assert.ok(passes(l, f), JSON.stringify(f));
    for (const f of [{ minDrivers: 5 }, { maxDrivers: 3 }, { cargoTypes: ['Chemicals'] }, { operations: ['Intrastate'] }, { hazmatOnly: true }]) assert.ok(!passes(l, f), JSON.stringify(f));
    const none = toLead('new_authority', { usdot_number: '1' }, null, null, null, null, T); assert.ok(passes(none, {})); assert.ok(!passes(none, { operations: ['Interstate'] })); assert.ok(!passes(none, { minDrivers: 1 })); assert.equal(toLead('new_authority', { usdot_number: '1' }, null, { carrier_operation: 'C' }, null, null, T).operation, 'Intrastate');
    const s = JSON.parse(readFileSync(new URL('../.actor/input_schema.json', import.meta.url))).properties; assert.deepEqual(s.cargoTypes.items.enum, CARGO_TYPES);
});
test('lead row', () => {
    const l = toLead('new_authority', { usdot_number: '0012', docket_number: 'MC-9', status_change_date: '20261229', reason: 'Granted' }, null, { email_address: 'A@B.COM', crgo_meat: 'X', power_units: '3', hm_ind: 'N' }, null, null, T);
    assert.equal(l.usdotNumber, '12'); assert.equal(l.docketNumber, 'MC9'); assert.equal(l.email, 'a@b.com'); assert.deepEqual(l.cargo, ['Meat']); assert.equal(l.powerUnits, 3); assert.equal(l.hazmat, false); assert.equal(l.signalDate, '2026-12-29'); assert.equal(l.insurer, null);
});
test('states by code, name and pasted list', () => {
    assert.deepEqual(states(['tx', 'New  York', 'CA, ohio', 'NC SC', 'West Virginia', 'TX']), { ok: ['TX', 'NY', 'CA', 'OH', 'NC', 'SC', 'WV'], bad: [] });
    assert.deepEqual(states(['Texs']).bad, ['TEXS']); assert.deepEqual(states(undefined), { ok: [], bad: [] });
});
test('places', () => {
    assert.deepEqual(places(['Dallas', 'Dallas, tx', '750', '75201-1234', '750, 751', ' ']), [{ city: 'DALLAS' }, { city: 'DALLAS', state: 'TX' }, { zip: '750' }, { zip: '75201' }, { zip: '750' }, { zip: '751' }]);
    const ok = (city, state, zip, p) => passes({ city, state, zip }, { places: places([p]) });
    assert.ok(ok('DALLAS', 'TX', '75201', 'dallas')); assert.ok(!ok('DALLAS', 'GA', '30132', 'Dallas, Texas')); assert.ok(ok('ST. LOUIS', 'MO', '63101', 'Saint Louis')); assert.ok(ok('FT WORTH', 'TX', '1', 'Fort Worth, TX'));
    assert.ok(ok('X', 'TX', '75012-3', '750')); assert.ok(!ok('X', 'TX', '17501', '750')); assert.ok(!ok(null, null, null, '750')); assert.ok(!ok(null, null, null, 'Dallas')); assert.ok(passes({}, { places: [] }));
});
test('census first: only sure misses are dropped', () => {
    const e = { usdot_number: '1' }; const c = { phy_state: 'TX', phy_city: 'DALLAS', phy_zip: '75201', power_units: '3' };
    assert.ok(mayPass(e, c, { states: ['TX'], places: places(['Dallas']), requirePhone: true, authorityTypes: ['broker'] }));
    assert.ok(!mayPass(e, c, { states: ['CA'] })); assert.ok(!mayPass(e, c, { places: places(['Houston']) })); assert.ok(!mayPass(e, c, { minPowerUnits: 4 })); assert.ok(!mayPass(e, c, { requireEmail: true }));
    // The address can still come from the carrier table; the fleet cannot.
    assert.ok(mayPass(e, undefined, { states: ['CA'], places: places(['606']) })); assert.ok(!mayPass(e, undefined, { minPowerUnits: 1 }));
});
test('signal window', () => {
    const n = new Date('2026-12-30T07:00:00Z');
    assert.equal(changed(n, 7, 0), "status_change_date>='20261223'");
    assert.equal(changed(n, 60, 30), "status_change_date>='20261031' AND status_change_date<'20261201'");
});
test('fixed dates', () => {
    const n = new Date('2026-12-30T07:00:00Z');
    assert.deepEqual(period(n, {}), { back: 7, min: 0 }); assert.deepEqual(period(n, { daysBack: 60, minDaysAgo: 30 }), { back: 60, min: 30 });
    const p = period(n, { fromDate: '2026-12-01', toDate: '2026-12-15', daysBack: 3 }); assert.deepEqual(p, { back: 29, min: 15 });
    assert.equal(changed(n, p.back, p.min), "status_change_date>='20261201' AND status_change_date<'20261216'");
    assert.deepEqual(period(n, { fromDate: '2026-12-30' }), { back: 0, min: 0 }); assert.deepEqual(period(n, { fromDate: '2026-12-01', toDate: '2027-01-09' }), { back: 29, min: 0 });
    for (const x of [{ fromDate: '12/01/2026' }, { fromDate: '2026-02-30' }, { toDate: '2026-12-01' }, { fromDate: '2027-01-02' }, { fromDate: '2026-12-10', toDate: '2026-12-01' }, { daysBack: 3, minDaysAgo: 5 }]) assert.ok(period(n, x).error, JSON.stringify(x));
});
test('company name words', () => {
    const ok = (legalName, dbaName, ...w) => passes({ legalName, dbaName }, { names: names(w) });
    assert.ok(ok('ABC TRUCKING LLC', null, 'truck')); assert.ok(ok('X LLC', "JOE'S HOT-SHOT", 'joes hot shot')); assert.ok(ok('A', null)); assert.ok(ok('BIG ST LOUIS CO', null, 'st louis')); assert.ok(ok('B', 'MOVERS', 'x', 'mover'));
    assert.ok(!ok('REMOVALS INC', null, 'mov')); assert.ok(!ok(null, null, 'a')); assert.ok(!ok('RED', 'CAR', 'red car'));
});
test('inactive USDOT numbers', () => {
    const e = { usdot_number: '1' };
    assert.ok(!mayPass(e, { status_code: 'I' }, {})); assert.ok(mayPass(e, { status_code: 'I' }, { includeInactive: true })); assert.ok(mayPass(e, { status_code: 'A' }, {})); assert.ok(mayPass(e, undefined, {}));
    const cell = (s) => `<li><b>INACTIVE</b>: help</li><TH><A class="querylabel" href="x">USDOT Status:</A></TH>\n <TD class="queryfield" valign=top>\n <!--ACTIVE-->  ${s}\n&nbsp;</TD><TH>`;
    assert.equal(pageStatus(cell('ACTIVE')), 'Active'); assert.equal(pageStatus(cell('INACTIVE')), 'Inactive'); assert.equal(pageStatus(cell('OUT-OF-SERVICE')), 'Out of service');
    assert.equal(pageStatus('<title>SAFER Web - Company Snapshot RECORD INACTIVE</title>'), 'Inactive'); assert.equal(pageStatus('RECORD NOT FOUND'), null); assert.equal(pageStatus(''), null);
});
