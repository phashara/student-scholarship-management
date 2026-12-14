import { randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import { getStorage } from 'firebase-admin/storage';
import type { Bucket } from '@google-cloud/storage';
import { FieldValue } from 'firebase-admin/firestore';
import type { DocumentData, Firestore } from 'firebase-admin/firestore';
import { HttpsError } from 'firebase-functions/v2/https';
import { validateDonationSubmission, validateAmendPatch } from './validation.js';
import { detectSlipImageType, sha256Hex } from './slip.js';
import { formatReferenceCode, generateRandomPart } from './referenceCode.js';
import { amountToThaiText } from './amountText.js';
import { fundDelta } from './fundMath.js';
import { buildPublicFundSummary } from './publicSummary.js';
import type { WorkflowStatus } from './fundMath.js';
import { writeDonationAudit } from './audit.js';

export type Actor = {
  uid?: string | null;
  email?: string | null;
  /** The caller's custom claims, straight off the verified ID token. */
  claims?: Record<string, unknown> | null;
};

/** Amendable fields that live in donation_tax_details rather than on the
 * donation itself. Everything else the validator allows belongs to the
 * donation document. */
const TAX_PATCH_FIELDS = new Set([
  'entityType', 'taxReceiptName', 'receiptDeliveryAddress', 'phone', 'deliveryPreference',
]);

/** The fields staff may see. An allowlist, so a later schema addition to
 * donation_tax_details does not silently widen what the callable hands out. */
const TAX_FIELDS = [
  'entityType', 'taxReceiptName', 'taxId', 'receiptDeliveryAddress', 'phone', 'deliveryPreference',
] as const;

/**
 * Both roles are additive and `admin` is a superset of each, matching the
 * helpers Phase 0 C1 put at the top of firestore.rules. email_verified is
 * required here for the same reason it is required there: an unverified address
 * proves nothing about who holds the account.
 */
function requireDonationId(value: unknown): string {
  if (typeof value !== 'string' || !/^[0-9a-f]{32}$/.test(value)) {
    throw new HttpsError('invalid-argument', 'รหัสรายการบริจาคไม่ถูกต้อง');
  }
  return value;
}

const WORKFLOW_STATUSES = new Set(['submitted', 'verified_in_faculty', 'memo_forwarded', 'rejected']);

function assertWorkflowStatus(value: unknown): WorkflowStatus {
  if (typeof value !== 'string' || !WORKFLOW_STATUSES.has(value)) {
    throw new HttpsError('invalid-argument', 'สถานะที่ต้องการเปลี่ยนไปไม่ถูกต้อง');
  }
  return value as WorkflowStatus;
}

/** Trims, caps the length, and rejects line breaks so one field cannot be used
 * to smuggle a block of text onto the printed form. */
function optionalLine(value: unknown, max: number, label: string): string | undefined {
  if (value === undefined || value === null || value === '') return undefined;
  if (typeof value !== 'string') throw new HttpsError('invalid-argument', `${label}ไม่ถูกต้อง`);
  const trimmed = value.trim();
  if (trimmed.length > max) throw new HttpsError('invalid-argument', `${label}ยาวเกินกำหนด`);
  return trimmed;
}

const FUND_TYPES = new Set(['general_pool', 'named_fund']);
const FUND_STATUSES = new Set(['active', 'closed']);

/**
 * Fund setup is an admin-only act: it decides what the public page advertises
 * and which bank account the printed form tells donors to use.
 */
/** Only raster images. An SVG served from a public bucket is a script the
 * browser will run, and this bucket is `read: if true`. */
function assertImageContentType(value: unknown): 'image/png' | 'image/jpeg' {
  if (value === 'image/png' || value === 'image/jpeg') return value;
  throw new HttpsError('invalid-argument', 'รองรับเฉพาะไฟล์ PNG หรือ JPEG');
}

// actor.claims is `user.customClaims`, so only roles live here. A verified
// email is not a custom claim and never will be: verifiedStaffActor already
// checks the token's email_verified and then the Auth record's emailVerified,
// which is the stronger of the two. Reading it off the claims bag made this
// guard false for every real caller.
function requireSuperAdmin(actor: Actor): void {
  const claims = (actor.claims || {}) as Record<string, unknown>;
  if (claims.admin !== true) {
    throw new HttpsError('permission-denied', 'เฉพาะผู้ดูแลระบบสูงสุดเท่านั้นที่ตั้งค่ากองทุนได้');
  }
}

function requiredFundText(raw: Record<string, unknown>, key: string, max: number, label: string): string {
  const value = raw[key];
  if (typeof value !== 'string' || value.trim() === '' || value.trim().length > max) {
    throw new HttpsError('invalid-argument', `${label}ไม่ถูกต้อง`);
  }
  return value.trim();
}

/** Satang, so a target or a carry-over can never arrive as a float. */
function fundSatang(value: unknown, label: string): number {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 0) {
    throw new HttpsError('invalid-argument', `${label}ต้องเป็นจำนวนเต็มไม่ติดลบ`);
  }
  return value;
}

/**
 * Builds the stored fund from an allowlist. totalConfirmedAmount,
 * confirmedDonorCount and allocatedAmount are deliberately absent: they belong
 * to the accounting path, and a settings form that could write them would let
 * someone set a balance by hand instead of by recording donations.
 */
function validateFundInput(raw: unknown): Record<string, unknown> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new HttpsError('invalid-argument', 'ไม่พบข้อมูลกองทุน');
  }
  const input = raw as Record<string, unknown>;
  const fundType = String(input.fundType ?? '');
  if (!FUND_TYPES.has(fundType)) throw new HttpsError('invalid-argument', 'ประเภทกองทุนไม่ถูกต้อง');
  const status = String(input.status ?? '');
  if (!FUND_STATUSES.has(status)) throw new HttpsError('invalid-argument', 'สถานะกองทุนไม่ถูกต้อง');

  const account = input.receivingAccountDisplay;
  if (!account || typeof account !== 'object' || Array.isArray(account)) {
    throw new HttpsError('invalid-argument', 'ไม่พบข้อมูลบัญชีรับโอน');
  }
  const acc = account as Record<string, unknown>;

  const fund: Record<string, unknown> = {
    title: requiredFundText(input, 'title', 200, 'ชื่อกองทุน'),
    fundType,
    status,
    targetAmount: fundSatang(input.targetAmount, 'เป้าหมายกองทุน'),
    initialCarryOverAmount: fundSatang(input.initialCarryOverAmount, 'ยอดยกมา'),
    printHeaderOrgName: requiredFundText(input, 'printHeaderOrgName', 300, 'ชื่อหน่วยงานบนเอกสาร'),
    receivingAccountDisplay: {
      bankName: requiredFundText(acc, 'bankName', 100, 'ชื่อธนาคาร'),
      accountName: requiredFundText(acc, 'accountName', 200, 'ชื่อบัญชี'),
      accountNumber: requiredFundText(acc, 'accountNumber', 40, 'เลขที่บัญชี'),
      ...(typeof acc.qrAssetPath === 'string' && acc.qrAssetPath !== ''
        ? { qrAssetPath: acc.qrAssetPath }
        : {}),
    },
  };
  if (typeof input.restrictedDepartment === 'string' && input.restrictedDepartment.trim() !== '') {
    fund.restrictedDepartment = input.restrictedDepartment.trim();
  }
  return fund;
}

function requireDonationAdmin(actor: Actor): void {
  const claims = (actor.claims || {}) as Record<string, unknown>;
  const denied = new HttpsError('permission-denied', 'บัญชีนี้ไม่มีสิทธิ์เข้าถึงข้อมูลการบริจาค');
  // See requireSuperAdmin: the verified-email check belongs to the actor,
  // not to the roles bag, and is already done there.
  if (claims.donation_admin !== true && claims.admin !== true) throw denied;
}

export type SubmitInput = {
  donation: unknown;
  slipBytes: Uint8Array;
};

export type SubmitResult = {
  donationId: string;
  referenceCode: string;
  amountThaiText: string;
  /**
   * The figures as the record holds them, which is not always what was just
   * sent: a replayed token returns the stored donation, and staff may have
   * amended it since. The donor's thank-you slip is printed from these, so
   * that it can never disagree with the donation it stands for.
   */
  amountSatang: number;
  transferDate: string;
  transferTime: string;
  donorDisplayName: string;
  /**
   * For a replayed token: whether the stored donation already has its slip in
   * the bucket. A replay of a donation whose slip write was refused must not
   * report success just because the record exists.
   */
  slipStoredAlready: boolean;
  slipStoragePath: string;
  slipMimeType: string;
  /** Per-donation lookup token for the QR code on the thank-you slip. */
  receiptToken?: string;
  /** false when an identical submissionToken had already been recorded. */
  created: boolean;
};

export type PublicThankYouSlip = {
  donationId: string;
  referenceCode: string;
  fundId: string;
  fundTitle: string;
  donorDisplayName: string;
  amountSatang: number;
  amountThaiText: string;
  transferDate: string;
  transferTime: string;
  academicYear: string;
  workflowStatus: string;
  slipStored: boolean;
};

export type DonationServiceDeps = {
  db: Firestore;
  /** Overridable only so a test can pin the random suffix. */
  randomPart?: () => string;
  /** Overridden in tests, where there is no default Firebase app. */
  bucket?: () => Bucket;
};

/**
 * Derives the donation's document id from the submission token.
 *
 * Idempotency has to survive a retry that arrives while the first attempt is
 * still in flight, so it cannot be a query -- a query sees nothing until the
 * other transaction commits. A deterministic id makes the retry read the very
 * document the first attempt is writing, which is what Firestore's optimistic
 * concurrency can actually serialise.
 */
function donationIdFor(submissionToken: string): string {
  return sha256Hex(Buffer.from(submissionToken, 'utf8')).slice(0, 32);
}

export function createDonationService(deps: DonationServiceDeps) {
  const {
    db,
    randomPart = generateRandomPart,
    // Injected like db, and lazily: calling getStorage() at module scope
    // would reach for the default app, which the test harness does not have
    // and which the ESM re-export in index.ts would evaluate too early.
    bucket = () => getStorage().bucket(),
  } = deps;

  async function submit(actor: Actor, input: SubmitInput): Promise<SubmitResult> {
    const donation = validateDonationSubmission(input.donation);

    // Outside the transaction on purpose: a bad image must be rejected before
    // anything is read or written, and the check is pure.
    const imageType = detectSlipImageType(input.slipBytes);
    const slipHash = sha256Hex(input.slipBytes);
    const extension = imageType === 'image/png' ? 'png' : 'jpg';

    const donationId = donationIdFor(donation.submissionToken);
    const donationRef = db.doc(`donations/${donationId}`);
    const slipHashRef = db.doc(`used_slip_hashes/${slipHash}`);
    const taxRef = db.doc(`donation_tax_details/${donationId}`);
    const counterRef = db.doc(`donation_counters/${donation.academicYear}`);

    return db.runTransaction(async (tx) => {
      // Every read first: Firestore rejects a transaction that reads after writing.
      const [existing, usedSlip, counter] = await Promise.all([
        tx.get(donationRef),
        tx.get(slipHashRef),
        tx.get(counterRef),
      ]);

      if (existing.exists) {
        // The same token arriving twice is a retry, not a second gift.
        const data = existing.data() as DocumentData;
        return {
          donationId,
          referenceCode: String(data.referenceCode),
          amountThaiText: amountToThaiText(Number(data.amountSatang)),
          amountSatang: Number(data.amountSatang),
          transferDate: String(data.transferDate || ''),
          transferTime: String(data.transferTime || ''),
          donorDisplayName: String(data.donorDisplayName || ''),
          slipStoredAlready: !data.slipStorageError,
          slipStoragePath: String(data.slipStoragePath || ''),
          slipMimeType: String(data.slipMimeType || 'image/jpeg'),
          receiptToken: typeof data.receiptLookupToken === 'string' ? data.receiptLookupToken : undefined,
          created: false,
        };
      }

      if (usedSlip.exists) {
        throw new HttpsError(
          'already-exists',
          'สลิปนี้ถูกใช้บันทึกการบริจาคไปแล้ว หากเป็นการโอนครั้งใหม่ กรุณาแนบสลิปของรายการนั้น',
        );
      }

      const sequence = Number(counter.get('nextSequence') || 1);
      const referenceCode = formatReferenceCode(donation.academicYear, sequence, randomPart());
      const slipStoragePath = `donation_slips/${donation.academicYear}/${donationId}.${extension}`;
      const receiptLookupToken = randomBytes(24).toString('base64url');

      // Built field by field. The donation document must never carry taxDetails:
      // the taxpayer id and the receipt address live only in the locked
      // collection, and `donations` is readable by every donation_admin.
      tx.create(donationRef, {
        referenceCode,
        fundId: donation.fundId,
        academicYear: donation.academicYear,
        taxTrack: donation.taxTrack,
        donorDisplayName: donation.donorDisplayName,
        isAnonymousPublic: donation.isAnonymousPublic,
        donorEmail: donation.donorEmail ?? null,
        donorPhone: donation.donorPhone ?? null,
        alumniNote: donation.alumniNote ?? null,
        wishMessage: donation.wishMessage ?? null,
        amountSatang: donation.amountSatang,
        // Stored, not computed on read: the printed form and the donor's slip
        // must show the same words forever, even if the reader changes.
        amountThaiText: amountToThaiText(donation.amountSatang),
        transferDate: donation.transferDate,
        transferTime: donation.transferTime,
        submissionToken: donation.submissionToken,
        receiptLookupToken,
        pdpaConsent: true,
        hasTaxDetails: donation.taxDetails !== undefined,
        slipStoragePath,
        slipSha256: slipHash,
        slipMimeType: imageType,
        slipFileSize: input.slipBytes.length,
        // Server-owned from here down. A donor cannot set these: the validator
        // builds its result from an allowlist and never spreads the input.
        workflowStatus: 'submitted',
        isCountedInFundPool: false,
        internalMemoRef: null,
        memoForwardedAt: null,
        staffNotes: null,
        reviewedByEmail: null,
        amendmentCount: 0,
        createdAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      });

      // create, not set: if a concurrent submit claimed this slip first, this
      // transaction must fail rather than quietly share the fingerprint.
      tx.create(slipHashRef, {
        donationId,
        usedAt: FieldValue.serverTimestamp(),
      });

      if (donation.taxDetails) {
        tx.create(taxRef, {
          ...donation.taxDetails,
          donationId,
          createdAt: FieldValue.serverTimestamp(),
        });
      }

      tx.set(counterRef, { nextSequence: sequence + 1 }, { merge: true });

      writeDonationAudit(db, tx, {
        action: 'submit_donation',
        target: donationId,
        actorUid: actor.uid,
        actorEmail: actor.email,
      });

      return {
        donationId,
        referenceCode,
        amountThaiText: amountToThaiText(donation.amountSatang),
        amountSatang: donation.amountSatang,
        transferDate: donation.transferDate,
        transferTime: donation.transferTime,
        donorDisplayName: donation.donorDisplayName,
        // The object is written after this transaction commits, so at this
        // point nothing is stored yet; the caller decides.
        slipStoredAlready: false,
        slipStoragePath,
        slipMimeType: imageType,
        receiptToken: receiptLookupToken,
        created: true,
      };
    });
  }

  /**
   * The only way to a 13-digit taxpayer id or a receipt address.
   *
   * donation_tax_details is `read: if false` for every client including an
   * admin, so this callable is not a convenience wrapper -- it is the door. The
   * audit record is written inside the same transaction as the read, which is
   * what makes it non-bypassable: an audit that cannot be written takes the
   * read down with it. A separate logging call, which is what this design
   * started as, would have been advisory (spec 6.4).
   */
  /**
   * The slip image, read server-side and handed back as base64.
   *
   * The print modal used to pull the object straight out of the bucket with
   * getBlob, which a browser only allows once someone has set a CORS rule on
   * that bucket by hand -- a console step outside this repository that, while
   * it is missing, makes every printed form come out with an empty slip box.
   * Going through a callable removes the prerequisite.
   *
   * It also makes the read auditable. The image carries the donor's name and
   * bank account, the same class of data as the tax record, and a direct
   * bucket read left no trace at all. The audit row is written in the same
   * transaction as the existence check, so it cannot be skipped by a caller
   * that drops the connection afterwards.
   */
  async function getSlipImage(
    actor: Actor,
    input: { donationId?: unknown },
  ): Promise<{ contentType: string; base64: string }> {
    requireDonationAdmin(actor);
    const donationId = requireDonationId(input?.donationId);
    const donationRef = db.doc(`donations/${donationId}`);

    const path = await db.runTransaction(async (tx) => {
      const donation = await tx.get(donationRef);
      if (!donation.exists) throw new HttpsError('not-found', 'ไม่พบรายการบริจาคนี้');

      const storagePath = donation.get('slipStoragePath');
      if (typeof storagePath !== 'string' || storagePath === '') {
        throw new HttpsError('not-found', 'รายการนี้ไม่มีไฟล์สลิป');
      }

      writeDonationAudit(db, tx, {
        action: 'read_slip_image',
        target: donationId,
        actorUid: actor.uid,
        actorEmail: actor.email,
        purpose: 'print',
      });
      return storagePath;
    });

    const file = bucket().file(path);
    let bytes: Buffer;
    try {
      [bytes] = await file.download();
    } catch (failure) {
      // Every failure here used to be reported as not-found, which read as
      // "the file is gone" when the real answer was "this service account may
      // not read it". The two call for opposite actions -- ask the donor for
      // the slip again, or fix a permission -- and telling them apart from the
      // message is the whole point of reporting it at all.
      const status = Number((failure as { code?: unknown })?.code);
      const detail = String((failure as Error)?.message || failure);
      if (status === 403) {
        throw new HttpsError(
          'permission-denied',
          'ระบบไม่มีสิทธิ์อ่านไฟล์สลิปในที่เก็บ ไฟล์อาจยังอยู่ กรุณาแจ้งผู้ดูแลระบบให้ตรวจสิทธิ์',
        );
      }
      if (status === 404) {
        throw new HttpsError('not-found', 'ไฟล์สลิปหายไปจากที่เก็บ กรุณาติดต่อผู้ดูแลระบบ');
      }
      // Neither: say so rather than guess, and keep the reason readable.
      throw new HttpsError('internal', `อ่านไฟล์สลิปไม่สำเร็จ: ${detail.slice(0, 200)}`);
    }

    const [metadata] = await file.getMetadata().catch(() => [{ contentType: '' }] as const);
    return {
      contentType: String((metadata as { contentType?: string })?.contentType || 'image/jpeg'),
      base64: bytes.toString('base64'),
    };
  }

  /**
   * Puts a slip back on a donation that already exists.
   *
   * The first donations recorded a slip path while the object was never
   * written: the runtime service account had no permission to create it. There
   * was no way to repair that without inventing a second donation, which would
   * have doubled the fund -- so this attaches the donor's original slip to the
   * record that is already there.
   *
   * The new object takes a NEW name, every time. Overwriting an object in
   * Cloud Storage needs delete permission, and this service account is
   * deliberately not allowed to delete a stored slip: a slip is the evidence
   * behind a sum of money. A fresh name also leaves the earlier attempt
   * recoverable if it ever did get written.
   */
  async function attachSlip(
    actor: Actor,
    input: { donationId?: unknown; slipBytes?: unknown; reason?: unknown },
  ): Promise<{ slipStoragePath: string; slipMimeType: string; attempt: number }> {
    requireDonationAdmin(actor);
    const donationId = requireDonationId(input?.donationId);

    // Required, and not decoration: the audit row is the only record of why a
    // donation's evidence was replaced, and "no reason given" is not one.
    const reason = String(input?.reason ?? '').trim();
    if (reason === '' || reason.length > 500) {
      throw new HttpsError('invalid-argument', 'กรุณาระบุเหตุผลที่แนบสลิปใหม่ (ไม่เกิน 500 ตัวอักษร)');
    }

    const bytes = input?.slipBytes;
    if (!(bytes instanceof Uint8Array) || bytes.length === 0) {
      throw new HttpsError('invalid-argument', 'ไม่พบไฟล์สลิป');
    }
    // Before any read or write, as in submit: the check is pure and a file
    // that is not an image must never reach the bucket.
    const imageType = detectSlipImageType(bytes);
    const slipHash = sha256Hex(bytes);
    const extension = imageType === 'image/png' ? 'png' : 'jpg';

    const donationRef = db.doc(`donations/${donationId}`);
    const slipHashRef = db.doc(`used_slip_hashes/${slipHash}`);

    return db.runTransaction(async (tx) => {
      const [donation, usedSlip] = await Promise.all([tx.get(donationRef), tx.get(slipHashRef)]);
      if (!donation.exists) throw new HttpsError('not-found', 'ไม่พบรายการบริจาคนี้');

      // The fingerprint collection is what stops one transfer being recorded
      // twice. An attach that took a slip already standing for another
      // donation would walk straight around it.
      if (usedSlip.exists && String(usedSlip.get('donationId') || '') !== donationId) {
        throw new HttpsError(
          'already-exists',
          'สลิปนี้ถูกใช้บันทึกการบริจาครายการอื่นไปแล้ว กรุณาตรวจสอบว่าเป็นการโอนเดียวกันหรือไม่',
        );
      }

      const attempt = Number(donation.get('slipAttachmentCount') || 0) + 1;
      const academicYear = String(donation.get('academicYear') || '');
      const slipStoragePath = `donation_slips/${academicYear}/${donationId}-r${attempt}.${extension}`;

      tx.set(donationRef, {
        slipStoragePath,
        slipSha256: slipHash,
        slipMimeType: imageType,
        slipFileSize: bytes.length,
        slipAttachmentCount: attempt,
        // Deleted, not set to null: the field means "the slip is not in the
        // bucket", and leaving a stale value there would keep telling staff a
        // slip is missing after they have just supplied one.
        slipStorageError: FieldValue.delete(),
        updatedAt: FieldValue.serverTimestamp(),
      }, { merge: true });

      // The previous fingerprint is left in place on purpose. Deleting it
      // would let that transfer be recorded again as a new donation, and the
      // only route that may release a fingerprint is releaseSlipHash, after a
      // rejection (spec 7.6).
      if (!usedSlip.exists) {
        tx.create(slipHashRef, { donationId, usedAt: FieldValue.serverTimestamp() });
      }

      writeDonationAudit(db, tx, {
        action: 'attach_slip',
        target: donationId,
        actorUid: actor.uid,
        actorEmail: actor.email,
        fieldPath: 'slipStoragePath',
        reason,
      });

      return { slipStoragePath, slipMimeType: imageType, attempt };
    });
  }

  async function getTaxDetails(
    actor: Actor,
    input: { donationId?: unknown; purpose?: unknown },
  ): Promise<{ taxDetails: Record<string, string> | null }> {
    requireDonationAdmin(actor);

    const purpose = input?.purpose;
    if (purpose !== 'view' && purpose !== 'print') {
      throw new HttpsError('invalid-argument', 'ต้องระบุว่าเปิดดูเพื่ออะไร');
    }
    const donationId = requireDonationId(input?.donationId);

    const donationRef = db.doc(`donations/${donationId}`);
    const taxRef = db.doc(`donation_tax_details/${donationId}`);

    return db.runTransaction(async (tx) => {
      const [donation, tax] = await Promise.all([tx.get(donationRef), tx.get(taxRef)]);
      if (!donation.exists) throw new HttpsError('not-found', 'ไม่พบรายการบริจาคนี้');

      writeDonationAudit(db, tx, {
        action: purpose === 'print' ? 'print_intake_form' : 'read_tax_details',
        target: donationId,
        actorUid: actor.uid,
        actorEmail: actor.email,
        purpose,
      });

      if (!tax.exists) return { taxDetails: null };
      const data = tax.data() as DocumentData;
      const out: Record<string, string> = {};
      for (const field of TAX_FIELDS) out[field] = String(data[field] ?? '');
      return { taxDetails: out };
    });
  }

  /**
   * Moves a donation through the workflow and adjusts the fund in the same
   * transaction.
   *
   * The arithmetic comes from fundDelta, which reads isCountedInFundPool rather
   * than the status being left (spec 7.7). That is what makes pressing Verify
   * twice a no-op even under a race: the loser of the write conflict retries,
   * re-reads a flag that is now true, and computes a delta of zero.
   *
   * A missing fund fails the whole transition. Skipping the accounting and
   * letting the status change through would leave a verified donation that no
   * balance reflects, with nothing to repair it.
   */
  async function updateWorkflowStatus(
    actor: Actor,
    input: {
      donationId?: unknown;
      toStatus?: unknown;
      internalMemoRef?: unknown;
      staffNotes?: unknown;
    },
  ): Promise<{ workflowStatus: string; fundTotalConfirmedAmount: number }> {
    requireDonationAdmin(actor);

    const donationId = requireDonationId(input?.donationId);
    const toStatus = assertWorkflowStatus(input?.toStatus);
    const internalMemoRef = optionalLine(input?.internalMemoRef, 200, 'เลขที่บันทึกข้อความ');
    const staffNotes = optionalLine(input?.staffNotes, 2000, 'บันทึกของเจ้าหน้าที่');

    const donationRef = db.doc(`donations/${donationId}`);

    return db.runTransaction(async (tx) => {
      const donationSnap = await tx.get(donationRef);
      if (!donationSnap.exists) throw new HttpsError('not-found', 'ไม่พบรายการบริจาคนี้');
      const donation = donationSnap.data() as DocumentData;

      const fundRef = db.doc(`scholarship_funds/${String(donation.fundId)}`);
      const fundSnap = await tx.get(fundRef);
      if (!fundSnap.exists) {
        throw new HttpsError('failed-precondition', 'ไม่พบกองทุนของรายการนี้ จึงปรับยอดไม่ได้');
      }

      // Validated, not merely cast: a document whose stored status is not a
      // known one must fail loudly here rather than reach the arithmetic.
      const fromStatus = assertWorkflowStatus(donation.workflowStatus);
      const delta = fundDelta(
        fromStatus,
        toStatus,
        donation.isCountedInFundPool === true,
        Number(donation.amountSatang),
      );

      const patch: Record<string, unknown> = {
        workflowStatus: toStatus,
        isCountedInFundPool: delta.nextIsCounted,
        reviewedByEmail: actor.email ?? null,
        updatedAt: FieldValue.serverTimestamp(),
      };
      if (internalMemoRef !== undefined) patch.internalMemoRef = internalMemoRef;
      if (staffNotes !== undefined) patch.staffNotes = staffNotes;
      if (toStatus === 'memo_forwarded') patch.memoForwardedAt = FieldValue.serverTimestamp();
      tx.update(donationRef, patch);

      if (delta.amountDelta !== 0 || delta.countDelta !== 0) {
        tx.update(fundRef, {
          totalConfirmedAmount: FieldValue.increment(delta.amountDelta),
          confirmedDonorCount: FieldValue.increment(delta.countDelta),
          updatedAt: FieldValue.serverTimestamp(),
        });
      }

      writeDonationAudit(db, tx, {
        action: 'change_workflow_status',
        target: donationId,
        actorUid: actor.uid,
        actorEmail: actor.email,
        fromStatus,
        toStatus,
      });

      return {
        workflowStatus: toStatus,
        fundTotalConfirmedAmount: Number(fundSnap.get('totalConfirmedAmount') || 0) + delta.amountDelta,
      };
    });
  }

  /**
   * Corrects a recorded donation, leaving a trail of what changed.
   *
   * One donation_amendments document per field actually changed -- a field
   * patched to the value it already holds records nothing, so the trail stays
   * a record of corrections rather than of button presses. The trail is
   * `read: if false` and served by a callable, because oldValue/newValue echo
   * the receipt fields that donation_tax_details exists to protect (spec 13.1).
   *
   * An amount change moves the fund only while the donation is counted, by the
   * delta, never by recomputing the balance (spec 7.6).
   */
  async function amend(
    actor: Actor,
    input: { donationId?: unknown; patch?: unknown; reason?: unknown },
  ): Promise<{ amendmentCount: number; fundTotalConfirmedAmount: number }> {
    requireDonationAdmin(actor);
    const donationId = requireDonationId(input?.donationId);
    if (!input?.patch || typeof input.patch !== 'object' || Array.isArray(input.patch)) {
      throw new HttpsError('invalid-argument', 'ไม่พบข้อมูลที่จะแก้ไข');
    }

    // The validator builds its result from an allowlist, so workflowStatus,
    // isCountedInFundPool, taxId, taxTrack, fundId, the slip fields and the
    // reference code cannot arrive here however they are spelled.
    const validated = validateAmendPatch({
      ...(input.patch as Record<string, unknown>),
      reason: input?.reason,
    });
    const { reason, ...fields } = validated;

    const donationRef = db.doc(`donations/${donationId}`);
    const taxRef = db.doc(`donation_tax_details/${donationId}`);

    return db.runTransaction(async (tx) => {
      const donationSnap = await tx.get(donationRef);
      if (!donationSnap.exists) throw new HttpsError('not-found', 'ไม่พบรายการบริจาคนี้');
      const donation = donationSnap.data() as DocumentData;

      const touchesTax = Object.keys(fields).some((key) => TAX_PATCH_FIELDS.has(key));
      const taxData = touchesTax
        ? ((await tx.get(taxRef)).data() as DocumentData | undefined)
        : undefined;
      if (touchesTax && !taxData) {
        throw new HttpsError('failed-precondition', 'รายการนี้ไม่มีข้อมูลสำหรับออกใบเสร็จให้แก้');
      }

      const oldAmount = Number(donation.amountSatang);
      const newAmount = fields.amountSatang === undefined ? oldAmount : Number(fields.amountSatang);
      const counted = donation.isCountedInFundPool === true;
      const amountMoves = newAmount !== oldAmount && counted;

      const fundRef = db.doc(`scholarship_funds/${String(donation.fundId)}`);
      const fundSnap = amountMoves ? await tx.get(fundRef) : undefined;
      if (amountMoves && !fundSnap?.exists) {
        throw new HttpsError('failed-precondition', 'ไม่พบกองทุนของรายการนี้ จึงปรับยอดไม่ได้');
      }

      const donationPatch: Record<string, unknown> = {};
      const taxPatch: Record<string, unknown> = {};
      const records: { fieldPath: string; oldValue: unknown; newValue: unknown }[] = [];

      for (const [key, value] of Object.entries(fields)) {
        const isTax = TAX_PATCH_FIELDS.has(key);
        const current = isTax ? taxData?.[key] : donation[key];
        if (current === value) continue;
        records.push({
          // The staff-facing name, so the trail reads the way the form does.
          fieldPath: key === 'amountSatang' ? 'amount' : key,
          oldValue: current === undefined ? null : current,
          newValue: value,
        });
        if (isTax) taxPatch[key] = value;
        else donationPatch[key] = value;
      }

      const amendmentCount = Number(donation.amendmentCount || 0);
      if (records.length === 0) {
        return {
          amendmentCount,
          fundTotalConfirmedAmount: Number((await tx.get(fundRef)).get('totalConfirmedAmount') || 0),
        };
      }

      if (donationPatch.amountSatang !== undefined) {
        // Stored, so the printed form and the donor's slip never disagree.
        donationPatch.amountThaiText = amountToThaiText(newAmount);
      }
      donationPatch.amendmentCount = FieldValue.increment(records.length);
      donationPatch.updatedAt = FieldValue.serverTimestamp();
      tx.update(donationRef, donationPatch);

      if (Object.keys(taxPatch).length > 0) {
        tx.update(taxRef, { ...taxPatch, updatedAt: FieldValue.serverTimestamp() });
      }

      if (amountMoves) {
        tx.update(fundRef, {
          totalConfirmedAmount: FieldValue.increment(newAmount - oldAmount),
          updatedAt: FieldValue.serverTimestamp(),
        });
      }

      for (const record of records) {
        tx.create(db.collection('donation_amendments').doc(), {
          donationId,
          fieldPath: record.fieldPath,
          oldValue: record.oldValue,
          newValue: record.newValue,
          reason,
          amendedByUid: actor.uid ?? null,
          amendedByEmail: actor.email ?? null,
          amendedAt: FieldValue.serverTimestamp(),
        });
        writeDonationAudit(db, tx, {
          action: 'amend_donation',
          target: donationId,
          actorUid: actor.uid,
          actorEmail: actor.email,
          fieldPath: record.fieldPath,
          reason,
        });
      }

      return {
        amendmentCount: amendmentCount + records.length,
        fundTotalConfirmedAmount:
          Number(fundSnap?.get('totalConfirmedAmount') || 0) + (amountMoves ? newAmount - oldAmount : 0),
      };
    });
  }

  /**
   * Frees a slip fingerprint so the donor can submit the same transfer again.
   *
   * Needed because the dedup is deliberately strict: a donor who mistyped
   * something and had their submission rejected would otherwise be unable to
   * resubmit with the only slip they have. Staff-only, reason required, audited
   * -- it is the one operation that reopens a closed door.
   */
  async function releaseSlipHash(
    actor: Actor,
    input: { donationId?: unknown; reason?: unknown },
  ): Promise<{ released: true }> {
    requireDonationAdmin(actor);
    const donationId = requireDonationId(input?.donationId);
    const reason = optionalLine(input?.reason, 500, 'เหตุผลในการปลดล็อกสลิป');
    if (!reason) throw new HttpsError('invalid-argument', 'ต้องระบุเหตุผลในการปลดล็อกสลิป');

    const donationRef = db.doc(`donations/${donationId}`);

    return db.runTransaction(async (tx) => {
      const donationSnap = await tx.get(donationRef);
      if (!donationSnap.exists) throw new HttpsError('not-found', 'ไม่พบรายการบริจาคนี้');

      // Only after a reject (spec 7.6). Releasing the fingerprint of a
      // donation that still counts lets the same transfer be submitted and
      // verified a second time, so the fund -- and the memo built from it --
      // reports double what was actually given.
      if (donationSnap.get('workflowStatus') !== 'rejected') {
        throw new HttpsError('failed-precondition',
          'ปลดล็อกสลิปได้เฉพาะรายการที่ปฏิเสธแล้ว กรุณาเปลี่ยนสถานะเป็นปฏิเสธก่อน');
      }

      const slipHash = String(donationSnap.get('slipSha256') || '');
      if (slipHash) tx.delete(db.doc(`used_slip_hashes/${slipHash}`));

      writeDonationAudit(db, tx, {
        action: 'release_slip_hash',
        target: donationId,
        actorUid: actor.uid,
        actorEmail: actor.email,
        reason,
      });

      return { released: true as const };
    });
  }

  /**
   * Creates or edits a fund, then refreshes its public summary in the same
   * transaction.
   *
   * The refresh is here as well as in the trigger on purpose. The trigger is
   * the thing that keeps the summary current as donations are verified, but a
   * trigger on a named database that forgets its `database` option deploys
   * cleanly and never fires. Writing the summary here means a freshly created
   * fund is visible on the public page even if that happens.
   */
  async function upsertFund(
    actor: Actor,
    input: { fundId?: unknown; fund?: unknown },
  ): Promise<{ fundId: string }> {
    requireSuperAdmin(actor);
    const fund = validateFundInput(input?.fund);

    let fundId: string;
    if (input?.fundId === undefined || input.fundId === null) {
      fundId = db.collection('scholarship_funds').doc().id;
    } else if (typeof input.fundId === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(input.fundId)) {
      fundId = input.fundId;
    } else {
      throw new HttpsError('invalid-argument', 'รหัสกองทุนไม่ถูกต้อง');
    }

    const fundRef = db.doc(`scholarship_funds/${fundId}`);
    const summaryRef = db.doc(`public_fund_summaries/${fundId}`);

    await db.runTransaction(async (tx) => {
      const existing = await tx.get(fundRef);
      const accounting = existing.exists
        ? {}
        : { totalConfirmedAmount: 0, confirmedDonorCount: 0, allocatedAmount: 0, createdAt: FieldValue.serverTimestamp() };

      tx.set(fundRef, { ...fund, ...accounting, updatedAt: FieldValue.serverTimestamp() }, { merge: true });

      const merged = { ...(existing.data() || {}), ...fund, ...accounting };
      tx.set(summaryRef, {
        ...buildPublicFundSummary(merged as Record<string, unknown>),
        updatedAt: FieldValue.serverTimestamp(),
      });

      writeDonationAudit(db, tx, {
        action: 'upsert_fund',
        target: fundId,
        actorUid: actor.uid,
        actorEmail: actor.email,
      });
    });

    return { fundId };
  }

  /** Rebuilds one fund's public projection. Called by the Firestore trigger. */
  async function syncPublicFundSummary(fundId: string): Promise<void> {
    const snap = await db.doc(`scholarship_funds/${fundId}`).get();
    if (!snap.exists) {
      await db.doc(`public_fund_summaries/${fundId}`).delete();
      return;
    }
    await db.doc(`public_fund_summaries/${fundId}`).set({
      ...buildPublicFundSummary(snap.data() as Record<string, unknown>),
      updatedAt: FieldValue.serverTimestamp(),
    });
  }

  /**
   * Where a fund's QR image goes, and optionally a signed URL to put it there.
   *
   * The signer is injected so this is testable without the IAM role that v4
   * signing needs (prerequisite P3). With no signer the path still comes back,
   * which is what the fallback upload path uses.
   */
  async function buildFundQrUpload(
    actor: Actor,
    input: { fundId?: unknown; contentType?: unknown },
    signUpload?: (assetPath: string, contentType: string) => Promise<string>,
  ): Promise<{ assetPath: string; uploadUrl: string | null; contentType: string }> {
    requireSuperAdmin(actor);
    if (typeof input?.fundId !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(input.fundId)) {
      throw new HttpsError('invalid-argument', 'รหัสกองทุนไม่ถูกต้อง');
    }
    const contentType = assertImageContentType(input?.contentType);
    const extension = contentType === 'image/png' ? 'png' : 'jpg';
    const assetPath = `public_fund_assets/${input.fundId}/qr-${Date.now()}.${extension}`;
    const uploadUrl = signUpload ? await signUpload(assetPath, contentType) : null;
    return { assetPath, uploadUrl, contentType };
  }

  /**
   * Per-IP budget, in the same collection and with the same window semantics as
   * Phase 1's enforceRateLimit. It lives on the service rather than in the
   * callable so the limits are actually testable against a real database —
   * a rate limit nobody has watched reject anything is a comment.
   *
   * An absent IP is treated as a single shared bucket, not as unlimited:
   * "unknown" must be the most restricted caller, not the least.
   */
  async function enforceIpRateLimit(
    ip: string | undefined | null,
    action: string,
    limit: number,
    windowMs: number,
  ): Promise<void> {
    const ref = db.doc(`api_rate_limits/donation_${action}_${ip || 'unknown'}`);
    const now = Date.now();
    await db.runTransaction(async (tx) => {
      const current = await tx.get(ref);
      const data = current.data();
      const start = typeof data?.windowStartedAt === 'number' ? data.windowStartedAt : now;
      const expired = now - start >= windowMs;
      const count = expired ? 0 : Number(data?.count || 0);
      if (count >= limit) {
        throw new HttpsError('resource-exhausted', 'มีการใช้งานถี่เกินไป กรุณารอสักครู่แล้วลองใหม่');
      }
      tx.set(ref, { windowStartedAt: expired ? now : start, count: count + 1 });
    });
  }

  /**
   * Hands a donor somewhere to put their slip before it has been validated.
   *
   * The content type is checked before the budget is touched, so a caller
   * fumbling the type does not spend the donor's allowance. The path is a
   * random UUID because the staging prefix is unreadable but writable through
   * the signed URL: a guessable path would be a path a stranger could overwrite
   * between the donor's upload and the submit that reads it.
   *
   * The signer is injected. v4 signing needs
   * roles/iam.serviceAccountTokenCreator on the function's own service account
   * (prerequisite P3), which no test can have; with no signer the path still
   * comes back and the client falls back to sending bytes through
   * submitDonation (spec 7.4).
   */
  async function createSlipUpload(
    ip: string | undefined | null,
    input: { contentType?: unknown },
    signUpload?: (stagingPath: string, contentType: string) => Promise<string>,
  ): Promise<{ stagingPath: string; uploadUrl: string | null; expiresAt: string; contentType: string }> {
    const contentType = assertImageContentType(input?.contentType);
    await enforceIpRateLimit(ip, 'slip_upload', 30, 60 * 60 * 1000);

    const extension = contentType === 'image/png' ? 'png' : 'jpg';
    const stagingPath = `staging_slips/${randomUUID()}.${extension}`;
    const expiresAtMs = Date.now() + 10 * 60 * 1000;
    const uploadUrl = signUpload ? await signUpload(stagingPath, contentType) : null;

    return {
      stagingPath,
      uploadUrl,
      expiresAt: new Date(expiresAtMs).toISOString(),
      contentType,
    };
  }

  /**
   * The amendment trail, with its own audit record.
   *
   * donation_amendments is `read: if false` for the same reason
   * donation_tax_details is: oldValue/newValue echo the receipt name, address
   * and phone, so a directly readable trail would be an unaudited second door
   * to exactly the data the locked collection protects (spec 13.1). The audit
   * write shares the transaction with the read, so it cannot be skipped.
   */
  async function getAmendments(
    actor: Actor,
    input: { donationId?: unknown },
  ): Promise<{ amendments: Record<string, unknown>[] }> {
    requireDonationAdmin(actor);
    const donationId = requireDonationId(input?.donationId);

    const query = db.collection('donation_amendments').where('donationId', '==', donationId);

    return db.runTransaction(async (tx) => {
      const snapshot = await tx.get(query);
      const amendments = snapshot.docs
        .map((doc) => doc.data() as DocumentData)
        .sort((a, b) => Number(b.amendedAt?.toMillis?.() ?? 0) - Number(a.amendedAt?.toMillis?.() ?? 0));

      writeDonationAudit(db, tx, {
        action: 'read_amendments',
        target: donationId,
        actorUid: actor.uid,
        actorEmail: actor.email,
      });

      return { amendments };
    });
  }

  /**
   * Records that the slip bytes never reached Storage.
   *
   * The donor has already been thanked and the donation already counts, so
   * this cannot fail the submission — but without an audit entry the flag is
   * the only trace, and nothing says when it appeared or that anyone could
   * have known. Staff need the slip to attach to the memo, so this is the
   * thing somebody has to go and fix.
   */
  async function recordSlipStorageFailure(
    donationId: string,
    message: string,
  ): Promise<void> {
    const ref = db.doc(`donations/${donationId}`);
    await db.runTransaction(async (tx) => {
      tx.set(ref, {
        slipStorageError: message.slice(0, 300),
        updatedAt: FieldValue.serverTimestamp(),
      }, { merge: true });

      writeDonationAudit(db, tx, {
        action: 'slip_storage_failed',
        target: donationId,
        actorUid: null,
        actorEmail: null,
        reason: 'ระบบบันทึกไฟล์สลิปลงที่เก็บถาวรไม่สำเร็จ ต้องติดต่อผู้บริจาคขอสลิปใหม่',
      });
    });
  }

  /**
   * Public token-authenticated lookup for the donor's QR thank-you slip.
   *
   * Returns only the non-sensitive fields printed on the thank-you slip plus
   * the current workflowStatus. Taxpayer ID, receipt address, phone, email and
   * slip storage path are never returned.
   */
  async function getThankYouSlip(input: {
    donationId: unknown;
    token: unknown;
  }): Promise<PublicThankYouSlip> {
    const notFound = new HttpsError('not-found', 'ไม่พบหลักฐานการแจ้งบริจาคนี้ หรือลิงก์ไม่ถูกต้อง');
    const donationId = typeof input.donationId === 'string' ? input.donationId.trim() : '';
    const token = typeof input.token === 'string' ? input.token.trim() : '';
    if (!/^[0-9a-f]{32}$/.test(donationId) || !/^[A-Za-z0-9_-]{24,64}$/.test(token)) {
      throw notFound;
    }

    const snap = await db.doc(`donations/${donationId}`).get();
    if (!snap.exists) throw notFound;
    const data = snap.data() as DocumentData;
    const storedToken = typeof data.receiptLookupToken === 'string' ? data.receiptLookupToken : '';
    if (!storedToken) throw notFound;

    const a = Buffer.from(storedToken, 'utf8');
    const b = Buffer.from(token, 'utf8');
    if (a.length !== b.length || !timingSafeEqual(a, b)) {
      throw notFound;
    }

    const fundId = String(data.fundId || '');
    let fundTitle = fundId;
    if (fundId) {
      const summarySnap = await db.doc(`public_fund_summaries/${fundId}`).get();
      if (summarySnap.exists) {
        const title = summarySnap.get('title');
        if (typeof title === 'string' && title) fundTitle = title;
      }
    }

    return {
      donationId,
      referenceCode: String(data.referenceCode || ''),
      fundId,
      fundTitle,
      donorDisplayName: String(data.donorDisplayName || ''),
      amountSatang: Number(data.amountSatang || 0),
      amountThaiText: String(data.amountThaiText || amountToThaiText(Number(data.amountSatang || 0))),
      transferDate: String(data.transferDate || ''),
      transferTime: String(data.transferTime || ''),
      academicYear: String(data.academicYear || ''),
      workflowStatus: String(data.workflowStatus || 'submitted'),
      slipStored: !data.slipStorageError,
    };
  }

  return {
    submit, attachSlip, getTaxDetails, getSlipImage, getThankYouSlip, recordSlipStorageFailure, updateWorkflowStatus, amend, releaseSlipHash, getAmendments,
    enforceIpRateLimit, createSlipUpload,
    upsertFund, syncPublicFundSummary, buildFundQrUpload,
  };
}

export type DonationService = ReturnType<typeof createDonationService>;
