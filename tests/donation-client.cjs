const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const { stripTypeScriptTypes } = require('node:module');

function loadTs(path, names) {
  const source = stripTypeScriptTypes(fs.readFileSync(path, 'utf8'))
    .replace(/import[\s\S]*?from ['"][^'"]+['"];?/g, '')
    .replace(/export /g, '');
  return vm.runInNewContext(`${source}\n({${names.join(',')}})`, {
    console, setTimeout, clearTimeout, Promise, Error,
  });
}

const loaded = loadTs('src/donation/formErrors.ts', ['donationFormErrors', 'isValidThaiTaxId']);

// Objects built inside the node:vm realm carry that realm's Object.prototype,
// so deepStrictEqual rejects them against a plain object built here even when
// the contents match. Re-homing the result keeps the assertions readable.
const c = {
  isValidThaiTaxId: loaded.isValidThaiTaxId,
  donationFormErrors: (input) => ({ ...loaded.donationFormErrors(input) }),
};

const base = () => ({
  fundId: 'f1',
  academicYear: '2569',
  taxTrack: 'no_tax_deduction',
  donorDisplayName: 'ผู้บริจาคทดสอบ',
  isAnonymousPublic: false,
  amount: '1500.50',
  transferDate: '2026-12-09',
  transferTime: '13:45',
  pdpaConsent: true,
  // Asked of both tracks: the faculty issues a receipt for every donation and
  // posts it, so it needs somewhere to post it to.
  taxReceiptName: 'นายทดสอบ ใจดี',
  receiptDeliveryAddress: '99 ถนนทดสอบ พิษณุโลก 65000',
  phone: '0812345678',
});

const track1 = () => ({
  ...base(),
  taxTrack: 'tax_deduction',
  donorPhone: '0812345678',
  entityType: 'individual',
  taxReceiptName: 'นายทดสอบ ใจดี',
  taxId: '1234567890121',
  receiptDeliveryAddress: '99 ถนนทดสอบ พิษณุโลก 65000',
  phone: '0812345678',
  deliveryPreference: 'postal',
});

test('a valid form of each track reports no errors', () => {
  assert.deepEqual(c.donationFormErrors(base()), {});
  assert.deepEqual(c.donationFormErrors(track1()), {});
});

test('track 2 carrying a taxpayer id reports an error before submitting', () => {
  const e = c.donationFormErrors({ ...base(), taxId: '1234567890121' });
  assert.ok(e.taxId, 'a taxpayer id on the no-deduction track was accepted');
});

test('track 2 must give a name, an address and a phone for the receipt', () => {
  for (const field of ['taxReceiptName', 'receiptDeliveryAddress', 'phone']) {
    const e = c.donationFormErrors({ ...base(), [field]: '' });
    assert.ok(e[field], `${field} was not required on the no-deduction track`);
  }
});

test('track 2 is not asked for the entity type or the delivery preference', () => {
  // Those two exist for the deduction. Requiring them of a donor who declined
  // it would ask for paperwork nobody files.
  const e = c.donationFormErrors(base());
  assert.equal(e.entityType, undefined);
  assert.equal(e.deliveryPreference, undefined);
});

test('track 1 requires taxId, address and phone', () => {
  const e = c.donationFormErrors({
    ...track1(), taxId: '', receiptDeliveryAddress: '', donorPhone: '', phone: '',
  });
  assert.ok(e.taxId);
  assert.ok(e.receiptDeliveryAddress);
  assert.ok(e.donorPhone);
});

test('a comma-formatted amount is accepted and zero is not', () => {
  assert.equal(c.donationFormErrors({ ...base(), amount: '1,000' }).amount, undefined);
  assert.ok(c.donationFormErrors({ ...base(), amount: '0' }).amount);
  assert.ok(c.donationFormErrors({ ...base(), amount: '-5' }).amount);
  assert.ok(c.donationFormErrors({ ...base(), amount: 'หนึ่งพัน' }).amount);
  assert.ok(c.donationFormErrors({ ...base(), amount: '' }).amount);
});

test('an amount with more than two decimals is rejected rather than silently rounded', () => {
  assert.ok(c.donationFormErrors({ ...base(), amount: '100.555' }).amount);
  assert.equal(c.donationFormErrors({ ...base(), amount: '100.5' }).amount, undefined);
});

test('pdpa consent is required', () => {
  assert.ok(c.donationFormErrors({ ...base(), pdpaConsent: false }).pdpaConsent);
});

test('a taxId that fails the checksum is caught before submitting', () => {
  assert.equal(c.isValidThaiTaxId('1234567890121'), true);
  assert.equal(c.isValidThaiTaxId('1234567890122'), false);
  assert.equal(c.isValidThaiTaxId('123456789012'), false);
  assert.equal(c.isValidThaiTaxId('12345678901a1'), false);
  assert.ok(c.donationFormErrors({ ...track1(), taxId: '1234567890122' }).taxId);
});

test('a transfer date or time in the wrong shape is caught', () => {
  assert.ok(c.donationFormErrors({ ...base(), transferDate: '09/12/2026' }).transferDate);
  assert.ok(c.donationFormErrors({ ...base(), transferTime: '25:00' }).transferTime);
  assert.ok(c.donationFormErrors({ ...base(), transferTime: '1:45' }).transferTime);
});

test('a transfer date in the future is refused', () => {
  const tomorrow = new Date(Date.now() + 36 * 60 * 60 * 1000).toISOString().slice(0, 10);
  assert.ok(c.donationFormErrors({ ...base(), transferDate: tomorrow }).transferDate);
});

test('an over-long free-text field is caught at the same limits as the server', () => {
  assert.ok(c.donationFormErrors({ ...base(), wishMessage: 'ก'.repeat(1001) }).wishMessage);
  assert.equal(c.donationFormErrors({ ...base(), wishMessage: 'ก'.repeat(1000) }).wishMessage, undefined);
  assert.ok(c.donationFormErrors({ ...base(), donorDisplayName: 'ก'.repeat(201) }).donorDisplayName);
  assert.ok(c.donationFormErrors({ ...track1(), receiptDeliveryAddress: 'ก'.repeat(1001) }).receiptDeliveryAddress);
});

test('a malformed email is caught but an empty one is fine', () => {
  assert.ok(c.donationFormErrors({ ...base(), donorEmail: 'not-an-email' }).donorEmail);
  assert.equal(c.donationFormErrors({ ...base(), donorEmail: '' }).donorEmail, undefined);
  assert.equal(c.donationFormErrors({ ...base(), donorEmail: 'a@b.ac.th' }).donorEmail, undefined);
});

test('a fund must be chosen', () => {
  assert.ok(c.donationFormErrors({ ...base(), fundId: '' }).fundId);
});

test('track 1 needs an entity type and a delivery preference from the known sets', () => {
  assert.ok(c.donationFormErrors({ ...track1(), entityType: 'alien' }).entityType);
  assert.ok(c.donationFormErrors({ ...track1(), deliveryPreference: 'carrier-pigeon' }).deliveryPreference);
});

// spec 7.9: the donation entry must not read the student applicant list. A
// permanent test rather than a one-off grep, because the thing that would
// reintroduce it is someone copying a listener out of the main app later.
/** Every .ts/.tsx/.html file under the given roots, recursively. */
function sourceFiles(roots) {
  const found = [];
  const walk = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = `${dir}/${entry.name}`;
      if (entry.isDirectory()) { walk(full); continue; }
      if (/\.(ts|tsx|html)$/.test(entry.name)) found.push(full);
    }
  };
  for (const root of roots) if (fs.existsSync(root)) walk(root);
  return found;
}

/** Block, line and HTML comments removed, so a collection named only in a
 * comment explaining why it must not be read does not fail these checks. */
function stripComments(source) {
  return source
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/^\s*\/\/.*$/gm, '')
    .replace(/<!--[\s\S]*?-->/g, '');
}

test('no donation source reads public_applications outside comments', () => {
  const offenders = sourceFiles(['src/donation', 'donate'])
    .filter((file) => stripComments(fs.readFileSync(file, 'utf8')).includes('public_applications'));
  assert.deepEqual([...offenders], []);
});

// Task 16 step 2, as a standing test rather than a one-off grep: the taxpayer
// id and the receipt address live in a collection every client is denied, and
// the only way to them is the audited callable. A direct query would be the
// unaudited back door the whole design exists to prevent (spec 6.4).
test('no client code names the tax collection outside comments', () => {
  const offenders = [];
  for (const file of sourceFiles(['src', 'donate'])) {
    const code = stripComments(fs.readFileSync(file, 'utf8'));
    if (code.includes('donation_tax_details')) offenders.push(file);
  }
  assert.deepEqual([...offenders], []);
});

test('the admin client reaches tax details and the amendment trail only by callable', () => {
  const admin = fs.readFileSync('src/donation/adminService.ts', 'utf8');
  for (const name of ['getDonationTaxDetails', 'getDonationAmendments']) {
    assert.ok(admin.includes(`httpsCallable`), 'callables are used');
    assert.ok(admin.includes(name), `${name} is wired`);
  }
  // donation_amendments is read:if false, so a collection() on it would fail
  // at runtime for every staff member -- catch it here instead.
  assert.equal(stripComments(admin).includes("'donation_amendments'"), false);
});

test('the client validation limits match the server validator field for field', () => {
  const server = fs.readFileSync('functions/src/donations/validation.ts', 'utf8');
  const client = fs.readFileSync('src/donation/formErrors.ts', 'utf8');
  // Each pair is (field, limit) the two files must agree on. A limit that
  // drifts lets the form accept something the callable then refuses, with
  // nothing on screen to explain it.
  for (const [field, limit] of [['donorDisplayName', 200], ['wishMessage', 1000],
    ['alumniNote', 500], ['taxReceiptName', 300], ['receiptDeliveryAddress', 1000]]) {
    assert.ok(new RegExp(`${field}'?,?\\s*:?\\s*${limit}`).test(server), `server ${field}`);
    assert.ok(new RegExp(`'${field}',\\s*${limit}`).test(client), `client ${field}`);
  }
});

// Found by loading the donor page and watching it: the Firestore client
// retries forever, so without this cap the donor sees the loading line and
// never learns the connection failed.
const timeoutMod = loadTs('src/donation/utils/withTimeout.ts', ['withTimeout']);

test('a slow load is turned into an error the donor can act on', async () => {
  const never = new Promise(() => {});
  await assert.rejects(
    () => timeoutMod.withTimeout(never, 20, 'fund-load-timeout'),
    (e) => e.message === 'fund-load-timeout');
});

test('a result that arrives in time passes straight through', async () => {
  assert.equal(await timeoutMod.withTimeout(Promise.resolve('ok'), 1000, 'x'), 'ok');
});

test('the original failure is reported, not the timeout', async () => {
  await assert.rejects(
    () => timeoutMod.withTimeout(Promise.reject(new Error('permission-denied')), 1000, 'x'),
    (e) => e.message === 'permission-denied');
});

test('the donor page caps the wait rather than spinning forever', () => {
  const source = fs.readFileSync('src/donation/donationService.ts', 'utf8');
  assert.ok(source.includes('withTimeout('), 'fetchPublicFunds is wrapped');
  assert.ok(/FUND_LOAD_TIMEOUT_MS = \d/.test(source), 'the cap is a named constant');
});

// C1 from the final review: both client services built their own Firestore
// handle from VITE_FIREBASE_DATABASE_ID, a variable defined in no .env, no
// workflow and no example file. getFirestore(app) with one argument is the
// (default) database, which this project does not use -- the donor page and
// the staff dashboard both queried an empty database in production while every
// test passed, because the emulator tests construct their own handle.
test('no donation client module builds its own Firestore handle', () => {
  const offenders = [];
  for (const file of sourceFiles(['src/donation'])) {
    const code = stripComments(fs.readFileSync(file, 'utf8'));
    if (/getFirestore\s*\(/.test(code)) offenders.push(file);
    if (/VITE_FIREBASE_DATABASE_ID/.test(code)) offenders.push(`${file} (undefined env var)`);
  }
  assert.deepEqual([...offenders], []);
});

test('the donation services use the shared db, which carries the named database', () => {
  for (const file of ['src/donation/donationService.ts', 'src/donation/adminService.ts']) {
    const code = fs.readFileSync(file, 'utf8');
    assert.ok(/import\s*\{[^}]*\bdb\b[^}]*\}\s*from\s*['"]\.\.\/firebase['"]/.test(code),
      `${file} must take db from src/firebase.ts`);
  }
  const shared = fs.readFileSync('src/firebase.ts', 'utf8');
  assert.ok(shared.includes('firestoreDatabaseId'), 'the shared module reads the named database id');
});

// C2 from the final review: the slip modal lived inside DonationForm while
// DonateApp swapped the form out for a "done" panel in the same commit, so
// React unmounted the form and the modal with it -- the donor never saw the
// printable slip at all. With no email and no lookup page, that slip is the
// only thing they take away, so it must be rendered by whatever survives the
// submit, not by the component being replaced.
test('the thank-you slip is rendered by the component that survives submitting', () => {
  const form = stripComments(fs.readFileSync('src/donation/form/DonationForm.tsx', 'utf8'));
  assert.equal(form.includes('ThankYouSlipModal'), false,
    'the form is unmounted on success and cannot host the slip');

  const app = stripComments(fs.readFileSync('src/donation/DonateApp.tsx', 'utf8'));
  assert.ok(app.includes('ThankYouSlipModal'), 'DonateApp hosts the slip');
  // It must hang off the same state that marks the submit complete, or it can
  // be swapped away by the very render that sets that state.
  assert.ok(/done\s*&&[\s\S]{0,400}ThankYouSlipModal|done\s*\?[\s\S]{0,600}ThankYouSlipModal/.test(app),
    'the slip is tied to the done state');
});

// I2 from the final review: the dashboard's status and fund filters each pair
// a where() with an orderBy(), which Firestore serves only from a composite
// index. None was declared, so every filtered view failed with
// FAILED_PRECONDITION and the raw message landed next to the "this account may
// lack permission" copy -- staff would read it as a permissions problem.
test('every filtered donation query has a composite index declared', () => {
  const declared = JSON.parse(fs.readFileSync('firestore.indexes.json', 'utf8')).indexes
    .map((index) => `${index.collectionGroup}:${index.fields.map((f) => f.fieldPath).join(',')}`);

  for (const needed of [
    'donations:workflowStatus,createdAt',
    'donations:fundId,createdAt',
    'donation_amendments:donationId,amendedAt',
  ]) {
    assert.ok(declared.includes(needed), `missing index ${needed}`);
  }

  const config = JSON.parse(fs.readFileSync('firebase.json', 'utf8'));
  assert.equal(config.firestore.indexes, 'firestore.indexes.json',
    'declared indexes that firebase.json does not deploy are no indexes at all');
});

// The printed form used to pull the slip out of the bucket with getBlob,
// which a browser allows only once a CORS rule is set on that bucket by hand
// -- a console step outside this repository. While it is missing every form
// prints with an empty slip box. Nothing in the donation client may reach the
// bucket directly again, or the prerequisite comes back.
test('no donation client code downloads from the bucket directly', () => {
  for (const file of sourceFiles(['src/donation'])) {
    const code = stripComments(fs.readFileSync(file, 'utf8'));
    assert.equal(/\bgetBlob\s*\(/.test(code), false, `${file} downloads from the bucket`);
    // getDownloadURL would equally need CORS. fundQrUrl builds a public media
    // URL by hand for the QR, which is a world-readable object on the donor
    // page and a different thing from the private slip.
    assert.equal(/getDownloadURL\s*\(/.test(code), false, `${file} builds a download URL`);
  }
});

test('the print modal asks the callable for the slip', () => {
  const src = require('node:fs')
    .readFileSync('src/donation/admin/DonationIntakePrintModal.tsx', 'utf8');
  assert.ok(/loadSlipImage\(\s*\{\s*donationId/.test(stripComments(src)));
});

// The donation system shipped with no way in. Nothing in the scholarship app
// linked to /donate/, so a donor arriving at the faculty's site could not
// reach it without being told the URL first -- a page nobody can find is a
// page that does not exist. The link lives in the footer, which every view of
// the app renders.
test('the scholarship app offers a way into the donation page', () => {
  const app = fs.readFileSync('src/App.tsx', 'utf8');
  const link = app.match(/href="\.\/donate\/"[\s\S]{0,900}?<\/a>/);
  assert.ok(link, 'nothing in src/App.tsx links to the donation page');
  assert.match(link[0], /บริจาค/, 'the link does not say in Thai where it goes');
});

// The print modal still told staff to go and set a CORS rule on the bucket
// when the slip could not be fetched. That instruction stopped being true the
// moment the image started coming through a callable: there is no CORS rule
// to set any more, so the advice sends whoever reads it to a console page
// that cannot help them, for a cause that is no longer possible.
test('no user-facing text in the donation UI tells anyone to configure CORS', () => {
  for (const file of sourceFiles(['src/donation'])) {
    const body = fs.readFileSync(file, 'utf8')
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/^\s*\/\/.*$/gm, '');
    assert.doesNotMatch(body, /CORS/i, `${file} still tells the reader about CORS`);
    assert.doesNotMatch(body, /prerequisite P4/i, `${file} still cites prerequisite P4`);
  }
});

// The faculty issues a receipt for every donation, whichever track the donor
// chose. So "do you want a receipt?" offered the donor something that is not
// theirs to decline, and implied a donor who answers no gets no receipt. The
// only thing the answer decides is whether a taxpayer id has to be collected,
// which is the donor's own choice to claim the deduction.
test('the donor is asked about the tax deduction, not about getting a receipt', () => {
  const form = fs.readFileSync('src/donation/form/DonationForm.tsx', 'utf8');
  const question = form.match(/ลดหย่อนภาษีหรือไม่/);
  assert.ok(question, 'the form no longer asks about the tax deduction at all');
  assert.doesNotMatch(form, /ต้องการใบเสร็จ/, 'the form still offers the donor a receipt');
  const errors = fs.readFileSync('src/donation/formErrors.ts', 'utf8');
  assert.doesNotMatch(errors, /ต้องการใบเสร็จ/, 'the validation message still offers a receipt');
});

// The receipt fieldset was shown only to donors claiming the deduction, so a
// donor who declined it gave no address -- and the faculty, which issues a
// receipt for every donation and posts it, had nowhere to post it to. The
// fieldset is now shown to both, with the deduction's own fields gated inside.
test('the receipt fieldset is shown to both tracks', () => {
  const form = fs.readFileSync('src/donation/form/DonationForm.tsx', 'utf8');
  assert.doesNotMatch(
    form,
    /taxTrack === 'tax_deduction' && \(\s*<TaxTrackFields/,
    'the receipt fieldset is still hidden from donors who declined the deduction',
  );
  assert.match(form, /<TaxTrackFields/, 'the receipt fieldset is not rendered at all');
});

test('the taxpayer id is asked only of donors claiming the deduction', () => {
  const fields = fs.readFileSync('src/donation/form/TaxTrackFields.tsx', 'utf8');
  const gate = fields.match(/\{\s*showTaxFields\s*&&/);
  assert.ok(gate, 'TaxTrackFields does not gate the deduction-only fields');
  // and the note no longer tells donors the faculty is not the issuer
  assert.doesNotMatch(fields, /คณะไม่ได้เป็นผู้ออกใบเสร็จ/);
});

test('a donation that declined the deduction still carries receipt details, and no taxpayer id', () => {
  const service = fs.readFileSync('src/donation/donationService.ts', 'utf8');
  // The receipt fields are set unconditionally; only the deduction's own
  // fields sit inside the track check, so a declining donor's payload can
  // never carry a taxpayer id.
  const guarded = service.match(/if \(input\.taxTrack === 'tax_deduction'\) \{([\s\S]*?)\n  \}/);
  assert.ok(guarded, 'the deduction-only fields are no longer gated by the track');
  assert.match(guarded[1], /taxId/, 'the taxpayer id is set outside the deduction track');
  const beforeGuard = service.slice(0, service.indexOf("if (input.taxTrack === 'tax_deduction')"));
  assert.match(beforeGuard, /receiptDeliveryAddress/, 'the address is not collected for both tracks');
  assert.doesNotMatch(beforeGuard, /taxId/, 'the taxpayer id is set for both tracks');
});

// The receipt facts moved twice today, and the second move left comments
// behind that still tell the next reader the faculty issues no receipts. A
// wrong comment on the print path is worse than none: the A4 form is exactly
// where someone would act on it.
test('no donation source still says the faculty issues no receipts', () => {
  const files = [
    'src/donation/admin/DonationIntakePrintModal.tsx',
    'src/donation/admin/intakeForm.ts',
  ];
  for (const file of files) {
    const text = fs.readFileSync(file, 'utf8');
    assert.doesNotMatch(text, /issues no receipt|does not issue receipt/, file);
  }
});

// The slip fetch failed in production and left nothing to go on: the catch
// swallowed the error, the message named no reason, and the server log showed
// the callable was never reached -- while the tax-details callable, called
// from the same effect moments earlier, succeeded. A failure this opaque
// cannot be diagnosed from the outside, so the reason has to reach the screen.
test('the slip failure shows the underlying reason instead of swallowing it', () => {
  const modal = fs.readFileSync('src/donation/admin/DonationIntakePrintModal.tsx', 'utf8');
  assert.match(
    modal,
    /loadSlipImage\([\s\S]{0,400}?\} catch \(\w+\)/,
    'the slip error is still discarded without being read',
  );
  assert.match(modal, /setSlipError/, 'the slip error reason is never stored');
  assert.match(modal, /\{slipError/, 'the slip error reason is never rendered');
  assert.match(modal, /console\.error/, 'the slip error never reaches the console');
});

// The slip fetch returned functions/not-found: the object is not in the bucket.
// submitDonation already handles that case -- it writes slipStorageError on the
// donation when the final save throws -- but nothing ever showed that field, so
// the one record of why the slip is gone sat in Firestore unread while both the
// donor's slip and the reason were effectively lost.
test('a donation carries its slip storage error, and the print modal shows it', () => {
  const service = fs.readFileSync('src/donation/adminService.ts', 'utf8');
  assert.match(service, /slipStorageError\?:\s*string/, 'DonationRow drops the stored reason');
  const modal = fs.readFileSync('src/donation/admin/DonationIntakePrintModal.tsx', 'utf8');
  assert.match(modal, /donation\.slipStorageError/, 'the print modal never shows the stored reason');
});

// The signed-URL upload failing silently fell back to sending the bytes inline,
// which is why staging_slips/ was empty while the donation looked fine: nobody
// -- not the donor, not the log, not the next engineer -- was told the upload
// had been refused. That silence hid a permission fault for an afternoon.
test('an upload that falls back to inline bytes says so', () => {
  const service = fs.readFileSync('src/donation/donationService.ts', 'utf8');
  const fallback = service.match(/\} catch[\s\S]{0,500}?bytesBase64/);
  assert.ok(fallback, 'the inline fallback is gone');
  assert.match(fallback[0], /catch \(\w+\)/, 'the upload failure is still discarded unread');
  assert.match(fallback[0], /console\.warn|console\.error/, 'the upload failure is never reported');
});
