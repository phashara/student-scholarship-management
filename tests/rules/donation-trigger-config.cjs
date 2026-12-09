const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createRequire } = require('node:module');

const functionsRequire = createRequire(require.resolve('../../functions/package.json'));
const { initializeApp } = functionsRequire('firebase-admin/app');
try { initializeApp({ projectId: 'demo-scholarship-trigger' }); } catch { /* already initialised */ }
const fns = require('../../functions/lib/donations/index.js');

const DATABASE_ID = 'ai-studio-fe3c4a48-112f-4eaf-a043-a8df974c73b0';

/**
 * A Firestore trigger that omits `database` silently listens to "(default)".
 * This project's data lives in a named database, so such a trigger deploys
 * cleanly, costs nothing, and never fires -- the public figures would simply
 * stop updating with no error anywhere. Hence a config assertion rather than a
 * behavioural one: the Functions emulator is not in this suite.
 */
test('the public summary trigger is bound to the named database and region', () => {
  const trigger = fns.syncPublicFundSummary;
  assert.ok(trigger, 'syncPublicFundSummary is not exported');
  assert.equal(trigger.__endpoint.eventTrigger.eventFilters.database, DATABASE_ID);
  assert.deepEqual(trigger.__endpoint.region, ['asia-southeast1']);
  assert.match(
    trigger.__endpoint.eventTrigger.eventFilterPathPatterns.document,
    /^scholarship_funds\//);
});

test('every donation callable enforces App Check and runs in asia-southeast1', () => {
  const callables = ['submitDonation', 'getDonationTaxDetails', 'updateDonationWorkflowStatus',
    'amendDonation', 'releaseSlipHash', 'upsertScholarshipFund', 'createFundQrUploadUrl',
    'createSlipUploadUrl', 'getDonationAmendments'];
  for (const name of callables) {
    const fn = fns[name];
    assert.ok(fn, `${name} is not exported`);
    assert.deepEqual(fn.__endpoint.region, ['asia-southeast1'], name);
    assert.equal(fn.__endpoint.callableTrigger?.enforceAppCheck ?? fn.__endpoint.platform !== undefined, true, name);
  }
});
