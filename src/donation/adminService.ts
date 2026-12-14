// db, not just the side effect: src/firebase.ts is the one place that
// reads firestoreDatabaseId from the config. A handle built here would
// silently point at (default), which this project does not use.
import { db } from '../firebase';
import { getApp } from 'firebase/app';
import { getFunctions, httpsCallable } from 'firebase/functions';
import {collection, getDocs, limit, orderBy, query, where} from 'firebase/firestore';

const REGION = 'asia-southeast1';

const app = getApp();
const functions = getFunctions(app, REGION);

export type DonationRow = {
  id: string;
  referenceCode: string;
  fundId: string;
  donorDisplayName: string;
  amountSatang: number;
  amountThaiText: string;
  transferDate: string;
  transferTime: string;
  workflowStatus: string;
  isCountedInFundPool: boolean;
  hasTaxDetails: boolean;
  taxTrack: string;
  slipStoragePath: string;
  /** Set by submitDonation when the slip never reached its final place in the
   *  bucket. The only record of why an image is missing, and until now nothing
   *  displayed it. */
  slipStorageError?: string;
  staffNotes?: string | null;
  internalMemoRef?: string | null;
  amendmentCount?: number;
  academicYear: string;
  wishMessage?: string | null;
  donorEmail?: string | null;
  donorPhone?: string | null;
  alumniNote?: string | null;
  receiptLookupToken?: string;
};

export type TaxDetails = {
  entityType: string; taxReceiptName: string; taxId: string;
  receiptDeliveryAddress: string; phone: string; deliveryPreference: string;
};

export type Amendment = {
  fieldPath: string; oldValue: unknown; newValue: unknown;
  reason: string; amendedByEmail: string | null;
  amendedAt?: { toDate?: () => Date };
};

export const WORKFLOW_LABELS: Record<string, string> = {
  submitted: 'รอตรวจสอบ',
  verified_in_faculty: 'ตรวจสอบแล้ว (นับเข้ากองทุน)',
  memo_forwarded: 'ส่งบันทึกข้อความแล้ว',
  rejected: 'ปฏิเสธ',
};

/**
 * The transitions staff may make from each status (spec 7.7).
 *
 * Every status can still be reached from every other one: a mistake has to be
 * reversible, and `rejected` subtracts the amount back out rather than
 * destroying the record. The map exists to label the buttons, not to lock
 * anyone in.
 */
export const NEXT_STATUSES: Record<string, string[]> = {
  submitted: ['verified_in_faculty', 'rejected'],
  verified_in_faculty: ['memo_forwarded', 'rejected', 'submitted'],
  memo_forwarded: ['verified_in_faculty', 'rejected'],
  rejected: ['submitted', 'verified_in_faculty'],
};

/**
 * Reads the donation list directly. Rules allow this for donation_admin and
 * admin; the taxpayer id and the receipt address are NOT here — they live in a
 * collection no client can read, reachable only through loadTaxDetails below.
 */
export async function listDonations(filters: {
  status?: string; fundId?: string; max?: number;
}): Promise<DonationRow[]> {
  const parts = [collection(db, 'donations')] as const;
  const constraints = [];
  if (filters.status) constraints.push(where('workflowStatus', '==', filters.status));
  if (filters.fundId) constraints.push(where('fundId', '==', filters.fundId));
  constraints.push(orderBy('createdAt', 'desc'), limit(filters.max ?? 200));
  const snapshot = await getDocs(query(parts[0], ...constraints));
  return snapshot.docs.map((doc) => ({ id: doc.id, ...(doc.data() as Omit<DonationRow, 'id'>) }));
}

/**
 * The slip image, fetched through the callable rather than from the bucket.
 *
 * A browser cannot download a private object without a rule someone sets by
 * hand in a console, outside this repository. Reading the bytes server-side
 * removes that step and leaves an audit record of who looked.
 */
export const loadSlipImage = httpsCallable<
  { donationId: string },
  { contentType: string; base64: string }
>(functions, 'getDonationSlipImage');

/**
 * Puts the donor's slip back on a donation that lost its image. Staff-only;
 * the server writes a new object rather than replacing the old name, because
 * the service account may not delete a stored slip.
 */
export const attachSlip = httpsCallable<
  { donationId: string; slip: { bytesBase64: string }; reason: string },
  { slipStoragePath: string; attempt: number }
>(functions, 'attachDonationSlip');

export const loadTaxDetails = httpsCallable<
  { donationId: string; purpose: 'view' | 'print' }, { taxDetails: TaxDetails | null }
>(functions, 'getDonationTaxDetails');

export const loadAmendments = httpsCallable<
  { donationId: string }, { amendments: Amendment[] }
>(functions, 'getDonationAmendments');

export const setWorkflowStatus = httpsCallable<
  { donationId: string; toStatus: string; internalMemoRef?: string; staffNotes?: string },
  { workflowStatus: string; fundTotalConfirmedAmount: number }
>(functions, 'updateDonationWorkflowStatus');

export const amendDonation = httpsCallable<
  { donationId: string; patch: Record<string, unknown>; reason: string },
  { amendmentCount: number; fundTotalConfirmedAmount: number }
>(functions, 'amendDonation');

export const releaseSlipHash = httpsCallable<
  { donationId: string; reason: string }, { released: true }
>(functions, 'releaseSlipHash');

export const upsertScholarshipFund = httpsCallable<
  { fundId?: string; fund: Record<string, unknown> }, { fundId: string }
>(functions, 'upsertScholarshipFund');

export const createFundQrUploadUrl = httpsCallable<
  { fundId: string; contentType: string },
  { assetPath: string; uploadUrl: string | null; contentType: string }
>(functions, 'createFundQrUploadUrl');

export type AdminFund = {
  id: string;
  title: string;
  /** Printed as the header of the A4 intake form. Configured per fund, because
   * a named fund often carries the donor's or the endowment's name. */
  printHeaderOrgName?: string;
} & Record<string, unknown>;

export async function listFundsForAdmin(): Promise<AdminFund[]> {
  const snapshot = await getDocs(collection(db, 'scholarship_funds'));
  return snapshot.docs.map((doc) => ({ id: doc.id, ...doc.data() } as AdminFund));
}

export const satangToBaht = (satang: number): string =>
  (Number(satang || 0) / 100).toLocaleString('th-TH', { minimumFractionDigits: 2 });
