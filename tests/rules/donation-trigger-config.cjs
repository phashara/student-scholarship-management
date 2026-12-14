const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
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
  const callables = ['submitDonation', 'getDonationThankYouSlip', 'getDonationTaxDetails',
    'updateDonationWorkflowStatus', 'amendDonation', 'releaseSlipHash', 'upsertScholarshipFund',
    'createFundQrUploadUrl', 'createSlipUploadUrl', 'getDonationAmendments',
    'getDonationSlipImage', 'attachDonationSlip', 'recordDonationPageVisit'];
  for (const name of callables) {
    const fn = fns[name];
    assert.ok(fn, `${name} is not exported`);
    assert.deepEqual(fn.__endpoint.region, ['asia-southeast1'], name);
    assert.ok(Number.isFinite(fn.__endpoint.maxInstances),
      `${name} has no maxInstances, so one caller can fan it out without limit`);
  }

  // App Check cannot be read back from the manifest: firebase-functions 6.6.0
  // emits a bare `callableTrigger: {}`, so every runtime assertion on it falls
  // through and would pass with the option deleted from every callable.
  // It is the control the spec calls the most urgent, so it is asserted
  // against the source instead, where it is visible.
  const src = fs.readFileSync('functions/src/donations/index.ts', 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
  const declared = (src.match(/onCall\(/g) || []).length;
  const enforced = (src.match(/enforceAppCheck:\s*true/g) || []).length;
  assert.equal(declared, callables.length, 'a callable was added without a config test');
  assert.equal(enforced, declared,
    `${declared} callables but ${enforced} enforce App Check`);
  assert.equal(/enforceAppCheck:\s*false/.test(src), false);
});
