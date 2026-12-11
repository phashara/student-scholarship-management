const escapeHtml=(value: string)=>value.replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]!));
export interface PrintDocumentOptions {title: string; html: string; styles: string;}
/** html/styles come from the already-rendered React document, never raw form input. */
export function buildPrintDocument({title,html,styles}:PrintDocumentOptions): string {
  return `<!doctype html><html lang="th"><head><meta charset="utf-8"><title>${escapeHtml(title)}</title>${styles}<style>body{overflow-wrap:anywhere}button,.print\\:hidden{display:none!important}img.print-page-img{max-height:250mm;max-width:100%;width:auto!important;height:auto!important;object-fit:contain;display:block;margin-inline:auto}</style></head><body>${html}</body></html>`;
}
export async function waitForPrintAssets(doc: Document, timeoutMs=15000, root: ParentNode=doc): Promise<void> {
  const cleanups: (()=>void)[]=[];let timer: ReturnType<typeof setTimeout>;
  const loaded=(element: HTMLImageElement | HTMLLinkElement)=>new Promise<void>((resolve,reject)=>{
    const onLoad=()=>resolve();const onError=()=>reject(new Error('โหลดรูปหรือรูปแบบเอกสารสำหรับพิมพ์ไม่สำเร็จ'));
    element.addEventListener('load',onLoad,{once:true});element.addEventListener('error',onError,{once:true});
    cleanups.push(()=>{element.removeEventListener('load',onLoad);element.removeEventListener('error',onError)});
  });
  const links=Array.from(doc.querySelectorAll<HTMLLinkElement>('link[rel="stylesheet"]')).map(link=>link.sheet?Promise.resolve():loaded(link));
  const images=Array.from(root.querySelectorAll('img')).map(image=>image.complete?(image.naturalWidth===0&&image.src?Promise.reject(new Error('รูปเอกสารโหลดไม่สำเร็จ')):Promise.resolve()):loaded(image));
  const fonts=(async()=>{await Promise.all(links);doc.body?.getBoundingClientRect();await doc.fonts?.ready})();
  const ready=Promise.all([...links,...images,fonts]);
  try{await Promise.race([ready,new Promise<never>((_,reject)=>{timer=setTimeout(()=>reject(new Error('เอกสารยังโหลดไม่ครบ กรุณารอสักครู่แล้วลองพิมพ์ใหม่')),timeoutMs)})]);}
  finally{clearTimeout(timer!);cleanups.forEach(cleanup=>cleanup());}
}
export async function printDocument(options: PrintDocumentOptions): Promise<void> {
  const iframe=document.createElement('iframe');iframe.title=options.title;iframe.style.cssText='position:fixed;width:0;height:0;border:0;visibility:hidden';document.body.appendChild(iframe);
  const view=iframe.contentWindow;const doc=view?.document;
  if(!view||!doc){iframe.remove();throw new Error('เปิดเอกสารสำหรับพิมพ์ไม่สำเร็จ')}
  let cleanupTimer: ReturnType<typeof setTimeout> | undefined;
  const cleanup=()=>{if(cleanupTimer)clearTimeout(cleanupTimer);iframe.remove()};
  try{
    doc.open();doc.write(buildPrintDocument(options));doc.close();
    await waitForPrintAssets(doc);
    view.addEventListener('afterprint',cleanup,{once:true});cleanupTimer=setTimeout(cleanup,60000);
    view.focus();view.print();
  }catch(error){cleanup();throw error}
}
