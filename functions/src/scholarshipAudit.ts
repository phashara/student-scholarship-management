import { FieldValue, type DocumentReference, type Transaction } from 'firebase-admin/firestore';
export function writeScholarshipAudit(transaction: Transaction, ref: DocumentReference, actor: {uid: string; email: string}, entry: {action: string; target?: string; details?: Record<string, unknown>}) {
  transaction.create(ref, { ...entry, actor: actor.email, actorUid: actor.uid, timestamp: FieldValue.serverTimestamp() });
}
