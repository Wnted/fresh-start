import test from 'node:test'; import assert from 'node:assert/strict';
import { chunk, coverage, currentPolicy, docket, dot, iso, isCovered, num, passes, renewalDays, states, stillTrue, toLead } from '../src/lib.js';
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
test('lead row', () => {
    const l = toLead('new_authority', { usdot_number: '0012', docket_number: 'MC-9', status_change_date: '20261229', reason: 'Granted' }, null, { email_address: 'A@B.COM', crgo_meat: 'X', power_units: '3', hm_ind: 'N' }, null, null, T);
    assert.equal(l.usdotNumber, '12'); assert.equal(l.docketNumber, 'MC9'); assert.equal(l.email, 'a@b.com'); assert.deepEqual(l.cargo, ['Meat']); assert.equal(l.powerUnits, 3); assert.equal(l.hazmat, false); assert.equal(l.signalDate, '2026-12-29'); assert.equal(l.insurer, null);
});
test('states by code, name and pasted list', () => {
    assert.deepEqual(states(['tx', 'New  York', 'CA, ohio', 'NC SC', 'West Virginia', 'TX']), { ok: ['TX', 'NY', 'CA', 'OH', 'NC', 'SC', 'WV'], bad: [] });
    assert.deepEqual(states(['Texs']).bad, ['TEXS']); assert.deepEqual(states(undefined), { ok: [], bad: [] });
});
