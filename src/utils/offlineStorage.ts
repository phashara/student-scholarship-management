/**
 * Resilient offline storage utilities for scholarship applications.
 * Handles LocalStorage quota limitations by safely degrading large base64 payloads
 * while maintaining complete copies in IndexedDB when available.
 */

import { AttachedDoc, ScholarshipApplication } from '../types';

export const STORAGE_KEY = 'nu_socsci_scholarship_applications_2569';
export const DRAFT_STORAGE_KEY = 'nu_socsci_scholarship_draft_2569';

const DB_NAME = 'nu_socsci_scholarship_db';
const DB_VERSION = 1;
const STORE_APPLICATIONS = 'applications';
const STORE_DRAFTS = 'drafts';

const CACHE_OWNER_KEY = 'nu_socsci_scholarship_cache_owner';
let cacheUser: string | null = null;
let cacheGeneration = 0;
let idbQueue: Promise<unknown> = Promise.resolve();

export function revokePrivateCacheAccess(): void { cacheUser = null; cacheGeneration++; }
export function privateCacheGeneration(): number { return cacheGeneration; }
export function isPrivateCacheAuthorized(): boolean { return cacheUser !== null; }
export function canReadPrivateLocalCache(): boolean {
  try { return cacheUser !== null && localStorage.getItem(CACHE_OWNER_KEY) === cacheUser; }
  catch { return false; }
}
function openDB(): Promise<IDBDatabase | null> {
  if (typeof window === 'undefined' || !window.indexedDB) return Promise.resolve(null);
  return new Promise(resolve => {
    let settled = false;
    const finish = (db: IDBDatabase | null) => {
      if (settled) { db?.close(); return; }
      settled = true; resolve(db);
    };
    try {
      const request = window.indexedDB.open(DB_NAME, DB_VERSION);
      request.onupgradeneeded = () => {
        const db = request.result;
        for (const store of [STORE_APPLICATIONS, STORE_DRAFTS]) if (!db.objectStoreNames.contains(store)) db.createObjectStore(store, {keyPath:'id'});
      };
      request.onsuccess = () => { request.result.onversionchange = () => request.result.close(); finish(request.result); };
      request.onerror = () => finish(null);
      request.onblocked = () => finish(null);
    } catch { finish(null); }
  });
}
function useApplicationStore<T>(mode: IDBTransactionMode, action: (store: IDBObjectStore) => IDBRequest<T> | void, requireAccess = true): Promise<T | undefined> {
  const generation = cacheGeneration;
  const current = () => !requireAccess || (cacheUser !== null && cacheGeneration === generation);
  const run = async (): Promise<T | undefined> => {
    if (!current()) return;
    const db = await openDB();
    if (!db) return;
    try {
      if (!current()) return;
      const result = await new Promise<T | undefined>((resolve,reject) => {
        const tx = db.transaction(STORE_APPLICATIONS, mode);
        let result: T | undefined;
        tx.oncomplete = () => resolve(result);
        tx.onabort = () => reject(tx.error ?? new Error('IndexedDB transaction aborted'));
        tx.onerror = () => {}; // onabort owns completion after an error.
        try {
          const request = action(tx.objectStore(STORE_APPLICATIONS));
          if (request) request.onsuccess = () => { result = request.result; };
        } catch (error) { try { tx.abort(); } catch { reject(error); } }
      });
      return current() ? result : undefined;
    } catch { return; }
    finally { db.close(); }
  };
  const work = idbQueue.then(run,run);
  idbQueue = work.then(()=>{},()=>{});
  return work;
}
export async function setPrivateCacheUser(uid: string | null): Promise<void> {
  revokePrivateCacheAccess(); const generation = cacheGeneration;
  let owner: string | null = null;
  try { owner = localStorage.getItem(CACHE_OWNER_KEY); } catch { /* IDB still works for this verified session. */ }
  if (uid === null || owner !== uid) {
    try { localStorage.removeItem(STORAGE_KEY); localStorage.removeItem(CACHE_OWNER_KEY); } catch { /* Reads fail closed without a matching owner. */ }
    await useApplicationStore('readwrite', store => { store.clear(); }, false);
  } else await idbQueue;
  if (cacheGeneration !== generation || uid === null) return;
  cacheUser = uid;
  try { localStorage.setItem(CACHE_OWNER_KEY, uid); } catch { /* Quota fallback uses IDB. */ }
}
export async function saveAppIndexedDB(app: ScholarshipApplication): Promise<void> {
  await useApplicationStore('readwrite', store => { store.put(app); });
}
export async function saveAppsIndexedDB(apps: ScholarshipApplication[]): Promise<void> {
  await useApplicationStore('readwrite', store => { for (const app of apps) store.put(app); });
}
export async function replaceAppsIndexedDB(apps: ScholarshipApplication[]): Promise<void> {
  await useApplicationStore('readwrite', store => { store.clear(); for (const app of apps) store.put(app); });
}
export async function loadAppsIndexedDB(): Promise<ScholarshipApplication[]> {
  return await useApplicationStore<ScholarshipApplication[]>('readonly', store => store.getAll()) ?? [];
}
export async function deleteAppIndexedDB(id: string): Promise<void> {
  await useApplicationStore('readwrite', store => { store.delete(id); store.delete(id.replace(/^FSS-/, 'APP-')); });
}
export async function clearAppsIndexedDB(): Promise<void> {
  await useApplicationStore('readwrite', store => { store.clear(); }, false);
}

/**
 * Clean large base64 dataUrl from an AttachedDoc while retaining metadata
 */
function cleanDoc(doc?: AttachedDoc, maxChars = 20000): AttachedDoc | undefined {
  if (!doc) return undefined;
  if (doc.dataUrl && doc.dataUrl.length > maxChars) {
    return {
      fileName: doc.fileName,
      fileSize: doc.fileSize,
      fileType: doc.fileType,
      uploadedAt: doc.uploadedAt,
      // dataUrl stripped for local storage quota safety
    };
  }
  return doc;
}

/**
 * Strip large attachments from an application to fit in LocalStorage
 */
export function stripLargeAttachments(
  app: ScholarshipApplication,
  maxChars = 20000
): ScholarshipApplication {
  const result: ScholarshipApplication = {
    ...app,
    studentPhotoDoc: cleanDoc(app.studentPhotoDoc, maxChars),
    academicTranscriptDoc: cleanDoc(app.academicTranscriptDoc, maxChars),
    incomeCertificateDoc: cleanDoc(app.incomeCertificateDoc, maxChars),
  };

  // Clean any other dynamically added doc properties
  for (const [key, value] of Object.entries(app)) {
    if (value && typeof value === 'object' && 'dataUrl' in value && 'fileName' in value) {
      (result as unknown as Record<string, unknown>)[key] = cleanDoc(value as AttachedDoc, maxChars);
    }
  }

  return result;
}

/**
 * Strip large attachments from a draft
 */
export function stripLargeDraftAttachments(
  draft: Partial<ScholarshipApplication>,
  maxChars = 20000
): Partial<ScholarshipApplication> {
  const result: Partial<ScholarshipApplication> = {
    ...draft,
    studentPhotoDoc: cleanDoc(draft.studentPhotoDoc, maxChars),
    academicTranscriptDoc: cleanDoc(draft.academicTranscriptDoc, maxChars),
    incomeCertificateDoc: cleanDoc(draft.incomeCertificateDoc, maxChars),
  };

  for (const [key, value] of Object.entries(draft)) {
    if (value && typeof value === 'object' && 'dataUrl' in value && 'fileName' in value) {
      (result as unknown as Record<string, unknown>)[key] = cleanDoc(value as AttachedDoc, maxChars);
    }
  }

  return result;
}

/**
 * Safely store applications in LocalStorage with automatic quota fallback
 */
export function safeSetApplicationsLocalStorage(apps: ScholarshipApplication[]): boolean {
  if (typeof window === 'undefined' || !cacheUser) return false;
  try { localStorage.setItem(CACHE_OWNER_KEY, cacheUser); } catch { return false; }

  // Level 1: Try storing directly
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(apps));
    return true;
  } catch (err1) {
    // QuotaExceededError or similar - proceed to Level 2
  }

  // Level 2: Strip large base64 attachments from older applications, keep latest app full
  try {
    const semiStripped = apps.map((app, index) => {
      // Keep only the first/latest application full if possible, strip the rest
      return index === 0 ? cleanDocOnlyHuge(app) : stripLargeAttachments(app, 15000);
    });
    localStorage.setItem(STORAGE_KEY, JSON.stringify(semiStripped));
    return true;
  } catch (err2) {
    // proceed to Level 3
  }

  // Level 3: Strip all attachments larger than 5KB from every application
  try {
    const fullyStripped = apps.map((app) => stripLargeAttachments(app, 5000));
    localStorage.setItem(STORAGE_KEY, JSON.stringify(fullyStripped));
    return true;
  } catch (err3) {
    // proceed to Level 4
  }

  // Level 4: Strip completely and keep only the latest 30 applications
  try {
    const minimal = apps.slice(0, 30).map((app) => stripLargeAttachments(app, 0));
    localStorage.setItem(STORAGE_KEY, JSON.stringify(minimal));
    return true;
  } catch (err4) {
    console.warn('LocalStorage quota exhausted, local cache could not be persisted');
    return false;
  }
}

function cleanDocOnlyHuge(app: ScholarshipApplication): ScholarshipApplication {
  // Strip documents over 200KB from the current app
  return stripLargeAttachments(app, 200000);
}

/**
 * Safely store draft in LocalStorage with fallback
 */
export function safeSetDraftLocalStorage(draft: Partial<ScholarshipApplication>): boolean {
  if (typeof window === 'undefined') return false;

  try {
    localStorage.setItem(DRAFT_STORAGE_KEY, JSON.stringify(draft));
    return true;
  } catch (err1) {
    // Strip large attachments so student doesn't lose text answers
    try {
      const strippedDraft = stripLargeDraftAttachments(draft, 10000);
      localStorage.setItem(DRAFT_STORAGE_KEY, JSON.stringify(strippedDraft));
      return true;
    } catch {
      console.warn('Draft text could not be saved to LocalStorage due to quota limits');
      return false;
    }
  }
}
