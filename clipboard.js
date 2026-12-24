import {colName,inputValue,editMany,styleIndex,translateFormula,restrictedCell} from './engine.js';
export const MAX_CELLS=30000,MAX_CHARS=2000000;
export function bounds(r,c,anchor,mode,maxR,maxC){
 return {r1:mode==='columns'||mode==='all'?1:Math.min(r,anchor[0]),r2:mode==='columns'||mode==='all'?maxR:Math.max(r,anchor[0]),c1:mode==='rows'||mode==='all'?1:Math.min(c,anchor[1]),c2:mode==='rows'||mode==='all'?maxC:Math.max(c,anchor[1])};
}
export function selectionText(sheet,b){
 let count=(b.r2-b.r1+1)*(b.c2-b.c1+1);
 if(count>MAX_CELLS)throw Error('Selection exceeds the 30,000-cell prototype limit.');
 let rows=[],size=0;
 for(let r=b.r1;r<=b.r2;r++){let row=[];for(let c=b.c1;c<=b.c2;c++){
  let v=sheet.calc.get(colName(c)+r),s=v==null?'':String(v);
  if(/[\t\r\n"]/.test(s))s='"'+s.replace(/"/g,'""')+'"';
  size+=s.length+1;if(size>MAX_CHARS)throw Error('Selection exceeds the clipboard text limit.');
  row.push(s);
 }rows.push(row.length===1&&row[0]===''?'""':row.join('\t'))}
 return rows.join('\n');
}
export function parseTSV(text){
 if(typeof text!=='string'||text.length>MAX_CHARS)throw Error('Clipboard text is too large.');
 let rows=[],row=[],value='',quoted=false,closed=false,count=0;
 function cell(){row.push(value);value='';closed=false;if(++count>MAX_CELLS)throw Error('Paste exceeds the 30,000-cell prototype limit.')}
 function line(){cell();rows.push(row);row=[]}
 for(let i=0;i<text.length;i++){
  let ch=text[i];if(quoted){if(ch==='"'){if(text[i+1]==='"'){value+='"';i++}else {quoted=false;closed=true}}else value+=ch;continue}
  if(ch==='"'&&!value&&!closed){quoted=true;continue}
  if(ch==='\t'){cell();continue}
  if(ch==='\r'||ch==='\n'){if(ch==='\r'&&text[i+1]==='\n')i++;line();continue}
  if(closed)throw Error('Invalid quoted clipboard field.');
  value+=ch;
 }
 if(quoted)throw Error('Unclosed quoted clipboard field.');
 if(row.length||value||closed||!rows.length){line()}
 return rows;
}
export function pasteValues(book,tab,r,c,text,maxR,maxC){
 let rows=parseTSV(text);
 if(r+rows.length-1>maxR||rows.some(row=>c+row.length-1>maxC))throw Error('Paste exceeds prototype worksheet extent. No changes made.');
 let edits=[];for(let i=0;i<rows.length;i++)for(let j=0;j<rows[i].length;j++){
  let raw=rows[i][j];edits.push({address:colName(c+j)+(r+i),raw:raw.startsWith('=')||raw.startsWith("'")?raw:inputValue(raw),formula:false});
 }
 editMany(book,tab,edits);return edits.length;
}

export function captureCells(book,tab,b){
 const s=book.sheets[tab],height=b.r2-b.r1+1,width=b.c2-b.c1+1;
 if(height*width>MAX_CELLS)throw Error('Selection exceeds the 30,000-cell prototype limit.');
 // Do not copy partial merged/validated/link semantics as ordinary formatted cells.
 const protectedSource=s.restricted.some(x=>x.r1<=b.r2&&x.r2>=b.r1&&x.c1<=b.c2&&x.c2>=b.c1);
 if(protectedSource)throw Error('Protected source cells can be copied as values only.');
 let cells=[];for(let r=b.r1;r<=b.r2;r++)for(let c=b.c1;c<=b.c2;c++){
   let cell=s.cells.get(colName(c)+r);cells.push({raw:cell?.raw??null,formula:!!cell?.formula,style:styleIndex(s,r,c)});
 }
 return {r:b.r1,c:b.c1,width,height,cells};
}
export function pasteCells(book,tab,r,c,clip,maxR,maxC){
 if(!clip||clip.width*clip.height>MAX_CELLS||clip.cells.length!==clip.width*clip.height)throw Error('Invalid internal clipboard.');
 if(r+clip.height-1>maxR||c+clip.width-1>maxC)throw Error('Paste exceeds worksheet extent. No changes made.');
 let dr=r-clip.r,dc=c-clip.c,edits=[];
 for(let i=0;i<clip.cells.length;i++){let x=clip.cells[i],rr=r+Math.floor(i/clip.width),cc=c+i%clip.width;
  edits.push({address:colName(cc)+rr,raw:x.formula?translateFormula(x.raw,dr,dc):x.raw,formula:x.formula,style:x.style});
 }
 editMany(book,tab,edits);return edits.length;
}

// Typed internal values: avoid TSV re-parsing, which would change text such as "001" or "123".
export function captureValues(book,tab,b){
 const s=book.sheets[tab],height=b.r2-b.r1+1,width=b.c2-b.c1+1;
 if(height*width>MAX_CELLS)throw Error('Selection exceeds 30,000 cells.');
 const cells=[];for(let r=b.r1;r<=b.r2;r++)for(let c=b.c1;c<=b.c2;c++)cells.push(s.calc.get(colName(c)+r)??null);
 return {height,width,cells};
}
export function pasteCapturedValues(book,tab,r,c,clip,maxR,maxC){
 if(!clip||clip.height*clip.width>MAX_CELLS||clip.cells.length!==clip.height*clip.width||r+clip.height-1>maxR||c+clip.width-1>maxC)throw Error('Paste exceeds worksheet extent. No changes made.');
 let edits=clip.cells.map((raw,i)=>({address:colName(c+i%clip.width)+(r+Math.floor(i/clip.width)),raw,formula:false}));
 // Preserve native error semantics rather than converting an error into ordinary text.
 if(edits.some(x=>typeof x.raw==='string'&&/^#(?:DIV\/0!|VALUE!|REF!|CYCLE!|NAME\?|NUM!|ERROR!|N\/A)$/.test(x.raw)))throw Error('Clipboard contains error values. Correct errors before pasting values.');
 editMany(book,tab,edits);return edits.length;
}

// Range entry helpers; preserve typed prefix/suffix, never commit a formula here.
export function referenceSlot(text,pos){
 if(typeof text!=='string'||text[0]!=='='||!Number.isInteger(pos)||pos<1||pos>text.length)return false;
 return /[=(,+\-*/]\s*$/.test(text.slice(0,pos));
}
export function referenceLabel(a,b){
 const r1=Math.min(a[0],b[0]),r2=Math.max(a[0],b[0]),c1=Math.min(a[1],b[1]),c2=Math.max(a[1],b[1]);
 let first=colName(c1)+r1,last=colName(c2)+r2;return first===last?first:first+':'+last;
}
export function referenceText(prefix,suffix,a,b){
 let ref=referenceLabel(a,b);return {text:prefix+ref+suffix,caret:prefix.length+ref.length};
}
