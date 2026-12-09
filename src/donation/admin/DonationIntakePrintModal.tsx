import React, { useCallback, useEffect, useRef, useState } from 'react';
import { getBlob, getStorage, ref as storageRef } from 'firebase/storage';
import { getApp } from 'firebase/app';
import { loadTaxDetails, satangToBaht, type DonationRow } from '../adminService';
import { waitForPrintReady } from '../utils/printHtml';
import { buildIntakeFormHtml, intakeFormFileName } from './intakeForm';
import { blobToBase64 } from '../utils/imageResize';

type Props = {
  donation: DonationRow;
  fundTitle: string;
  printHeaderOrgName: string;
  academicYear: string;
  actorEmail: string;
  onClose: () => void;
};

/**
 * The A4 form staff print and staple to the memo. The faculty issues no
 * receipts, so this sheet plus the donor's slip is the entire handover to the
 * finance division.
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
  const frame = useRef<HTMLIFrameElement | null>(null);

  useEffect(() => {
    let cancelled = false;

    (async () => {
      try {
        const { data } = await loadTaxDetails({ donationId: donation.id, purpose: 'print' });

        let slipDataUrl: string | null = null;
        try {
          // getBlob rather than a download URL: the bucket path is private and
          // this keeps the bytes out of any URL. It needs the CORS rule on the
          // bucket (prerequisite P4); without it the form still prints, with a
          // labelled blank, rather than failing outright.
          const blob = await getBlob(storageRef(getStorage(getApp()), donation.slipStoragePath));
          slipDataUrl = `data:${blob.type || 'image/jpeg'};base64,${await blobToBase64(blob)}`;
        } catch {
          if (!cancelled) setSlipMissing(true);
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
            หากเพิ่งติดตั้งระบบ ให้ตรวจสอบการตั้งค่า CORS ของ bucket (prerequisite P4)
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
              พิมพ์ / บันทึกเป็น PDF
            </button>
          </>
        )}
      </div>
    </div>
  );
};

export default DonationIntakePrintModal;
