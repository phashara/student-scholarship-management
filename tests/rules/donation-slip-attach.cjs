const { test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { createRequire } = require('node:module');

const functionsRequire = createRequire(require.resolve('../../functions/package.json'));
const { initializeApp, deleteApp } = functionsRequire('firebase-admin/app');
const { getFirestore } = functionsRequire('firebase-admin/firestore');
const { createDonationService } = require('../../functions/lib/donations/service.js');

const endpoint = process.env.FIRESTORE_EMULATOR_HOST;
assert.match(endpoint || '', /^(127\.0\.0\.1|localhost):\d+$/, 'needs a loopback Firestore emulator');

const projectId = 'demo-scholarship-slip-attach';
const databaseId = 'ai-studio-fe3c4a48-112f-4eaf-a043-a8df974c73b0';
let app, db, service, donationId;

// A structurally real JPEG: the detector refuses a file with no image in it.
function jpeg(filler = 0x55) {
  const app0 = [0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0x01, 0x00,
    0x00, 0x01, 0x00, 0x01, 0x00, 0x00];
  const dqt = [0xff, 0xdb, 0x00, 0x43, 0x00, ...Array(64).fill(0x10)];
  const sof0 = [0xff, 0xc0, 0x00, 0x11, 0x08, 0x02, 0x00, 0x02, 0x00, 0x03,
    0x01, 0x11, 0x00, 0x02, 0x11, 0x01, 0x03, 0x11, 0x01];
  return Buffer.concat([
    Buffer.from([0xff, 0xd8, 0xff, 0xe0]),
    Buffer.from([...app0, ...dqt, ...sof0, ...Array(60).fill(filler)]),
    Buffer.from([0xff, 0xd9]),
  ]);
}

const anon = { uid: null, email: null };
// claims, not a flag on the actor: email_verified is a token claim and never a
// custom one, so this is the shape Auth really stores for a donation admin --
// a fixture that says otherwise once asserted that real staff must be refused.
const actor = (claims) => ({ uid: 'u-' + Object.keys(claims).join('-'), email: 'admin@nu.ac.th', claims });
const donationAdmin = actor({ donation_admin: true });
const outsider = actor({ scholarship_admin: true });

const payload = (token, filler) => ({
  donation: {
    fundId: 'f1', academicYear: '2569', taxTrack: 'no_tax_deduction',
    donorDisplayName: 'ผู้บริจาคทดสอบ', isAnonymousPublic: false,
    amount: '100.00', transferDate: '2026-12-09', transferTime: '13:45',
    submissionToken: token, pdpaConsent: true,
    taxDetails: {
      taxReceiptName: 'นายทดสอบ ใจดี',
      receiptDeliveryAddress: '99 ถนนทดสอบ อำเภอเมือง พิษณุโลก 65000',
      phone: '0812345678',
    },
  },
  slipBytes: jpeg(filler),
});

const getDonation = async (id) => (await db.doc(`donations/${id}`).get()).data();
const auditFor = async (id) =>
  (await db.collection('audit_logs').where('target', '==', id).get()).docs.map((d) => d.data());

before(() => {
  app = initializeApp({ projectId }, 'donation-slip-attach');
  db = getFirestore(app, databaseId);
  service = createDonationService({ db });
});

after(async () => {
  await db?.terminate();
  if (app) await deleteApp(app);
});

beforeEach(async () => {
  const res = await fetch(
    `http://${endpoint}/emulator/v1/projects/${projectId}/databases/${databaseId}/documents`,
    { method: 'DELETE' },
  );
  assert.equal(res.ok, true, await res.text());
  await db.doc('scholarship_funds/f1').set({
    title: 'กองทุนทดสอบ', academicYear: '2569', initialCarryOverAmount: 0,
    totalConfirmedAmount: 0, confirmedDonorCount: 0, isOpen: true,
  });
  donationId = (await service.submit(anon, payload('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 0x20))).donationId;
  // The state this feature exists for: the slip never reached the bucket.
  await db.doc(`donations/${donationId}`).set({ slipStorageError: 'permission denied' }, { merge: true });
});

// The first donations recorded a slip path while the object was never written,
// and there was no way to put the image back without inventing a second
// donation -- which would have doubled the fund. Attaching the original slip to
// the record that already exists is the only correct repair.
test('a staff member can attach a slip to a donation whose image was lost', async () => {
  const before = await getDonation(donationId);
  const out = await service.attachSlip(donationAdmin, {
    donationId, slipBytes: jpeg(0x31), reason: 'ขอสลิปจากผู้บริจาคใหม่',
  });

  const after = await getDonation(donationId);
  assert.equal(out.slipStoragePath, after.slipStoragePath);
  assert.notEqual(after.slipStoragePath, before.slipStoragePath,
    'the new object must not overwrite the recorded path');
  assert.equal(after.slipStorageError ?? null, null, 'the stale failure is still on the record');
  assert.equal(after.slipSha256, require('node:crypto').createHash('sha256').update(jpeg(0x31)).digest('hex'));
});

// The runtime service account is deliberately not allowed to delete a stored
// slip: a slip is financial evidence. Overwriting an object in Cloud Storage
// needs that same delete permission, so the new image has to take a new name.
test('attaching never reuses the old object name', async () => {
  const first = await service.attachSlip(donationAdmin, {
    donationId, slipBytes: jpeg(0x32), reason: 'ครั้งที่หนึ่ง',
  });
  const second = await service.attachSlip(donationAdmin, {
    donationId, slipBytes: jpeg(0x33), reason: 'ครั้งที่สอง',
  });
  assert.notEqual(second.slipStoragePath, first.slipStoragePath);
  assert.match(second.slipStoragePath, /^donation_slips\/2569\//);
});

test('attaching is audited, with who did it and why', async () => {
  await service.attachSlip(donationAdmin, {
    donationId, slipBytes: jpeg(0x34), reason: 'ผู้บริจาคส่งสลิปใหม่ทางไลน์',
  });
  const entries = (await auditFor(donationId)).filter((e) => e.action === 'attach_slip');
  assert.equal(entries.length, 1);
  assert.equal(entries[0].actorEmail, 'admin@nu.ac.th');
  assert.equal(entries[0].reason, 'ผู้บริจาคส่งสลิปใหม่ทางไลน์');
});

test('nobody without the donation claim can attach a slip', async () => {
  for (const who of [anon, outsider]) {
    await assert.rejects(
      () => service.attachSlip(who, { donationId, slipBytes: jpeg(0x35), reason: 'x' }),
      (e) => e.code === 'permission-denied',
    );
  }
});

// The hash collection is what stops one transfer being recorded twice. An
// attach that accepted a slip already standing for another donation would walk
// straight around it.
test('a slip already used by another donation is refused', async () => {
  const other = (await service.submit(anon, payload('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 0x41))).donationId;
  assert.ok(other);
  await assert.rejects(
    () => service.attachSlip(donationAdmin, { donationId, slipBytes: jpeg(0x41), reason: 'x' }),
    (e) => e.code === 'already-exists',
  );
});

test('a reason is required, and a donation that does not exist is reported', async () => {
  await assert.rejects(
    () => service.attachSlip(donationAdmin, { donationId, slipBytes: jpeg(0x36), reason: '' }),
    (e) => e.code === 'invalid-argument',
  );
  await assert.rejects(
    () => service.attachSlip(donationAdmin, {
      donationId: 'ffffffffffffffffffffffffffffffff', slipBytes: jpeg(0x37), reason: 'x',
    }),
    (e) => e.code === 'not-found',
  );
});
