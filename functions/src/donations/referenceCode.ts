import { randomBytes } from 'node:crypto';
import { HttpsError } from 'firebase-functions/v2/https';

/**
 * Crockford base32: the digits plus the letters, minus I, L, O and U. Staff read
 * these codes off printed paper and type them back in, so the characters that
 * get confused with 1, 0 and each other are left out.
 */
const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
const RANDOM_LENGTH = 4;

/**
 * `DN-<academic year>-<sequence>-<random>`.
 *
 * The sequence is there so staff can see the order at a glance on a stack of
 * printed forms. The random suffix is there because a bare sequence can be
 * walked, and any future lookup by reference code would hand out donations to
 * whoever counted upward.
 */
export function formatReferenceCode(academicYear: string, sequence: number, randomPart: string): string {
  if (typeof academicYear !== 'string' || !/^[0-9]{4}$/.test(academicYear)) {
    throw new HttpsError('invalid-argument', 'ปีการศึกษาไม่ถูกต้อง');
  }
  if (!Number.isInteger(sequence) || sequence < 1 || sequence > 9999) {
    throw new HttpsError('invalid-argument', 'ลำดับรหัสอ้างอิงเกินช่วงที่รับได้');
  }
  if (typeof randomPart !== 'string' || randomPart.length !== RANDOM_LENGTH) {
    throw new HttpsError('invalid-argument', 'ส่วนสุ่มของรหัสอ้างอิงไม่ถูกต้อง');
  }
  return `DN-${academicYear}-${String(sequence).padStart(4, '0')}-${randomPart}`;
}

/**
 * Four characters from a CSPRNG. 256 is a whole multiple of the 32-character
 * alphabet, so the modulo carries no bias.
 */
export function generateRandomPart(): string {
  const bytes = randomBytes(RANDOM_LENGTH);
  let out = '';
  for (let i = 0; i < RANDOM_LENGTH; i += 1) out += ALPHABET[bytes[i] % ALPHABET.length];
  return out;
}
