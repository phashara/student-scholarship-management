import { buildPrintDocument, escapeHtml, truncateForPrint } from '../utils/printHtml';

export type IntakeFormData = {
  referenceCode: string;
  fundTitle: string;
  printHeaderOrgName: string;
  academicYear: string;
  donorDisplayName: string;
  donorEmail?: string | null;
  donorPhone?: string | null;
  amountSatang: number;
  amountThaiText: string;
  transferDate: string;
  transferTime: string;
  taxTrack: string;
  entityType?: string | null;
  taxReceiptName?: string | null;
  taxId?: string | null;
  receiptDeliveryAddress?: string | null;
  phone?: string | null;
  deliveryPreference?: string | null;
  wishMessage?: string | null;
  /** A data: URL. Null when the slip could not be fetched — the form still
   * prints, with a labelled blank where the image would be. */
  slipDataUrl?: string | null;
  /** Optional data:image/ QR code pointing to the public verification slip. */
  qrDataUrl?: string | null;
  printedAt: string;
  printedByEmail: string;
};

/** One page is the requirement, so every free-text value is capped before it
 * reaches the layout. A donor who types 300 characters must not be able to
 * push the slip onto a second sheet. */
const HEADER_MAX = 90;
const NAME_MAX = 120;
const ADDRESS_MAX = 170;
const WISH_MAX = 110;

const DELIVERY_LABELS: Record<string, string> = {
  postal: 'ส่งทางไปรษณีย์', pickup: 'มารับเอง', email: 'ส่งทางอีเมล',
};
const ENTITY_LABELS: Record<string, string> = {
  individual: 'บุคคลธรรมดา', juristic: 'นิติบุคคล',
};

const baht = (satang: number): string =>
  (Number(satang || 0) / 100).toLocaleString('en-US', {
    minimumFractionDigits: 2, maximumFractionDigits: 2,
  });

const cell = (label: string, value: unknown, max = NAME_MAX): string =>
  `<tr><th>${escapeHtml(label)}</th><td>${escapeHtml(truncateForPrint(String(value ?? '—'), max))}</td></tr>`;

/** The 13 digits in separate boxes, the way the paper form the finance
 * division expects is laid out. */
const taxIdBoxes = (taxId: string): string =>
  `<span class="digits">${
    taxId.split('').map((digit) => `<span class="digit">${escapeHtml(digit)}</span>`).join('')
  }</span>`;

/**
 * The A4 intake form staff staple to the memo they send to the finance
 * division (spec 7.12). The faculty issues the receipt for every donation and
 * posts it, so this sheet plus the donor's slip is what that is written from --
 * it has to be complete, readable and exactly one page.
 *
 * Pure and exported on its own so the layout can be asserted without a
 * browser — the one-page requirement is the kind that silently regresses.
 */
export function buildIntakeFormHtml(data: IntakeFormData): string {
  const wantsDeduction = data.taxTrack === 'tax_deduction';

  // Track 2 never prints a taxpayer id, even if one is handed in. The id is
  // the single value spec anti-goal 1 exists to protect, and paper leaves no
  // audit trail at all.
  const taxBlock = wantsDeduction
    ? `<table class="kv">
        <tr><th>ประเภทผู้บริจาค</th><td>${escapeHtml(ENTITY_LABELS[String(data.entityType)] || '—')}</td></tr>
        ${cell('ชื่อบนใบเสร็จ', data.taxReceiptName)}
        <tr><th>เลขผู้เสียภาษี</th><td>${taxIdBoxes(String(data.taxId ?? '').replace(/\D/g, ''))}</td></tr>
        ${cell('ที่อยู่จัดส่งเอกสาร', data.receiptDeliveryAddress, ADDRESS_MAX)}
        ${cell('โทรศัพท์ (ใบเสร็จ)', data.phone)}
        <tr><th>ช่องทางรับเอกสาร</th><td>${escapeHtml(DELIVERY_LABELS[String(data.deliveryPreference)] || '—')}</td></tr>
      </table>`
    : `<p class="note">ผู้บริจาค<strong>ไม่ประสงค์ขอลดหย่อนภาษี</strong>
        — ออกใบเสร็จรับเงินตามปกติและจัดส่งตามที่อยู่ด้านล่าง</p>
      <table class="kv">
        ${cell('ชื่อบนใบเสร็จ', data.taxReceiptName)}
        ${cell('ที่อยู่จัดส่งใบเสร็จ', data.receiptDeliveryAddress, ADDRESS_MAX)}
        ${cell('โทรศัพท์ (ใบเสร็จ)', data.phone)}
      </table>`;

  const slipBlock = data.slipDataUrl
    ? `<img class="slip" src="${escapeHtml(data.slipDataUrl)}" alt="สลิปการโอนเงิน" />`
    : `<div class="slip-missing">ไม่พบภาพสลิป — กรุณาแนบสลิปที่พิมพ์แยกไว้</div>`;

  const safeQr = data.qrDataUrl && /^data:image\/(png|svg\+xml);base64,[A-Za-z0-9+/=]+$/.test(data.qrDataUrl)
    ? data.qrDataUrl
    : null;

  const headerBlock = safeQr
    ? `<div class="header-row">
        <div>
          <h1>แบบฟอร์มรับบริจาคเงิน</h1>
          <h2>${escapeHtml(truncateForPrint(data.printHeaderOrgName, HEADER_MAX))} · ปีการศึกษา ${escapeHtml(data.academicYear)}</h2>
        </div>
        <div class="qr-badge">
          <img src="${escapeHtml(safeQr)}" alt="QR Code ตรวจสอบรายการ" />
          <span>สแกนตรวจสอบ</span>
        </div>
      </div>`
    : `<h1>แบบฟอร์มรับบริจาคเงิน</h1>
      <h2>${escapeHtml(truncateForPrint(data.printHeaderOrgName, HEADER_MAX))} · ปีการศึกษา ${escapeHtml(data.academicYear)}</h2>`;

  const bodyHtml = `
      ${headerBlock}

      <table class="kv">
        <tr><th>รหัสอ้างอิง</th><td class="mono">${escapeHtml(data.referenceCode)}</td></tr>
        ${cell('กองทุน', data.fundTitle)}
        ${cell('ชื่อผู้บริจาค', data.donorDisplayName)}
        ${cell('อีเมล', data.donorEmail)}
        ${cell('โทรศัพท์', data.donorPhone)}
        <tr><th>จำนวนเงิน</th><td><strong>${escapeHtml(baht(data.amountSatang))}</strong> บาท
          (${escapeHtml(truncateForPrint(data.amountThaiText, 120))})</td></tr>
        <tr><th>วันเวลาที่โอน</th><td>${escapeHtml(data.transferDate)} เวลา ${escapeHtml(data.transferTime)}</td></tr>
        ${data.wishMessage ? cell('ข้อความจากผู้บริจาค', data.wishMessage, WISH_MAX) : ''}
      </table>

      <h3>ข้อมูลสำหรับออกใบเสร็จ</h3>
      ${taxBlock}

      <h3>ภาพสลิปการโอนเงิน</h3>
      <div class="slip-box">${slipBlock}</div>

      <table class="kv">
        <tr><th>เลขที่บันทึกข้อความ</th><td class="blank">&nbsp;</td></tr>
      </table>

      <p class="muted">พิมพ์โดย ${escapeHtml(data.printedByEmail)} เมื่อ ${escapeHtml(data.printedAt)}
        · การพิมพ์ครั้งนี้ถูกบันทึกไว้ในระบบ</p>

      <div class="signature">
        <p>ผู้ตรวจ ................................................
           &nbsp;&nbsp;&nbsp; วันที่ ................................</p>
      </div>`;

  // Measured, not guessed: the printable area of A4 at 10mm margins is 277mm,
  // and the first draft came to 325mm -- two pages, with the slip orphaned on
  // the second. These values are what brought it under, with the slip cap
  // doing most of the work.
  // A complete <style> element, not bare CSS: buildPrintDocument drops this
  // into <head>, and the parser hoists stray text there into the body -- which
  // printed the whole stylesheet across the top of the form.
  const styleTags = `<style>
  h1 { margin: 0 0 1pt; }
  h2 { margin: 0 0 4pt; }
  h3 { font-size: 9.5pt; margin: 4pt 0 2pt; }
  p.muted { margin: 3pt 0 0; }
  .signature { margin-top: 5pt; }
  table.kv { width: 100%; border-collapse: collapse; margin-bottom: 3pt; }
  table.kv th, table.kv td { border: 0.5pt solid #BDBDBD; padding: 1.8pt 4pt; text-align: left;
    vertical-align: top; font-weight: normal; }
  table.kv th { width: 46mm; white-space: nowrap; background: #F5F5F5; font-weight: 600; }
  td.mono { font-family: 'Courier New', monospace; letter-spacing: 0.5pt; }
  td.blank { height: 6mm; }
  .digits { display: inline-block; }
  .digit { display: inline-block; width: 4.2mm; height: 5.5mm; line-height: 5.5mm; margin-right: 0.6mm;
    border: 0.5pt solid #757575; text-align: center; font-family: 'Courier New', monospace; }
  .note { border: 0.5pt solid #BDBDBD; padding: 4pt; margin: 0 0 4pt; }
  .slip-box { border: 0.5pt solid #BDBDBD; padding: 3pt; text-align: center; }
  .header-row { display: flex; justify-content: space-between; align-items: flex-start; gap: 8pt; margin-bottom: 3pt; }
  .qr-badge { text-align: center; flex-shrink: 0; }
  .qr-badge img { width: 17mm; height: 17mm; display: block; border: 0.5pt solid #D1D1D6; padding: 1pt; background: #FFFFFF; }
  .qr-badge span { display: block; font-size: 6.5pt; color: #6C6C70; margin-top: 1pt; }
  /* The cap is what keeps this a one-page form: a tall phone screenshot would
     otherwise run onto a second sheet and separate the slip from its memo. */
  .slip-missing { height: 30mm; line-height: 30mm; color: #757575; }
</style>`;

  return buildPrintDocument({
    title: `แบบฟอร์มรับบริจาค ${data.referenceCode}`,
    bodyHtml,
    styleTags,
  });
}

/** Thai filenames survive the browser's download path; the reference code
 * leads so the files sort the way the memos are filed. */
export function intakeFormFileName(referenceCode: string, donorDisplayName: string): string {
  const safeName = donorDisplayName.replace(/[\\/:*?"<>|]/g, '').trim().slice(0, 60) || 'ผู้บริจาค';
  return `แบบฟอร์มรับบริจาค_${referenceCode}_${safeName}.pdf`;
}
