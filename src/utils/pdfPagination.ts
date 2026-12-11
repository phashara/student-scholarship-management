export type ProtectedRange = {start: number; end: number};
export function paginateCanvas(height: number, pageHeight: number, ranges: ProtectedRange[], forcedBreaks: number[]=[]): ProtectedRange[] {
  if(!Number.isFinite(height)||height<=0||!Number.isFinite(pageHeight)||pageHeight<1)return [];
  const pages: ProtectedRange[]=[];let start=0;
  while(start<height){
    let end=Math.min(height,start+Math.floor(pageHeight));
    const forced=forcedBreaks.filter(point=>point>start+1&&point<=end).sort((a,b)=>a-b)[0];
    if(forced!==undefined)end=Math.floor(forced);
    else if(end<height){
      while(true){const intersect=ranges.filter(range=>range.end-range.start<=pageHeight&&range.start>start&&range.start<end&&range.end>end);if(!intersect.length)break;end=Math.floor(Math.min(...intersect.map(range=>range.start)));}
    }
    if(end<=start)end=Math.min(height,start+Math.floor(pageHeight));
    pages.push({start,end});start=end;
  }
  return pages;
}
export function collectProtectedRanges(element: HTMLElement, scale: number): ProtectedRange[] {
  const top=element.getBoundingClientRect().top;const ranges: ProtectedRange[]=[];
  const add=(rect: DOMRect)=>{if(rect.height>0)ranges.push({start:Math.max(0,Math.floor((rect.top-top)*scale)-1),end:Math.ceil((rect.bottom-top)*scale)+1})};
  for(const block of element.querySelectorAll('tr,h1,h2,h3,h4,img,.page-break-inside-avoid'))add(block.getBoundingClientRect());
  const walker=element.ownerDocument.createTreeWalker(element,NodeFilter.SHOW_TEXT);
  let text: Node | null;
  while((text=walker.nextNode())){if(!text.textContent?.trim())continue;const range=element.ownerDocument.createRange();range.selectNodeContents(text);for(const rect of range.getClientRects())add(rect);range.detach();}
  return ranges;
}
