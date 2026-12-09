import { getFirestore, FieldValue } from 'firebase-admin/firestore';
import type { Firestore } from 'firebase-admin/firestore';
import { getStorage } from 'firebase-admin/storage';
import { HttpsError, onCall } from 'firebase-functions/v2/https';
import { onDocumentWritten } from 'firebase-functions/v2/firestore';
import { createDonationService } from './service.js';
import { MAX_SLIP_BYTES } from './slip.js';

const databaseId = 'ai-studio-fe3c4a48-112f-4eaf-a043-a8df974c73b0';
const region = 'asia-southeast1';

/**
 * Lazily resolved, and it has to be.
 *
 * functions/src/index.ts re-exports this module, and in ESM a re-export is an
 * import: it is hoisted, so this file's top level runs BEFORE index.ts calls
 * initializeApp(). Touching getFirestore() at module scope here therefore
 * throws "The default Firebase app does not exist" the moment the function is
 * loaded -- at deploy, not in some edge case. It also made this module
 * impossible to require from a test, which is how the problem surfaced.
 */
let cachedDb: Firestore | undefined;
function db(): Firestore {
  if (!cachedDb) cachedDb = getFirestore(databaseId);
  return cachedDb;
}

let cachedService: ReturnType<typeof createDonationService> | undefined;
function service(): ReturnType<typeof createDonationService> {
  if (!cachedService) cachedService = createDonationService({ db: db() });
  return cachedService;
}

/**
 * Delegates to the service, which owns the budget so that the limits are
 * exercised by the emulator tests. Same collection and window semantics as
 * Phase 1's enforceRateLimit, kept separate from it so this branch only ever
 * appends to functions/src/index.ts.
 */
async function enforceDonationRateLimit(
  request: { rawRequest?: { ip?: string } },
  action: string,
  limit: number,
  windowMs: number,
): Promise<void> {
  await service().enforceIpRateLimit(request.rawRequest?.ip, action, limit, windowMs);
}

/**
 * Base64 inflates by about a third, so this is the largest encoded string that
 * could still decode to an acceptable image. Checked before decoding: decoding
 * first would let a caller spend the function's memory to be told no.
 */
const MAX_SLIP_BASE64_CHARS = Math.ceil((MAX_SLIP_BYTES * 4) / 3) + 1024;

async function resolveSlipBytes(raw: unknown): Promise<{ bytes: Buffer; stagingPath?: string }> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new HttpsError('invalid-argument', 'ไม่พบสลิปการโอนเงิน');
  }
  const slip = raw as Record<string, unknown>;

  if (typeof slip.bytesBase64 === 'string') {
    if (slip.bytesBase64.length > MAX_SLIP_BASE64_CHARS) {
      throw new HttpsError('invalid-argument', 'ไฟล์สลิปใหญ่เกินกำหนด');
    }
    return { bytes: Buffer.from(slip.bytesBase64, 'base64') };
  }

  if (typeof slip.stagingPath === 'string') {
    // Must stay inside the staging prefix. Without this check a caller could
    // name any object in the bucket and have the function read it out.
    if (!/^staging_slips\/[A-Za-z0-9._-]{1,120}$/.test(slip.stagingPath)) {
      throw new HttpsError('invalid-argument', 'ตำแหน่งไฟล์สลิปไม่ถูกต้อง');
    }
    const file = getStorage().bucket().file(slip.stagingPath);
    const [metadata] = await file.getMetadata().catch(() => {
      throw new HttpsError('not-found', 'ไม่พบไฟล์สลิปที่อัปโหลดไว้');
    });
    if (Number(metadata.size || 0) > MAX_SLIP_BYTES) {
      throw new HttpsError('invalid-argument', 'ไฟล์สลิปใหญ่เกินกำหนด');
    }
    const [bytes] = await file.download();
    return { bytes, stagingPath: slip.stagingPath };
  }

  throw new HttpsError('invalid-argument', 'ไม่พบสลิปการโอนเงิน');
}

export const submitDonation = onCall(
  { region, maxInstances: 10, invoker: 'public', enforceAppCheck: true, memory: '512MiB' },
  async (request) => {
    await enforceDonationRateLimit(request, 'submit', 20, 60 * 60 * 1000);

    const { bytes, stagingPath } = await resolveSlipBytes(request.data?.slip);
    const result = await service().submit(
      { uid: request.auth?.uid ?? null, email: request.auth?.token?.email ?? null },
      { donation: request.data?.donation, slipBytes: bytes },
    );

    // After the commit, never before: a slip sitting in its final place for a
    // donation that failed to record would be a file nobody can account for.
    // A replay (created === false) must not re-upload over the stored slip.
    if (result.created) {
      try {
        await getStorage()
          .bucket()
          .file(result.slipStoragePath)
          .save(bytes, { contentType: result.slipMimeType, resumable: false });
        if (stagingPath) await getStorage().bucket().file(stagingPath).delete({ ignoreNotFound: true });
      } catch (error) {
        // The donation is recorded and the staff member can still work from the
        // printed form, so this must not fail the donor's submission. It is
        // flagged on the document so the admin list can show it.
        await db().doc(`donations/${result.donationId}`).set(
          { slipStorageError: String((error as Error)?.message || error), updatedAt: FieldValue.serverTimestamp() },
          { merge: true },
        );
      }
    }

    return {
      referenceCode: result.referenceCode,
      donationId: result.donationId,
      amountThaiText: result.amountThaiText,
    };
  },
);

/**
 * donation_tax_details is `read: if false` for every client, admin included, so
 * this is the only route to a taxpayer id or a receipt address. The audit record
 * is written in the same transaction as the read (see service.getTaxDetails),
 * which is what stops the audit from being advisory.
 */
export const getDonationTaxDetails = onCall(
  { region, maxInstances: 5, invoker: 'public', enforceAppCheck: true },
  async (request) => {
    if (!request.auth) throw new HttpsError('unauthenticated', 'ต้องเข้าสู่ระบบก่อน');
    await enforceDonationRateLimit(request, 'read_tax', 120, 60 * 60 * 1000);
    return service().getTaxDetails(
      {
        uid: request.auth.uid,
        email: typeof request.auth.token?.email === 'string' ? request.auth.token.email : null,
        claims: request.auth.token as unknown as Record<string, unknown>,
      },
      { donationId: request.data?.donationId, purpose: request.data?.purpose },
    );
  },
);

/**
 * There is deliberately no deleteDonation. A donation that turns out to be
 * wrong is moved to `rejected`, which reverses its effect on the fund and
 * leaves the record and its audit trail in place. Hard deletion would destroy
 * the only evidence of what the faculty told the finance division.
 */
export const updateDonationWorkflowStatus = onCall(
  { region, maxInstances: 5, invoker: 'public', enforceAppCheck: true },
  async (request) => {
    if (!request.auth) throw new HttpsError('unauthenticated', 'ต้องเข้าสู่ระบบก่อน');
    await enforceDonationRateLimit(request, 'status', 300, 60 * 60 * 1000);
    return service().updateWorkflowStatus(
      {
        uid: request.auth.uid,
        email: typeof request.auth.token?.email === 'string' ? request.auth.token.email : null,
        claims: request.auth.token as unknown as Record<string, unknown>,
      },
      {
        donationId: request.data?.donationId,
        toStatus: request.data?.toStatus,
        internalMemoRef: request.data?.internalMemoRef,
        staffNotes: request.data?.staffNotes,
      },
    );
  },
);

const staffActor = (request: { auth?: { uid: string; token?: Record<string, unknown> } }) => {
  if (!request.auth) throw new HttpsError('unauthenticated', 'ต้องเข้าสู่ระบบก่อน');
  return {
    uid: request.auth.uid,
    email: typeof request.auth.token?.email === 'string' ? request.auth.token.email : null,
    claims: request.auth.token as Record<string, unknown>,
  };
};

export const amendDonation = onCall(
  { region, maxInstances: 5, invoker: 'public', enforceAppCheck: true },
  async (request) => {
    const actor = staffActor(request);
    await enforceDonationRateLimit(request, 'amend', 300, 60 * 60 * 1000);
    return service().amend(actor, {
      donationId: request.data?.donationId,
      patch: request.data?.patch,
      reason: request.data?.reason,
    });
  },
);

/**
 * Reopens the slip dedup for one donation. Rate limited harder than the rest:
 * it is the only call that lets a previously used slip through again, so a
 * compromised staff session should not be able to clear them in bulk.
 */
export const releaseSlipHash = onCall(
  { region, maxInstances: 2, invoker: 'public', enforceAppCheck: true },
  async (request) => {
    const actor = staffActor(request);
    await enforceDonationRateLimit(request, 'release_slip', 20, 60 * 60 * 1000);
    return service().releaseSlipHash(actor, {
      donationId: request.data?.donationId,
      reason: request.data?.reason,
    });
  },
);

export const upsertScholarshipFund = onCall(
  { region, maxInstances: 2, invoker: 'public', enforceAppCheck: true },
  async (request) => {
    const actor = staffActor(request);
    await enforceDonationRateLimit(request, 'fund', 60, 60 * 60 * 1000);
    return service().upsertFund(actor, { fundId: request.data?.fundId, fund: request.data?.fund });
  },
);

/**
 * A v4 signed URL needs roles/iam.serviceAccountTokenCreator on the function's
 * own service account (prerequisite P3). If that grant is missing the signing
 * call fails, so the path is still returned and the client falls back to
 * sending bytes through the callable.
 */
export const createFundQrUploadUrl = onCall(
  { region, maxInstances: 2, invoker: 'public', enforceAppCheck: true },
  async (request) => {
    const actor = staffActor(request);
    await enforceDonationRateLimit(request, 'fund_qr', 60, 60 * 60 * 1000);
    return service().buildFundQrUpload(
      actor,
      { fundId: request.data?.fundId, contentType: request.data?.contentType },
      async (assetPath, contentType) => {
        const [url] = await getStorage().bucket().file(assetPath).getSignedUrl({
          version: 'v4', action: 'write', contentType,
          expires: Date.now() + 10 * 60 * 1000,
        });
        return url;
      },
    );
  },
);

/**
 * Keeps the public figures current as donations are verified.
 *
 * `database: databaseId` is not optional decoration. Omit it and the trigger
 * binds to "(default)", which this project does not use: it would deploy
 * cleanly, cost nothing, and never fire, and the public page would quietly
 * freeze with no error anywhere. tests/rules/donation-trigger-config.cjs
 * asserts the binding for exactly that reason.
 */
export const syncPublicFundSummary = onDocumentWritten(
  { document: 'scholarship_funds/{fundId}', database: databaseId, region, maxInstances: 5 },
  async (event) => {
    await service().syncPublicFundSummary(event.params.fundId);
  },
);

/**
 * Public and unauthenticated: a donor is not signed in. App Check and the
 * per-IP budget are the whole defence, which is why prerequisite P2 (App Check
 * enforcement) is a go-live gate and not a nicety — on Blaze there is no hard
 * spending cap behind it.
 */
export const createSlipUploadUrl = onCall(
  { region, maxInstances: 10, invoker: 'public', enforceAppCheck: true },
  async (request) =>
    service().createSlipUpload(
      request.rawRequest?.ip,
      { contentType: request.data?.contentType },
      async (stagingPath, contentType) => {
        const [url] = await getStorage().bucket().file(stagingPath).getSignedUrl({
          version: 'v4', action: 'write', contentType,
          expires: Date.now() + 10 * 60 * 1000,
        });
        return url;
      },
    ),
);

/**
 * donation_amendments is read:if false, so this is the only way to the trail.
 * The audit record shares the read's transaction (see service.getAmendments).
 */
export const getDonationAmendments = onCall(
  { region, maxInstances: 5, invoker: 'public', enforceAppCheck: true },
  async (request) => {
    const actor = staffActor(request);
    await enforceDonationRateLimit(request, 'read_amendments', 300, 60 * 60 * 1000);
    return service().getAmendments(actor, { donationId: request.data?.donationId });
  },
);
