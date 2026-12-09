const { test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { createRequire } = require('node:module');

const functionsRequire = createRequire(require.resolve('../../functions/package.json'));
const { initializeApp, deleteApp } = functionsRequire('firebase-admin/app');
const { getFirestore } = functionsRequire('firebase-admin/firestore');
const { createDonationService } = require('../../functions/lib/donations/service.js');

const endpoint = process.env.FIRESTORE_EMULATOR_HOST;
assert.match(endpoint || '', /^(127\.0\.0\.1|localhost):\d+$/, 'needs a loopback Firestore emulator');

const projectId = 'demo-scholarship-upload';
const databaseId = 'ai-studio-fe3c4a48-112f-4eaf-a043-a8df974c73b0';
let app, db, service;

// Stands in for the v4 signing call, which needs an IAM grant no test has.
const fakeSigner = async (path, contentType) => `https://signed.example/${path}?ct=${contentType}`;

const ask = (contentType, ip = '10.0.0.1', signer = fakeSigner) =>
  service.createSlipUpload(ip, { contentType }, signer);

before(() => {
  app = initializeApp({ projectId }, 'donation-upload');
  db = getFirestore(app, databaseId);
  service = createDonationService({ db });
});
after(async () => { await db?.terminate(); if (app) await deleteApp(app); });

beforeEach(async () => {
  const res = await fetch(
    `http://${endpoint}/emulator/v1/projects/${projectId}/databases/${databaseId}/documents`,
    { method: 'DELETE' });
  assert.equal(res.ok, true, await res.text());
});

test('returns a staging path and an expiry about ten minutes out', async () => {
  const out = await ask('image/jpeg');
  assert.match(out.stagingPath, /^staging_slips\//);
  const mins = (Date.parse(out.expiresAt) - Date.now()) / 60000;
  assert.ok(mins > 8 && mins < 12, `got ${mins} minutes`);
  assert.match(out.uploadUrl, /^https:\/\/signed\.example\//);
});

test('the signed url binds the content type, so another type cannot be uploaded', async () => {
  const out = await ask('image/png');
  assert.match(out.uploadUrl, /ct=image%2Fpng|ct=image\/png/);
  assert.equal(out.contentType, 'image/png');
});

test('a content type other than jpeg or png is rejected', async () => {
  for (const ct of ['application/pdf', 'image/gif', 'image/svg+xml', 'text/html', '', undefined, null]) {
    await assert.rejects(() => ask(ct), undefined, String(ct));
  }
});

test('staging paths are unguessable and never collide', async () => {
  const paths = new Set();
  for (let i = 0; i < 20; i += 1) paths.add((await ask('image/png')).stagingPath);
  assert.equal(paths.size, 20);
  for (const path of paths) {
    // A path a stranger could guess is a path they could overwrite.
    assert.match(path, /^staging_slips\/[0-9a-f-]{36}\.(png|jpg)$/);
  }
});

test('the staging path stays inside the staging prefix whatever the type', async () => {
  for (const ct of ['image/png', 'image/jpeg']) {
    const { stagingPath } = await ask(ct);
    assert.equal(stagingPath.includes('..'), false);
    assert.equal(stagingPath.startsWith('staging_slips/'), true);
  }
});

test('the 31st call from one ip within an hour is rejected but the 30th is not', async () => {
  for (let i = 0; i < 30; i += 1) await ask('image/png', '1.2.3.4');
  await assert.rejects(() => ask('image/png', '1.2.3.4'), (e) => e.code === 'resource-exhausted');
});

test('a different ip is not affected by another ip hitting the limit', async () => {
  for (let i = 0; i < 30; i += 1) await ask('image/png', '1.2.3.4');
  await assert.doesNotReject(() => ask('image/png', '5.6.7.8'));
});

test('a rejected content type does not consume the ip budget', async () => {
  for (let i = 0; i < 5; i += 1) await assert.rejects(() => ask('image/gif', '9.9.9.9'));
  for (let i = 0; i < 30; i += 1) await ask('image/png', '9.9.9.9');
  await assert.rejects(() => ask('image/png', '9.9.9.9'), (e) => e.code === 'resource-exhausted');
});

test('a missing ip is treated as one bucket rather than as no limit', async () => {
  for (let i = 0; i < 30; i += 1) await ask('image/png', '');
  await assert.rejects(() => ask('image/png', ''), (e) => e.code === 'resource-exhausted');
});

test('with no signer the path still comes back for the fallback upload', async () => {
  const out = await service.createSlipUpload('10.0.0.2', { contentType: 'image/png' });
  assert.match(out.stagingPath, /^staging_slips\//);
  assert.equal(out.uploadUrl, null);
});
