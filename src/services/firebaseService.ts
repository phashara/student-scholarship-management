import { parseDateTimestamp } from '../utils/dateUtils';
/**
 * Firebase Firestore Service Layer for Scholarship Applications & Timeline
 */

import {
  collection,
  doc,
  onSnapshot,
  getDocsFromServer,
} from 'firebase/firestore';
import { getFunctions, httpsCallable } from 'firebase/functions';
import { decodePublishedRow } from '../utils/publicationView';
import { readPublicationConfig, isDirectoryReleased, type DirectoryStage } from '../../functions/src/publicationPolicy';
import { buildApplicationUpdate } from '../utils/applicationUpdate';
import { validateSubmissionSize } from '../utils/applicationSubmission';
import { db, handleFirestoreError, OperationType } from '../firebase';
import { ScholarshipApplication, TimelineConfig, ApplicationUpdateRequest, ApplicationStatusResult, PublishedApplication, ClearApplicationsPreview, ClearApplicationsResult } from '../types';
import {
  DEFAULT_TIMELINE_CONFIG,
  loadApplications as loadLocalApplications,
  loadApplicationsWithFallback,
  saveApplication as saveLocalApplication,
  loadTimelineConfig as loadLocalTimelineConfig,
  saveTimelineConfig as saveLocalTimelineConfig,
  normalizeTimelineConfig,
} from '../data/scholarshipData';
import {
  safeSetApplicationsLocalStorage,
  replaceAppsIndexedDB,
  privateCacheGeneration,
  isPrivateCacheAuthorized,
  deleteAppIndexedDB,
  clearAppsIndexedDB,
} from '../utils/offlineStorage';

const APPLICATIONS_COLLECTION = 'scholarship_applications';
const TIMELINE_COLLECTION = 'timeline_configs';
const TIMELINE_DOC_ID = 'nu_socsci_2569';
const functions = getFunctions(undefined, 'asia-southeast1');

const normalizeApplicationId = (id: string) => id.replace(/^APP-/, 'FSS-');
const pendingDeletedApplicationIds = new Set<string>();
let privateRosterRevision = 0;

export type ReadFailureStatus = 'quota-exceeded' | 'permission-denied' | 'unavailable' | 'error';
export type ApplicationReadStatus = 'idle' | 'loading' | 'cache' | 'server' | ReadFailureStatus;

export function firestoreReadErrorStatus(error: unknown): ReadFailureStatus {
  const candidate = error as { code?: string; message?: string } | null;
  const detail = `${candidate?.code || ''} ${candidate?.message || String(error)}`;
  if (/resource-exhausted|quota/i.test(detail)) return 'quota-exceeded';
  if (/permission-denied|insufficient permissions/i.test(detail)) return 'permission-denied';
  if (/unavailable|offline|network-request-failed|deadline-exceeded/i.test(detail)) return 'unavailable';
  return 'error';
}

export const DEMO_APP_IDS = new Set([
  'FSS-2569-001',
  'FSS-2569-002',
  'FSS-2569-003',
  'APP-2569-001',
  'APP-2569-002',
  'APP-2569-003',
]);

/**
 * Remove undefined values to prevent Firestore serialization errors
 */
export function sanitizeForFirestore(obj: Record<string, any>): Record<string, any> {
  const clean: Record<string, any> = {};
  for (const [key, val] of Object.entries(obj)) {
    if (val !== undefined) {
      if (val && typeof val === 'object' && !Array.isArray(val) && !(val instanceof Date)) {
        clean[key] = sanitizeForFirestore(val);
      } else {
        clean[key] = val;
      }
    }
  }
  return clean;
}

/**
 * Subscribe to real-time applications updates from Firestore
 */
export function subscribePublicApplications(
  value: unknown,
  onUpdate: (apps: PublishedApplication[]) => void,
  onError?: (error: unknown) => void,
  onStatus?: (status: ApplicationReadStatus) => void,
): () => void {
  onUpdate([]);
  const config = readPublicationConfig(value);
  if (!config) { onStatus?.('idle'); return () => {}; }
  const stages = (['interview', 'awards'] as DirectoryStage[]).filter(stage => isDirectoryReleased(config, config.academicYear, stage));
  if (!stages.length) { onStatus?.('server'); return () => {}; }
  onStatus?.('loading');
  let active = true;
  const ready = new Set<DirectoryStage>();
  const failed = new Map<DirectoryStage, ReadFailureStatus>();
  const rows = new Map<DirectoryStage, PublishedApplication[]>();
  const emit = () => {
    if (!active) return;
    if (failed.size) { onUpdate([]); onStatus?.(failed.values().next().value!); return; }
    if (ready.size !== stages.length) return;
    const combined = new Map<string, PublishedApplication>();
    for (const stage of stages) for (const row of rows.get(stage) ?? []) combined.set(row.id, row);
    onUpdate([...combined.values()]); onStatus?.('server');
  };
  const stops = stages.map(stage => onSnapshot(
    collection(db, 'published_applications_v1', config.academicYear, stage),
    { includeMetadataChanges: true },
    snapshot => {
      if (!active || snapshot.metadata.hasPendingWrites) return;
      if (snapshot.metadata.fromCache) { ready.delete(stage); onUpdate([]); onStatus?.('cache'); return; }
      const entries: PublishedApplication[] = [];
      snapshot.forEach(row => {
        const entry = decodePublishedRow(row.id, row.data(), stage);
        if (entry && entry.academicYear === config.academicYear) entries.push(entry);
      });
      rows.set(stage, entries); ready.add(stage); failed.delete(stage); emit();
    },
    error => {
      if (!active) return;
      failed.set(stage, firestoreReadErrorStatus(error)); ready.delete(stage); emit(); onError?.(error);
    },
  ));
  return () => { active = false; stops.forEach(stop => stop()); };
}

export function subscribeApplications(
  onUpdate: (apps: ScholarshipApplication[]) => void,
  onError?: (err: unknown) => void,
  onStatus?: (status: ApplicationReadStatus) => void,
  isAdmin = false,
): () => void {
  if (!isAdmin) { onUpdate([]); onStatus?.('permission-denied'); return () => {}; }
  const collectionName = APPLICATIONS_COLLECTION;
  const appsRef = collection(db, collectionName);

  let active = true;
  let fallbackRevision = 0;
  const restoreFallback = () => {
    const localRevision = ++fallbackRevision;
    const serverRevision = privateRosterRevision;
    onUpdate(loadLocalApplications().filter(app => !DEMO_APP_IDS.has(app.id) && !pendingDeletedApplicationIds.has(normalizeApplicationId(app.id))));
    void loadApplicationsWithFallback().then(rows => {
      if (active && localRevision === fallbackRevision && serverRevision === privateRosterRevision) {
        onUpdate(rows.filter(app => !DEMO_APP_IDS.has(app.id) && !pendingDeletedApplicationIds.has(normalizeApplicationId(app.id))));
      }
    }).catch(() => {});
  };
  // Set up real-time listener with proper error callback as required by skill
  const unsubscribe = onSnapshot(
    appsRef,
    { includeMetadataChanges: true },
    (snapshot) => {
      if (!active) return;
      if (snapshot.metadata.hasPendingWrites) return;
      if (snapshot.metadata.fromCache) {
        onStatus?.('cache');
        // A partial client cache must not replace the administrator's complete
        // last server-confirmed register.
        if (isAdmin) {
          restoreFallback();
          return;
        }
      }
      ++fallbackRevision; ++privateRosterRevision;
      const remoteApps: ScholarshipApplication[] = [];
      const snapshotIds = new Set<string>();

      snapshot.forEach((docSnap) => {
        const item = docSnap.data() as ScholarshipApplication;
        const normalizedItemId = typeof item.id === 'string' ? normalizeApplicationId(item.id) : '';
        const normalizedDocumentId = normalizeApplicationId(docSnap.id);
        if (normalizedDocumentId) snapshotIds.add(normalizedDocumentId);
        if (normalizedItemId) snapshotIds.add(normalizedItemId);
        if (pendingDeletedApplicationIds.has(normalizedDocumentId) ||
            (normalizedItemId && pendingDeletedApplicationIds.has(normalizedItemId))) {
          return;
        }
        if (item.id && item.id.startsWith('APP-2569-')) {
          item.id = item.id.replace('APP-2569-', 'FSS-2569-');
        }

        // Permanently filter out and purge demo accounts
        if (DEMO_APP_IDS.has(item.id)) {
          // Reading data must never delete database records.
          return;
        }

        remoteApps.push(item);
      });

      // Only a server snapshot can confirm that a deleted record is gone.
      if (!snapshot.metadata.fromCache) {
        for (const id of pendingDeletedApplicationIds) {
          if (!snapshotIds.has(id)) pendingDeletedApplicationIds.delete(id);
        }
      }

      // Sort by createdAt descending
      remoteApps.sort((a, b) => {
        return parseDateTimestamp(b.createdAt) - parseDateTimestamp(a.createdAt);
      });

      // Only authenticated administrators cache the full applicant records.
      if (isAdmin && !snapshot.metadata.fromCache) {
        try {
          const filtered = remoteApps.filter((a) => !DEMO_APP_IDS.has(a.id));
          safeSetApplicationsLocalStorage(filtered);
          replaceAppsIndexedDB(filtered).catch(() => {});
        } catch {
          // ignore
        }
      }

      onUpdate(remoteApps);
      if (!snapshot.metadata.fromCache) {
        onStatus?.('server');
      }
    },
    (error) => {
      if (!active) return;
      handleFirestoreError(error, OperationType.GET, collectionName);
      onStatus?.(firestoreReadErrorStatus(error));
      if (onError) onError(error);
      // Never fall back to full private records for a public visitor.
      restoreFallback();
    }
  );

  return () => { active = false; unsubscribe(); };
}

/**
 * Clear all applications via Cloud Function callable
 */
export async function previewClearApplicationsOnline(academicYear: string): Promise<ClearApplicationsPreview> {
  const response = await httpsCallable(functions, 'clearApplications')({mode:'preview',academicYear});
  const preview = response.data as ClearApplicationsPreview;
  if (!preview || !/^[0-9a-f-]{36}$/.test(preview.operationId) || preview.academicYear !== academicYear || !Number.isSafeInteger(preview.count) || preview.count < 0 || typeof preview.confirmation !== 'string' || !Number.isFinite(preview.expiresAt)) throw new Error('ยังยืนยันจำนวนใบสมัครจากระบบไม่ได้');
  return preview;
}

export async function clearAllApplicationsOnline(preview: ClearApplicationsPreview, confirmation: string): Promise<ClearApplicationsResult> {
  if (!preview || confirmation !== preview.confirmation) throw new Error('ต้องตรวจสอบปีและพิมพ์ข้อความยืนยันให้ตรงก่อนลบ');
  const generation = privateCacheGeneration();
  for (let attempt=0;attempt<100;attempt++) {
    const response = await httpsCallable(functions, 'clearApplications')({mode:'confirm',operationId:preview.operationId,confirmation});
    const result = response.data as ClearApplicationsResult;
    if (!result || result.operationId !== preview.operationId || result.academicYear !== preview.academicYear || result.count !== preview.count || !Number.isSafeInteger(result.deleted) || !Number.isSafeInteger(result.skipped) || result.deleted < 0 || result.skipped < 0 || result.deleted+result.skipped > preview.count || !['running','complete'].includes(result.status)) throw new Error('ยังยืนยันผลการลบจากระบบไม่ได้ กรุณาลองยืนยันรายการเดิมอีกครั้ง');
    if (result.status !== 'complete') continue;
    if (result.deleted+result.skipped !== preview.count) throw new Error('ระบบยังดำเนินการรายการนี้ไม่ครบ กรุณาตรวจสอบอีกครั้ง');
    if (!isPrivateCacheAuthorized() || generation !== privateCacheGeneration()) return result;
    const revision = ++privateRosterRevision;
    let survivors: ScholarshipApplication[] = [];
    try {
      const snapshot = await getDocsFromServer(collection(db, APPLICATIONS_COLLECTION));
      snapshot.forEach(row => {
        const data = row.data() as ScholarshipApplication;
        const id = normalizeApplicationId(row.id);
        if (!DEMO_APP_IDS.has(id)) survivors.push({...data,id});
      });
    } catch (error) {
      // The frozen server cohort can skip recreated rows and exclude new rows.
      // Without a fresh register we cannot infer which cached generations died.
      // Invalidate both stores and let the restarted listener refill them.
      console.warn('Server clear confirmed; refreshing local register failed:', error);
    }
    if (isPrivateCacheAuthorized() && generation === privateCacheGeneration() && revision === privateRosterRevision) {
      safeSetApplicationsLocalStorage(survivors);
      await replaceAppsIndexedDB(survivors);
    }
    return result;
  }
  throw new Error('รายการลบยังดำเนินการอยู่ กรุณาลองยืนยันรายการเดิมอีกครั้ง');
}

/**
 * Save an application to both Firestore (online) and LocalStorage (offline cache)
 */
export async function submitApplicationOnline(app: ScholarshipApplication): Promise<ScholarshipApplication> {
  validateSubmissionSize(app);
  if (!app.submissionToken || app.id !== `FSS-${app.academicYear}-${app.submissionToken}`) {
    throw new Error('เลขใบสมัครไม่ถูกต้อง กรุณากลับไปตรวจข้อมูลแล้วลองใหม่');
  }
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    throw new Error('ขณะนี้ไม่มีอินเทอร์เน็ต กรุณาเชื่อมต่อแล้วลองส่งอีกครั้ง ข้อมูลที่กรอกยังอยู่ครบ');
  }
  const cleanData = sanitizeForFirestore(app);
  const result = await httpsCallable<{ application: Record<string, unknown> }, { application: ScholarshipApplication }>(functions, 'submitApplication')({ application: cleanData });
  const saved = result.data.application;
  if (!saved || saved.submissionToken !== app.submissionToken || saved.studentId !== app.studentId) {
    throw new Error('ยังยืนยันการบันทึกไม่ได้ กรุณาลองส่งอีกครั้งด้วยเลขใบสมัครเดิม');
  }
  return saved;
}

// Staff updates keep the existing application ID. New submissions use the
// callable above and must never enter this update path.
export async function saveApplicationOnline(app: ScholarshipApplication, original?: ScholarshipApplication): Promise<ScholarshipApplication> {
  const request = buildApplicationUpdate(app, original);
  const result = await httpsCallable<ApplicationUpdateRequest, { application: ScholarshipApplication }>(functions, 'updateApplication')(request);
  const saved = result.data?.application;
  if (!saved || typeof saved !== 'object' || Array.isArray(saved) ||
      typeof saved.id !== 'string' || normalizeApplicationId(saved.id) !== normalizeApplicationId(app.id) ||
      saved.studentId !== request.expectedStudentId || saved.academicYear !== (original?.academicYear ?? app.academicYear) ||
      typeof saved.updatedAt !== 'string' || !saved.updatedAt ||
      request.clearFields.some(key => Object.hasOwn(saved, key)) ||
      Object.entries(request.changes).some(([key, value]) => JSON.stringify((saved as unknown as Record<string, unknown>)[key]) !== JSON.stringify(value))) {
    throw new Error('ยังยืนยันข้อมูลที่แก้ไขจากระบบไม่ได้ กรุณารีเฟรชแล้วตรวจสอบอีกครั้ง');
  }
  const confirmed = { ...saved, id: normalizeApplicationId(saved.id) };
  try { saveLocalApplication(confirmed, { serverConfirmed: true }); }
  catch (error) { console.warn('Application saved on server; local cache could not be updated:', error); }
  return confirmed;
}

/**
 * Delete an application via Cloud Function callable
 */
export async function deleteApplicationOnline(appId: string, studentId?: string): Promise<void> {
  if (!appId) throw new Error('ไม่พบเลขที่ใบสมัครที่ต้องการลบ');
  const normalizedAppId = normalizeApplicationId(appId);
  pendingDeletedApplicationIds.add(normalizedAppId);
  try {
    await httpsCallable(functions, 'deleteApplication')({ applicationId: appId, studentId });
    safeSetApplicationsLocalStorage(loadLocalApplications().filter(app => normalizeApplicationId(app.id) !== normalizedAppId));
    deleteAppIndexedDB(normalizedAppId).catch(() => {});
  } catch (error) {
    pendingDeletedApplicationIds.delete(normalizedAppId);
    throw error;
  }
}

export async function lookupApplicationStatus(query: string, academicYear?: string): Promise<ApplicationStatusResult | null> {
  const input = academicYear ? { query, academicYear } : { query };
  const result = await httpsCallable<{ query: string; academicYear?: string }, { application: ApplicationStatusResult | null }>(functions, 'getApplicationStatus')(input);
  return result.data.application;
}

export async function backfillPublicApplicationsOnce(): Promise<void> {
  await httpsCallable(functions, 'backfillPublicApplications')({});
}

/**
 * Subscribe to real-time timeline configuration
 */
export function subscribeTimelineConfig(
  onUpdate: (config: TimelineConfig) => void,
  onError?: (err: unknown) => void,
  onStatus?: (status: 'server' | 'cache') => void,
): () => void {
  const docRef = doc(db, TIMELINE_COLLECTION, TIMELINE_DOC_ID);

  const unsubscribe = onSnapshot(
    docRef,
    { includeMetadataChanges: true },
    (snapshot) => {
      if (snapshot.metadata.hasPendingWrites) return;
      if (snapshot.metadata.fromCache) { onStatus?.('cache'); return; }
      if (snapshot.exists()) {
        const rawData = snapshot.data() as TimelineConfig;
        const data = normalizeTimelineConfig(rawData);
        saveLocalTimelineConfig(data);
        onUpdate(data);

      } else {
        const local = loadLocalTimelineConfig();
        onUpdate(local);
        // Reading the schedule must not create or overwrite cloud data.
      }
      onStatus?.('server');
    },
    (error) => {
      handleFirestoreError(error, OperationType.GET, `${TIMELINE_COLLECTION}/${TIMELINE_DOC_ID}`);
      onError?.(error);
      onUpdate(loadLocalTimelineConfig());
    }
  );

  return unsubscribe;
}

/**
 * Save timeline configuration to Firestore and LocalStorage
 */
export async function saveTimelineConfigOnline(config: TimelineConfig): Promise<TimelineConfig> {
  const response = await httpsCallable(functions, 'saveTimelineConfig')({ config: sanitizeForFirestore(config), ...(config.version === undefined ? {} : {expectedVersion: config.version}) });
  const saved = (response.data as {config?: TimelineConfig})?.config;
  if (!saved || typeof saved.version !== 'string' || typeof saved.lastUpdatedAt !== 'string') throw new Error('ยังยืนยันการบันทึกกำหนดการไม่ได้');
  saveLocalTimelineConfig(saved);
  return saved;
}
