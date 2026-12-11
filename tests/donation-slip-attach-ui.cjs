const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');

// Repairing a lost slip has to be possible from the screen where staff see the
// loss. Until now the only options were to invent a second donation -- which
// would double the fund -- or to leave the record without its evidence.
test('the callable that attaches a slip is admin-only and writes the object itself', () => {
  const source = fs.readFileSync('functions/src/donations/index.ts', 'utf8');
  const callable = source.match(/export const attachDonationSlip = onCall\([\s\S]{0,3000}?\n\);/);
  assert.ok(callable, 'there is no attachDonationSlip callable');
  assert.match(callable[0], /staffActor\(request\)/, 'the callable does not identify the staff member');
  assert.match(callable[0], /attachSlip\(/, 'the callable never reaches the service');
  assert.match(callable[0], /saveSlipObject\(/, 'the new slip is never written to the bucket');
  assert.match(callable[0], /recordSlipStorageFailure/, 'a failed write is not recorded');
});

test('staff can attach a slip from the admin screen, with a reason', () => {
  const service = fs.readFileSync('src/donation/adminService.ts', 'utf8');
  assert.match(service, /attachDonationSlip/, 'the client cannot call the attach function');
  const modal = fs.readFileSync('src/donation/admin/DonationSlipAttachModal.tsx', 'utf8');
  assert.match(modal, /type="file"/, 'there is no way to choose the slip image');
  assert.match(modal, /reason/, 'the reason is not collected');
  assert.match(modal, /resizeSlipImage/, 'the image is sent without being resized');
  const dashboard = fs.readFileSync('src/donation/admin/DonationAdminDashboard.tsx', 'utf8');
  assert.match(dashboard, /DonationSlipAttachModal/, 'the dashboard never opens it');
  assert.match(dashboard, /slipStorageError/, 'the button is not tied to a donation that lost its slip');
});

// The donor's form said "สำเร็จ" and opened the printable slip whether or not
// the image had reached the bucket -- which, for an afternoon, it never had.
// The donor walked away with a slip that implied the faculty held their
// evidence. The success screen must wait for the server to confirm it.
test('the form does not claim success until the server confirms the slip is stored', () => {
  const fn = fs.readFileSync('functions/src/donations/index.ts', 'utf8');
  // Matched to the end of the file rather than with a fixed window: a window
  // that has to be widened every time the function grows is a test that fails
  // for the wrong reason, which it did three times while this was written.
  const submit = fn.match(/export const submitDonation = onCall\([\s\S]*?\n\);/);
  assert.ok(submit, 'submitDonation is gone');
  assert.match(submit[0], /slipStored/, 'the callable never says whether the slip was stored');

  const types = fs.readFileSync('src/donation/types.ts', 'utf8');
  assert.match(types, /slipStored/, 'the client result type drops it');

  const app = fs.readFileSync('src/donation/DonateApp.tsx', 'utf8');
  assert.match(app, /slipStored/, 'the page opens the thank-you slip without checking it');
});

// The slip printed the digits the donor typed next to the words the server
// wrote. They agree until the record is amended, and then the donor's only
// artifact contradicts the donation it stands for.
test('the thank-you slip prints the figures the record holds', () => {
  const modal = fs.readFileSync('src/donation/form/ThankYouSlipModal.tsx', 'utf8');
  const data = modal.match(/const slipData = \{[\s\S]{0,700}?\};/);
  assert.ok(data, 'the slip data block is gone');
  assert.doesNotMatch(data[0], /input\.amount/, 'the amount still comes from the form');
  assert.doesNotMatch(data[0], /input\.transferDate/, 'the transfer date still comes from the form');
  assert.doesNotMatch(data[0], /input\.donorDisplayName/, 'the donor name still comes from the form');
  assert.match(data[0], /result\.amountSatang/, 'the amount is not read from the record');
});
