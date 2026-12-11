const { test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { createRequire } = require('node:module');
const { randomUUID } = require('node:crypto');

const functionsRequire = createRequire(require.resolve('../../functions/package.json'));
const { initializeApp, deleteApp } = functionsRequire('firebase-admin/app');
const { getFirestore } = functionsRequire('firebase-admin/firestore');
const { createDonationService } = require('../../functions/lib/donations/service.js');
const fns = require('../../functions/lib/donations/index.js');

const endpoint = process.env.FIRESTORE_EMULATOR_HOST;
assert.match(endpoint || '', /^(127\.0\.0\.1|localhost):\d+$/, 'needs a loopback Firestore emulator');

const projectId = 'demo-scholarship-workflow';
const databaseId = 'ai-studio-fe3c4a48-112f-4eaf-a043-a8df974c73b0';
let app, db, service, donationId;

const actor = (claims, uid) => ({ uid, email: 'staff@nu.ac.th', claims });
const donationAdmin = actor({ email_verified: true, donation_admin: true }, 'u-da');
const scholarshipAdmin = actor({ email_verified: true, scholarship_admin: true }, 'u-sa');
const anon = { uid: null, email: null, claims: null };

// A JPEG with the structure a real one has: JFIF header, quantisation table
// and a start-of-frame declaring dimensions. The old fixture was 120 space
// characters between the markers -- a file holding no image, which the
// detector now refuses.
function jpegBody(filler = 0x55) {
  // APP0 payload only -- the caller emits the FFE0 marker before this.
  const app0 = [0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0x01, 0x00,
    0x00, 0x01, 0x00, 0x01, 0x00, 0x00];
  const dqt = [0xff, 0xdb, 0x00, 0x43, 0x00, ...Array(64).fill(0x10)];
  const sof0 = [0xff, 0xc0, 0x00, 0x11, 0x08, 0x02, 0x00, 0x02, 0x00, 0x03,
    0x01, 0x11, 0x00, 0x02, 0x11, 0x01, 0x03, 0x11, 0x01];
  return Buffer.from([...app0, ...dqt, ...sof0, ...Array(60).fill(filler)]);
}

const jpeg = (f = 0x20) => Buffer.concat([
  Buffer.from([0xff, 0xd8, 0xff, 0xe0]), jpegBody(f), Buffer.from([0xff, 0xd9])]);

const payload = (token, filler) => ({
  donation: {
    fundId: 'f1', academicYear: '2569', taxTrack: 'no_tax_deduction',
    donorDisplayName: 'ผู้บริจาคทดสอบ', isAnonymousPublic: false,
    amount: '5000', transferDate: '2026-12-09', transferTime: '09:00',
    submissionToken: token, pdpaConsent: true,
    taxDetails: {
    // Asked of both tracks: the faculty issues a receipt for every donation and
    // posts it to this address.
    taxReceiptName: 'นายทดสอบ ใจดี',
    receiptDeliveryAddress: '99 ถนนทดสอบ ตำบลในเมือง อำเภอเมือง พิษณุโลก 65000',
    phone: '0812345678',
    },
  },
  slipBytes: jpeg(filler),
});

const setStatus = (id, toStatus, extra = {}, who = donationAdmin) =>
  service.updateWorkflowStatus(who, { donationId: id, toStatus, ...extra });
const verify = (id) => setStatus(id, 'verified_in_faculty');
const getFund = async (id) => (await db.doc(`scholarship_funds/${id}`).get()).data();
const getDonation = async (id) => (await db.doc(`donations/${id}`).get()).data();
const auditFor = async (target, action) =>
  (await db.collection('audit_logs').where('target', '==', target).where('action', '==', action).get())
    .docs.map((d) => d.data());

before(() => {
  app = initializeApp({ projectId }, 'donation-workflow');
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
    title: 'กองทุนทดสอบ', academicYear: '2569', targetAmount: 10000000,
    initialCarryOverAmount: 0, totalConfirmedAmount: 0, allocatedAmount: 0,
    confirmedDonorCount: 0, status: 'active',
  });
  donationId = (await service.submit(anon, payload(randomUUID(), 0x20))).donationId;
});

test('verifying adds the amount and the donor count once', async () => {
  const out = await verify(donationId);
  const f = await getFund('f1');
  assert.equal(f.totalConfirmedAmount, 500000);
  assert.equal(f.confirmedDonorCount, 1);
  assert.equal(out.fundTotalConfirmedAmount, 500000);
  assert.equal(out.workflowStatus, 'verified_in_faculty');
  const d = await getDonation(donationId);
  assert.equal(d.isCountedInFundPool, true);
  assert.equal(d.reviewedByEmail, 'staff@nu.ac.th');
});

test('verifying twice does not double count', async () => {
  await verify(donationId);
  await verify(donationId);
  assert.equal((await getFund('f1')).totalConfirmedAmount, 500000);
  assert.equal((await getFund('f1')).confirmedDonorCount, 1);
});

test('rejecting after verifying subtracts back to zero', async () => {
  await verify(donationId);
  await setStatus(donationId, 'rejected');
  const f = await getFund('f1');
  assert.equal(f.totalConfirmedAmount, 0);
  assert.equal(f.confirmedDonorCount, 0);
  assert.equal((await getDonation(donationId)).isCountedInFundPool, false);
});

test('rejecting a donation that was never verified changes nothing', async () => {
  await setStatus(donationId, 'rejected');
  assert.equal((await getFund('f1')).totalConfirmedAmount, 0);
  assert.equal((await getFund('f1')).confirmedDonorCount, 0);
});

test('memo_forwarded does not change the total and stamps memoForwardedAt', async () => {
  await verify(donationId);
  await setStatus(donationId, 'memo_forwarded', { internalMemoRef: 'ศ.ม. 123' });
  const d = await getDonation(donationId);
  assert.equal((await getFund('f1')).totalConfirmedAmount, 500000);
  assert.equal(d.internalMemoRef, 'ศ.ม. 123');
  assert.equal(typeof d.memoForwardedAt.toDate, 'function');
  assert.equal(d.isCountedInFundPool, true);
});

// spec 7.7: the arithmetic reads isCountedInFundPool, never the status being
// left, so a record whose flag disagrees with its status repairs itself.
test('a counted flag that disagrees with the status is repaired, not compounded', async () => {
  await db.doc(`donations/${donationId}`).set(
    { workflowStatus: 'memo_forwarded', isCountedInFundPool: false }, { merge: true });
  await setStatus(donationId, 'memo_forwarded');
  assert.equal((await getFund('f1')).totalConfirmedAmount, 500000);
  assert.equal((await getDonation(donationId)).isCountedInFundPool, true);
});

test('two concurrent verifies count only once', async () => {
  await Promise.allSettled([verify(donationId), verify(donationId)]);
  assert.equal((await getFund('f1')).totalConfirmedAmount, 500000);
  assert.equal((await getFund('f1')).confirmedDonorCount, 1);
});

test('scholarship_admin cannot change status', async () => {
  await assert.rejects(
    () => setStatus(donationId, 'verified_in_faculty', {}, scholarshipAdmin),
    (e) => e.code === 'permission-denied');
  assert.equal((await getDonation(donationId)).workflowStatus, 'submitted');
  assert.equal((await getFund('f1')).totalConfirmedAmount, 0);
});

test('an anonymous caller cannot change status and nothing moves', async () => {
  await assert.rejects(() => setStatus(donationId, 'verified_in_faculty', {}, anon));
  assert.equal((await getFund('f1')).totalConfirmedAmount, 0);
});

test('an unknown status is rejected', async () => {
  await assert.rejects(() => setStatus(donationId, 'void'));
  assert.equal((await getDonation(donationId)).workflowStatus, 'submitted');
});

test('there is no hard delete callable', async () => {
  assert.equal(typeof fns.deleteDonation, 'undefined');
  assert.equal(typeof service.deleteDonation, 'undefined');
});

test('every status change writes an audit record carrying from and to', async () => {
  await verify(donationId);
  const logs = await auditFor(donationId, 'change_workflow_status');
  assert.equal(logs.length, 1);
  assert.equal(logs[0].fromStatus, 'submitted');
  assert.equal(logs[0].toStatus, 'verified_in_faculty');
  assert.equal(typeof logs[0].timestamp.toDate, 'function');
});

test('a denied status change writes no audit record', async () => {
  await assert.rejects(() => setStatus(donationId, 'verified_in_faculty', {}, scholarshipAdmin));
  assert.equal((await auditFor(donationId, 'change_workflow_status')).length, 0);
});

test('a missing fund fails the transition instead of silently skipping the accounting', async () => {
  await db.doc('scholarship_funds/f1').delete();
  await assert.rejects(() => verify(donationId));
  assert.equal((await getDonation(donationId)).workflowStatus, 'submitted');
});

// I3 from the final review: releaseSlipHash had no status guard, and the
// button rendered on every row. Deleting the fingerprint of a donation that is
// already counted lets the same transfer be submitted and verified again, so
// the fund reports double what was actually given -- and that figure goes onto
// the memo. Spec 7.6 frames this as the escape hatch after a reject; now it is
// one.
test('the slip fingerprint cannot be released while the donation still counts', async () => {
  await service.updateWorkflowStatus(donationAdmin,
    { donationId, toStatus: 'verified_in_faculty' });

  await assert.rejects(
    () => service.releaseSlipHash(donationAdmin, { donationId, reason: 'กดผิด' }),
    (e) => e.code === 'failed-precondition');

  // The fingerprint survives, so the same transfer still cannot be submitted
  // a second time and counted twice.
  await assert.rejects(() => service.submit(anon, payload(randomUUID(), 0x20)));
  assert.equal((await auditFor(donationId, 'release_slip_hash')).length, 0);
});

test('a submitted donation cannot have its fingerprint released either', async () => {
  await assert.rejects(
    () => service.releaseSlipHash(donationAdmin, { donationId, reason: 'ยังไม่ได้ตรวจ' }),
    (e) => e.code === 'failed-precondition');
});

test('releasing after a reject is allowed and leaves its audit record', async () => {
  await service.updateWorkflowStatus(donationAdmin, { donationId, toStatus: 'rejected' });

  const out = await service.releaseSlipHash(donationAdmin,
    { donationId, reason: 'สลิปซ้ำกับรายการอื่น' });
  assert.equal(out.released, true);
  assert.equal((await auditFor(donationId, 'release_slip_hash')).length, 1);
});
