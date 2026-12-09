const { test } = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const { stripTypeScriptTypes } = require('node:module');

class HttpsError extends Error {
  constructor(code, message) { super(message); this.code = code; }
}

function loadTs(path, names) {
  const source = stripTypeScriptTypes(fs.readFileSync(path, 'utf8'))
    .replace(/import[\s\S]*?from ['"][^'"]+['"];?/g, '')
    .replace(/export /g, '');
  return vm.runInNewContext(source + '\n({' + names.join(',') + '})', {
    console, Error, HttpsError, Set, Map, Object, Array, RegExp, JSON, Number, String, Math, Boolean,
  });
}

const f = loadTs('functions/src/donations/fundMath.ts', ['fundDelta', 'totalRaised']);
const A = 500000; // 5,000.00 baht in satang

// fundDelta builds its result inside the vm realm, whose Object.prototype is not
// this realm's. Spreading re-homes the object so deepStrictEqual can compare it.
const delta = (...args) => ({ ...f.fundDelta(...args) });

test('submitted to verified adds', () => {
  assert.deepEqual(delta('submitted', 'verified_in_faculty', false, A),
    { amountDelta: A, countDelta: 1, nextIsCounted: true });
});
test('submitted to rejected changes nothing', () => {
  assert.deepEqual(delta('submitted', 'rejected', false, A),
    { amountDelta: 0, countDelta: 0, nextIsCounted: false });
});
test('verified to memo_forwarded changes nothing and stays counted', () => {
  assert.deepEqual(delta('verified_in_faculty', 'memo_forwarded', true, A),
    { amountDelta: 0, countDelta: 0, nextIsCounted: true });
});
test('verified back to submitted subtracts', () => {
  assert.deepEqual(delta('verified_in_faculty', 'submitted', true, A),
    { amountDelta: -A, countDelta: -1, nextIsCounted: false });
});
test('verified to rejected subtracts', () => {
  assert.deepEqual(delta('verified_in_faculty', 'rejected', true, A),
    { amountDelta: -A, countDelta: -1, nextIsCounted: false });
});
test('memo_forwarded to rejected subtracts', () => {
  assert.deepEqual(delta('memo_forwarded', 'rejected', true, A),
    { amountDelta: -A, countDelta: -1, nextIsCounted: false });
});
test('same status twice is a no-op', () => {
  for (const s of ['submitted', 'verified_in_faculty', 'memo_forwarded', 'rejected']) {
    const counted = s === 'verified_in_faculty' || s === 'memo_forwarded';
    const d = f.fundDelta(s, s, counted, A);
    assert.equal(d.amountDelta, 0, s);
    assert.equal(d.countDelta, 0, s);
    assert.equal(d.nextIsCounted, counted, s);
  }
});
// Spec 7.7: the decision reads isCountedInFundPool, never the status. A record whose
// flag disagrees with its status is repaired on the next transition rather than left
// to understate or overstate the fund forever.
test('a stale counted flag is reconciled, not preserved', () => {
  // flag says counted but the destination is not a counted state: give the money back
  assert.equal(f.fundDelta('submitted', 'rejected', true, A).amountDelta, -A);
  // flag says not counted but the destination is a counted state: book the money
  assert.equal(f.fundDelta('verified_in_faculty', 'memo_forwarded', false, A).amountDelta, A);
});
test('unknown status is rejected', () => {
  assert.throws(() => f.fundDelta('submitted', 'void', false, A));
  assert.throws(() => f.fundDelta('draft', 'rejected', false, A));
});
test('a non-integer or negative amount is rejected', () => {
  assert.throws(() => f.fundDelta('submitted', 'verified_in_faculty', false, 1.5));
  assert.throws(() => f.fundDelta('submitted', 'verified_in_faculty', false, -1));
});
test('totalRaised sums carry-over and confirmed', () => {
  assert.equal(f.totalRaised({ initialCarryOverAmount: 1000, totalConfirmedAmount: 2500 }), 3500);
  assert.equal(f.totalRaised({ initialCarryOverAmount: 0, totalConfirmedAmount: 0 }), 0);
});
