import React from 'react';
import { ReceiptText } from 'lucide-react';
import type { DonationFormInput } from '../types';

type Props = {
  value: DonationFormInput;
  errors: Record<string, string>;
  disabled?: boolean;
  /** True on the deduction track: adds the fields only the deduction needs. */
  showTaxFields?: boolean;
  onChange: (patch: Partial<DonationFormInput>) => void;
};

const field =
  'mt-1.5 block w-full rounded-xl border border-[#D1D5DB] bg-white px-3.5 py-2.5 text-sm text-[#1F2933] transition placeholder:text-[#9CA3AF] focus:border-[#1683B8] focus:ring-2 focus:ring-[#1683B8]/15 focus:outline-none disabled:bg-[#F5F7F9] disabled:text-[#9CA3AF]';

const Row: React.FC<{ label: string; error?: string; required?: boolean; children: React.ReactNode }> = ({
  label, error, required, children,
}) => (
  <div>
    <label className="block text-sm font-medium text-[#1C1C1E]">
      {label} {required && <span className="text-[#FF3B30]">*</span>}
    </label>
    {children}
    {error && <p className="mt-1 text-xs font-medium text-[#FF3B30]">{error}</p>}
  </div>
);

/**
 * The receipt fields.
 *
 * The faculty issues a receipt for every donation and posts it, so the name,
 * the address and the phone number are asked of every donor. Only the fields
 * the deduction itself needs are gated behind `showTaxFields`: a donor who did
 * not claim it should never be invited to type their taxpayer id, and the
 * server refuses one that arrives on that track anyway.
 */
export const TaxTrackFields: React.FC<Props> = ({ value, errors, disabled, showTaxFields, onChange }) => (
  <fieldset className="space-y-4 rounded-2xl border border-[#1683B8]/25 bg-[#EEF7FA]/60 p-4 sm:p-5">
    <legend className="inline-flex items-center gap-1.5 rounded-full bg-white px-3 py-1 font-['Prompt',sans-serif] text-xs font-semibold text-[#0B5D7A] shadow-xs ring-1 ring-[#1683B8]/20">
      <ReceiptText className="h-3.5 w-3.5 text-[#1683B8]" />
      <span>ข้อมูลสำหรับออกใบเสร็จรับเงิน</span>
    </legend>
    <p className="text-xs leading-relaxed text-[#6C6C70]">
      คณะสังคมศาสตร์ มหาวิทยาลัยนเรศวร ออกใบเสร็จรับเงินให้ผู้บริจาคทุกราย
      และจัดส่งตามที่อยู่ที่ท่านกรอกไว้ จึงจำเป็นต้องขอข้อมูลส่วนนี้
    </p>

    <div className="grid gap-4 sm:grid-cols-2">
      {showTaxFields && (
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
      )}

      <div className={showTaxFields ? '' : 'sm:col-span-2'}>
        <Row label="ชื่อสำหรับออกใบเสร็จ" error={errors.taxReceiptName} required>
          <input
            className={field}
            disabled={disabled}
            maxLength={300}
            placeholder="ระบุคำนำหน้า ชื่อ-นามสกุล หรือชื่อบริษัท"
            value={value.taxReceiptName || ''}
            onChange={(e) => onChange({ taxReceiptName: e.target.value })}
          />
        </Row>
      </div>
    </div>

    {showTaxFields && (
      <Row label="เลขประจำตัวผู้เสียภาษี (13 หลัก)" error={errors.taxId} required>
        <input
          className={`${field} font-mono tracking-widest`}
          disabled={disabled}
          inputMode="numeric"
          maxLength={13}
          placeholder="XXXXXXXXXXXXX"
          value={value.taxId || ''}
          onChange={(e) => onChange({ taxId: e.target.value.replace(/[^0-9]/g, '') })}
        />
      </Row>
    )}

    <Row label="ที่อยู่สำหรับรับเอกสาร" error={errors.receiptDeliveryAddress} required>
      <textarea
        className={field}
        disabled={disabled}
        rows={3}
        maxLength={1000}
        placeholder="บ้านเลขที่ หมู่ ถนน ตำบล อำเภอ จังหวัด รหัสไปรษณีย์"
        value={value.receiptDeliveryAddress || ''}
        onChange={(e) => onChange({ receiptDeliveryAddress: e.target.value })}
      />
    </Row>

    <div className="grid gap-4 sm:grid-cols-2">
      <Row label="หมายเลขโทรศัพท์สำหรับติดต่อเรื่องเอกสาร" error={errors.phone} required>
        <input
          className={field}
          disabled={disabled}
          inputMode="tel"
          maxLength={30}
          placeholder="08X-XXX-XXXX"
          value={value.phone || ''}
          onChange={(e) => onChange({ phone: e.target.value })}
        />
      </Row>

      {showTaxFields && (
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
      )}
    </div>
  </fieldset>
);
