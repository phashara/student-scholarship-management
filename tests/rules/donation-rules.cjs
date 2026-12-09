const { test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const {
  initializeTestEnvironment, assertFails, assertSucceeds,
} = require('@firebase/rules-unit-testing');
const { doc, getDoc, setDoc, deleteDoc } = require('firebase/firestore');
const { ref, getBytes, uploadBytes } = require('firebase/storage');

let env;
let anon, donationAdmin, scholarshipAdmin, admin;

const FIRESTORE_PATHS = [
  'donations/d1',
  'donation_tax_details/d1',
  'scholarship_funds/f1',
  'used_slip_hashes/h1',
  'donation_amendments/a1',
  'fund_allocations/al1',
  'public_fund_summaries/f1',
];

const SLIP = 'donation_slips/2569/d1.jpg';
const STAGING = 'staging_slips/t1.jpg';
const QR = 'public_fund_assets/f1.png';

before(async () => {
  env = await initializeTestEnvironment({
    projectId: 'demo-scholarship',
    firestore: { rules: fs.readFileSync('firestore.rules', 'utf8') },
    storage: { rules: fs.readFileSync('storage.rules', 'utf8') },
  });
  anon = env.unauthenticatedContext();
  donationAdmin = env.authenticatedContext('uid-da', { email_verified: true, donation_admin: true });
  scholarshipAdmin = env.authenticatedContext('uid-sa', { email_verified: true, scholarship_admin: true });
  admin = env.authenticatedContext('uid-a', { email_verified: true, admin: true });
});

after(async () => { if (env) await env.cleanup(); });

beforeEach(async () => {
  // Storage reads 404 on a missing object regardless of rules, so the allow
  // cases need real bytes behind them.
  await env.withSecurityRulesDisabled(async (ctx) => {
    const body = new Uint8Array([1, 2, 3, 4]);
    for (const path of [SLIP, STAGING, QR]) {
      await uploadBytes(ref(ctx.storage(), path), body);
    }
  });
});

test('nobody can write any donation collection', async () => {
  for (const [name, ctx] of [['anon', anon], ['donation_admin', donationAdmin],
                             ['scholarship_admin', scholarshipAdmin], ['admin', admin]]) {
    for (const path of FIRESTORE_PATHS) {
      await assertFails(setDoc(doc(ctx.firestore(), path), { x: 1 }));
      await assertFails(deleteDoc(doc(ctx.firestore(), path)), `${name} delete ${path}`);
    }
  }
});

test('nobody can read donation_tax_details, not even admin', async () => {
  for (const ctx of [anon, donationAdmin, scholarshipAdmin, admin]) {
    await assertFails(getDoc(doc(ctx.firestore(), 'donation_tax_details/d1')));
  }
});

test('scholarship_admin cannot read donations', async () => {
  await assertFails(getDoc(doc(scholarshipAdmin.firestore(), 'donations/d1')));
});

test('donation_admin and admin can read donations', async () => {
  await assertSucceeds(getDoc(doc(donationAdmin.firestore(), 'donations/d1')));
  await assertSucceeds(getDoc(doc(admin.firestore(), 'donations/d1')));
});

test('anon cannot read donations', async () => {
  await assertFails(getDoc(doc(anon.firestore(), 'donations/d1')));
});

test('anon can read public_fund_summaries', async () => {
  await assertSucceeds(getDoc(doc(anon.firestore(), 'public_fund_summaries/f1')));
});

test('scholarship_admin can read scholarship_funds but anon cannot', async () => {
  await assertSucceeds(getDoc(doc(scholarshipAdmin.firestore(), 'scholarship_funds/f1')));
  await assertFails(getDoc(doc(anon.firestore(), 'scholarship_funds/f1')));
});

test('only donation_admin and admin can read the amendment trail', async () => {
  await assertSucceeds(getDoc(doc(donationAdmin.firestore(), 'donation_amendments/a1')));
  await assertFails(getDoc(doc(scholarshipAdmin.firestore(), 'donation_amendments/a1')));
  await assertFails(getDoc(doc(anon.firestore(), 'donation_amendments/a1')));
});

test('nobody can read used_slip_hashes', async () => {
  for (const ctx of [anon, donationAdmin, scholarshipAdmin, admin]) {
    await assertFails(getDoc(doc(ctx.firestore(), 'used_slip_hashes/h1')));
  }
});

test('an unverified email does not count as donation_admin', async () => {
  const unverified = env.authenticatedContext('uid-u', { donation_admin: true });
  await assertFails(getDoc(doc(unverified.firestore(), 'donations/d1')));
});

// storage
test('anon can read public_fund_assets but not donation_slips', async () => {
  await assertSucceeds(getBytes(ref(anon.storage(), QR)));
  await assertFails(getBytes(ref(anon.storage(), SLIP)));
});

test('scholarship_admin cannot read donation_slips, donation_admin can', async () => {
  await assertFails(getBytes(ref(scholarshipAdmin.storage(), SLIP)));
  await assertSucceeds(getBytes(ref(donationAdmin.storage(), SLIP)));
});

test('nobody can read staging_slips', async () => {
  for (const ctx of [anon, donationAdmin, admin]) {
    await assertFails(getBytes(ref(ctx.storage(), STAGING)));
  }
});

test('nobody can write any storage path, including staging_slips', async () => {
  const body = new Uint8Array([9]);
  for (const ctx of [anon, donationAdmin, admin]) {
    for (const path of [STAGING, SLIP, QR]) {
      await assertFails(uploadBytes(ref(ctx.storage(), path), body));
    }
  }
});
