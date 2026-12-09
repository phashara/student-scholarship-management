import type { Auth, UserRecord } from 'firebase-admin/auth';
import { FieldValue, type Firestore } from 'firebase-admin/firestore';
import { HttpsError } from 'firebase-functions/v2/https';
import { isDeepStrictEqual } from 'node:util';
import { isBootstrapEmailAllowed, mergeRoleClaims, parseRoleChanges, removedRoles, type RoleChanges } from './rolePolicy.js';

export type RoleActor = { uid: string; email: string };
export type RoleResult = { operationId: string; email: string; changes: RoleChanges; state: 'complete' };
type RoleInput = { email: string; changes: RoleChanges; operationId?: string };
type Dependencies = { db: Firestore; auth: Auth; bootstrapEmails: () => string; makeId: () => string };

function emailAddress(value: unknown): string {
  if (typeof value !== 'string' || value.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim())) {
    throw new HttpsError('invalid-argument', 'กรุณาระบุอีเมลที่ถูกต้อง');
  }
  return value.trim().toLowerCase();
}
function operationId(value: unknown): string {
  if (typeof value !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value)) {
    throw new HttpsError('invalid-argument', 'รหัสการดำเนินการไม่ถูกต้อง');
  }
  return value.toLowerCase();
}
function pending(id: string): never {
  throw new HttpsError('aborted', 'รายการเปลี่ยนสิทธิ์ยังดำเนินการไม่ครบ กรุณาแจ้งผู้ดูแลพร้อมรหัสการดำเนินการ', { operationId: id, state: 'pending' });
}
async function targetByEmail(auth: Auth, email: string): Promise<UserRecord> {
  try {
    const user = await auth.getUserByEmail(email);
    if (user.disabled) throw new HttpsError('failed-precondition', 'บัญชีปลายทางถูกระงับการใช้งาน');
    return user;
  } catch (error) {
    if (error instanceof HttpsError) throw error;
    if ((error as {code?: string}).code === 'auth/user-not-found') throw new HttpsError('not-found', 'ไม่พบบัญชีอีเมลนี้');
    throw new HttpsError('unavailable', 'ยังตรวจสอบบัญชีผู้ใช้ไม่ได้ กรุณาลองใหม่');
  }
}

export function createRoleService({ db, auth, bootstrapEmails, makeId }: Dependencies) {
  const operations = db.collection('role_claim_operations');
  const targets = db.collection('role_claim_targets');
  const marker = db.collection('system_metadata').doc('admin_bootstrapped');
  const audits = db.collection('audit_logs');

  async function mutate(actor: RoleActor, input: RoleInput, bootstrap: boolean): Promise<RoleResult> {
    const email = emailAddress(input.email);
    const changes = parseRoleChanges(input.changes);
    const suppliedId = input.operationId === undefined ? undefined : operationId(input.operationId);
    const target = await targetByEmail(auth, email);
    if (target.uid === actor.uid && changes.admin === false) {
      throw new HttpsError('failed-precondition', 'ไม่สามารถถอนสิทธิ์ผู้ดูแลระบบของตนเองได้');
    }
    const id = suppliedId ?? operationId(makeId());
    const ref = operations.doc(id);
    const lock = targets.doc(target.uid);
    const before = target.customClaims ?? {};
    const desired = mergeRoleClaims(before, changes);
    const result: RoleResult = { operationId: id, email, changes, state: 'complete' };
    const replay = await db.runTransaction(async transaction => {
      // Read everything before writes. Transaction retries must never touch Auth.
      const saved = await transaction.get(ref);
      const reserved = await transaction.get(lock);
      const boot = bootstrap ? await transaction.get(marker) : undefined;
      if (boot?.exists) {
        const data = boot.data()!;
        if (data.actorUid !== actor.uid || !data.operationId) throw new HttpsError('already-exists', 'ระบบมีผู้ดูแลแล้ว ไม่สามารถ bootstrap ซ้ำได้');
        if (data.state === 'pending') pending(data.operationId);
        const original = await transaction.get(operations.doc(data.operationId));
        if (original.get('state') === 'complete') return original.get('result') as RoleResult;
        throw new HttpsError('already-exists', 'ระบบมีผู้ดูแลแล้ว ไม่สามารถ bootstrap ซ้ำได้');
      }
      if (saved.exists) {
        const data = saved.data()!;
        if (data.actorUid !== actor.uid) throw new HttpsError('permission-denied', 'รหัสการดำเนินการนี้เป็นของผู้ดูแลรายอื่น');
        if (data.targetUid !== target.uid || data.email !== email || !isDeepStrictEqual(data.changes, changes) || data.bootstrap !== bootstrap) {
          throw new HttpsError('invalid-argument', 'รหัสการดำเนินการเดิมต้องใช้กับคำขอเดิมเท่านั้น');
        }
        if (data.state === 'complete') return data.result as RoleResult;
        pending(id);
      }
      if (reserved.exists) {
        // Legacy callers can discover their lost operation ID without becoming a writer.
        pending(reserved.get('operationId'));
      }
      transaction.create(ref, { actorUid: actor.uid, actorEmail: actor.email, targetUid: target.uid, email, changes, before, desired, bootstrap, state: 'pending', startedAt: FieldValue.serverTimestamp() });
      transaction.create(lock, { operationId: id });
      if (bootstrap) transaction.create(marker, { actorUid: actor.uid, operationId: id, state: 'pending', bootstrappedBy: email, bootstrappedAt: FieldValue.serverTimestamp() });
      transaction.create(audits.doc(`${id}_started`), { action: bootstrap ? 'bootstrap_admin_started' : 'set_role_claims_started', actor: actor.email, actorUid: actor.uid, target: email, details: { operationId: id, changes }, timestamp: FieldValue.serverTimestamp() });
      return undefined;
    });
    if (replay) return replay;
    try {
      const current = await auth.getUser(target.uid);
      if (current.disabled || !isDeepStrictEqual(current.customClaims ?? {}, before)) {
        throw new Error('account_changed');
      }
      if (!isDeepStrictEqual(before, desired)) await auth.setCustomUserClaims(target.uid, desired);
      if (removedRoles(before, changes).length > 0) await auth.revokeRefreshTokens(target.uid);
      await db.runTransaction(async transaction => {
        const op = await transaction.get(ref);
        const reservation = await transaction.get(lock);
        if (op.get('state') !== 'pending' || reservation.get('operationId') !== id) throw new Error('reservation_changed');
        transaction.set(ref, { ...op.data(), state: 'complete', completedAt: FieldValue.serverTimestamp(), result });
        transaction.delete(lock);
        if (bootstrap) transaction.set(marker, { actorUid: actor.uid, operationId: id, state: 'complete', bootstrappedBy: email, bootstrappedAt: FieldValue.serverTimestamp() });
        transaction.create(audits.doc(`${id}_complete`), { action: bootstrap ? 'bootstrap_admin' : 'set_role_claims', actor: actor.email, actorUid: actor.uid, target: email, details: { operationId: id, changes }, timestamp: FieldValue.serverTimestamp() });
      });
      return result;
    } catch {
      // Preserve the reservation: a timed-out Auth call may have committed remotely.
      throw new HttpsError('unavailable', 'ยังยืนยันการเปลี่ยนสิทธิ์ไม่ได้ กรุณาแจ้งผู้ดูแลพร้อมรหัสการดำเนินการ', { operationId: id, state: 'pending' });
    }
  }

  return {
    async bootstrap(actor: RoleActor): Promise<RoleResult> {
      const account = await auth.getUser(actor.uid);
      if (account.disabled || !account.emailVerified || !account.email ||
          emailAddress(account.email) !== emailAddress(actor.email) || !isBootstrapEmailAllowed(account.email, bootstrapEmails())) {
        throw new HttpsError('permission-denied', 'บัญชีนี้ไม่ได้รับอนุญาตให้ตั้งผู้ดูแลระบบครั้งแรก');
      }
      return mutate(actor, { email: account.email, changes: { admin: true } }, true);
    },
    async setRoles(actor: RoleActor, input: { email: string; changes: RoleChanges; operationId: string }): Promise<RoleResult> {
      operationId(input.operationId);
      return mutate(actor, input, false);
    },
    async setLegacyAdmin(actor: RoleActor, input: { email: string; admin?: boolean; operationId?: string }): Promise<RoleResult> {
      if (input.admin !== undefined && typeof input.admin !== 'boolean') throw new HttpsError('invalid-argument', 'ค่าสิทธิ์ผู้ดูแลระบบไม่ถูกต้อง');
      return mutate(actor, { email: input.email, changes: { admin: input.admin !== false }, operationId: input.operationId }, false);
    },
  };
}

export async function requireCurrentAdmin(
  auth: Auth,
  request: { auth?: { uid: string; token: Record<string, unknown> } | null },
): Promise<RoleActor> {
  const session = request.auth;
  const deny = () => new HttpsError('permission-denied', 'บัญชีนี้ไม่มีสิทธิ์ผู้ดูแลระบบหรือเซสชันหมดอายุ กรุณาเข้าสู่ระบบใหม่');
  if (!session?.uid || session.token.admin !== true || session.token.email_verified !== true ||
      typeof session.token.auth_time !== 'number' || !Number.isFinite(session.token.auth_time) || session.token.auth_time <= 0) throw deny();
  let user: UserRecord;
  try { user = await auth.getUser(session.uid); }
  catch (error) {
    if ((error as {code?: string}).code === 'auth/user-not-found') throw deny();
    throw new HttpsError('unavailable', 'ยังตรวจสอบสิทธิ์ผู้ดูแลไม่ได้ กรุณาลองใหม่');
  }
  const validAfter = Date.parse(user.tokensValidAfterTime ?? '');
  if (user.disabled || !user.emailVerified || !user.email || user.customClaims?.admin !== true ||
      !Number.isFinite(validAfter) || session.token.auth_time * 1000 < validAfter) throw deny();
  return { uid: user.uid, email: user.email };
}
