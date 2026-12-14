import React, { Suspense, useCallback, useEffect, useState } from 'react';
import {
  ArrowLeft,
  ArrowUp,
  Award,
  Building2,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  HeartHandshake,
  Lock,
  Mail,
  MapPin,
  Phone,
  Printer,
  QrCode,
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
          <div className="flex min-h-screen items-center justify-center bg-[#F5F7F9] p-8">
            <div className="flex items-center gap-3 rounded-2xl border border-[#E5E7EB] bg-white px-5 py-3.5 text-sm text-[#4B5563] shadow-sm">
              <RefreshCw className="h-4 w-4 animate-spin text-[#1683B8]" />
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
    <div id="top" className="min-h-screen bg-[#F5F7F9] text-[#1F2933]">
      {/* Utility Top Bar (NU SocSci official charcoal #1F2933) */}
      <div className="bg-[#1F2933] text-xs text-white/85">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2 px-4 py-2 sm:px-6">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
            <a href="tel:+6655961999" className="inline-flex items-center gap-1.5 hover:text-white">
              <Phone className="h-3.5 w-3.5 text-[#5CC2F2]" />
              <span>055-961999</span>
            </a>
            <a href="mailto:socialsci@nu.ac.th" className="hidden items-center gap-1.5 hover:text-white sm:inline-flex">
              <Mail className="h-3.5 w-3.5 text-[#5CC2F2]" />
              <span>socialsci@nu.ac.th</span>
            </a>
          </div>
          <div className="flex items-center gap-3">
            <a
              href="https://www.facebook.com/fssnu/"
              target="_blank"
              rel="noreferrer"
              className="hidden items-center gap-1 hover:text-white sm:inline-flex"
            >
              <span>Facebook คณะ</span>
              <ExternalLink className="h-3 w-3" />
            </a>
            <a
              href="#admin"
              className="inline-flex items-center gap-1 rounded-full bg-white/10 px-2.5 py-0.5 font-medium text-white transition hover:bg-white/20"
            >
              <Lock className="h-3 w-3 text-[#F5A267]" />
              <span>เจ้าหน้าที่</span>
            </a>
          </div>
        </div>
      </div>

      {/* Main Sticky Navbar (White + NU SocSci Sky-Blue #1683B8) */}
      <nav className="sticky top-0 z-30 border-b border-[#E5E7EB] bg-white/95 backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-[#0B5D7A] to-[#1683B8] text-white shadow-sm">
              <HeartHandshake className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <p className="truncate font-['Prompt',sans-serif] text-sm font-bold text-[#1F2933] sm:text-base">
                คณะสังคมศาสตร์ มหาวิทยาลัยนเรศวร
              </p>
              <p className="truncate text-[11px] font-medium text-[#0B5D7A]">
                Faculty of Social Sciences · กองทุนทุนการศึกษา {ACADEMIC_YEAR}
              </p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <a
              href="../#announcements-awarded"
              className="hidden items-center gap-1.5 rounded-full border border-[#1683B8]/25 bg-[#EEF7FA] px-3.5 py-2 text-xs font-semibold text-[#0B5D7A] transition hover:bg-[#DDF0F7] md:inline-flex"
            >
              <Award className="h-3.5 w-3.5" />
              <span>ประกาศรายชื่อผู้ได้รับทุน</span>
            </a>
            <a
              href="../"
              className="inline-flex items-center gap-1.5 rounded-full bg-[#E87524] px-3.5 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-[#D16419]"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">ระบบรับสมัครทุน</span>
              <span className="sm:hidden">หน้าทุน</span>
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

      {/* Hero Banner — NU SocSci Sky-Blue Gradient (#0B5D7A -> #1683B8) + Pure Code Pattern */}
      <header className="relative overflow-hidden bg-gradient-to-br from-[#0B5D7A] via-[#126F9C] to-[#1683B8] text-white">
        {/* 100% code decorative SVG background */}
        <svg
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 h-full w-full opacity-[0.12]"
          xmlns="http://www.w3.org/2000/svg"
        >
          <defs>
            <pattern id="socsci-dots" width="24" height="24" patternUnits="userSpaceOnUse">
              <circle cx="3" cy="3" r="1.5" fill="#FFFFFF" />
            </pattern>
          </defs>
          <rect width="100%" height="100%" fill="url(#socsci-dots)" />
        </svg>
        <div className="pointer-events-none absolute -right-20 -top-20 h-72 w-72 rounded-full bg-[#5CC2F2]/20 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-24 left-1/3 h-64 w-64 rounded-full bg-[#E87524]/20 blur-3xl" />

        <div className="relative mx-auto max-w-6xl px-4 py-8 sm:px-6 sm:py-11">
          <div className="flex flex-col justify-between gap-6 lg:flex-row lg:items-center">
            <div className="max-w-2xl">
              <div className="inline-flex items-center gap-2 rounded-full bg-white/15 px-3.5 py-1 text-xs font-semibold text-white backdrop-blur-xs">
                <Sparkles className="h-3.5 w-3.5 text-[#FFD18C]" />
                <span>งานกิจการนิสิตและศิษย์เก่าสัมพันธ์ · ปีการศึกษา {ACADEMIC_YEAR}</span>
              </div>
              <h1 className="mt-3 font-['Prompt',sans-serif] text-2xl font-bold tracking-tight sm:text-4xl">
                ร่วมบริจาคทุนการศึกษา
              </h1>
              <p className="mt-2.5 text-sm leading-relaxed text-white/90 sm:text-base">
                ร่วมส่งต่อโอกาสทางการศึกษาให้นิสิตที่ขาดแคลนทุนทรัพย์ คณะสังคมศาสตร์ มหาวิทยาลัยนเรศวร
                คณะออกใบเสร็จรับเงินและจัดส่งทางไปรษณีย์ให้ผู้บริจาคทุกราย
              </p>

              {/* 3-step horizontal pills */}
              <div className="mt-6 flex flex-wrap items-center gap-2.5 text-xs font-semibold">
                {[
                  { icon: Wallet, num: '1', label: 'โอนเงินเข้าบัญชีกองทุน' },
                  { icon: Upload, num: '2', label: 'กรอกข้อมูล แนบสลิป' },
                  { icon: QrCode, num: '3', label: 'รับหลักฐานการแจ้งบริจาคพร้อม QR Code' },
                ].map(({ icon: Icon, num, label }) => (
                  <div
                    key={num}
                    className="inline-flex items-center gap-2 rounded-full border border-white/20 bg-white/12 px-3.5 py-2 backdrop-blur-xs"
                  >
                    <span className="flex h-5 w-5 items-center justify-center rounded-full bg-[#E87524] font-['Prompt',sans-serif] text-[11px] font-bold text-white">
                      {num}
                    </span>
                    <Icon className="h-3.5 w-3.5 text-[#BAE6FD]" />
                    <span>{label}</span>
                  </div>
                ))}
              </div>
            </div>

            {/* Live summary badge on right side of Hero */}
            {funds && funds.length > 0 && (
              <div className="w-full max-w-xs shrink-0 rounded-2xl border border-white/20 bg-white/12 p-5 backdrop-blur-md">
                <p className="text-xs font-medium text-white/80">ยอดบริจาคสะสมรวมปัจจุบัน</p>
                <p className="mt-1 font-['Prompt',sans-serif] text-3xl font-bold tabular-nums text-white">
                  ฿{formatBaht(totalRaisedSatang)}
                </p>
                <div className="mt-2 flex items-center justify-between text-xs text-white/85">
                  <span>ยืนยันแล้ว {totalConfirmedDonors.toLocaleString('th-TH')} รายการ</span>
                  {totalTargetSatang > 0 && <span className="font-semibold">{overallProgress}%</span>}
                </div>
                {totalTargetSatang > 0 && (
                  <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-white/20">
                    <div
                      className="h-full rounded-full bg-[#E87524]"
                      style={{ width: `${overallProgress}%` }}
                    />
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-7 sm:px-6 sm:py-10">
        {/* A donation whose slip never reached the bucket is recorded but has no
            evidence behind it. Showing the printable slip anyway told the donor
            the faculty held their image when it did not, so this says what
            happened and what to do, and never opens the slip. */}
        {done && !done.result.slipStored && (
          <div className="mb-6 flex items-start gap-3.5 rounded-2xl border border-[#E87524]/50 bg-[#FFF7ED] p-5 text-sm shadow-sm">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#E87524]/15 text-[#B45309]">
              <ShieldAlert className="h-5 w-5" />
            </div>
            <div>
              <p className="font-['Prompt',sans-serif] font-semibold text-[#9A3412]">
                บันทึกการบริจาคเรียบร้อย แต่ระบบเก็บภาพสลิปไม่สำเร็จ
              </p>
              <p className="mt-1.5 leading-relaxed text-[#4B5563]">
                รายการของท่านถูกบันทึกแล้วด้วยรหัสอ้างอิง{' '}
                <strong className="rounded bg-white px-1.5 py-0.5 font-mono text-[#1F2933]">
                  {done.result.referenceCode}
                </strong>{' '}
                แต่ภาพสลิปยังไม่เข้าระบบ กรุณาเก็บสลิปต้นฉบับไว้
                และแจ้งเจ้าหน้าที่คณะพร้อมรหัสอ้างอิงนี้เพื่อส่งสลิปอีกครั้ง
                <strong> กรุณาอย่ากรอกแบบฟอร์มใหม่</strong> เพราะยอดจะถูกนับซ้ำ
              </p>
            </div>
          </div>
        )}

        {/* Main 2-Column Donation Workspace / Done / Loading / Error */}
        <section>
          {done ? (
            <div className="mx-auto max-w-2xl rounded-[24px] border border-[#1683B8]/25 bg-white p-6 shadow-sm sm:p-8">
              <div className="flex flex-col items-start gap-4 sm:flex-row sm:items-center">
                <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-[#34C759]/15 text-[#1E7E34]">
                  <CheckCircle2 className="h-8 w-8" />
                </div>
                <div>
                  <h2 className="font-['Prompt',sans-serif] text-xl font-bold text-[#1F2933]">
                    บันทึกการบริจาคเรียบร้อย
                  </h2>
                  <p className="mt-1 text-sm text-[#4B5563]">
                    ขอขอบพระคุณในจิตศรัทธาที่ร่วมสนับสนุนทุนการศึกษาแก่นิสิตคณะสังคมศาสตร์
                  </p>
                </div>
              </div>

              <div className="mt-5 grid gap-3 rounded-2xl bg-[#EEF7FA] p-4 sm:grid-cols-2">
                <div>
                  <p className="text-xs text-[#4B5563]">รหัสอ้างอิงการบริจาค</p>
                  <div className="mt-1 flex items-center gap-2">
                    <span className="font-mono text-base font-bold text-[#0B5D7A]">
                      {done.result.referenceCode}
                    </span>
                    <button
                      type="button"
                      onClick={() => copyReference(done.result.referenceCode)}
                      className="inline-flex items-center gap-1 rounded-lg border border-[#1683B8]/20 bg-white px-2 py-1 text-xs font-medium text-[#1683B8] transition hover:bg-[#F5F7F9]"
                    >
                      {copiedRef ? <Check className="h-3.5 w-3.5 text-[#34C759]" /> : <Copy className="h-3.5 w-3.5" />}
                      <span>{copiedRef ? 'คัดลอกแล้ว' : 'คัดลอก'}</span>
                    </button>
                  </div>
                </div>
                <div>
                  <p className="text-xs text-[#4B5563]">จำนวนเงิน</p>
                  <p className="mt-1 font-['Prompt',sans-serif] text-base font-semibold text-[#1F2933]">
                    {done.result.amountThaiText}
                  </p>
                </div>
              </div>

              {done.result.slipStored && (
                <div className="mt-5 flex flex-wrap gap-3">
                  <button
                    type="button"
                    onClick={() => setSlipOpen(true)}
                    className="inline-flex items-center justify-center gap-2 rounded-full bg-[#1683B8] px-5 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-[#0B5D7A]"
                  >
                    <Printer className="h-4 w-4" />
                    <span>เปิดหลักฐานการแจ้งบริจาคเพื่อพิมพ์อีกครั้ง</span>
                  </button>
                </div>
              )}
            </div>
          ) : loadError ? (
            <div className="mx-auto max-w-xl rounded-2xl border border-[#FF3B30]/25 bg-white p-6 text-center shadow-sm">
              <p className="text-sm font-medium text-[#C62828]">{loadError}</p>
              <button
                type="button"
                onClick={loadFunds}
                className="mt-4 inline-flex items-center gap-2 rounded-full bg-[#1683B8] px-4 py-2 text-xs font-semibold text-white transition hover:bg-[#0B5D7A]"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                <span>ลองโหลดใหม่อีกครั้ง</span>
              </button>
            </div>
          ) : funds === null ? (
            <div className="grid gap-6 lg:grid-cols-[380px_minmax(0,1fr)]">
              <div className="h-80 animate-pulse rounded-2xl border border-[#E5E7EB] bg-white p-6" />
              <div className="h-[520px] animate-pulse rounded-2xl border border-[#E5E7EB] bg-white p-6" />
            </div>
          ) : funds.length === 0 ? (
            <div className="mx-auto max-w-xl rounded-2xl border border-[#E5E7EB] bg-white p-8 text-center shadow-sm">
              <p className="font-['Prompt',sans-serif] text-base font-semibold text-[#1F2933]">
                ยังไม่มีกองทุนที่เปิดรับบริจาคในขณะนี้
              </p>
              <p className="mt-1 text-xs text-[#4B5563]">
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

        {/* 100% Code-Built Bottom Promotional & Transparency Banner (HTML/CSS/SVG) */}
        <section className="relative mt-10 overflow-hidden rounded-[28px] bg-gradient-to-r from-[#1F2933] via-[#0B5D7A] to-[#1683B8] p-6 text-white shadow-md sm:p-9">
          <svg
            aria-hidden="true"
            className="pointer-events-none absolute right-0 top-0 h-full w-1/2 opacity-15"
            viewBox="0 0 400 220"
            fill="none"
          >
            <circle cx="320" cy="40" r="120" stroke="#FFFFFF" strokeWidth="1.5" />
            <circle cx="320" cy="40" r="85" stroke="#5CC2F2" strokeWidth="1.5" strokeDasharray="6 6" />
            <circle cx="240" cy="190" r="90" stroke="#E87524" strokeWidth="2" />
          </svg>

          <div className="relative flex flex-col justify-between gap-6 lg:flex-row lg:items-center">
            <div className="max-w-2xl">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 text-xs font-semibold text-[#BAE6FD]">
                <Award className="h-3.5 w-3.5 text-[#FFD18C]" />
                <span>ความโปร่งใสและผลการจัดสรรทุนการศึกษา</span>
              </span>
              <h2 className="mt-3 font-['Prompt',sans-serif] text-xl font-bold sm:text-2xl">
                ทุกยอดบริจาคสร้างอนาคตให้นิสิตคณะสังคมศาสตร์ ม.นเรศวร
              </h2>
              <p className="mt-2 text-sm leading-relaxed text-white/85">
                เงินบริจาคทุกบาทถูกจัดสรรผ่านคณะกรรมการพิจารณาทุนการศึกษาอย่างโปร่งใส
                ผู้บริจาคสามารถตรวจสอบประกาศรายชื่อนิสิตผู้ได้รับทุนการศึกษาประจำปีอย่างเป็นทางการได้ตลอดเวลา
              </p>
            </div>

            <div className="flex shrink-0 flex-wrap gap-3">
              <a
                href="../#announcements-awarded"
                className="inline-flex items-center justify-center gap-2 rounded-full bg-white px-5 py-3 font-['Prompt',sans-serif] text-sm font-semibold text-[#0B5D7A] shadow-sm transition hover:bg-[#EEF7FA]"
              >
                <Award className="h-4 w-4 text-[#E87524]" />
                <span>ดูประกาศรายชื่อผู้ได้รับทุน</span>
              </a>
              <a
                href="#top"
                className="inline-flex items-center justify-center gap-2 rounded-full border border-white/30 bg-white/10 px-4 py-3 text-sm font-semibold text-white transition hover:bg-white/20"
              >
                <ArrowUp className="h-4 w-4" />
                <span>ขึ้นด้านบน</span>
              </a>
            </div>
          </div>
        </section>
      </main>

      {/* Official NU SocSci Institutional Footer */}
      <footer className="mt-12 border-t-4 border-[#1683B8] bg-[#1F2933] text-white/85">
        <div className="mx-auto grid max-w-6xl gap-8 px-4 py-10 text-sm sm:px-6 md:grid-cols-3">
          <div>
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#1683B8] text-white">
                <Building2 className="h-5 w-5" />
              </div>
              <div>
                <p className="font-['Prompt',sans-serif] font-bold text-white">คณะสังคมศาสตร์</p>
                <p className="text-xs text-[#8AD3F5]">มหาวิทยาลัยนเรศวร</p>
              </div>
            </div>
            <p className="mt-3 flex items-start gap-2 text-xs leading-relaxed text-white/75">
              <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-[#5CC2F2]" />
              <span>
                เลขที่ 99 หมู่ที่ 9 ตำบลท่าโพธิ์ อำเภอเมืองพิษณุโลก จังหวัดพิษณุโลก 65000
              </span>
            </p>
          </div>

          <div>
            <p className="font-['Prompt',sans-serif] font-semibold text-white">ติดต่อสอบถาม</p>
            <ul className="mt-3 space-y-2 text-xs text-white/75">
              <li className="flex items-center gap-2">
                <Phone className="h-3.5 w-3.5 text-[#5CC2F2]" />
                <a href="tel:+6655961999" className="hover:text-white">055-961999 (คณะสังคมศาสตร์)</a>
              </li>
              <li className="flex items-center gap-2">
                <Mail className="h-3.5 w-3.5 text-[#5CC2F2]" />
                <a href="mailto:socialsci@nu.ac.th" className="hover:text-white">socialsci@nu.ac.th</a>
              </li>
            </ul>
          </div>

          <div>
            <p className="font-['Prompt',sans-serif] font-semibold text-white">ลิงก์ที่เกี่ยวข้อง</p>
            <ul className="mt-3 space-y-2 text-xs text-white/75">
              <li>
                <a href="../" className="hover:text-white">ระบบรับสมัครทุนการศึกษา</a>
              </li>
              <li>
                <a href="../#announcements-awarded" className="hover:text-white">ประกาศรายชื่อผู้ได้รับทุนการศึกษา</a>
              </li>
              <li>
                <a href="https://www.socsci.nu.ac.th/" target="_blank" rel="noreferrer" className="hover:text-white">
                  เว็บไซต์คณะสังคมศาสตร์ ม.นเรศวร
                </a>
              </li>
              <li>
                <a href="https://www.facebook.com/fssnu/" target="_blank" rel="noreferrer" className="hover:text-white">
                  Facebook: Faculty of Social Sciences, NU
                </a>
              </li>
              <li>
                <a href="#admin" className="text-[#F5A267] hover:underline">เข้าสู่ระบบสำหรับเจ้าหน้าที่</a>
              </li>
            </ul>
          </div>
        </div>

        <div className="border-t border-white/10 bg-[#172028] py-4 text-center text-xs text-white/60">
          © คณะสังคมศาสตร์ มหาวิทยาลัยนเรศวร · Faculty of Social Sciences, Naresuan University
        </div>
      </footer>
    </div>
  );
};
