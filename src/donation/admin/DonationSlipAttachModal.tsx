import React, { useState } from 'react';
import { Paperclip, ShieldAlert, X } from 'lucide-react';
import { attachSlip, type DonationRow } from '../adminService';
import { blobToBase64, resizeSlipImage } from '../utils/imageResize';

type Props = {
  donation: DonationRow;
  onClose: () => void;
  onSaved: () => void;
};

/**
 * Puts the donor's slip back on a donation that lost its image.
 *
 * The first donations recorded a slip path while the object was never written,
 * and the only ways out were both wrong: record the transfer a second time,
 * which doubles the fund, or keep a donation with no evidence behind it.
 *
 * The bytes go inline rather than through a signed upload URL. That is the
 * route proven to work here -- the signed upload was being refused for a
 * missing permission, silently, which is what lost the slips in the first
 * place -- and a staff member repairing one record does not need the donor
 * path's throughput.
 */
export const DonationSlipAttachModal: React.FC<Props> = ({ donation, onClose, onSaved }) => {
  const [file, setFile] = useState<File | null>(null);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save() {
    if (!file) { setError('กรุณาเลือกไฟล์ภาพสลิป'); return; }
    if (reason.trim() === '') { setError('กรุณาระบุเหตุผลที่แนบสลิปใหม่'); return; }
    setBusy(true);
    setError(null);
    try {
      const { blob } = await resizeSlipImage(file);
      await attachSlip({
        donationId: donation.id,
        slip: { bytesBase64: await blobToBase64(blob) },
        reason: reason.trim(),
      });
      onSaved();
      onClose();
    } catch (failure) {
      console.error('[donation] attaching the slip failed', failure);
      const err = failure as { code?: string; message?: string };
      setError([err?.message, err?.code].filter(Boolean).join(' · ') || 'แนบสลิปไม่สำเร็จ');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-auto bg-black/50 p-4 backdrop-blur-sm">
      <div role="dialog" aria-modal="true" className="relative my-8 w-full max-w-lg rounded-[28px] border border-black/[0.08] bg-white p-6 shadow-2xl">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-[#FF9500]/15 text-[#B25E00]">
              <Paperclip className="h-5 w-5" />
            </div>
            <div>
              <h2 className="font-['Prompt',sans-serif] text-base font-bold text-[#1C1C1E]">แนบสลิปเข้ารายการเดิม</h2>
              <p className="mt-0.5 font-mono text-xs text-[#6C6C70]">
                {donation.referenceCode} · {donation.donorDisplayName}
              </p>
            </div>
          </div>
          <button
            type="button"
            aria-label="ปิด"
            className="rounded-full p-2 text-[#8E8E93] transition hover:bg-black/5 hover:text-[#1C1C1E]"
            onClick={onClose}
            disabled={busy}
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mt-4 flex items-start gap-2.5 rounded-2xl border border-[#FF9500]/35 bg-[#FFF8EC] p-3.5 text-xs leading-relaxed text-[#8A4B00]">
          <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
          <p>
            ใช้เมื่อไฟล์สลิปของรายการนี้หายไปจากที่เก็บ
            ระบบจะบันทึกไฟล์ใหม่โดยไม่ลบของเดิม และบันทึกไว้ว่าใครแนบและเพราะอะไร
            <strong> อย่าสร้างรายการบริจาคใหม่เพื่อแนบสลิป</strong> เพราะยอดกองทุนจะถูกนับซ้ำ
          </p>
        </div>

        <label className="mt-4 block text-sm font-medium text-[#1C1C1E]">
          ไฟล์ภาพสลิป <span className="text-[#FF3B30]">*</span>
          <input
            type="file"
            accept="image/jpeg,image/png"
            disabled={busy}
            onChange={(e) => { setFile(e.target.files?.[0] ?? null); setError(null); }}
            className="mt-1.5 block w-full rounded-xl border border-[#D1D1D6] bg-white px-3 py-2 text-sm file:mr-3 file:rounded-lg file:border-0 file:bg-[#F2F2F7] file:px-3 file:py-1.5 file:text-xs file:font-semibold"
          />
        </label>

        <label className="mt-4 block text-sm font-medium text-[#1C1C1E]">
          เหตุผล <span className="text-[#FF3B30]">*</span>
          <input
            type="text"
            value={reason}
            disabled={busy}
            maxLength={500}
            placeholder="เช่น ขอสลิปจากผู้บริจาคใหม่ทางโทรศัพท์"
            onChange={(e) => setReason(e.target.value)}
            className="mt-1.5 block w-full rounded-xl border border-[#D1D1D6] px-3.5 py-2.5 text-sm focus:border-[#007AFF] focus:ring-2 focus:ring-[#007AFF]/15 focus:outline-none"
          />
        </label>

        {error && <p className="mt-3 text-sm font-medium text-[#FF3B30]">{error}</p>}

        <div className="mt-5 flex gap-2">
          <button
            type="button"
            onClick={save}
            disabled={busy}
            className="flex-1 rounded-2xl bg-[#007AFF] px-4 py-2.5 font-['Prompt',sans-serif] text-sm font-semibold text-white shadow-sm transition hover:bg-[#0066D6] disabled:opacity-50"
          >
            {busy ? 'กำลังแนบ...' : 'แนบสลิป'}
          </button>
          <button
            type="button"
            onClick={onClose}
            disabled={busy}
            className="rounded-2xl border border-[#D1D1D6] px-4 py-2.5 text-sm font-medium text-[#3C3C43] hover:bg-[#F2F2F7]"
          >
            ยกเลิก
          </button>
        </div>
      </div>
    </div>
  );
};

export default DonationSlipAttachModal;
