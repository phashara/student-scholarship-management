import type { Bucket } from '@google-cloud/storage';
import { HttpsError } from 'firebase-functions/v2/https';
import { sha256Hex } from './slip.js';

export function storageReadError(error: unknown): HttpsError {
  const code = (error as {code?: number | string})?.code;
  if (Number(code) === 404 || code === 'ENOENT') return new HttpsError('not-found', 'ไฟล์สลิปหายไปจากที่เก็บ กรุณาติดต่อผู้ดูแลระบบ');
  if ([401,403].includes(Number(code)) || code === 'PERMISSION_DENIED') return new HttpsError('permission-denied', 'ระบบไม่มีสิทธิ์อ่านไฟล์สลิป กรุณาติดต่อผู้ดูแลระบบ');
  console.error(`[donation] storage read failed code=${String(code || 'unknown')} reason=${String((error as Error)?.message || error).slice(0,300)}`);
  return new HttpsError('unavailable', 'ยังอ่านไฟล์สลิปไม่ได้ชั่วคราว กรุณาลองใหม่');
}

export function donationSlipResponse(receipt: {donationId: string; referenceCode: string; amountThaiText: string}, stored: boolean) {
  if (!stored) throw new HttpsError('unavailable', `บันทึกรายการ ${receipt.referenceCode} แล้ว แต่ยังเก็บสลิปไม่สำเร็จ กรุณาลองรายการเดิมอีกครั้ง`, {...receipt, slipStored:false, donationRecorded:true, slipPending:true});
  return {...receipt, slipStored:true};
}

export async function finalizeDonationSlip(input: {
  bucket: Bucket; storagePath: string; bytes: Buffer; contentType: string; stagingPath?: string;
  onStored: () => Promise<void>; onFailure: (message: string) => Promise<boolean | void>;
  log?: (message: string) => void;
}): Promise<boolean> {
  const log = input.log ?? console.error;
  try {
    const file = input.bucket.file(input.storagePath);
    try {
      // The runtime may create/read evidence, never replace or delete it.
      await file.save(input.bytes, {contentType: input.contentType, resumable: false, preconditionOpts: {ifGenerationMatch: 0}});
    } catch (error) {
      if (Number((error as {code?: number | string})?.code) !== 412) throw error;
      const [stored] = await file.download();
      if (sha256Hex(stored) !== sha256Hex(input.bytes)) throw new HttpsError('failed-precondition', 'ไฟล์สลิปเดิมไม่ตรงกัน กรุณาติดต่อเจ้าหน้าที่');
    }
    await input.onStored();
  } catch (error) {
    const message = String((error as Error)?.message || error);
    log(`[donation] slip save failed path=${input.storagePath} reason=${message}`);
    if (await input.onFailure(message) !== true) return false;
  }
  if (input.stagingPath) {
    await input.bucket.file(input.stagingPath).delete({ignoreNotFound: true}).catch(error => {
      log(`[donation] staging cleanup failed reason=${String((error as Error)?.message || error)}`);
    });
  }
  return true;
}
