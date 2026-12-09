const { test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const {
  initializeTestEnvironment, assertFails, assertSucceeds,
} = require('@firebase/rules-unit-testing');
const {
  doc, getDoc, setDoc, deleteDoc, collection, collectionGroup, getDocs,
} = require('firebase/firestore');
const { ref, getBytes, uploadBytes } = require('firebase/storage');

let env;
let anon, donationAdmin, scholarshipAdmin, admin, dualRole;

/**
 * assertFails with a label that actually survives.
 *
 * assertFails in @firebase/rules-unit-testing takes one argument, so a second
 * one is accepted and discarded. The loops below run the same assertion over
 * every role and path, so without this a failure says only "expected request
 * to fail" and names neither -- the one piece of information needed.
 */
async function denied(work, label) {
  try {
    await assertFails(work);
  } catch (error) {
    error.message = `${label}: ${error.message}`;
    throw error;
  }
}

// Proves the label is carried, so the loops below are worth labelling. It is
// the wrapper under test here, not a rule.
test('denied() names what was expected to be refused', async () => {
  await assert.rejects(
    denied(getDoc(doc(anon.firestore(), 'timeline_configs/public-readable')), 'a readable path'),
    (error) => error.message.startsWith('a readable path:'),
  );
});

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
const NEAR_MISS_SLIP = 'donation_slips_public/x.jpg';
const NEAR_MISS_QR = 'public_fund_assetsX/f1.png';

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
  dualRole = env.authenticatedContext('uid-dual', {
    email_verified: true, donation_admin: true, scholarship_admin: true,
  });
});

after(async () => { if (env) await env.cleanup(); });

beforeEach(async () => {
  // Storage reads 404 on a missing object regardless of rules, so the allow
  // cases need real bytes behind them.
  await env.withSecurityRulesDisabled(async (ctx) => {
    const body = new Uint8Array([1, 2, 3, 4]);
    for (const path of [SLIP, STAGING, QR, NEAR_MISS_SLIP, NEAR_MISS_QR]) {
      await uploadBytes(ref(ctx.storage(), path), body);
    }
  });
});

test('nobody can write any donation collection', async () => {
  for (const [name, ctx] of [['anon', anon], ['donation_admin', donationAdmin],
                             ['scholarship_admin', scholarshipAdmin], ['admin', admin]]) {
    for (const path of FIRESTORE_PATHS) {
      await denied(setDoc(doc(ctx.firestore(), path), { x: 1 }), `${name} write ${path}`);
      await denied(deleteDoc(doc(ctx.firestore(), path)), `${name} delete ${path}`);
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

// The amendment trail stores oldValue/newValue for receiptDeliveryAddress,
// taxReceiptName and phone (spec 7.6). A direct read of it is therefore a second,
// unaudited door to the same data that donation_tax_details is locked down to
// protect (spec 6.4). Nobody reads it directly; an audited callable serves it.
test('nobody can read the amendment trail directly, not even admin', async () => {
  for (const ctx of [anon, donationAdmin, scholarshipAdmin, admin, dualRole]) {
    await assertFails(getDoc(doc(ctx.firestore(), 'donation_amendments/a1')));
  }
});

test('fund_allocations is readable by donation_admin only until 2B defines its schema', async () => {
  await assertSucceeds(getDoc(doc(donationAdmin.firestore(), 'fund_allocations/al1')));
  await assertFails(getDoc(doc(scholarshipAdmin.firestore(), 'fund_allocations/al1')));
  await assertFails(getDoc(doc(anon.firestore(), 'fund_allocations/al1')));
});

// A top-level match governs get and list but not subcollections, and grants no
// collection-group access. The rules rely on all three; nothing proved it.
test('list queries are denied wherever get is denied', async () => {
  await assertFails(getDocs(collection(scholarshipAdmin.firestore(), 'donations')));
  await assertFails(getDocs(collection(donationAdmin.firestore(), 'donation_tax_details')));
  await assertFails(getDocs(collection(anon.firestore(), 'donations')));
});

test('collection-group queries reach no donation collection', async () => {
  await assertFails(getDocs(collectionGroup(donationAdmin.firestore(), 'donation_tax_details')));
  await assertFails(getDocs(collectionGroup(admin.firestore(), 'donation_tax_details')));
});

test('subcollections under a donation document are denied', async () => {
  await assertFails(getDoc(doc(donationAdmin.firestore(), 'donation_tax_details/d1/nested/n1')));
  await assertFails(getDoc(doc(admin.firestore(), 'donations/d1/nested/n1')));
});

// Spec 7.1 merges role claims onto one token, so a single staff member can hold
// two roles. Permissions are additive by design; the tax boundary must still hold.
test('a dual-role holder gains both grants and still cannot reach tax details', async () => {
  await assertSucceeds(getDoc(doc(dualRole.firestore(), 'donations/d1')));
  await assertSucceeds(getDoc(doc(dualRole.firestore(), 'scholarship_funds/f1')));
  await assertFails(getDoc(doc(dualRole.firestore(), 'donation_tax_details/d1')));
});

test('a malformed claim value does not grant anything', async () => {
  for (const claims of [{ email_verified: true, donation_admin: 'true' },
                        { email_verified: true, donation_admin: 1 },
                        { email_verified: 'true', donation_admin: true },
                        { email_verified: true, admin: 'true' }]) {
    const ctx = env.authenticatedContext('uid-bad', claims);
    await assertFails(getDoc(doc(ctx.firestore(), 'donations/d1')));
  }
});

test('near-miss storage prefixes fall through to the deny-all', async () => {
  await assertFails(getBytes(ref(anon.storage(), NEAR_MISS_QR)));
  await assertFails(getBytes(ref(anon.storage(), NEAR_MISS_SLIP)));
  await assertFails(getBytes(ref(donationAdmin.storage(), NEAR_MISS_SLIP)));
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

// Deferred minors M6 and M7 from Task 7: the collections that predate the
// donation work had no rules tests at all. The donation changes added shared
// claim helpers that every match block in this file now calls, so a mistake
// there reaches the student application data too -- these collections are
// exactly where that would not be noticed.
//
// scholarship_admin is the interesting case: the claim exists and opens the
// scholarship system, but these blocks require isAdmin(), so it must be
// refused here just like anyone else.
test('full applications are closed to everyone but a verified admin', async () => {
  const path = 'scholarship_applications/app1';
  await assertFails(getDoc(doc(anon.firestore(), path)));
  await assertFails(getDoc(doc(donationAdmin.firestore(), path)));
  await assertFails(getDoc(doc(scholarshipAdmin.firestore(), path)));
  await assertFails(setDoc(doc(donationAdmin.firestore(), path), { x: 1 }));
  await assertSucceeds(getDoc(doc(admin.firestore(), path)));
});

test('an unverified admin claim does not open the applications', async () => {
  const unverified = env.authenticatedContext('uid-unv', { admin: true });
  await assertFails(getDoc(doc(unverified.firestore(), 'scholarship_applications/app1')));
});

test('legacy scholarship projections are admin-readable and client-write denied after C3 migration', async () => {
  const path = 'public_applications/app1';
  await assertFails(getDoc(doc(anon.firestore(), path)));
  await assertFails(getDoc(doc(donationAdmin.firestore(), path)));
  await assertSucceeds(getDoc(doc(admin.firestore(), path)));
  await assertFails(setDoc(doc(admin.firestore(), path), { x: 1 }));
  await assertFails(setDoc(doc(anon.firestore(), path), { x: 1 }));
  await assertFails(setDoc(doc(donationAdmin.firestore(), path), { x: 1 }));
});

test('system_metadata is server-written and admin-read only', async () => {
  const path = 'system_metadata/state';
  await assertFails(getDoc(doc(anon.firestore(), path)));
  await assertFails(getDoc(doc(donationAdmin.firestore(), path)));
  await assertSucceeds(getDoc(doc(admin.firestore(), path)));
  // Nobody writes this, the admin included: only the Admin SDK, which
  // bypasses rules.
  await assertFails(setDoc(doc(admin.firestore(), path), { x: 1 }));
});

test('timeline_configs is public to read and refuses a malformed admin write', async () => {
  const path = 'timeline_configs/c1';
  await assertSucceeds(getDoc(doc(anon.firestore(), path)));
  await assertFails(setDoc(doc(anon.firestore(), path), { x: 1 }));
  await assertFails(setDoc(doc(donationAdmin.firestore(), path), { x: 1 }));
  // An admin still has to satisfy validTimelineConfig.
  await assertFails(setDoc(doc(admin.firestore(), path), { nonsense: true }));
});

test('role claim reservations are closed to every client', async () => {
  for (const path of ['role_claim_operations/op1', 'role_claim_targets/uid-x']) {
    await assertFails(getDoc(doc(admin.firestore(), path)));
    await assertFails(setDoc(doc(admin.firestore(), path), { x: 1 }));
  }
});
