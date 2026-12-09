import { createHash } from 'node:crypto';
import { HttpsError } from 'firebase-functions/v2/https';

export type SlipImageType = 'image/jpeg' | 'image/png';

/** Transfer slips are phone screenshots; 3MB is generous after client resize. */
export const MAX_SLIP_BYTES = 3 * 1024 * 1024;

/** Below this, there is no real slip to read. */
const MIN_SLIP_BYTES = 64;

const JPEG_SOI = [0xff, 0xd8, 0xff];
const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

function startsWith(bytes: Uint8Array, signature: number[]): boolean {
  if (bytes.length < signature.length) return false;
  for (let i = 0; i < signature.length; i += 1) {
    if (bytes[i] !== signature[i]) return false;
  }
  return true;
}

function reject(message: string): never {
  throw new HttpsError('invalid-argument', message);
}

/**
 * Decides what a slip actually is from its bytes, never from the Content-Type
 * the client claimed.
 *
 * Both checks look at the head AND the tail. A header-only check accepts a
 * polyglot — a real JPEG signature with a script payload appended past the end
 * marker — and accepts a half-uploaded file, which then renders as a blank box
 * on the printed form that goes to the finance division.
 */
/**
 * Walks the JPEG marker segments looking for a start-of-frame.
 *
 * SOF0/1/2/3, 5-7, 9-11 and 13-15 are the frame markers; every one of them
 * states the image's dimensions, so a file carrying none has no image in it.
 * The walk is bounded by the segment lengths the file itself declares, so a
 * malformed chain ends the scan rather than looping.
 */
function hasJpegFrame(bytes: Uint8Array): boolean {
  let i = 2; // past SOI
  while (i + 3 < bytes.length) {
    if (bytes[i] !== 0xff) return false;
    let marker = bytes[i + 1];
    // Fill bytes: 0xFF may repeat before the marker itself.
    let skip = i + 1;
    while (marker === 0xff && skip + 1 < bytes.length) { skip += 1; marker = bytes[skip]; }

    // Standalone markers carry no length field.
    if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
      i = skip + 1;
      continue;
    }
    if (marker === 0xd9) return false;          // end of image, no frame seen
    if (marker === 0xda) return false;          // scan data before any frame

    const isFrame = (marker >= 0xc0 && marker <= 0xc3)
      || (marker >= 0xc5 && marker <= 0xc7)
      || (marker >= 0xc9 && marker <= 0xcb)
      || (marker >= 0xcd && marker <= 0xcf);
    if (isFrame) return true;

    const length = (bytes[skip + 1] << 8) | bytes[skip + 2];
    if (length < 2) return false;
    i = skip + 1 + length;
  }
  return false;
}

export function detectSlipImageType(bytes: Uint8Array): SlipImageType {
  if (!(bytes instanceof Uint8Array)) reject('ไฟล์สลิปไม่ถูกต้อง');
  if (bytes.length < MIN_SLIP_BYTES) reject('ไฟล์สลิปเล็กเกินกว่าจะเป็นรูปภาพ');
  if (bytes.length > MAX_SLIP_BYTES) reject('ขนาดไฟล์สลิปเกิน 3 MB');

  if (startsWith(bytes, JPEG_SOI)) {
    // EOI must be the final two bytes, not merely present somewhere.
    if (bytes[bytes.length - 2] !== 0xff || bytes[bytes.length - 1] !== 0xd9) {
      reject('ไฟล์สลิป JPEG ไม่สมบูรณ์หรือมีข้อมูลแปลกปลอมต่อท้าย');
    }
    // Head and tail alone certify anything that merely starts FFD8FF and ends
    // FFD9 -- a file of padding, or one wrapped around HTML. Those are stored
    // happily and then fail to decode on the printed A4 form, which goes to
    // the finance division with an empty slip box and no warning, because the
    // bytes were saved. A real JPEG always declares a frame.
    if (!hasJpegFrame(bytes)) {
      reject('ไฟล์สลิปไม่ใช่รูปภาพ JPEG ที่สมบูรณ์ กรุณาอัปโหลดภาพสลิปอีกครั้ง');
    }
    return 'image/jpeg';
  }

  if (startsWith(bytes, PNG_SIGNATURE)) {
    // A well-formed PNG ends with the IEND chunk: length(4) + "IEND" + CRC(4).
    const tail = bytes.subarray(bytes.length - 8, bytes.length - 4);
    if (tail[0] !== 0x49 || tail[1] !== 0x45 || tail[2] !== 0x4e || tail[3] !== 0x44) {
      reject('ไฟล์สลิป PNG ไม่สมบูรณ์หรือมีข้อมูลแปลกปลอมต่อท้าย');
    }
    return 'image/png';
  }

  reject('ไฟล์สลิปต้องเป็น JPEG หรือ PNG เท่านั้น');
}

/** Identity of a slip, used to refuse the same transfer twice. */
export function sha256Hex(bytes: Uint8Array): string {
  return createHash('sha256').update(bytes).digest('hex');
}
