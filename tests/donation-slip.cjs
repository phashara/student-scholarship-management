const { test } = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const { stripTypeScriptTypes } = require('node:module');
const { createHash, randomBytes } = require('node:crypto');

class HttpsError extends Error {
  constructor(code, message) { super(message); this.code = code; }
}

function loadTs(path, names) {
  const source = stripTypeScriptTypes(fs.readFileSync(path, 'utf8'))
    .replace(/import[\s\S]*?from ['"][^'"]+['"];?/g, '')
    .replace(/export /g, '');
  return vm.runInNewContext(source + '\n({' + names.join(',') + '})', {
    console, Error, HttpsError, Set, Map, Object, Array, RegExp, JSON, Number, String, Math, Boolean,
    Buffer, Uint8Array, createHash, randomBytes, TextDecoder,
  });
}

const s = loadTs('functions/src/donations/slip.ts', ['detectSlipImageType', 'sha256Hex', 'MAX_SLIP_BYTES']);
const r = loadTs('functions/src/donations/referenceCode.ts', ['formatReferenceCode', 'generateRandomPart']);

const JPEG = Buffer.from([0xFF, 0xD8, 0xFF, 0xE0]);
const JPEG_EOI = Buffer.from([0xFF, 0xD9]);
const PNG = Buffer.from([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]);
const PNG_IEND = Buffer.from('IEND\xae\x42\x60\x82', 'binary');
const realJpegBody = () => {
  // APP0 payload only -- the caller emits the FFE0 marker before this.
  const app0 = [0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0x01, 0x00,
    0x00, 0x01, 0x00, 0x01, 0x00, 0x00];
  const dqt = [0xff, 0xdb, 0x00, 0x43, 0x00, ...Array(64).fill(0x10)];
  const sof0 = [0xff, 0xc0, 0x00, 0x11, 0x08, 0x02, 0x00, 0x02, 0x00, 0x03,
    0x01, 0x11, 0x00, 0x02, 0x11, 0x01, 0x03, 0x11, 0x01];
  return [...app0, ...dqt, ...sof0, ...Array(80).fill(0x55)];
};

const body = Buffer.alloc(100);

// JPEG fixtures need real structure now: 100 zero bytes between the markers is
// not an image, and the detector refuses it (see the I4 cases below).
const jpegFixture = () => Buffer.concat([JPEG, Buffer.from(realJpegBody()), JPEG_EOI]);

test('accepts complete jpeg and png', () => {
  assert.equal(s.detectSlipImageType(jpegFixture()), 'image/jpeg');
  assert.equal(s.detectSlipImageType(Buffer.concat([PNG, body, PNG_IEND])), 'image/png');
});

// Review Focus 3 — polyglot, truncated, empty, boundary
test('rejects html masquerading as an image', () => {
  assert.throws(() => s.detectSlipImageType(
    Buffer.concat([Buffer.from('<html><script>alert(1)</script>'), body])));
});
test('rejects a jpeg with data appended after its end marker', () => {
  // Starts with a real JPEG signature AND contains a real EOI, but carries a
  // payload after it. Checking only the header would let this through.
  assert.throws(() => s.detectSlipImageType(
    Buffer.concat([JPEG, body, JPEG_EOI, Buffer.from('<script>x</script>')])));
});
test('rejects a truncated jpeg with no end marker', () => {
  assert.throws(() => s.detectSlipImageType(Buffer.concat([JPEG, body])));
});
test('rejects a truncated png with no IEND', () => {
  assert.throws(() => s.detectSlipImageType(Buffer.concat([PNG, body])));
});
test('rejects empty and tiny buffers', () => {
  assert.throws(() => s.detectSlipImageType(Buffer.alloc(0)));
  assert.throws(() => s.detectSlipImageType(Buffer.from([0xFF])));
});
test('rejects pdf and gif', () => {
  assert.throws(() => s.detectSlipImageType(Buffer.concat([Buffer.from('%PDF-1.4'), body])));
  assert.throws(() => s.detectSlipImageType(Buffer.concat([Buffer.from('GIF89a'), body])));
});
test('rejects a buffer over the size cap', () => {
  const tooBig = Buffer.concat([JPEG, Buffer.alloc(s.MAX_SLIP_BYTES), JPEG_EOI]);
  assert.throws(() => s.detectSlipImageType(tooBig), /ขนาด/);
});
test('MAX_SLIP_BYTES is exactly 3MB', () => {
  assert.equal(s.MAX_SLIP_BYTES, 3145728);
});

test('sha256Hex is stable and 64 hex chars', () => {
  const h = s.sha256Hex(Buffer.from('abc'));
  assert.match(h, /^[0-9a-f]{64}$/);
  assert.equal(h, s.sha256Hex(Buffer.from('abc')));
  assert.notEqual(h, s.sha256Hex(Buffer.from('abd')));
});
test('sha256Hex matches the known digest of abc', () => {
  assert.equal(s.sha256Hex(Buffer.from('abc')),
    'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
});

test('reference code format', () => {
  assert.equal(r.formatReferenceCode('2569', 1, 'A7KQ'), 'DN-2569-0001-A7KQ');
  assert.equal(r.formatReferenceCode('2569', 1234, 'A7KQ'), 'DN-2569-1234-A7KQ');
});
test('reference code rejects a sequence that would not fit four digits', () => {
  assert.throws(() => r.formatReferenceCode('2569', 0, 'A7KQ'));
  assert.throws(() => r.formatReferenceCode('2569', 10000, 'A7KQ'));
});
test('random part is 4 chars from the Crockford alphabet and varies', () => {
  const set = new Set(Array.from({ length: 50 }, () => r.generateRandomPart()));
  for (const v of set) assert.match(v, /^[0-9ABCDEFGHJKMNPQRSTVWXYZ]{4}$/);
  assert.ok(set.size > 1, 'should not be constant');
});

// I4 from the final review: head-and-tail checking certifies anything that
// starts FFD8FF and ends FFD9. The suite's own "real JPEG" fixture is 120
// space characters between those markers -- a file with no image in it at all.
// Staff then print an A4 form whose slip box is blank, WITHOUT the "ไม่พบภาพสลิป"
// label, because the bytes were stored successfully, and staple it to the memo.
const jpegWrap = (middle) =>
  Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, ...middle, 0xff, 0xd9]);

// A minimal but structurally real JPEG: APP0/JFIF, a quantisation table, and a
// start-of-frame. This is what a camera or a canvas export actually produces.


test('a file of padding between JPEG markers is not an image', () => {
  assert.throws(() => s.detectSlipImageType(jpegWrap(Array(200).fill(0x20))),
    /ไฟล์สลิป/);
});

test('a JPEG header wrapped around HTML is rejected', () => {
  const html = [...Buffer.from('<html><script>alert(1)</script></html>', 'utf8')];
  assert.throws(() => s.detectSlipImageType(jpegWrap([...Array(100).fill(0x00), ...html])),
    /ไฟล์สลิป/);
});

test('a structurally real JPEG is still accepted', () => {
  assert.equal(s.detectSlipImageType(jpegWrap(realJpegBody())), 'image/jpeg');
});

test('a JPEG with a quantisation table but no frame is rejected', () => {
  const noFrame = [0xff, 0xdb, 0x00, 0x43, 0x00, ...Array(64).fill(0x10), ...Array(60).fill(0x55)];
  assert.throws(() => s.detectSlipImageType(jpegWrap(noFrame)), /ไฟล์สลิป/);
});
