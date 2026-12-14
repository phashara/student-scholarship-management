import React, { useEffect, useState } from 'react';
import { Pencil, PlusCircle, QrCode, Wallet } from 'lucide-react';
import {
  createFundQrUploadUrl, listFundsForAdmin, satangToBaht, upsertScholarshipFund,
} from '../adminService';

const input =
  'mt-1.5 w-full rounded-xl border border-[#D1D1D6] bg-white px-3.5 py-2.5 text-sm text-[#1C1C1E] transition focus:border-[#007AFF] focus:ring-2 focus:ring-[#007AFF]/15 focus:outline-none disabled:bg-[#F2F2F7]';

type FundRecord = Record<string, unknown> & { id: string };

const emptyForm = () => ({
  title: '', fundType: 'named_fund', status: 'active',
  targetAmountBaht: '', initialCarryOverBaht: '',
  printHeaderOrgName: 'คณะสังคมศาสตร์ มหาวิทยาลัยนเรศวร',
  bankName: '', accountName: '', accountNumber: '', restrictedDepartment: '',
});

/** Baht typed by a person, satang stored by the system. Parsing here rather
 * than letting a float reach the callable is the whole point of the unit. */
const toSatang = (baht: string): number => Math.round(Number(baht.replace(/,/g, '') || '0') * 100);

export const FundManagementSection: React.FC = () => {
  const [funds, setFunds] = useState<FundRecord[] | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [form, setForm] = useState(emptyForm());
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const reload = () => listFundsForAdmin()
    .then((list) => setFunds(list as FundRecord[]))
    .catch(() => setError('โหลดรายการกองทุนไม่สำเร็จ'));

  useEffect(() => { reload(); }, []);

  const edit = (fund: FundRecord) => {
    const account = (fund.receivingAccountDisplay || {}) as Record<string, string>;
    setEditing(fund.id);
    setForm({
      title: String(fund.title || ''),
      fundType: String(fund.fundType || 'named_fund'),
      status: String(fund.status || 'active'),
      targetAmountBaht: String(Number(fund.targetAmount || 0) / 100),
      initialCarryOverBaht: String(Number(fund.initialCarryOverAmount || 0) / 100),
      printHeaderOrgName: String(fund.printHeaderOrgName || ''),
      bankName: String(account.bankName || ''),
      accountName: String(account.accountName || ''),
      accountNumber: String(account.accountNumber || ''),
      restrictedDepartment: String(fund.restrictedDepartment || ''),
    });
  };

  const save = async () => {
    setBusy(true); setError(null); setMessage(null);
    try {
      const { data } = await upsertScholarshipFund({
        ...(editing ? { fundId: editing } : {}),
        fund: {
          title: form.title,
          fundType: form.fundType,
          status: form.status,
          targetAmount: toSatang(form.targetAmountBaht),
          initialCarryOverAmount: toSatang(form.initialCarryOverBaht),
          printHeaderOrgName: form.printHeaderOrgName,
          receivingAccountDisplay: {
            bankName: form.bankName, accountName: form.accountName, accountNumber: form.accountNumber,
          },
          ...(form.restrictedDepartment ? { restrictedDepartment: form.restrictedDepartment } : {}),
        },
      });
      setMessage(`บันทึกกองทุนเรียบร้อย (${data.fundId})`);
      setEditing(null); setForm(emptyForm());
      await reload();
    } catch (e) {
      setError((e as { message?: string })?.message || 'บันทึกกองทุนไม่สำเร็จ');
    } finally { setBusy(false); }
  };

  const uploadQr = async (fundId: string, file: File) => {
    setBusy(true); setError(null); setMessage(null);
    try {
      const { data } = await createFundQrUploadUrl({ fundId, contentType: file.type });
      if (!data.uploadUrl) {
        setError('ยังอัปโหลด QR ไม่ได้ เพราะเซิร์ฟเวอร์ยังไม่ได้รับสิทธิ์สร้างลิงก์อัปโหลด (prerequisite P3)');
        return;
      }
      const response = await fetch(data.uploadUrl, {
        method: 'PUT', headers: { 'Content-Type': data.contentType }, body: file,
      });
      if (!response.ok) throw new Error(`อัปโหลดไม่สำเร็จ (${response.status})`);

      // Without this the object sits in the bucket referenced by nothing: the
      // admin sees "uploaded", reloads, and finds the fund unchanged.
      const fund = (funds || []).find((item) => item.id === fundId);
      const account = (fund?.receivingAccountDisplay || {}) as Record<string, string>;
      await upsertScholarshipFund({
        fundId,
        fund: {
          receivingAccountDisplay: {
            bankName: account.bankName || '',
            accountName: account.accountName || '',
            accountNumber: account.accountNumber || '',
            qrAssetPath: data.assetPath,
          },
        },
      });
      setMessage('อัปโหลด QR เรียบร้อย และผูกกับกองทุนแล้ว');
      await reload();
    } catch (e) {
      setError((e as { message?: string })?.message || 'อัปโหลด QR ไม่สำเร็จ');
    } finally { setBusy(false); }
  };

  return (
    <section className="mt-6 rounded-[24px] border border-black/[0.06] bg-white p-5 shadow-sm sm:p-6">
      <div className="flex items-center gap-2.5">
        <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#5856D6]/12 text-[#5856D6]">
          <Wallet className="h-5 w-5" />
        </div>
        <div>
          <h2 className="font-['Prompt',sans-serif] text-base font-bold text-[#1C1C1E]">จัดการกองทุนรับบริจาค</h2>
          <p className="text-xs text-[#6C6C70]">สำหรับผู้ดูแลระบบระดับสูง (Super Admin) เท่านั้น</p>
        </div>
      </div>

      {funds === null ? (
        <p className="mt-4 text-sm text-[#6C6C70]">กำลังโหลด...</p>
      ) : (
        <div className="mt-4 overflow-x-auto rounded-2xl border border-[#E5E5EA]">
          <table className="w-full text-sm">
            <thead className="bg-[#F2F2F7]/80 text-left text-xs font-semibold text-[#6C6C70]">
              <tr>
                <th className="px-4 py-3">ชื่อกองทุน</th>
                <th className="px-4 py-3 text-right">ยอดยกมา</th>
                <th className="px-4 py-3 text-right">ยอดบริจาครอบนี้</th>
                <th className="px-4 py-3 text-right">ผู้บริจาค</th>
                <th className="px-4 py-3">สถานะ</th>
                <th className="px-4 py-3 text-right">จัดการ</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E5E5EA]">
              {funds.map((fund) => (
                <tr key={fund.id} className="hover:bg-[#F9F9FB]">
                  <td className="px-4 py-3 font-medium text-[#1C1C1E]">{String(fund.title)}</td>
                  <td className="px-4 py-3 text-right tabular-nums">{satangToBaht(Number(fund.initialCarryOverAmount || 0))}</td>
                  <td className="px-4 py-3 text-right font-semibold tabular-nums text-[#007AFF]">
                    {satangToBaht(Number(fund.totalConfirmedAmount || 0))}
                  </td>
                  <td className="px-4 py-3 text-right tabular-nums">{Number(fund.confirmedDonorCount || 0)}</td>
                  <td className="px-4 py-3">
                    <span className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                      fund.status === 'active'
                        ? 'bg-[#34C759]/12 text-[#1E7E34]'
                        : 'bg-[#F2F2F7] text-[#6C6C70]'
                    }`}>
                      {fund.status === 'active' ? 'เปิดรับบริจาค' : 'ปิดรับบริจาค'}
                    </span>
                  </td>
                  <td className="whitespace-nowrap px-4 py-3 text-right text-xs">
                    <button
                      type="button"
                      className="inline-flex items-center gap-1 rounded-lg border border-black/[0.08] bg-white px-2.5 py-1 font-medium text-[#3C3C43] hover:bg-[#F2F2F7]"
                      onClick={() => edit(fund)}
                    >
                      <Pencil className="h-3 w-3" />
                      <span>แก้ไข</span>
                    </button>
                    <label className="ml-2 inline-flex cursor-pointer items-center gap-1 rounded-lg bg-[#007AFF]/10 px-2.5 py-1 font-semibold text-[#0055B3] hover:bg-[#007AFF]/15">
                      <QrCode className="h-3 w-3" />
                      <span>อัปโหลด QR</span>
                      <input
                        type="file"
                        accept="image/png,image/jpeg"
                        className="hidden"
                        onChange={(e) => { const f = e.target.files?.[0]; if (f) uploadQr(fund.id, f); }}
                      />
                    </label>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <div className="mt-6 rounded-2xl border border-[#E5E5EA] bg-[#FAFAFA] p-5">
        <div className="flex items-center gap-2">
          <PlusCircle className="h-4 w-4 text-[#007AFF]" />
          <h3 className="font-['Prompt',sans-serif] text-sm font-semibold text-[#1C1C1E]">
            {editing ? `แก้ไขกองทุน ${editing}` : 'เพิ่มกองทุนใหม่'}
          </h3>
        </div>
        <p className="mt-1 text-xs text-[#6C6C70]">
          ยอดบริจาคสะสมและจำนวนผู้บริจาคแก้ที่นี่ไม่ได้ ตัวเลขเหล่านั้นมาจากการบันทึกและตรวจสอบรายการบริจาคเท่านั้น
        </p>

        <div className="mt-4 grid gap-3.5 sm:grid-cols-2">
          {([
            ['title', 'ชื่อกองทุน'], ['printHeaderOrgName', 'ชื่อหน่วยงานบนเอกสาร'],
            ['bankName', 'ธนาคาร'], ['accountName', 'ชื่อบัญชี'], ['accountNumber', 'เลขที่บัญชี'],
            ['targetAmountBaht', 'เป้าหมาย (บาท)'], ['initialCarryOverBaht', 'ยอดยกมา (บาท)'],
            ['restrictedDepartment', 'จำกัดเฉพาะภาควิชา (ไม่บังคับ)'],
          ] as const).map(([key, label]) => (
            <div key={key}>
              <label className="block text-xs font-medium text-[#3C3C43]">{label}</label>
              <input
                className={input}
                disabled={busy}
                value={form[key]}
                onChange={(e) => setForm({ ...form, [key]: e.target.value })}
              />
            </div>
          ))}
          <div>
            <label className="block text-xs font-medium text-[#3C3C43]">ประเภท</label>
            <select
              className={input}
              disabled={busy}
              value={form.fundType}
              onChange={(e) => setForm({ ...form, fundType: e.target.value })}
            >
              <option value="named_fund">กองทุนเฉพาะชื่อ</option>
              <option value="general_pool">กองทุนกลาง</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-[#3C3C43]">สถานะ</label>
            <select
              className={input}
              disabled={busy}
              value={form.status}
              onChange={(e) => setForm({ ...form, status: e.target.value })}
            >
              <option value="active">เปิดรับบริจาค</option>
              <option value="closed">ปิดรับบริจาค</option>
            </select>
          </div>
        </div>

        {error && <p className="mt-3 text-sm font-medium text-[#FF3B30]">{error}</p>}
        {message && <p className="mt-3 text-sm font-medium text-[#248A3D]">{message}</p>}

        <div className="mt-5 flex gap-2">
          <button
            type="button"
            onClick={save}
            disabled={busy}
            className="rounded-xl bg-[#007AFF] px-5 py-2.5 font-['Prompt',sans-serif] text-sm font-semibold text-white shadow-sm transition hover:bg-[#0066D6] disabled:opacity-60"
          >
            {busy ? 'กำลังบันทึก...' : 'บันทึกกองทุน'}
          </button>
          {editing && (
            <button
              type="button"
              onClick={() => { setEditing(null); setForm(emptyForm()); }}
              className="rounded-xl border border-[#D1D1D6] bg-white px-4 py-2.5 text-sm font-medium text-[#3C3C43] hover:bg-[#F2F2F7]"
            >
              ยกเลิก
            </button>
          )}
        </div>
      </div>
    </section>
  );
};
