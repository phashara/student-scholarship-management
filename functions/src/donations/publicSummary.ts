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
  return summary;
}
