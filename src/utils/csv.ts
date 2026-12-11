function csvCell(value: unknown): string {
  let text = value === null || value === undefined ? '' : String(value);
  if (/^[\s\u0000-\u001f\u007f\u200b-\u200f\u2060\ufeff]*[=+\-@＝＋－＠]/u.test(text) || /^[\u0000-\u001f\u007f]/.test(text)) text = `'${text}`;
  return `"${text.replace(/"/g, '""')}"`;
}
export function serializeCsv(rows: unknown[][]): string { return rows.map(row=>row.map(csvCell).join(',')).join('\r\n'); }
export function downloadCsv(rows: unknown[][], fileName: string): void {
  const url = URL.createObjectURL(new Blob(['\uFEFF',serializeCsv(rows)],{type:'text/csv;charset=utf-8;'}));
  const link = document.createElement('a');
  try { link.href=url; link.download=fileName; document.body.appendChild(link); link.click(); }
  finally { link.remove(); setTimeout(()=>URL.revokeObjectURL(url),0); }
}
