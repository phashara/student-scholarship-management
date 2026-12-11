const { test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { createRequire } = require('node:module');
const { randomUUID } = require('node:crypto');

const functionsRequire = createRequire(require.resolve('../../functions/package.json'));
const { initializeApp, deleteApp } = functionsRequire('firebase-admin/app');
const { getFirestore } = functionsRequire('firebase-admin/firestore');
const { createDonationService } = require('../../functions/lib/donations/service.js');
const { buildPublicFundSummary } = require('../../functions/lib/donations/publicSummary.js');

const endpoint = process.env.FIRESTORE_EMULATOR_HOST;
assert.match(endpoint || '', /^(127\.0\.0\.1|localhost):\d+$/, 'needs a loopback Firestore emulator');

const projectId = 'demo-scholarship-funds';
const databaseId = 'ai-studio-fe3c4a48-112f-4eaf-a043-a8df974c73b0';
let app, db, service, fundId, donationId;

const superAdmin = { uid: 'u-a', email: 'a@nu.ac.th', claims: { email_verified: true, admin: true } };
const donationAdmin = { uid: 'u-da', email: 'd@nu.ac.th', claims: { email_verified: true, donation_admin: true } };
const scholarshipAdmin = { uid: 'u-sa', email: 's@nu.ac.th', claims: { email_verified: true, scholarship_admin: true } };
const anon = { uid: null, email: null, claims: null };

const validFund = () => ({
  title: 'กองทุนเพื่อนิสิตขาดแคลน',
  fundType: 'named_fund',
  targetAmount: 50000000,
  initialCarryOverAmount: 100000,
  receivingAccountDisplay: {
    bankName: 'ธนาคารกรุงไทย', accountName: 'คณะสังคมศาสตร์ มหาวิทยาลัยนเรศวร',
    accountNumber: '123-4-56789-0',
  },
  printHeaderOrgName: 'คณะสังคมศาสตร์ มหาวิทยาลัยนเรศวร',
  status: 'active',
});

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

const SLIP = Buffer.concat([
  Buffer.from([0xff, 0xd8, 0xff, 0xe0]), jpegBody(), Buffer.from([0xff, 0xd9])]);

const donationPayload = (fund, token) => ({
  donation: {
    fundId: fund, academicYear: '2569', taxTrack: 'no_tax_deduction',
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
  slipBytes: SLIP,
});

const getFund = async (id) => (await db.doc(`scholarship_funds/${id}`).get()).data();
const getPublicSummary = async (id) => (await db.doc(`public_fund_summaries/${id}`).get()).data();

before(() => {
  app = initializeApp({ projectId }, 'donation-funds');
  db = getFirestore(app, databaseId);
  service = createDonationService({ db });
});
after(async () => { await db?.terminate(); if (app) await deleteApp(app); });

beforeEach(async () => {
  const res = await fetch(
    `http://${endpoint}/emulator/v1/projects/${projectId}/databases/${databaseId}/documents`,
    { method: 'DELETE' });
  assert.equal(res.ok, true, await res.text());
  ({ fundId } = await service.upsertFund(superAdmin, { fund: validFund() }));
  donationId = (await service.submit(anon, donationPayload(fundId, randomUUID()))).donationId;
});

test('admin can create a fund and it gets a public summary', async () => {
  const s = await getPublicSummary(fundId);
  assert.equal(s.title, validFund().title);
  assert.equal(s.totalRaisedAmount, validFund().initialCarryOverAmount);
  assert.equal(s.confirmedDonorCount, 0);
  assert.equal(s.status, 'active');
});

// spec 13.4: admin SDK writes bypass rules and public_fund_summaries is
// read:if true, so this projection is the only thing standing between the
// bank account number and the open internet.
// The account IS published (spec 7.11 puts it in the donor form, and the donor
// has not signed in); donor data is not. Those are different things: the
// account is the faculty's own advertised information, the rest is other
// people's.
test('the public summary carries no donor data, but does carry the account', async () => {
  const s = await getPublicSummary(fundId);
  for (const k of ['donorEmail', 'wishMessage', 'allocatedAmount',
                   'printHeaderOrgName', 'initialCarryOverAmount', 'totalConfirmedAmount']) {
    assert.equal(s[k], undefined, k);
  }
  assert.equal(s.receivingAccountDisplay.accountNumber, '123-4-56789-0');
  assert.deepEqual(Object.keys(s.receivingAccountDisplay).sort(),
    ['accountName', 'accountNumber', 'bankName']);
});

test('the projection is an allowlist, so an unexpected field cannot leak', () => {
  const summary = buildPublicFundSummary({
    ...validFund(),
    totalConfirmedAmount: 500000,
    confirmedDonorCount: 1,
    secretInternalNote: 'ห้ามเผยแพร่',
    donorList: ['ก', 'ข'],
    receivingAccountDisplay: {
      bankName: 'ธนาคารกรุงไทย', accountName: 'คณะสังคมศาสตร์',
      accountNumber: '999-9-99999-9',
      internalApprover: 'อาจารย์ ก', signatoryIdCard: '1234567890121',
    },
  });
  assert.deepEqual(Object.keys(summary).sort(), [
    'confirmedDonorCount', 'fundType', 'receivingAccountDisplay', 'status',
    'targetAmount', 'title', 'totalRaisedAmount',
  ]);
  // The account is published on purpose -- a donor cannot transfer without it
  // -- but it is its own allowlist, so nothing else on that object rides along.
  assert.deepEqual(Object.keys(summary.receivingAccountDisplay).sort(),
    ['accountName', 'accountNumber', 'bankName']);
  assert.equal(JSON.stringify(summary).includes('1234567890121'), false);
  assert.equal(JSON.stringify(summary).includes('อาจารย์ ก'), false);
  assert.equal(JSON.stringify(summary).includes('ห้ามเผยแพร่'), false);
  assert.equal(JSON.stringify(summary).includes('ก","ข'), false);
});

test('totalRaisedAmount is carry-over plus confirmed, and the two stay separate on the fund', async () => {
  await service.updateWorkflowStatus(donationAdmin, { donationId, toStatus: 'verified_in_faculty' });
  await service.syncPublicFundSummary(fundId);
  assert.equal((await getFund(fundId)).totalConfirmedAmount, 500000);
  assert.equal((await getFund(fundId)).initialCarryOverAmount, 100000);
  assert.equal((await getPublicSummary(fundId)).totalRaisedAmount, 600000);
  assert.equal((await getPublicSummary(fundId)).confirmedDonorCount, 1);
});

test('donation_admin and scholarship_admin cannot upsert a fund', async () => {
  for (const ctx of [donationAdmin, scholarshipAdmin, anon]) {
    await assert.rejects(() => service.upsertFund(ctx, { fund: validFund() }),
      undefined, String(ctx.uid));
  }
});

test('a fund with a negative target or carry-over is rejected', async () => {
  for (const bad of [{ targetAmount: -1 }, { initialCarryOverAmount: -1 },
                     { targetAmount: 1.5 }, { title: '' }, { status: 'deleted' },
                     { fundType: 'slush' }]) {
    await assert.rejects(() => service.upsertFund(superAdmin, { fund: { ...validFund(), ...bad } }),
      undefined, JSON.stringify(bad));
  }
});

test('upserting a fund does not reset the accounting fields', async () => {
  await service.updateWorkflowStatus(donationAdmin, { donationId, toStatus: 'verified_in_faculty' });
  await service.upsertFund(superAdmin, { fundId, fund: { ...validFund(), title: 'ชื่อใหม่' } });
  const f = await getFund(fundId);
  assert.equal(f.totalConfirmedAmount, 500000);
  assert.equal(f.confirmedDonorCount, 1);
  assert.equal(f.title, 'ชื่อใหม่');
});

test('a caller cannot set the accounting fields through the fund form', async () => {
  await service.upsertFund(superAdmin, {
    fundId,
    fund: { ...validFund(), totalConfirmedAmount: 99999999, confirmedDonorCount: 42, allocatedAmount: 7 },
  });
  const f = await getFund(fundId);
  assert.equal(f.totalConfirmedAmount, 0);
  assert.equal(f.confirmedDonorCount, 0);
  assert.equal(f.allocatedAmount, 0);
});

test('upserting a fund refreshes its public summary', async () => {
  await service.upsertFund(superAdmin, { fundId, fund: { ...validFund(), title: 'ชื่อใหม่' } });
  assert.equal((await getPublicSummary(fundId)).title, 'ชื่อใหม่');
});

test('the QR upload path lands under public_fund_assets', async () => {
  const { assetPath } = await service.buildFundQrUpload(superAdmin, { fundId, contentType: 'image/png' });
  assert.match(assetPath, /^public_fund_assets\//);
  assert.ok(assetPath.includes(fundId));
});

test('a QR content type other than png or jpeg is rejected', async () => {
  for (const ct of ['image/svg+xml', 'application/pdf', 'text/html', '', undefined]) {
    await assert.rejects(() => service.buildFundQrUpload(superAdmin, { fundId, contentType: ct }),
      undefined, String(ct));
  }
});

test('only admin may ask for a QR upload', async () => {
  await assert.rejects(
    () => service.buildFundQrUpload(donationAdmin, { fundId, contentType: 'image/png' }),
    (e) => e.code === 'permission-denied');
});

// The 403 the faculty hit after the Auth permission was fixed. Every actor
// above carries `email_verified` inside its custom claims, and Firebase never
// puts it there: `email_verified` is a token claim, while actor.claims is
// `user.customClaims`. Both guards read it from the wrong place, so they were
// false for every real caller and no staff callable could be used at all.
// These actors carry what Auth actually stores.
const realSuperAdmin = { uid: 'u-a', email: 'a@nu.ac.th', claims: { admin: true } };
const realDonationAdmin = { uid: 'u-da', email: 'd@nu.ac.th', claims: { donation_admin: true } };
const realOutsider = { uid: 'u-x', email: 'x@nu.ac.th', claims: { scholarship_admin: true } };

test('an admin whose claims come from Auth, not from a token, can set up a fund', async () => {
  const saved = await service.upsertFund(realSuperAdmin, { fund: validFund() });
  assert.ok(saved.fundId, 'the fund was refused for an account Auth reports as an admin');
});

test('a donation admin whose claims come from Auth is past the permission gate', async () => {
  const created = await service.upsertFund(realSuperAdmin, { fund: validFund() });
  // The donation does not exist, so this must fail -- but on the absence,
  // never on the role. permission-denied here would mean the guard is reading
  // the role from somewhere Auth does not store it.
  await assert.rejects(
    () => service.getAmendments(realDonationAdmin, { donationId: `${created.fundId}-absent` }),
    (e) => e.code !== 'permission-denied',
  );
});

test('an account with neither role is still refused', async () => {
  await assert.rejects(
    () => service.upsertFund(realOutsider, { fund: validFund() }),
    (e) => e.code === 'permission-denied',
  );
});
