import React, { Suspense, useEffect, useState } from 'react';
import type { DonationFormInput, PublicFundSummary, SubmitDonationResult } from './types';
import { fetchPublicFunds } from './donationService';
import { DonationForm } from './form/DonationForm';
import { ThankYouSlipModal } from './form/ThankYouSlipModal';

const ACADEMIC_YEAR = '2569';

/**
 * Lazily loaded so a donor never downloads the staff dashboard, the admin
 * callables or the Firebase Auth popup code. The donation entry is already a
 * separate Vite bundle from the student app; this keeps the donor's half of it
 * small as well.
 */
const DonationAdminDashboard = React.lazy(() => import('./admin/DonationAdminDashboard'));

const isAdminRoute = () => window.location.hash.replace(/^#\/?/, '') === 'admin';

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
  const [funds, setFunds] = useState<PublicFundSummary[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [done, setDone] = useState<{ result: SubmitDonationResult; input: DonationFormInput } | null>(null);
  /**
   * Whether the slip is still on screen. It opens with `done` and closes on
   * the donor's say-so, so it is never torn down by the same render that
   * records the submit -- the defect this separate flag exists to prevent.
   */
  const [slipOpen, setSlipOpen] = useState(false);

  useEffect(() => {
    const onHashChange = () => setAdminRoute(isAdminRoute());
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  useEffect(() => {
    if (adminRoute) return undefined;
    let cancelled = false;
    fetchPublicFunds()
      .then((list) => { if (!cancelled) setFunds(list); })
      .catch((error) => {
        if (cancelled) return;
        setLoadError((error as Error)?.message === 'fund-load-timeout'
          ? 'เชื่อมต่อไม่สำเร็จ กรุณาตรวจสอบอินเทอร์เน็ตแล้วกดรีเฟรชหน้านี้'
          : 'โหลดรายการกองทุนไม่สำเร็จ กรุณาลองรีเฟรชหน้านี้');
      });
    return () => { cancelled = true; };
  }, [adminRoute]);

  if (adminRoute) {
    return (
      <Suspense fallback={<p className="p-8 text-sm text-[#6C6C70]">กำลังโหลดหน้าเจ้าหน้าที่...</p>}>
        <DonationAdminDashboard />
      </Suspense>
    );
  }

  return (
    <main className="mx-auto max-w-3xl px-4 py-10">
      {/* A donation whose slip never reached the bucket is recorded but has no
          evidence behind it. Showing the printable slip anyway told the donor
          the faculty held their image when it did not, so this says what
          happened and what to do, and never opens the slip. */}
      {done && !done.result.slipStored && (
        <div className="mb-6 rounded-2xl border border-[#FF9500] bg-[#FFF8EC] p-4 text-sm">
          <p className="font-semibold text-[#8A4B00]">
            บันทึกการบริจาคเรียบร้อย แต่ระบบเก็บภาพสลิปไม่สำเร็จ
          </p>
          <p className="mt-2 text-[#3C3C43]">
            รายการของท่านถูกบันทึกแล้วด้วยรหัสอ้างอิง{' '}
            <strong className="font-mono">{done.result.referenceCode}</strong>{' '}
            แต่ภาพสลิปยังไม่เข้าระบบ กรุณาเก็บสลิปต้นฉบับไว้
            และแจ้งเจ้าหน้าที่คณะพร้อมรหัสอ้างอิงนี้เพื่อส่งสลิปอีกครั้ง
            <strong> กรุณาอย่ากรอกแบบฟอร์มใหม่</strong> เพราะยอดจะถูกนับซ้ำ
          </p>
        </div>
      )}
      {done && done.result.slipStored && slipOpen && (
        <ThankYouSlipModal
          result={done.result}
          fund={funds?.find((item) => item.id === done.input.fundId)}
          input={done.input}
          onClose={() => setSlipOpen(false)}
        />
      )}
      <header>
        <h1 className="text-2xl font-semibold text-[#1C1C1E]">ร่วมบริจาคเพื่อทุนการศึกษา</h1>
        <p className="mt-2 text-sm text-[#3C3C43]">
          คณะสังคมศาสตร์ มหาวิทยาลัยนเรศวร · ปีการศึกษา {ACADEMIC_YEAR}
        </p>
      </header>

      <section className="mt-8">
        {done ? (
          <div className="rounded-xl border border-[#34C759] bg-[#F2FFF5] p-6">
            <h2 className="text-lg font-semibold text-[#1C1C1E]">บันทึกการบริจาคเรียบร้อย</h2>
            <p className="mt-2 text-sm text-[#3C3C43]">
              รหัสอ้างอิง <span className="font-mono font-semibold">{done.result.referenceCode}</span>
            </p>
            <p className="mt-1 text-sm text-[#3C3C43]">
              จำนวนเงิน {done.result.amountThaiText}
            </p>
            <button type="button" onClick={() => setSlipOpen(true)}
              className="mt-4 rounded-xl bg-[#007AFF] px-4 py-2.5 text-sm font-semibold text-white">
              เปิดใบขอบคุณเพื่อพิมพ์อีกครั้ง
            </button>
          </div>
        ) : loadError ? (
          <p className="rounded-xl border border-[#FF3B30] bg-[#FFF5F5] p-4 text-sm text-[#C62828]">{loadError}</p>
        ) : funds === null ? (
          <p className="text-sm text-[#6C6C70]">กำลังโหลดรายการกองทุน...</p>
        ) : funds.length === 0 ? (
          <p className="rounded-xl bg-[#F2F2F7] p-4 text-sm text-[#3C3C43]">
            ยังไม่มีกองทุนที่เปิดรับบริจาคในขณะนี้
          </p>
        ) : (
          <DonationForm
            funds={funds}
            academicYear={ACADEMIC_YEAR}
            onDone={(result, input) => { setDone({ result, input }); setSlipOpen(true); }}
          />
        )}
      </section>
    </main>
  );
};
