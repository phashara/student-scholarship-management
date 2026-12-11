import React, {useRef, useState} from 'react';
import {ClearApplicationsPreview} from '../types';
interface Props {
  academicYear: string;
  onPreview: (academicYear: string) => Promise<ClearApplicationsPreview>;
  onConfirm: (preview: ClearApplicationsPreview, confirmation: string) => Promise<void>;
  onClose: () => void;
}
export function ClearApplicationsModal({academicYear,onPreview,onConfirm,onClose}: Props) {
  const [year,setYear]=useState(academicYear);
  const [preview,setPreview]=useState<ClearApplicationsPreview|null>(null);
  const [confirmation,setConfirmation]=useState('');
  const [busy,setBusy]=useState(false);
  const saving=useRef(false);
  const [error,setError]=useState<string|null>(null);
  const run=async(action:()=>Promise<void>)=>{
    if(saving.current)return; saving.current=true;setBusy(true);setError(null);
    try{await action()}catch(error){setError(error instanceof Error?error.message:'ดำเนินการไม่สำเร็จ กรุณาลองอีกครั้ง')}
    finally{saving.current=false;setBusy(false)}
  };
  const inspect=()=>run(async()=>{setPreview(null);setConfirmation('');setPreview(await onPreview(year))});
  const submit=(event:React.FormEvent)=>{event.preventDefault();if(!preview||confirmation!==preview.confirmation)return;return run(async()=>{await onConfirm(preview,confirmation);onClose()})};
  return <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
    <form onSubmit={submit} className="w-full max-w-lg rounded-3xl bg-white p-6 space-y-4" aria-label="ล้างใบสมัครตามปีการศึกษา">
      <h3 className="text-lg font-bold">ล้างใบสมัครตามปีการศึกษา</h3>
      <p className="text-sm text-gray-600">ตรวจสอบจำนวนจากฐานข้อมูลก่อนยืนยัน การลบมีผลถาวรต่อรายการที่ตรวจนับไว้</p>
      <label className="block text-sm">ปีการศึกษา<input aria-label="ปีการศึกษาที่ล้าง" value={year} disabled={busy} onChange={event=>{setYear(event.target.value);setPreview(null);setConfirmation('')}} className="block w-full rounded-xl border p-2" /></label>
      <button type="button" onClick={inspect} disabled={busy||!/^\d{4,10}$/.test(year)} className="rounded-xl border px-4 py-2 disabled:opacity-50">ตรวจสอบจำนวนก่อนลบ</button>
      {preview&&<div className="bg-red-50 p-3 rounded-xl space-y-2 text-sm">
        <p>ปี {preview.academicYear} จำนวน {preview.count} รายการ ใบสมัครที่เพิ่มหลังตรวจนับจะไม่รวมในรายการนี้</p>
        <label className="block">พิมพ์ข้อความ <strong>{preview.confirmation}</strong><input aria-label="ข้อความยืนยันการลบ" value={confirmation} disabled={busy} onChange={event=>setConfirmation(event.target.value)} className="block w-full rounded-xl border bg-white p-2" /></label>
      </div>}
      {error&&<p role="alert" className="text-sm text-red-700">{error}</p>}
      {busy&&<p role="status" className="text-sm">กำลังดำเนินการกับระบบ...</p>}
      <div className="flex justify-end gap-2"><button type="button" onClick={onClose} disabled={busy} className="rounded-xl px-4 py-2">ยกเลิก</button><button type="submit" disabled={busy||!preview||confirmation!==preview.confirmation} className="rounded-xl bg-red-600 px-4 py-2 text-white disabled:opacity-40">ยืนยันลบเฉพาะรายการที่ตรวจนับ</button></div>
    </form>
  </div>;
}
