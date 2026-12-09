import { totalRaised } from './fundMath.js';

/**
 * The only fields the public page may see (spec 7.10): no donor names, no
 * per-donation amounts, no wish messages, and above all no bank account.
 */
export type PublicFundSummary = {
  title: string;
  fundType: string;
  restrictedDepartment?: string;
  targetAmount: number;
  totalRaisedAmount: number;
  confirmedDonorCount: number;
  status: string;
  /**
   * How to actually send the money. Published deliberately: a donor who cannot
   * see a bank account or a QR code is being asked to attach a slip for a
   * transfer they have no way to make (spec 7.11). These are advertised
   * figures, not personal data -- and they go through their own allowlist, so
   * an internal note or a signatory's id on the fund document cannot ride
   * along into a collection that is readable by anyone.
   */
  receivingAccountDisplay?: {
    bankName: string;
    accountName: string;
    accountNumber: string;
    qrAssetPath?: string;
  };
};

/**
 * Builds the public projection from an allowlist, never by spreading the fund.
 *
 * This is load-bearing in a way rules cannot help with (spec 13.4): Admin SDK
 * writes bypass security rules, and public_fund_summaries is `read: if true`.
 * If this function ever copied receivingAccountDisplay.accountNumber or a
 * wishMessage, the whole internet would have it and no rule could intervene.
 * Spreading the source document is therefore not a style choice here.
 *
 * totalRaisedAmount folds the carry-over in for display only; the fund keeps
 * the two figures apart so staff can still tell which money came from this
 * round of giving (spec 7.7).
 */
export function buildPublicFundSummary(fund: Record<string, unknown>): PublicFundSummary {
  const summary: PublicFundSummary = {
    title: String(fund.title ?? ''),
    fundType: String(fund.fundType ?? ''),
    targetAmount: Number(fund.targetAmount ?? 0),
    totalRaisedAmount: totalRaised({
      initialCarryOverAmount: Number(fund.initialCarryOverAmount ?? 0),
      totalConfirmedAmount: Number(fund.totalConfirmedAmount ?? 0),
    }),
    confirmedDonorCount: Number(fund.confirmedDonorCount ?? 0),
    status: String(fund.status ?? ''),
  };
  if (typeof fund.restrictedDepartment === 'string' && fund.restrictedDepartment !== '') {
    summary.restrictedDepartment = fund.restrictedDepartment;
  }
  const account = fund.receivingAccountDisplay;
  if (account && typeof account === 'object' && !Array.isArray(account)) {
    const source = account as Record<string, unknown>;
    const bankName = typeof source.bankName === 'string' ? source.bankName : '';
    const accountName = typeof source.accountName === 'string' ? source.accountName : '';
    const accountNumber = typeof source.accountNumber === 'string' ? source.accountNumber : '';
    if (bankName || accountName || accountNumber) {
      summary.receivingAccountDisplay = { bankName, accountName, accountNumber };
      // Only a path under the world-readable prefix. Anything else would point
      // the public page at a private object and fail, or worse, succeed.
      if (typeof source.qrAssetPath === 'string'
        && /^public_fund_assets\/[A-Za-z0-9._\-/]{1,160}$/.test(source.qrAssetPath)) {
        summary.receivingAccountDisplay.qrAssetPath = source.qrAssetPath;
      }
    }
  }

  return summary;
}
