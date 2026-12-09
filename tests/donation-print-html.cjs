const { test } = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const { stripTypeScriptTypes } = require('node:module');

function loadTs(path, names) {
  const source = stripTypeScriptTypes(fs.readFileSync(path, 'utf8'))
    .replace(/import[\s\S]*?from ['"][^'"]+['"];?/g, '')
    .replace(/export /g, '');
  return vm.runInNewContext(source + '\n({' + names.join(',') + '})', {
    console, Error, Set, Map, Object, Array, RegExp, JSON, Number, String, Math, Boolean, Promise,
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
