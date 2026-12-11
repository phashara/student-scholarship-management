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
  // The faculty issues a receipt for every donation and has to post it, so
  // these three are asked of both tracks. Only the taxpayer id and the
  // entity type belong to the deduction.
  taxDetails: {
    taxReceiptName: 'สมชาย ใจดี',
    receiptDeliveryAddress: '99/9 ถนนพิษณุโลก ตำบลในเมือง อำเภอเมือง จังหวัดพิษณุโลก 65000',
    phone: '0800000000',
  },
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
  const b = base();
  assert.throws(() => v.validateDonationSubmission(
    { ...b, taxDetails: { ...b.taxDetails, taxId: '1234567890121' } }), /ไม่ประสงค์|ลดหย่อน/);
  // and refused even when the rest of the payload is incomplete
  assert.throws(() => v.validateDonationSubmission(
    { ...b, taxDetails: { taxId: '1234567890121' } }), /ไม่ประสงค์|ลดหย่อน/);
});
test('track 2 must give a delivery address, because the receipt is posted to it', () => {
  const b = base();
  assert.throws(() => v.validateDonationSubmission(
    { ...b, taxDetails: { ...b.taxDetails, receiptDeliveryAddress: undefined } }),
    /ที่อยู่/);
});
test('track 2 must give a name for the receipt and a phone number', () => {
  const b = base();
  assert.throws(() => v.validateDonationSubmission(
    { ...b, taxDetails: { ...b.taxDetails, taxReceiptName: undefined } }), /ชื่อ/);
  assert.throws(() => v.validateDonationSubmission(
    { ...b, taxDetails: { ...b.taxDetails, phone: undefined } }), /โทรศัพท์/);
});
test('track 2 keeps the address it gave, and stores no taxpayer id', () => {
  const out = v.validateDonationSubmission(base());
  assert.match(out.taxDetails.receiptDeliveryAddress, /99\/9/);
  assert.equal(out.taxDetails.phone, '0800000000');
  assert.equal(out.taxDetails.taxId, undefined, 'a donor who declined the deduction has a taxpayer id stored');
  assert.equal(out.taxDetails.entityType, undefined);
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
  assert.ok(out.taxDetails, 'the receipt details were dropped');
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

// Deferred minors from the final review, now closed.

// academicYear fed a Firestore document path (donation_counters/<year>); an odd
// number of path segments throws a plain Error, so the donor saw `internal`
// instead of being told which field was wrong.
test('the academic year must be four digits', () => {
  for (const bad of ['a/b', '25', '25690', '๒๕๖๙', '', '../x', '20 9']) {
    assert.throws(() => v.validateDonationSubmission({ ...base(), academicYear: bad }),
      undefined, `accepted ${JSON.stringify(bad)}`);
  }
  assert.ok(v.validateDonationSubmission({ ...base(), academicYear: '2569' }));
  // Surrounding whitespace is trimmed before the check, as for every other
  // text field, so this is a valid year and not a rejection.
  assert.ok(v.validateDonationSubmission({ ...base(), academicYear: ' 2569 ' }));
});

// The replay branch returns an existing donation's reference code to an
// unauthenticated caller on a token match, so the token's unguessability is
// load-bearing and its shape should be pinned, not merely its length.
test('the submission token must be a UUID, not any 36 characters', () => {
  for (const bad of ['-'.repeat(36), '0'.repeat(36), 'g'.repeat(8) + '-0000-0000-0000-000000000000',
    '12345678-1234-1234-1234-12345678901']) {
    assert.throws(() => v.validateDonationSubmission({ ...base(), submissionToken: bad }),
      undefined, `accepted ${JSON.stringify(bad)}`);
  }
  assert.ok(v.validateDonationSubmission({
    ...base(), submissionToken: '3f2504e0-4f89-41d3-9a0c-0305e82c3301' }));
});

// A transfer cannot have happened tomorrow. The client blocked this; the server
// is the authority, and amendDonation can set the date too.
test('a transfer date in the future is refused by the server', () => {
  const future = new Date(Date.now() + 2 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
  assert.throws(() => v.validateDonationSubmission({ ...base(), transferDate: future }));
  assert.throws(() => v.validateAmendPatch({ transferDate: future, reason: 'แก้ตามสลิป' }));

  // Today must still work wherever the caller is: the server runs in UTC and a
  // donor in Bangkok is seven hours ahead, so "today" there can be tomorrow here.
  const tomorrow = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
  assert.ok(v.validateDonationSubmission({ ...base(), transferDate: tomorrow }));
});
