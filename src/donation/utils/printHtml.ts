/**
 * Print-document helpers for the donor thank-you slip and the A4 intake form.
 *
 * Two hazards drove this file. The existing print modals interpolate raw names
 * into `<title>` (see ApplicationSlipModal.tsx:266), which is a script-injection
 * hole; and Tailwind v4 emits `oklch()` colors, which html2canvas cannot read,
 * so anything coloured by the app's own stylesheet prints wrong. The base CSS
 * here is self-contained and hex-only.
 */

/** Zero-width and bidi-override characters: invisible on screen, and able to
 * reverse or hide text on paper. Removed before escaping. */
const INVISIBLE = /[​-‏‪-‮⁦-⁩﻿]/g;

const ENTITIES: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

/**
 * Makes any value safe to interpolate into HTML, including into `<title>`.
 * null and undefined become an empty string so a missing field prints blank
 * rather than the word "undefined" on an official document.
 */
export function escapeHtml(value: unknown): string {
  if (value === null || value === undefined) return '';
  return String(value).replace(INVISIBLE, '').replace(/[&<>"']/g, (ch) => ENTITIES[ch]);
}

/**
 * Caps a value at `max` characters so one long field cannot push the slip image
 * onto a second page. The result never exceeds `max`, ellipsis included.
 */
export function truncateForPrint(value: string, max: number): string {
  if (typeof value !== 'string' || value.length <= max) return value;
  return value.slice(0, Math.max(0, max - 1)) + '…';
}

export type PrintDocumentOptions = {
  title: string;
  bodyHtml: string;
  /**
   * Extra CSS appended after the base sheet. Leave it empty for anything that
   * will be rasterised: passing the app's own stylesheets reintroduces
   * Tailwind's `oklch()` colors, which is the bug this file exists to avoid.
   */
  styleTags?: string;
};

const BASE_CSS = `
  *, *::before, *::after {
    box-sizing: border-box;
    -webkit-print-color-adjust: exact !important;
    print-color-adjust: exact !important;
  }
  html, body { margin: 0; }
  body {
    font-family: 'Sarabun', 'Prompt', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
    font-size: 9pt;
    /* Thai stacks vowels above and tone marks above those, so 1.35 clips the
       top of a line that carries both. */
    line-height: 1.55;
    /* On screen and in a preview there is no @page margin, so without this the
       first line's tone marks are cut off at the top of the frame. Print uses
       the @page margin instead, below. */
    padding: 10mm;
    color: #1c1c1e;
    background: #ffffff;
  }
  table { width: 100%; border-collapse: collapse; }
  th, td { border: 1px solid #c7c7cc; padding: 3pt 5pt; vertical-align: top; text-align: left; }
  th { background: #f2f2f7; font-weight: 600; width: 28%; }
  h1, h2 { margin: 0 0 4pt; font-family: 'Prompt', 'Sarabun', sans-serif; }
  h1 { font-size: 13pt; }
  h2 { font-size: 10pt; }
  .muted { color: #6c6c70; }
  .boxes { letter-spacing: 2pt; font-family: 'Courier New', monospace; }
  .slip { display: block; margin: 6pt auto 0; max-width: 100%; max-height: 105mm; object-fit: contain; }
  .signature { margin-top: 10pt; }
  h1, h2 { line-height: 1.4; }
  @page { size: A4 portrait; margin: 10mm; }
  @media print {
    .no-print { display: none !important; }
    /* @page owns the margin when printing; keeping the padding too would
       double it and push a full sheet onto a second page. */
    body { padding: 0; }
  }
`;

/**
 * Wraps a body fragment in a complete, self-contained A4 document. `bodyHtml` is
 * placed verbatim — callers escape their own values with escapeHtml before
 * composing it — while the title is escaped here, because that is the field the
 * existing print modals got wrong.
 */
export function buildPrintDocument(options: PrintDocumentOptions): string {
  const { title, bodyHtml, styleTags = '' } = options;
  return `<!DOCTYPE html>
<html lang="th">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>${escapeHtml(title)}</title>
<link rel="preconnect" href="https://fonts.googleapis.com" />
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
<link href="https://fonts.googleapis.com/css2?family=Prompt:wght@400;500;600;700&family=Sarabun:wght@400;500;600;700&display=swap" rel="stylesheet" />
<style>${BASE_CSS}</style>
${styleTags}
</head>
<body>
${bodyHtml}
</body>
</html>`;
}

/**
 * Resolves once the document can be printed faithfully: webfonts loaded and
 * every image decoded. The existing modals use a fixed setTimeout instead, which
 * races the slip image and can print an empty box.
 *
 * Image decode failures are swallowed deliberately — a slip that will not decode
 * must not block the staff member from printing the rest of the form. That is
 * the one place a swallowed error is correct here; audit writes are not.
 */
export async function waitForPrintReady(doc: Document): Promise<void> {
  try {
    await doc.fonts.ready;
  } catch {
    // Older engines expose no font loading API; printing still works.
  }
  const images = Array.from(doc.images);
  await Promise.all(images.map((img) => img.decode().catch(() => undefined)));
}
