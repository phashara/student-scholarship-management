const test = require('node:test');
const assert = require('node:assert');

// I1 from the final review: the donation callables trusted the claims baked
// into the ID token and never asked Auth whether the caller is still
// authorised. A staff member whose claim is revoked and whose account is
// disabled keeps a valid token for up to an hour, and during that hour
// getDonationTaxDetails still hands back 13-digit taxpayer ids. Phase 0's
// callables already check this; the donation ones did not.
const { verifiedStaffActor } = require('../functions/lib/donations/actor.js');

const HOUR = 60 * 60 * 1000;
const authTime = Math.floor((Date.now() - 10 * 60 * 1000) / 1000);

const request = (token = {}) => ({
  auth: { uid: 'u1', token: { email: 'staff@nu.ac.th', email_verified: true, auth_time: authTime, donation_admin: true, ...token } },
});

const fakeAuth = (user) => ({ getUser: async () => user });

const liveUser = (overrides = {}) => ({
  uid: 'u1', email: 'staff@nu.ac.th', emailVerified: true, disabled: false,
  tokensValidAfterTime: new Date(Date.now() - HOUR).toUTCString(),
  customClaims: { donation_admin: true },
  ...overrides,
});

const denied = (e) => e.code === 'permission-denied';

test('a staff member in good standing is allowed through', async () => {
  const actor = await verifiedStaffActor(fakeAuth(liveUser()), request());
  assert.equal(actor.uid, 'u1');
  assert.equal(actor.email, 'staff@nu.ac.th');
  assert.equal(actor.claims.donation_admin, true);
});

test('a disabled account is refused even while its token is still valid', async () => {
  await assert.rejects(
    () => verifiedStaffActor(fakeAuth(liveUser({ disabled: true })), request()), denied);
});

test('an account that lost email verification is refused', async () => {
  await assert.rejects(
    () => verifiedStaffActor(fakeAuth(liveUser({ emailVerified: false })), request()), denied);
});

// The case that matters most: the claim is gone from Auth but still sits in
// the token the browser is holding. The helper reports the live identity and
// the service's requireDonationAdmin is what refuses -- one place decides what
// a role may do, and it now decides on live claims.
test('a revoked claim does not survive into the actor', async () => {
  const actor = await verifiedStaffActor(fakeAuth(liveUser({ customClaims: {} })), request());
  assert.deepEqual({ ...actor.claims }, {},
    'the token claimed donation_admin; Auth no longer does');

  const { createDonationService } = require('../functions/lib/donations/service.js');
  const service = createDonationService({ db: {} });
  await assert.rejects(
    () => service.getTaxDetails(actor, { donationId: 'x', purpose: 'view' }), denied);
});

test('the live claims win over the token claims', async () => {
  const actor = await verifiedStaffActor(
    fakeAuth(liveUser({ customClaims: { admin: true } })),
    request({ donation_admin: true, admin: false }));
  assert.equal(actor.claims.admin, true);
  assert.equal(actor.claims.donation_admin, undefined,
    'a claim removed in Auth must not survive in the actor');
});

test('a session revoked after the token was minted is refused', async () => {
  await assert.rejects(
    () => verifiedStaffActor(
      fakeAuth(liveUser({ tokensValidAfterTime: new Date().toUTCString() })), request()),
    denied);
});

test('an unauthenticated call is refused before Auth is ever asked', async () => {
  let asked = false;
  const auth = { getUser: async () => { asked = true; return liveUser(); } };
  await assert.rejects(() => verifiedStaffActor(auth, {}), (e) => e.code === 'unauthenticated');
  assert.equal(asked, false);
});

test('an Auth outage is reported as unavailable, not as permission denied', async () => {
  const auth = { getUser: async () => { throw new Error('network'); } };
  await assert.rejects(() => verifiedStaffActor(auth, request()), (e) => e.code === 'unavailable');
});

test('a deleted account is refused', async () => {
  const auth = { getUser: async () => { const e = new Error('nope'); e.code = 'auth/user-not-found'; throw e; } };
  await assert.rejects(() => verifiedStaffActor(auth, request()), denied);
});

// The wiring, not just the helper: a callable that still read claims straight
// off the token would be exactly the defect this file exists to close.
const fs = require('node:fs');

test('no staff callable reads its claims straight off the ID token', () => {
  const src = fs.readFileSync('functions/src/donations/index.ts', 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
  assert.equal(/claims:\s*request\.auth\.token/.test(src), false,
    'an actor is being built from token claims instead of live Auth');
  assert.ok(src.includes('verifiedStaffActor(getAuth(), request)'));
  // All nine staff-facing callables: amend, releaseSlipHash, upsertFund,
  // createFundQrUploadUrl, getDonationAmendments, getDonationTaxDetails,
  // getDonationSlipImage, updateDonationWorkflowStatus and attachDonationSlip.
  // The two public ones (submitDonation, createSlipUploadUrl) take no actor at
  // all. The count is the point: a new staff callable that forgets the session
  // check fails here rather than shipping.
  const uses = (src.match(/await staffActor\(request\)/g) || []).length;
  assert.equal(uses, 9, `expected 9 staff callables to verify the session, found ${uses}`);
});

// The 503 the faculty hit when saving the first fund. verifiedStaffActor
// swallowed whatever Auth returned and raised a bare "try again", so a
// service account that cannot read Auth users looked exactly like a network
// blip — and told staff to retry forever. The cause has to reach the operator
// without the caller's identifiers reaching the log.
test('an Auth outage records its cause for the operator, without the caller identity', async () => {
  const logged = [];
  const auth = {
    getUser: async () => {
      const e = new Error('Permission denied on resource project.');
      e.code = 'auth/insufficient-permission';
      throw e;
    },
  };

  await assert.rejects(
    () => verifiedStaffActor(auth, request(), { error: (...args) => logged.push(args) }),
    (e) => e.code === 'unavailable',
  );

  assert.equal(logged.length, 1, 'the Auth failure was never logged');
  const written = JSON.stringify(logged[0]);
  assert.match(written, /auth\/insufficient-permission/, 'the log does not name the Auth error code');
  assert.doesNotMatch(written, /staff@nu\.ac\.th|u1/, 'the log carries the caller identity');
});
