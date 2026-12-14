import React, { useCallback, useRef, useState } from 'react';
import { AlertTriangle, CheckCircle2, Printer, X } from 'lucide-react';
import type { DonationFormInput, PublicFundSummary, SubmitDonationResult } from '../types';
import { waitForPrintReady } from '../utils/printHtml';
import { buildThankYouSlipHtml, thankYouSlipRows } from '../utils/thankYouSlip';

type Props = {
  result: SubmitDonationResult;
  fund: PublicFundSummary | undefined;
  /** Only for what the record does not carry: the fund and the academic year.
   * Every figure on the slip comes from `result`, so that an amended donation
   * cannot be contradicted by a form the donor never reloaded. */
  input: DonationFormInput;
  onClose: () => void;
};

const bahtFromSatang = (satang: number) =>
  `${(Number(satang || 0) / 100).toLocaleString('th-TH', { minimumFractionDigits: 2 })} บาท`;

/**
 * The only thing the donor gets back.
 *
 * There is no confirmation email and no way to look a donation up later, both
 * decided deliberately (spec 6.2). Spec section 4 counts a donor who walks away
 * with nothing as a failure of the whole feature, so this is not a toast: it is
 * a printable record, and it says plainly that nothing will arrive by email.
 *
 * The taxpayer id and the receipt address are deliberately absent. This sheet
 * is meant to be printed and carried around, and the figures on it are all the
 * donor needs to prove the gift.
 */
export const ThankYouSlipModal: React.FC<Props> = ({ result, fund, input, onClose }) => {
  const [printError, setPrintError] = useState<string | null>(null);
  const frame = useRef<HTMLIFrameElement | null>(null);

  const slipData = {
    referenceCode: result.referenceCode,
    fundTitle: fund?.title || input.fundId,
    donorDisplayName: result.donorDisplayName,
    amountBahtText: bahtFromSatang(result.amountSatang),
    amountThaiText: result.amountThaiText,
    transferDate: result.transferDate,
    transferTime: result.transferTime,
    academicYear: input.academicYear,
    printedAt: new Date().toLocaleString('th-TH'),
  };
  const rows = thankYouSlipRows(slipData);

  const print = useCallback(async () => {
    setPrintError(null);
    const html = buildThankYouSlipHtml({ ...slipData, printedAt: new Date().toLocaleString('th-TH') });

    // A fresh hidden iframe rather than window.open: a popup blocker silently
    // eats the latter, and the donor would be left with no way to keep this.
    const iframe = document.createElement('iframe');
    iframe.setAttribute('aria-hidden', 'true');
    iframe.style.position = 'fixed';
    iframe.style.right = '100%';
    iframe.style.width = '210mm';
    iframe.style.height = '297mm';
    document.body.appendChild(iframe);
    frame.current = iframe;

    try {
      const doc = iframe.contentDocument;
      if (!doc) throw new Error('no document');
      doc.open();
      doc.write(html);
      doc.close();
      await waitForPrintReady(doc);
      iframe.contentWindow?.focus();
      iframe.contentWindow?.print();
    } catch {
      setPrintError('เปิดหน้าต่างพิมพ์ไม่สำเร็จ กรุณาบันทึกภาพหน้าจอนี้ไว้แทน');
    } finally {
      // Left in the DOM briefly: removing it immediately cancels the print
      // dialog in Safari.
      window.setTimeout(() => {
        iframe.remove();
        if (frame.current === iframe) frame.current = null;
      }, 60_000);
    }
  }, [slipData]);

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/50 p-4 backdrop-blur-sm">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="thankyou-title"
        className="relative my-8 w-full max-w-xl rounded-[28px] border border-black/[0.08] bg-white p-6 shadow-2xl sm:p-7"
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="ปิดหน้าต่าง"
          className="absolute right-4 top-4 rounded-full p-2 text-[#8E8E93] transition hover:bg-black/5 hover:text-[#1C1C1E]"
        >
          <X className="h-5 w-5" />
        </button>

        <div className="flex items-center gap-3 pr-8">
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-[#34C759]/15 text-[#248A3D]">
            <CheckCircle2 className="h-6 w-6" />
          </div>
          <div>
            <h2 id="thankyou-title" className="font-['Prompt',sans-serif] text-xl font-bold text-[#1C1C1E]">
              ขอบคุณสำหรับการบริจาค
            </h2>
            <p className="mt-0.5 text-sm text-[#3C3C43]">
              คณะได้บันทึกการบริจาคของท่านเรียบร้อยแล้ว
            </p>
          </div>
        </div>

        <div className="mt-5 flex items-start gap-3 rounded-2xl border border-[#FF9500]/50 bg-[#FFF8EC] p-4 text-sm text-[#3C3C43]">
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-[#B25E00]" />
          <div>
            <p className="font-semibold text-[#1C1C1E]">กรุณาบันทึกหรือพิมพ์หน้านี้ไว้ก่อนปิด</p>
            <p className="mt-1 text-xs leading-relaxed">
              ระบบ<strong>ไม่ส่งอีเมล</strong>ยืนยันให้ และ<strong>ไม่มีหน้าค้นหาย้อนหลัง</strong>
              หากปิดหน้านี้ไปแล้วจะไม่สามารถเปิดดูรหัสอ้างอิงนี้ได้อีก
            </p>
          </div>
        </div>

        <dl className="mt-4 divide-y divide-[#E5E5EA] overflow-hidden rounded-2xl border border-[#E5E5EA] bg-[#FAFAFA]">
          {rows.map(([label, value]) => (
            <div key={label} className="flex flex-col gap-0.5 px-4 py-3 text-sm sm:flex-row sm:gap-3">
              <dt className="w-40 shrink-0 text-xs text-[#6C6C70] sm:text-sm">{label}</dt>
              <dd className={`font-medium text-[#1C1C1E] ${label === 'รหัสอ้างอิง' ? 'font-mono font-bold text-[#007AFF]' : ''}`}>
                {value}
              </dd>
            </div>
          ))}
        </dl>

        <p className="mt-3 text-xs leading-relaxed text-[#6C6C70]">
          เอกสารนี้ไม่ใช่ใบเสร็จรับเงินหรือใบกำกับภาษี หากท่านขอใบเสร็จเพื่อลดหย่อนภาษี
          เจ้าหน้าที่จะทำบันทึกข้อความส่งกองคลัง และกองคลังเป็นผู้ออกเอกสารให้ตามที่อยู่ที่ท่านแจ้งไว้
        </p>

        {printError && <p className="mt-3 text-sm font-medium text-[#FF3B30]">{printError}</p>}

        <div className="mt-6 flex flex-col gap-2.5 sm:flex-row">
          <button
            type="button"
            onClick={print}
            className="inline-flex flex-1 items-center justify-center gap-2 rounded-2xl bg-[#007AFF] px-4 py-3 font-['Prompt',sans-serif] text-sm font-semibold text-white shadow-sm shadow-[#007AFF]/25 transition hover:bg-[#0066D6]"
          >
            <Printer className="h-4 w-4" />
            <span>พิมพ์ / บันทึกเป็น PDF</span>
          </button>
          <button
            type="button"
            onClick={onClose}
            className="rounded-2xl border border-[#D1D1D6] px-5 py-3 text-sm font-medium text-[#1C1C1E] transition hover:bg-[#F2F2F7]"
          >
            ปิด
          </button>
        </div>
      </div>
    </div>
  );
};
