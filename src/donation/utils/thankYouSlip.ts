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
  /** Optional data:image/ QR code pointing to the server-verified lookup URL. */
  qrDataUrl?: string;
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

  const safeQr = data.qrDataUrl && /^data:image\/(png|svg\+xml);base64,[A-Za-z0-9+/=]+$/.test(data.qrDataUrl)
    ? data.qrDataUrl
    : null;

  const qrBlock = safeQr
    ? `
      <div style="margin-top:10pt;padding:8pt;border:0.5pt solid #D1D1D6;border-radius:6pt;display:flex;align-items:center;gap:10pt;">
        <img src="${escapeHtml(safeQr)}" alt="QR Code หลักฐานการแจ้งบริจาค" style="width:26mm;height:26mm;object-fit:contain;" />
        <div style="font-size:9pt;color:#3C3C43;">
          <p style="margin:0;font-weight:600;color:#1C1C1E;">สแกน QR Code เพื่อเปิดดูหลักฐานการแจ้งบริจาคฉบับนี้</p>
          <p style="margin:2pt 0 0;">สามารถสแกนเพื่อเปิดดูหลักฐานและตรวจสอบสถานะการบริจาคได้ตลอดเวลา</p>
        </div>
      </div>`
    : '';

  const retentionNote = safeQr
    ? '<p class="muted">สแกน QR Code ด้านบนเพื่อเปิดดูหลักฐานการแจ้งบริจาคและตรวจสอบสถานะได้ตลอดเวลา</p>'
    : '<p class="muted">ระบบไม่ได้ส่งอีเมลยืนยัน และไม่มีหน้าค้นหาย้อนหลัง กรุณาเก็บเอกสารนี้ไว้เป็นหลักฐาน</p>';

  const bodyHtml = `
      <h1>ขอขอบพระคุณสำหรับการบริจาคทุนการศึกษา</h1>
      <h2>คณะสังคมศาสตร์ มหาวิทยาลัยนเรศวร</h2>
      <table>
        ${rows}
      </table>
      ${qrBlock}
      <p class="muted" style="margin-top:8pt">
        เอกสารนี้เป็นหลักฐานการบันทึกการบริจาคในระบบของคณะ ไม่ใช่ใบเสร็จรับเงินหรือใบกำกับภาษี
        คณะสังคมศาสตร์ มหาวิทยาลัยนเรศวร จะออกใบเสร็จรับเงินและจัดส่งทางไปรษณีย์
        ตามที่อยู่ที่ท่านกรอกไว้
      </p>
      ${retentionNote}
      <p class="muted">พิมพ์เมื่อ ${escapeHtml(data.printedAt)}</p>`;

  return buildPrintDocument({
    title: `ขอขอบพระคุณสำหรับการบริจาคทุนการศึกษา ${data.referenceCode}`,
    bodyHtml,
  });
}
