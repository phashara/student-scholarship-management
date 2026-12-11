import { HttpsError } from 'firebase-functions/v2/https';
import * as logger from 'firebase-functions/logger';
import type { Auth, UserRecord } from 'firebase-admin/auth';

export type StaffActor = {
  uid: string;
  email: string | null;
  claims: Record<string, unknown>;
};

type SessionRequest = {
  auth?: { uid: string; token?: Record<string, unknown> };
};

/**
 * The caller as Auth sees them right now, not as their ID token claims.
 *
 * An ID token lives up to an hour. Until it expires it keeps asserting every
 * claim it was minted with, so a staff member whose `donation_admin` was
 * revoked — or whose account was disabled outright — could still call
 * getDonationTaxDetails and be handed 13-digit taxpayer ids and receipt
 * addresses. Audited, but served, which is only half of what the spec's first
 * anti-goal asks for.
 *
 * The checks mirror Phase 0's `currentSession`, which every privileged
 * callable in functions/src/index.ts already uses: the account must exist, be
 * enabled, still have a verified email, and the token must have been minted
 * after the last session revocation. The claims returned are the live ones, so
 * a role removed in Auth cannot survive in the token.
 */
type OperatorLog = { error: (message: string, data?: unknown) => void };

export async function verifiedStaffActor(
  auth: Auth,
  request: SessionRequest,
  log: OperatorLog = logger,
): Promise<StaffActor> {
  const session = request.auth;
  if (!session?.uid) throw new HttpsError('unauthenticated', 'ต้องเข้าสู่ระบบก่อน');

  const deny = () => new HttpsError('permission-denied',
    'บัญชีนี้ไม่มีสิทธิ์หรือเซสชันหมดอายุ กรุณาเข้าสู่ระบบใหม่');

  const authTime = session.token?.auth_time;
  if (session.token?.email_verified !== true
    || typeof authTime !== 'number' || !Number.isFinite(authTime) || authTime <= 0) {
    throw deny();
  }

  let user: UserRecord;
  try {
    user = await auth.getUser(session.uid);
  } catch (error) {
    // A missing account is a denial; anything else is Auth being unreachable,
    // and telling the caller "no permission" would send staff chasing a
    // permissions problem that does not exist.
    if ((error as { code?: string }).code === 'auth/user-not-found') throw deny();
    // Without this the 503 is indistinguishable from a passing network blip,
    // so a service account that cannot read Auth users tells staff to retry
    // forever and leaves no trace an operator can act on. The caller's uid and
    // email stay out: the cause is a project misconfiguration, not who asked.
    // One plain string, not a structured payload: `firebase functions:log`
    // renders a structured entry's body as an empty line, which is how the
    // first version of this log reached production and still told the
    // operator nothing.
    const code = (error as { code?: string }).code ?? 'unknown';
    const reason = (error as { message?: string }).message ?? '';
    log.error(`donation staff check could not reach Auth: code=${code} reason=${reason}`);
    throw new HttpsError('unavailable', 'ยังตรวจสอบสิทธิ์บัญชีไม่ได้ กรุณาลองใหม่');
  }

  const validAfter = Date.parse(user.tokensValidAfterTime ?? '');
  if (user.disabled || !user.emailVerified || !user.email
    || !Number.isFinite(validAfter) || authTime * 1000 < validAfter) {
    throw deny();
  }

  return {
    uid: user.uid,
    email: user.email,
    claims: (user.customClaims ?? {}) as Record<string, unknown>,
  };
}
