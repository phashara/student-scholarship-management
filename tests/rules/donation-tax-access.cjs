const { test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { createRequire } = require('node:module');
const { randomUUID } = require('node:crypto');

const functionsRequire = createRequire(require.resolve('../../functions/package.json'));
const { initializeApp, deleteApp } = functionsRequire('firebase-admin/app');
const { getFirestore } = functionsRequire('firebase-admin/firestore');
const { createDonationService } = require('../../functions/lib/donations/service.js');

const endpoint = process.env.FIRESTORE_EMULATOR_HOST;
assert.match(endpoint || '', /^(127\.0\.0\.1|localhost):\d+$/, 'needs a loopback Firestore emulator');

const projectId = 'demo-scholarship-taxaccess';
const databaseId = 'ai-studio-fe3c4a48-112f-4eaf-a043-a8df974c73b0';
let app, db, service;

const actor = (claims) => ({ uid: 'u-' + Object.keys(claims).join('-'), email: 'staff@nu.ac.th', claims });
const donationAdmin = actor({ email_verified: true, donation_admin: true });
const superAdmin = actor({ email_verified: true, admin: true });
const scholarshipAdmin = actor({ email_verified: true, scholarship_admin: true });
const unverified = actor({ donation_admin: true });
const anon = { uid: null, email: null, claims: null };

// A JPEG with the structure a real one has: JFIF header, a quantisation
// table, and a start-of-frame declaring dimensions. The detector requires a
// frame, because a file that merely starts FFD8FF and ends FFD9 can hold no
// image at all and would reach the printed form as an empty box.
function jpegBody(filler = 0x55) {
  // APP0 payload only -- the caller emits the FFE0 marker before this.
  const app0 = [0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0x01, 0x00,
    0x00, 0x01, 0x00, 0x01, 0x00, 0x00];
  const dqt = [0xff, 0xdb, 0x00, 0x43, 0x00, ...Array(64).fill(0x10)];
  const sof0 = [0xff, 0xc0, 0x00, 0x11, 0x08, 0x02, 0x00, 0x02, 0x00, 0x03,
    0x01, 0x11, 0x00, 0x02, 0x11, 0x01, 0x03, 0x11, 0x01];
  return Buffer.from([...app0, ...dqt, ...sof0, ...Array(60).fill(filler)]);
}

function jpeg(filler = 0x20) {
  return Buffer.concat([
    Buffer.from([0xff, 0xd8, 0xff, 0xe0]), jpegBody(filler), Buffer.from([0xff, 0xd9]),
  ]);
}

function payload(track, token, filler) {
  const donation = {
    fundId: 'f1', academicYear: '2569', taxTrack: track,
    donorDisplayName: 'ผู้บริจาคทดสอบ', isAnonymousPublic: false,
    amount: '500', transferDate: '2026-12-09', transferTime: '09:00',
    submissionToken: token, pdpaConsent: true,
  };
  if (track === 'tax_deduction') {
    donation.donorPhone = '0812345678';
    donation.taxDetails = {
      entityType: 'individual', taxReceiptName: 'นายทดสอบ ใจดี', taxId: '1234567890121',
      receiptDeliveryAddress: '99 ถนนทดสอบ พิษณุโลก 65000', phone: '0812345678',
      deliveryPreference: 'postal',
    };
  }
  return { donation, slipBytes: jpeg(filler) };
}

const auditFor = async (target, action) =>
  (await db.collection('audit_logs').where('target', '==', target).where('action', '==', action).get())
    .docs.map((d) => d.data());

let donationId, track2Id;

before(() => {
  app = initializeApp({ projectId }, 'donation-tax-access');
  db = getFirestore(app, databaseId);
  service = createDonationService({ db });
});
after(async () => { await db?.terminate(); if (app) await deleteApp(app); });

beforeEach(async () => {
  const res = await fetch(
    `http://${endpoint}/emulator/v1/projects/${projectId}/databases/${databaseId}/documents`,
    { method: 'DELETE' });
  assert.equal(res.ok, true, await res.text());
  donationId = (await service.submit(anon, payload('tax_deduction', randomUUID(), 0x20))).donationId;
  track2Id = (await service.submit(anon, payload('no_tax_deduction', randomUUID(), 0x41))).donationId;
});

test('donation_admin gets tax details and an audit record is written', async () => {
  const out = await service.getTaxDetails(donationAdmin, { donationId, purpose: 'view' });
  assert.equal(out.taxDetails.taxId, '1234567890121');
  const logs = await auditFor(donationId, 'read_tax_details');
  assert.equal(logs.length, 1);
  assert.equal(logs[0].purpose, 'view');
  assert.equal(typeof logs[0].timestamp.toDate, 'function');
  assert.equal(logs[0].actorEmail, 'staff@nu.ac.th');
});

test('admin gets tax details too', async () => {
  const out = await service.getTaxDetails(superAdmin, { donationId, purpose: 'view' });
  assert.equal(out.taxDetails.taxId, '1234567890121');
});

test('purpose print is audited as print_intake_form', async () => {
  await service.getTaxDetails(donationAdmin, { donationId, purpose: 'print' });
  assert.equal((await auditFor(donationId, 'print_intake_form')).length, 1);
  assert.equal((await auditFor(donationId, 'read_tax_details')).length, 0);
});

test('scholarship_admin is denied', async () => {
  await assert.rejects(
    () => service.getTaxDetails(scholarshipAdmin, { donationId, purpose: 'view' }),
    (e) => e.code === 'permission-denied');
});

test('anonymous caller is denied', async () => {
  await assert.rejects(() => service.getTaxDetails(anon, { donationId, purpose: 'view' }));
});

test('an unverified email does not count as donation_admin', async () => {
  await assert.rejects(() => service.getTaxDetails(unverified, { donationId, purpose: 'view' }));
});

test('a denied call writes no audit record', async () => {
  const before = (await auditFor(donationId, 'read_tax_details')).length;
  await assert.rejects(() => service.getTaxDetails(scholarshipAdmin, { donationId, purpose: 'view' }));
  assert.equal((await auditFor(donationId, 'read_tax_details')).length, before);
});

test('a track 2 donation returns no tax details', async () => {
  const out = await service.getTaxDetails(donationAdmin, { donationId: track2Id, purpose: 'view' });
  assert.equal(out.taxDetails, null);
});

test('an invalid purpose is rejected and nothing is audited', async () => {
  await assert.rejects(() => service.getTaxDetails(donationAdmin, { donationId, purpose: 'export' }));
  assert.equal((await auditFor(donationId, 'read_tax_details')).length, 0);
});

test('an unknown donationId is rejected', async () => {
  await assert.rejects(() => service.getTaxDetails(donationAdmin, { donationId: 'nope', purpose: 'view' }));
});

// spec 13.2: the audit log is client-readable by an admin claim and reading it
// is not itself audited, so an entry must never carry the values it records.
test('the access audit record carries no tax values', async () => {
  await service.getTaxDetails(donationAdmin, { donationId, purpose: 'view' });
  const body = JSON.stringify(await auditFor(donationId, 'read_tax_details'));
  for (const leak of ['1234567890121', 'ถนนทดสอบ', 'นายทดสอบ']) {
    assert.equal(body.includes(leak), false, `audit leaked ${leak}`);
  }
});

test('reading twice leaves two separate records', async () => {
  await service.getTaxDetails(donationAdmin, { donationId, purpose: 'view' });
  await service.getTaxDetails(superAdmin, { donationId, purpose: 'view' });
  const logs = await auditFor(donationId, 'read_tax_details');
  assert.equal(logs.length, 2);
  assert.deepEqual(logs.map((l) => l.actorUid).sort(), ['u-email_verified-admin', 'u-email_verified-donation_admin']);
});
