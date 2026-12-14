import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import QRCode from 'qrcode';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  HeartHandshake,
  Printer,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react';
import type { PublicThankYouSlip } from '../types';
import { fetchThankYouSlip } from '../donationService';
import { waitForPrintReady } from '../utils/printHtml';
import { buildThankYouSlipHtml, thankYouSlipRows } from '../utils/thankYouSlip';

type Props = {
  donationId: string;
  token: string;
};

const STATUS_DISPLAY: Record<string, { label: string; style: string }> = {
  submitted: { label: 'รอเจ้าหน้าที่ตรวจสอบ', style: 'bg-[#FF9500]/12 text-[#B25E00] border-[#FF9500]/30' },
  verified_in_faculty: { label: 'ตรวจสอบและยืนยันรับเงินแล้ว', style: 'bg-[#007AFF]/12 text-[#0055B3] border-[#007AFF]/30' },
  memo_forwarded: { label: 'ดำเนินการส่งออกใบเสร็จแล้ว', style: 'bg-[#34C759]/12 text-[#1E7E34] border-[#34C759]/30' },
  rejected: { label: 'รายการถูกปฏิเสธ — กรุณาติดต่อคณะ', style: 'bg-[#FF3B30]/12 text-[#C62828] border-[#FF3B30]/30' },
};

const bahtFromSatang = (satang: number) =>
  `${(Number(satang || 0) / 100).toLocaleString('th-TH', { minimumFractionDigits: 2 })} บาท`;

const DEV_PREVIEW_SLIP: PublicThankYouSlip = {
  donationId: 'demo-thankyou',
  referenceCode: 'DN-2569-0101',
  fundId: 'fund-demo-1',
  fundTitle: 'ทุนสำหรับนิสิตที่ขาดแคลนทุนทรัพย์',
  donorDisplayName: 'ดร.สมชาย ใจดี (ตัวอย่าง)',
  amountSatang: 200_000,
  amountThaiText: 'สองพันบาทถ้วน',
  transferDate: '2026-12-14',
  transferTime: '09:30',
  academicYear: '2569',
  workflowStatus: 'verified_in_faculty',
  slipStored: true,
};

export const ThankYouSlipLookupPage: React.FC<Props> = ({ donationId, token }) => {
  const [slip, setSlip] = useState<PublicThankYouSlip | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [qrDataUrl, setQrDataUrl] = useState<string | undefined>(undefined);
  const [printError, setPrintError] = useState<string | null>(null);
  const frame = useRef<HTMLIFrameElement | null>(null);

  const currentUrl = useMemo(() => {
    if (typeof window === 'undefined') return '';
    return `${window.location.origin}${window.location.pathname}#slip/${encodeURIComponent(donationId)}/${encodeURIComponent(token)}`;
  }, [donationId, token]);

  useEffect(() => {
    let cancelled = false;
    setSlip(null);
    setError(null);

    if (import.meta.env.DEV && donationId === 'demo-thankyou') {
      setSlip(DEV_PREVIEW_SLIP);
      return undefined;
    }

    fetchThankYouSlip(donationId, token)
      .then((data) => { if (!cancelled) setSlip(data); })
      .catch((err) => {
        if (cancelled) return;
        setError(
          (err as Error)?.message === 'slip-lookup-timeout'
            ? 'เชื่อมต่อไม่สำเร็จ กรุณาตรวจสอบอินเทอร์เน็ตแล้วลองใหม่อีกครั้ง'
            : 'ไม่พบหลักฐานการแจ้งบริจาคนี้ หรือลิงก์ไม่ถูกต้อง',
        );
      });
    return () => { cancelled = true; };
  }, [donationId, token]);

  useEffect(() => {
    if (!currentUrl) return undefined;
    let cancelled = false;
    QRCode.toDataURL(currentUrl, {
      width: 220,
      margin: 1,
      errorCorrectionLevel: 'M',
      color: { dark: '#1C1C1E', light: '#FFFFFF' },
    })
      .then((url) => { if (!cancelled) setQrDataUrl(url); })
      .catch(() => { if (!cancelled) setQrDataUrl(undefined); });
    return () => { cancelled = true; };
  }, [currentUrl]);

  const slipData = useMemo(() => {
    if (!slip) return null;
    return {
      referenceCode: slip.referenceCode,
      fundTitle: slip.fundTitle,
      donorDisplayName: slip.donorDisplayName,
      amountBahtText: bahtFromSatang(slip.amountSatang),
      amountThaiText: slip.amountThaiText,
      transferDate: slip.transferDate,
      transferTime: slip.transferTime,
      academicYear: slip.academicYear,
      printedAt: new Date().toLocaleString('th-TH'),
      qrDataUrl,
    };
  }, [slip, qrDataUrl]);

  const print = useCallback(async () => {
    if (!slipData) return;
    setPrintError(null);
    const html = buildThankYouSlipHtml({ ...slipData, printedAt: new Date().toLocaleString('th-TH') });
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
      window.setTimeout(() => {
        iframe.remove();
        if (frame.current === iframe) frame.current = null;
      }, 60_000);
    }
  }, [slipData]);

  const statusInfo = slip
    ? STATUS_DISPLAY[slip.workflowStatus] || { label: slip.workflowStatus, style: 'bg-[#F2F2F7] text-[#3C3C43] border-transparent' }
    : null;

  return (
    <div className="min-h-screen bg-[#F2F2F7] text-[#1C1C1E]">
      <nav className="sticky top-0 z-30 border-b border-black/[0.06] bg-white/85 backdrop-blur-xl">
        <div className="mx-auto flex max-w-2xl items-center justify-between gap-3 px-4 py-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-[#007AFF] to-[#5856D6] text-white">
              <HeartHandshake className="h-5 w-5" />
            </div>
            <div>
              <p className="font-['Prompt',sans-serif] text-sm font-semibold">คณะสังคมศาสตร์ มหาวิทยาลัยนเรศวร</p>
              <p className="text-[11px] text-[#6C6C70]">ตรวจสอบหลักฐานการแจ้งบริจาคทุนการศึกษา</p>
            </div>
          </div>
          <a
            href="#"
            className="inline-flex items-center gap-1.5 rounded-full border border-black/[0.08] bg-white px-3 py-1.5 text-xs font-medium text-[#3C3C43] hover:bg-[#F2F2F7]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>หน้าบริจาค</span>
          </a>
        </div>
      </nav>

      <main className="mx-auto max-w-2xl px-4 py-8">
        {error ? (
          <div className="rounded-[24px] border border-[#FF3B30]/25 bg-white p-8 text-center shadow-sm">
            <AlertTriangle className="mx-auto h-10 w-10 text-[#FF3B30]" />
            <h1 className="mt-3 font-['Prompt',sans-serif] text-lg font-bold text-[#1C1C1E]">ไม่พบข้อมูลหลักฐานการแจ้งบริจาค</h1>
            <p className="mt-1 text-sm text-[#6C6C70]">{error}</p>
            <a
              href="#"
              className="mt-5 inline-flex items-center gap-2 rounded-full bg-[#007AFF] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#0066D6]"
            >
              กลับไปหน้าบริจาคทุนการศึกษา
            </a>
          </div>
        ) : !slip || !slipData ? (
          <div className="flex items-center justify-center gap-3 rounded-[24px] border border-black/[0.06] bg-white p-10 text-sm text-[#6C6C70] shadow-sm">
            <RefreshCw className="h-4 w-4 animate-spin text-[#007AFF]" />
            <span>กำลังตรวจสอบข้อมูลจากระบบคณะ...</span>
          </div>
        ) : (
          <article className="rounded-[28px] border border-black/[0.06] bg-white p-6 shadow-sm sm:p-8">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-[#34C759]/12 px-3 py-1 text-xs font-semibold text-[#1E7E34]">
                <ShieldCheck className="h-4 w-4" />
                <span>ยืนยันข้อมูลจากระบบคณะสังคมศาสตร์</span>
              </span>
              {statusInfo && (
                <span className={`inline-flex items-center rounded-full border px-3 py-1 text-xs font-semibold ${statusInfo.style}`}>
                  {statusInfo.label}
                </span>
              )}
            </div>

            <div className="mt-5 flex items-center gap-3">
              <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-[#34C759]/15 text-[#248A3D]">
                <CheckCircle2 className="h-6 w-6" />
              </div>
              <div>
                <h1 className="font-['Prompt',sans-serif] text-xl font-bold text-[#1C1C1E]">
                  ขอขอบพระคุณสำหรับการบริจาคทุนการศึกษา
                </h1>
                <p className="mt-0.5 text-xs text-[#6C6C70]">
                  คณะสังคมศาสตร์ มหาวิทยาลัยนเรศวร · ปีการศึกษา {slip.academicYear}
                </p>
              </div>
            </div>

            <dl className="mt-5 divide-y divide-[#E5E5EA] overflow-hidden rounded-2xl border border-[#E5E5EA] bg-[#FAFAFA]">
              {thankYouSlipRows(slipData).map(([label, value]) => (
                <div key={label} className="flex flex-col gap-0.5 px-4 py-3 text-sm sm:flex-row sm:gap-3">
                  <dt className="w-40 shrink-0 text-xs text-[#6C6C70] sm:text-sm">{label}</dt>
                  <dd className={`font-medium text-[#1C1C1E] ${label === 'รหัสอ้างอิง' ? 'font-mono font-bold text-[#007AFF]' : ''}`}>
                    {value}
                  </dd>
                </div>
              ))}
            </dl>

            {qrDataUrl && (
              <div className="mt-5 flex items-center gap-4 rounded-2xl border border-[#E5E5EA] bg-[#F8FAFF] p-4">
                <img
                  src={qrDataUrl}
                  alt="QR Code หลักฐานการแจ้งบริจาค"
                  className="h-24 w-24 shrink-0 rounded-xl border border-black/[0.08] bg-white p-1"
                />
                <div className="text-xs leading-relaxed text-[#3C3C43]">
                  <p className="font-['Prompt',sans-serif] font-semibold text-[#1C1C1E]">QR Code ประจำรายการบริจาค</p>
                  <p className="mt-0.5">สามารถสแกนหรือเปิดลิงก์นี้ได้ตลอดเวลาเพื่อตรวจสอบข้อมูลล่าสุดและพิมพ์หลักฐาน</p>
                </div>
              </div>
            )}

            <p className="mt-4 text-xs text-[#6C6C70]">
              เอกสารนี้ไม่ใช่ใบเสร็จรับเงินหรือใบกำกับภาษี
            </p>

            {printError && <p className="mt-3 text-sm font-medium text-[#FF3B30]">{printError}</p>}

            <div className="mt-6 flex flex-col gap-2.5 sm:flex-row">
              <button
                type="button"
                onClick={print}
                className="inline-flex flex-1 items-center justify-center gap-2 rounded-2xl bg-[#007AFF] px-4 py-3 font-['Prompt',sans-serif] text-sm font-semibold text-white shadow-sm transition hover:bg-[#0066D6]"
              >
                <Printer className="h-4 w-4" />
                <span>พิมพ์ / บันทึกเป็น PDF</span>
              </button>
              <a
                href="#"
                className="inline-flex items-center justify-center rounded-2xl border border-[#D1D1D6] px-5 py-3 text-sm font-medium text-[#1C1C1E] hover:bg-[#F2F2F7]"
              >
                กลับหน้าบริจาค
              </a>
            </div>
          </article>
        )}
      </main>
    </div>
  );
};
