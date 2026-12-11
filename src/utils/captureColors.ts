/** Resolve browser-supported CSS Color4 values before html2canvas's older parser. */
export function normalizeCaptureColors(root: HTMLElement): void {
  const doc=root.ownerDocument;const view=doc.defaultView;const context=doc.createElement('canvas').getContext('2d',{willReadFrequently:true});
  if(!view||!context)return;
  const colors=new Map<string,string>();
  const rgb=(color: string)=>{
    const cached=colors.get(color);if(cached)return cached;
    context.clearRect(0,0,1,1);context.fillStyle=color;context.fillRect(0,0,1,1);
    const [r,g,b,a]=context.getImageData(0,0,1,1).data;const resolved=`rgba(${r},${g},${b},${a/255})`;colors.set(color,resolved);return resolved;
  };
  const convert=(value: string)=>{
    const pattern=/\b(?:oklch|oklab|lch|lab|color|color-mix)\(/g;let match: RegExpExecArray | null;
    while((match=pattern.exec(value))){let end=pattern.lastIndex,depth=1;while(depth&&end<value.length){if(value[end]==='(')depth++;if(value[end]===')')depth--;end++}if(depth)break;const replacement=rgb(value.slice(match.index,end));value=value.slice(0,match.index)+replacement+value.slice(end);pattern.lastIndex=match.index+replacement.length;}
    return value;
  };
  const properties=['color','background-color','border-top-color','border-right-color','border-bottom-color','border-left-color','outline-color','text-decoration-color','-webkit-text-stroke-color','box-shadow','text-shadow','background-image','fill','stroke'];
  for(const element of [root,...Array.from(root.querySelectorAll<HTMLElement>('*'))]){
    const style=view.getComputedStyle(element);
    for(const property of properties){const value=style.getPropertyValue(property);if(/\b(?:oklch|oklab|lch|lab|color|color-mix)\(/.test(value))element.style.setProperty(property,convert(value),'important');}
    element.style.setProperty('animation','none','important');element.style.setProperty('transition','none','important');
  }
}
