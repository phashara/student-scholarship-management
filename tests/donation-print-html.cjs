const { test } = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const { stripTypeScriptTypes } = require('node:module');

function loadTs(path, names, _imports = {}, globals = {}) {
  const source = stripTypeScriptTypes(fs.readFileSync(path, 'utf8'))
    .replace(/import[\s\S]*?from ['"][^'"]+['"];?/g, '')
    .replace(/export /g, '');
  return vm.runInNewContext(source + '\n({' + names.join(',') + '})', {
    console, Error, Set, Map, Object, Array, RegExp, JSON, Number, String, Math, Boolean, Promise,
    Date, ...globals,
  });
}

const p = loadTs('src/donation/utils/printHtml.ts', [
  'escapeHtml', 'buildPrintDocument', 'truncateForPrint',
]);

// Review Focus 5 — values that leak into HTML, and values too long for the page
test('escapeHtml neutralizes html metacharacters', () => {
  assert.equal(p.escapeHtml('<script>alert(1)</script>'),
    '&lt;script&gt;alert(1)&lt;/script&gt;');
  assert.equal(p.escapeHtml(`"' & <>`), '&quot;&#39; &amp; &lt;&gt;');
});
test('escapeHtml handles null, undefined and numbers', () => {
  assert.equal(p.escapeHtml(null), '');
  assert.equal(p.escapeHtml(undefined), '');
  assert.equal(p.escapeHtml(500), '500');
});
test('escapeHtml does not double-escape its own output', () => {
  assert.equal(p.escapeHtml(p.escapeHtml('<b>')), '&amp;lt;b&amp;gt;');
});
test('title is escaped in the built document', () => {
  const html = p.buildPrintDocument({ title: 'ก</title><script>x</script>', bodyHtml: '' });
  assert.ok(!html.includes('<script>x</script>'), 'script must not survive');
  assert.ok(html.includes('&lt;script&gt;'));
});
test('built document declares A4 portrait and no oklch colors', () => {
  const html = p.buildPrintDocument({ title: 't', bodyHtml: '<p>x</p>' });
  assert.ok(html.includes('size: A4 portrait'));
  assert.ok(html.startsWith('<!DOCTYPE html>'));
  assert.ok(!/oklch\(/.test(html), 'must not emit oklch colors');
});
test('built document body is placed verbatim', () => {
  const html = p.buildPrintDocument({ title: 't', bodyHtml: '<p id="x">ยอด</p>' });
  assert.ok(html.includes('<p id="x">ยอด</p>'));
});
test('truncateForPrint caps long values and leaves short ones alone', () => {
  assert.ok(p.truncateForPrint('ก'.repeat(300), 200).length <= 200);
  assert.equal(p.truncateForPrint('สั้น', 200), 'สั้น');
});
test('zero-width and bidi control characters are stripped', () => {
  assert.equal(p.escapeHtml('ก​ข‮ค'), 'กขค');
  assert.equal(p.escapeHtml('﻿ก⁦ข⁩'), 'กข');
});

// The printed slip is the only thing a donor takes away (spec 6.2), so it is
// built by a module that can be rendered and checked without a browser. The
// loader strips imports, so printHtml's helpers are injected as globals.
const printHtml = loadTs('src/donation/utils/printHtml.ts',
  ['buildPrintDocument', 'escapeHtml', 'truncateForPrint']);
const slip = loadTs('src/donation/utils/thankYouSlip.ts',
  ['buildThankYouSlipHtml', 'thankYouSlipRows'], {}, printHtml);

const slipData = () => ({
  referenceCode: 'DN-2569-0001-7KQ2',
  fundTitle: 'กองทุนเพื่อนิสิตขาดแคลน',
  donorDisplayName: 'นายทดสอบ ใจดี',
  amountBahtText: '1,500.50 บาท',
  amountThaiText: 'หนึ่งพันห้าร้อยบาทห้าสิบสตางค์',
  transferDate: '2026-12-09',
  transferTime: '13:45',
  academicYear: '2569',
  printedAt: '9 ธ.ค. 2569 13:50',
});

test('the thank-you slip shows the reference code and both amount forms', () => {
  const html = slip.buildThankYouSlipHtml(slipData());
  for (const needle of ['DN-2569-0001-7KQ2', '1,500.50 บาท',
    'หนึ่งพันห้าร้อยบาทห้าสิบสตางค์', 'กองทุนเพื่อนิสิตขาดแคลน', '2026-12-09']) {
    assert.ok(html.includes(needle), needle);
  }
});

// spec 4: a donor who walks away with nothing is a failure of the feature, and
// email was removed deliberately, so the sheet has to say so itself.
test('the printed slip states that no email is sent and nothing can be looked up later', () => {
  const html = slip.buildThankYouSlipHtml(slipData());
  assert.ok(html.includes('ไม่ได้ส่งอีเมล'));
  assert.ok(html.includes('ไม่มีหน้าค้นหาย้อนหลัง'));
  assert.ok(html.includes('ไม่ใช่ใบเสร็จรับเงิน'));
});

test('the printed slip carries no taxpayer id and no receipt address', () => {
  const html = slip.buildThankYouSlipHtml({
    ...slipData(),
    donorDisplayName: 'นายทดสอบ ใจดี',
  });
  assert.equal(html.includes('1234567890121'), false);
  assert.equal(/ที่อยู่สำหรับรับเอกสาร|เลขประจำตัวผู้เสียภาษี/.test(html), false);
  // Spread to re-home the array: one built inside the node:vm realm carries
  // that realm's Array.prototype and deepEqual would reject it.
  assert.deepEqual(
    [...slip.thankYouSlipRows(slipData()).map((r) => r[0])],
    ['รหัสอ้างอิง', 'กองทุน', 'ชื่อผู้บริจาค', 'จำนวนเงิน', 'จำนวนเงิน (ตัวอักษร)',
     'วันเวลาที่โอน', 'ปีการศึกษา']);
});

test('a hostile fund title cannot inject markup into the printed slip', () => {
  const html = slip.buildThankYouSlipHtml({
    ...slipData(),
    fundTitle: '</table><script>alert(1)</script>',
    donorDisplayName: '"><img src=x onerror=alert(1)>',
  });
  // The payload survives as inert text -- that is the point. What must not
  // survive is any unescaped tag or attribute delimiter.
  assert.equal(html.includes('<script>'), false);
  assert.equal(html.includes('<img'), false);
  assert.equal(/<td>[^<]*"/.test(html), false, 'an unescaped quote reached a cell');
  assert.ok(html.includes('&lt;script&gt;'));
  assert.ok(html.includes('&lt;img src=x onerror=alert(1)&gt;'));
  // The closing </table> in the payload must not have broken the table out.
  assert.equal(html.split('</table>').length - 1, 1);
});

test('the printed slip is A4 portrait and uses no oklch colour', () => {
  const html = slip.buildThankYouSlipHtml(slipData());
  assert.ok(html.includes('size: A4 portrait'));
  assert.equal(html.includes('oklch'), false);
});

// The slip told the donor the university's finance division issues the
// receipt. The faculty issues it, and posts it to the address the donor just
// typed -- so the slip says who sends it and how it arrives. The donor gets
// no email and cannot look this up later, so if the slip does not say it,
// nothing does.
test('the thank-you slip says who issues the receipt and that it is posted', () => {
  const html = slip.buildThankYouSlipHtml(slipData());
  assert.ok(!html.includes('ออกโดยกองคลัง'), 'the slip still credits the finance division');
  assert.match(html, /จัดส่ง|ไปรษณีย์/, 'the slip does not say the receipt is posted');
  // and the warning that nothing is emailed must survive
  assert.ok(html.includes('ไม่ได้ส่งอีเมล'));
});

test('the thank-you slip embeds a safe QR data URL and updates the retention note', () => {
  const html = slip.buildThankYouSlipHtml({
    ...slipData(),
    qrDataUrl: 'data:image/png;base64,iVBORw0KGgo=',
  });
  assert.ok(html.includes('data:image/png;base64,iVBORw0KGgo='));
  assert.ok(html.includes('สแกน QR Code'));
  assert.equal(html.includes('ไม่มีหน้าค้นหาย้อนหลัง'), false);
});

test('the thank-you slip rejects non-image QR payloads', () => {
  const html = slip.buildThankYouSlipHtml({
    ...slipData(),
    qrDataUrl: 'javascript:alert(1)',
  });
  assert.equal(html.includes('javascript:'), false);
  assert.equal(html.includes('<img'), false);
});
