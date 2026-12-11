/** The donor-facing form's shape. Flat on purpose: the tax fields sit beside
 * the rest so a single controlled-input map can drive the whole form, and the
 * service nests them into `taxDetails` only when the track calls for it. */
export type DonationFormInput = {
  fundId: string;
  academicYear: string;
  taxTrack: 'tax_deduction' | 'no_tax_deduction' | '';
  donorDisplayName: string;
  isAnonymousPublic: boolean;
  amount: string;
  transferDate: string;
  transferTime: string;
  pdpaConsent: boolean;
  donorEmail?: string;
  donorPhone?: string;
  alumniNote?: string;
  wishMessage?: string;
  entityType?: string;
  taxReceiptName?: string;
  taxId?: string;
  receiptDeliveryAddress?: string;
  phone?: string;
  deliveryPreference?: string;
};

export type PublicFundSummary = {
  /** How to send the money. Absent until an admin configures the fund. */
  receivingAccountDisplay?: {
    bankName: string;
    accountName: string;
    accountNumber: string;
    qrAssetPath?: string;
  };
  id: string;
  title: string;
  fundType: string;
  restrictedDepartment?: string;
  targetAmount: number;
  totalRaisedAmount: number;
  confirmedDonorCount: number;
  status: string;
};

export type SubmitDonationResult = {
  slipStored: boolean;
  referenceCode: string;
  donationId: string;
  amountThaiText: string;
};
