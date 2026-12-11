import { type Firestore } from 'firebase-admin/firestore';
import { HttpsError } from 'firebase-functions/v2/https';
import { randomUUID } from 'node:crypto';
import { writeScholarshipAudit } from './scholarshipAudit.js';
const configPath = 'timeline_configs/nu_socsci_2569';
const invalid = (): never => { throw new HttpsError('invalid-argument', 'ข้อมูลกำหนดการไม่ถูกต้อง กรุณาตรวจสอบทุกช่อง'); };
function plain(value: unknown): value is Record<string, unknown> { return !!value && typeof value === 'object' && !Array.isArray(value) && [Object.prototype, null].includes(Object.getPrototypeOf(value)); }
function keys(value: unknown, required: string[], optional: string[] = []): asserts value is Record<string, unknown> {
  if (!plain(value) || required.some(k => !Object.hasOwn(value, k)) || Object.keys(value).some(k => !required.includes(k) && !optional.includes(k))) invalid();
}
function string(value: unknown, max: number, required = false): asserts value is string { if (typeof value !== 'string' || value.length > max || (required && !value.trim())) invalid(); }
export function validateTimelineConfig(value: unknown): Record<string, unknown> {
  keys(value, ['academicYear', 'heroTitle', 'heroSubtitle', 'contactPhone', 'criticalNotice', 'steps', 'qualifications', 'requiredDocuments'], ['systemPhase', 'closedNoticeTitle', 'closedNoticeMessage', 'lastUpdatedAt', 'lastUpdatedBy', 'version']);
  string(value.academicYear, 10, true); if (!/^\d{4,10}$/.test(value.academicYear)) invalid();
  for (const [key, limit] of Object.entries({heroTitle:200,heroSubtitle:1000,contactPhone:30,closedNoticeTitle:200,closedNoticeMessage:2000,lastUpdatedAt:64,lastUpdatedBy:200,version:50})) if (Object.hasOwn(value, key)) string(value[key], limit, key === 'heroTitle');
  if (value.systemPhase !== undefined && (typeof value.systemPhase !== 'string' || !['open','closed_screening','interview_announced','awarded'].includes(value.systemPhase))) invalid();
  keys(value.criticalNotice, ['title','description','interviewDate','interviewLocation']);
  for (const [key,limit] of Object.entries({title:200,description:2000,interviewDate:200,interviewLocation:300})) string(value.criticalNotice[key],limit);
  if (!Array.isArray(value.steps) || value.steps.length < 1 || value.steps.length > 30) invalid();
  const ids = new Set<string>();
  for (const step of value.steps as unknown[]) {
    keys(step, ['id','dateStr','title','subtitle','iconName'], ['location','highlight','isImportantNote']);
    for (const [key,limit] of Object.entries({id:128,dateStr:200,title:200,subtitle:2000,iconName:50,location:300})) if (Object.hasOwn(step,key)) string(step[key],limit,key === 'id' || key === 'title');
    if (ids.has(step.id as string)) invalid(); ids.add(step.id as string);
    for (const key of ['highlight','isImportantNote']) if (Object.hasOwn(step,key) && typeof step[key] !== 'boolean') invalid();
  }
  for (const key of ['qualifications','requiredDocuments']) {
    const items = value[key]; if (!Array.isArray(items) || items.length > 30) invalid(); for (const item of items as unknown[]) string(item,2000);
  }
  return structuredClone(value);
}
export function createTimelineService({db, now = () => new Date().toISOString()}: {db: Firestore; now?: () => string}) {
  return { async save(actor: {uid: string; email: string}, input: unknown): Promise<Record<string, unknown>> {
    keys(input,['config'],['expectedVersion']); const clean = validateTimelineConfig(input.config);
    if (input.expectedVersion !== undefined) string(input.expectedVersion,50);
    const audit = db.collection('audit_logs').doc(); const ref = db.doc(configPath); const version = randomUUID();
    return db.runTransaction(async transaction => {
      const snapshot = await transaction.get(ref); const previous = snapshot.data();
      if (previous?.version !== input.expectedVersion) throw new HttpsError('aborted','กำหนดการมีการแก้ไขแล้ว กรุณาโหลดข้อมูลล่าสุดก่อนบันทึกอีกครั้ง');
      const config: Record<string, unknown> = {...clean,systemPhase: previous?.academicYear !== clean.academicYear ? 'closed_screening' : clean.systemPhase ?? 'closed_screening',version,lastUpdatedAt:now(),lastUpdatedBy:actor.email};
      transaction.set(ref,config);
      writeScholarshipAudit(transaction,audit,actor,{action:'save_timeline_config',target:ref.id,details:{academicYear:config.academicYear,systemPhase:config.systemPhase}});
      return config;
    });
  }};
}
