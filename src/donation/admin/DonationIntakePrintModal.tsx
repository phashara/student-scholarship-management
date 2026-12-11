import React, { useCallback, useEffect, useRef, useState } from 'react';
import { loadSlipImage, loadTaxDetails, satangToBaht, type DonationRow } from '../adminService';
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
  const [slipErrorCode, setSlipErrorCode] = useState<string | null>(null);
  const frame = useRef<HTMLIFrameElement | null>(null);

  useEffect(() => {
    let cancelled = false;
    setState('loading'); setError(null); setHtml(null); setSlipMissing(false); setSlipError(null); setSlipErrorCode(null);

    (async () => {
      try {
        const { data } = await loadTaxDetails({ donationId: donation.id, purpose: 'print' });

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
            setSlipMissing(true); setSlipErrorCode(err?.code || null);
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

    return () => { cancelled = true; frame.current?.remove(); frame.current = null; };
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
      if (frame.current !== iframe || !iframe.isConnected) return;
      iframe.contentWindow?.focus();
      iframe.contentWindow?.print();
    } catch {
      if (frame.current === iframe) setError('เปิดหน้าต่างพิมพ์ไม่สำเร็จ');
    }
  }, [html, releasePreviousFrame]);

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/40 p-4">
      <div role="dialog" aria-modal="true" className="my-8 w-full max-w-3xl rounded-2xl bg-white p-6">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h3 className="text-lg font-semibold">แบบฟอร์มรับบริจาค {donation.referenceCode}</h3>
            <p className="mt-1 text-xs text-[#6C6C70]">
              บันทึกเป็น PDF ชื่อ {intakeFormFileName(donation.referenceCode, donation.donorDisplayName)}
              {' '}แล้วแนบไปกับบันทึกข้อความถึงกองคลัง
            </p>
          </div>
          <button type="button" className="text-[#007AFF]" onClick={onClose}>ปิด</button>
        </div>

        {state === 'loading' && <p className="mt-4 text-sm text-[#6C6C70]">กำลังเตรียมแบบฟอร์ม...</p>}
        {state === 'error' && <p className="mt-4 text-sm text-[#FF3B30]">{error}</p>}

        {slipMissing && (
          <p className="mt-4 rounded-xl border border-[#FF9500] bg-[#FFF8EC] p-3 text-sm">
            ดึงภาพสลิปไม่สำเร็จ แบบฟอร์มจะพิมพ์โดยเว้นช่องสลิปไว้
            {['functions/not-found','not-found'].includes(slipErrorCode || '') ? 'ไม่พบไฟล์ในที่เก็บ กรุณาตรวจสอบสลิปต้นฉบับกับผู้บริจาค' : 'กรุณาลองโหลดอีกครั้ง หรือติดต่อผู้ดูแลเพื่อตรวจสิทธิ์การอ่านไฟล์'}
            {donation.slipStorageError && (
              <span className="mt-2 block break-words text-xs text-[#C2410C]">
                ประวัติการบันทึกสลิปครั้งก่อน (อาจต่างจากสถานะปัจจุบัน):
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
          </p>
        )}

        {state === 'ready' && html && (
          <>
            <p className="mt-4 rounded-xl bg-[#F2F2F7] p-3 text-xs text-[#3C3C43]">
              แบบฟอร์มนี้มีข้อมูลสำหรับออกใบเสร็จ การเปิดเพื่อพิมพ์ครั้งนี้ถูกบันทึกไว้ในระบบแล้ว
            </p>
            <iframe title="ตัวอย่างแบบฟอร์ม" srcDoc={html}
              className="mt-3 h-[520px] w-full rounded-xl border border-[#E5E5EA] bg-white" />
            {error && <p className="mt-2 text-sm text-[#FF3B30]">{error}</p>}
            <button type="button" onClick={print}
              className="mt-4 w-full rounded-xl bg-[#007AFF] px-4 py-3 font-semibold text-white">
              {slipMissing ? 'พิมพ์แบบฟอร์มโดยไม่มีสลิป' : 'พิมพ์ / บันทึกเป็น PDF'}
            </button>
          </>
        )}
      </div>
    </div>
  );
};

export default DonationIntakePrintModal;
