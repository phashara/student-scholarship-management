import type { DonationFormInput } from './types';

/**
 * Client-side mirror of functions/src/donations/validation.ts.
 *
 * Deliberately a separate implementation rather than shared code: the server
 * stays the only authority, and a donor must never be able to reach a state
 * where the form says yes and the callable says no without explaining why. The
 * duplication is the price of showing the mistake beside the field instead of
 * as a toast after a failed submit.
 *
 * The limits below are copied from the server's, field for field. If one
 * changes there it must change here; the paired tests check both.
 */

const ENTITY_TYPES = new Set(['individual', 'juristic']);
const DELIVERY_PREFERENCES = new Set(['postal', 'pickup', 'email']);
const AMOUNT_PATTERN = /^[0-9,]+(\.[0-9]{1,2})?$/;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

/**
 * The Thai 13-digit taxpayer id checksum: digits 1-12 weighted 13 down to 2,
 * and the check digit is (11 - sum % 11) % 10.
 */
export function isValidThaiTaxId(value: unknown): boolean {
  if (typeof value !== 'string' || !/^[0-9]{13}$/.test(value)) return false;
  let sum = 0;
  for (let i = 0; i < 12; i += 1) sum += Number(value[i]) * (13 - i);
  return (11 - (sum % 11)) % 10 === Number(value[12]);
}

function text(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

export function donationFormErrors(input: DonationFormInput): Record<string, string> {
  const errors: Record<string, string> = {};
  const require = (field: string, max: number, label: string) => {
    const value = text((input as unknown as Record<string, unknown>)[field]);
    if (value === '') errors[field] = `กรุณากรอก${label}`;
    else if (value.length > max) errors[field] = `${label}ยาวเกิน ${max} ตัวอักษร`;
  };
  const cap = (field: string, max: number, label: string) => {
    const value = text((input as unknown as Record<string, unknown>)[field]);
    if (value.length > max) errors[field] = `${label}ยาวเกิน ${max} ตัวอักษร`;
  };

  if (text(input.fundId) === '') errors.fundId = 'กรุณาเลือกกองทุนที่ต้องการบริจาค';
  if (input.taxTrack !== 'tax_deduction' && input.taxTrack !== 'no_tax_deduction') {
    errors.taxTrack = 'กรุณาเลือกว่าต้องการใช้สิทธิ์ลดหย่อนภาษีหรือไม่';
  }
  require('donorDisplayName', 200, 'ชื่อผู้บริจาค');
  cap('alumniNote', 500, 'ข้อมูลศิษย์เก่า');
  cap('wishMessage', 1000, 'ข้อความอวยพร');

  const amount = text(input.amount);
  if (amount === '') {
    errors.amount = 'กรุณากรอกจำนวนเงิน';
  } else if (!AMOUNT_PATTERN.test(amount)) {
    // Rejected rather than rounded: a donor who types 100.555 must be told, not
    // quietly charged a different figure than the one on their slip.
    errors.amount = 'จำนวนเงินต้องเป็นตัวเลข ทศนิยมไม่เกิน 2 ตำแหน่ง';
  } else {
    const satang = Math.round(Number(amount.replace(/,/g, '')) * 100);
    if (!Number.isFinite(satang) || satang < 1) errors.amount = 'จำนวนเงินต้องมากกว่า 0';
    else if (satang > 10_000_000_000) errors.amount = 'จำนวนเงินเกินช่วงที่รับได้';
  }

  if (!/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(text(input.transferDate))) {
    errors.transferDate = 'กรุณาเลือกวันที่โอนเงิน';
  } else {
    // A transfer cannot have happened tomorrow. Compared as a date string so
    // the donor's own timezone decides what "today" means.
    const today = new Date().toLocaleDateString('en-CA');
    if (text(input.transferDate) > today) errors.transferDate = 'วันที่โอนเงินอยู่ในอนาคต';
  }
  if (!/^([01][0-9]|2[0-3]):[0-5][0-9]$/.test(text(input.transferTime))) {
    errors.transferTime = 'กรุณากรอกเวลาที่โอนเงินในรูปแบบ ชช:นน';
  }

  const email = text(input.donorEmail);
  if (email !== '') {
    if (email.length > 254) errors.donorEmail = 'อีเมลยาวเกินกำหนด';
    else if (!EMAIL_PATTERN.test(email)) errors.donorEmail = 'รูปแบบอีเมลไม่ถูกต้อง';
  }

  // The receipt goes to every donor, whichever track they chose, and the
  // faculty has to post it -- so a name, an address and a phone number are
  // asked of all of them. Only the deduction's own fields depend on the track.
  if (input.taxTrack === 'tax_deduction' || input.taxTrack === 'no_tax_deduction') {
    require('taxReceiptName', 300, 'ชื่อสำหรับออกใบเสร็จ');
    require('receiptDeliveryAddress', 1000, 'ที่อยู่สำหรับรับเอกสาร');
    require('phone', 30, 'หมายเลขโทรศัพท์สำหรับติดต่อเรื่องเอกสาร');
  }

  if (input.taxTrack === 'tax_deduction') {
    // The server insists on this separately from the receipt phone, so the
    // form must too or the submit fails with nothing highlighted.
    require('donorPhone', 30, 'หมายเลขโทรศัพท์');
    if (!ENTITY_TYPES.has(text(input.entityType))) errors.entityType = 'กรุณาเลือกประเภทผู้บริจาค';
    if (!DELIVERY_PREFERENCES.has(text(input.deliveryPreference))) {
      errors.deliveryPreference = 'กรุณาเลือกช่องทางรับเอกสาร';
    }
    if (text(input.taxId) === '') errors.taxId = 'กรุณากรอกเลขประจำตัวผู้เสียภาษี 13 หลัก';
    else if (!isValidThaiTaxId(text(input.taxId))) errors.taxId = 'เลขประจำตัวผู้เสียภาษีไม่ถูกต้อง';
  } else if (input.taxTrack === 'no_tax_deduction') {
    // Not merely ignored: the server refuses a taxpayer id on this track, so
    // leaving one on screen would produce a rejection the donor cannot
    // explain -- and it means no 13-digit id is sent by someone who never
    // needed to give one. The entity type and the delivery preference exist
    // for the deduction alone, so they are dropped rather than flagged.
    if (text(input.taxId) !== '') {
      errors.taxId = 'เลือกไม่ขอลดหย่อนภาษีแล้ว จึงไม่ต้องกรอกเลขประจำตัวผู้เสียภาษี';
    }
  }

  if (input.pdpaConsent !== true) {
    errors.pdpaConsent = 'ต้องยินยอมให้จัดเก็บข้อมูลส่วนบุคคลก่อนบันทึกการบริจาค';
  }

  return errors;
}
