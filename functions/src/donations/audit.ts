import { FieldValue } from 'firebase-admin/firestore';
import type { Firestore, Transaction } from 'firebase-admin/firestore';

/**
 * A closed payload, on purpose (spec 13.2).
 *
 * The audit log is readable from the client by an admin claim, and reading it is
 * not itself audited. So the moment an entry carries the values of the fields it
 * records, the audit log becomes a second way to read donor data with no trace
 * -- which would defeat the whole reason donation_tax_details is locked down.
 * Recording who touched what, and when, needs no field values at all.
 *
 * There is deliberately no open `details` bag here, unlike writeAuditLog in
 * functions/src/index.ts.
 */
export type DonationAuditEntry = {
  action:
    | 'submit_donation'
    | 'read_tax_details'
    | 'amend_donation'
    | 'change_workflow_status'
    | 'release_slip_hash'
    | 'upsert_fund'
    | 'read_amendments'
    | 'slip_storage_failed' | 'slip_stored'
    | 'read_slip_image'
    | 'print_intake_form'
    | 'attach_slip';
  target: string;
  actorUid?: string | null;
  actorEmail?: string | null;
  /** Which field was touched -- the name, never the value. */
  fieldPath?: string;
  /** Free text the staff member typed to justify an amendment. Not donor data. */
  reason?: string;
  /**
   * Why the data was opened. A closed enum, and a top-level field rather than a
   * member of a `details` map: spec 13.2 forbids an open bag here, because the
   * next person to reach for it would put a field value in it.
   */
  purpose?: 'view' | 'print';
  /** Status names, not donor data: safe in a closed field. */
  fromStatus?: string;
  toStatus?: string;
};

/**
 * Appends one audit record inside the caller's transaction.
 *
 * Two differences from the Phase 1 helper, both deliberate: the timestamp is
 * FieldValue.serverTimestamp() rather than Date.now(), because a client clock
 * is not evidence; and there is no `.catch()`, because an audit write that fails
 * silently is worse than no audit at all -- the whole operation must fail with
 * it. Being in the caller's transaction is what makes that true.
 */
export function writeDonationAudit(
  db: Firestore,
  tx: Transaction,
  entry: DonationAuditEntry,
): void {
  const record: Record<string, unknown> = {
    action: entry.action,
    target: entry.target,
    actorUid: entry.actorUid || '',
    actorEmail: entry.actorEmail || '',
    timestamp: FieldValue.serverTimestamp(),
  };
  if (entry.fieldPath !== undefined) record.fieldPath = entry.fieldPath;
  if (entry.reason !== undefined) record.reason = entry.reason;
  if (entry.purpose !== undefined) record.purpose = entry.purpose;
  if (entry.fromStatus !== undefined) record.fromStatus = entry.fromStatus;
  if (entry.toStatus !== undefined) record.toStatus = entry.toStatus;
  tx.create(db.collection('audit_logs').doc(), record);
}
