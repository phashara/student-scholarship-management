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
let asked = [];
let missingObject = false;
let refusedWithCode = 0;

const actor = (claims) => ({ uid: 'u-' + Object.keys(claims).join('-'), email: 'staff@nu.ac.th', claims });
const donationAdmin = actor({ donation_admin: true });
const superAdmin = actor({ admin: true });
const scholarshipAdmin = actor({ scholarship_admin: true });
// There is no `unverified` actor here any more. It used to be
// actor({ donation_admin: true }) -- which is precisely what Auth stores
// for a real donation admin, since email_verified is a token claim and
// never a custom one. The guards read it off the claims bag, so that
// fixture asserted a legitimate staff member must be refused, and the
// whole staff side returned 403 in production while this suite stayed
// green. An unverified account is stopped by verifiedStaffActor before
// the service sees it; tests/donation-actor.cjs covers that against a
// live Auth record, which is where the check belongs.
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
    taxDetails: {
    // Asked of both tracks: the faculty issues a receipt for every donation and
    // posts it to this address.
    taxReceiptName: 'นายทดสอบ ใจดี',
    receiptDeliveryAddress: '99 ถนนทดสอบ ตำบลในเมือง อำเภอเมือง พิษณุโลก 65000',
    phone: '0812345678',
    },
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
  // A stand-in for the bucket: this suite has no Admin Storage, and what is
  // worth pinning here is not Google's download code but which path the
  // service asks for, that the read is audited, and how a missing object is
  // reported. The stub records the path so the first of those is checkable.
  asked = [];
  service = createDonationService({
    db,
    bucket: () => ({
      file: (path) => {
        asked.push(path);
        return {
          download: async () => {
            if (refusedWithCode) {
              const refusal = new Error('does not have storage.objects.get access');
              refusal.code = refusedWithCode;
              throw refusal;
            }
            if (missingObject) {
              const absent = new Error('No such object');
              absent.code = 404;
              throw absent;
            }
            return [Buffer.from('slip-bytes')];
          },
          getMetadata: async () => [{ contentType: 'image/jpeg' }],
        };
      },
    }),
  });
});
after(async () => { await db?.terminate(); if (app) await deleteApp(app); });

beforeEach(async () => {
  const res = await fetch(
    `http://${endpoint}/emulator/v1/projects/${projectId}/databases/${databaseId}/documents`,
    { method: 'DELETE' });
  assert.equal(res.ok, true, await res.text());
  missingObject = false;
  refusedWithCode = 0;
  asked = [];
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



test('a denied call writes no audit record', async () => {
  const before = (await auditFor(donationId, 'read_tax_details')).length;
  await assert.rejects(() => service.getTaxDetails(scholarshipAdmin, { donationId, purpose: 'view' }));
  assert.equal((await auditFor(donationId, 'read_tax_details')).length, before);
});

// A track-2 donation used to hold nothing here. It now holds the address the
// faculty posts the receipt to, which is why the read is audited -- but never
// a taxpayer id, because that donor was never asked for one.
test('a track 2 donation returns its receipt details, with an empty taxpayer id', async () => {
  const out = await service.getTaxDetails(donationAdmin, { donationId: track2Id, purpose: 'view' });
  assert.ok(out.taxDetails, 'the receipt details were withheld from staff who must post the receipt');
  assert.match(out.taxDetails.receiptDeliveryAddress, /99 ถนนทดสอบ/);
  assert.equal(out.taxDetails.taxId, '', 'a donor who declined the deduction has a taxpayer id stored');
  assert.equal((await auditFor(track2Id, 'read_tax_details')).length, 1, 'the read was not audited');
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
  assert.deepEqual(logs.map((l) => l.actorUid).sort(), ['u-admin', 'u-donation_admin']);
});

// The A4 form fetched the slip straight from the bucket with getBlob, which
// only works once someone sets a CORS rule on it by hand. That prerequisite
// has blocked the system for days, and a staff member who never gets it would
// print every form with an empty slip box. Reading the bytes through a
// callable removes the prerequisite entirely -- and makes the read auditable,
// which direct bucket access never was, though the image shows the donor's
// name and bank account just as the tax record does.
test('a staff member can read the slip image through the callable', async () => {
  const stored = (await db.doc(`donations/${donationId}`).get()).get('slipStoragePath');
  const out = await service.getSlipImage(donationAdmin, { donationId });

  assert.deepEqual([...asked], [stored], 'read a path other than the one on the donation');
  assert.equal(Buffer.from(out.base64, 'base64').toString(), 'slip-bytes');
  assert.equal(out.contentType, 'image/jpeg');
});

test('an object missing from the bucket is reported, not a blank box', async () => {
  missingObject = true;
  await assert.rejects(() => service.getSlipImage(donationAdmin, { donationId }),
    (e) => e.code === 'not-found' && /สลิปหายไป/.test(e.message));
});

// Every download failure was reported as not-found, so a permission problem
// read as "the file is gone" -- which is what sent a whole afternoon looking
// for a deleted object that had never been written. The operator has to be
// able to tell a missing file from a refused one.
test('a refused read says the system lacks permission, not that the file is gone', async () => {
  refusedWithCode = 403;
  await assert.rejects(() => service.getSlipImage(donationAdmin, { donationId }),
    (e) => e.code === 'permission-denied' && /สิทธิ์/.test(e.message));
});

test('reading the slip is audited, like reading the tax record', async () => {
  await service.getSlipImage(donationAdmin, { donationId });
  const logs = await db.collection('audit_logs')
    .where('target', '==', donationId).where('action', '==', 'read_slip_image').get();
  assert.equal(logs.size, 1);
  assert.equal(logs.docs[0].get('actorEmail'), donationAdmin.email);
});

test('nobody without the donation claim can read a slip', async () => {
  for (const who of [anon, scholarshipAdmin]) {
    await assert.rejects(() => service.getSlipImage(who, { donationId }),
      (e) => e.code === 'permission-denied');
  }
});

test('a donation that does not exist is reported, not thrown as internal', async () => {
  // Well-formed but absent: a malformed id is refused earlier, by the id
  // check, and would not exercise this branch.
  const absent = donationId.slice(0, -1) + (donationId.endsWith('a') ? 'b' : 'a');
  await assert.rejects(() => service.getSlipImage(donationAdmin, { donationId: absent }),
    (e) => e.code === 'not-found');
  assert.deepEqual([...asked], [], 'the bucket was touched for a donation that is not there');
});
