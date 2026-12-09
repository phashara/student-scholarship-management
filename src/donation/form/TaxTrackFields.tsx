import React from 'react';
import type { DonationFormInput } from '../types';

type Props = {
  value: DonationFormInput;
  errors: Record<string, string>;
  disabled?: boolean;
  onChange: (patch: Partial<DonationFormInput>) => void;
};

const field =
  'mt-1 block w-full rounded-lg border border-[#C7C7CC] px-3 py-2 text-sm focus:border-[#007AFF] focus:outline-none disabled:bg-[#F2F2F7]';

const Row: React.FC<{ label: string; error?: string; required?: boolean; children: React.ReactNode }> = ({
  label, error, required, children,
}) => (
  <div>
    <label className="block text-sm font-medium text-[#1C1C1E]">
      {label} {required && <span className="text-[#FF3B30]">*</span>}
    </label>
    {children}
    {error && <p className="mt-1 text-sm text-[#FF3B30]">{error}</p>}
  </div>
);

/**
 * The receipt fields, shown only on the tax-deduction track.
 *
 * They are hidden rather than merely ignored on the other track because the
 * server refuses a submission that carries tax data without asking for a
 * receipt -- and because a donor who did not ask for one should never be
 * invited to type their taxpayer id at all.
 */
export const TaxTrackFields: React.FC<Props> = ({ value, errors, disabled, onChange }) => (
  <fieldset className="space-y-4 rounded-xl border border-[#E5E5EA] bg-[#FAFAFA] p-4">
    <legend className="px-1 text-sm font-semibold text-[#1C1C1E]">
      ข้อมูลสำหรับออกใบเสร็จรับเงิน
    </legend>
    <p className="text-xs text-[#6C6C70]">
      คณะไม่ได้เป็นผู้ออกใบเสร็จหรือใบกำกับภาษีเอง เจ้าหน้าที่จะทำบันทึกข้อความส่งกองคลัง
      และกองคลังเป็นผู้ออกเอกสารให้ ข้อมูลส่วนนี้จึงจำเป็นต่อการออกเอกสาร
    </p>

    <Row label="ประเภทผู้บริจาค" error={errors.entityType} required>
      <select
        className={field}
        disabled={disabled}
        value={value.entityType || ''}
        onChange={(e) => onChange({ entityType: e.target.value })}
      >
        <option value="">เลือกประเภท</option>
        <option value="individual">บุคคลธรรมดา</option>
        <option value="juristic">นิติบุคคล</option>
      </select>
    </Row>

    <Row label="ชื่อสำหรับออกใบเสร็จ" error={errors.taxReceiptName} required>
      <input
        className={field}
        disabled={disabled}
        maxLength={300}
        value={value.taxReceiptName || ''}
        onChange={(e) => onChange({ taxReceiptName: e.target.value })}
      />
    </Row>

    <Row label="เลขประจำตัวผู้เสียภาษี (13 หลัก)" error={errors.taxId} required>
      <input
        className={`${field} font-mono tracking-widest`}
        disabled={disabled}
        inputMode="numeric"
        maxLength={13}
        value={value.taxId || ''}
        onChange={(e) => onChange({ taxId: e.target.value.replace(/[^0-9]/g, '') })}
      />
    </Row>

    <Row label="ที่อยู่สำหรับรับเอกสาร" error={errors.receiptDeliveryAddress} required>
      <textarea
        className={field}
        disabled={disabled}
        rows={3}
        maxLength={1000}
        value={value.receiptDeliveryAddress || ''}
        onChange={(e) => onChange({ receiptDeliveryAddress: e.target.value })}
      />
    </Row>

    <Row label="หมายเลขโทรศัพท์สำหรับติดต่อเรื่องเอกสาร" error={errors.phone} required>
      <input
        className={field}
        disabled={disabled}
        inputMode="tel"
        maxLength={30}
        value={value.phone || ''}
        onChange={(e) => onChange({ phone: e.target.value })}
      />
    </Row>

    <Row label="ช่องทางรับเอกสาร" error={errors.deliveryPreference} required>
      <select
        className={field}
        disabled={disabled}
        value={value.deliveryPreference || ''}
        onChange={(e) => onChange({ deliveryPreference: e.target.value })}
      >
        <option value="">เลือกช่องทาง</option>
        <option value="postal">ส่งทางไปรษณีย์</option>
        <option value="pickup">มารับเองที่คณะ</option>
        <option value="email">ส่งทางอีเมล</option>
      </select>
    </Row>
  </fieldset>
);
