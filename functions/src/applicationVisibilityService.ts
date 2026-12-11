import { parseScholarshipDate } from './dateParsing.js';
import { FieldValue, type Firestore, type Transaction } from 'firebase-admin/firestore';
import { HttpsError } from 'firebase-functions/v2/https';
import { directoryEntry, directoryProjection, publicApplicationId, readPublicationConfig, isDirectoryReleased, statusProjection } from './applicationVisibility.js';
import type { DirectoryStage } from './publicationPolicy.js';

export const PUBLICATION_CONFIG_PATH = 'timeline_configs/nu_socsci_2569';
export const PUBLISHED_DIRECTORY = 'published_applications_v1';
const yearPattern = /^[0-9]{4,10}$/;
const interviewEligible = new Set(['eligible_for_interview', 'interviewed', 'awarded']);
function invalid(message: string): never { throw new HttpsError('invalid-argument', message); }
function request(value: unknown, keys: string[]): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value) ||
      ![Object.prototype, null].includes(Object.getPrototypeOf(value)) ||
      Object.keys(value).some(key => !keys.includes(key))) invalid('คำขออ่านข้อมูลไม่ถูกต้อง');
  return value as Record<string, unknown>;
}
function requestedYear(value: unknown): string | undefined {
  if (value === undefined) return undefined;
  if (typeof value !== 'string' || !yearPattern.test(value)) invalid('ปีการศึกษาไม่ถูกต้อง');
  return value;
}
function timestamp(value: unknown): number {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string') return parseScholarshipDate(value);
  if (value && typeof value === 'object' && 'toMillis' in value && typeof value.toMillis === 'function') return value.toMillis();
  return 0;
}

// Read the publication gate and existing membership before any transaction
// writes. Reuse this in staff mutations so eligibility changes and projections
// commit atomically; a delayed trigger cannot leave a stale row at announcement.
export async function preparePublicationWrite(db: Firestore, transaction: Transaction, privateId: string, data: Record<string, unknown> | undefined, deletedYear?: unknown): Promise<() => void> {
  const year = data?.academicYear ?? deletedYear;
  if (typeof year !== 'string' || !yearPattern.test(year)) return () => {};
  const publicId = publicApplicationId(privateId);
  const interviewRef = db.collection(`${PUBLISHED_DIRECTORY}/${year}/interview`).doc(publicId);
  const awardRef = db.collection(`${PUBLISHED_DIRECTORY}/${year}/awards`).doc(publicId);
  const configuration = await transaction.get(db.collection('timeline_configs').doc('nu_socsci_2569'));
  const interview = await transaction.get(interviewRef);
  const retainPublished = interview.exists && isDirectoryReleased(configuration.data(), year, 'interview');
  return () => {
    if (!data) { transaction.delete(interviewRef); transaction.delete(awardRef); return; }
    if (interviewEligible.has(String(data.status)) || retainPublished) transaction.set(interviewRef, directoryProjection(privateId, data, 'interview'));
    else transaction.delete(interviewRef);
    if (data.status === 'awarded') transaction.set(awardRef, directoryProjection(privateId, data, 'awards'));
    else transaction.delete(awardRef);
  };
}

export function createApplicationVisibilityService({ db }: { db: Firestore }) {
  const configRef = db.doc(PUBLICATION_CONFIG_PATH);
  const applications = db.collection('scholarship_applications');
  const directory = (year: string, stage: DirectoryStage) => db.collection(PUBLISHED_DIRECTORY).doc(year).collection(stage);
  return {
    async sync(privateId: string, deletedYear?: unknown): Promise<void> {
      // Read the authoritative record, not an event snapshot: trigger events can
      // arrive out of order and must never restore a deleted/older publication.
      await db.runTransaction(async transaction => {
        const current = await transaction.get(applications.doc(privateId));
        const publish = await preparePublicationWrite(db, transaction, privateId, current.data(), deletedYear);
        publish();
      });
    },

    async backfill(actor: { uid: string; email: string }, value: unknown): Promise<Record<string, unknown>> {
      const input = request(value, ['mode', 'academicYear', 'expectedCount']);
      const mode = input.mode ?? 'preview';
      if (mode !== 'preview' && mode !== 'execute') invalid('วิธีเตรียมประกาศไม่ถูกต้อง');
      const requested = requestedYear(input.academicYear);
      const config = readPublicationConfig((await configRef.get()).data());
      if (!config || (requested && requested !== config.academicYear)) throw new HttpsError('failed-precondition', 'ต้องยืนยันปีการศึกษาปัจจุบันก่อนเตรียมประกาศ');
      const year = config.academicYear;
      const cohort = await applications.where('academicYear', '==', year).select('academicYear').get();
      if (mode === 'preview') return { academicYear: year, count: cohort.size, requiresConfirmation: true };
      if (requested !== year || !Number.isSafeInteger(input.expectedCount) || input.expectedCount !== cohort.size) {
        throw new HttpsError('failed-precondition', 'จำนวนใบสมัครหรือปีการศึกษาเปลี่ยนไป กรุณาตรวจตัวอย่างใหม่ก่อนยืนยัน');
      }
      // Derived records are reconstructible; never mutate a private application.
      // Take one cohort before writing, and re-read every source in sync().
      for (let offset = 0; offset < cohort.docs.length; offset += 10) {
        await Promise.all(cohort.docs.slice(offset, offset + 10).map(row => this.sync(row.id, year)));
      }
      const audit = db.collection('audit_logs').doc();
      await db.runTransaction(async transaction => {
        const latest = readPublicationConfig((await transaction.get(configRef)).data());
        if (latest?.academicYear !== year) throw new HttpsError('failed-precondition', 'ปีการศึกษาเปลี่ยนระหว่างเตรียมประกาศ กรุณาตรวจสอบอีกครั้ง');
        transaction.set(db.doc('system_metadata/published_directory_v1_backfill'), { academicYear: year, migrated: cohort.size, complete: true, completedAt: FieldValue.serverTimestamp() });
        transaction.create(audit, { action: 'prepare_published_directory', actorUid: actor.uid, actor: actor.email, details: { academicYear: year, migrated: cohort.size }, timestamp: FieldValue.serverTimestamp() });
      });
      return { academicYear: year, migrated: cohort.size };
    },

    async lookup(value: unknown): Promise<Record<string, unknown> | null> {
      const input = request(value, ['query', 'academicYear']);
      if (typeof input.query !== 'string') invalid('กรอกรหัสนิสิตหรือเลขที่ใบสมัคร');
      const query = input.query.trim();
      if (query.length < 6 || query.length > 128 || !/^[A-Za-z0-9_-]+$/.test(query)) invalid('รหัสนิสิตหรือเลขที่ใบสมัครไม่ถูกต้อง');
      const requested = requestedYear(input.academicYear);
      return db.runTransaction(async transaction => {
        const config = readPublicationConfig((await transaction.get(configRef)).data());
        if (!config || (requested && requested !== config.academicYear)) return null;
        if (/^[0-9]{8,12}$/.test(query)) {
          const matches = await transaction.get(applications.where('studentId', '==', query).where('academicYear', '==', config.academicYear)
            .select('department', 'studyYear', 'academicYear', 'status', 'updatedAt', 'createdAt', 'awardedAmount'));
          const newest = matches.docs.sort((a, b) => {
            const aa = a.data(), bb = b.data();
            return (timestamp(bb.updatedAt) || timestamp(bb.createdAt)) - (timestamp(aa.updatedAt) || timestamp(aa.createdAt)) || b.id.localeCompare(a.id);
          })[0];
          return newest ? statusProjection(newest.data(), config) : null;
        }
        let document = await transaction.get(applications.doc(query));
        const alias = query.startsWith('FSS-') ? query.replace(/^FSS-/, 'APP-') : query.replace(/^APP-/, 'FSS-');
        if (!document.exists && alias !== query) document = await transaction.get(applications.doc(alias));
        return document.exists ? statusProjection(document.data()!, config) : null;
      });
    },

    async directory(value: unknown): Promise<{ applications: Record<string, unknown>[]; nextCursor: string | null; phase: string | null }> {
      const input = request(value, ['stage', 'academicYear', 'cursor', 'pageSize']);
      if (input.stage !== 'interview' && input.stage !== 'awards') invalid('ประเภทประกาศไม่ถูกต้อง');
      const stage = input.stage;
      const requested = requestedYear(input.academicYear);
      const size = input.pageSize === undefined ? 100 : input.pageSize;
      if (typeof size !== 'number' || !Number.isInteger(size) || size < 1 || size > 200) invalid('จำนวนรายการต่อหน้าไม่ถูกต้อง');
      if (input.cursor !== undefined && (typeof input.cursor !== 'string' || !/^[0-9a-f]{64}$/.test(input.cursor))) invalid('รหัสหน้าถัดไปไม่ถูกต้อง');
      return db.runTransaction(async transaction => {
        const config = readPublicationConfig((await transaction.get(configRef)).data());
        const empty = { applications: [], nextCursor: null, phase: config?.systemPhase ?? null };
        if (!config || !isDirectoryReleased(config, requested ?? config.academicYear, stage)) return empty;
        let page = directory(config.academicYear, stage).orderBy('__name__').limit(size + 1);
        if (input.cursor) page = page.startAfter(input.cursor);
        const rows = (await transaction.get(page)).docs;
        const applications = rows.slice(0, size).map(row => {
          if (!/^[0-9a-f]{64}$/.test(row.id)) throw new HttpsError('internal', 'รูปแบบประกาศไม่ถูกต้อง');
          return directoryEntry(row.id, row.data(), stage);
        });
        return { applications, nextCursor: rows.length > size ? rows[size - 1].id : null, phase: config.systemPhase };
      });
    },
  };
}
