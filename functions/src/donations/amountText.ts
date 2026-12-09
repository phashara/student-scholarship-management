import { HttpsError } from 'firebase-functions/v2/https';

const DIGITS = ['', 'หนึ่ง', 'สอง', 'สาม', 'สี่', 'ห้า', 'หก', 'เจ็ด', 'แปด', 'เก้า'];
// Indexed by place value: 0 = unit, 1 = ten, ... 5 = hundred thousand.
const PLACES = ['', 'สิบ', 'ร้อย', 'พัน', 'หมื่น', 'แสน'];

/**
 * Reads 1..999,999 — one Thai "ล้าน" group. Two readings are irregular and are
 * the reason this cannot be a lookup table: a tens digit of 1 is bare `สิบ`
 * (11 is สิบเอ็ด, never หนึ่งสิบเอ็ด), a tens digit of 2 is `ยี่สิบ`, and a
 * unit digit of 1 becomes `เอ็ด` whenever a higher digit sits in the same group
 * (21 is ยี่สิบเอ็ด, but a lone 1 is หนึ่ง).
 */
function readGroup(value: number): string {
  const text = String(value);
  let out = '';
  for (let i = 0; i < text.length; i += 1) {
    const digit = Number(text[i]);
    if (digit === 0) continue;
    const place = text.length - 1 - i;
    if (place === 1) {
      out += digit === 1 ? 'สิบ' : digit === 2 ? 'ยี่สิบ' : DIGITS[digit] + 'สิบ';
    } else if (place === 0) {
      out += digit === 1 && text.length > 1 ? 'เอ็ด' : DIGITS[digit];
    } else {
      out += DIGITS[digit] + PLACES[place];
    }
  }
  return out;
}

/**
 * Thai has no place name above แสน: everything larger is counted in ล้าน, and
 * the multiplier itself is read as a number. 12,000,000 is สิบสองล้าน.
 */
function readInteger(value: number): string {
  if (value >= 1_000_000) {
    const millions = Math.floor(value / 1_000_000);
    const rest = value % 1_000_000;
    return readInteger(millions) + 'ล้าน' + (rest > 0 ? readGroup(rest) : '');
  }
  return readGroup(value);
}

/**
 * Renders an amount in satang as the Thai words printed on the intake form that
 * goes to the finance division, so a wrong reading is a wrong official document.
 */
export function amountToThaiText(amountSatang: number): string {
  if (typeof amountSatang !== 'number' || !Number.isInteger(amountSatang) || amountSatang < 1) {
    throw new HttpsError('invalid-argument', 'จำนวนเงินไม่ถูกต้อง');
  }
  const baht = Math.floor(amountSatang / 100);
  const satang = amountSatang % 100;
  if (satang === 0) return readInteger(baht) + 'บาทถ้วน';
  const bahtText = baht > 0 ? readInteger(baht) + 'บาท' : '';
  return bahtText + readGroup(satang) + 'สตางค์';
}
