import React, { Suspense, useCallback, useEffect, useState } from 'react';
import {
  ArrowLeft,
  Award,
  CheckCircle2,
  Copy,
  Check,
  HeartHandshake,
  Lock,
  Printer,
  RefreshCw,
  ShieldAlert,
  Sparkles,
  Upload,
  Wallet,
} from 'lucide-react';
import type { DonationFormInput, PublicFundSummary, SubmitDonationResult } from './types';
import { fetchPublicFunds } from './donationService';
import { DonationForm } from './form/DonationForm';
import { ThankYouSlipModal } from './form/ThankYouSlipModal';
import { ThankYouSlipLookupPage } from './form/ThankYouSlipLookupPage';

const ACADEMIC_YEAR = '2569';

/**
 * Lazily loaded so a donor never downloads the staff dashboard, the admin
 * callables or the Firebase Auth popup code. The donation entry is already a
 * separate Vite bundle from the student app; this keeps the donor's half of it
 * small as well.
 */
const DonationAdminDashboard = React.lazy(() => import('./admin/DonationAdminDashboard'));

const isAdminRoute = () => window.location.hash.replace(/^#\/?/, '').split('?')[0] === 'admin';
const isThankYouPreviewHash = () => import.meta.env.DEV && window.location.hash === '#preview-thankyou';

const parseSlipLookupRoute = (): { donationId: string; token: string } | null => {
  const cleaned = window.location.hash.replace(/^#\/?/, '');
  const match = cleaned.match(/^slip\/([^/]+)\/([^/?#]+)$/);
  if (!match) return null;
  return {
    donationId: decodeURIComponent(match[1]),
    token: decodeURIComponent(match[2]),
  };
};

const DEV_THANKYOU_SAMPLE: { result: SubmitDonationResult; input: DonationFormInput } = {
  result: {
    donationId: 'demo-thankyou',
    referenceCode: 'DN-2569-0101',
    amountSatang: 200_000,
    amountThaiText: 'สองพันบาทถ้วน',
    transferDate: '2026-12-14',
    transferTime: '09:30',
    donorDisplayName: 'ดร.สมชาย ใจดี (ตัวอย่าง)',
    receiptToken: 'dev-preview-qr-token-1234567890',
    slipStored: true,
  },
  input: {
    fundId: 'fund-demo-1',
    academicYear: ACADEMIC_YEAR,
    taxTrack: 'tax_deduction',
    donorDisplayName: 'ดร.สมชาย ใจดี (ตัวอย่าง)',
    isAnonymousPublic: false,
    amount: '2000',
    transferDate: '2026-12-14',
    transferTime: '09:30',
    pdpaConsent: true,
  },
};

const formatBaht = (satang: number) =>
  (Number(satang || 0) / 100).toLocaleString('th-TH', { maximumFractionDigits: 2 });

/**
 * The donor-facing entry.
 *
 * It reads `public_fund_summaries` and nothing else. In particular it never
 * subscribes to `public_applications` (spec 7.9): a donor has no business
 * holding the student applicant list, and a listener here would pull that data
 * into this bundle as well, which is half the reason the donation page is its
 * own Vite entry.
 */
export const DonateApp: React.FC = () => {
  const [adminRoute, setAdminRoute] = useState(isAdminRoute);
  const [slipLookup, setSlipLookup] = useState(parseSlipLookupRoute);
  const [funds, setFunds] = useState<PublicFundSummary[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [done, setDone] = useState<{ result: SubmitDonationResult; input: DonationFormInput } | null>(() =>
    isThankYouPreviewHash() ? DEV_THANKYOU_SAMPLE : null,
  );
  const [copiedRef, setCopiedRef] = useState(false);
  /**
   * Whether the slip is still on screen. It opens with `done` and closes on
   * the donor's say-so, so it is never torn down by the same render that
   * records the submit -- the defect this separate flag exists to prevent.
   */
  const [slipOpen, setSlipOpen] = useState(isThankYouPreviewHash);

  useEffect(() => {
    const onHashChange = () => {
      setAdminRoute(isAdminRoute());
      setSlipLookup(parseSlipLookupRoute());
      if (isThankYouPreviewHash()) {
        setDone(DEV_THANKYOU_SAMPLE);
        setSlipOpen(true);
      }
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  const loadFunds = useCallback(() => {
    let cancelled = false;
    setFunds(null);
    setLoadError(null);
    fetchPublicFunds()
      .then((list) => { if (!cancelled) setFunds(list); })
      .catch((error) => {
        if (cancelled) return;
        setLoadError((error as Error)?.message === 'fund-load-timeout'
          ? 'เชื่อมต่อไม่สำเร็จ กรุณาตรวจสอบอินเทอร์เน็ตแล้วกดรีเฟรชหน้านี้'
          : 'โหลดรายการกองทุนไม่สำเร็จ กรุณาลองรีเฟรชหน้านี้');
      });
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    if (adminRoute) return undefined;
    return loadFunds();
  }, [adminRoute, loadFunds]);

  const copyReference = async (refCode: string) => {
    try {
      await navigator.clipboard.writeText(refCode);
      setCopiedRef(true);
      window.setTimeout(() => setCopiedRef(false), 2000);
    } catch {
      // Clipboard may be unavailable in restricted contexts; the code remains selectable.
    }
  };

  if (slipLookup) {
    return <ThankYouSlipLookupPage donationId={slipLookup.donationId} token={slipLookup.token} />;
  }

  if (adminRoute) {
    return (
      <Suspense
        fallback={
          <div className="flex min-h-screen items-center justify-center bg-[#F2F2F7] p-8">
            <div className="flex items-center gap-3 rounded-2xl border border-black/[0.06] bg-white px-5 py-3.5 text-sm text-[#6C6C70] shadow-sm">
              <RefreshCw className="h-4 w-4 animate-spin text-[#007AFF]" />
              <span>กำลังโหลดหน้าเจ้าหน้าที่...</span>
            </div>
          </div>
        }
      >
        <DonationAdminDashboard />
      </Suspense>
    );
  }

  const totalRaisedSatang = (funds || []).reduce((sum, f) => sum + Number(f.totalRaisedAmount || 0), 0);
  const totalTargetSatang = (funds || []).reduce((sum, f) => sum + Number(f.targetAmount || 0), 0);
  const totalConfirmedDonors = (funds || []).reduce((sum, f) => sum + Number(f.confirmedDonorCount || 0), 0);
  const overallProgress = totalTargetSatang > 0
    ? Math.min(100, Math.round((totalRaisedSatang / totalTargetSatang) * 100))
    : 0;

  return (
    <div className="min-h-screen bg-[#F2F2F7] text-[#1C1C1E]">
      {/* Sticky iOS-style translucent top bar */}
      <nav className="sticky top-0 z-30 border-b border-black/[0.06] bg-white/85 backdrop-blur-xl">
        <div className="mx-auto flex max-w-4xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-[#007AFF] to-[#5856D6] text-white shadow-sm shadow-[#007AFF]/25">
              <HeartHandshake className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <p className="truncate font-['Prompt',sans-serif] text-sm font-semibold text-[#1C1C1E]">
                กองทุนทุนการศึกษา คณะสังคมศาสตร์
              </p>
              <p className="truncate text-[11px] text-[#6C6C70]">
                มหาวิทยาลัยนเรศวร · ปีการศึกษา {ACADEMIC_YEAR}
              </p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <a
              href="../"
              className="inline-flex items-center gap-1.5 rounded-full border border-black/[0.08] bg-white px-3 py-1.5 text-xs font-medium text-[#3C3C43] transition hover:bg-[#F2F2F7]"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">ระบบทุนการศึกษา</span>
              <span className="sm:hidden">หน้าทุน</span>
            </a>
            <a
              href="#admin"
              className="inline-flex items-center gap-1.5 rounded-full bg-[#5856D6]/10 px-3 py-1.5 text-xs font-semibold text-[#5856D6] transition hover:bg-[#5856D6]/15"
            >
              <Lock className="h-3.5 w-3.5" />
              <span>เจ้าหน้าที่</span>
            </a>
          </div>
        </div>
      </nav>

      {/* Printable thank-you slip modal (only when server confirms slipStored) */}
      {done && done.result.slipStored && slipOpen && (
        <ThankYouSlipModal
          result={done.result}
          fund={funds?.find((item) => item.id === done.input.fundId) || (import.meta.env.DEV ? funds?.[0] : undefined)}
          input={done.input}
          onClose={() => setSlipOpen(false)}
        />
      )}

      <main className="mx-auto max-w-4xl px-4 py-6 sm:px-6 sm:py-10">
        {/* Hero Card */}
        <header className="relative overflow-hidden rounded-[28px] border border-black/[0.06] bg-white p-6 shadow-sm sm:p-8">
          <div className="pointer-events-none absolute -right-12 -top-12 h-44 w-44 rounded-full bg-[#007AFF]/[0.07] blur-2xl" />
          <div className="pointer-events-none absolute -bottom-16 -left-10 h-44 w-44 rounded-full bg-[#5856D6]/[0.07] blur-2xl" />

          <div className="relative">
            <div className="inline-flex items-center gap-1.5 rounded-full bg-[#007AFF]/10 px-3 py-1 text-xs font-semibold text-[#007AFF]">
              <Sparkles className="h-3.5 w-3.5" />
              <span>เปิดรับบริจาคสมทบทุนการศึกษา · ปีการศึกษา {ACADEMIC_YEAR}</span>
            </div>
            <h1 className="mt-3 font-['Prompt',sans-serif] text-2xl font-bold tracking-tight text-[#1C1C1E] sm:text-3xl">
              ร่วมบริจาคทุนการศึกษา
            </h1>
            <p className="mt-2 max-w-2xl text-sm leading-relaxed text-[#3C3C43]">
              ทุกยอดบริจาคของท่านส่งต่อเป็นโอกาสทางการศึกษาให้แก่นิสิตที่ขาดแคลนทุนทรัพย์
              คณะสังคมศาสตร์ มหาวิทยาลัยนเรศวร พร้อมออกใบเสร็จรับเงินและจัดส่งให้ผู้บริจาคทุกราย
            </p>

            {/* 3-step visual guide */}
            <div className="mt-6 grid gap-3 sm:grid-cols-3">
              {[
                { icon: Wallet, step: 'ขั้นตอนที่ 1', title: 'โอนเงินเข้าบัญชีกองทุน', desc: 'เลือกกองทุนแล้วโอนผ่านเลขบัญชีหรือ QR' },
                { icon: Upload, step: 'ขั้นตอนที่ 2', title: 'กรอกข้อมูลและแนบสลิป', desc: 'ระบุยอดโอน แนบสลิป และที่อยู่รับใบเสร็จ' },
                { icon: Printer, step: 'ขั้นตอนที่ 3', title: 'รับใบขอบคุณทันที', desc: 'บันทึกหรือพิมพ์หลักฐานพร้อมรหัสอ้างอิง' },
              ].map(({ icon: Icon, step, title, desc }) => (
                <div key={step} className="flex items-start gap-3 rounded-2xl bg-[#F2F2F7]/80 p-3.5">
                  <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-white text-[#007AFF] shadow-xs">
                    <Icon className="h-4 w-4" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-[11px] font-semibold text-[#007AFF]">{step}</p>
                    <p className="text-xs font-semibold text-[#1C1C1E]">{title}</p>
                    <p className="mt-0.5 text-[11px] leading-snug text-[#6C6C70]">{desc}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </header>

        {/* Fund Progress & Transparency Banner (links to official awarded recipients) */}
        <section className="mt-5 rounded-[24px] border border-black/[0.06] bg-white p-5 shadow-sm sm:p-6">
          <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
            <div className="space-y-1">
              <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#248A3D]">
                <Award className="h-4 w-4" />
                <span>ความโปร่งใสและผลการจัดสรรทุนการศึกษา</span>
              </div>
              <h2 className="font-['Prompt',sans-serif] text-base font-semibold text-[#1C1C1E]">
                ติดตามความคืบหน้ากองทุนและรายชื่อนิสิตผู้ได้รับทุน
              </h2>
              <p className="text-xs leading-relaxed text-[#6C6C70]">
                ผู้บริจาคสามารถตรวจสอบประกาศรายชื่อนิสิตผู้ได้รับทุนการศึกษาประจำปีอย่างเป็นทางการของคณะได้โดยตรง
              </p>
            </div>
            <a
              href="../#announcements-awarded"
              className="inline-flex shrink-0 items-center justify-center gap-2 rounded-full bg-[#34C759]/12 px-4 py-2.5 text-xs font-semibold text-[#1E7E34] transition hover:bg-[#34C759]/20"
            >
              <Award className="h-4 w-4" />
              <span>ดูประกาศรายชื่อผู้ได้รับทุน</span>
            </a>
          </div>

          {funds && funds.length > 0 && (
            <div className="mt-4 grid gap-3 border-t border-black/[0.06] pt-4 sm:grid-cols-3">
              <div className="rounded-2xl bg-[#F2F2F7]/70 px-4 py-3">
                <p className="text-[11px] font-medium text-[#6C6C70]">ยอดบริจาคสะสมรวม</p>
                <p className="mt-0.5 font-['Prompt',sans-serif] text-lg font-bold tabular-nums text-[#007AFF]">
                  ฿{formatBaht(totalRaisedSatang)}
                </p>
              </div>
              <div className="rounded-2xl bg-[#F2F2F7]/70 px-4 py-3">
                <p className="text-[11px] font-medium text-[#6C6C70]">จำนวนรายการที่ยืนยันแล้ว</p>
                <p className="mt-0.5 font-['Prompt',sans-serif] text-lg font-bold tabular-nums text-[#1C1C1E]">
                  {totalConfirmedDonors.toLocaleString('th-TH')} <span className="text-xs font-normal text-[#6C6C70]">รายการ</span>
                </p>
              </div>
              <div className="rounded-2xl bg-[#F2F2F7]/70 px-4 py-3">
                <div className="flex items-center justify-between text-[11px] font-medium text-[#6C6C70]">
                  <span>ความคืบหน้าเป้าหมายรวม</span>
                  <span className="font-semibold tabular-nums text-[#1C1C1E]">
                    {totalTargetSatang > 0 ? `${overallProgress}%` : `${funds.length} กองทุน`}
                  </span>
                </div>
                {totalTargetSatang > 0 ? (
                  <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-black/[0.08]">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-[#007AFF] to-[#34C759] transition-all duration-500"
                      style={{ width: `${overallProgress}%` }}
                    />
                  </div>
                ) : (
                  <p className="mt-0.5 font-['Prompt',sans-serif] text-lg font-bold text-[#1C1C1E]">
                    เปิดรับบริจาค
                  </p>
                )}
              </div>
            </div>
          )}
        </section>

        {/* A donation whose slip never reached the bucket is recorded but has no
            evidence behind it. Showing the printable slip anyway told the donor
            the faculty held their image when it did not, so this says what
            happened and what to do, and never opens the slip. */}
        {done && !done.result.slipStored && (
          <div className="mt-6 flex items-start gap-3.5 rounded-[24px] border border-[#FF9500]/50 bg-[#FFF8EC] p-5 text-sm shadow-sm">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-[#FF9500]/15 text-[#B25E00]">
              <ShieldAlert className="h-5 w-5" />
            </div>
            <div>
              <p className="font-['Prompt',sans-serif] font-semibold text-[#8A4B00]">
                บันทึกการบริจาคเรียบร้อย แต่ระบบเก็บภาพสลิปไม่สำเร็จ
              </p>
              <p className="mt-1.5 leading-relaxed text-[#3C3C43]">
                รายการของท่านถูกบันทึกแล้วด้วยรหัสอ้างอิง{' '}
                <strong className="rounded bg-white px-1.5 py-0.5 font-mono text-[#1C1C1E]">
                  {done.result.referenceCode}
                </strong>{' '}
                แต่ภาพสลิปยังไม่เข้าระบบ กรุณาเก็บสลิปต้นฉบับไว้
                และแจ้งเจ้าหน้าที่คณะพร้อมรหัสอ้างอิงนี้เพื่อส่งสลิปอีกครั้ง
                <strong> กรุณาอย่ากรอกแบบฟอร์มใหม่</strong> เพราะยอดจะถูกนับซ้ำ
              </p>
            </div>
          </div>
        )}

        {/* Main Form / Done / Loading / Error Section */}
        <section className="mt-6">
          {done ? (
            <div className="rounded-[28px] border border-[#34C759]/30 bg-white p-6 shadow-sm sm:p-8">
              <div className="flex flex-col items-start gap-4 sm:flex-row sm:items-center">
                <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-[#34C759]/15 text-[#248A3D]">
                  <CheckCircle2 className="h-8 w-8" />
                </div>
                <div>
                  <h2 className="font-['Prompt',sans-serif] text-xl font-bold text-[#1C1C1E]">
                    บันทึกการบริจาคเรียบร้อย
                  </h2>
                  <p className="mt-1 text-sm text-[#3C3C43]">
                    ขอขอบพระคุณในจิตศรัทธาที่ร่วมสนับสนุนทุนการศึกษาแก่นิสิตคณะสังคมศาสตร์
                  </p>
                </div>
              </div>

              <div className="mt-5 grid gap-3 rounded-2xl bg-[#F2F2F7]/80 p-4 sm:grid-cols-2">
                <div>
                  <p className="text-xs text-[#6C6C70]">รหัสอ้างอิงการบริจาค</p>
                  <div className="mt-1 flex items-center gap-2">
                    <span className="font-mono text-base font-bold text-[#1C1C1E]">
                      {done.result.referenceCode}
                    </span>
                    <button
                      type="button"
                      onClick={() => copyReference(done.result.referenceCode)}
                      className="inline-flex items-center gap-1 rounded-lg border border-black/[0.08] bg-white px-2 py-1 text-xs font-medium text-[#007AFF] transition hover:bg-[#F2F2F7]"
                    >
                      {copiedRef ? <Check className="h-3.5 w-3.5 text-[#34C759]" /> : <Copy className="h-3.5 w-3.5" />}
                      <span>{copiedRef ? 'คัดลอกแล้ว' : 'คัดลอก'}</span>
                    </button>
                  </div>
                </div>
                <div>
                  <p className="text-xs text-[#6C6C70]">จำนวนเงิน</p>
                  <p className="mt-1 font-['Prompt',sans-serif] text-base font-semibold text-[#1C1C1E]">
                    {done.result.amountThaiText}
                  </p>
                </div>
              </div>

              {done.result.slipStored && (
                <div className="mt-5 flex flex-wrap gap-3">
                  <button
                    type="button"
                    onClick={() => setSlipOpen(true)}
                    className="inline-flex items-center justify-center gap-2 rounded-full bg-[#007AFF] px-5 py-3 text-sm font-semibold text-white shadow-sm shadow-[#007AFF]/25 transition hover:bg-[#0066D6]"
                  >
                    <Printer className="h-4 w-4" />
                    <span>เปิดใบขอบคุณเพื่อพิมพ์อีกครั้ง</span>
                  </button>
                </div>
              )}
            </div>
          ) : loadError ? (
            <div className="rounded-[24px] border border-[#FF3B30]/25 bg-white p-6 text-center shadow-sm">
              <p className="text-sm font-medium text-[#C62828]">{loadError}</p>
              <button
                type="button"
                onClick={loadFunds}
                className="mt-4 inline-flex items-center gap-2 rounded-full bg-[#007AFF] px-4 py-2 text-xs font-semibold text-white transition hover:bg-[#0066D6]"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                <span>ลองโหลดใหม่อีกครั้ง</span>
              </button>
            </div>
          ) : funds === null ? (
            <div className="space-y-4">
              {[1, 2, 3].map((i) => (
                <div key={i} className="animate-pulse rounded-[24px] border border-black/[0.05] bg-white p-6">
                  <div className="h-4 w-40 rounded bg-black/[0.07]" />
                  <div className="mt-3 h-10 w-full rounded-xl bg-black/[0.05]" />
                </div>
              ))}
            </div>
          ) : funds.length === 0 ? (
            <div className="rounded-[24px] border border-black/[0.06] bg-white p-8 text-center shadow-sm">
              <p className="font-['Prompt',sans-serif] text-base font-semibold text-[#1C1C1E]">
                ยังไม่มีกองทุนที่เปิดรับบริจาคในขณะนี้
              </p>
              <p className="mt-1 text-xs text-[#6C6C70]">
                กรุณาติดตามประกาศเปิดรับบริจาคจากคณะสังคมศาสตร์ มหาวิทยาลัยนเรศวร
              </p>
            </div>
          ) : (
            <DonationForm
              funds={funds}
              academicYear={ACADEMIC_YEAR}
              onDone={(result, input) => { setDone({ result, input }); setSlipOpen(true); }}
            />
          )}
        </section>

        <footer className="mt-10 border-t border-black/[0.06] pt-6 text-center text-xs text-[#8E8E93]">
          <p>งานกิจการนิสิตและศิษย์เก่าสัมพันธ์ คณะสังคมศาสตร์ มหาวิทยาลัยนเรศวร</p>
        </footer>
      </main>
    </div>
  );
};
