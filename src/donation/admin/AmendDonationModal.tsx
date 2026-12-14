import React, { useEffect, useState } from 'react';
import { History, X } from 'lucide-react';
import {
  amendDonation, loadAmendments, satangToBaht,
  type Amendment, type DonationRow,
} from '../adminService';

type Props = { donation: DonationRow; onClose: () => void; onSaved: () => void };

/** Only what the server will accept (functions/src/donations/validation.ts).
 * Listing more here would produce a rejection the staff member cannot explain. */
const FIELDS: { key: string; label: string; kind: 'text' | 'amount' | 'date' | 'time' | 'select'; options?: [string, string][] }[] = [
  { key: 'amount', label: 'จำนวนเงิน (บาท)', kind: 'amount' },
  { key: 'transferDate', label: 'วันที่โอน', kind: 'date' },
  { key: 'transferTime', label: 'เวลาที่โอน', kind: 'time' },
  { key: 'donorDisplayName', label: 'ชื่อผู้บริจาค', kind: 'text' },
  { key: 'donorEmail', label: 'อีเมล', kind: 'text' },
  { key: 'donorPhone', label: 'โทรศัพท์', kind: 'text' },
  { key: 'staffNotes', label: 'บันทึกเจ้าหน้าที่', kind: 'text' },
  { key: 'taxReceiptName', label: 'ชื่อบนใบเสร็จ', kind: 'text' },
  { key: 'receiptDeliveryAddress', label: 'ที่อยู่รับเอกสาร', kind: 'text' },
  { key: 'phone', label: 'โทรศัพท์ (ใบเสร็จ)', kind: 'text' },
  { key: 'entityType', label: 'ประเภทผู้บริจาค', kind: 'select', options: [['individual', 'บุคคลธรรมดา'], ['juristic', 'นิติบุคคล']] },
  { key: 'deliveryPreference', label: 'ช่องทางรับเอกสาร', kind: 'select', options: [['postal', 'ไปรษณีย์'], ['pickup', 'รับเอง'], ['email', 'อีเมล']] },
];

const input =
  'mt-1.5 w-full rounded-xl border border-[#D1D1D6] bg-white px-3.5 py-2.5 text-sm text-[#1C1C1E] transition focus:border-[#007AFF] focus:ring-2 focus:ring-[#007AFF]/15 focus:outline-none disabled:bg-[#F2F2F7]';

export const AmendDonationModal: React.FC<Props> = ({ donation, onClose, onSaved }) => {
  const [field, setField] = useState('amount');
  const [value, setValue] = useState('');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [history, setHistory] = useState<Amendment[] | null>(null);

  useEffect(() => {
    let cancelled = false;
    // Through the callable: donation_amendments is read:if false, and reading
    // it is audited because the trail echoes the receipt fields (spec 13.1).
    loadAmendments({ donationId: donation.id })
      .then(({ data }) => { if (!cancelled) setHistory(data.amendments); })
      .catch(() => { if (!cancelled) setHistory([]); });
    return () => { cancelled = true; };
  }, [donation.id]);

  const chosen = FIELDS.find((f) => f.key === field)!;

  const save = async () => {
    setError(null);
    if (value.trim() === '') { setError('กรุณากรอกค่าใหม่'); return; }
    if (reason.trim() === '') { setError('ต้องระบุเหตุผลในการแก้ไข'); return; }
    setBusy(true);
    try {
      await amendDonation({ donationId: donation.id, patch: { [field]: value.trim() }, reason: reason.trim() });
      onSaved();
      onClose();
    } catch (e) {
      setError((e as { message?: string })?.message || 'แก้ไขไม่สำเร็จ');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/50 p-4 backdrop-blur-sm">
      <div role="dialog" aria-modal="true" className="relative my-8 w-full max-w-lg rounded-[28px] border border-black/[0.08] bg-white p-6 shadow-2xl">
        <button
          type="button"
          onClick={onClose}
          disabled={busy}
          aria-label="ปิด"
          className="absolute right-4 top-4 rounded-full p-2 text-[#8E8E93] transition hover:bg-black/5 hover:text-[#1C1C1E]"
        >
          <X className="h-5 w-5" />
        </button>

        <h3 className="pr-8 font-['Prompt',sans-serif] text-lg font-bold text-[#1C1C1E]">
          แก้ไขรายการ <span className="font-mono text-[#007AFF]">{donation.referenceCode}</span>
        </h3>
        <p className="mt-1 text-xs leading-relaxed text-[#6C6C70]">
          แก้ไขทุกครั้งถูกบันทึกไว้พร้อมค่าเดิม ค่าใหม่ เหตุผล และผู้แก้ไข
          ช่องทางภาษี กองทุน เลขผู้เสียภาษี และข้อมูลสลิป แก้ไม่ได้ ต้องให้ผู้บริจาคกรอกใหม่
        </p>

        <label className="mt-4 block text-sm font-medium text-[#1C1C1E]">ฟิลด์ที่ต้องการแก้</label>
        <select
          className={input}
          value={field}
          disabled={busy}
          onChange={(e) => { setField(e.target.value); setValue(''); }}
        >
          {FIELDS.map((f) => <option key={f.key} value={f.key}>{f.label}</option>)}
        </select>

        <label className="mt-3 block text-sm font-medium text-[#1C1C1E]">ค่าใหม่</label>
        {chosen.kind === 'select' ? (
          <select className={input} value={value} disabled={busy} onChange={(e) => setValue(e.target.value)}>
            <option value="">เลือก</option>
            {chosen.options?.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
        ) : (
          <input
            className={input}
            type={chosen.kind === 'date' ? 'date' : chosen.kind === 'time' ? 'time' : 'text'}
            inputMode={chosen.kind === 'amount' ? 'decimal' : undefined}
            value={value}
            disabled={busy}
            onChange={(e) => setValue(e.target.value)}
          />
        )}
        {field === 'amount' && (
          <p className="mt-1 text-xs text-[#6C6C70]">
            ยอดปัจจุบัน {satangToBaht(donation.amountSatang)} บาท
            {donation.isCountedInFundPool && ' — รายการนี้นับเข้ากองทุนแล้ว ยอดกองทุนจะถูกปรับตามส่วนต่าง'}
          </p>
        )}

        <label className="mt-3 block text-sm font-medium text-[#1C1C1E]">
          เหตุผล <span className="text-[#FF3B30]">*</span>
        </label>
        <textarea
          className={input}
          rows={2}
          value={reason}
          disabled={busy}
          maxLength={500}
          onChange={(e) => setReason(e.target.value)}
        />

        {error && <p className="mt-2 text-sm font-medium text-[#FF3B30]">{error}</p>}

        <div className="mt-5 flex gap-2">
          <button
            type="button"
            onClick={save}
            disabled={busy}
            className="flex-1 rounded-2xl bg-[#007AFF] px-4 py-2.5 font-['Prompt',sans-serif] text-sm font-semibold text-white shadow-sm transition hover:bg-[#0066D6] disabled:opacity-60"
          >
            {busy ? 'กำลังบันทึก...' : 'บันทึกการแก้ไข'}
          </button>
          <button
            type="button"
            onClick={onClose}
            disabled={busy}
            className="rounded-2xl border border-[#D1D1D6] px-4 py-2.5 text-sm font-medium text-[#3C3C43] hover:bg-[#F2F2F7]"
          >
            ปิด
          </button>
        </div>

        <div className="mt-6 border-t border-[#E5E5EA] pt-4">
          <h4 className="flex items-center gap-1.5 font-['Prompt',sans-serif] text-sm font-semibold text-[#1C1C1E]">
            <History className="h-4 w-4 text-[#6C6C70]" />
            <span>ประวัติการแก้ไข</span>
          </h4>
          {history === null ? (
            <p className="mt-2 text-xs text-[#6C6C70]">กำลังโหลด...</p>
          ) : history.length === 0 ? (
            <p className="mt-2 text-xs text-[#6C6C70]">ยังไม่มีการแก้ไข</p>
          ) : (
            <ul className="mt-2.5 space-y-2 text-xs">
              {history.map((item, index) => (
                <li key={index} className="rounded-xl bg-[#F2F2F7]/80 p-3">
                  <p className="font-semibold text-[#1C1C1E]">{item.fieldPath}</p>
                  <p className="mt-0.5 text-[#3C3C43]">
                    {String(item.oldValue ?? '—')} → {String(item.newValue ?? '—')}
                  </p>
                  <p className="mt-1 text-[11px] text-[#6C6C70]">
                    {item.reason} · {item.amendedByEmail || 'ไม่ทราบผู้แก้ไข'}
                    {item.amendedAt?.toDate && ` · ${item.amendedAt.toDate().toLocaleString('th-TH')}`}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
};
