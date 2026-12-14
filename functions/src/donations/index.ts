import { getFirestore, FieldValue } from 'firebase-admin/firestore';
import type { Firestore } from 'firebase-admin/firestore';
import { getStorage } from 'firebase-admin/storage';
import { HttpsError, onCall } from 'firebase-functions/v2/https';
import { onDocumentWritten } from 'firebase-functions/v2/firestore';
import { createDonationService } from './service.js';
import { getAuth } from 'firebase-admin/auth';
import { verifiedStaffActor } from './actor.js';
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

/**
 * Writes the slip to its final place, and the one place that does.
 *
 * The direct write uses the runtime service account's own identity, which on
 * this project has no storage.objects.create on the bucket: the first
 * donations recorded a slip path while the object itself was never written,
 * and the only trace was a Firestore field nobody displayed. The donor's own
 * upload reaches the same bucket through a v4 signed URL and succeeds, so that
 * is the mechanism known to work here -- it is tried when the direct write is
 * refused, rather than leaving the system dependent on a console IAM grant
 * that has to be remembered again on the next project.
 *
 * Returns which route worked, so the log says which one the bucket allows.
 */
async function saveSlipObject(
  storagePath: string, bytes: Buffer, contentType: string,
): Promise<'direct' | 'signed-url'> {
  const file = getStorage().bucket().file(storagePath);
  try {
    await file.save(bytes, { contentType, resumable: false });
    return 'direct';
  } catch (refused) {
    console.error(
      `[donation] direct slip write refused path=${storagePath} `
      + `reason=${String((refused as Error)?.message || refused)}`,
    );
    const [url] = await file.getSignedUrl({
      version: 'v4', action: 'write', contentType,
      expires: Date.now() + 5 * 60 * 1000,
    });
    const response = await fetch(url, {
      method: `PUT`, headers: { 'Content-Type': contentType }, body: new Uint8Array(bytes),
    });
    if (!response.ok) {
      throw new Error(
        `signed PUT ${response.status} after the direct write was refused: `
        + String((refused as Error)?.message || refused),
      );
    }
    return 'signed-url';
  }
}

export const submitDonation = onCall(
  { region, maxInstances: 10, invoker: 'public', enforceAppCheck: true, memory: '512MiB' },
  async (request) => {
    // 30/hr, the figure spec 7.8 chose: campus wifi leaves through one NAT
    // address, so this ceiling is shared by everyone at a faculty event.
    await enforceDonationRateLimit(request, 'submit', 30, 60 * 60 * 1000);

    const { bytes, stagingPath } = await resolveSlipBytes(request.data?.slip);
    const result = await service().submit(
      { uid: request.auth?.uid ?? null, email: request.auth?.token?.email ?? null },
      { donation: request.data?.donation, slipBytes: bytes },
    );

    // After the commit, never before: a slip sitting in its final place for a
    // donation that failed to record would be a file nobody can account for.
    // A replay (created === false) must not re-upload over the stored slip.
    // Whether the donor's evidence is actually in the bucket. The form used to
    // show success and open the printable slip either way, so for an afternoon
    // donors walked away with a slip implying the faculty held an image it had
    // never been allowed to write.
    let slipStored = result.created ? false : result.slipStoredAlready;
    if (result.created) {
      try {
        const route = await saveSlipObject(result.slipStoragePath, bytes, result.slipMimeType);
        slipStored = true;
        console.log(`[donation] slip stored id=${result.donationId} via=${route}`);
        // Tidying up is not part of the slip being safe. This delete needs a
        // permission of its own, and when it sits in the same try a refused
        // delete marks a donation as having lost a slip that was just written.
        if (stagingPath) {
          await getStorage().bucket().file(stagingPath).delete({ ignoreNotFound: true })
            .catch((tidyFailure) => {
              console.error(
                `[donation] staging slip left behind path=${stagingPath} `
                + `reason=${String((tidyFailure as Error)?.message || tidyFailure)}`,
              );
            });
        }
      } catch (error) {
        // The donation is recorded and the staff member can still work from the
        // printed form, so this must not fail the donor's submission. It is
        // flagged on the document so the admin list can show it.
        //
        // Logged as a plain string as well, because the Firestore flag was the
        // only record of this and nobody was reading it: the function log
        // showed a clean submitDonation while the donor's slip was gone.
        // Structured payloads render as empty lines in `functions:log`, so the
        // message has to be text to be readable at all.
        console.error(
          `[donation] slip save failed id=${result.donationId} `
          + `path=${result.slipStoragePath} reason=${String((error as Error)?.message || error)}`,
        );
        await service().recordSlipStorageFailure(
          result.donationId, String((error as Error)?.message || error));
      }
    }

    return {
      referenceCode: result.referenceCode,
      donationId: result.donationId,
      amountThaiText: result.amountThaiText,
      // The record's figures, not the ones just sent: a replayed token returns
      // the stored donation, which staff may have amended since. The donor's
      // slip is printed from these so that it cannot contradict the record.
      amountSatang: result.amountSatang,
      transferDate: result.transferDate,
      transferTime: result.transferTime,
      donorDisplayName: result.donorDisplayName,
      receiptToken: result.receiptToken,
      slipStored,
    };
  },
);

export const getDonationThankYouSlip = onCall(
  { region, maxInstances: 10, invoker: 'public', enforceAppCheck: true },
  async (request) => {
    await enforceDonationRateLimit(request, 'thank_you_slip', 60, 60 * 1000);
    return service().getThankYouSlip({
      donationId: request.data?.donationId,
      token: request.data?.token,
    });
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
    const actor = await staffActor(request);
    await enforceDonationRateLimit(request, 'read_tax', 120, 60 * 60 * 1000);
    return service().getTaxDetails(
      actor,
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
/**
 * Puts a slip back on a donation whose image was lost.
 *
 * Staff-only, and the one repair for a donation recorded without its evidence:
 * the alternative was a second donation document for the same transfer, which
 * would have counted the money twice. The object is written after the
 * transaction commits, exactly as submitDonation does, and a failed write is
 * recorded on the donation rather than hidden -- the whole reason this function
 * had to exist is that such a failure once went unseen.
 */
export const attachDonationSlip = onCall(
  { region, maxInstances: 5, invoker: 'public', enforceAppCheck: true, memory: '512MiB' },
  async (request) => {
    const actor = await staffActor(request);
    await enforceDonationRateLimit(request, 'attach_slip', 60, 60 * 60 * 1000);

    const { bytes, stagingPath } = await resolveSlipBytes(request.data?.slip);
    const result = await service().attachSlip(actor, {
      donationId: request.data?.donationId,
      slipBytes: bytes,
      reason: request.data?.reason,
    });

    try {
      const route = await saveSlipObject(result.slipStoragePath, bytes, result.slipMimeType);
      console.log(
        `[donation] slip attached id=${request.data?.donationId} `
        + `attempt=${result.attempt} via=${route}`,
      );
      if (stagingPath) {
        await getStorage().bucket().file(stagingPath).delete({ ignoreNotFound: true })
          .catch(() => undefined);
      }
    } catch (error) {
      // The id the service already validated and wrote against, not one
      // parsed back out of the path.
      await service().recordSlipStorageFailure(
        String(request.data?.donationId || ''),
        String((error as Error)?.message || error));
      throw new HttpsError(
        'internal',
        'บันทึกไฟล์สลิปลงที่เก็บไม่สำเร็จ ข้อมูลรายการไม่เปลี่ยน กรุณาลองใหม่หรือแจ้งผู้ดูแลระบบ',
      );
    }

    return { slipStoragePath: result.slipStoragePath, attempt: result.attempt };
  },
);

export const updateDonationWorkflowStatus = onCall(
  { region, maxInstances: 5, invoker: 'public', enforceAppCheck: true },
  async (request) => {
    const actor = await staffActor(request);
    await enforceDonationRateLimit(request, 'status', 300, 60 * 60 * 1000);
    return service().updateWorkflowStatus(
      actor,
      {
        donationId: request.data?.donationId,
        toStatus: request.data?.toStatus,
        internalMemoRef: request.data?.internalMemoRef,
        staffNotes: request.data?.staffNotes,
      },
    );
  },
);

/**
 * Every staff-facing callable goes through here, and it asks Auth who the
 * caller is now rather than trusting an ID token that can be up to an hour
 * old. See actor.ts for why.
 */
const staffActor = (request: { auth?: { uid: string; token?: Record<string, unknown> } }) =>
  verifiedStaffActor(getAuth(), request);

export const amendDonation = onCall(
  { region, maxInstances: 5, invoker: 'public', enforceAppCheck: true },
  async (request) => {
    const actor = await staffActor(request);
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
    const actor = await staffActor(request);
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
    const actor = await staffActor(request);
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
    const actor = await staffActor(request);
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
/**
 * The slip bytes for the printed form.
 *
 * Exists so the browser never has to reach into the bucket directly, which
 * needs a CORS rule set by hand outside this repository; while that is
 * missing every form prints with an empty slip box. The read is audited, as
 * the image carries the donor's name and bank account.
 */
export const getDonationSlipImage = onCall(
  { region, maxInstances: 4, memory: '512MiB', invoker: 'public', enforceAppCheck: true },
  async (request) => {
    const actor = await staffActor(request);
    await enforceDonationRateLimit(request, 'read_slip', 300, 60 * 60 * 1000);
    return service().getSlipImage(actor, { donationId: request.data?.donationId });
  },
);

export const getDonationAmendments = onCall(
  { region, maxInstances: 5, invoker: 'public', enforceAppCheck: true },
  async (request) => {
    const actor = await staffActor(request);
    await enforceDonationRateLimit(request, 'read_amendments', 300, 60 * 60 * 1000);
    return service().getAmendments(actor, { donationId: request.data?.donationId });
  },
);

/**
 * Records and returns visitor statistics (today / month / total in Asia/Bangkok
 * time) for the public donation portal. Client passes `countVisit: false` when
 * the current browser session has already been counted so refreshes read fresh
 * figures without inflating the counter.
 */
export const recordDonationPageVisit = onCall(
  { region, maxInstances: 10, invoker: 'public', enforceAppCheck: true },
  async (request) => {
    const countVisit = request.data?.countVisit !== false;
    if (countVisit) {
      await enforceDonationRateLimit(request, 'visit_count', 30, 60 * 60 * 1000);
    }
    const bangkokNow = new Date(Date.now() + 7 * 60 * 60 * 1000);
    const todayKey = bangkokNow.toISOString().slice(0, 10);
    const monthKey = bangkokNow.toISOString().slice(0, 7);
    const ref = db().collection('site_metrics').doc('donate_visitors');

    return db().runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      const data = snap.data() || {};
      const baseToday = data.todayKey === todayKey ? Number(data.todayCount || 0) : 0;
      const baseMonth = data.monthKey === monthKey ? Number(data.monthCount || 0) : 0;
      const baseTotal = Number(data.totalCount || 0);

      if (!countVisit) {
        return { today: baseToday, month: baseMonth, total: baseTotal };
      }

      const today = baseToday + 1;
      const month = baseMonth + 1;
      const total = baseTotal + 1;
      tx.set(
        ref,
        {
          todayKey,
          todayCount: today,
          monthKey,
          monthCount: month,
          totalCount: total,
          updatedAt: FieldValue.serverTimestamp(),
        },
        { merge: true },
      );
      return { today, month, total };
    });
  },
);
