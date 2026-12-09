const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const { stripTypeScriptTypes } = require('node:module');

function loadTs(path, names) {
  const source = stripTypeScriptTypes(fs.readFileSync(path, 'utf8'))
    .replace(/import[\s\S]*?from ['"][^'"]+['"];?/g, '')
    .replace(/export /g, '');
  return vm.runInNewContext(`${source}\n({${names.join(',')}})`, { console });
}

const loaded = loadTs('src/donation/formErrors.ts', ['donationFormErrors', 'isValidThaiTaxId']);

// Objects built inside the node:vm realm carry that realm's Object.prototype,
// so deepStrictEqual rejects them against a plain object built here even when
// the contents match. Re-homing the result keeps the assertions readable.
const c = {
  isValidThaiTaxId: loaded.isValidThaiTaxId,
  donationFormErrors: (input) => ({ ...loaded.donationFormErrors(input) }),
};

const base = () => ({
  fundId: 'f1',
  academicYear: '2569',
  taxTrack: 'no_tax_deduction',
  donorDisplayName: 'ผู้บริจาคทดสอบ',
  isAnonymousPublic: false,
  amount: '1500.50',
  transferDate: '2026-12-09',
  transferTime: '13:45',
  pdpaConsent: true,
});

const track1 = () => ({
  ...base(),
  taxTrack: 'tax_deduction',
  donorPhone: '0812345678',
  entityType: 'individual',
  taxReceiptName: 'นายทดสอบ ใจดี',
  taxId: '1234567890121',
  receiptDeliveryAddress: '99 ถนนทดสอบ พิษณุโลก 65000',
  phone: '0812345678',
  deliveryPreference: 'postal',
});

test('a valid form of each track reports no errors', () => {
  assert.deepEqual(c.donationFormErrors(base()), {});
  assert.deepEqual(c.donationFormErrors(track1()), {});
});

test('track 2 with tax fields filled reports an error before submitting', () => {
  const e = c.donationFormErrors({ ...base(), taxTrack: 'no_tax_deduction', taxId: '1234567890121' });
  assert.ok(e.taxId);
});

test('track 1 requires taxId, address and phone', () => {
  const e = c.donationFormErrors({
    ...track1(), taxId: '', receiptDeliveryAddress: '', donorPhone: '', phone: '',
  });
  assert.ok(e.taxId);
  assert.ok(e.receiptDeliveryAddress);
  assert.ok(e.donorPhone);
});

test('a comma-formatted amount is accepted and zero is not', () => {
  assert.equal(c.donationFormErrors({ ...base(), amount: '1,000' }).amount, undefined);
  assert.ok(c.donationFormErrors({ ...base(), amount: '0' }).amount);
  assert.ok(c.donationFormErrors({ ...base(), amount: '-5' }).amount);
  assert.ok(c.donationFormErrors({ ...base(), amount: 'หนึ่งพัน' }).amount);
  assert.ok(c.donationFormErrors({ ...base(), amount: '' }).amount);
});

test('an amount with more than two decimals is rejected rather than silently rounded', () => {
  assert.ok(c.donationFormErrors({ ...base(), amount: '100.555' }).amount);
  assert.equal(c.donationFormErrors({ ...base(), amount: '100.5' }).amount, undefined);
});

test('pdpa consent is required', () => {
  assert.ok(c.donationFormErrors({ ...base(), pdpaConsent: false }).pdpaConsent);
});

test('a taxId that fails the checksum is caught before submitting', () => {
  assert.equal(c.isValidThaiTaxId('1234567890121'), true);
  assert.equal(c.isValidThaiTaxId('1234567890122'), false);
  assert.equal(c.isValidThaiTaxId('123456789012'), false);
  assert.equal(c.isValidThaiTaxId('12345678901a1'), false);
  assert.ok(c.donationFormErrors({ ...track1(), taxId: '1234567890122' }).taxId);
});

test('a transfer date or time in the wrong shape is caught', () => {
  assert.ok(c.donationFormErrors({ ...base(), transferDate: '09/12/2026' }).transferDate);
  assert.ok(c.donationFormErrors({ ...base(), transferTime: '25:00' }).transferTime);
  assert.ok(c.donationFormErrors({ ...base(), transferTime: '1:45' }).transferTime);
});

test('a transfer date in the future is refused', () => {
  const tomorrow = new Date(Date.now() + 36 * 60 * 60 * 1000).toISOString().slice(0, 10);
  assert.ok(c.donationFormErrors({ ...base(), transferDate: tomorrow }).transferDate);
});

test('an over-long free-text field is caught at the same limits as the server', () => {
  assert.ok(c.donationFormErrors({ ...base(), wishMessage: 'ก'.repeat(1001) }).wishMessage);
  assert.equal(c.donationFormErrors({ ...base(), wishMessage: 'ก'.repeat(1000) }).wishMessage, undefined);
  assert.ok(c.donationFormErrors({ ...base(), donorDisplayName: 'ก'.repeat(201) }).donorDisplayName);
  assert.ok(c.donationFormErrors({ ...track1(), receiptDeliveryAddress: 'ก'.repeat(1001) }).receiptDeliveryAddress);
});

test('a malformed email is caught but an empty one is fine', () => {
  assert.ok(c.donationFormErrors({ ...base(), donorEmail: 'not-an-email' }).donorEmail);
  assert.equal(c.donationFormErrors({ ...base(), donorEmail: '' }).donorEmail, undefined);
  assert.equal(c.donationFormErrors({ ...base(), donorEmail: 'a@b.ac.th' }).donorEmail, undefined);
});

test('a fund must be chosen', () => {
  assert.ok(c.donationFormErrors({ ...base(), fundId: '' }).fundId);
});

test('track 1 needs an entity type and a delivery preference from the known sets', () => {
  assert.ok(c.donationFormErrors({ ...track1(), entityType: 'alien' }).entityType);
  assert.ok(c.donationFormErrors({ ...track1(), deliveryPreference: 'carrier-pigeon' }).deliveryPreference);
});

// spec 7.9: the donation entry must not read the student applicant list. A
// permanent test rather than a one-off grep, because the thing that would
// reintroduce it is someone copying a listener out of the main app later.
test('no donation source reads public_applications outside comments', () => {
  const roots = ['src/donation', 'donate'];
  const offenders = [];
  const walk = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = `${dir}/${entry.name}`;
      if (entry.isDirectory()) { walk(full); continue; }
      if (!/\.(ts|tsx|html)$/.test(entry.name)) continue;
      const code = fs.readFileSync(full, 'utf8')
        .replace(/\/\*[\s\S]*?\*\//g, '')
        .replace(/^\s*\/\/.*$/gm, '')
        .replace(/<!--[\s\S]*?-->/g, '');
      if (code.includes('public_applications')) offenders.push(full);
    }
  };
  for (const root of roots) if (fs.existsSync(root)) walk(root);
  assert.deepEqual(offenders, []);
});

test('the client validation limits match the server validator field for field', () => {
  const server = fs.readFileSync('functions/src/donations/validation.ts', 'utf8');
  const client = fs.readFileSync('src/donation/formErrors.ts', 'utf8');
  // Each pair is (field, limit) the two files must agree on. A limit that
  // drifts lets the form accept something the callable then refuses, with
  // nothing on screen to explain it.
  for (const [field, limit] of [['donorDisplayName', 200], ['wishMessage', 1000],
    ['alumniNote', 500], ['taxReceiptName', 300], ['receiptDeliveryAddress', 1000]]) {
    assert.ok(new RegExp(`${field}'?,?\\s*:?\\s*${limit}`).test(server), `server ${field}`);
    assert.ok(new RegExp(`'${field}',\\s*${limit}`).test(client), `client ${field}`);
  }
});
