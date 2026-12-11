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
