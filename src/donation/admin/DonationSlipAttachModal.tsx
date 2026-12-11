import React, { useState } from 'react';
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
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-auto bg-black/40 p-4">
      <div className="w-full max-w-lg rounded-2xl bg-white p-5">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold">แนบสลิปเข้ารายการเดิม</h2>
            <p className="mt-1 text-xs text-[#6C6C70]">
              {donation.referenceCode} · {donation.donorDisplayName}
            </p>
          </div>
          <button type="button" className="text-[#007AFF]" onClick={onClose} disabled={busy}>ปิด</button>
        </div>

        <p className="mt-3 rounded-xl bg-[#FFF4E5] p-3 text-xs text-[#8A4B00]">
          ใช้เมื่อไฟล์สลิปของรายการนี้หายไปจากที่เก็บ
          ระบบจะบันทึกไฟล์ใหม่โดยไม่ลบของเดิม และบันทึกไว้ว่าใครแนบและเพราะอะไร
          <strong> อย่าสร้างรายการบริจาคใหม่เพื่อแนบสลิป</strong> เพราะยอดกองทุนจะถูกนับซ้ำ
        </p>

        <label className="mt-4 block text-sm">
          ไฟล์ภาพสลิป <span className="text-[#FF3B30]">*</span>
          <input
            type="file"
            accept="image/jpeg,image/png"
            disabled={busy}
            onChange={(e) => { setFile(e.target.files?.[0] ?? null); setError(null); }}
            className="mt-1 block w-full text-sm"
          />
        </label>

        <label className="mt-4 block text-sm">
          เหตุผล <span className="text-[#FF3B30]">*</span>
          <input
            type="text"
            value={reason}
            disabled={busy}
            maxLength={500}
            placeholder="เช่น ขอสลิปจากผู้บริจาคใหม่ทางโทรศัพท์"
            onChange={(e) => setReason(e.target.value)}
            className="mt-1 block w-full rounded-xl border border-[#C7C7CC] px-3 py-2 text-sm"
          />
        </label>

        {error && <p className="mt-3 text-sm text-[#FF3B30]">{error}</p>}

        <button
          type="button"
          onClick={save}
          disabled={busy}
          className="mt-5 w-full rounded-xl bg-[#007AFF] px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
        >
          {busy ? 'กำลังแนบ...' : 'แนบสลิป'}
        </button>
      </div>
    </div>
  );
};

export default DonationSlipAttachModal;
