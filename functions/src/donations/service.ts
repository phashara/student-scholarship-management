import { FieldValue } from 'firebase-admin/firestore';
import type { DocumentData, Firestore } from 'firebase-admin/firestore';
import { HttpsError } from 'firebase-functions/v2/https';
import { validateDonationSubmission } from './validation.js';
import { detectSlipImageType, sha256Hex } from './slip.js';
import { formatReferenceCode, generateRandomPart } from './referenceCode.js';
import { amountToThaiText } from './amountText.js';
import { writeDonationAudit } from './audit.js';

export type Actor = { uid?: string | null; email?: string | null };

export type SubmitInput = {
  donation: unknown;
  slipBytes: Uint8Array;
};

export type SubmitResult = {
  donationId: string;
  referenceCode: string;
  amountThaiText: string;
  slipStoragePath: string;
  slipContentType: string;
  /** false when an identical submissionToken had already been recorded. */
  created: boolean;
};

export type DonationServiceDeps = {
  db: Firestore;
  /** Overridable only so a test can pin the random suffix. */
  randomPart?: () => string;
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
  const { db, randomPart = generateRandomPart } = deps;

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
          slipStoragePath: String(data.slipStoragePath || ''),
          slipContentType: String(data.slipContentType || 'image/jpeg'),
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
        transferDate: donation.transferDate,
        transferTime: donation.transferTime,
        submissionToken: donation.submissionToken,
        pdpaConsent: true,
        hasTaxDetails: donation.taxDetails !== undefined,
        slipStoragePath,
        slipSha256: slipHash,
        slipContentType: imageType,
        // Server-owned from here down. A donor cannot set these: the validator
        // builds its result from an allowlist and never spreads the input.
        workflowStatus: 'submitted',
        isCountedInFundPool: false,
        staffNotes: null,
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
        slipStoragePath,
        slipContentType: imageType,
        created: true,
      };
    });
  }

  return { submit };
}

export type DonationService = ReturnType<typeof createDonationService>;
