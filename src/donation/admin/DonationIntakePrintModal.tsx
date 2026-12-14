import React, { useCallback, useEffect, useRef, useState } from 'react';
import QRCode from 'qrcode';
import { AlertTriangle, Printer, RefreshCw, ShieldCheck, X } from 'lucide-react';
import { loadSlipImage, loadTaxDetails, type DonationRow } from '../adminService';
import { waitForPrintReady } from '../utils/printHtml';
import { buildIntakeFormHtml, intakeFormFileName } from './intakeForm';

type Props = {
  donation: DonationRow;
  fundTitle: string;
  printHeaderOrgName: string;
  academicYear: string;
  actorEmail: string;
  onClose: () => void;
};

/**
 * The A4 form staff print and staple to the memo. The faculty issues the
 * receipt itself and posts it, so this sheet plus the donor's slip is what the
 * person writing the receipt works from.
 *
 * Receipt details are fetched with purpose 'print', which is recorded
 * server-side: paper leaves the building, and the audit trail is the only
 * record of who put the taxpayer id on it.
 */
export const DonationIntakePrintModal: React.FC<Props> = ({
  donation, fundTitle, printHeaderOrgName, academicYear, actorEmail, onClose,
}) => {
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [error, setError] = useState<string | null>(null);
  const [html, setHtml] = useState<string | null>(null);
  const [slipMissing, setSlipMissing] = useState(false);
  /** The reason the slip fetch failed, shown on screen. The first production
   *  failure left nothing to diagnose from: the error was discarded here and
   *  the server log showed the callable was never reached, so neither side
   *  knew what the browser had actually refused to do. */
  const [slipError, setSlipError] = useState<string | null>(null);
  const frame = useRef<HTMLIFrameElement | null>(null);

  useEffect(() => {
    let cancelled = false;

    (async () => {
      const makeQr = async (id: string, token?: string): Promise<string | null> => {
        if (!token || typeof window === 'undefined') return null;
        const url = `${window.location.origin}${window.location.pathname}#slip/${encodeURIComponent(id)}/${encodeURIComponent(token)}`;
        return QRCode.toDataURL(url, {
          width: 160,
          margin: 1,
          errorCorrectionLevel: 'M',
          color: { dark: '#1C1C1E', light: '#FFFFFF' },
        }).catch(() => null);
      };

      try {
        const [{ data }, qrDataUrl] = await Promise.all([
          loadTaxDetails({ donationId: donation.id, purpose: 'print' }),
          makeQr(donation.id, donation.receiptLookupToken),
        ]);

        let slipDataUrl: string | null = null;
        try {
          // Through the callable, not the bucket: a browser download of a
          // private object needs a rule someone has to set by hand in a
          // console, and this path also records who looked at the image,
          // which a bucket read never did.
          const { data: slip } = await loadSlipImage({ donationId: donation.id });
          slipDataUrl = `data:${slip.contentType || 'image/jpeg'};base64,${slip.base64}`;
        } catch (slipFailure) {
          // Still not fatal: the form is worth printing with a labelled blank
          // where the slip would go, so staff can attach a copy by hand.
          const err = slipFailure as { code?: string; message?: string };
          console.error('[donation] slip image fetch failed', slipFailure);
          if (!cancelled) {
            setSlipMissing(true);
            setSlipError([err?.code, err?.message].filter(Boolean).join(' · ') || String(slipFailure));
          }
        }

        if (cancelled) return;
        setHtml(buildIntakeFormHtml({
          referenceCode: donation.referenceCode,
          fundTitle,
          printHeaderOrgName,
          academicYear,
          donorDisplayName: donation.donorDisplayName,
          donorEmail: donation.donorEmail,
          donorPhone: donation.donorPhone,
          amountSatang: donation.amountSatang,
          amountThaiText: donation.amountThaiText,
          transferDate: donation.transferDate,
          transferTime: donation.transferTime,
          taxTrack: donation.taxTrack,
          entityType: data.taxDetails?.entityType,
          taxReceiptName: data.taxDetails?.taxReceiptName,
          taxId: data.taxDetails?.taxId,
          receiptDeliveryAddress: data.taxDetails?.receiptDeliveryAddress,
          phone: data.taxDetails?.phone,
          deliveryPreference: data.taxDetails?.deliveryPreference,
          wishMessage: donation.wishMessage,
          slipDataUrl,
          qrDataUrl,
          printedAt: new Date().toLocaleString('th-TH'),
          printedByEmail: actorEmail,
        }));
        setState('ready');
      } catch (e) {
        if (cancelled) return;
        setError((e as { message?: string })?.message || 'เตรียมแบบฟอร์มไม่สำเร็จ');
        setState('error');
      }
    })();

    return () => { cancelled = true; };
  }, [donation, fundTitle, printHeaderOrgName, academicYear, actorEmail]);

  /**
   * Drops the iframe from the previous print, if any.
   *
   * It holds a data: URL of the slip and the taxpayer id in its document, so
   * each extra copy keeps that in memory until the page is left. Printing
   * twice -- a jam, a wrong tray -- used to leave the first one behind.
   */
  const releasePreviousFrame = useCallback(() => {
    frame.current?.remove();
    frame.current = null;
  }, []);

  useEffect(() => releasePreviousFrame, [releasePreviousFrame]);

  const print = useCallback(async () => {
    if (!html) return;
    releasePreviousFrame();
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
      doc.open(); doc.write(html); doc.close();
      await waitForPrintReady(doc);
      iframe.contentWindow?.focus();
      iframe.contentWindow?.print();
    } catch {
      setError('เปิดหน้าต่างพิมพ์ไม่สำเร็จ');
    }
  }, [html, releasePreviousFrame]);

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/50 p-4 backdrop-blur-sm">
      <div role="dialog" aria-modal="true" className="relative my-8 w-full max-w-3xl rounded-[28px] border border-black/[0.08] bg-white p-6 shadow-2xl">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h3 className="font-['Prompt',sans-serif] text-lg font-bold text-[#1C1C1E]">
              แบบฟอร์มรับบริจาค <span className="font-mono text-[#007AFF]">{donation.referenceCode}</span>
            </h3>
            <p className="mt-1 text-xs text-[#6C6C70]">
              บันทึกเป็น PDF ชื่อ <span className="font-mono">{intakeFormFileName(donation.referenceCode, donation.donorDisplayName)}</span>
              {' '}แล้วแนบไปกับบันทึกข้อความถึงกองคลัง
            </p>
          </div>
          <button
            type="button"
            aria-label="ปิด"
            className="rounded-full p-2 text-[#8E8E93] transition hover:bg-black/5 hover:text-[#1C1C1E]"
            onClick={onClose}
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {state === 'loading' && (
          <div className="mt-6 flex items-center justify-center gap-2.5 rounded-2xl bg-[#F2F2F7]/70 py-10 text-sm text-[#6C6C70]">
            <RefreshCw className="h-4 w-4 animate-spin text-[#007AFF]" />
            <span>กำลังเตรียมแบบฟอร์ม...</span>
          </div>
        )}
        {state === 'error' && (
          <p className="mt-4 rounded-2xl border border-[#FF3B30]/30 bg-[#FFF5F5] p-4 text-sm font-medium text-[#C62828]">
            {error}
          </p>
        )}

        {slipMissing && (
          <div className="mt-4 flex items-start gap-3 rounded-2xl border border-[#FF9500]/50 bg-[#FFF8EC] p-4 text-sm">
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-[#B25E00]" />
            <div>
              <p className="text-[#3C3C43]">
                ดึงภาพสลิปไม่สำเร็จ แบบฟอร์มจะพิมพ์โดยเว้นช่องสลิปไว้
                กรุณาแนบสำเนาสลิปด้วยตนเอง หรือตรวจสอบกับผู้บริจาคว่าแนบสลิปสำเร็จหรือไม่
              </p>
              {donation.slipStorageError && (
                <span className="mt-2 block break-words text-xs text-[#C2410C]">
                  ระบบบันทึกไฟล์สลิปลงที่เก็บถาวรไม่สำเร็จตอนที่ผู้บริจาคส่งเข้ามา
                  จึงไม่มีไฟล์ให้ดึง ต้องขอสลิปใหม่จากผู้บริจาค
                  <span className="mt-1 block break-words font-mono">
                    {donation.slipStorageError}
                  </span>
                </span>
              )}
              {slipError && (
                <span className="mt-2 block break-words font-mono text-xs text-[#6C6C70]">
                  สาเหตุ: {slipError}
                </span>
              )}
            </div>
          </div>
        )}

        {state === 'ready' && html && (
          <>
            <div className="mt-4 flex items-center gap-2 rounded-xl bg-[#F2F2F7]/80 px-3.5 py-2.5 text-xs text-[#3C3C43]">
              <ShieldCheck className="h-4 w-4 shrink-0 text-[#248A3D]" />
              <span>แบบฟอร์มนี้มีข้อมูลสำหรับออกใบเสร็จ การเปิดเพื่อพิมพ์ครั้งนี้ถูกบันทึกไว้ในระบบแล้ว</span>
            </div>
            <iframe
              title="ตัวอย่างแบบฟอร์ม"
              srcDoc={html}
              className="mt-3 h-[520px] w-full rounded-2xl border border-[#E5E5EA] bg-white shadow-inner"
            />
            {error && <p className="mt-2 text-sm font-medium text-[#FF3B30]">{error}</p>}
            <div className="mt-4 flex flex-col gap-2 sm:flex-row">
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
                className="rounded-2xl border border-[#D1D1D6] px-5 py-3 text-sm font-medium text-[#3C3C43] hover:bg-[#F2F2F7]"
              >
                ปิด
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
};

export default DonationIntakePrintModal;
