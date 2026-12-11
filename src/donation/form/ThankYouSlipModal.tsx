import React, { useCallback, useRef, useState } from 'react';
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
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/40 p-4">
      <div role="dialog" aria-modal="true" aria-labelledby="thankyou-title"
        className="my-8 w-full max-w-xl rounded-2xl bg-white p-6 shadow-xl">
        <h2 id="thankyou-title" className="text-xl font-semibold text-[#1C1C1E]">
          ขอบคุณสำหรับการบริจาค
        </h2>
        <p className="mt-1 text-sm text-[#3C3C43]">
          คณะได้บันทึกการบริจาคของท่านเรียบร้อยแล้ว
        </p>

        <div className="mt-4 rounded-xl border-2 border-[#FF9500] bg-[#FFF8EC] p-4 text-sm text-[#3C3C43]">
          <p className="font-semibold text-[#1C1C1E]">กรุณาบันทึกหรือพิมพ์หน้านี้ไว้ก่อนปิด</p>
          <p className="mt-1">
            ระบบ<strong>ไม่ส่งอีเมล</strong>ยืนยันให้ และ<strong>ไม่มีหน้าค้นหาย้อนหลัง</strong>
            หากปิดหน้านี้ไปแล้วจะไม่สามารถเปิดดูรหัสอ้างอิงนี้ได้อีก
          </p>
        </div>

        <dl className="mt-4 divide-y divide-[#E5E5EA] rounded-xl border border-[#E5E5EA]">
          {rows.map(([label, value]) => (
            <div key={label} className="flex gap-3 px-4 py-2.5 text-sm">
              <dt className="w-40 shrink-0 text-[#6C6C70]">{label}</dt>
              <dd className={`font-medium text-[#1C1C1E] ${label === 'รหัสอ้างอิง' ? 'font-mono' : ''}`}>
                {value}
              </dd>
            </div>
          ))}
        </dl>

        <p className="mt-3 text-xs text-[#6C6C70]">
          เอกสารนี้ไม่ใช่ใบเสร็จรับเงินหรือใบกำกับภาษี หากท่านขอใบเสร็จเพื่อลดหย่อนภาษี
          เจ้าหน้าที่จะทำบันทึกข้อความส่งกองคลัง และกองคลังเป็นผู้ออกเอกสารให้ตามที่อยู่ที่ท่านแจ้งไว้
        </p>

        {printError && <p className="mt-3 text-sm text-[#FF3B30]">{printError}</p>}

        <div className="mt-6 flex flex-col gap-2 sm:flex-row">
          <button type="button" onClick={print}
            className="flex-1 rounded-xl bg-[#007AFF] px-4 py-3 text-base font-semibold text-white">
            พิมพ์ / บันทึกเป็น PDF
          </button>
          <button type="button" onClick={onClose}
            className="rounded-xl border border-[#C7C7CC] px-4 py-3 text-base font-medium text-[#1C1C1E]">
            ปิด
          </button>
        </div>
      </div>
    </div>
  );
};
