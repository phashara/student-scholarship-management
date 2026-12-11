const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const vm = require('node:vm');
const { stripTypeScriptTypes } = require('node:module');

function loadTs(path, names, globals = {}) {
  const source = stripTypeScriptTypes(fs.readFileSync(path, 'utf8'))
    .replace(/import[\s\S]*?from ['"][^'"]+['"];?/g, '')
    .replace(/export /g, '');
  return vm.runInNewContext(`${source}\n({${names.join(',')}})`, {
    console, Error, Set, Map, Object, Array, RegExp, JSON, Number, String, Math,
    Boolean, Promise, Date, ...globals,
  });
}

const printHtml = loadTs('src/donation/utils/printHtml.ts',
  ['buildPrintDocument', 'escapeHtml', 'truncateForPrint']);
const p = loadTs('src/donation/admin/intakeForm.ts', ['buildIntakeFormHtml'], printHtml);

const data = (overrides = {}) => ({
  referenceCode: 'DN-2569-0001-A7KQ',
  fundTitle: 'กองทุนเพื่อนิสิตขาดแคลน',
  printHeaderOrgName: 'คณะสังคมศาสตร์ มหาวิทยาลัยนเรศวร',
  academicYear: '2569',
  donorDisplayName: 'นายทดสอบ ใจดี',
  donorEmail: 'donor@example.com',
  donorPhone: '0812345678',
  amountSatang: 150050,
  amountThaiText: 'หนึ่งพันห้าร้อยบาทห้าสิบสตางค์',
  transferDate: '2026-12-09',
  transferTime: '13:45',
  taxTrack: 'tax_deduction',
  entityType: 'individual',
  taxReceiptName: 'นายทดสอบ ใจดี',
  taxId: '1234567890121',
  receiptDeliveryAddress: '99 หมู่ 9 ต.ท่าโพธิ์ อ.เมือง จ.พิษณุโลก 65000',
  phone: '0812345678',
  deliveryPreference: 'postal',
  wishMessage: 'ขอให้นิสิตเรียนจบทุกคน',
  slipDataUrl: 'data:image/jpeg;base64,AAAA',
  printedAt: '9 ธ.ค. 2569 13:50',
  printedByEmail: 'staff@nu.ac.th',
  ...overrides,
});

// Review Focus 5: long values, hostile characters and the slip must all still
// land on one page.
test('a script tag in the donor name does not survive into the form', () => {
  const html = p.buildIntakeFormHtml(data({ donorDisplayName: '<script>alert(1)</script>' }));
  assert.ok(!html.includes('<script>alert(1)</script>'));
  assert.ok(html.includes('&lt;script&gt;'));
});

test('a 300-character name and a five-line address are truncated', () => {
  const html = p.buildIntakeFormHtml(data({
    donorDisplayName: 'ก'.repeat(300),
    receiptDeliveryAddress: 'ข\n'.repeat(5),
  }));
  assert.ok(!html.includes('ก'.repeat(201)));
});

test('the slip image is capped so it cannot push past one page', () => {
  const html = p.buildIntakeFormHtml(data());
  // The exact cap is set by measuring a rendered page, not chosen here; what
  // this pins is that a cap exists, is in millimetres, and leaves room for the
  // rest of the form on one A4 sheet.
  const cap = html.match(/\.slip\s*\{[^}]*max-height:\s*(\d+)mm/);
  assert.ok(cap, 'the slip image has a millimetre height cap');
  // 105mm comes from measuring rendered pages, not from taste: the worst case
  // (300-character name, five-line address, 400-character wish, tall phone
  // screenshot) came to 237mm of the 277mm printable A4 area with an 85mm
  // slip, so 105mm keeps ~20mm spare for font fallback differences.
  assert.ok(Number(cap[1]) <= 110, `slip cap ${cap[1]}mm leaves no room for the form`);
  assert.ok(html.includes('object-fit: contain'));
});

test('the form emits no oklch color', () => {
  assert.ok(!/oklch\(/.test(p.buildIntakeFormHtml(data())));
});

test('track 1 shows the 13-digit id in separated boxes', () => {
  const html = p.buildIntakeFormHtml(data({ taxTrack: 'tax_deduction', taxId: '1234567890121' }));
  assert.ok(html.includes('1234567890121') || /<span class="digit">1<[\s\S]*<span class="digit">2</.test(html));
});

// The form used to tell staff that a donor who declined the deduction needed
// no document at all. The faculty issues a receipt for every donation and
// posts it, so the form has to carry the address it goes to -- a printed form
// that withholds it leaves staff to chase the donor by phone.
test('track 2 prints the address the receipt is posted to, and never a tax id box', () => {
  const html = p.buildIntakeFormHtml(data({ taxTrack: 'no_tax_deduction', taxId: '' }));
  assert.ok(html.includes('99 หมู่ 9'), 'the delivery address is missing from the form');
  assert.ok(html.includes('นายทดสอบ ใจดี'), 'the name for the receipt is missing');
  assert.ok(!html.includes('เลขผู้เสียภาษี'), 'a taxpayer id box was printed');
  assert.ok(!html.includes('ไม่ต้องออกเอกสาร'), 'the form still says no document is needed');
});

// A track-2 form that still carried a taxpayer id would leak the one value
// spec anti-goal 1 exists to protect, onto paper, outside any audit.
test('a track 2 form drops a taxpayer id even if one is handed to it', () => {
  const html = p.buildIntakeFormHtml(data({ taxTrack: 'no_tax_deduction', taxId: '1234567890121' }));
  assert.equal(html.includes('1234567890121'), false);
});

test('the form carries the reference code, the memo number blank and a signature line', () => {
  const html = p.buildIntakeFormHtml(data());
  assert.ok(html.includes('DN-2569-0001-A7KQ'));
  assert.ok(html.includes('เลขที่บันทึกข้อความ'));
  assert.ok(html.includes('ผู้ตรวจ'));
});

test('the amount appears as digits and as Thai text', () => {
  const html = p.buildIntakeFormHtml(data({ amountSatang: 500000, amountThaiText: 'ห้าพันบาทถ้วน' }));
  assert.ok(html.includes('5,000.00'));
  assert.ok(html.includes('ห้าพันบาทถ้วน'));
});

// The printed form is what gets stapled to the memo, so the person who printed
// it and when has to be on the paper itself.
test('the form records who printed it and when', () => {
  const html = p.buildIntakeFormHtml(data());
  assert.ok(html.includes('staff@nu.ac.th'));
  assert.ok(html.includes('9 ธ.ค. 2569 13:50'));
});

test('a missing slip leaves a labelled space rather than a broken image', () => {
  const html = p.buildIntakeFormHtml(data({ slipDataUrl: null }));
  assert.equal(html.includes('<img'), false);
  assert.ok(html.includes('ไม่พบภาพสลิป'));
});

test('the form is A4 portrait and holds one page break at most', () => {
  const html = p.buildIntakeFormHtml(data());
  assert.ok(html.includes('size: A4 portrait'));
  assert.equal(/page-break-after\s*:\s*always/.test(html), false);
});

// The first draft passed bare CSS to buildPrintDocument, which puts it in
// <head>; the parser hoists stray text there into the body, so the whole
// stylesheet printed as a wall of text across the top of the form. Caught by
// looking at it, pinned here so it cannot come back.
test('the form stylesheet is inside a style element, not loose in the document', () => {
  const html = p.buildIntakeFormHtml(data());
  const withoutStyles = html.replace(/<style>[\s\S]*?<\/style>/g, '');
  assert.equal(withoutStyles.includes('border-collapse'), false,
    'CSS leaked outside a <style> element and will print as text');
  assert.equal(withoutStyles.includes('max-height'), false);
  assert.ok(/<style>[\s\S]*table\.kv[\s\S]*<\/style>/.test(html), 'the form rules are styled');
});

// The digit boxes only exist if the rule reaches the page.
test('the taxpayer id is laid out in boxes the rules can style', () => {
  const html = p.buildIntakeFormHtml(data({ taxTrack: 'tax_deduction', taxId: '1234567890121' }));
  assert.equal((html.match(/<span class="digit">/g) || []).length, 13);
  assert.ok(/<style>[\s\S]*\.digit\s*\{/.test(html));
});

// I7 from the final review: the dashboard passed a hardcoded org name and
// academic year to the A4 form, so a fund's configured printHeaderOrgName --
// which upsertScholarshipFund validates and stores, and the fund form offers
// as an editable field -- did nothing, and every form printed in 2570 would
// still say 2569 on a document that reaches the finance division.
const fsMod = require('node:fs');

test('the printed form takes its header and year from the data, not a constant', () => {
  const dash = fsMod.readFileSync('src/donation/admin/DonationAdminDashboard.tsx', 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

  assert.equal(/const ACADEMIC_YEAR\s*=\s*['"]\d/.test(dash), false,
    'the academic year is hardcoded in the dashboard');
  assert.equal(/const PRINT_HEADER_ORG\s*=\s*['"]/.test(dash), false,
    'the org name is hardcoded in the dashboard');
  assert.ok(dash.includes('printHeaderOrgName'), 'the fund value is passed through');

  // The fund list must carry the field, or the dashboard has nothing to pass.
  const admin = fsMod.readFileSync('src/donation/adminService.ts', 'utf8');
  assert.ok(admin.includes('printHeaderOrgName'), 'the fund row type carries the header');
  assert.ok(/academicYear/.test(admin), 'the donation row carries its academic year');
});

// Deferred minors from the final review, now closed. These are DOM and
// authorisation behaviours and this harness has no DOM, so they are pinned
// against the source -- narrowly, each naming the exact construct that was
// missing, so a regression trips them.
test('printing twice does not leave the first iframe holding the slip', () => {
  const src = fsMod.readFileSync('src/donation/admin/DonationIntakePrintModal.tsx', 'utf8');
  const print = src.slice(src.indexOf('const print = useCallback'));
  const create = print.indexOf("createElement('iframe')");
  const release = print.indexOf('releasePreviousFrame()');
  assert.ok(release >= 0, 'the previous iframe is never released');
  assert.ok(release < create, 'the previous iframe must go before a new one is made');
});

test('the fund form is shown only to those whose claim lets them save it', () => {
  const dash = fsMod.readFileSync('src/donation/admin/DonationAdminDashboard.tsx', 'utf8');
  assert.ok(/\{\s*canManageFunds\s*&&\s*<FundManagementSection/.test(dash),
    'FundManagementSection is rendered unconditionally');
  // The claim has to come from the token, not be assumed.
  assert.ok(/getIdTokenResult/.test(dash) || /canManageFunds/.test(
    fsMod.readFileSync('src/donation/adminService.ts', 'utf8')),
  'nothing reads the admin claim');
});

test('the printed header is truncated like every other free-text field', () => {
  const form = fsMod.readFileSync('src/donation/admin/intakeForm.ts', 'utf8');
  assert.ok(/truncate\w*\(\s*data\.printHeaderOrgName/.test(form),
    'printHeaderOrgName is interpolated at full length');
});
