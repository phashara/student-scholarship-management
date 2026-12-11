import React, { Suspense, useCallback, useEffect, useState } from 'react';
import { onAuthStateChanged, GoogleAuthProvider, signInWithPopup, signOut, type User } from 'firebase/auth';
import { auth } from '../../firebase';
import {
  NEXT_STATUSES, WORKFLOW_LABELS, listDonations, listFundsForAdmin,
  loadTaxDetails, releaseSlipHash, satangToBaht, setWorkflowStatus,
  type AdminFund, type DonationRow, type TaxDetails,
} from '../adminService';
import { AmendDonationModal } from './AmendDonationModal';
import { FundManagementSection } from './FundManagementSection';

/** Lazy: the print path pulls in Firebase Storage, which most sessions on this
 * page never touch. */
const DonationIntakePrintModal = React.lazy(() => import('./DonationIntakePrintModal'));
const DonationSlipAttachModal = React.lazy(() => import('./DonationSlipAttachModal'));

/**
 * Printed only when a fund has no header of its own. The per-fund value is
 * what staff configure, and the donation's own academicYear is what belongs on
 * its form -- a constant here would still say 2569 in 2570, on a document that
 * reaches the finance division.
 */
const FALLBACK_PRINT_HEADER = 'คณะสังคมศาสตร์ มหาวิทยาลัยนเรศวร';

const control = 'rounded-lg border border-[#C7C7CC] px-3 py-2 text-sm';

export const DonationAdminDashboard: React.FC = () => {
  const [user, setUser] = useState<User | null | undefined>(undefined);
  const [rows, setRows] = useState<DonationRow[] | null>(null);
  const [funds, setFunds] = useState<AdminFund[]>([]);
  /**
   * upsertScholarshipFund is super-admin only, while this dashboard opens for
   * anyone with donation_admin. Showing the form to someone who cannot save it
   * means they fill in a fund and lose the work to a permission-denied.
   */
  const [canManageFunds, setCanManageFunds] = useState(false);
  const [statusFilter, setStatusFilter] = useState('');
  const [fundFilter, setFundFilter] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [amending, setAmending] = useState<DonationRow | null>(null);
  const [printing, setPrinting] = useState<DonationRow | null>(null);
  const [attaching, setAttaching] = useState<DonationRow | null>(null);
  /** Held in component state only, never cached: it is fetched per view and
   * every fetch is audited server-side. */
  const [taxShown, setTaxShown] = useState<{ id: string; details: TaxDetails | null } | null>(null);

  useEffect(() => onAuthStateChanged(auth, setUser), []);

  const reload = useCallback(async () => {
    setError(null);
    try {
      setRows(await listDonations({ status: statusFilter || undefined, fundId: fundFilter || undefined }));
    } catch (e) {
      setRows([]);
      setError((e as { message?: string })?.message || 'โหลดรายการบริจาคไม่สำเร็จ — บัญชีนี้อาจไม่มีสิทธิ์');
    }
  }, [statusFilter, fundFilter]);

  useEffect(() => { if (user) reload(); }, [user, reload]);

  useEffect(() => {
    if (!user) { setCanManageFunds(false); return; }
    let cancelled = false;
    user.getIdTokenResult()
      .then((token) => { if (!cancelled) setCanManageFunds(token.claims.admin === true); })
      .catch(() => { if (!cancelled) setCanManageFunds(false); });
    return () => { cancelled = true; };
  }, [user]);
  useEffect(() => {
    if (!user) return;
    listFundsForAdmin()
      .then(setFunds)
      .catch(() => setFunds([]));
  }, [user]);

  const move = async (row: DonationRow, toStatus: string) => {
    const memo = toStatus === 'memo_forwarded'
      ? window.prompt('เลขที่บันทึกข้อความที่ส่งกองคลัง (ไม่บังคับ)') || undefined
      : undefined;
    setBusyId(row.id);
    setError(null);
    try {
      await setWorkflowStatus({ donationId: row.id, toStatus, internalMemoRef: memo });
      await reload();
    } catch (e) {
      setError((e as { message?: string })?.message || 'เปลี่ยนสถานะไม่สำเร็จ');
    } finally { setBusyId(null); }
  };

  const showTax = async (row: DonationRow) => {
    setError(null);
    try {
      // The only route to this data. donation_tax_details is read:if false for
      // every client, and this call writes an audit record in the same
      // transaction as the read (spec 6.4).
      const { data } = await loadTaxDetails({ donationId: row.id, purpose: 'view' });
      setTaxShown({ id: row.id, details: data.taxDetails });
    } catch (e) {
      setError((e as { message?: string })?.message || 'ดูข้อมูลใบเสร็จไม่สำเร็จ');
    }
  };

  const release = async (row: DonationRow) => {
    const reason = window.prompt('เหตุผลที่ปลดล็อกสลิป (บังคับ)');
    if (!reason?.trim()) return;
    setBusyId(row.id);
    try {
      await releaseSlipHash({ donationId: row.id, reason: reason.trim() });
      setError(null);
    } catch (e) {
      setError((e as { message?: string })?.message || 'ปลดล็อกสลิปไม่สำเร็จ');
    } finally { setBusyId(null); }
  };

  if (user === undefined) return <p className="p-8 text-sm text-[#6C6C70]">กำลังตรวจสอบสิทธิ์...</p>;

  if (!user) {
    return (
      <div className="mx-auto max-w-md p-8 text-center">
        <h1 className="text-xl font-semibold">ระบบจัดการการบริจาค</h1>
        <p className="mt-2 text-sm text-[#3C3C43]">สำหรับเจ้าหน้าที่ของคณะเท่านั้น</p>
        <button type="button"
          onClick={() => signInWithPopup(auth, new GoogleAuthProvider()).catch(() => setError('เข้าสู่ระบบไม่สำเร็จ'))}
          className="mt-6 w-full rounded-xl bg-[#007AFF] px-4 py-3 font-semibold text-white">
          เข้าสู่ระบบด้วยบัญชีมหาวิทยาลัย
        </button>
        {error && <p className="mt-3 text-sm text-[#FF3B30]">{error}</p>}
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-6xl p-6">
      {amending && (
        <AmendDonationModal donation={amending} onClose={() => setAmending(null)} onSaved={reload} />
      )}
      {attaching && (
        <Suspense fallback={null}>
          <DonationSlipAttachModal
            donation={attaching}
            onClose={() => setAttaching(null)}
            onSaved={reload}
          />
        </Suspense>
      )}
      {printing && (
        <Suspense fallback={null}>
          <DonationIntakePrintModal
            donation={printing}
            fundTitle={String(funds.find((f) => f.id === printing.fundId)?.title || printing.fundId)}
            printHeaderOrgName={
              String(funds.find((f) => f.id === printing.fundId)?.printHeaderOrgName
                || FALLBACK_PRINT_HEADER)
            }
            academicYear={printing.academicYear}
            actorEmail={user.email || ''}
            onClose={() => setPrinting(null)}
          />
        </Suspense>
      )}

      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-xl font-semibold">ระบบจัดการการบริจาค</h1>
        <div className="flex items-center gap-3 text-sm">
          <span className="text-[#6C6C70]">{user.email}</span>
          <button type="button" className="text-[#007AFF]" onClick={() => signOut(auth)}>ออกจากระบบ</button>
        </div>
      </header>

      <div className="mt-5 flex flex-wrap gap-3">
        <select className={control} value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
          <option value="">ทุกสถานะ</option>
          {Object.entries(WORKFLOW_LABELS).map(([key, label]) => (
            <option key={key} value={key}>{label}</option>
          ))}
        </select>
        <select className={control} value={fundFilter} onChange={(e) => setFundFilter(e.target.value)}>
          <option value="">ทุกกองทุน</option>
          {funds.map((fund) => <option key={fund.id} value={fund.id}>{String(fund.title)}</option>)}
        </select>
        <button type="button" className={control} onClick={reload}>รีเฟรช</button>
      </div>

      {error && <p className="mt-4 rounded-xl bg-[#FFF5F5] p-3 text-sm text-[#C62828]">{error}</p>}

      {taxShown && (
        <div className="mt-4 rounded-xl border border-[#FF9500] bg-[#FFF8EC] p-4 text-sm">
          <div className="flex items-start justify-between gap-3">
            <p className="font-semibold">ข้อมูลสำหรับออกใบเสร็จ — การเปิดดูครั้งนี้ถูกบันทึกไว้</p>
            <button type="button" className="text-[#007AFF]" onClick={() => setTaxShown(null)}>ปิด</button>
          </div>
          {taxShown.details ? (
            <dl className="mt-2 grid gap-1 sm:grid-cols-2">
              {Object.entries(taxShown.details).map(([key, value]) => (
                <div key={key} className="flex gap-2">
                  <dt className="text-[#6C6C70]">{key}</dt>
                  <dd className="font-medium">{value}</dd>
                </div>
              ))}
            </dl>
          ) : (
            <p className="mt-2">รายการนี้ไม่ได้ขอใบเสร็จลดหย่อนภาษี</p>
          )}
        </div>
      )}

      <div className="mt-4 overflow-x-auto rounded-xl border border-[#E5E5EA]">
        <table className="w-full text-sm">
          <thead className="bg-[#F2F2F7] text-left">
            <tr>
              <th className="px-3 py-2">รหัสอ้างอิง</th>
              <th className="px-3 py-2">ผู้บริจาค</th>
              <th className="px-3 py-2">ยอด (บาท)</th>
              <th className="px-3 py-2">วันเวลาโอน</th>
              <th className="px-3 py-2">สถานะ</th>
              <th className="px-3 py-2">การทำงาน</th>
            </tr>
          </thead>
          <tbody>
            {rows === null ? (
              <tr><td className="px-3 py-6 text-[#6C6C70]" colSpan={6}>กำลังโหลด...</td></tr>
            ) : rows.length === 0 ? (
              <tr><td className="px-3 py-6 text-[#6C6C70]" colSpan={6}>ไม่มีรายการตามเงื่อนไขนี้</td></tr>
            ) : rows.map((row) => (
              <tr key={row.id} className="border-t border-[#E5E5EA] align-top">
                <td className="px-3 py-2 font-mono text-xs">{row.referenceCode}</td>
                <td className="px-3 py-2">
                  {row.donorDisplayName}
                  {row.hasTaxDetails && (
                    <button type="button" className="ml-2 text-xs text-[#007AFF]" onClick={() => showTax(row)}>
                      ดูข้อมูลใบเสร็จ
                    </button>
                  )}
                </td>
                <td className="px-3 py-2">{satangToBaht(row.amountSatang)}</td>
                <td className="px-3 py-2 whitespace-nowrap">{row.transferDate} {row.transferTime}</td>
                <td className="px-3 py-2">
                  {WORKFLOW_LABELS[row.workflowStatus] || row.workflowStatus}
                  {row.isCountedInFundPool && <span className="ml-1 text-xs text-[#34C759]">นับแล้ว</span>}
                </td>
                <td className="px-3 py-2">
                  <div className="flex flex-wrap gap-2 text-xs">
                    {(NEXT_STATUSES[row.workflowStatus] || []).map((next) => (
                      <button key={next} type="button" disabled={busyId === row.id}
                        onClick={() => move(row, next)}
                        className="rounded-lg border border-[#C7C7CC] px-2 py-1 disabled:opacity-50">
                        → {WORKFLOW_LABELS[next]}
                      </button>
                    ))}
                    <button type="button" className="text-[#007AFF]" onClick={() => setPrinting(row)}>
                      พิมพ์แบบฟอร์ม
                    </button>
                    {/* Only on a donation whose slip never reached the bucket.
                        Everywhere else the record already has its evidence, and
                        a button to replace it would be an invitation. */}
                    {row.slipStorageError && (
                      <button type="button" className="font-semibold text-[#C2410C]"
                        onClick={() => setAttaching(row)}>
                        แนบสลิป
                      </button>
                    )}
                    <button type="button" className="text-[#007AFF]" onClick={() => setAmending(row)}>
                      แก้ไข{row.amendmentCount ? ` (${row.amendmentCount})` : ''}
                    </button>
                    {/* Only on a rejected donation: the callable refuses
                        otherwise, and a button that is always there invites the
                        mis-click that double-counts a transfer. */}
                    {row.workflowStatus === 'rejected' && (
                      <button type="button" className="text-[#FF9500]" disabled={busyId === row.id}
                        onClick={() => release(row)}>
                        ปลดล็อกสลิป
                      </button>
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {canManageFunds && <FundManagementSection />}
    </div>
  );
};

export default DonationAdminDashboard;
