// Display-only worksheet geometry and style interpretation.
const kids=(n,k)=>n?.children?.filter(x=>x.name?.split(':').at(-1)===k)||[],one=(n,k)=>kids(n,k)[0];
const clamp=(x,lo,hi)=>Math.min(hi,Math.max(lo,x));
const numeric=(n,d)=>Number.isFinite(+n)?+n:d;
const yes=n=>['1','true'].includes(n);
export function axis(count,defaults,ranges){
 const sizes=new Float64Array(count+1);sizes.fill(defaults,1);
 for(const {first,last,size} of ranges)for(let i=Math.max(1,first);i<=Math.min(last,count);i++)sizes[i]=size;
 const offsets=new Float64Array(count+1);for(let i=1;i<=count;i++)offsets[i]=offsets[i-1]+sizes[i];
 return {sizes,offsets,count,total:offsets[count]};
}
export function indexAt(a,pos){pos=clamp(pos,0,Math.max(0,a.total-0.001));let lo=1,hi=a.count;while(lo<hi){let m=(lo+hi)>>1;if(a.offsets[m]<=pos)lo=m+1;else hi=m}return lo}
export function visibleRange(a,scroll,viewport,overscan=100){return [indexAt(a,Math.max(0,scroll-overscan)),indexAt(a,scroll+viewport+overscan)]}
export function ensureVisible(a,i,scroll,size,header){const start=a.offsets[i-1],end=a.offsets[i];const view=Math.max(1,size-header);if(start<scroll)return start;if(end>scroll+view)return end-start>view?start:Math.max(0,end-view);return scroll}
export function sheetGeometry(root,rows,cols,scale=1){
 const fmt=one(root,'sheetFormatPr')?.attrs||{},defH=clamp(numeric(fmt.defaultRowHeight,15)*4/3,18,600),defW=clamp(numeric(fmt.defaultColWidth,12)*7+5,24,800);
 const rowRanges=kids(one(root,'sheetData'),'row').filter(n=>n.attrs.ht!==undefined||yes(n.attrs.hidden)).map(n=>({first:+n.attrs.r,last:+n.attrs.r,size:yes(n.attrs.hidden)?0:clamp(numeric(n.attrs.ht,15)*4/3,12,600)}));
 const colRanges=kids(one(root,'cols'),'col').map(n=>({first:+n.attrs.min,last:+n.attrs.max,size:yes(n.attrs.hidden)?0:clamp(numeric(n.attrs.width,numeric(fmt.defaultColWidth,12))*7+5,16,800)}));
 return {rows:axis(rows,defH*scale,rowRanges.map(x=>({...x,size:x.size*scale}))),cols:axis(cols,defW*scale,colRanges.map(x=>({...x,size:x.size*scale})))};
}
const indexed=['000000','FFFFFF','FF0000','00FF00','0000FF','FFFF00','FF00FF','00FFFF','000000','FFFFFF','FF0000','00FF00','0000FF','FFFF00','FF00FF','00FFFF','800000','008000','000080','808000','800080','008080','C0C0C0','808080','9999FF','993366','FFFFCC','CCFFFF','660066','FF8080','0066CC','CCCCFF','000080','FF00FF','FFFF00','00FFFF','800080','800000','008080','0000FF','00CCFF','CCFFFF','CCFFCC','FFFF99','99CCFF','FF99CC','CC99FF','FFCC99','3366FF','33CCCC','99CC00','FFCC00','FF9900','FF6600','666699','969696','003366','339966','003300','333300','993300','993366','333399','333333'];
const themeKeys=['lt1','dk1','lt2','dk2','accent1','accent2','accent3','accent4','accent5','accent6','hlink','folHlink'];
function rgb(hex){return /^[0-9a-f]{6,8}$/i.test(hex||'')?hex.slice(-6):null}
function color(node,theme,custom){if(!node)return null;let a=node.attrs||{},h=rgb(a.rgb);if(!h&&a.theme!==undefined)h=theme[+a.theme];if(!h&&a.indexed!==undefined)h=custom[+a.indexed]||indexed[+a.indexed];if(!h)return null;const t=clamp(numeric(a.tint,0),-1,1);if(t){h=h.match(/../g).map(x=>{let v=parseInt(x,16);return Math.round(t<0?v*(1+t):v+(255-v)*t).toString(16).padStart(2,'0')}).join('')}return '#'+h}
export function stylePalette(root,themeRoot){
 const scheme=one(one(themeRoot,'themeElements'),'clrScheme'),theme=themeKeys.map(k=>{let n=one(scheme,k)?.children?.find(x=>x.name);return rgb(n?.attrs?.lastClr||n?.attrs?.val)}),custom=kids(one(one(root,'colors'),'indexedColors'),'rgbColor').map(n=>rgb(n.attrs.rgb));
 const fonts=kids(one(root,'fonts'),'font'),fills=kids(one(root,'fills'),'fill'),borders=kids(one(root,'borders'),'border'),bases=kids(one(root,'cellStyleXfs'),'xf');
 const colorOf=n=>color(n,theme,custom);
 return kids(one(root,'cellXfs'),'xf').map(x=>{
  let a=x.attrs||{},base=bases[+a.xfId]?.attrs||{},font=fonts[+(a.fontId??base.fontId??0)],fill=one(fills[+(a.fillId??base.fillId??0)],'patternFill'),border=borders[+(a.borderId??base.borderId??0)],align=one(x,'alignment')?.attrs||one(bases[+a.xfId],'alignment')?.attrs||{},out={};
  const fg=colorOf(one(font,'color'));if(fg)out.color=fg;
  if(one(font,'b')&&!['0','false'].includes(one(font,'b').attrs.val))out.fontWeight='700';
  if(one(font,'i')&&!['0','false'].includes(one(font,'i').attrs.val))out.fontStyle='italic';
  if(one(font,'u')&&one(font,'u').attrs.val!=='none')out.textDecoration='underline';
  let size=+one(font,'sz')?.attrs.val;if(Number.isFinite(size)&&size>0)out.fontSize=clamp(size*4/3,8,96)+'px';
  let fname=one(font,'name')?.attrs.val;if(fname)out.fontFamily=fontStack(fname);
  let bg=fill?.attrs.patternType==='solid'?colorOf(one(fill,'fgColor')):null;if(bg)out.backgroundColor=bg;
  if(['left','center','right'].includes(align.horizontal))out.textAlign=align.horizontal;
  for(const side of ['left','right','top','bottom']){let node=one(border,side),style=node?.attrs.style;if(style&&style!=='none')out['border'+side[0].toUpperCase()+side.slice(1)]=(style==='medium'||style==='thick'?'2px':'1px')+' '+(style==='dashed'?'dashed':style==='dotted'?'dotted':'solid')+' '+(colorOf(one(node,'color'))||'#314352')}
  return out;
 });
}

export function fontStack(name){const n=String(name||'Arial').replace(/["\\;{}]/g,'');return n.toLowerCase()==='calibri'? '"Calibri", "Arial", sans-serif': '"'+n+'", '+(/times|serif/i.test(n)?'serif':/courier|mono/i.test(n)?'monospace':'Arial, sans-serif')}
export function visibleIndex(a,n,dir=1){
 n=clamp(n,1,a.count);
 if(a.sizes[n]>0)return n;
 for(let i=n+dir;i>=1&&i<=a.count;i+=dir)if(a.sizes[i]>0)return i;
 for(let i=n-dir;i>=1&&i<=a.count;i-=dir)if(a.sizes[i]>0)return i;
 return n;
}
