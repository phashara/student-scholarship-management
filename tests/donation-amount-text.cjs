const { test } = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const { stripTypeScriptTypes } = require('node:module');

class HttpsError extends Error {
  constructor(code, message) { super(message); this.code = code; }
}

function loadTs(path, names) {
  const source = stripTypeScriptTypes(fs.readFileSync(path, 'utf8'))
    .replace(/import[\s\S]*?from ['"][^'"]+['"];?/g, '')
    .replace(/export /g, '');
  return vm.runInNewContext(source + '\n({' + names.join(',') + '})', {
    console, Error, HttpsError, Set, Map, Object, Array, RegExp, JSON, Number, String, Math, Boolean,
  });
}

const a = loadTs('functions/src/donations/amountText.ts', ['amountToThaiText']);

test('whole baht', () => {
  assert.equal(a.amountToThaiText(500000), 'ห้าพันบาทถ้วน');
  assert.equal(a.amountToThaiText(100), 'หนึ่งบาทถ้วน');
});

// Review Focus 2 — satang, millions, and the et/yi forms
test('satang', () => {
  assert.equal(a.amountToThaiText(50), 'ห้าสิบสตางค์');
  assert.equal(a.amountToThaiText(150), 'หนึ่งบาทห้าสิบสตางค์');
  assert.equal(a.amountToThaiText(1), 'หนึ่งสตางค์');
});
test('et and yi forms', () => {
  assert.equal(a.amountToThaiText(1100), 'สิบเอ็ดบาทถ้วน');
  assert.equal(a.amountToThaiText(2100), 'ยี่สิบเอ็ดบาทถ้วน');
  assert.equal(a.amountToThaiText(2000), 'ยี่สิบบาทถ้วน');
  assert.equal(a.amountToThaiText(10100), 'หนึ่งร้อยเอ็ดบาทถ้วน');
});
test('millions', () => {
  assert.equal(a.amountToThaiText(100000000), 'หนึ่งล้านบาทถ้วน');
  assert.equal(a.amountToThaiText(100000100), 'หนึ่งล้านหนึ่งบาทถ้วน');
  assert.equal(a.amountToThaiText(1200000000), 'สิบสองล้านบาทถ้วน');
});
test('rejects non-integer and negative satang', () => {
  assert.throws(() => a.amountToThaiText(1.5));
  assert.throws(() => a.amountToThaiText(-100));
});

// extra coverage beyond the plan: every place name, and the satang-with-et case
test('each place name appears where expected', () => {
  assert.equal(a.amountToThaiText(123456789), 'หนึ่งล้านสองแสนสามหมื่นสี่พันห้าร้อยหกสิบเจ็ดบาทแปดสิบเก้าสตางค์');
});
test('twenty-one satang uses et', () => {
  assert.equal(a.amountToThaiText(21), 'ยี่สิบเอ็ดสตางค์');
});
test('zero is rejected because no donation of zero exists', () => {
  assert.throws(() => a.amountToThaiText(0));
});
