import React, { Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged, GoogleAuthProvider, signInWithPopup, signOut, type User } from 'firebase/auth';
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  FileEdit,
  FileText,
  HeartHandshake,
  Lock,
  LogOut,
  Paperclip,
  Printer,
  RefreshCw,
  Search,
  ShieldAlert,
  Unlock,
  Wallet,
  X,
} from 'lucide-react';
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

const TAX_FIELD_LABELS: Record<string, string> = {
  entityType: 'ประเภทผู้บริจาค',
  taxReceiptName: 'ชื่อสำหรับออกใบเสร็จ',
  taxId: 'เลขประจำตัวผู้เสียภาษี',
  receiptDeliveryAddress: 'ที่อยู่จัดส่งเอกสาร',
  phone: 'หมายเลขโทรศัพท์',
  deliveryPreference: 'ช่องทางรับเอกสาร',
};

const TAX_VALUE_LABELS: Record<string, string> = {
  individual: 'บุคคลธรรมดา',
  juristic: 'นิติบุคคล',
  postal: 'ส่งทางไปรษณีย์',
  pickup: 'มารับเองที่คณะ',
  email: 'ส่งทางอีเมล',
};

const STATUS_BADGE: Record<string, string> = {
  submitted: 'bg-[#FF9500]/12 text-[#B25E00] border-[#FF9500]/25',
  verified_in_faculty: 'bg-[#007AFF]/12 text-[#0055B3] border-[#007AFF]/25',
  memo_forwarded: 'bg-[#34C759]/12 text-[#1E7E34] border-[#34C759]/25',
  rejected: 'bg-[#FF3B30]/12 text-[#C62828] border-[#FF3B30]/25',
};

const control =
  'rounded-xl border border-[#D1D1D6] bg-white px-3.5 py-2 text-sm text-[#1C1C1E] transition focus:border-[#007AFF] focus:ring-2 focus:ring-[#007AFF]/15 focus:outline-none';

type PromptDialogState =
  | { kind: 'memo'; row: DonationRow; toStatus: string }
  | { kind: 'release'; row: DonationRow }
  | null;

const isDevPreviewHash = () =>
  import.meta.env.DEV && window.location.hash.includes('preview=1');

const DEV_PREVIEW_FUNDS: AdminFund[] = [
  {
    id: 'fund-demo-1',
    title: 'ทุนสำหรับนิสิตที่ขาดแคลนทุนทรัพย์',
    fundType: 'general_pool',
    status: 'active',
    targetAmount: 20_000_000,
    initialCarryOverAmount: 5_000_000,
    totalConfirmedAmount: 4_550_000,
    confirmedDonorCount: 12,
    printHeaderOrgName: 'คณะสังคมศาสตร์ มหาวิทยาลัยนเรศวร',
  },
];

const DEV_PREVIEW_ROWS: DonationRow[] = [
  {
    id: 'demo-1',
    referenceCode: 'DN-2569-0101',
    fundId: 'fund-demo-1',
    academicYear: '2569',
    taxTrack: 'tax_deduction',
    donorDisplayName: 'ดร.สมชาย ใจดี (ตัวอย่าง)',
    amountSatang: 500_000,
    amountThaiText: 'ห้าพันบาทถ้วน',
    transferDate: '2026-12-14',
    transferTime: '09:15',
    workflowStatus: 'submitted',
    isCountedInFundPool: false,
    hasTaxDetails: true,
    slipStoragePath: 'donation_slips/demo-1.jpg',
    amendmentCount: 0,
  },
  {
    id: 'demo-2',
    referenceCode: 'DN-2569-0102',
    fundId: 'fund-demo-1',
    academicYear: '2569',
    taxTrack: 'no_tax_deduction',
    donorDisplayName: 'คุณวิภา ศิษย์เก่ารัฐศาสตร์ (ตัวอย่าง)',
    amountSatang: 200_000,
    amountThaiText: 'สองพันบาทถ้วน',
    transferDate: '2026-12-13',
    transferTime: '14:40',
    workflowStatus: 'verified_in_faculty',
    isCountedInFundPool: true,
    hasTaxDetails: true,
    slipStoragePath: 'donation_slips/demo-2.jpg',
    amendmentCount: 1,
  },
  {
    id: 'demo-3',
    referenceCode: 'DN-2569-0103',
    fundId: 'fund-demo-1',
    academicYear: '2569',
    taxTrack: 'tax_deduction',
    donorDisplayName: 'บริษัท สังคมศาสตร์พัฒนา จำกัด (ตัวอย่าง)',
    amountSatang: 1_000_000,
    amountThaiText: 'หนึ่งหมื่นบาทถ้วน',
    transferDate: '2026-12-12',
    transferTime: '11:05',
    workflowStatus: 'memo_forwarded',
    isCountedInFundPool: true,
    hasTaxDetails: true,
    slipStoragePath: 'donation_slips/demo-3.jpg',
    internalMemoRef: 'อว 0603.12/145',
    amendmentCount: 0,
  },
  {
    id: 'demo-4',
    referenceCode: 'DN-2569-0104',
    fundId: 'fund-demo-1',
    academicYear: '2569',
    taxTrack: 'no_tax_deduction',
    donorDisplayName: 'คุณกานดา ทดสอบสลิปหาย (ตัวอย่าง)',
    amountSatang: 100_000,
    amountThaiText: 'หนึ่งพันบาทถ้วน',
    transferDate: '2026-12-11',
    transferTime: '16:20',
    workflowStatus: 'submitted',
    isCountedInFundPool: false,
    hasTaxDetails: false,
    slipStoragePath: '',
    slipStorageError: 'demo: object not stored',
    amendmentCount: 0,
  },
];

export const DonationAdminDashboard: React.FC = () => {
  const [devPreview, setDevPreview] = useState(isDevPreviewHash);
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
  const [searchQuery, setSearchQuery] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [amending, setAmending] = useState<DonationRow | null>(null);
  const [printing, setPrinting] = useState<DonationRow | null>(null);
  const [attaching, setAttaching] = useState<DonationRow | null>(null);
  const [promptDialog, setPromptDialog] = useState<PromptDialogState>(null);
  const [promptInput, setPromptInput] = useState('');
  const [copiedLineId, setCopiedLineId] = useState<string | null>(null);
  /** Held in component state only, never cached: it is fetched per view and
   * every fetch is audited server-side. */
  const [taxShown, setTaxShown] = useState<{ id: string; referenceCode: string; details: TaxDetails | null } | null>(null);

  useEffect(() => onAuthStateChanged(auth, setUser), []);

  useEffect(() => {
    if (!import.meta.env.DEV) return undefined;
    const onHash = () => setDevPreview(isDevPreviewHash());
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  const reload = useCallback(async () => {
    setError(null);
    if (import.meta.env.DEV && devPreview) {
      setRows(DEV_PREVIEW_ROWS.filter((r) =>
        (!statusFilter || r.workflowStatus === statusFilter)
        && (!fundFilter || r.fundId === fundFilter),
      ));
      return;
    }
    try {
      setRows(await listDonations({ status: statusFilter || undefined, fundId: fundFilter || undefined }));
    } catch (e) {
      setRows([]);
      setError((e as { message?: string })?.message || 'โหลดรายการบริจาคไม่สำเร็จ — บัญชีนี้อาจไม่มีสิทธิ์');
    }
  }, [statusFilter, fundFilter, devPreview]);

  useEffect(() => {
    if (import.meta.env.DEV && devPreview) {
      setFunds(DEV_PREVIEW_FUNDS);
      setCanManageFunds(false);
      void reload();
      return;
    }
    if (user) void reload();
  }, [user, reload, devPreview]);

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

  const executeMove = async (row: DonationRow, toStatus: string, internalMemoRef?: string) => {
    setBusyId(row.id);
    setError(null);
    try {
      await setWorkflowStatus({ donationId: row.id, toStatus, internalMemoRef });
      await reload();
    } catch (e) {
      setError((e as { message?: string })?.message || 'เปลี่ยนสถานะไม่สำเร็จ');
    } finally { setBusyId(null); }
  };

  const move = (row: DonationRow, toStatus: string) => {
    if (toStatus === 'memo_forwarded') {
      setPromptInput('');
      setPromptDialog({ kind: 'memo', row, toStatus });
      return;
    }
    void executeMove(row, toStatus);
  };

  const showTax = async (row: DonationRow) => {
    setError(null);
    if (import.meta.env.DEV && devPreview) {
      setTaxShown({
        id: row.id,
        referenceCode: row.referenceCode,
        details: row.taxTrack === 'tax_deduction'
          ? {
              entityType: row.referenceCode.endsWith('0103') ? 'juristic' : 'individual',
              taxReceiptName: row.donorDisplayName,
              taxId: '1-6501-00000-00-0 (ตัวอย่าง)',
              receiptDeliveryAddress: '99 หมู่ 9 ต.ท่าโพธิ์ อ.เมือง จ.พิษณุโลก 65000 (ตัวอย่าง)',
              phone: '081-234-5678',
              deliveryPreference: 'postal',
            }
          : {
              entityType: '',
              taxReceiptName: row.donorDisplayName,
              taxId: '',
              receiptDeliveryAddress: '99 หมู่ 9 ต.ท่าโพธิ์ อ.เมือง จ.พิษณุโลก 65000 (ตัวอย่าง)',
              phone: '081-234-5678',
              deliveryPreference: '',
            },
      });
      return;
    }
    try {
      // The only route to this data. donation_tax_details is read:if false for
      // every client, and this call writes an audit record in the same
      // transaction as the read (spec 6.4).
      const { data } = await loadTaxDetails({ donationId: row.id, purpose: 'view' });
      setTaxShown({ id: row.id, referenceCode: row.referenceCode, details: data.taxDetails });
    } catch (e) {
      setError((e as { message?: string })?.message || 'ดูข้อมูลใบเสร็จไม่สำเร็จ');
    }
  };

  const release = (row: DonationRow) => {
    setPromptInput('');
    setPromptDialog({ kind: 'release', row });
  };

  const submitPromptDialog = async () => {
    if (!promptDialog) return;
    const trimmed = promptInput.trim();
    if (promptDialog.kind === 'memo') {
      const { row, toStatus } = promptDialog;
      setPromptDialog(null);
      await executeMove(row, toStatus, trimmed || undefined);
      return;
    }
    if (!trimmed) {
      setError('กรุณาระบุเหตุผลที่ปลดล็อกสลิป');
      return;
    }
    const { row } = promptDialog;
    setPromptDialog(null);
    setBusyId(row.id);
    try {
      await releaseSlipHash({ donationId: row.id, reason: trimmed });
      setError(null);
    } catch (e) {
      setError((e as { message?: string })?.message || 'ปลดล็อกสลิปไม่สำเร็จ');
    } finally { setBusyId(null); }
  };

  /** Copies a zero-PII notification snippet staff can paste into the faculty LINE group. */
  const copyLineSummary = async (row: DonationRow) => {
    const fundName = String(funds.find((f) => f.id === row.fundId)?.title || row.fundId);
    const statusLabel = WORKFLOW_LABELS[row.workflowStatus] || row.workflowStatus;
    const lines = [
      `[แจ้งรายการบริจาคทุนการศึกษา คณะสังคมศาสตร์]`,
      `รหัสอ้างอิง: ${row.referenceCode}`,
      `กองทุน: ${fundName}`,
      `ยอดเงิน: ${satangToBaht(row.amountSatang)} บาท`,
      `วันเวลาโอน: ${row.transferDate} ${row.transferTime}`,
      `ประเภท: ${row.taxTrack === 'tax_deduction' ? 'ขอใช้สิทธิ์ลดหย่อนภาษี' : 'ทั่วไป (ออกใบเสร็จปกติ)'}`,
      `สถานะ: ${statusLabel}`,
    ];
    try {
      await navigator.clipboard.writeText(lines.join('\n'));
      setCopiedLineId(row.id);
      window.setTimeout(() => setCopiedLineId((cur) => (cur === row.id ? null : cur)), 2000);
    } catch {
      setError('คัดลอกข้อความไม่สำเร็จ');
    }
  };

  const filteredRows = useMemo(() => {
    if (!rows) return null;
    const q = searchQuery.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter((r) =>
      r.referenceCode.toLowerCase().includes(q)
      || r.donorDisplayName.toLowerCase().includes(q),
    );
  }, [rows, searchQuery]);

  const kpis = useMemo(() => {
    const list = rows || [];
    const countedSatang = list
      .filter((r) => r.isCountedInFundPool)
      .reduce((sum, r) => sum + Number(r.amountSatang || 0), 0);
    const pendingCount = list.filter((r) => r.workflowStatus === 'submitted').length;
    const processedCount = list.filter((r) =>
      r.workflowStatus === 'verified_in_faculty' || r.workflowStatus === 'memo_forwarded',
    ).length;
    const slipErrorCount = list.filter((r) => Boolean(r.slipStorageError)).length;
    return { countedSatang, pendingCount, processedCount, slipErrorCount };
  }, [rows]);

  if (user === undefined && !(import.meta.env.DEV && devPreview)) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F2F2F7] p-8">
        <div className="flex items-center gap-3 rounded-2xl border border-black/[0.06] bg-white px-5 py-3.5 text-sm text-[#6C6C70] shadow-sm">
          <RefreshCw className="h-4 w-4 animate-spin text-[#5856D6]" />
          <span>กำลังตรวจสอบสิทธิ์...</span>
        </div>
      </div>
    );
  }

  if (!user && !(import.meta.env.DEV && devPreview)) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F2F2F7] p-4">
        <div className="w-full max-w-md rounded-[28px] border border-black/[0.08] bg-white p-7 text-center shadow-xl">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-[20px] bg-gradient-to-tr from-[#5856D6] to-[#007AFF] text-white shadow-lg shadow-[#5856D6]/25">
            <Lock className="h-7 w-7" />
          </div>
          <h1 className="mt-4 font-['Prompt',sans-serif] text-xl font-bold text-[#1C1C1E]">
            ระบบจัดการการบริจาค
          </h1>
          <p className="mt-1.5 text-sm text-[#6C6C70]">
            สำหรับเจ้าหน้าที่ของคณะสังคมศาสตร์ มหาวิทยาลัยนเรศวรเท่านั้น
          </p>
          <button
            type="button"
            onClick={() => signInWithPopup(auth, new GoogleAuthProvider()).catch(() => setError('เข้าสู่ระบบไม่สำเร็จ'))}
            className="mt-6 w-full rounded-full bg-[#5856D6] px-5 py-3.5 font-['Prompt',sans-serif] text-sm font-semibold text-white shadow-md shadow-[#5856D6]/25 transition hover:bg-[#4745BE]"
          >
            เข้าสู่ระบบด้วยบัญชีมหาวิทยาลัย
          </button>
          {import.meta.env.DEV && (
            <button
              type="button"
              onClick={() => setDevPreview(true)}
              className="mt-3 w-full rounded-full border border-[#D1D1D6] bg-[#F2F2F7] px-5 py-2.5 text-xs font-semibold text-[#3C3C43] transition hover:bg-[#E5E5EA]"
            >
              ดูตัวอย่างหน้าแดชบอร์ด (ข้อมูลจำลอง — เฉพาะ Dev)
            </button>
          )}
          {error && <p className="mt-3 text-sm font-medium text-[#FF3B30]">{error}</p>}
          <a
            href="#"
            className="mt-5 inline-flex items-center gap-1.5 text-xs font-medium text-[#007AFF] hover:underline"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>กลับไปหน้าผู้บริจาค</span>
          </a>
        </div>
      </div>
    );
  }

  const effectiveEmail = user?.email || 'preview-staff@nu.ac.th (Dev Preview)';

  return (
    <div className="min-h-screen bg-[#F2F2F7] text-[#1C1C1E]">
      {/* Sticky Admin Header */}
      <nav className="sticky top-0 z-30 border-b border-black/[0.06] bg-white/85 backdrop-blur-xl">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-tr from-[#5856D6] to-[#007AFF] text-white shadow-sm">
              <HeartHandshake className="h-5 w-5" />
            </div>
            <div>
              <h1 className="font-['Prompt',sans-serif] text-base font-bold text-[#1C1C1E]">
                ระบบจัดการการบริจาค
              </h1>
              <p className="text-[11px] text-[#6C6C70]">คณะสังคมศาสตร์ มหาวิทยาลัยนเรศวร</p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <a
              href="#"
              className="inline-flex items-center gap-1.5 rounded-full border border-black/[0.08] bg-white px-3 py-1.5 font-medium text-[#3C3C43] transition hover:bg-[#F2F2F7]"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>หน้าผู้บริจาค</span>
            </a>
            <span className="hidden rounded-full bg-[#F2F2F7] px-3 py-1.5 text-[#6C6C70] sm:inline">
              {effectiveEmail}
            </span>
            {import.meta.env.DEV && devPreview ? (
              <button
                type="button"
                onClick={() => setDevPreview(false)}
                className="inline-flex items-center gap-1.5 rounded-full bg-[#FF9500]/15 px-3 py-1.5 font-semibold text-[#B25E00] transition hover:bg-[#FF9500]/25"
              >
                <LogOut className="h-3.5 w-3.5" />
                <span>ออกจากโหมดพรีวิว</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => signOut(auth)}
                className="inline-flex items-center gap-1.5 rounded-full bg-[#FF3B30]/10 px-3 py-1.5 font-semibold text-[#C62828] transition hover:bg-[#FF3B30]/15"
              >
                <LogOut className="h-3.5 w-3.5" />
                <span>ออกจากระบบ</span>
              </button>
            )}
          </div>
        </div>
      </nav>

      {/* Modals */}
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
            actorEmail={effectiveEmail}
            devPreview={import.meta.env.DEV && devPreview}
            onClose={() => setPrinting(null)}
          />
        </Suspense>
      )}

      {/* Clean Dialog Modal replacing window.prompt() */}
      {promptDialog && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm">
          <div role="dialog" aria-modal="true" className="w-full max-w-md rounded-[24px] border border-black/[0.08] bg-white p-6 shadow-2xl">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="font-['Prompt',sans-serif] text-base font-bold text-[#1C1C1E]">
                  {promptDialog.kind === 'memo'
                    ? 'บันทึกการส่งเอกสารถึงกองคลัง'
                    : 'ปลดล็อกสลิปการโอนเงิน'}
                </h2>
                <p className="mt-0.5 font-mono text-xs text-[#6C6C70]">
                  {promptDialog.row.referenceCode} · {promptDialog.row.donorDisplayName}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPromptDialog(null)}
                aria-label="ปิด"
                className="rounded-full p-1.5 text-[#8E8E93] hover:bg-black/5 hover:text-[#1C1C1E]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <label className="mt-4 block text-sm font-medium text-[#1C1C1E]">
              {promptDialog.kind === 'memo'
                ? 'เลขที่บันทึกข้อความที่ส่งกองคลัง (ไม่บังคับ)'
                : 'เหตุผลที่ปลดล็อกสลิป (บังคับ)'}
              <input
                type="text"
                autoFocus
                value={promptInput}
                onChange={(e) => setPromptInput(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Enter') void submitPromptDialog(); }}
                placeholder={promptDialog.kind === 'memo'
                  ? 'เช่น อว 0603.xx/1234'
                  : 'เช่น ผู้บริจาคโอนจริงแต่กรอกข้อมูลผิดรอบแรก'}
                className={`${control} mt-1.5 w-full`}
              />
            </label>

            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setPromptDialog(null)}
                className="rounded-xl border border-[#D1D1D6] px-4 py-2 text-sm font-medium text-[#3C3C43] hover:bg-[#F2F2F7]"
              >
                ยกเลิก
              </button>
              <button
                type="button"
                onClick={() => void submitPromptDialog()}
                className="rounded-xl bg-[#007AFF] px-4 py-2 text-sm font-semibold text-white hover:bg-[#0066D6]"
              >
                ยืนยัน
              </button>
            </div>
          </div>
        </div>
      )}

      <main className="mx-auto max-w-6xl px-4 py-6 sm:px-6">
        {import.meta.env.DEV && devPreview && (
          <div className="mb-4 rounded-2xl border border-[#5856D6]/30 bg-[#5856D6]/10 px-4 py-3 text-xs font-medium text-[#3F3D99]">
            กำลังแสดงผลในโหมดพรีวิว UI ด้วยข้อมูลจำลอง (ทำงานเฉพาะเครื่องพัฒนา ไม่ติดขึ้น production)
          </div>
        )}
        {/* KPI Summary Cards */}
        <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-[22px] border border-black/[0.06] bg-white p-4 shadow-sm">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-[#6C6C70]">ยอดที่นับเข้ากองทุนแล้ว</span>
              <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#007AFF]/10 text-[#007AFF]">
                <Wallet className="h-4 w-4" />
              </div>
            </div>
            <p className="mt-2 font-['Prompt',sans-serif] text-xl font-bold tabular-nums text-[#1C1C1E]">
              ฿{satangToBaht(kpis.countedSatang)}
            </p>
          </div>

          <div className="rounded-[22px] border border-black/[0.06] bg-white p-4 shadow-sm">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-[#6C6C70]">รอตรวจสอบ</span>
              <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#FF9500]/12 text-[#B25E00]">
                <Clock className="h-4 w-4" />
              </div>
            </div>
            <p className="mt-2 font-['Prompt',sans-serif] text-xl font-bold tabular-nums text-[#1C1C1E]">
              {kpis.pendingCount} <span className="text-xs font-normal text-[#6C6C70]">รายการ</span>
            </p>
          </div>

          <div className="rounded-[22px] border border-black/[0.06] bg-white p-4 shadow-sm">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-[#6C6C70]">ยืนยัน / ส่งกองคลังแล้ว</span>
              <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#34C759]/12 text-[#248A3D]">
                <CheckCircle2 className="h-4 w-4" />
              </div>
            </div>
            <p className="mt-2 font-['Prompt',sans-serif] text-xl font-bold tabular-nums text-[#1C1C1E]">
              {kpis.processedCount} <span className="text-xs font-normal text-[#6C6C70]">รายการ</span>
            </p>
          </div>

          <div className={`rounded-[22px] border p-4 shadow-sm ${
            kpis.slipErrorCount > 0
              ? 'border-[#FF9500]/40 bg-[#FFF8EC]'
              : 'border-black/[0.06] bg-white'
          }`}>
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-[#6C6C70]">รายการที่สลิปมีปัญหา</span>
              <div className={`flex h-8 w-8 items-center justify-center rounded-xl ${
                kpis.slipErrorCount > 0 ? 'bg-[#FF9500]/20 text-[#B25E00]' : 'bg-[#F2F2F7] text-[#8E8E93]'
              }`}>
                <ShieldAlert className="h-4 w-4" />
              </div>
            </div>
            <p className={`mt-2 font-['Prompt',sans-serif] text-xl font-bold tabular-nums ${
              kpis.slipErrorCount > 0 ? 'text-[#B25E00]' : 'text-[#1C1C1E]'
            }`}>
              {kpis.slipErrorCount} <span className="text-xs font-normal text-[#6C6C70]">รายการ</span>
            </p>
          </div>
        </section>

        {/* Filters & Search */}
        <section className="mt-5 rounded-[24px] border border-black/[0.06] bg-white p-4 shadow-sm sm:p-5">
          <div className="flex flex-wrap items-center gap-3">
            <div className="relative min-w-[200px] flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#8E8E93]" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="ค้นหารหัสอ้างอิง หรือชื่อผู้บริจาค..."
                className={`${control} w-full pl-9`}
              />
            </div>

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

            <button
              type="button"
              onClick={reload}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#D1D1D6] bg-white px-3.5 py-2 text-sm font-medium text-[#1C1C1E] transition hover:bg-[#F2F2F7]"
            >
              <RefreshCw className="h-4 w-4 text-[#007AFF]" />
              <span>รีเฟรช</span>
            </button>
          </div>

          {error && (
            <div className="mt-4 flex items-center gap-2 rounded-2xl border border-[#FF3B30]/30 bg-[#FFF5F5] p-3.5 text-sm font-medium text-[#C62828]">
              <AlertTriangle className="h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {taxShown && (
            <div className="mt-4 rounded-2xl border border-[#FF9500]/40 bg-[#FFF8EC] p-4 text-sm">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="font-['Prompt',sans-serif] font-semibold text-[#8A4B00]">
                    ข้อมูลสำหรับออกใบเสร็จ ({taxShown.referenceCode})
                  </p>
                  <p className="text-xs text-[#6C6C70]">การเปิดดูครั้งนี้ถูกบันทึกไว้ในประวัติตรวจสอบแล้ว</p>
                </div>
                <button
                  type="button"
                  onClick={() => setTaxShown(null)}
                  className="rounded-lg bg-white px-2.5 py-1 text-xs font-semibold text-[#007AFF] shadow-xs hover:bg-[#F2F2F7]"
                >
                  ปิด
                </button>
              </div>
              {taxShown.details ? (
                <dl className="mt-3 grid gap-2 rounded-xl bg-white/80 p-3 sm:grid-cols-2">
                  {Object.entries(taxShown.details).filter(([, value]) => Boolean(value)).map(([key, value]) => (
                    <div key={key} className="flex flex-col">
                      <dt className="text-[11px] text-[#6C6C70]">{TAX_FIELD_LABELS[key] || key}</dt>
                      <dd className={`font-medium text-[#1C1C1E] ${key === 'taxId' ? 'font-mono tracking-wider' : ''}`}>
                        {TAX_VALUE_LABELS[String(value)] || String(value)}
                      </dd>
                    </div>
                  ))}
                </dl>
              ) : (
                <p className="mt-2 text-xs text-[#3C3C43]">รายการนี้ไม่ได้ขอใบเสร็จลดหย่อนภาษี</p>
              )}
            </div>
          )}

          {/* Donations Table */}
          <div className="mt-4 overflow-x-auto rounded-2xl border border-[#E5E5EA]">
            <table className="w-full text-sm">
              <thead className="bg-[#F2F2F7]/80 text-left text-xs font-semibold text-[#6C6C70]">
                <tr>
                  <th className="px-4 py-3">รหัสอ้างอิง</th>
                  <th className="px-4 py-3">ผู้บริจาค</th>
                  <th className="px-4 py-3 text-right">ยอด (บาท)</th>
                  <th className="px-4 py-3">วันเวลาโอน</th>
                  <th className="px-4 py-3">สถานะ</th>
                  <th className="px-4 py-3">การทำงาน</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E5E5EA] bg-white">
                {filteredRows === null ? (
                  <tr>
                    <td className="px-4 py-10 text-center text-[#6C6C70]" colSpan={6}>กำลังโหลด...</td>
                  </tr>
                ) : filteredRows.length === 0 ? (
                  <tr>
                    <td className="px-4 py-10 text-center text-[#6C6C70]" colSpan={6}>ไม่มีรายการตามเงื่อนไขนี้</td>
                  </tr>
                ) : filteredRows.map((row) => (
                  <tr key={row.id} className="align-top transition hover:bg-[#F9F9FB]">
                    <td className="px-4 py-3.5">
                      <span className="font-mono text-xs font-semibold text-[#1C1C1E]">{row.referenceCode}</span>
                      {row.slipStorageError && (
                        <span className="mt-1 inline-flex items-center gap-1 rounded-full bg-[#FF9500]/15 px-2 py-0.5 text-[10px] font-semibold text-[#B25E00]">
                          <AlertTriangle className="h-3 w-3" />
                          เก็บภาพสลิปไม่สำเร็จ
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3.5">
                      <p className="font-medium text-[#1C1C1E]">{row.donorDisplayName}</p>
                      <div className="mt-1 flex flex-wrap items-center gap-2">
                        <span className="rounded-md bg-[#F2F2F7] px-1.5 py-0.5 text-[10px] font-medium text-[#6C6C70]">
                          {row.taxTrack === 'tax_deduction' ? 'ลดหย่อนภาษี' : 'ทั่วไป'}
                        </span>
                        {row.hasTaxDetails && (
                          <button
                            type="button"
                            className="inline-flex items-center gap-1 text-xs font-medium text-[#007AFF] hover:underline"
                            onClick={() => showTax(row)}
                          >
                            <FileText className="h-3 w-3" />
                            <span>ดูข้อมูลใบเสร็จ</span>
                          </button>
                        )}
                      </div>
                    </td>
                    <td className="px-4 py-3.5 text-right font-['Prompt',sans-serif] font-semibold tabular-nums text-[#1C1C1E]">
                      {satangToBaht(row.amountSatang)}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3.5 text-xs tabular-nums text-[#3C3C43]">
                      <div>{row.transferDate}</div>
                      <div className="text-[#8E8E93]">{row.transferTime}</div>
                    </td>
                    <td className="px-4 py-3.5">
                      <span className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold ${
                        STATUS_BADGE[row.workflowStatus] || 'bg-[#F2F2F7] text-[#3C3C43] border-transparent'
                      }`}>
                        {WORKFLOW_LABELS[row.workflowStatus] || row.workflowStatus}
                      </span>
                      {row.isCountedInFundPool && (
                        <div className="mt-1 text-[11px] font-medium text-[#248A3D]">● นับยอดเข้ากองทุนแล้ว</div>
                      )}
                    </td>
                    <td className="px-4 py-3.5">
                      <div className="flex flex-wrap gap-1.5 text-xs">
                        {(NEXT_STATUSES[row.workflowStatus] || []).map((next) => (
                          <button
                            key={next}
                            type="button"
                            disabled={busyId === row.id}
                            onClick={() => move(row, next)}
                            className="rounded-lg border border-[#D1D1D6] bg-white px-2.5 py-1 font-medium text-[#1C1C1E] transition hover:border-[#007AFF] hover:text-[#007AFF] disabled:opacity-50"
                          >
                            → {WORKFLOW_LABELS[next]}
                          </button>
                        ))}
                        <button
                          type="button"
                          className="inline-flex items-center gap-1 rounded-lg bg-[#007AFF]/10 px-2.5 py-1 font-semibold text-[#0055B3] transition hover:bg-[#007AFF]/15"
                          onClick={() => setPrinting(row)}
                        >
                          <Printer className="h-3.5 w-3.5" />
                          <span>พิมพ์แบบฟอร์ม</span>
                        </button>
                        {/* Only on a donation whose slip never reached the bucket.
                            Everywhere else the record already has its evidence, and
                            a button to replace it would be an invitation. */}
                        {row.slipStorageError && (
                          <button
                            type="button"
                            className="inline-flex items-center gap-1 rounded-lg bg-[#FF9500]/15 px-2.5 py-1 font-semibold text-[#C2410C] transition hover:bg-[#FF9500]/25"
                            onClick={() => setAttaching(row)}
                          >
                            <Paperclip className="h-3.5 w-3.5" />
                            <span>แนบสลิป</span>
                          </button>
                        )}
                        <button
                          type="button"
                          className="inline-flex items-center gap-1 rounded-lg border border-black/[0.08] bg-white px-2.5 py-1 font-medium text-[#3C3C43] transition hover:bg-[#F2F2F7]"
                          onClick={() => setAmending(row)}
                        >
                          <FileEdit className="h-3.5 w-3.5" />
                          <span>แก้ไข{row.amendmentCount ? ` (${row.amendmentCount})` : ''}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => copyLineSummary(row)}
                          title="คัดลอกสรุป (ไม่มีข้อมูลส่วนบุคคล) เพื่อส่งแจ้งในกลุ่ม LINE เจ้าหน้าที่"
                          className="inline-flex items-center gap-1 rounded-lg border border-[#34C759]/30 bg-[#F2FFF5] px-2.5 py-1 font-medium text-[#1E7E34] transition hover:bg-[#E4FDE9]"
                        >
                          {copiedLineId === row.id ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                          <span>{copiedLineId === row.id ? 'คัดลอกแล้ว' : 'แจ้ง LINE'}</span>
                        </button>
                        {/* Only on a rejected donation: the callable refuses
                            otherwise, and a button that is always there invites the
                            mis-click that double-counts a transfer. */}
                        {row.workflowStatus === 'rejected' && (
                          <button
                            type="button"
                            className="inline-flex items-center gap-1 rounded-lg bg-[#FF9500]/15 px-2.5 py-1 font-semibold text-[#B25E00] transition hover:bg-[#FF9500]/25 disabled:opacity-50"
                            disabled={busyId === row.id}
                            onClick={() => release(row)}
                          >
                            <Unlock className="h-3.5 w-3.5" />
                            <span>ปลดล็อกสลิป</span>
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {canManageFunds && <FundManagementSection />}
      </main>
    </div>
  );
};

export default DonationAdminDashboard;
