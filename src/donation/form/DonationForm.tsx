import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Building2,
  Check,
  Copy,
  FileCheck2,
  Loader2,
  QrCode,
  ShieldCheck,
} from 'lucide-react';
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

const QUICK_AMOUNTS = ['500', '1000', '2000', '5000', '10000'];

const field =
  'mt-1.5 block w-full rounded-xl border border-[#D1D1D6] bg-white px-3.5 py-2.5 text-sm text-[#1C1C1E] transition placeholder:text-[#AEAEB2] focus:border-[#007AFF] focus:ring-2 focus:ring-[#007AFF]/15 focus:outline-none disabled:bg-[#F2F2F7] disabled:text-[#8E8E93]';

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

const SectionCard: React.FC<{
  step: number;
  title: string;
  subtitle?: string;
  children: React.ReactNode;
}> = ({ step, title, subtitle, children }) => (
  <section className="rounded-[24px] border border-black/[0.06] bg-white p-5 shadow-sm sm:p-6">
    <div className="mb-4 flex items-start gap-3">
      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#007AFF] font-['Prompt',sans-serif] text-xs font-bold text-white">
        {step}
      </span>
      <div>
        <h2 className="font-['Prompt',sans-serif] text-base font-semibold text-[#1C1C1E]">{title}</h2>
        {subtitle && <p className="mt-0.5 text-xs text-[#6C6C70]">{subtitle}</p>}
      </div>
    </div>
    <div className="space-y-4">{children}</div>
  </section>
);

const Row: React.FC<{ label: string; error?: string; required?: boolean; hint?: string; children: React.ReactNode }> = ({
  label, error, required, hint, children,
}) => (
  <div>
    <label className="block text-sm font-medium text-[#1C1C1E]">
      {label} {required && <span className="text-[#FF3B30]">*</span>}
    </label>
    {hint && <p className="mt-0.5 text-xs text-[#6C6C70]">{hint}</p>}
    {children}
    {error && <p className="mt-1 text-xs font-medium text-[#FF3B30]">{error}</p>}
  </div>
);

export const DonationForm: React.FC<Props> = ({ funds, academicYear, onDone }) => {
  const [value, setValue] = useState<DonationFormInput>(() => empty(academicYear));
  const [slip, setSlip] = useState<File | null>(null);
  const [touched, setTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const [copiedAccount, setCopiedAccount] = useState(false);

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

  const copyAccountNumber = async (accountNumber: string) => {
    try {
      await navigator.clipboard.writeText(accountNumber.replace(/\s+/g, ''));
      setCopiedAccount(true);
      window.setTimeout(() => setCopiedAccount(false), 2000);
    } catch {
      // Fallback: account number remains visible and selectable.
    }
  };

  const onSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setTouched(true);
    setFailure(null);
    if (Object.keys(errors).length > 0) {
      document.querySelector('[data-error="true"]')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }
    if (!slip) {
      setFailure('กรุณาแนบสลิปการโอนเงิน');
      return;
    }
    setBusy(true);
    try {
      const result = await submitDonation(value, slip, submissionToken.current);
      onDone(result, value);
    } catch (error) {
      // Kept on screen with the form intact: the donor's typing is the one
      // thing that cannot be recovered, and the token above makes a retry safe.
      setFailure(
        (error as { message?: string })?.message
          || 'บันทึกการบริจาคไม่สำเร็จ กรุณาลองกดบันทึกอีกครั้ง',
      );
    } finally {
      setBusy(false);
    }
  };

  const fundProgress = chosenFund && chosenFund.targetAmount > 0
    ? Math.min(100, Math.round((chosenFund.totalRaisedAmount / chosenFund.targetAmount) * 100))
    : 0;

  return (
    <form onSubmit={onSubmit} className="space-y-5" noValidate>
      {/* Step 1: Fund selection & transfer account */}
      <SectionCard
        step={1}
        title="เลือกกองทุนและช่องทางโอนเงิน"
        subtitle="เลือกกองทุนที่ประสงค์สนับสนุนเพื่อแสดงเลขที่บัญชีและ QR พร้อมเพย์"
      >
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
          <div className="rounded-2xl bg-[#F2F2F7]/80 p-4 text-sm">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <p className="font-['Prompt',sans-serif] font-semibold text-[#1C1C1E]">{chosenFund.title}</p>
              {chosenFund.targetAmount > 0 && (
                <span className="rounded-full bg-[#007AFF]/10 px-2.5 py-0.5 text-xs font-semibold tabular-nums text-[#007AFF]">
                  {fundProgress}% ของเป้าหมาย
                </span>
              )}
            </div>
            <p className="mt-1 text-xs text-[#3C3C43] tabular-nums">
              ยอดบริจาคสะสม{' '}
              <strong className="font-semibold text-[#1C1C1E]">
                {(chosenFund.totalRaisedAmount / 100).toLocaleString('th-TH')} บาท
              </strong>
              {chosenFund.targetAmount > 0
                && ` จากเป้าหมาย ${(chosenFund.targetAmount / 100).toLocaleString('th-TH')} บาท`}
              {chosenFund.confirmedDonorCount > 0
                && ` · ${chosenFund.confirmedDonorCount.toLocaleString('th-TH')} รายการ`}
            </p>
            {chosenFund.targetAmount > 0 && (
              <div className="mt-2.5 h-2 w-full overflow-hidden rounded-full bg-black/[0.08]">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-[#007AFF] to-[#5856D6] transition-all duration-500"
                  style={{ width: `${fundProgress}%` }}
                />
              </div>
            )}
          </div>
        )}

        {/* Without this the donor is asked to attach a slip for a transfer they
            have no way to make. public_fund_assets is world-readable in
            storage.rules for exactly this: the donor has not signed in. */}
        {chosenFund?.receivingAccountDisplay && (
          <div className="rounded-2xl border border-[#007AFF]/30 bg-gradient-to-br from-[#F0F7FF] to-[#F7F9FF] p-5 text-sm">
            <div className="flex items-center gap-2 font-['Prompt',sans-serif] font-semibold text-[#0055B3]">
              <Building2 className="h-4 w-4" />
              <span>โอนเงินมาที่บัญชีนี้ แล้วแนบสลิปด้านล่าง</span>
            </div>

            <div className="mt-4 flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
              <dl className="flex-1 space-y-2.5 text-[#3C3C43]">
                <div className="flex flex-col sm:flex-row sm:gap-2">
                  <dt className="w-24 shrink-0 text-xs text-[#6C6C70]">ธนาคาร</dt>
                  <dd className="font-semibold text-[#1C1C1E]">{chosenFund.receivingAccountDisplay.bankName}</dd>
                </div>
                <div className="flex flex-col sm:flex-row sm:gap-2">
                  <dt className="w-24 shrink-0 text-xs text-[#6C6C70]">ชื่อบัญชี</dt>
                  <dd className="font-semibold text-[#1C1C1E]">{chosenFund.receivingAccountDisplay.accountName}</dd>
                </div>
                <div className="flex flex-col sm:flex-row sm:items-center sm:gap-2">
                  <dt className="w-24 shrink-0 text-xs text-[#6C6C70]">เลขที่บัญชี</dt>
                  <dd className="flex flex-wrap items-center gap-2">
                    <span className="rounded-lg bg-white px-2.5 py-1 font-mono text-base font-bold tracking-wider text-[#1C1C1E] shadow-xs">
                      {chosenFund.receivingAccountDisplay.accountNumber}
                    </span>
                    <button
                      type="button"
                      onClick={() => copyAccountNumber(chosenFund.receivingAccountDisplay!.accountNumber)}
                      className="inline-flex items-center gap-1 rounded-lg bg-[#007AFF] px-2.5 py-1.5 text-xs font-semibold text-white transition hover:bg-[#0066D6]"
                    >
                      {copiedAccount ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                      <span>{copiedAccount ? 'คัดลอกแล้ว' : 'คัดลอกเลขบัญชี'}</span>
                    </button>
                  </dd>
                </div>
              </dl>

              {chosenFund.receivingAccountDisplay.qrAssetPath && (
                <div className="flex flex-col items-center rounded-2xl border border-black/[0.08] bg-white p-3 shadow-xs">
                  <img
                    src={fundQrUrl(chosenFund.receivingAccountDisplay.qrAssetPath)}
                    alt={`QR พร้อมเพย์สำหรับ ${chosenFund.title}`}
                    className="h-44 w-44 rounded-lg object-contain"
                  />
                  <span className="mt-1.5 inline-flex items-center gap-1 text-[11px] font-medium text-[#6C6C70]">
                    <QrCode className="h-3 w-3 text-[#007AFF]" />
                    สแกนผ่านแอปธนาคาร
                  </span>
                </div>
              )}
            </div>
          </div>
        )}
      </SectionCard>

      {/* Step 2: Tax deduction track */}
      <SectionCard
        step={2}
        title="สิทธิ์ลดหย่อนภาษี"
        subtitle="คณะสังคมศาสตร์ มหาวิทยาลัยนเรศวร ออกใบเสร็จรับเงินและจัดส่งให้ผู้บริจาคทุกราย"
      >
        <fieldset className="space-y-3">
          <legend className="text-sm font-medium text-[#1C1C1E]">
            ต้องการใช้สิทธิ์ลดหย่อนภาษีหรือไม่ <span className="text-[#FF3B30]">*</span>
          </legend>
          <div className="grid gap-3 sm:grid-cols-2">
            {[
              {
                key: 'tax_deduction',
                title: 'ต้องการลดหย่อนภาษี',
                label: 'ต้องการ (ต้องกรอกเลขประจำตัวผู้เสียภาษีและที่อยู่)',
              },
              {
                key: 'no_tax_deduction',
                title: 'ไม่ใช้สิทธิ์ลดหย่อนภาษี',
                label: 'ไม่ต้องการ (คณะสังคมศาสตร์ มหาวิทยาลัยนเรศวร ออกใบเสร็จรับเงินให้ตามปกติ)',
              },
            ].map((option) => {
              const selected = value.taxTrack === option.key;
              return (
                <label
                  key={option.key}
                  className={`flex cursor-pointer items-start gap-3 rounded-2xl border p-4 text-sm transition ${
                    selected
                      ? 'border-[#007AFF] bg-[#F0F7FF] ring-2 ring-[#007AFF]/15'
                      : 'border-[#E5E5EA] bg-[#FAFAFA] hover:border-[#C7C7CC]'
                  }`}
                >
                  <input
                    type="radio"
                    name="taxTrack"
                    className="mt-1 h-4 w-4 accent-[#007AFF]"
                    disabled={busy}
                    checked={selected}
                    onChange={() => patch({ taxTrack: option.key as DonationFormInput['taxTrack'] })}
                  />
                  <div>
                    <p className="font-['Prompt',sans-serif] font-semibold text-[#1C1C1E]">{option.title}</p>
                    <p className="mt-0.5 text-xs leading-relaxed text-[#6C6C70]">{option.label}</p>
                  </div>
                </label>
              );
            })}
          </div>
          {shown.taxTrack && (
            <p className="text-xs font-medium text-[#FF3B30]" data-error="true">
              {shown.taxTrack}
            </p>
          )}
        </fieldset>
      </SectionCard>

      {/* Step 3: Transfer details & slip */}
      <SectionCard
        step={3}
        title="รายละเอียดการโอนเงินและสลิป"
        subtitle="กรอกยอดเงิน วันเวลาให้ตรงตามสลิปการโอนเงิน"
      >
        <div>
          <p className="text-xs font-medium text-[#6C6C70]">เลือกจำนวนเงินด่วน (บาท)</p>
          <div className="mt-2 flex flex-wrap gap-2">
            {QUICK_AMOUNTS.map((preset) => {
              const active = value.amount.replace(/,/g, '').trim() === preset;
              return (
                <button
                  key={preset}
                  type="button"
                  disabled={busy}
                  onClick={() => patch({ amount: preset })}
                  className={`rounded-full border px-3.5 py-1.5 text-xs font-semibold tabular-nums transition ${
                    active
                      ? 'border-[#007AFF] bg-[#007AFF] text-white shadow-xs'
                      : 'border-[#D1D1D6] bg-white text-[#3C3C43] hover:border-[#007AFF] hover:text-[#007AFF]'
                  }`}
                >
                  ฿{Number(preset).toLocaleString('th-TH')}
                </button>
              );
            })}
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-3">
          <Row label="จำนวนเงิน (บาท)" error={shown.amount} required>
            <input
              className={`${field} tabular-nums font-medium`}
              disabled={busy}
              inputMode="decimal"
              placeholder="เช่น 1000"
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
      </SectionCard>

      {/* Step 4: Donor info & receipt fields */}
      <SectionCard
        step={4}
        title="ข้อมูลผู้บริจาคและเอกสารใบเสร็จ"
        subtitle="ข้อมูลส่วนนี้ใช้สำหรับบันทึกการบริจาคและจัดส่งใบเสร็จรับเงินเท่านั้น"
      >
        <Row label="ชื่อผู้บริจาค" error={shown.donorDisplayName} required>
          <input
            className={field}
            disabled={busy}
            maxLength={200}
            placeholder="ชื่อ-นามสกุล หรือชื่อหน่วยงาน"
            value={value.donorDisplayName}
            data-error={shown.donorDisplayName ? 'true' : undefined}
            onChange={(e) => patch({ donorDisplayName: e.target.value })}
          />
        </Row>

        <label className="flex cursor-pointer items-start gap-2.5 rounded-xl bg-[#F2F2F7]/70 p-3 text-xs text-[#3C3C43]">
          <input
            type="checkbox"
            className="mt-0.5 h-4 w-4 accent-[#007AFF]"
            disabled={busy}
            checked={value.isAnonymousPublic}
            onChange={(e) => patch({ isAnonymousPublic: e.target.checked })}
          />
          <span>ไม่ประสงค์ออกนาม (หน้าสาธารณะแสดงเฉพาะยอดรวมของกองทุนอยู่แล้ว ไม่แสดงชื่อผู้บริจาค)</span>
        </label>

        <div className="grid gap-4 sm:grid-cols-2">
          <Row label="อีเมล (ไม่บังคับ)" error={shown.donorEmail} hint="ใช้ติดต่อกลับหากข้อมูลไม่ครบ">
            <input
              className={field}
              disabled={busy}
              inputMode="email"
              maxLength={254}
              placeholder="name@example.com"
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
              placeholder="08X-XXX-XXXX"
              value={value.donorPhone || ''}
              onChange={(e) => patch({ donorPhone: e.target.value })}
            />
          </Row>
        </div>

        <Row
          label="ข้อความอวยพรหรือระบุวัตถุประสงค์ (ไม่บังคับ)"
          error={shown.wishMessage}
          hint="ข้อความนี้ไม่ถูกเผยแพร่บนหน้าสาธารณะ เจ้าหน้าที่เห็นเท่านั้น"
        >
          <textarea
            className={field}
            disabled={busy}
            rows={3}
            maxLength={1000}
            placeholder="ฝากข้อความให้กำลังใจนิสิตหรือระบุหมายเหตุเพิ่มเติม..."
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
      </SectionCard>

      {/* Step 5: PDPA Consent & Submit */}
      <SectionCard step={5} title="ยืนยันและบันทึกการบริจาค">
        <label className="flex cursor-pointer items-start gap-3 rounded-2xl border border-[#E5E5EA] bg-[#FAFAFA] p-4 text-sm text-[#3C3C43]">
          <input
            type="checkbox"
            className="mt-1 h-4 w-4 shrink-0 accent-[#007AFF]"
            disabled={busy}
            checked={value.pdpaConsent}
            data-error={shown.pdpaConsent ? 'true' : undefined}
            onChange={(e) => patch({ pdpaConsent: e.target.checked })}
          />
          <span className="leading-relaxed">
            ข้าพเจ้ายินยอมให้คณะสังคมศาสตร์จัดเก็บและใช้ข้อมูลส่วนบุคคลข้างต้นเพื่อบันทึกการบริจาค
            และดำเนินการเรื่องเอกสารกับกองคลังของมหาวิทยาลัย
          </span>
        </label>
        {shown.pdpaConsent && <p className="text-xs font-medium text-[#FF3B30]">{shown.pdpaConsent}</p>}

        <div className="flex items-start gap-3 rounded-2xl border border-[#FFD60A] bg-[#FFFBEA] p-4 text-sm text-[#3C3C43]">
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-[#B25E00]" />
          <div>
            <p className="font-semibold text-[#1C1C1E]">โปรดอ่านก่อนกดบันทึก</p>
            <p className="mt-1 text-xs leading-relaxed">
              หลังกดบันทึกจะมีใบขอบคุณพร้อมรหัสอ้างอิงและ <strong>QR Code</strong> แสดงบนหน้าจอ
              กรุณาบันทึกภาพหรือพิมพ์เก็บไว้เพื่อสแกนเปิดดูใบขอบคุณและตรวจสอบสถานะได้ตลอดเวลา
              (ระบบไม่ส่งอีเมลยืนยัน)
            </p>
          </div>
        </div>

        {failure && (
          <div className="rounded-2xl border border-[#FF3B30]/40 bg-[#FFF5F5] p-4 text-sm font-medium text-[#C62828]">
            {failure}
          </div>
        )}

        <button
          type="submit"
          disabled={busy}
          className="inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-[#007AFF] px-5 py-3.5 font-['Prompt',sans-serif] text-base font-semibold text-white shadow-md shadow-[#007AFF]/25 transition hover:bg-[#0066D6] active:scale-[0.99] disabled:opacity-60"
        >
          {busy ? (
            <>
              <Loader2 className="h-5 w-5 animate-spin" />
              <span>กำลังบันทึก...</span>
            </>
          ) : (
            <>
              <FileCheck2 className="h-5 w-5" />
              <span>บันทึกการบริจาค</span>
            </>
          )}
        </button>

        <p className="flex items-center justify-center gap-1.5 text-[11px] text-[#8E8E93]">
          <ShieldCheck className="h-3.5 w-3.5 text-[#34C759]" />
          <span>ข้อมูลส่วนบุคคลและสลิปการโอนเงินถูกจัดเก็บอย่างปลอดภัยสำหรับเจ้าหน้าที่คณะเท่านั้น</span>
        </p>
      </SectionCard>
    </form>
  );
};
