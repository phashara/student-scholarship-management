import { FieldValue, type Firestore, type Transaction, type DocumentSnapshot } from 'firebase-admin/firestore';
import { HttpsError } from 'firebase-functions/v2/https';
import { createHash, randomUUID } from 'node:crypto';
import { validateApplication, submissionReceipt } from './validation.js';
import { readPublicationConfig, publicApplicationId } from './applicationVisibility.js';
import { writeScholarshipAudit } from './scholarshipAudit.js';
const applicationPath = 'scholarship_applications/';
const configPath = 'timeline_configs/nu_socsci_2569';
const yearPattern = /^\d{4,10}$/;
type Actor = { uid: string; email: string };
function invalid(message = 'คำขอดำเนินการกับใบสมัครไม่ถูกต้อง'): never { throw new HttpsError('invalid-argument', message); }
function request(value: unknown, allowed: string[]): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value) || ![Object.prototype, null].includes(Object.getPrototypeOf(value)) || Object.keys(value).some(key => !allowed.includes(key))) invalid();
  return value as Record<string, unknown>;
}
const identityId = (year: string, studentId: string) => createHash('sha256').update(`${year}:${studentId}`).digest('hex');
const stamp = (doc: DocumentSnapshot) => doc.createTime ? `${doc.createTime.seconds}:${doc.createTime.nanoseconds}` : '';
export function createApplicationLifecycleService({db, now = Date.now}: {db: Firestore; now?: () => number}) {
  const applications = db.collection('scholarship_applications');
  const identities = db.collection('application_identities');
  const operations = db.collection('application_clear_operations');
  const identityRef = (data: Record<string, unknown>) => typeof data.academicYear === 'string' && yearPattern.test(data.academicYear) && typeof data.studentId === 'string' ? identities.doc(identityId(data.academicYear, data.studentId)) : null;
  function remove(transaction: Transaction, snapshot: DocumentSnapshot, reservation: DocumentSnapshot | null) {
    const data = snapshot.data()!;
    transaction.delete(snapshot.ref); transaction.delete(db.doc(`public_applications/${snapshot.id}`));
    if (typeof data.academicYear === 'string' && yearPattern.test(data.academicYear)) {
      for (const stage of ['interview', 'awards']) transaction.delete(db.doc(`published_applications_v1/${data.academicYear}/${stage}/${publicApplicationId(snapshot.id)}`));
    }
    if (reservation && !reservation.exists) transaction.set(reservation.ref,{applicationId:snapshot.id,retired:true,createdAt:FieldValue.serverTimestamp()},{merge:true});
    else if (reservation) transaction.set(reservation.ref,{retired:true,retiredAt:FieldValue.serverTimestamp()},{merge:true});
  }
  const clearResult = (id: string, data: Record<string, unknown>) => ({operationId:id,academicYear:data.academicYear,count:data.count,deleted:data.deleted,skipped:data.skipped,status:data.status});
  return {
    async submit(input: unknown): Promise<Record<string, unknown>> {
      const payload = request(input,['application']); validateApplication(payload.application);
      const clean = structuredClone(payload.application); const id = clean.id as string; const ref = applications.doc(id); const alias = applications.doc(id.replace(/^FSS-/,'APP-'));
      const reservation = identities.doc(identityId(clean.academicYear as string,clean.studentId as string)); const audit = db.collection('audit_logs').doc();
      return db.runTransaction(async transaction => {
        // Legacy public IDs embedded submission tokens. Treat both historical
        // prefixes as exposed references, not bearer credentials for private data.
        const snapshots = await transaction.getAll(ref,alias,db.doc(`public_applications/${id}`),db.doc(`public_applications/${alias.id}`));
        if (snapshots.slice(2).some(snapshot => snapshot.exists)) throw new HttpsError('failed-precondition','เลขใบสมัครนี้เคยอยู่ในประกาศแล้ว กรุณาใช้หน้าเช็กสถานะหรือติดต่อเจ้าหน้าที่เพื่อขอสำเนาใบสมัคร');
        const existing = snapshots.slice(0,2).find(snapshot => snapshot.exists);
        if (existing) {
          const saved = existing.data()!;
          if (saved.submissionToken !== clean.submissionToken || saved.studentId !== clean.studentId || saved.academicYear !== clean.academicYear) throw new HttpsError('already-exists','เลขใบสมัครนี้ถูกใช้งานแล้ว กรุณาติดต่อเจ้าหน้าที่');
          return submissionReceipt(saved, existing.id);
        }
        const [configSnapshot, identity] = await transaction.getAll(db.doc(configPath),reservation);
        const config = readPublicationConfig(configSnapshot.data());
        if (!config || config.academicYear !== clean.academicYear || config.systemPhase !== 'open') throw new HttpsError('failed-precondition','ขณะนี้ไม่เปิดรับใบสมัครสำหรับปีการศึกษานี้');
        if (identity.exists) throw new HttpsError('already-exists','รหัสนิสิตนี้มีใบสมัครในปีการศึกษานี้แล้ว กรุณาตรวจสอบสถานะหรือติดต่อเจ้าหน้าที่');
        const legacy = await transaction.get(applications.where('academicYear','==',clean.academicYear).where('studentId','==',clean.studentId).limit(1));
        if (!legacy.empty) throw new HttpsError('already-exists','รหัสนิสิตนี้มีใบสมัครในปีการศึกษานี้แล้ว กรุณาตรวจสอบสถานะ');
        const timestamp = new Date(now()).toISOString(); const saved = {...clean,createdAt:timestamp,updatedAt:timestamp}; validateApplication(saved);
        transaction.create(ref,saved); transaction.create(reservation,{applicationId:id,createdAt:FieldValue.serverTimestamp(),retired:false});
        writeScholarshipAudit(transaction,audit,{uid:'public',email:'public'},{action:'submit_application',target:id,details:{academicYear:clean.academicYear}});
        return saved;
      });
    },
    async delete(actor: Actor, input: unknown): Promise<{deleted: true}> {
      const payload = request(input,['applicationId','studentId']); const id = payload.applicationId;
      if (typeof id !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(id) || (payload.studentId !== undefined && typeof payload.studentId !== 'string')) invalid();
      const counterpart = id.startsWith('FSS-') ? id.replace(/^FSS-/,'APP-') : id.replace(/^APP-/,'FSS-');
      const audit = db.collection('audit_logs').doc();
      return db.runTransaction(async transaction => {
        const snapshots = await transaction.getAll(applications.doc(id),applications.doc(counterpart)); const snapshot = snapshots.find(doc => doc.exists);
        if (!snapshot) throw new HttpsError('not-found','ไม่พบใบสมัครในฐานข้อมูล'); const data = snapshot.data()!;
        if (payload.studentId !== undefined && data.studentId !== payload.studentId) throw new HttpsError('failed-precondition','รหัสนิสิตไม่ตรงกับใบสมัคร กรุณารีเฟรชแล้วตรวจสอบอีกครั้ง');
        const identity = identityRef(data); const reservation = identity ? await transaction.get(identity) : null;
        remove(transaction,snapshot,reservation);
        writeScholarshipAudit(transaction,audit,actor,{action:'delete_application',target:snapshot.id,details:{academicYear:typeof data.academicYear === 'string' ? data.academicYear : 'unknown'}});
        return {deleted:true};
      });
    },
    async clear(actor: Actor, input: unknown) {
      const payload = request(input,['mode','academicYear','operationId','confirmation']);
      if (payload.mode === 'preview') {
        if (Object.keys(payload).some(key => !['mode','academicYear'].includes(key)) || typeof payload.academicYear !== 'string' || !yearPattern.test(payload.academicYear)) invalid('กรุณาระบุปีการศึกษาที่ต้องการตรวจสอบก่อนลบ');
        const year = payload.academicYear; const op = operations.doc(randomUUID()); const audit = db.collection('audit_logs').doc();
        return db.runTransaction(async transaction => {
          const cohort = await transaction.get(applications.where('academicYear','==',year).select('academicYear').limit(10001));
          if (cohort.size > 10000) throw new HttpsError('resource-exhausted','มีใบสมัครเกิน 10,000 รายการ กรุณาติดต่อผู้ดูแลเพื่อแบ่งดำเนินการ');
          const entries = cohort.docs.map(doc => ({id:doc.id,created:stamp(doc)})); const confirmation = `ลบปี ${year} จำนวน ${entries.length} รายการ`; const expiresAt = now()+15*60*1000;
          for (let offset=0;offset<entries.length;offset+=100) transaction.create(op.collection('cohort').doc(String(offset/100)),{entries:entries.slice(offset,offset+100)});
          transaction.create(op,{actorUid:actor.uid,academicYear:year,count:entries.length,confirmation,expiresAt,status:'preview',nextPage:0,processed:0,deleted:0,skipped:0,createdAt:FieldValue.serverTimestamp()});
          writeScholarshipAudit(transaction,audit,actor,{action:'preview_clear_applications',target:op.id,details:{academicYear:year,count:entries.length}});
          return {operationId:op.id,academicYear:year,count:entries.length,confirmation,expiresAt};
        });
      }
      if (payload.mode !== 'confirm' || Object.keys(payload).some(key => !['mode','operationId','confirmation'].includes(key)) || typeof payload.operationId !== 'string' || !/^[0-9a-f-]{36}$/.test(payload.operationId) || typeof payload.confirmation !== 'string') invalid('ต้องตรวจสอบปีและจำนวนก่อนยืนยันการลบ');
      const op = operations.doc(payload.operationId);
      // Five max-size application documents stay below the Firestore transaction
      // byte budget. Cohort storage is separately packed100 identities per doc.
      for (let work=0;work<20;work++) {
        const audit = db.collection('audit_logs').doc();
        const result = await db.runTransaction(async transaction => {
          const snapshot = await transaction.get(op); const state = snapshot.data();
          if (!state) throw new HttpsError('not-found','ไม่พบรายการตรวจสอบก่อนลบ');
          if (state.actorUid !== actor.uid) throw new HttpsError('permission-denied','รายการนี้ต้องยืนยันด้วยบัญชีที่ตรวจสอบก่อนลบ');
          if (state.confirmation !== payload.confirmation) throw new HttpsError('failed-precondition','ข้อความยืนยันไม่ตรงกับปีและจำนวนที่ตรวจสอบ');
          if (state.status === 'complete') return clearResult(op.id,state);
          if (now() >= state.expiresAt) throw new HttpsError('deadline-exceeded','รายการยืนยันหมดอายุ กรุณาตรวจสอบจำนวนใหม่ก่อนลบต่อ');
          const offset = state.processed as number; const page = await transaction.get(op.collection('cohort').doc(String(Math.floor(offset/100))));
          const entries = ((page.get('entries') ?? []) as {id:string;created:string}[]).slice(offset%100,offset%100+5);
          if (offset < state.count && entries.length === 0) throw new HttpsError('internal','ข้อมูลรายการลบไม่ครบ กรุณาติดต่อผู้ดูแล');
          const sources = entries.length ? await transaction.getAll(...entries.map(entry => applications.doc(entry.id))) : [];
          const active = sources.map((doc,index)=>({doc,entry:entries[index]})).filter(({doc,entry})=>doc.exists && stamp(doc)===entry.created && doc.get('academicYear')===state.academicYear);
          const reservations = await Promise.all(active.map(async ({doc})=>{const ref=identityRef(doc.data()!);return ref ? transaction.get(ref) : null}));
          active.forEach(({doc},index)=>remove(transaction,doc,reservations[index]));
          const processed = offset+entries.length; const next = {...state,processed,nextPage:state.nextPage+1,deleted:state.deleted+active.length,skipped:state.skipped+entries.length-active.length,status:processed>=state.count?'complete':'running'};
          transaction.update(op,{processed,nextPage:next.nextPage,deleted:next.deleted,skipped:next.skipped,status:next.status,updatedAt:FieldValue.serverTimestamp()});
          writeScholarshipAudit(transaction,audit,actor,{action:'clear_applications_page',target:op.id,details:{academicYear:state.academicYear,page:state.nextPage,deleted:active.length,skipped:entries.length-active.length}});
          return clearResult(op.id,next);
        });
        if (result.status === 'complete' || work === 19) return result;
      }
      throw new HttpsError('internal','ยังยืนยันผลการลบไม่ได้');
    },
  };
}
