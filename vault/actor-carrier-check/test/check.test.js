import test from 'node:test'; import assert from 'node:assert/strict';
import { diff, split, parseId, report, snapshot } from '../src/check.js';
const T = '20261230'; const car = { op_auth_type: 'Motor Carrier of Property', op_auth_status: 'Active', docket_number: 'MC-1', min_cov_amount: '750' }; const ins = { ins_form_code: 'BMC-91X', policy_no: 'P', effective_date: '20260101', max_cov_amount: '1000' };
test('ids', () => { for (const [i, o] of [['USDOT 00123', { dot: '123' }], ['123', { dot: '123' }], ['mc-456', { docket: 'MC456' }], ['MC-045332', { docket: 'MC45332' }], ['FF 7', { docket: 'FF7' }], ['2217388.0', { dot: '2217388' }], ['U.S. DOT 12', { dot: '12' }], ['123 456', null], ['1.5', null], ['1,234', null], ['Acme', null], ['', null], [null, null]]) assert.deepEqual(parseId(i), o, String(i)); });
test('pasted lists', () => { assert.deepEqual(split('123, MC-456;789\n10 '), ['123', 'MC-456', '789', '10']); assert.deepEqual(split('MC 1 / DOT 2'), ['MC 1', 'DOT 2']); assert.deepEqual(split('1,234,567'), ['1,234,567']); assert.deepEqual(split(' , '), []); });
test('healthy carrier has no flags', () => { const r = report('1', '1', [car], { status_code: 'A', safety_rating: 'S' }, [ins], T); assert.deepEqual(r.flags, []); assert.equal(r.meetsMinimumLiability, true); assert.equal(r.usdotStatus, 'Active'); });
test('flags', () => {
    const f = (c, s, i) => report('1', '1', c, s, i, T).flags;
    assert.deepEqual(f([car], {}, []), ['LIABILITY_BELOW_MINIMUM_OR_MISSING']); assert.deepEqual(f([], { status_code: 'I', safety_rating: 'U' }, []), ['USDOT_INACTIVE', 'NO_AUTHORITY_ON_FILE', 'SAFETY_UNSATISFACTORY']);
    assert.deepEqual(f([{ ...car, op_auth_status: 'Inactive' }], { safety_rating: 'C' }, []), ['NO_ACTIVE_AUTHORITY', 'SAFETY_CONDITIONAL']);
    const r = report('1', '1', [car], {}, [ins, { ins_form_code: 'BMC-35', policy_no: 'P', effective_date: '20270115' }], T); assert.deepEqual(r.flags, ['CANCELLATION_SCHEDULED']); assert.equal(r.cancellationEffective, '2027-01-15');
});
test('changes', () => {
    const a = report('1', '1', [car], { phone: '1' }, [ins], T); const s = snapshot(a); assert.deepEqual(diff(s, a), []); assert.deepEqual(diff(null, a), []);
    assert.deepEqual(diff(s, { ...a, phone: '2' }), [{ field: 'phone', before: '1', after: '2' }]);
    assert.deepEqual(diff(s, report('1', '1', [car], { phone: '1', power_units: '9' }, [ins], '20261231')), []);
});
