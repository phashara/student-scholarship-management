import React, { useMemo, useRef, useState } from 'react';
import type { DonationFormInput, PublicFundSummary, SubmitDonationResult } from '../types';
import { donationFormErrors } from '../formErrors';
import { fundQrUrl, submitDonation } from '../donationService';
import { SlipUploader } from './SlipUploader';
import { TaxTrackFields } from './TaxTrackFields';

type Props = {
  funds: PublicFundSummary[];
  academicYear: string;
  onDone: (result: SubmitDonationResult, input: DonationFormInput) => void;
};

const field =
  'mt-1 block w-full rounded-lg border border-[#C7C7CC] px-3 py-2 text-sm focus:border-[#007AFF] focus:outline-none disabled:bg-[#F2F2F7]';

const empty = (academicYear: string): DonationFormInput => ({
  fundId: '',
  academicYear,
  taxTrack: '',
  donorDisplayName: '',
  isAnonymousPublic: false,
  amount: '',
  transferDate: new Date().toLocaleDateString('en-CA'),
  transferTime: '',
  pdpaConsent: false,
});

const Row: React.FC<{ label: string; error?: string; required?: boolean; hint?: string; children: React.ReactNode }> = ({
  label, error, required, hint, children,
}) => (
  <div>
    <label className="block text-sm font-medium text-[#1C1C1E]">
      {label} {required && <span className="text-[#FF3B30]">*</span>}
    </label>
    {hint && <p className="mt-0.5 text-xs text-[#6C6C70]">{hint}</p>}
    {children}
    {error && <p className="mt-1 text-sm text-[#FF3B30]">{error}</p>}
  </div>
);

export const DonationForm: React.FC<Props> = ({ funds, academicYear, onDone }) => {
  const [value, setValue] = useState<DonationFormInput>(() => empty(academicYear));
  const [slip, setSlip] = useState<File | null>(null);
  const [touched, setTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const [pendingReference, setPendingReference] = useState<string | null>(null);
  const knownRecorded = useRef(false);
  const [needsStaffHelp, setNeedsStaffHelp] = useState(false);
  const pendingSubmission = useRef<{input: DonationFormInput; file: File} | null>(null);

  /**
   * Minted once and reused for every retry of the same gift.
   *
   * A fresh token per attempt would let a submit that actually succeeded but
   * timed out on the way back be recorded a second time. The server keys the
   * donation on this value, so retrying with the same one returns the first
   * reference code instead of creating another donation.
   */
  const submissionToken = useRef<string>(crypto.randomUUID());

  const errors = useMemo(() => donationFormErrors(value), [value]);
  const shown = touched ? errors : {};
  const chosenFund = funds.find((fund) => fund.id === value.fundId);

  const patch = (next: Partial<DonationFormInput>) => {
    setValue((current) => ({ ...current, ...next }));
    setFailure(null);
  };

  const onSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setTouched(true); setFailure(null);
    if (!pendingSubmission.current && Object.keys(errors).length > 0) {
      document.querySelector('[data-error="true"]')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }
    const selected = pendingSubmission.current?.file ?? slip;
    if (!selected) { setFailure('กรุณาแนบสลิปการโอนเงิน'); return; }
    const snapshot = pendingSubmission.current ?? {input: structuredClone(value), file: selected};
    setBusy(true);
    try {
      const result = await submitDonation(snapshot.input, snapshot.file, submissionToken.current);
      if (result.slipStored !== true) {
        pendingSubmission.current = snapshot; knownRecorded.current = true; setPendingReference(result.referenceCode);
        setFailure(`บันทึกรายการ ${result.referenceCode} แล้ว แต่ยังเก็บภาพสลิปไม่สำเร็จ กรุณาเก็บไฟล์นี้ไว้และกดลองบันทึกสลิปอีกครั้ง ระบบจะใช้รายการเดิมและไม่สร้างยอดบริจาคซ้ำ`);
        return;
      }
      onDone(result, snapshot.input);
    } catch (error) {
      const info = error as {code?: string; details?: {donationRecorded?: boolean; receiptConflict?: boolean; referenceCode?: string}};
      const definitiveRefusal = ['donation/invalid-slip','functions/invalid-argument','functions/already-exists','functions/failed-precondition','functions/not-found','functions/permission-denied','functions/unauthenticated'].includes(info.code || '');
      if (info.details?.donationRecorded) {
        knownRecorded.current = true; pendingSubmission.current = snapshot;
        setPendingReference(info.details.referenceCode || 'รายการเดิม');
        setNeedsStaffHelp(info.details.receiptConflict === true);
      } else if (definitiveRefusal && !knownRecorded.current) {
        pendingSubmission.current = null; setPendingReference(null);
      } else if (!pendingSubmission.current) {
        pendingSubmission.current = snapshot; setPendingReference('ยังไม่ได้รับเลขอ้างอิง');
      }
      setFailure((error as {message?: string})?.message || 'ยังยืนยันการบันทึกไม่ได้ กรุณาลองอีกครั้ง ระบบจะใช้รายการเดิม');
    } finally { setBusy(false); }
  };

  return (
    <form onSubmit={onSubmit} className="space-y-6" noValidate>
      <fieldset disabled={busy || !!pendingReference} className="space-y-6">
      <Row label="กองทุนที่ต้องการบริจาค" error={shown.fundId} required>
        <select
          className={field}
          disabled={busy}
          value={value.fundId}
          data-error={shown.fundId ? 'true' : undefined}
          onChange={(e) => patch({ fundId: e.target.value })}
        >
          <option value="">เลือกกองทุน</option>
          {funds.map((fund) => (
            <option key={fund.id} value={fund.id}>{fund.title}</option>
          ))}
        </select>
      </Row>

      {chosenFund && (
        <div className="rounded-xl bg-[#F2F2F7] p-4 text-sm">
          <p className="font-medium text-[#1C1C1E]">{chosenFund.title}</p>
          <p className="mt-1 text-[#3C3C43]">
            ยอดบริจาคสะสม {(chosenFund.totalRaisedAmount / 100).toLocaleString('th-TH')} บาท
            {chosenFund.targetAmount > 0
              && ` จากเป้าหมาย ${(chosenFund.targetAmount / 100).toLocaleString('th-TH')} บาท`}
          </p>
        </div>
      )}

      {/* Without this the donor is asked to attach a slip for a transfer they
          have no way to make. public_fund_assets is world-readable in
          storage.rules for exactly this: the donor has not signed in. */}
      {chosenFund?.receivingAccountDisplay && (
        <div className="rounded-xl border-2 border-[#007AFF] bg-[#F0F7FF] p-4 text-sm">
          <p className="font-semibold text-[#1C1C1E]">โอนเงินมาที่บัญชีนี้ แล้วแนบสลิปด้านล่าง</p>
          <dl className="mt-2 space-y-1 text-[#3C3C43]">
            <div className="flex gap-2">
              <dt className="w-24 shrink-0 text-[#6C6C70]">ธนาคาร</dt>
              <dd className="font-medium">{chosenFund.receivingAccountDisplay.bankName}</dd>
            </div>
            <div className="flex gap-2">
              <dt className="w-24 shrink-0 text-[#6C6C70]">ชื่อบัญชี</dt>
              <dd className="font-medium">{chosenFund.receivingAccountDisplay.accountName}</dd>
            </div>
            <div className="flex gap-2">
              <dt className="w-24 shrink-0 text-[#6C6C70]">เลขที่บัญชี</dt>
              <dd className="font-mono font-medium">
                {chosenFund.receivingAccountDisplay.accountNumber}
              </dd>
            </div>
          </dl>
          {chosenFund.receivingAccountDisplay.qrAssetPath && (
            <img
              src={fundQrUrl(chosenFund.receivingAccountDisplay.qrAssetPath)}
              alt={`QR พร้อมเพย์สำหรับ ${chosenFund.title}`}
              className="mt-3 h-48 w-48 rounded-lg border border-[#C7C7CC] bg-white object-contain p-1"
            />
          )}
        </div>
      )}

      <fieldset className="space-y-3">
        <legend className="text-sm font-medium text-[#1C1C1E]">
          ต้องการใช้สิทธิ์ลดหย่อนภาษีหรือไม่ <span className="text-[#FF3B30]">*</span>
        </legend>
        {[
          { key: 'tax_deduction', label: 'ต้องการ (ต้องกรอกเลขประจำตัวผู้เสียภาษีและที่อยู่)' },
          { key: 'no_tax_deduction', label: 'ไม่ต้องการ (คณะสังคมศาสตร์ มหาวิทยาลัยนเรศวร ออกใบเสร็จรับเงินให้ตามปกติ)' },
        ].map((option) => (
          <label key={option.key} className="flex items-start gap-2 text-sm">
            <input
              type="radio"
              name="taxTrack"
              className="mt-1"
              disabled={busy}
              checked={value.taxTrack === option.key}
              onChange={() => patch({ taxTrack: option.key as DonationFormInput['taxTrack'] })}
            />
            <span>{option.label}</span>
          </label>
        ))}
        {shown.taxTrack && <p className="text-sm text-[#FF3B30]" data-error="true">{shown.taxTrack}</p>}
      </fieldset>

      <Row label="ชื่อผู้บริจาค" error={shown.donorDisplayName} required>
        <input
          className={field}
          disabled={busy}
          maxLength={200}
          value={value.donorDisplayName}
          data-error={shown.donorDisplayName ? 'true' : undefined}
          onChange={(e) => patch({ donorDisplayName: e.target.value })}
        />
      </Row>

      <label className="flex items-start gap-2 text-sm">
        <input
          type="checkbox"
          className="mt-1"
          disabled={busy}
          checked={value.isAnonymousPublic}
          onChange={(e) => patch({ isAnonymousPublic: e.target.checked })}
        />
        <span>ไม่ประสงค์ออกนาม (หน้าสาธารณะแสดงเฉพาะยอดรวมของกองทุนอยู่แล้ว ไม่แสดงชื่อผู้บริจาค)</span>
      </label>

      <div className="grid gap-4 sm:grid-cols-3">
        <Row label="จำนวนเงิน (บาท)" error={shown.amount} required>
          <input
            className={field}
            disabled={busy}
            inputMode="decimal"
            value={value.amount}
            data-error={shown.amount ? 'true' : undefined}
            onChange={(e) => patch({ amount: e.target.value })}
          />
        </Row>
        <Row label="วันที่โอน" error={shown.transferDate} required>
          <input
            className={field}
            type="date"
            disabled={busy}
            max={new Date().toLocaleDateString('en-CA')}
            value={value.transferDate}
            onChange={(e) => patch({ transferDate: e.target.value })}
          />
        </Row>
        <Row label="เวลาที่โอน" error={shown.transferTime} required>
          <input
            className={field}
            type="time"
            disabled={busy}
            value={value.transferTime}
            onChange={(e) => patch({ transferTime: e.target.value })}
          />
        </Row>
      </div>

      <SlipUploader file={slip} onChange={setSlip} disabled={busy} />

      <div className="grid gap-4 sm:grid-cols-2">
        <Row label="อีเมล (ไม่บังคับ)" error={shown.donorEmail} hint="ใช้ติดต่อกลับหากข้อมูลไม่ครบ">
          <input
            className={field}
            disabled={busy}
            inputMode="email"
            maxLength={254}
            value={value.donorEmail || ''}
            onChange={(e) => patch({ donorEmail: e.target.value })}
          />
        </Row>
        <Row
          label={value.taxTrack === 'tax_deduction' ? 'หมายเลขโทรศัพท์' : 'หมายเลขโทรศัพท์ (ไม่บังคับ)'}
          error={shown.donorPhone}
          required={value.taxTrack === 'tax_deduction'}
        >
          <input
            className={field}
            disabled={busy}
            inputMode="tel"
            maxLength={30}
            value={value.donorPhone || ''}
            onChange={(e) => patch({ donorPhone: e.target.value })}
          />
        </Row>
      </div>

      <Row label="ข้อความอวยพรหรือระบุวัตถุประสงค์ (ไม่บังคับ)" error={shown.wishMessage}
        hint="ข้อความนี้ไม่ถูกเผยแพร่บนหน้าสาธารณะ เจ้าหน้าที่เห็นเท่านั้น">
        <textarea
          className={field}
          disabled={busy}
          rows={3}
          maxLength={1000}
          value={value.wishMessage || ''}
          onChange={(e) => patch({ wishMessage: e.target.value })}
        />
      </Row>

      {(value.taxTrack === 'tax_deduction' || value.taxTrack === 'no_tax_deduction') && (
        <TaxTrackFields
          value={value}
          errors={shown}
          disabled={busy}
          showTaxFields={value.taxTrack === 'tax_deduction'}
          onChange={patch}
        />
      )}

      <label className="flex items-start gap-2 text-sm">
        <input
          type="checkbox"
          className="mt-1"
          disabled={busy}
          checked={value.pdpaConsent}
          data-error={shown.pdpaConsent ? 'true' : undefined}
          onChange={(e) => patch({ pdpaConsent: e.target.checked })}
        />
        <span>
          ข้าพเจ้ายินยอมให้คณะสังคมศาสตร์จัดเก็บและใช้ข้อมูลส่วนบุคคลข้างต้นเพื่อบันทึกการบริจาค
          และดำเนินการเรื่องเอกสารกับกองคลังของมหาวิทยาลัย
        </span>
      </label>
      {shown.pdpaConsent && <p className="text-sm text-[#FF3B30]">{shown.pdpaConsent}</p>}

      <div className="rounded-xl border border-[#FFD60A] bg-[#FFFBEA] p-4 text-sm text-[#3C3C43]">
        <p className="font-medium text-[#1C1C1E]">โปรดอ่านก่อนกดบันทึก</p>
        <p className="mt-1">
          ระบบ<strong>ไม่ส่งอีเมล</strong>ยืนยันให้ หลังกดบันทึกจะมีใบขอบคุณพร้อมรหัสอ้างอิงแสดงบนหน้าจอ
          กรุณาพิมพ์หรือบันทึกไว้ก่อนปิดหน้านี้ เพราะไม่สามารถเปิดดูย้อนหลังได้
        </p>
      </div>

      </fieldset>

      {failure && (
        <div className="rounded-xl border border-[#FF3B30] bg-[#FFF5F5] p-4 text-sm text-[#C62828]">
          {failure}
        </div>
      )}

      <button
        type="submit"
        disabled={busy || needsStaffHelp}
        className="w-full rounded-xl bg-[#007AFF] px-4 py-3 text-base font-semibold text-white disabled:opacity-60"
      >
        {needsStaffHelp ? 'ติดต่อเจ้าหน้าที่เพื่อตรวจสอบรายการเดิม' : busy ? 'กำลังบันทึก...' : pendingReference ? 'ลองบันทึกสลิปอีกครั้ง' : 'บันทึกการบริจาค'}
      </button>
    </form>
  );
};
