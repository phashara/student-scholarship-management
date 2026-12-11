import { buildPrintDocument, escapeHtml, truncateForPrint } from './printHtml';

export type ThankYouSlipData = {
  referenceCode: string;
  fundTitle: string;
  donorDisplayName: string;
  amountBahtText: string;
  amountThaiText: string;
  transferDate: string;
  transferTime: string;
  academicYear: string;
  printedAt: string;
};

export function thankYouSlipRows(data: ThankYouSlipData): [string, string][] {
  return [
    ['รหัสอ้างอิง', data.referenceCode],
    ['กองทุน', data.fundTitle],
    ['ชื่อผู้บริจาค', data.donorDisplayName],
    ['จำนวนเงิน', data.amountBahtText],
    ['จำนวนเงิน (ตัวอักษร)', data.amountThaiText],
    ['วันเวลาที่โอน', `${data.transferDate} เวลา ${data.transferTime}`],
    ['ปีการศึกษา', data.academicYear],
  ];
}

/**
 * The printable thank-you slip, as one complete document.
 *
 * Extracted from the modal so the printed artefact can be built and checked
 * without a browser. It carries no taxpayer id and no receipt address: this
 * sheet is meant to be printed and carried, and those two fields are the ones
 * the whole system is built to keep locked away.
 */
export function buildThankYouSlipHtml(data: ThankYouSlipData): string {
  const rows = thankYouSlipRows(data)
    .map(([label, value]) =>
      `<tr><th>${escapeHtml(label)}</th><td>${escapeHtml(truncateForPrint(value, 300))}</td></tr>`)
    .join('\n        ');

  const bodyHtml = `
      <h1>ใบขอบคุณการบริจาค</h1>
      <h2>คณะสังคมศาสตร์ มหาวิทยาลัยนเรศวร</h2>
      <table>
        ${rows}
      </table>
      <p class="muted" style="margin-top:8pt">
        เอกสารนี้เป็นหลักฐานการบันทึกการบริจาคในระบบของคณะ ไม่ใช่ใบเสร็จรับเงินหรือใบกำกับภาษี
        คณะสังคมศาสตร์ มหาวิทยาลัยนเรศวร จะออกใบเสร็จรับเงินและจัดส่งทางไปรษณีย์
        ตามที่อยู่ที่ท่านกรอกไว้
      </p>
      <p class="muted">ระบบไม่ได้ส่งอีเมลยืนยัน และไม่มีหน้าค้นหาย้อนหลัง กรุณาเก็บเอกสารนี้ไว้เป็นหลักฐาน</p>
      <p class="muted">พิมพ์เมื่อ ${escapeHtml(data.printedAt)}</p>
      <div class="signature">
        <p>ลงชื่อเจ้าหน้าที่ผู้รับเรื่อง ............................................</p>
      </div>`;

  return buildPrintDocument({
    title: `ใบขอบคุณการบริจาค ${data.referenceCode}`,
    bodyHtml,
  });
}
