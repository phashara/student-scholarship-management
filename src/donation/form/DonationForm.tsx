import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Building2,
  Check,
  Copy,
  FileCheck2,
  FileText,
  Landmark,
  Loader2,
  Phone,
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
  onOpenTaxPoster?: () => void;
  onDone: (result: SubmitDonationResult, input: DonationFormInput) => void;
};

const QUICK_AMOUNTS = ['500', '1000', '2000', '5000', '10000'];

const field =
  'mt-1.5 block w-full rounded-xl border border-[#D1D5DB] bg-white px-3.5 py-2.5 text-sm text-[#1F2933] transition placeholder:text-[#9CA3AF] focus:border-[#1683B8] focus:ring-2 focus:ring-[#1683B8]/15 focus:outline-none disabled:bg-[#F5F7F9] disabled:text-[#9CA3AF]';

const empty = (academicYear: string, defaultFundId: string): DonationFormInput => ({
  fundId: defaultFundId,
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
    <label className="block text-sm font-medium text-[#1F2933]">
      {label} {required && <span className="text-[#DC2626]">*</span>}
    </label>
    {children}
    {hint && <p className="mt-1 text-xs text-[#6B7280]">{hint}</p>}
    {error && <p className="mt-1 text-xs font-medium text-[#DC2626]">{error}</p>}
  </div>
);

export const DonationForm: React.FC<Props> = ({ funds, academicYear, onOpenTaxPoster, onDone }) => {
  const [value, setValue] = useState<DonationFormInput>(() =>
    empty(academicYear, funds.length === 1 ? funds[0].id : ''),
  );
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
    <form
      onSubmit={onSubmit}
      noValidate
      className="grid items-start gap-6 lg:grid-cols-[380px_minmax(0,1fr)]"
    >
      {/* LEFT STICKY COLUMN — Step 1: Fund & Bank Transfer Account */}
      <aside className="space-y-4 lg:sticky lg:top-20">
        <div className="overflow-hidden rounded-[24px] border border-[#E5E7EB] bg-white shadow-sm">
          <div className="border-b border-[#E5E7EB] bg-[#EEF7FA] px-5 py-4">
            <div className="flex items-center gap-2.5">
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#1683B8] font-['Prompt',sans-serif] text-xs font-bold text-white">
                1
              </span>
              <div>
                <h2 className="font-['Prompt',sans-serif] text-base font-bold text-[#0B5D7A]">
                  โอนเงินเข้าบัญชีกองทุน
                </h2>
                <p className="text-[11px] text-[#4B5563]">เลือกกองทุนและโอนผ่านแอปธนาคาร</p>
              </div>
            </div>
          </div>

          <div className="space-y-4 p-5">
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

            {/* Bank Account Transfer Box (Hero focus — no empty QR placeholder) */}
            {chosenFund?.receivingAccountDisplay ? (
              <div className="rounded-2xl border-2 border-[#1683B8]/35 bg-gradient-to-br from-[#EEF7FA] to-white p-4">
                <div className="flex items-center gap-2 text-xs font-bold text-[#0B5D7A]">
                  <Landmark className="h-4 w-4 text-[#1683B8]" />
                  <span>โอนเงินมาที่บัญชีนี้ แล้วแนบสลิปด้านขวา</span>
                </div>

                <div className="mt-3 space-y-2.5 text-sm">
                  <div>
                    <p className="text-[11px] text-[#6B7280]">ธนาคาร</p>
                    <p className="font-semibold text-[#1F2933]">{chosenFund.receivingAccountDisplay.bankName}</p>
                  </div>
                  <div>
                    <p className="text-[11px] text-[#6B7280]">ชื่อบัญชี</p>
                    <p className="font-semibold text-[#1F2933]">{chosenFund.receivingAccountDisplay.accountName}</p>
                  </div>
                  <div className="rounded-xl border border-[#1683B8]/20 bg-white p-3">
                    <p className="text-[11px] text-[#6B7280]">เลขที่บัญชี</p>
                    <p className="mt-0.5 font-mono text-lg font-bold tracking-wider text-[#0B5D7A]">
                      {chosenFund.receivingAccountDisplay.accountNumber}
                    </p>
                    <button
                      type="button"
                      onClick={() => copyAccountNumber(chosenFund.receivingAccountDisplay!.accountNumber)}
                      className="mt-2.5 inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-[#1683B8] px-3 py-2 text-xs font-semibold text-white transition hover:bg-[#0B5D7A]"
                    >
                      {copiedAccount ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                      <span>{copiedAccount ? 'คัดลอกเลขบัญชีแล้ว' : 'คัดลอกเลขที่บัญชี'}</span>
                    </button>
                  </div>
                </div>

                {/* Only render QR image if an admin explicitly uploaded one for this fund */}
                {chosenFund.receivingAccountDisplay.qrAssetPath && (
                  <div className="mt-3 flex flex-col items-center rounded-xl border border-[#E5E7EB] bg-white p-3">
                    <img
                      src={fundQrUrl(chosenFund.receivingAccountDisplay.qrAssetPath)}
                      alt={`QR พร้อมเพย์สำหรับ ${chosenFund.title}`}
                      className="h-44 w-44 rounded-lg object-contain"
                    />
                  </div>
                )}
              </div>
            ) : chosenFund ? (
              <div className="rounded-2xl border border-[#E5E7EB] bg-[#F5F7F9] p-4 text-xs text-[#4B5563]">
                <p className="flex items-center gap-1.5 font-semibold text-[#1F2933]">
                  <Building2 className="h-4 w-4 text-[#1683B8]" />
                  <span>{chosenFund.title}</span>
                </p>
                <p className="mt-1">กรุณาติดต่อเจ้าหน้าที่คณะ (โทร. 055-961999) เพื่อสอบถามเลขที่บัญชีของกองทุนนี้</p>
              </div>
            ) : null}

            {chosenFund && (
              <div className="rounded-2xl bg-[#F5F7F9] p-3.5 text-xs">
                <div className="flex items-center justify-between text-[#4B5563]">
                  <span>ยอดบริจาคสะสมของกองทุนนี้</span>
                  {chosenFund.targetAmount > 0 && (
                    <span className="font-bold tabular-nums text-[#1683B8]">{fundProgress}%</span>
                  )}
                </div>
                <p className="mt-1 font-['Prompt',sans-serif] text-base font-bold tabular-nums text-[#1F2933]">
                  {(chosenFund.totalRaisedAmount / 100).toLocaleString('th-TH')} บาท
                  {chosenFund.targetAmount > 0 && (
                    <span className="text-xs font-normal text-[#6B7280]">
                      {' '}/ {(chosenFund.targetAmount / 100).toLocaleString('th-TH')} บาท
                    </span>
                  )}
                </p>
                {chosenFund.targetAmount > 0 && (
                  <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-[#E5E7EB]">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-[#0B5D7A] to-[#1683B8] transition-all duration-500"
                      style={{ width: `${fundProgress}%` }}
                    />
                  </div>
                )}
              </div>
            )}

            {/* Receipt & Tax Deduction Assurance Box + Poster CTA */}
            <div className="rounded-2xl border border-[#1683B8]/25 bg-[#EEF7FA]/80 p-4 text-xs leading-relaxed text-[#0B5D7A]">
              <div className="flex items-center justify-between gap-2">
                <p className="flex items-center gap-1.5 font-['Prompt',sans-serif] font-bold">
                  <ShieldCheck className="h-4 w-4 shrink-0 text-[#1683B8]" />
                  <span>ลดหย่อนภาษีได้ 2 เท่า</span>
                </p>
                <span className="rounded-full bg-[#1683B8] px-2 py-0.5 font-['Prompt',sans-serif] text-[10px] font-bold text-white">
                  2x
                </span>
              </div>
              <p className="mt-1.5 text-[#374151]">
                คณะสังคมศาสตร์ มหาวิทยาลัยนเรศวร ออกใบเสร็จรับเงินและจัดส่งทางไปรษณีย์ให้ผู้บริจาคทุกราย
              </p>
              {onOpenTaxPoster && (
                <button
                  type="button"
                  onClick={onOpenTaxPoster}
                  className="mt-3 inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-[#1683B8]/30 bg-white px-3 py-2 text-xs font-semibold text-[#0B5D7A] transition hover:bg-[#F5F7F9]"
                >
                  <FileText className="h-3.5 w-3.5 text-[#1683B8]" />
                  <span>ดูโปสเตอร์สิทธิ์ลดหย่อนภาษี</span>
                </button>
              )}
            </div>
          </div>
        </div>
      </aside>

      {/* RIGHT MAIN COLUMN — Step 2: Donor Notification & Slip Form (All fields preserved 100%) */}
      <div className="overflow-hidden rounded-[24px] border border-[#E5E7EB] bg-white shadow-sm">
        <div className="border-b border-[#E5E7EB] bg-[#F5F7F9]/70 px-5 py-4 sm:px-7">
          <div className="flex items-center gap-2.5">
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#0B5D7A] font-['Prompt',sans-serif] text-xs font-bold text-white">
              2
            </span>
            <div>
              <h2 className="font-['Prompt',sans-serif] text-base font-bold text-[#1F2933] sm:text-lg">
                แจ้งข้อมูลการบริจาคและแนบสลิป
              </h2>
              <p className="text-xs text-[#6B7280]">ใช้เวลาไม่ถึง 1 นาที · ช่องที่มีเครื่องหมาย * จำเป็นต้องกรอก</p>
            </div>
          </div>
        </div>

        <div className="divide-y divide-[#E5E7EB] px-5 sm:px-7">
          {/* Subsection 2.1: Tax deduction track */}
          <div className="py-6">
            <fieldset className="space-y-3">
              <legend className="font-['Prompt',sans-serif] text-sm font-semibold text-[#1F2933]">
                ต้องการใช้สิทธิ์ลดหย่อนภาษีหรือไม่ <span className="text-[#DC2626]">*</span>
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
                          ? 'border-[#1683B8] bg-[#EEF7FA] ring-2 ring-[#1683B8]/15'
                          : 'border-[#E5E7EB] bg-[#F9FAFB] hover:border-[#1683B8]/40'
                      }`}
                    >
                      <input
                        type="radio"
                        name="taxTrack"
                        className="mt-1 h-4 w-4 accent-[#1683B8]"
                        disabled={busy}
                        checked={selected}
                        onChange={() => patch({ taxTrack: option.key as DonationFormInput['taxTrack'] })}
                      />
                      <div>
                        <p className="font-['Prompt',sans-serif] font-semibold text-[#1F2933]">{option.title}</p>
                        <p className="mt-0.5 text-xs leading-relaxed text-[#4B5563]">{option.label}</p>
                      </div>
                    </label>
                  );
                })}
              </div>
              {shown.taxTrack && (
                <p className="text-xs font-medium text-[#DC2626]" data-error="true">
                  {shown.taxTrack}
                </p>
              )}
            </fieldset>
          </div>

          {/* Subsection 2.2: Transfer details & slip */}
          <div className="space-y-4 py-6">
            <h3 className="font-['Prompt',sans-serif] text-sm font-semibold text-[#0B5D7A]">
              ข้อมูลการโอนเงินและสลิป
            </h3>

            <div>
              <p className="text-xs font-medium text-[#6B7280]">เลือกจำนวนเงินด่วน (บาท)</p>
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
                          ? 'border-[#1683B8] bg-[#1683B8] text-white shadow-xs'
                          : 'border-[#D1D5DB] bg-white text-[#374151] hover:border-[#1683B8] hover:text-[#1683B8]'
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
                  className={`${field} font-semibold tabular-nums`}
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
          </div>

          {/* Subsection 2.3: Donor info & receipt fields */}
          <div className="space-y-4 py-6">
            <h3 className="font-['Prompt',sans-serif] text-sm font-semibold text-[#0B5D7A]">
              ข้อมูลผู้บริจาคและเอกสารใบเสร็จ
            </h3>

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

            <label className="flex cursor-pointer items-start gap-2.5 rounded-xl bg-[#F5F7F9] p-3 text-xs text-[#4B5563]">
              <input
                type="checkbox"
                className="mt-0.5 h-4 w-4 accent-[#1683B8]"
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
          </div>

          {/* Subsection 2.4: PDPA Consent & Submit */}
          <div className="space-y-4 py-6">
            <label className="flex cursor-pointer items-start gap-3 rounded-2xl border border-[#E5E7EB] bg-[#F9FAFB] p-4 text-sm text-[#374151]">
              <input
                type="checkbox"
                className="mt-1 h-4 w-4 shrink-0 accent-[#1683B8]"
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
            {shown.pdpaConsent && <p className="text-xs font-medium text-[#DC2626]">{shown.pdpaConsent}</p>}

            <div className="flex items-start gap-3 rounded-2xl border border-[#E87524]/30 bg-[#FFF7ED] p-4 text-sm text-[#4B5563]">
              <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-[#E87524]" />
              <div>
                <p className="font-semibold text-[#1F2933]">โปรดอ่านก่อนกดบันทึก</p>
                <p className="mt-1 text-xs leading-relaxed">
                  หลังกดบันทึกจะมีหลักฐานการแจ้งบริจาคพร้อมรหัสอ้างอิงและ <strong>QR Code</strong> แสดงบนหน้าจอ
                  กรุณาบันทึกภาพหรือพิมพ์เก็บไว้เพื่อสแกนเปิดดูหลักฐานการแจ้งบริจาคและตรวจสอบสถานะได้ตลอดเวลา
                  (ระบบไม่ส่งอีเมลยืนยัน)
                </p>
              </div>
            </div>

            {failure && (
              <div className="rounded-2xl border border-[#DC2626]/30 bg-[#FEF2F2] p-4 text-sm font-medium text-[#B91C1C]">
                {failure}
              </div>
            )}

            <button
              type="submit"
              disabled={busy}
              className="inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-[#1683B8] px-5 py-3.5 font-['Prompt',sans-serif] text-base font-semibold text-white shadow-md shadow-[#1683B8]/25 transition hover:bg-[#0B5D7A] active:scale-[0.99] disabled:opacity-60"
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

            <p className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1 text-xs text-[#6B7280]">
              <span className="inline-flex items-center gap-1">
                <ShieldCheck className="h-3.5 w-3.5 text-[#1683B8]" />
                ข้อมูลและสลิปถูกจัดเก็บอย่างปลอดภัยสำหรับเจ้าหน้าที่คณะเท่านั้น
              </span>
              <span className="inline-flex items-center gap-1">
                <Phone className="h-3.5 w-3.5 text-[#0B5D7A]" />
                สอบถามเพิ่มเติม: 055-961999
              </span>
            </p>
          </div>
        </div>
      </div>
    </form>
  );
};
