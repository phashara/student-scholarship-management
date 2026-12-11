import { preparePublicationWrite } from './applicationVisibilityService.js';
import { canonicalDepartment, OFFICIAL_DEPARTMENTS } from './departments.js';
import { FieldValue, type Firestore } from 'firebase-admin/firestore';
import { writeScholarshipAudit } from './scholarshipAudit.js';
import { HttpsError } from 'firebase-functions/v2/https';
import { isDeepStrictEqual } from 'node:util';
import { EDITABLE_APPLICATION_FIELDS, CLEARABLE_APPLICATION_FIELDS } from './applicationFields.js';
import { requiredStrings, optionalStringLimits, attachmentFields, validateAttachment, maxTotalAttachmentBytes, maxSubmissionBytes } from './validation.js';

const editable = new Set<string>(EDITABLE_APPLICATION_FIELDS);
const clearable = new Set<string>(CLEARABLE_APPLICATION_FIELDS);
const readonlyFields = new Set(['id', 'studentId', 'submissionToken', 'academicYear', 'createdAt', 'updatedAt', 'agreedToTerms', 'pdpaConsent', 'prefix', 'major', 'gpax', 'email', 'currentAddress', 'domicileProvince', 'currentResidenceType', 'advisorName', 'birthDate', 'age']);
const normalizedId = (id: unknown) => typeof id === 'string' ? id.replace(/^APP-/, 'FSS-') : id;
function invalid(message: string): never { throw new HttpsError('invalid-argument', message); }
function plain(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value) && [Object.prototype, null].includes(Object.getPrototypeOf(value));
}
const optionValues: Record<string, readonly string[]> = {
  department: OFFICIAL_DEPARTMENTS,
  studyYear: [
  'ชั้นปีที่ 1',
  'ชั้นปีที่ 2',
  'ชั้นปีที่ 3',
  'ชั้นปีที่ 4',
  'ชั้นปีที่ 4 ขึ้นไป',
],
  gpaxRange: [
  'มากกว่า 3.50',
  '3.00 - 3.49',
  '2.50 - 2.99',
  'น้อยกว่า 2.50',
],
  fatherStatus: ['ยังมีชีวิต', 'ถึงแก่กรรม'],
  motherStatus: ['ยังมีชีวิต', 'ถึงแก่กรรม'],
  guardianStatus: ['ยังมีชีวิต', 'ถึงแก่กรรม'],
  fatherOccupation: [
  'รับราชการ/พนักงานรัฐวิสาหกิจ/พนักงานองค์การของรัฐ/พนักงานบริษัท',
  'ค้าขาย',
  'รับจ้าง',
  'เกษตรกร (ทำนา/ทำสวน/ทำไร่/เลี้ยงสัตว์)',
  'อาชีพอื่น ๆ',
],
  motherOccupation: [
  'รับราชการ/พนักงานรัฐวิสาหกิจ/พนักงานองค์การของรัฐ/พนักงานบริษัท',
  'ค้าขาย',
  'รับจ้าง',
  'เกษตรกร (ทำนา/ทำสวน/ทำไร่/เลี้ยงสัตว์)',
  'อาชีพอื่น ๆ',
],
  guardianOccupation: [
  'รับราชการ/พนักงานรัฐวิสาหกิจ/พนักงานองค์การของรัฐ/พนักงานบริษัท',
  'ค้าขาย',
  'รับจ้าง',
  'เกษตรกร (ทำนา/ทำสวน/ทำไร่/เลี้ยงสัตว์)',
  'อาชีพอื่น ๆ',
],
  guardianRelation: [
  'บิดา',
  'มารดา',
  'ปู่/ย่า/ตา/ยาย',
  'ลุง/ป้า/น้า/อา',
  'พี่/น้อง',
  'อื่น ๆ',
],
  parentsMaritalStatus: [
  'อยู่ด้วยกันกับบิดามารดาในครัวเรือนเดียวกัน',
  'อยู่ด้วยกันกับบิดาหรือมารดาในครัวเรือนเดียวกัน',
  'ไม่ได้อยู่ด้วยกันแต่ยังมีสภาพเป็นครอบครัว',
  'ไม่ได้อยู่กับบิดามารดาและไม่มีสภาพเป็นครอบครัว',
  'อื่น ๆ',
],
  familyIllnessStatus: [
  'โรครุนแรงจนทำให้ประกอบอาชีพไม่ได้หรือต้องดูแลเป็นพิเศษ',
  'โรครุนแรงแต่สามารถทำงานได้',
  'โรคไม่รุนแรง',
  'ไม่มีโรคประจำตัว',
],
  siblingsStudyingCount: ['ไม่มี', '1 คน', '2 คน', 'มากกว่า 3 คน'],
  familyYearlyIncome: [
  'น้อยกว่า 60,000',
  '60,001 - 89,999',
  '90,000 - 119,999',
  '120,000 - 149,999',
  '150,000 - 179,999',
  '180,000 - 209,999',
  '210,000 - 239,999',
  '240,000 - 269,999',
  '270,000 - 299,999',
  '300,000 - 329,999',
  'มากกว่า 330,000',
],
  monthlyAllowance: [
  'มากกว่า 6,000',
  '5,000-5,999',
  '4,000-4,999',
  '3,000-3,999',
  'น้อยกว่า 3,000',
],
  studentLoanStatus: [
  'ไม่กู้',
  'กู้ค่าเทอมอย่างเดียว',
  'กู้ค่าครองชีพอย่างเดียว',
  'กู้ค่าเทอมและค่าครองชีพ',
],
  pastScholarshipHistory: [
  'กำลังได้รับทุนอยู่',
  'เคยได้รับและสิ้นสุดแล้ว',
  'ไม่เคยได้รับทุน',
],
  accommodationType: [
  'อยู่หอในของมหาวิทยาลัย',
  'หอพักเอกชนแต่หารกับเพื่อน',
  'หอพักเอกชนอยู่คนเดียว',
  'อยู่บ้านตนเองหรือบ้านญาติ (ไม่เสียค่าใช้จ่าย)',
],
  partTimeWorkHistory: ['ทำอยู่', 'เคยทำ', 'ไม่เคยทำ'],
  studentActivityParticipation: ['เคยทำ', 'ไม่เคยทำ'],
  volunteerWorkParticipation: ['เคยทำ', 'ไม่เคยทำ'],
  status: ['submitted', 'eligible_for_interview', 'interviewed', 'awarded', 'not_selected'],
};

function validatePayloadSize(candidate: Record<string, unknown>, previous: Record<string, unknown>): void {
  const size = Buffer.byteLength(JSON.stringify(candidate), 'utf8');
  const previousSize = Buffer.byteLength(JSON.stringify(previous), 'utf8');
  if (size > maxSubmissionBytes && size > previousSize) invalid('ข้อมูลใบสมัครมีขนาดใหญ่เกินกำหนด');
}

export function parseApplicationUpdate(input: unknown, existing: Record<string, unknown>): { changes: Record<string, unknown>; clearFields: string[] } {
  if (!plain(input)) invalid('รูปแบบการแก้ไขใบสมัครไม่ถูกต้อง');
  const legacy = Object.hasOwn(input, 'application');
  const allowed = legacy ? ['application', 'clearFields'] : ['applicationId', 'changes', 'clearFields', 'expectedStudentId'];
  if (Object.keys(input).some(key => !allowed.includes(key))) invalid('มีข้อมูลคำขอที่ไม่อนุญาต');
  const source = legacy ? input.application : input.changes;
  if (!plain(source)) invalid('ข้อมูลที่แก้ไขต้องเป็นรายการฟิลด์');
  const id = legacy ? source.id : input.applicationId;
  if (typeof id !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(id)) invalid('เลขใบสมัครไม่ถูกต้อง');
  const clearFields = input.clearFields === undefined ? [] : input.clearFields;
  if (!Array.isArray(clearFields) || clearFields.some(key => typeof key !== 'string' || !clearable.has(key)) || new Set(clearFields).size !== clearFields.length) invalid('ฟิลด์ที่ต้องการล้างไม่ถูกต้อง');
  const changes: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(source)) {
    if (!editable.has(key)) {
      if (!legacy || !readonlyFields.has(key)) invalid(`ไม่อนุญาตให้แก้ไขฟิลด์ ${key}`);
      if (key === 'updatedAt') continue; // Old clients send their own clock; the server owns the stored value.
      if (key === 'id' ? normalizedId(value) !== normalizedId(existing.id) : !isDeepStrictEqual(value, existing[key])) invalid(`ไม่อนุญาตให้เปลี่ยนข้อมูลระบุตัวตน ${key}`);
      continue;
    }
    if (clearFields.includes(key)) invalid(`ไม่สามารถตั้งค่าและล้าง ${key} พร้อมกัน`);
    if (isDeepStrictEqual(value, existing[key])) continue;
    if (key === 'awardedAmount') {
      if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value > Number.MAX_SAFE_INTEGER) invalid('จำนวนเงินทุนไม่ถูกต้อง');
    } else if (key === 'finalRank') {
      if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 1) invalid('อันดับต้องเป็นจำนวนเต็มบวก');
    } else if (attachmentFields.includes(key as typeof attachmentFields[number])) {
      validateAttachment(value, key);
    } else {
      const limit = key === 'reviewerNotes' ? 5000 : requiredStrings[key] ?? optionalStringLimits[key] ?? 100;
      if (typeof value !== 'string' || value.length > limit || (Object.hasOwn(requiredStrings, key) && !value.trim())) invalid(`ข้อมูล ${key} ไม่ถูกต้อง`);
      const option = key === 'department' ? canonicalDepartment(value) : value;
      if (optionValues[key] && (value !== '' || key === 'status') && !optionValues[key].includes(option)) invalid(`ตัวเลือก ${key} ไม่ถูกต้อง`);
    }
    changes[key] = value;
  }
  const effective = { ...existing, ...changes };
  for (const key of clearFields) delete effective[key];
  if (attachmentFields.some(key => Object.hasOwn(changes, key))) {
    const total = attachmentFields.reduce((sum, key) => sum + validateAttachment(effective[key], key), 0);
    if (total > maxTotalAttachmentBytes) invalid('ขนาดไฟล์แนบรวมเกินกำหนด');
  }
  validatePayloadSize(effective, existing);
  return { changes, clearFields };
}


export function createApplicationUpdateService({ db, now }: { db: Firestore; now: () => string }) {
  const applications = db.collection('scholarship_applications');
  return {
    async update(actor: { uid: string; email: string }, input: unknown): Promise<Record<string, unknown>> {
      if (!plain(input)) invalid('รูปแบบการแก้ไขใบสมัครไม่ถูกต้อง');
      const id = plain(input.application) ? input.application.id : input.applicationId;
      if (typeof id !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(id)) invalid('เลขใบสมัครไม่ถูกต้อง');
      const counterpart = id.startsWith('FSS-') ? id.replace(/^FSS-/, 'APP-') : id.replace(/^APP-/, 'FSS-');
      const audit = db.collection('audit_logs').doc();
      return db.runTransaction(async transaction => {
        let ref = applications.doc(id);
        let snapshot = await transaction.get(ref);
        if (!snapshot.exists && counterpart !== id) {
          ref = applications.doc(counterpart);
          snapshot = await transaction.get(ref);
        }
        if (!snapshot.exists) throw new HttpsError('not-found', 'ไม่พบใบสมัครในฐานข้อมูล');
        const existing = snapshot.data()!;
        if (input.expectedStudentId !== undefined && (typeof input.expectedStudentId !== 'string' || input.expectedStudentId !== existing.studentId)) {
          throw new HttpsError('failed-precondition', 'รหัสนิสิตไม่ตรงกับใบสมัคร กรุณารีเฟรชแล้วตรวจสอบอีกครั้ง');
        }
        const parsed = parseApplicationUpdate(input, { ...existing, id: existing.id ?? ref.id });
        const updatedAt = now();
        const write: Record<string, unknown> = { ...parsed.changes, updatedAt };
        const application: Record<string, unknown> = { ...existing, ...parsed.changes, updatedAt };
        for (const key of parsed.clearFields) { write[key] = FieldValue.delete(); delete application[key]; }
        validatePayloadSize(application, existing);
        const publish = await preparePublicationWrite(db, transaction, ref.id, application);
        transaction.update(ref, write);
        publish();
        writeScholarshipAudit(transaction, audit, actor, { action: 'update_application', target: ref.id, details: { updatedFields: Object.keys(parsed.changes), clearedFields: parsed.clearFields } });
        return { ...application, id: application.id ?? ref.id };
      });
    },
  };
}
