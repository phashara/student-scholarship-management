import { HttpsError } from 'firebase-functions/v2/https';

export type WorkflowStatus = 'submitted' | 'verified_in_faculty' | 'memo_forwarded' | 'rejected';

const STATUSES = new Set(['submitted', 'verified_in_faculty', 'memo_forwarded', 'rejected']);

/**
 * The two states whose money belongs to the fund. `submitted` has not been
 * checked against a slip yet; `rejected` has been taken back.
 */
const COUNTED_STATUSES = new Set(['verified_in_faculty', 'memo_forwarded']);

export type FundDelta = {
  amountDelta: number;
  countDelta: number;
  nextIsCounted: boolean;
};

export type FundTotals = {
  initialCarryOverAmount: number;
  totalConfirmedAmount: number;
};

function assertStatus(value: unknown, label: string): WorkflowStatus {
  if (typeof value !== 'string' || !STATUSES.has(value)) {
    throw new HttpsError('invalid-argument', `สถานะ${label}ไม่ถูกต้อง`);
  }
  return value as WorkflowStatus;
}

/**
 * How a status change moves the fund balance.
 *
 * Spec 7.7: the decision reads `isCounted`, never the status the record is
 * leaving. That is what makes pressing the same button twice a no-op — and it
 * also means a record whose flag disagrees with its status gets repaired on the
 * next transition instead of understating the fund forever.
 *
 * `from` is validated but does not drive the arithmetic; it is part of the
 * signature so callers and the audit log agree on what moved.
 */
export function fundDelta(
  from: WorkflowStatus,
  to: WorkflowStatus,
  isCounted: boolean,
  amountSatang: number,
): FundDelta {
  assertStatus(from, 'เดิม');
  const next = assertStatus(to, 'ใหม่');
  if (typeof amountSatang !== 'number' || !Number.isInteger(amountSatang) || amountSatang < 1) {
    throw new HttpsError('invalid-argument', 'จำนวนเงินไม่ถูกต้อง');
  }

  const nextIsCounted = COUNTED_STATUSES.has(next);
  if (nextIsCounted === isCounted) return { amountDelta: 0, countDelta: 0, nextIsCounted };
  return nextIsCounted
    ? { amountDelta: amountSatang, countDelta: 1, nextIsCounted }
    : { amountDelta: -amountSatang, countDelta: -1, nextIsCounted };
}

/**
 * What the public page and the printed form show. The two parts stay separate on
 * the fund document so the faculty can tell this round's donations from money
 * carried over (spec 7.7).
 */
export function totalRaised(fund: FundTotals): number {
  return fund.initialCarryOverAmount + fund.totalConfirmedAmount;
}
