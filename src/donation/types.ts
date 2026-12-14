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
  referenceCode: string;
  donationId: string;
  amountThaiText: string;
  /** The figures as the record holds them. A replayed token returns the stored
   *  donation, which staff may have amended, so the donor's slip is printed
   *  from these rather than from what the form still shows. */
  amountSatang: number;
  transferDate: string;
  transferTime: string;
  donorDisplayName: string;
  /** Token for the QR code that re-opens this thank-you slip from the server. */
  receiptToken?: string;
  /** Whether the donor's slip image actually reached the bucket. False means
   *  the donation is recorded but its evidence is not, and the donor has to be
   *  told rather than shown a printable slip that implies otherwise. */
  slipStored: boolean;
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

export type DonationVisitorStats = {
  today: number;
  month: number;
  total: number;
};
