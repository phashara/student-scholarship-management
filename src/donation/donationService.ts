// db, not just the side effect: src/firebase.ts is the one place that
// reads firestoreDatabaseId from the config. A handle built here would
// silently point at (default), which this project does not use.
import { db } from '../firebase';
import { getApp } from 'firebase/app';
import { getFunctions, httpsCallable } from 'firebase/functions';
import {collection, getDocs} from 'firebase/firestore';
import type { DonationFormInput, DonationVisitorStats, PublicFundSummary, PublicThankYouSlip, SubmitDonationResult } from './types';
import { blobToBase64, resizeSlipImage } from './utils/imageResize';
import { withTimeout } from './utils/withTimeout';

const REGION = 'asia-southeast1';

/** The side-effect import above initialises the app and App Check; this takes
 * that same app rather than creating a second one. */
const app = getApp();
const functions = getFunctions(app, REGION);

const callCreateSlipUploadUrl = httpsCallable<
  { contentType: string },
  { uploadUrl: string | null; stagingPath: string; expiresAt: string; contentType: string }
>(functions, 'createSlipUploadUrl');

const callSubmitDonation = httpsCallable<
  { donation: unknown; slip: { stagingPath: string } | { bytesBase64: string } },
  SubmitDonationResult
>(functions, 'submitDonation');

const callGetThankYouSlip = httpsCallable<
  { donationId: string; token: string },
  PublicThankYouSlip
>(functions, 'getDonationThankYouSlip');

const callRecordDonationVisit = httpsCallable<
  { countVisit: boolean },
  DonationVisitorStats
>(functions, 'recordDonationPageVisit');

const VISIT_SESSION_KEY = 'socsci_donate_visit_counted_v1';

export async function recordDonationVisit(): Promise<DonationVisitorStats> {
  let alreadyCounted = false;
  try {
    alreadyCounted = window.sessionStorage.getItem(VISIT_SESSION_KEY) === '1';
  } catch {
    // Private browsing or blocked storage — fall back to counting once.
  }
  const { data } = await withTimeout(
    callRecordDonationVisit({ countVisit: !alreadyCounted }),
    FUND_LOAD_TIMEOUT_MS,
    'visit-stats-timeout',
  );
  if (!alreadyCounted) {
    try {
      window.sessionStorage.setItem(VISIT_SESSION_KEY, '1');
    } catch {
      // ignore storage errors
    }
  }
  return data;
}

export async function fetchThankYouSlip(
  donationId: string,
  token: string,
): Promise<PublicThankYouSlip> {
  const { data } = await withTimeout(
    callGetThankYouSlip({ donationId, token }),
    FUND_LOAD_TIMEOUT_MS,
    'slip-lookup-timeout',
  );
  return data;
}

/**
 * Reads the public figures only. This entry must never touch
 * `public_applications` (spec 7.9): a donor has no business subscribing to the
 * student applicant list, and a listener here would pull it into the donation
 * bundle as well.
 */
/** Long enough for a slow phone connection, short enough that a donor is not
 * left guessing (see utils/withTimeout for why this cap exists at all). */
const FUND_LOAD_TIMEOUT_MS = 12_000;

async function loadPublicFunds(): Promise<PublicFundSummary[]> {
  const snapshot = await getDocs(collection(db, 'public_fund_summaries'));
  return snapshot.docs
    .map((doc) => ({ id: doc.id, ...(doc.data() as Omit<PublicFundSummary, 'id'>) }))
    .filter((fund) => fund.status === 'active')
    .sort((a, b) => a.title.localeCompare(b.title, 'th'));
}

export function fetchPublicFunds(): Promise<PublicFundSummary[]> {
  return withTimeout(loadPublicFunds(), FUND_LOAD_TIMEOUT_MS, 'fund-load-timeout');
}

/** Splits the flat form into the nested shape the callable validates. */
function toCallablePayload(input: DonationFormInput) {
  const donation: Record<string, unknown> = {
    fundId: input.fundId,
    academicYear: input.academicYear,
    taxTrack: input.taxTrack,
    donorDisplayName: input.donorDisplayName.trim(),
    isAnonymousPublic: input.isAnonymousPublic,
    amount: input.amount.replace(/,/g, ''),
    transferDate: input.transferDate,
    transferTime: input.transferTime,
    submissionToken: crypto.randomUUID(),
    pdpaConsent: true,
  };
  for (const key of ['donorEmail', 'donorPhone', 'alumniNote', 'wishMessage'] as const) {
    const value = input[key]?.trim();
    if (value) donation[key] = value;
  }
  // Both tracks: the faculty issues a receipt for every donation and posts it
  // to the address given here. Only the deduction's own fields are added for
  // the donor who claimed it -- the server refuses a taxpayer id on the other
  // track, so none is ever put in the payload.
  const receipt: Record<string, unknown> = {
    taxReceiptName: input.taxReceiptName?.trim(),
    receiptDeliveryAddress: input.receiptDeliveryAddress?.trim(),
    phone: input.phone?.trim(),
  };
  if (input.taxTrack === 'tax_deduction') {
    receipt.entityType = input.entityType;
    receipt.taxId = input.taxId?.trim();
    receipt.deliveryPreference = input.deliveryPreference;
  }
  donation.taxDetails = receipt;
  return donation;
}

/**
 * Submits one donation, slip and all.
 *
 * The submission token is generated once per call. A retry after a network
 * error would mint a new one and so could record the gift twice -- which is
 * exactly why the caller holds onto the token across retries (see
 * DonationForm). The server keys the donation on it.
 *
 * Two upload routes: a v4 signed URL when the deployment has the IAM grant for
 * it (prerequisite P3), and otherwise the bytes travel inside the callable.
 * The fallback is not dead code -- it is what runs if that grant is missing.
 */
export async function submitDonation(
  input: DonationFormInput,
  slipFile: File,
  submissionToken?: string,
): Promise<SubmitDonationResult> {
  const { blob, contentType } = await resizeSlipImage(slipFile);
  const donation = toCallablePayload(input);
  if (submissionToken) donation.submissionToken = submissionToken;

  let slip: { stagingPath: string } | { bytesBase64: string };
  try {
    const { data } = await callCreateSlipUploadUrl({ contentType });
    if (!data.uploadUrl) throw new Error('no signed url');
    const response = await fetch(data.uploadUrl, {
      method: 'PUT',
      headers: { 'Content-Type': contentType },
      body: blob,
    });
    if (!response.ok) throw new Error(`upload failed with ${response.status}`);
    slip = { stagingPath: data.stagingPath };
  } catch (uploadFailure) {
    // Falling back is right -- the donor must not lose a donation because the
    // upload route is unavailable -- but doing it in silence is not. This
    // fallback ran on every donation for an afternoon while the signed upload
    // was being refused for a missing permission, and nothing anywhere said so.
    console.warn(
      '[donation] slip upload refused, sending the bytes inline instead',
      uploadFailure,
    );
    slip = { bytesBase64: await blobToBase64(blob) };
  }

  const { data } = await callSubmitDonation({ donation, slip });
  return data;
}

/**
 * A public download URL for a fund's QR image.
 *
 * Built by hand rather than with getDownloadURL, because the donor is not
 * signed in and the SDK call would need a round trip and a token. These
 * objects live under public_fund_assets, which storage.rules makes world
 * readable precisely so this page can show them.
 */
export function fundQrUrl(assetPath: string): string {
  const bucket = (getApp().options as { storageBucket?: string }).storageBucket ?? '';
  return `https://firebasestorage.googleapis.com/v0/b/${bucket}/o/${encodeURIComponent(assetPath)}?alt=media`;
}
