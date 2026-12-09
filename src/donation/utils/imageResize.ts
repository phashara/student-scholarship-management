/** Mirrors MAX_SLIP_BYTES in functions/src/donations/slip.ts. */
export const MAX_SLIP_BYTES = 3 * 1024 * 1024;

const QUALITY_STEPS = [0.85, 0.7, 0.55, 0.4];

/**
 * Shrinks a phone photo or screenshot of a transfer slip to something the
 * callable will accept.
 *
 * Always re-encodes to JPEG, even from a PNG: a screenshot saved as PNG is
 * often several megabytes of flat colour that JPEG stores in a fraction of the
 * space, and the server accepts both. Quality steps down until the result fits
 * rather than failing at the first attempt, because a donor on a phone has no
 * way to compress the file themselves.
 */
export async function resizeSlipImage(
  file: File,
  maxEdge = 1600,
): Promise<{ blob: Blob; contentType: 'image/jpeg' }> {
  const bitmap = await loadBitmap(file);
  const scale = Math.min(1, maxEdge / Math.max(bitmap.width, bitmap.height));
  const width = Math.max(1, Math.round(bitmap.width * scale));
  const height = Math.max(1, Math.round(bitmap.height * scale));

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('เบราว์เซอร์นี้ไม่รองรับการย่อรูปภาพ');
  // Slips are mostly white; without this a transparent PNG turns black.
  context.fillStyle = '#ffffff';
  context.fillRect(0, 0, width, height);
  context.drawImage(bitmap, 0, 0, width, height);

  for (const quality of QUALITY_STEPS) {
    const blob = await toBlob(canvas, quality);
    if (blob.size <= MAX_SLIP_BYTES) return { blob, contentType: 'image/jpeg' };
  }
  throw new Error('ไฟล์สลิปใหญ่เกินไป กรุณาถ่ายใหม่หรือครอปให้เล็กลง');
}

async function loadBitmap(file: File): Promise<ImageBitmap | HTMLImageElement> {
  if (typeof createImageBitmap === 'function') {
    try {
      return await createImageBitmap(file);
    } catch {
      // Safari has refused some HEIC-derived files here; fall through.
    }
  }
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    await new Promise<void>((resolve, reject) => {
      image.onload = () => resolve();
      image.onerror = () => reject(new Error('อ่านไฟล์รูปภาพไม่สำเร็จ'));
      image.src = url;
    });
    return image;
  } finally {
    URL.revokeObjectURL(url);
  }
}

function toBlob(canvas: HTMLCanvasElement, quality: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error('แปลงไฟล์รูปภาพไม่สำเร็จ'))),
      'image/jpeg',
      quality,
    );
  });
}

export async function blobToBase64(blob: Blob): Promise<string> {
  const buffer = await blob.arrayBuffer();
  let binary = '';
  const bytes = new Uint8Array(buffer);
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}
