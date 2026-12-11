import { HttpsError } from 'firebase-functions/v2/https';

function invalid(message: string): never {
  throw new HttpsError('invalid-argument', message);
}

/** Smallest and largest accepted donation, in satang. */
const MIN_AMOUNT_SATANG = 1;
const MAX_AMOUNT_SATANG = 10_000_000_000; // 100,000,000.00 baht

const TAX_TRACKS = new Set(['tax_deduction', 'no_tax_deduction']);
const ENTITY_TYPES = new Set(['individual', 'juristic']);
const DELIVERY_PREFERENCES = new Set(['postal', 'pickup', 'email']);

/**
 * Thai 13-digit taxpayer / national id. The first twelve digits are weighted
 * 13 down to 2; the thirteenth is (11 - sum % 11) % 10. A number whose digits
 * are all identical passes that arithmetic but is never a real id, so it is
 * rejected explicitly.
 */
export function validateThaiTaxId(value: unknown): string {
  if (typeof value !== 'string') invalid('เลขผู้เสียภาษีไม่ถูกต้อง');
  const digits = value.replace(/[\s-]/g, '');
  if (!/^[0-9]{13}$/.test(digits)) invalid('เลขผู้เสียภาษีต้องเป็นตัวเลข 13 หลัก');
  if (/^(.)\1{12}$/.test(digits)) invalid('เลขผู้เสียภาษีไม่ถูกต้อง');
  let sum = 0;
  for (let i = 0; i < 12; i += 1) sum += Number(digits[i]) * (13 - i);
  if ((11 - (sum % 11)) % 10 !== Number(digits[12])) invalid('เลขผู้เสียภาษีไม่ถูกต้อง');
  return digits;
}

/**
 * Accepts a baht amount as a number or a string (commas allowed, since that is
 * what people type) and returns satang as an integer. Money is carried in
 * satang everywhere downstream so no float ever reaches the fund balance.
 */
export function parseAmount(value: unknown): number {
  if (typeof value !== 'string' && typeof value !== 'number') invalid('จำนวนเงินไม่ถูกต้อง');
  const text = String(value).replace(/,/g, '').trim();
  if (!/^[0-9]+(\.[0-9]{1,2})?$/.test(text)) invalid('จำนวนเงินต้องเป็นตัวเลข ทศนิยมไม่เกิน 2 ตำแหน่ง');
  const [baht, fraction = ''] = text.split('.');
  const satang = Number(baht) * 100 + Number(fraction.padEnd(2, '0'));
  if (!Number.isSafeInteger(satang)) invalid('จำนวนเงินเกินช่วงที่รับได้');
  if (satang < MIN_AMOUNT_SATANG) invalid('จำนวนเงินต้องมากกว่า 0');
  if (satang > MAX_AMOUNT_SATANG) invalid('จำนวนเงินเกินช่วงที่รับได้');
  return satang;
}

function requiredText(raw: Record<string, unknown>, key: string, max: number, label: string): string {
  const field = raw[key];
  if (typeof field !== 'string' || field.trim().length === 0 || field.length > max) invalid(`${label}ไม่ถูกต้อง`);
  return (field as string).trim();
}

function optionalText(raw: Record<string, unknown>, key: string, max: number, label: string): string | undefined {
  const field = raw[key];
  if (field === undefined || field === null || field === '') return undefined;
  if (typeof field !== 'string' || field.length > max) invalid(`${label}ไม่ถูกต้อง`);
  return field.trim();
}

function pickEnum(value: unknown, allowed: Set<string>, label: string): string {
  if (typeof value !== 'string' || !allowed.has(value)) invalid(`${label}ไม่ถูกต้อง`);
  return value;
}

/**
 * The receipt record. Named for the collection it lands in
 * (`donation_tax_details`), which predates the discovery that it is needed on
 * both tracks: the faculty issues a receipt for every donation and has to post
 * it, so a name, an address and a phone number are asked of every donor.
 *
 * Only the fields the deduction itself needs are optional here, and they are
 * present only on the deduction track. A donor who declined it is never asked
 * for a taxpayer id, so none is stored against them -- the 13-digit id is the
 * most sensitive thing this system holds, and the fewer rows that carry one,
 * the smaller the harm when one leaks.
 */
export type TaxDetails = {
  taxReceiptName: string;
  receiptDeliveryAddress: string;
  phone: string;
  entityType?: string;
  taxId?: string;
  deliveryPreference?: string;
};

export type ValidatedDonation = {
  fundId: string;
  academicYear: string;
  taxTrack: string;
  donorDisplayName: string;
  isAnonymousPublic: boolean;
  donorEmail?: string;
  donorPhone?: string;
  alumniNote?: string;
  wishMessage?: string;
  amountSatang: number;
  transferDate: string;
  transferTime: string;
  submissionToken: string;
  pdpaConsent: true;
  taxDetails?: TaxDetails;
};

function receiptFieldsOf(value: unknown): { raw: Record<string, unknown>; details: TaxDetails } {
  if (!value || typeof value !== 'object' || Array.isArray(value)) invalid('ข้อมูลสำหรับออกใบเสร็จไม่ครบ');
  const raw = value as Record<string, unknown>;
  return {
    raw,
    details: {
      taxReceiptName: requiredText(raw, 'taxReceiptName', 300, 'ชื่อสำหรับออกใบเสร็จ'),
      receiptDeliveryAddress: requiredText(raw, 'receiptDeliveryAddress', 1000, 'ที่อยู่สำหรับรับเอกสาร'),
      phone: requiredText(raw, 'phone', 30, 'หมายเลขโทรศัพท์'),
    },
  };
}

/** The receipt record for a donor who declined the deduction. */
function validateReceiptDetails(value: unknown): TaxDetails {
  // Checked before anything else is: a taxpayer id arriving on this track
  // means the client and the server disagree about what was asked, and that
  // is worth refusing whatever else the payload is missing. Storing it anyway
  // would keep the most sensitive field in this system against someone who
  // never needed to give it.
  const probe = (value && typeof value === 'object' ? value : {}) as Record<string, unknown>;
  if (probe.taxId !== undefined && probe.taxId !== null && probe.taxId !== '') {
    invalid('ผู้บริจาคที่ไม่ประสงค์ขอลดหย่อนภาษี ต้องไม่ส่งเลขประจำตัวผู้เสียภาษีมาด้วย');
  }
  return receiptFieldsOf(value).details;
}

/** The receipt record for a donor claiming the deduction: the same fields,
 *  plus the ones the Revenue Department needs. */
function validateTaxDetails(value: unknown): TaxDetails {
  const { raw, details } = receiptFieldsOf(value);
  return {
    ...details,
    entityType: pickEnum(raw.entityType, ENTITY_TYPES, 'ประเภทผู้บริจาค'),
    taxId: validateThaiTaxId(raw.taxId),
    deliveryPreference: pickEnum(raw.deliveryPreference, DELIVERY_PREFERENCES, 'ช่องทางรับเอกสาร'),
  };
}

/**
 * Builds a fresh object from known fields only. The input is never spread, so a
 * caller cannot smuggle in `workflowStatus`, `isCountedInFundPool` or any other
 * server-owned field.
 */
function academicYearOf(input: Record<string, unknown>): string {
  const year = requiredText(input, 'academicYear', 10, 'ปีการศึกษา');
  if (!ACADEMIC_YEAR.test(year)) invalid('ปีการศึกษาต้องเป็นตัวเลข 4 หลัก');
  return year;
}

export function validateDonationSubmission(raw: unknown): ValidatedDonation {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) invalid('ไม่พบข้อมูลการบริจาค');
  const input = raw as Record<string, unknown>;

  const taxTrack = pickEnum(input.taxTrack, TAX_TRACKS, 'ความต้องการใบเสร็จลดหย่อนภาษี');
  if (input.pdpaConsent !== true) invalid('ต้องยินยอมให้จัดเก็บข้อมูลส่วนบุคคลก่อนบันทึกการบริจาค');
  if (typeof input.isAnonymousPublic !== 'boolean') invalid('การเลือกไม่ประสงค์ออกนามไม่ถูกต้อง');
  if (typeof input.submissionToken !== 'string' || !SUBMISSION_TOKEN.test(input.submissionToken)) {
    invalid('รหัสยืนยันการบริจาคไม่ถูกต้อง');
  }
  if (typeof input.transferDate !== 'string' || !isRealTransferDate(input.transferDate)) {
    invalid('วันที่โอนเงินไม่ถูกต้อง');
  }
  if (isFutureTransferDate(input.transferDate as string)) {
    invalid('วันที่โอนเงินเป็นวันในอนาคตไม่ได้');
  }
  if (typeof input.transferTime !== 'string' || !TRANSFER_TIME.test(input.transferTime)) {
    invalid('เวลาที่โอนเงินไม่ถูกต้อง');
  }

  let taxDetails: TaxDetails | undefined;
  if (taxTrack === 'tax_deduction') {
    taxDetails = validateTaxDetails(input.taxDetails);
    if (optionalText(input, 'donorPhone', 30, 'หมายเลขโทรศัพท์') === undefined) {
      invalid('ผู้ขอลดหย่อนภาษีต้องระบุหมายเลขโทรศัพท์');
    }
  } else {
    taxDetails = validateReceiptDetails(input.taxDetails);
  }

  return {
    fundId: requiredText(input, 'fundId', 128, 'กองทุน'),
    academicYear: academicYearOf(input),
    taxTrack,
    donorDisplayName: requiredText(input, 'donorDisplayName', 200, 'ชื่อผู้บริจาค'),
    isAnonymousPublic: input.isAnonymousPublic,
    donorEmail: optionalText(input, 'donorEmail', 254, 'อีเมล'),
    donorPhone: optionalText(input, 'donorPhone', 30, 'หมายเลขโทรศัพท์'),
    alumniNote: optionalText(input, 'alumniNote', 500, 'ข้อมูลศิษย์เก่า'),
    wishMessage: optionalText(input, 'wishMessage', 1000, 'ข้อความอวยพร'),
    amountSatang: parseAmount(input.amount),
    transferDate: input.transferDate,
    transferTime: input.transferTime,
    submissionToken: input.submissionToken,
    pdpaConsent: true,
    taxDetails,
  };
}

/**
 * Fields staff may correct after reading the slip (spec 7.6). `taxTrack`,
 * `taxId`, `fundId` and the slip fields are deliberately absent: changing a
 * track moves data across collections and changes the consent the donor gave,
 * so those cases go back to the donor instead.
 */
/** Shared by the submit path and the amend path, so the two cannot drift. */
const TRANSFER_DATE = /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/;
const TRANSFER_TIME = /^([01][0-9]|2[0-3]):[0-5][0-9]$/;
/** Buddhist-era year, four digits. It is fed to a Firestore document path, so
 * a value like 'a/b' makes an odd segment count and throws a plain Error the
 * donor sees as `internal` rather than as a field they can correct. */
const ACADEMIC_YEAR = /^[0-9]{4}$/;
/** The replay branch returns an existing donation's reference code on a token
 * match, so the token has to be unguessable, not merely 36 characters. */
const SUBMISSION_TOKEN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/**
 * A transfer cannot have happened in the future.
 *
 * One day of slack, not zero: the server runs in UTC and a donor in Bangkok is
 * seven hours ahead, so their "today" is already tomorrow here for part of the
 * day. Refusing that would reject honest submissions every evening.
 */
function isFutureTransferDate(value: string): boolean {
  const limit = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
  return value > limit;
}

/**
 * Format alone accepts 2026-13-01 and 2026-02-31, which then print verbatim on
 * the A4 form that goes to the finance division. Round-tripping through Date
 * is what catches a day that does not exist in that month.
 */
function isRealTransferDate(value: string): boolean {
  if (!TRANSFER_DATE.test(value)) return false;
  const [y, m, d] = value.split('-').map(Number);
  if (m < 1 || m > 12 || d < 1) return false;
  const date = new Date(Date.UTC(y, m - 1, d));
  return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d;
}

const AMENDABLE_TEXT: Record<string, number> = {
  transferDate: 10, transferTime: 5, donorDisplayName: 200, donorEmail: 254,
  donorPhone: 30, staffNotes: 2000, taxReceiptName: 300,
  receiptDeliveryAddress: 1000, phone: 30,
};
const AMENDABLE_ENUM: Record<string, Set<string>> = {
  entityType: ENTITY_TYPES,
  deliveryPreference: DELIVERY_PREFERENCES,
};

export type AmendPatch = Record<string, unknown> & { reason: string };

export function validateAmendPatch(raw: unknown): AmendPatch {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) invalid('ไม่พบข้อมูลที่จะแก้ไข');
  const input = raw as Record<string, unknown>;

  const reason = requiredText(input, 'reason', 500, 'เหตุผลในการแก้ไข');
  const patch: Record<string, unknown> = { reason };
  let changed = 0;

  for (const key of Object.keys(input)) {
    if (key === 'reason') continue;
    if (key === 'amount') {
      patch.amountSatang = parseAmount(input.amount);
      changed += 1;
      continue;
    }
    if (AMENDABLE_ENUM[key] !== undefined) {
      patch[key] = pickEnum(input[key], AMENDABLE_ENUM[key], key);
      changed += 1;
      continue;
    }
    if (AMENDABLE_TEXT[key] !== undefined) {
      const text = optionalText(input, key, AMENDABLE_TEXT[key], key);
      if (text === undefined) invalid(`ค่าใหม่ของ ${key} ว่างไม่ได้`);
      // The same formats the submit path enforces. amendDonation writes the
      // figures that reach the finance division, and the A4 form prints the
      // transfer date verbatim, so "banana" must not be storable here either.
      if (key === 'transferDate') {
        if (!isRealTransferDate(text as string)) invalid('วันที่โอนเงินไม่ถูกต้อง');
        if (isFutureTransferDate(text as string)) invalid('วันที่โอนเงินเป็นวันในอนาคตไม่ได้');
      }
      if (key === 'transferTime' && !TRANSFER_TIME.test(text as string)) {
        invalid('เวลาที่โอนเงินไม่ถูกต้อง');
      }
      patch[key] = text;
      changed += 1;
      continue;
    }
    invalid(`ไม่อนุญาตให้แก้ไขฟิลด์ ${key}`);
  }

  if (changed === 0) invalid('ไม่มีฟิลด์ใดถูกแก้ไข');
  return patch as AmendPatch;
}
