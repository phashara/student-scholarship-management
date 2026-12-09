import { initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';
import { HttpsError, onCall } from 'firebase-functions/v2/https';
import { onDocumentWritten } from 'firebase-functions/v2/firestore';
import { createHash, randomUUID } from 'node:crypto';
import { defineString } from 'firebase-functions/params';
import { createRoleService, requireCurrentAdmin, requireBootstrapActor } from './roleClaims.js';
import { createApplicationLifecycleService } from './applicationLifecycle.js';
import { createApplicationUpdateService } from './applicationUpdates.js';
import { createTimelineService } from './timeline.js';
import { createApplicationVisibilityService } from './applicationVisibilityService.js';

initializeApp();
const databaseId = 'ai-studio-fe3c4a48-112f-4eaf-a043-a8df974c73b0';
const db = getFirestore(databaseId);
const region = 'asia-southeast1';


const bootstrapAdminEmails = defineString('BOOTSTRAP_ADMIN_EMAILS', { default: '' });
function roleService() {
  return createRoleService({ db, auth: getAuth(), bootstrapEmails: () => bootstrapAdminEmails.value(), makeId: randomUUID });
}

async function enforceRateLimit(request: { rawRequest: { ip?: string } }, action: string, limit: number, windowMs: number) {
  const ip = request.rawRequest.ip || 'unknown';
  const key = createHash('sha256').update(`${action}:${ip}`).digest('hex');
  const ref = db.collection('api_rate_limits').doc(key);
  const now = Date.now();
  await db.runTransaction(async (transaction) => {
    const current = await transaction.get(ref);
    const data = current.data();
    const start = typeof data?.windowStartedAt === 'number' ? data.windowStartedAt : now;
    const count = now - start >= windowMs ? 0 : Number(data?.count || 0);
    if (count >= limit) throw new HttpsError('resource-exhausted', 'มีการใช้งานถี่เกินไป กรุณารอสักครู่แล้วลองใหม่');
    transaction.set(ref, { windowStartedAt: now - start >= windowMs ? now : start, count: count + 1 });
  });
}

export const syncPublicApplication = onDocumentWritten({
  document: 'scholarship_applications/{applicationId}',
  database: databaseId,
  region,
}, async (event) => {
  const year = event.data?.after.data()?.academicYear ?? event.data?.before.data()?.academicYear;
  await createApplicationVisibilityService({ db }).sync(event.params.applicationId, year);
});

export const submitApplication = onCall({ region, maxInstances: 10, invoker: 'public', enforceAppCheck: true }, async (request) => {
  await enforceRateLimit(request, 'submit', 50, 60 * 60 * 1000);
  return { application: await createApplicationLifecycleService({ db }).submit(request.data) };
});

export const deleteApplication = onCall({ region, maxInstances: 5, invoker: 'public', enforceAppCheck: true }, async (request) => {
  const actor = await requireCurrentAdmin(getAuth(), request);
  return createApplicationLifecycleService({ db }).delete(actor, request.data);
});

export const clearApplications = onCall({ region, maxInstances: 1, timeoutSeconds: 540, invoker: 'public', enforceAppCheck: true }, async (request) => {
  const actor = await requireCurrentAdmin(getAuth(), request);
  return createApplicationLifecycleService({ db }).clear(actor, request.data);
});

export const getApplicationStatus = onCall({ region, maxInstances: 20, invoker: 'public', enforceAppCheck: true }, async (request) => {
  await enforceRateLimit(request, 'status', 60, 60 * 1000);
  return { application: await createApplicationVisibilityService({ db }).lookup(request.data ?? {}) };
});

export const publicDirectory = onCall({ region, maxInstances: 10, invoker: 'public', enforceAppCheck: true }, async (request) => {
  await enforceRateLimit(request, 'directory', 60, 60 * 1000);
  return createApplicationVisibilityService({ db }).directory(request.data ?? {});
});

export const bootstrapFirstAdmin = onCall({ region, maxInstances: 1, concurrency: 1, timeoutSeconds: 60, invoker: 'public', enforceAppCheck: true }, async (request) => {
  const token = request.auth?.token;
  if (!request.auth || token?.email_verified !== true || typeof token.email !== 'string') {
    throw new HttpsError('unauthenticated', 'กรุณาเข้าสู่ระบบด้วยบัญชีที่ยืนยันอีเมลแล้ว');
  }
  const actor = await requireBootstrapActor(getAuth(), request);
  const result = await roleService().bootstrap(actor);
  return { ...result, admin: true };
});

export const setRoleClaims = onCall({ region, maxInstances: 1, concurrency: 1, timeoutSeconds: 60, invoker: 'public', enforceAppCheck: true }, async (request) => {
  const actor = await requireCurrentAdmin(getAuth(), request);
  const data = request.data ?? {};
  return roleService().setRoles(actor, { email: data.email, changes: data.changes, operationId: data.operationId });
});

export const setAdminClaim = onCall({ region, maxInstances: 1, concurrency: 1, timeoutSeconds: 60, invoker: 'public', enforceAppCheck: true }, async (request) => {
  const actor = await requireCurrentAdmin(getAuth(), request);
  const data = request.data ?? {};
  const result = await roleService().setLegacyAdmin(actor, { email: data.email, admin: data.admin, operationId: data.operationId });
  return { ...result, admin: result.changes.admin === true };
});

export const saveTimelineConfig = onCall({ region, maxInstances: 5, invoker: 'public', enforceAppCheck: true }, async (request) => {
  const actor = await requireCurrentAdmin(getAuth(), request);
  return { config: await createTimelineService({ db }).save(actor, request.data) };
});

export const updateApplication = onCall({ region, maxInstances: 5, invoker: 'public', enforceAppCheck: true }, async (request) => {
  const actor = await requireCurrentAdmin(getAuth(), request);
  const application = await createApplicationUpdateService({ db, now: () => new Date().toISOString() }).update(actor, request.data);
  return { application };
});

export const backfillPublicApplications = onCall({ region, maxInstances: 1, timeoutSeconds: 540, invoker: 'public', enforceAppCheck: true }, async (request) => {
  const actor = await requireCurrentAdmin(getAuth(), request);
  // An old empty request is a read-only preview. Rebuilding the directory now
  // requires explicit year/count confirmation and never deletes private data.
  return createApplicationVisibilityService({ db }).backfill(actor, request.data ?? {});
});

export * from './donations/index.js';
