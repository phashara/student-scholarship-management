const { test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { createRequire } = require('node:module');
const { randomUUID } = require('node:crypto');// A JPEG with the structure a real one has: JFIF header, a quantisation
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



const functionsRequire = createRequire(require.resolve('../../functions/package.json'));
const { initializeApp, deleteApp } = functionsRequire('firebase-admin/app');
const { getFirestore } = functionsRequire('firebase-admin/firestore');
const { createDonationService } = require('../../functions/lib/donations/service.js');

const endpoint = process.env.FIRESTORE_EMULATOR_HOST;
assert.match(endpoint || '', /^(127\.0\.0\.1|localhost):\d+$/, 'needs a loopback Firestore emulator');

const projectId = 'demo-scholarship-amend';
const databaseId = 'ai-studio-fe3c4a48-112f-4eaf-a043-a8df974c73b0';
let app, db, service, donationId;

const donationAdmin = { uid: 'u-da', email: 'staff@nu.ac.th', claims: { email_verified: true, donation_admin: true } };
const scholarshipAdmin = { uid: 'u-sa', email: 's@nu.ac.th', claims: { email_verified: true, scholarship_admin: true } };
const anon = { uid: null, email: null, claims: null };

const SLIP = Buffer.concat([
  Buffer.from([0xff, 0xd8, 0xff, 0xe0]), jpegBody(), Buffer.from([0xff, 0xd9])]);

const payload = (token) => ({
  donation: {
    fundId: 'f1', academicYear: '2569', taxTrack: 'tax_deduction',
    donorDisplayName: 'ผู้บริจาคทดสอบ', isAnonymousPublic: false,
    amount: '5000', transferDate: '2026-12-09', transferTime: '09:00',
    submissionToken: token, pdpaConsent: true, donorPhone: '0812345678',
    taxDetails: {
      entityType: 'individual', taxReceiptName: 'นายทดสอบ ใจดี', taxId: '1234567890121',
      receiptDeliveryAddress: '99 ถนนทดสอบ พิษณุโลก 65000', phone: '0812345678',
      deliveryPreference: 'postal',
    },
  },
  slipBytes: SLIP,
});

const amend = (id, patch, reason, who = donationAdmin) =>
  service.amend(who, { donationId: id, patch, reason });
const verify = (id) => service.updateWorkflowStatus(donationAdmin, { donationId: id, toStatus: 'verified_in_faculty' });
const getFund = async (id) => (await db.doc(`scholarship_funds/${id}`).get()).data();
const getDonation = async (id) => (await db.doc(`donations/${id}`).get()).data();
const amendmentsFor = async (id) =>
  (await db.collection('donation_amendments').where('donationId', '==', id).get()).docs.map((d) => d.data());
const auditFor = async (target, action) =>
  (await db.collection('audit_logs').where('target', '==', target).where('action', '==', action).get())
    .docs.map((d) => d.data());

before(() => {
  app = initializeApp({ projectId }, 'donation-amend');
  db = getFirestore(app, databaseId);
  service = createDonationService({ db });
});
after(async () => { await db?.terminate(); if (app) await deleteApp(app); });

beforeEach(async () => {
  const res = await fetch(
    `http://${endpoint}/emulator/v1/projects/${projectId}/databases/${databaseId}/documents`,
    { method: 'DELETE' });
  assert.equal(res.ok, true, await res.text());
  await db.doc('scholarship_funds/f1').set({
    title: 'กองทุนทดสอบ', academicYear: '2569', initialCarryOverAmount: 0,
    totalConfirmedAmount: 0, confirmedDonorCount: 0, status: 'active',
  });
  donationId = (await service.submit(anon, payload(randomUUID()))).donationId;
});

test('amending the amount while counted adjusts the fund by the delta', async () => {
  await verify(donationId);
  await amend(donationId, { amount: '4000' }, 'สลิปไม่ตรง');
  const f = await getFund('f1');
  assert.equal(f.totalConfirmedAmount, 400000);
  assert.equal(f.confirmedDonorCount, 1);
});

test('amending the amount while not counted leaves the fund alone', async () => {
  await amend(donationId, { amount: '4000' }, 'สลิปไม่ตรง');
  assert.equal((await getFund('f1')).totalConfirmedAmount, 0);
  assert.equal((await getDonation(donationId)).amountSatang, 400000);
});

test('amending recomputes amountThaiText', async () => {
  await amend(donationId, { amount: '4000' }, 'สลิปไม่ตรง');
  assert.equal((await getDonation(donationId)).amountThaiText, 'สี่พันบาทถ้วน');
});

test('each amendment writes a record with old and new values', async () => {
  await amend(donationId, { amount: '4000' }, 'สลิปไม่ตรง');
  const [a] = await amendmentsFor(donationId);
  assert.equal(a.fieldPath, 'amount');
  assert.equal(a.oldValue, 500000);
  assert.equal(a.newValue, 400000);
  assert.equal(a.reason, 'สลิปไม่ตรง');
  assert.equal(a.amendedByEmail, 'staff@nu.ac.th');
  assert.equal(typeof a.amendedAt.toDate, 'function');
  assert.equal((await getDonation(donationId)).amendmentCount, 1);
});

test('a patch touching two fields writes two records and counts two', async () => {
  await amend(donationId, { amount: '4000', donorDisplayName: 'ชื่อใหม่' }, 'แก้สองอย่าง');
  const records = await amendmentsFor(donationId);
  assert.equal(records.length, 2);
  assert.deepEqual(records.map((r) => r.fieldPath).sort(), ['amount', 'donorDisplayName']);
  assert.equal((await getDonation(donationId)).amendmentCount, 2);
});

test('amending a field to the value it already has records nothing', async () => {
  await amend(donationId, { donorDisplayName: 'ผู้บริจาคทดสอบ' }, 'ไม่เปลี่ยนจริง');
  assert.equal((await amendmentsFor(donationId)).length, 0);
  assert.equal((await getDonation(donationId)).amendmentCount, 0);
});

test('amending taxTrack, taxId, fundId or slip fields is rejected', async () => {
  for (const patch of [{ taxTrack: 'no_tax_deduction' }, { taxId: '1234567890121' },
                       { fundId: 'f2' }, { slipSha256: 'x' }, { referenceCode: 'DN-1' },
                       { workflowStatus: 'verified_in_faculty' }, { isCountedInFundPool: true },
                       { submissionToken: randomUUID() }, { amendmentCount: 99 }]) {
    await assert.rejects(() => amend(donationId, patch, 'ลอง'), undefined, JSON.stringify(patch));
  }
  assert.equal((await amendmentsFor(donationId)).length, 0);
});

test('amending without a reason is rejected', async () => {
  await assert.rejects(() => amend(donationId, { amount: '4000' }, ''));
  await assert.rejects(() => amend(donationId, { amount: '4000' }, '   '));
  assert.equal((await getDonation(donationId)).amountSatang, 500000);
});

test('amending a track 1 receipt name updates donation_tax_details', async () => {
  await amend(donationId, { taxReceiptName: 'ชื่อใหม่' }, 'พิมพ์ผิด');
  const out = await service.getTaxDetails(donationAdmin, { donationId, purpose: 'view' });
  assert.equal(out.taxDetails.taxReceiptName, 'ชื่อใหม่');
  const [a] = await amendmentsFor(donationId);
  assert.equal(a.fieldPath, 'taxReceiptName');
  assert.equal(a.oldValue, 'นายทดสอบ ใจดี');
});

test('scholarship_admin cannot amend', async () => {
  await assert.rejects(
    () => amend(donationId, { amount: '1' }, 'x', scholarshipAdmin),
    (e) => e.code === 'permission-denied');
  assert.equal((await getDonation(donationId)).amountSatang, 500000);
});

test('an anonymous caller cannot amend', async () => {
  await assert.rejects(() => amend(donationId, { amount: '1' }, 'x', anon));
});

test('amending writes one audit record naming the field but not its value', async () => {
  await amend(donationId, { taxReceiptName: 'ชื่อใหม่' }, 'พิมพ์ผิด');
  const logs = await auditFor(donationId, 'amend_donation');
  assert.equal(logs.length, 1);
  assert.equal(logs[0].fieldPath, 'taxReceiptName');
  const body = JSON.stringify(logs);
  assert.equal(body.includes('ชื่อใหม่'), false);
  assert.equal(body.includes('นายทดสอบ'), false);
});

test('releasing a slip hash lets the same slip be submitted again', async () => {
  await assert.rejects(() => service.submit(anon, payload(randomUUID())));
  // Rejecting first is now required: a release while the donation still counts
  // would let one transfer be counted twice (spec 7.6).
  await service.updateWorkflowStatus(donationAdmin, { donationId, toStatus: 'rejected' });
  await service.releaseSlipHash(donationAdmin, { donationId, reason: 'ให้กรอกใหม่' });
  const again = await service.submit(anon, payload(randomUUID()));
  assert.ok(again.referenceCode);
  assert.notEqual(again.donationId, donationId);
});

test('releasing a slip hash requires a reason and is audited', async () => {
  await service.updateWorkflowStatus(donationAdmin, { donationId, toStatus: 'rejected' });
  await assert.rejects(() => service.releaseSlipHash(donationAdmin, { donationId, reason: '' }));
  assert.equal((await auditFor(donationId, 'release_slip_hash')).length, 0);
  await service.releaseSlipHash(donationAdmin, { donationId, reason: 'ให้กรอกใหม่' });
  const logs = await auditFor(donationId, 'release_slip_hash');
  assert.equal(logs.length, 1);
  assert.equal(logs[0].reason, 'ให้กรอกใหม่');
});

test('scholarship_admin cannot release a slip hash', async () => {
  await assert.rejects(
    () => service.releaseSlipHash(scholarshipAdmin, { donationId, reason: 'x' }),
    (e) => e.code === 'permission-denied');
});

// spec 13.1: the trail echoes receipt fields, so reading it is as sensitive as
// reading donation_tax_details and goes through an audited callable too.
test('the amendment trail is served by an audited callable', async () => {
  await amend(donationId, { taxReceiptName: 'ชื่อใหม่' }, 'พิมพ์ผิด');
  const out = await service.getAmendments(donationAdmin, { donationId });
  assert.equal(out.amendments.length, 1);
  assert.equal(out.amendments[0].fieldPath, 'taxReceiptName');
  assert.equal(out.amendments[0].oldValue, 'นายทดสอบ ใจดี');
  const logs = await auditFor(donationId, 'read_amendments');
  assert.equal(logs.length, 1);
  assert.equal(typeof logs[0].timestamp.toDate, 'function');
});

test('scholarship_admin cannot read the amendment trail and leaves no audit', async () => {
  await amend(donationId, { amount: '4000' }, 'สลิปไม่ตรง');
  await assert.rejects(
    () => service.getAmendments(scholarshipAdmin, { donationId }),
    (e) => e.code === 'permission-denied');
  await assert.rejects(() => service.getAmendments(anon, { donationId }));
  assert.equal((await auditFor(donationId, 'read_amendments')).length, 0);
});

test('the amendment trail comes back newest first and carries who and why', async () => {
  await amend(donationId, { amount: '4000' }, 'ครั้งแรก');
  await amend(donationId, { amount: '3000' }, 'ครั้งที่สอง');
  const { amendments } = await service.getAmendments(donationAdmin, { donationId });
  assert.equal(amendments.length, 2);
  assert.equal(amendments[0].reason, 'ครั้งที่สอง');
  assert.equal(amendments[0].newValue, 300000);
  assert.equal(amendments[0].amendedByEmail, 'staff@nu.ac.th');
  assert.ok(amendments[0].amendedAt);
});
