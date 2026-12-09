import React, { useEffect, useState } from 'react';
import {
  createFundQrUploadUrl, listFundsForAdmin, satangToBaht, upsertScholarshipFund,
} from '../adminService';

const input = 'mt-1 w-full rounded-lg border border-[#C7C7CC] px-3 py-2 text-sm';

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
    <section className="mt-10">
      <h2 className="text-lg font-semibold">กองทุน</h2>

      {funds === null ? <p className="mt-2 text-sm text-[#6C6C70]">กำลังโหลด...</p> : (
        <div className="mt-3 overflow-x-auto rounded-xl border border-[#E5E5EA]">
          <table className="w-full text-sm">
            <thead className="bg-[#F2F2F7] text-left">
              <tr>
                <th className="px-3 py-2">ชื่อกองทุน</th>
                <th className="px-3 py-2">ยอดยกมา</th>
                <th className="px-3 py-2">ยอดบริจาครอบนี้</th>
                <th className="px-3 py-2">ผู้บริจาค</th>
                <th className="px-3 py-2">สถานะ</th>
                <th className="px-3 py-2"></th>
              </tr>
            </thead>
            <tbody>
              {funds.map((fund) => (
                <tr key={fund.id} className="border-t border-[#E5E5EA]">
                  <td className="px-3 py-2">{String(fund.title)}</td>
                  <td className="px-3 py-2">{satangToBaht(Number(fund.initialCarryOverAmount || 0))}</td>
                  <td className="px-3 py-2">{satangToBaht(Number(fund.totalConfirmedAmount || 0))}</td>
                  <td className="px-3 py-2">{Number(fund.confirmedDonorCount || 0)}</td>
                  <td className="px-3 py-2">{String(fund.status)}</td>
                  <td className="px-3 py-2 text-right">
                    <button type="button" className="text-[#007AFF]" onClick={() => edit(fund)}>แก้ไข</button>
                    <label className="ml-3 cursor-pointer text-[#007AFF]">
                      อัปโหลด QR
                      <input type="file" accept="image/png,image/jpeg" className="hidden"
                        onChange={(e) => { const f = e.target.files?.[0]; if (f) uploadQr(fund.id, f); }} />
                    </label>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <div className="mt-5 rounded-xl border border-[#E5E5EA] p-4">
        <h3 className="text-sm font-semibold">{editing ? `แก้ไขกองทุน ${editing}` : 'เพิ่มกองทุนใหม่'}</h3>
        <p className="mt-1 text-xs text-[#6C6C70]">
          ยอดบริจาคสะสมและจำนวนผู้บริจาคแก้ที่นี่ไม่ได้ ตัวเลขเหล่านั้นมาจากการบันทึกและตรวจสอบรายการบริจาคเท่านั้น
        </p>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          {([
            ['title', 'ชื่อกองทุน'], ['printHeaderOrgName', 'ชื่อหน่วยงานบนเอกสาร'],
            ['bankName', 'ธนาคาร'], ['accountName', 'ชื่อบัญชี'], ['accountNumber', 'เลขที่บัญชี'],
            ['targetAmountBaht', 'เป้าหมาย (บาท)'], ['initialCarryOverBaht', 'ยอดยกมา (บาท)'],
            ['restrictedDepartment', 'จำกัดเฉพาะภาควิชา (ไม่บังคับ)'],
          ] as const).map(([key, label]) => (
            <div key={key}>
              <label className="block text-sm font-medium">{label}</label>
              <input className={input} disabled={busy} value={form[key]}
                onChange={(e) => setForm({ ...form, [key]: e.target.value })} />
            </div>
          ))}
          <div>
            <label className="block text-sm font-medium">ประเภท</label>
            <select className={input} disabled={busy} value={form.fundType}
              onChange={(e) => setForm({ ...form, fundType: e.target.value })}>
              <option value="named_fund">กองทุนเฉพาะชื่อ</option>
              <option value="general_pool">กองทุนกลาง</option>
            </select>
          </div>
          <div>
            <label className="block text-sm font-medium">สถานะ</label>
            <select className={input} disabled={busy} value={form.status}
              onChange={(e) => setForm({ ...form, status: e.target.value })}>
              <option value="active">เปิดรับบริจาค</option>
              <option value="closed">ปิดรับบริจาค</option>
            </select>
          </div>
        </div>
        {error && <p className="mt-3 text-sm text-[#FF3B30]">{error}</p>}
        {message && <p className="mt-3 text-sm text-[#34C759]">{message}</p>}
        <div className="mt-4 flex gap-2">
          <button type="button" onClick={save} disabled={busy}
            className="rounded-xl bg-[#007AFF] px-4 py-2.5 font-semibold text-white disabled:opacity-60">
            {busy ? 'กำลังบันทึก...' : 'บันทึกกองทุน'}
          </button>
          {editing && (
            <button type="button" onClick={() => { setEditing(null); setForm(emptyForm()); }}
              className="rounded-xl border border-[#C7C7CC] px-4 py-2.5">ยกเลิก</button>
          )}
        </div>
      </div>
    </section>
  );
};
