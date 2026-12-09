import type { Auth, UserRecord } from 'firebase-admin/auth';
import { FieldValue, type Firestore } from 'firebase-admin/firestore';
import { HttpsError } from 'firebase-functions/v2/https';
import { isDeepStrictEqual } from 'node:util';
import { isBootstrapEmailAllowed, mergeRoleClaims, parseRoleChanges, removedRoles, type RoleChanges } from './rolePolicy.js';

export type RoleActor = { uid: string; email: string };
export type RoleResult = { operationId: string; email: string; changes: RoleChanges; state: 'complete' };
type RoleInput = { email: string; changes: RoleChanges; operationId?: string };
type Dependencies = { db: Firestore; auth: Auth; bootstrapEmails: () => string; makeId: () => string };
type SessionRequest = { auth?: { uid: string; token: Record<string, unknown> } | null };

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
function conflict(): never {
  throw new HttpsError('aborted', 'มีคำขอเปลี่ยนสิทธิ์อื่นกำลังดำเนินการ คำขอนี้ยังไม่ได้รับการบันทึก กรุณาลองใหม่ภายหลัง', { state: 'conflict' });
}
function replayResult(data: FirebaseFirestore.DocumentData, actor: RoleActor, email: string, changes: RoleChanges, bootstrap: boolean, id: string): RoleResult {
  if (data.actorUid !== actor.uid) throw new HttpsError('permission-denied', 'รหัสการดำเนินการนี้เป็นของผู้ดูแลรายอื่น');
  if (data.email !== email || !isDeepStrictEqual(data.changes, changes) || data.bootstrap !== bootstrap) {
    throw new HttpsError('invalid-argument', 'รหัสการดำเนินการเดิมต้องใช้กับคำขอเดิมเท่านั้น');
  }
  if (data.state === 'complete') return data.result as RoleResult;
  if (data.state === 'cancelled') throw new HttpsError('failed-precondition', 'รายการเปลี่ยนสิทธิ์นี้ถูกยกเลิกแล้ว กรุณาใช้รหัสใหม่สำหรับคำขอใหม่', { operationId: id, state: 'cancelled' });
  pending(id);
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
  const adminRemoval = db.collection('system_metadata').doc('admin_role_removal');
  const audits = db.collection('audit_logs');

  function validBootstrapAccount(user: UserRecord, actor: RoleActor): boolean {
    return user.uid === actor.uid && !user.disabled && user.emailVerified && !!user.email &&
      emailAddress(user.email) === emailAddress(actor.email) && isBootstrapEmailAllowed(user.email, bootstrapEmails());
  }

  async function mutate(actor: RoleActor, input: RoleInput, bootstrap: boolean): Promise<RoleResult> {
    const email = emailAddress(input.email);
    const changes = parseRoleChanges(input.changes);
    const suppliedId = input.operationId === undefined ? undefined : operationId(input.operationId);
    if (suppliedId) {
      // Replays refer to immutable accepted input, not the target's current email/account state.
      const saved = await operations.doc(suppliedId).get();
      if (saved.exists) return replayResult(saved.data()!, actor, email, changes, bootstrap, suppliedId);
    }
    // Bootstrap must never resolve the authenticated recipient through mutable email ownership.
    const target = bootstrap ? await auth.getUser(actor.uid) : await targetByEmail(auth, email);
    if (bootstrap && !validBootstrapAccount(target, actor)) throw new HttpsError('permission-denied', 'บัญชีนี้ไม่ได้รับอนุญาตให้ตั้งผู้ดูแลระบบครั้งแรก');
    if (target.uid === actor.uid && changes.admin === false) throw new HttpsError('failed-precondition', 'ไม่สามารถถอนสิทธิ์ผู้ดูแลระบบของตนเองได้');
    const id = suppliedId ?? operationId(makeId());
    const ref = operations.doc(id), lock = targets.doc(target.uid);
    const removingAdmin = changes.admin === false;
    const result: RoleResult = { operationId: id, email, changes, state: 'complete' };
    const replay = await db.runTransaction(async transaction => {
      const saved = await transaction.get(ref);
      const reserved = await transaction.get(lock);
      const boot = bootstrap ? await transaction.get(marker) : undefined;
      const removal = removingAdmin ? await transaction.get(adminRemoval) : undefined;
      if (boot?.exists) {
        const data = boot.data()!;
        if (data.actorUid !== actor.uid || !data.operationId) throw new HttpsError('already-exists', 'ระบบมีผู้ดูแลแล้ว ไม่สามารถ bootstrap ซ้ำได้');
        const original = await transaction.get(operations.doc(data.operationId));
        if (original.exists) return replayResult(original.data()!, actor, email, changes, true, data.operationId);
        throw new HttpsError('already-exists', 'ระบบมีผู้ดูแลแล้ว ไม่สามารถ bootstrap ซ้ำได้');
      }
      if (saved.exists) return replayResult(saved.data()!, actor, email, changes, bootstrap, id);
      if (reserved.exists) {
        if (!suppliedId) {
          const existing = await transaction.get(operations.doc(reserved.get('operationId')));
          const data = existing.data();
          if (data?.actorUid === actor.uid && data.email === email && data.bootstrap === bootstrap && isDeepStrictEqual(data.changes, changes)) {
            return replayResult(data, actor, email, changes, bootstrap, existing.id);
          }
        }
        conflict();
      }
      if (removal?.exists) conflict();
      transaction.create(ref, { actorUid: actor.uid, actorEmail: actor.email, targetUid: target.uid, email, changes, bootstrap, state: 'pending', phase: 'reserved', startedAt: FieldValue.serverTimestamp() });
      transaction.create(lock, { operationId: id });
      if (removingAdmin) transaction.create(adminRemoval, { operationId: id });
      if (bootstrap) transaction.create(marker, { actorUid: actor.uid, operationId: id, state: 'pending', bootstrappedBy: email, bootstrappedAt: FieldValue.serverTimestamp() });
      transaction.create(audits.doc(`${id}_started`), { action: bootstrap ? 'bootstrap_admin_started' : 'set_role_claims_started', actor: actor.email, actorUid: actor.uid, target: email, details: { operationId: id, changes }, timestamp: FieldValue.serverTimestamp() });
      return undefined;
    });
    if (replay) return replay;
    try {
      // Revalidate authority only after obtaining the shared admin-removal reservation.
      if (!bootstrap) {
        const operator = await auth.getUser(actor.uid);
        if (operator.disabled || !operator.emailVerified || operator.customClaims?.admin !== true) throw new Error('actor_changed');
      }
      const captured = await auth.getUser(target.uid);
      if (captured.disabled || (bootstrap && !validBootstrapAccount(captured, actor))) throw new Error('account_changed');
      const before = captured.customClaims ?? {}, desired = mergeRoleClaims(before, changes);
      await db.runTransaction(async transaction => {
        const op = await transaction.get(ref), reservation = await transaction.get(lock);
        if (op.get('state') !== 'pending' || reservation.get('operationId') !== id) throw new Error('reservation_changed');
        // Auth claims accept nested JSON arrays that Firestore fields cannot store natively.
        transaction.set(ref, { ...op.data(), phase: 'prepared', beforeJson: JSON.stringify(before), desiredJson: JSON.stringify(desired) });
      });
      const current = await auth.getUser(target.uid);
      if (current.disabled || !isDeepStrictEqual(current.customClaims ?? {}, before) || (bootstrap && !validBootstrapAccount(current, actor))) throw new Error('account_changed');
      if (!isDeepStrictEqual(before, desired)) await auth.setCustomUserClaims(target.uid, desired);
      if (removedRoles(before, changes).length > 0) await auth.revokeRefreshTokens(target.uid);
      await db.runTransaction(async transaction => {
        const op = await transaction.get(ref), reservation = await transaction.get(lock);
        const removal = removingAdmin ? await transaction.get(adminRemoval) : undefined;
        if (op.get('state') !== 'pending' || reservation.get('operationId') !== id || (removingAdmin && removal?.get('operationId') !== id)) throw new Error('reservation_changed');
        transaction.set(ref, { ...op.data(), state: 'complete', completedAt: FieldValue.serverTimestamp(), result });
        transaction.delete(lock);
        if (removingAdmin) transaction.delete(adminRemoval);
        if (bootstrap) transaction.set(marker, { actorUid: actor.uid, operationId: id, state: 'complete', bootstrappedBy: email, bootstrappedAt: FieldValue.serverTimestamp() });
        transaction.create(audits.doc(`${id}_complete`), { action: bootstrap ? 'bootstrap_admin' : 'set_role_claims', actor: actor.email, actorUid: actor.uid, target: email, details: { operationId: id, changes }, timestamp: FieldValue.serverTimestamp() });
      });
      return result;
    } catch {
      throw new HttpsError('unavailable', 'ยังยืนยันการเปลี่ยนสิทธิ์ไม่ได้ กรุณาแจ้งผู้ดูแลพร้อมรหัสการดำเนินการ', { operationId: id, state: 'pending' });
    }
  }

  return {
    async bootstrap(actor: RoleActor): Promise<RoleResult> {
      const account = await auth.getUser(actor.uid);
      if (!validBootstrapAccount(account, actor)) throw new HttpsError('permission-denied', 'บัญชีนี้ไม่ได้รับอนุญาตให้ตั้งผู้ดูแลระบบครั้งแรก');
      return mutate(actor, { email: account.email!, changes: { admin: true } }, true);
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

async function currentSession(auth: Auth, request: SessionRequest): Promise<UserRecord> {
  const session = request.auth;
  const deny = () => new HttpsError('permission-denied', 'บัญชีนี้ไม่มีสิทธิ์หรือเซสชันหมดอายุ กรุณาเข้าสู่ระบบใหม่');
  if (!session?.uid || session.token.email_verified !== true || typeof session.token.auth_time !== 'number' || !Number.isFinite(session.token.auth_time) || session.token.auth_time <= 0) throw deny();
  let user: UserRecord;
  try { user = await auth.getUser(session.uid); }
  catch (error) {
    if ((error as {code?: string}).code === 'auth/user-not-found') throw deny();
    throw new HttpsError('unavailable', 'ยังตรวจสอบสิทธิ์บัญชีไม่ได้ กรุณาลองใหม่');
  }
  const validAfter = Date.parse(user.tokensValidAfterTime ?? '');
  if (user.disabled || !user.emailVerified || !user.email || !Number.isFinite(validAfter) || session.token.auth_time * 1000 < validAfter) throw deny();
  return user;
}
export async function requireBootstrapActor(auth: Auth, request: SessionRequest): Promise<RoleActor> {
  const user = await currentSession(auth, request);
  return { uid: user.uid, email: user.email! };
}
export async function requireCurrentAdmin(auth: Auth, request: SessionRequest): Promise<RoleActor> {
  if (request.auth?.token.admin !== true) throw new HttpsError('permission-denied', 'บัญชีนี้ไม่มีสิทธิ์ผู้ดูแลระบบ');
  const user = await currentSession(auth, request);
  if (user.customClaims?.admin !== true) throw new HttpsError('permission-denied', 'บัญชีนี้ไม่มีสิทธิ์ผู้ดูแลระบบ');
  return { uid: user.uid, email: user.email! };
}
