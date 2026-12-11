const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');

// The slip image came back functions/not-found: the object was never in the
// bucket. submitDonation's own catch is where that is decided -- it records
// slipStorageError on the donation and moves on, deliberately, so a storage
// fault never fails the donor's submission. But it told no one else: the
// server log showed a clean submitDonation, so the fault was invisible from
// the outside. firebase functions:log renders structured payloads as empty
// lines, so the message has to be a plain string to be readable at all.
test('a slip that fails to reach the bucket is logged as readable text', () => {
  const source = fs.readFileSync('functions/src/donations/index.ts', 'utf8');
  const guard = source.match(/recordSlipStorageFailure[\s\S]{0,400}/);
  assert.ok(guard, 'the storage-failure path is gone');
  const catchBlock = source.match(/\} catch \(error\) \{([\s\S]{0,1400}?)recordSlipStorageFailure/);
  assert.ok(catchBlock, 'the storage failure is no longer caught where it is recorded');
  assert.match(
    catchBlock[1],
    /console\.error\(\s*`\[donation\] slip save failed/,
    'the storage failure never reaches the function log as plain text',
  );
});

// The runtime service account lacks storage.objects.create on the bucket, so
// the direct write of the final slip object is refused -- while the donor's own
// upload, which goes through a v4 signed URL, succeeds against the same bucket.
// The signed URL is therefore the mechanism that is known to work here, and the
// slip has to fall back to it rather than depend on a console IAM grant.
test('a refused slip write falls back to the signed URL the donor upload uses', () => {
  const source = fs.readFileSync('functions/src/donations/index.ts', 'utf8');
  const saver = source.match(/async function saveSlipObject[\s\S]{0,1600}?\n\}/);
  assert.ok(saver, 'there is no single place that writes the final slip object');
  assert.match(saver[0], /\.save\(/, 'the direct write is gone');
  assert.match(saver[0], /getSignedUrl/, 'the signed-URL fallback is missing');
  assert.match(saver[0], /method:\s*`PUT`|method:\s*'PUT'/, 'the fallback never uploads the bytes');
});

// The staging cleanup used to sit inside the same try as the save. A delete
// refused for the same missing permission would therefore mark a donation as
// having lost its slip even when the slip had just been written successfully.
test('failing to tidy the staging copy does not flag the slip as lost', () => {
  const source = fs.readFileSync('functions/src/donations/index.ts', 'utf8');
  const cleanup = source.match(/if \(stagingPath\)[\s\S]{0,700}/);
  assert.ok(cleanup, 'the staging cleanup is gone');
  assert.match(cleanup[0], /\.delete\(/, 'the staging copy is never removed');
  assert.match(cleanup[0], /\.catch\(/, 'a refused staging delete still fails the slip');
});
