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
