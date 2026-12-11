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

const projectId = 'demo-scholarship-donations';
const databaseId = 'ai-studio-fe3c4a48-112f-4eaf-a043-a8df974c73b0';
let app, db, service;

// A JPEG with the structure a real one has: JFIF header, quantisation table
// and a start-of-frame. The old fixture was 120 space characters between the
// markers -- a file with no image in it, which the detector now refuses.
function jpegBody(filler = 0x55) {
  // APP0 payload only -- the caller emits the FFE0 marker before this.
  const app0 = [0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0x01, 0x00,
    0x00, 0x01, 0x00, 0x01, 0x00, 0x00];
  const dqt = [0xff, 0xdb, 0x00, 0x43, 0x00, ...Array(64).fill(0x10)];
  const sof0 = [0xff, 0xc0, 0x00, 0x11, 0x08, 0x02, 0x00, 0x02, 0x00, 0x03,
    0x01, 0x11, 0x00, 0x02, 0x11, 0x01, 0x03, 0x11, 0x01];
  return Buffer.from([...app0, ...dqt, ...sof0, ...Array(60).fill(filler)]);
}

function jpeg(filler = 0x55) {
  return Buffer.concat([
    Buffer.from([0xff, 0xd8, 0xff, 0xe0]),
    jpegBody(filler),
    Buffer.from([0xff, 0xd9]),
  ]);
}

const ACTOR = { uid: null, email: null };

function payload(over = {}) {
  const track = over.track || 'no_tax_deduction';
  const donation = {
    fundId: 'f1',
    academicYear: '2569',
    taxTrack: track,
    donorDisplayName: 'ผู้บริจาคทดสอบ',
    isAnonymousPublic: false,
    amount: '1,500.50',
    transferDate: '2026-12-09',
    transferTime: '13:45',
    submissionToken: over.token || 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
    pdpaConsent: true,
    // Asked of both tracks: the faculty issues a receipt for every donation
    // and posts it to this address.
    taxDetails: {
      taxReceiptName: 'นายทดสอบ ใจดี',
      receiptDeliveryAddress: '99 ถนนทดสอบ ตำบลในเมือง อำเภอเมือง พิษณุโลก 65000',
      phone: '0812345678',
    },
    ...(over.createdAt ? { createdAt: over.createdAt } : {}),
  };
  if (track === 'tax_deduction') {
    donation.donorPhone = '0812345678';
    donation.taxDetails = {
      entityType: 'individual',
      taxReceiptName: 'นายทดสอบ ใจดี',
      taxId: '1234567890121',
      receiptDeliveryAddress: '99 ถนนทดสอบ ตำบลในเมือง อำเภอเมือง พิษณุโลก 65000',
      phone: '0812345678',
      deliveryPreference: 'postal',
    };
  }
  return { donation, slipBytes: over.slipBytes !== undefined ? over.slipBytes : jpeg(over.slipFiller) };
}

const submit = (over) => service.submit(ACTOR, payload(over));
const countDonations = async () => (await db.collection('donations').get()).size;
const getDonation = async (id) => (await db.doc(`donations/${id}`).get()).data();
const taxDetailsExists = async (id) => (await db.doc(`donation_tax_details/${id}`).get()).exists;
const getFund = async (id) => (await db.doc(`scholarship_funds/${id}`).get()).data();
const auditFor = async (id) =>
  (await db.collection('audit_logs').where('target', '==', id).get()).docs.map((d) => d.data());

before(() => {
  app = initializeApp({ projectId }, 'donation-submit');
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
    title: 'กองทุนทดสอบ',
    academicYear: '2569',
    initialCarryOverAmount: 0,
    totalConfirmedAmount: 0,
    confirmedDonorCount: 0,
    isOpen: true,
  });
});

test('same submissionToken twice creates one donation and returns the same reference', async () => {
  const a = await submit();
  const b = await submit();
  assert.equal(a.referenceCode, b.referenceCode);
  assert.equal(await countDonations(), 1);
});

test('two concurrent submits with the same token create one donation', async () => {
  const results = await Promise.allSettled([submit(), submit()]);
  assert.equal(await countDonations(), 1);
  assert.ok(results.filter((r) => r.status === 'fulfilled').length >= 1);
});

test('a slip hash already used is rejected', async () => {
  await submit({ token: randomUUID() });
  await assert.rejects(() => submit({ token: randomUUID() }), /สลิป|already-exists/);
});

test('two concurrent submits with the same slip hash create one donation', async () => {
  await Promise.allSettled([submit({ token: randomUUID() }), submit({ token: randomUUID() })]);
  assert.equal(await countDonations(), 1);
});

// Both tracks write the locked record now: the faculty issues a receipt for
// every donation and posts it, so every donor's address is held -- and held
// there, where reading it is audited, rather than on the donation document
// every donation_admin can read.
test('both tracks write donation_tax_details, and only track 1 puts a taxpayer id in it', async () => {
  const t1 = await submit({ track: 'tax_deduction', token: randomUUID() });
  assert.equal(await taxDetailsExists(t1.donationId), true);
  const t2 = await submit({ track: 'no_tax_deduction', token: randomUUID(), slipFiller: 0x31 });
  assert.equal(await taxDetailsExists(t2.donationId), true);

  const rec = (await db.doc(`donation_tax_details/${t2.donationId}`).get()).data();
  assert.ok(rec.receiptDeliveryAddress, 'the address the receipt is posted to was not stored');
  assert.equal(rec.taxId, undefined, 'a donor who declined the deduction has a taxpayer id stored');
});

test('the taxpayer id is never written onto the donation document itself', async () => {
  const r = await submit({ track: 'tax_deduction', token: randomUUID() });
  const d = await getDonation(r.donationId);
  assert.equal(JSON.stringify(d).includes('1234567890121'), false);
  assert.equal(d.taxDetails, undefined);
});

test('new donation starts at submitted, not counted, and adds nothing to the fund', async () => {
  const r = await submit();
  const d = await getDonation(r.donationId);
  assert.equal(d.workflowStatus, 'submitted');
  assert.equal(d.isCountedInFundPool, false);
  const fund = await getFund('f1');
  assert.equal(fund.totalConfirmedAmount, 0);
  assert.equal(fund.confirmedDonorCount, 0);
});

test('createdAt is a server timestamp, not a client value', async () => {
  const r = await submit({ createdAt: '1999-01-01T00:00:00Z' });
  const d = await getDonation(r.donationId);
  assert.equal(typeof d.createdAt.toMillis, 'function');
  assert.ok(d.createdAt.toMillis() > Date.parse('2026-01-01'));
});

test('submitting writes one audit record with a server timestamp', async () => {
  const r = await submit();
  const logs = await auditFor(r.donationId);
  assert.equal(logs.length, 1);
  assert.equal(logs[0].action, 'submit_donation');
  assert.equal(typeof logs[0].timestamp.toDate, 'function');
});

test('the audit record carries no donor field values', async () => {
  const r = await submit({ track: 'tax_deduction', token: randomUUID() });
  const body = JSON.stringify(await auditFor(r.donationId));
  for (const leak of ['1234567890121', 'ถนนทดสอบ', 'นายทดสอบ']) {
    assert.equal(body.includes(leak), false, `audit leaked ${leak}`);
  }
});

test('a slip whose bytes are not a real image is rejected', async () => {
  await assert.rejects(() => submit({ slipBytes: Buffer.from('<html>แนบไฟล์ปลอม</html>') }));
  assert.equal(await countDonations(), 0);
});

test('the amount comes back as Thai words and is stored in satang', async () => {
  const r = await submit();
  assert.equal(r.amountThaiText, 'หนึ่งพันห้าร้อยบาทห้าสิบสตางค์');
  assert.equal((await getDonation(r.donationId)).amountSatang, 150050);
});

// A deferred minor from the final review: the slip-storage failure flag was
// written with no audit entry, so nothing recorded when it appeared. Staff
// need the slip for the memo, and this is the case somebody has to chase.
test('a failure to store the slip is flagged and audited', async () => {
  const { donationId } = await service.submit(ACTOR, payload());
  await service.recordSlipStorageFailure(donationId, 'bucket unreachable');

  const doc = await db.doc(`donations/${donationId}`).get();
  assert.equal(doc.get('slipStorageError'), 'bucket unreachable');

  const logs = await db.collection('audit_logs')
    .where('target', '==', donationId).where('action', '==', 'slip_storage_failed').get();
  assert.equal(logs.size, 1);
  assert.ok(logs.docs[0].get('reason'));
  // The audit writer stores '' for no actor, which is how a system action is
  // told apart from a staff member's.
  assert.equal(logs.docs[0].get('actorUid'), '', 'the system did this, not a person');
  assert.equal(logs.docs[0].get('actorEmail'), '');
});

test('the failure message cannot grow without bound in the document', async () => {
  const { donationId } = await service.submit(ACTOR, payload());
  await service.recordSlipStorageFailure(donationId, 'x'.repeat(5000));
  const doc = await db.doc(`donations/${donationId}`).get();
  assert.ok(doc.get('slipStorageError').length <= 300);
});

// Spec 7.8 chose 30/hr per IP because the whole campus leaves through one NAT
// address; 20 would cap a faculty-wide event at 20 donations an hour.
test('the submit rate limit matches the figure the spec chose', () => {
  const src = require('node:fs').readFileSync('functions/src/donations/index.ts', 'utf8');
  assert.ok(/enforceDonationRateLimit\(request, 'submit', 30,/.test(src));
});

// The thank-you slip is the donor's only artifact: no email, no later lookup.
// It printed the digits the donor had typed beside the words the server had
// written, which agree on a first submission and disagree the moment the
// record is amended and the same token is submitted again. A slip that
// contradicts the record is worse than no slip, so the figures it prints have
// to come from the record.
test('a replayed submission returns the record figures, not the ones sent again', async () => {
  const token = '11111111-2222-3333-4444-555555555555';
  const first = await submit({ token });
  await db.doc(`donations/${first.donationId}`).set({
    amountSatang: 25000, transferDate: '2026-12-10', donorDisplayName: 'ชื่อที่เจ้าหน้าที่แก้',
  }, { merge: true });

  const replay = await submit({ token });

  assert.equal(replay.donationId, first.donationId, 'a replay must not create a second donation');
  assert.equal(replay.amountSatang, 25000, 'the replay echoed the amount sent instead of the stored one');
  assert.equal(replay.transferDate, '2026-12-10');
  assert.equal(replay.donorDisplayName, 'ชื่อที่เจ้าหน้าที่แก้');
  assert.match(replay.amountThaiText, /สองร้อยห้าสิบบาท/);
});

test('a first submission returns the figures it stored', async () => {
  const out = await submit({ token: '99999999-8888-7777-6666-555555555555' });
  const stored = await getDonation(out.donationId);
  assert.equal(out.amountSatang, stored.amountSatang);
  assert.equal(out.transferDate, stored.transferDate);
  assert.equal(out.transferTime, stored.transferTime);
  assert.equal(out.donorDisplayName, stored.donorDisplayName);
});
