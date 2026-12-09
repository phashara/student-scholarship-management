const { test } = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const { stripTypeScriptTypes } = require('node:module');

class HttpsError extends Error {
  constructor(code, message) { super(message); this.code = code; }
}

function loadTs(path, names, globals = {}) {
  const source = stripTypeScriptTypes(fs.readFileSync(path, 'utf8'))
    .replace(/import[\s\S]*?from ['"][^'"]+['"];?/g, '')
    .replace(/export /g, '');
  return vm.runInNewContext(source + '\n({' + names.join(',') + '})', {
    console, Error, HttpsError, Set, Map, Object, Array, RegExp, JSON, Number, String, Math, Boolean,
    ...globals,
  });
}

const v = loadTs('functions/src/donations/validation.ts', [
  'validateThaiTaxId', 'parseAmount', 'validateDonationSubmission', 'validateAmendPatch',
]);

// A valid track 2 submission: no tax deduction requested, so no tax details at all.
const base = () => ({
  fundId: 'fund-general-2569',
  academicYear: '2569',
  taxTrack: 'no_tax_deduction',
  donorDisplayName: 'สมชาย ใจดี',
  isAnonymousPublic: false,
  donorEmail: 'somchai@example.com',
  amount: '5000',
  transferDate: '2026-12-09',
  transferTime: '14:30',
  submissionToken: '11111111-2222-3333-4444-555555555555',
  pdpaConsent: true,
});

// A valid track 1 submission: receipt wanted, so tax details and a phone are required.
const track1 = () => ({
  ...base(),
  taxTrack: 'tax_deduction',
  donorPhone: '0800000000',
  taxDetails: {
    entityType: 'individual',
    taxReceiptName: 'สมชาย ใจดี',
    taxId: '1234567890121',
    receiptDeliveryAddress: '99/9 ถนนพิษณุโลก ตำบลในเมือง อำเภอเมือง จังหวัดพิษณุโลก 65000',
    phone: '0800000000',
    deliveryPreference: 'postal',
  },
});

test('valid Thai tax id passes', () => {
  assert.equal(v.validateThaiTaxId('1234567890121'), '1234567890121');
});
test('tax id with wrong checksum is rejected', () => {
  assert.throws(() => v.validateThaiTaxId('1234567890122'), /เลขผู้เสียภาษี/);
});
test('tax id with non-digits is rejected', () => {
  assert.throws(() => v.validateThaiTaxId('12345678901a1'));
});
test('tax id of all same digit is rejected', () => {
  assert.throws(() => v.validateThaiTaxId('1111111111111'));
});
test('tax id of wrong length is rejected', () => {
  assert.throws(() => v.validateThaiTaxId('123456789012'));
});

// Review Focus 1 — amount
test('amount accepts comma-formatted string', () => {
  assert.equal(v.parseAmount('1,000'), 100000);
});
test('amount accepts two decimal places', () => {
  assert.equal(v.parseAmount('0.50'), 50);
});
test('amount rejects zero, negative, NaN, Infinity, >2dp, and absurd values', () => {
  for (const bad of [0, '0', -100, 'abc', NaN, Infinity, '1.005', 1e12, null, undefined, {}]) {
    assert.throws(() => v.parseAmount(bad), undefined, `should reject ${String(bad)}`);
  }
});

// 2-track rules
test('track 2 carrying taxId is rejected', () => {
  assert.throws(() => v.validateDonationSubmission(
    { ...base(), taxDetails: { taxId: '1234567890121' } }), /ไม่ประสงค์|ลดหย่อน/);
});
test('track 2 carrying receiptDeliveryAddress is rejected', () => {
  assert.throws(() => v.validateDonationSubmission(
    { ...base(), taxDetails: { receiptDeliveryAddress: 'x' } }));
});
test('track 1 without taxDetails is rejected', () => {
  assert.throws(() => v.validateDonationSubmission({ ...track1(), taxDetails: undefined }));
});
test('track 1 without donorPhone is rejected', () => {
  assert.throws(() => v.validateDonationSubmission({ ...track1(), donorPhone: undefined }));
});
test('track 1 with a bad checksum in taxDetails is rejected', () => {
  const t = track1();
  assert.throws(() => v.validateDonationSubmission(
    { ...t, taxDetails: { ...t.taxDetails, taxId: '1234567890122' } }), /เลขผู้เสียภาษี/);
});
test('a valid track 1 submission passes and keeps its tax details', () => {
  const out = v.validateDonationSubmission(track1());
  assert.equal(out.taxTrack, 'tax_deduction');
  assert.equal(out.taxDetails.taxId, '1234567890121');
  assert.equal(out.amountSatang, 500000);
});
test('track 2 without donorEmail passes', () => {
  const out = v.validateDonationSubmission({ ...base(), donorEmail: undefined });
  assert.equal(out.taxTrack, 'no_tax_deduction');
  assert.equal(out.taxDetails, undefined);
});
test('unknown fields are dropped, not passed through', () => {
  const out = v.validateDonationSubmission(
    { ...base(), isCountedInFundPool: true, workflowStatus: 'verified_in_faculty' });
  assert.equal(out.isCountedInFundPool, undefined);
  assert.equal(out.workflowStatus, undefined);
});
test('pdpaConsent must be true', () => {
  assert.throws(() => v.validateDonationSubmission({ ...base(), pdpaConsent: false }));
});

// amend allowlist
test('amend patch rejects taxTrack, taxId, fundId and slip fields', () => {
  for (const field of ['taxTrack', 'taxId', 'fundId', 'slipStoragePath', 'slipSha256',
                       'referenceCode', 'submissionToken']) {
    assert.throws(() => v.validateAmendPatch({ [field]: 'x', reason: 'typo' }), undefined, field);
  }
});
test('amend patch requires a non-empty reason', () => {
  assert.throws(() => v.validateAmendPatch({ amount: '500' }));
});
test('amend patch accepts amount and taxReceiptName with reason', () => {
  const out = v.validateAmendPatch({ amount: '500', taxReceiptName: 'ก', reason: 'สลิปไม่ตรง' });
  assert.equal(out.amountSatang, 50000);
  assert.equal(out.taxReceiptName, 'ก');
  assert.equal(out.reason, 'สลิปไม่ตรง');
});
test('amend patch with no changed field is rejected', () => {
  assert.throws(() => v.validateAmendPatch({ reason: 'ว่าง' }));
});

// I6 from the final review: the submit path regex-checks transferDate and
// transferTime, the amend path only checked type and length. amendDonation is
// the call that writes the figures staff send to the finance division, and
// intakeForm prints transferDate verbatim onto the A4 form.
test('an amendment cannot set a transfer date that is not a date', () => {
  // '' is refused as an empty value rather than a bad date, hence no message
  // match on that one; 2026-02-31 is the case format alone cannot catch.
  for (const bad of ['banana', '2026-13-01', '2026-12-32', '2026-02-31',
    '09/12/2026', '2026-1-9', '']) {
    assert.throws(() => v.validateAmendPatch({ transferDate: bad, reason: 'แก้ตามสลิป' }),
      undefined, `accepted ${JSON.stringify(bad)}`);
  }
  assert.equal(v.validateAmendPatch({ transferDate: '2026-12-09', reason: 'แก้ตามสลิป' })
    .transferDate, '2026-12-09');
});

test('an amendment cannot set a transfer time that is not a time', () => {
  for (const bad of ['99:99', '24:00', '9:00', '09:60', 'เที่ยง', '']) {
    assert.throws(() => v.validateAmendPatch({ transferTime: bad, reason: 'แก้ตามสลิป' }),
      undefined, `accepted ${JSON.stringify(bad)}`);
  }
  assert.equal(v.validateAmendPatch({ transferTime: '23:59', reason: 'แก้ตามสลิป' })
    .transferTime, '23:59');
});

// The submit path gets the same real-date check, not only a format check.
test('a transfer date that does not exist is refused on submit too', () => {
  for (const bad of ['2026-02-31', '2026-13-01', '2025-02-29']) {
    assert.throws(() => v.validateDonationSubmission({ ...base(), transferDate: bad }),
      undefined, `accepted ${bad}`);
  }
  assert.ok(v.validateDonationSubmission({ ...base(), transferDate: '2024-02-29' }),
    'a real leap day is still accepted');
});
