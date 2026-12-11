import {waitForPrintAssets} from './printDocument';
import {normalizeCaptureColors} from './captureColors';
import {collectProtectedRanges,paginateCanvas} from './pdfPagination';
import html2canvas from 'html2canvas';
import { jsPDF } from 'jspdf';

/**
 * Generates a clean, sanitized filename based on student's full name.
 * Format: [ชื่อ-นามสกุลนิสิต].pdf (Option 2)
 */
export function getStudentPdfFileName(fullName?: string, fallbackStudentId?: string, kind: 'application' | 'score' = 'application'): string {
  const rawName = (fullName || '').trim() || (fallbackStudentId || '').trim() || 'นิสิต';
  // Strip characters illegal in filesystem names across OS
  const cleanName = rawName.replace(/[\x00-\x1f\x7f/\\?%*:|"<>]/g, '_').replace(/^[.\s]+|[.\s]+$/g, '').slice(0,120) || 'นิสิต';
  return `${kind === 'score' ? 'ใบคะแนนทุน' : 'ใบสมัครทุน'}_${cleanName}.pdf`;
}

/**
 * Exports an HTML element directly as a downloaded PDF file to user's computer.
 */
export async function downloadElementAsPdf(
  elementId: string,
  fileName: string
): Promise<boolean> {
  const element = document.getElementById(elementId);
  if (!element) {
    console.error(`Element with id ${elementId} not found`);
    return false;
  }

  try {
    await waitForPrintAssets(document,15000,element);
    let layout: {width:number;ranges:{start:number;end:number}[];forced:number[]} | undefined;
    const canvas = await html2canvas(element, {
      scale: 2, // High resolution for crisp Sarabun / Prompt Thai text
      useCORS: true,
      allowTaint: false,
      logging: false,
      backgroundColor: '#ffffff',
      onclone: (clonedDoc) => {
        const clonedEl = clonedDoc.getElementById(elementId);
        if (clonedEl) {
          clonedEl.style.maxHeight = 'none';
          clonedEl.style.overflow = 'visible';
          clonedEl.style.height = 'auto';
          clonedEl.style.overflowWrap='anywhere';
          for(const child of clonedEl.querySelectorAll<HTMLElement>('*'))if(child.tagName==='BUTTON'||child.classList.contains('print:hidden'))child.style.setProperty('display','none','important');
          const pageCssHeight=clonedEl.getBoundingClientRect().width*277/190;
          for(const img of clonedEl.querySelectorAll<HTMLImageElement>('img.print-page-img')){
            const page=img.closest('.page-break-inside-avoid')??img;
            const section=img.closest('.page-break-before');
            const first=section?.querySelector('img.print-page-img')===img;
            const contextTop=first?section!.getBoundingClientRect().top:page.getBoundingClientRect().top;
            const reserved=img.getBoundingClientRect().top-contextTop+16;
            img.style.maxHeight=`${Math.max(pageCssHeight/2,pageCssHeight-reserved)}px`;
            img.style.width='auto';img.style.maxWidth='100%';img.style.height='auto';img.style.display='block';img.style.marginInline='auto';
          }
          normalizeCaptureColors(clonedEl);
          const top=clonedEl.getBoundingClientRect().top;
          const ranges=collectProtectedRanges(clonedEl,1);
          const forced=Array.from(clonedEl.querySelectorAll('.page-break-before')).map(section=>{
            const first=section.querySelector('img.print-page-img');const page=first?.closest('.page-break-inside-avoid');
            if(page)ranges.push({start:section.getBoundingClientRect().top-top,end:page.getBoundingClientRect().bottom-top});
            return section.getBoundingClientRect().top-top;
          });
          layout={width:clonedEl.getBoundingClientRect().width,ranges,forced};
        }
      },
    });

    const pdf = new jsPDF('p', 'mm', 'a4');
    const pageWidth = 190, pageHeight = 277, margin = 10;
    if(!layout?.width||canvas.width<=0||canvas.height<=0)throw new Error('เอกสารยังไม่มีขนาดพร้อมส่งออก');
    const scale=canvas.width/layout.width;
    const ranges=layout.ranges.map(range=>({start:Math.floor(range.start*scale),end:Math.ceil(range.end*scale)}));
    const forced=layout.forced.map(point=>point*scale);
    const pages=paginateCanvas(canvas.height,canvas.width*pageHeight/pageWidth,ranges,forced);
    for(const [index,page] of pages.entries()){
      const slice=document.createElement('canvas');slice.width=canvas.width;slice.height=page.end-page.start;
      const context=slice.getContext('2d');if(!context)throw new Error('สร้างหน้าเอกสาร PDF ไม่สำเร็จ');
      context.drawImage(canvas,0,page.start,canvas.width,slice.height,0,0,canvas.width,slice.height);
      if(index>0)pdf.addPage();
      pdf.addImage(slice.toDataURL('image/jpeg',0.98),'JPEG',margin,margin,pageWidth,slice.height*pageWidth/canvas.width,undefined,'FAST');
      slice.width=0;slice.height=0;
    }
    pdf.save(fileName);
    return true;
  } catch (error) {
    console.error('Error generating PDF:', error);
    return false;
  }
}
