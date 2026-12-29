import {formatCode,isCalendarFormat,calendarInput,displayValue} from './formats.js';
// Feasibility spike, no network APIs. Classic sax.js must be loaded first.
const te=new TextEncoder(), td=new TextDecoder('utf-8',{fatal:true});
const u16=(v,o)=>v.getUint16(o,true),u32=(v,o)=>v.getUint32(o,true);
const crcTable=Uint32Array.from({length:256},(_,i)=>{for(let j=0;j<8;j++)i=(i&1)?0xedb88320^(i>>>1):i>>>1;return i});
export function crc32(a){let c=0xffffffff;for(const x of a)c=crcTable[(c^x)&255]^(c>>>8);return (c^0xffffffff)>>>0}
const MAX=64*1024*1024, ENTRY=32*1024*1024;
function safeName(n){return n&& !n.startsWith('/')&&!n.includes('\\')&&!n.split('/').some(x=>x==='..'||x==='.')&&!/[\x00-\x1f]/.test(n)}
export async function unzip(input){
 const a=new Uint8Array(input),v=new DataView(a.buffer,a.byteOffset,a.byteLength);if(a.length>MAX||a.length<22)throw Error('Unsupported ZIP size');
 let e=a.length-22;while(e>=Math.max(0,a.length-65557)&&(u32(v,e)!==0x06054b50||e+22+u16(v,e+20)!==a.length))e--;
 if(e<Math.max(0,a.length-65557)||u16(v,e+4)||u16(v,e+6)||u16(v,e+8)!==u16(v,e+10))throw Error('ZIP directory missing or multipart');
 let p=u32(v,e+16), end=p+u32(v,e+12), count=u16(v,e+10),sum=0;
 if(count>1000||end!==e)throw Error('ZIP directory out of bounds');
 const m=new Map();
 for(let i=0;i<count;i++){
  if(p+46>end||u32(v,p)!==0x02014b50)throw Error('Invalid ZIP directory');
  let flag=u16(v,p+8),method=u16(v,p+10),crc=u32(v,p+16),compressed=u32(v,p+20),size=u32(v,p+24),nl=u16(v,p+28),xl=u16(v,p+30),cl=u16(v,p+32),off=u32(v,p+42);
  if(p+46+nl+xl+cl>end||off+30>u32(v,e+16)||size>ENTRY||(sum+=size)>MAX||flag&1||![0,8].includes(method))throw Error('Unsupported/encrypted or oversized ZIP entry');
  let name=td.decode(a.subarray(p+46,p+46+nl));p+=46+nl+xl+cl;
  if(!safeName(name)||m.has(name)||u32(v,off)!==0x04034b50||u16(v,off+8)!==method)throw Error('Unsafe ZIP entry');
  let localNameLength=u16(v,off+26),start=off+30+localNameLength+u16(v,off+28);
  if(start+compressed>u32(v,e+16)||td.decode(a.subarray(off+30,off+30+localNameLength))!==name)throw Error('Invalid ZIP entry bounds');
  let bytes=a.subarray(start,start+compressed);
  if(method===8){
   if(typeof DecompressionStream==='undefined')throw Error('This browser lacks local ZIP decompression');
   let reader=new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader(),parts=[],length=0;
   try{while(true){let {done,value}=await reader.read();if(done)break;length+=value.length;if(length>size||length>ENTRY)throw Error('ZIP expansion limit');parts.push(value)}}finally{await reader.cancel().catch(()=>{})}
   bytes=new Uint8Array(length);let q=0;for(let part of parts){bytes.set(part,q);q+=part.length}
  }
  if(bytes.length!==size||crc32(bytes)!==crc)throw Error('ZIP integrity check failed');m.set(name,bytes);
 }
 if(p!==end)throw Error('Unexpected directory data');return m;
}
export function zipStored(entries){
 let locals=[],centrals=[],offset=0,cdSize=0;
 for(const [name,bytes] of entries){
  if(!safeName(name)||bytes.length>ENTRY)throw Error('Output limit');let n=te.encode(name),crc=crc32(bytes),l=new Uint8Array(30+n.length),c=new Uint8Array(46+n.length),lv=new DataView(l.buffer),cv=new DataView(c.buffer);
  lv.setUint32(0,0x04034b50,true);lv.setUint16(4,20,true);lv.setUint16(6,0x800,true);lv.setUint32(14,crc,true);lv.setUint32(18,bytes.length,true);lv.setUint32(22,bytes.length,true);lv.setUint16(26,n.length,true);l.set(n,30);
  cv.setUint32(0,0x02014b50,true);cv.setUint16(4,20,true);cv.setUint16(6,20,true);cv.setUint16(8,0x800,true);cv.setUint32(16,crc,true);cv.setUint32(20,bytes.length,true);cv.setUint32(24,bytes.length,true);cv.setUint16(28,n.length,true);cv.setUint32(42,offset,true);c.set(n,46);
  locals.push(l,bytes);centrals.push(c);offset+=l.length+bytes.length;cdSize+=c.length;
 }
 if(offset+cdSize>MAX||entries.size>1000)throw Error('Output exceeds prototype limit');
 let e=new Uint8Array(22),v=new DataView(e.buffer);v.setUint32(0,0x06054b50,true);v.setUint16(8,entries.size,true);v.setUint16(10,entries.size,true);v.setUint32(12,cdSize,true);v.setUint32(16,offset,true);
 let out=new Uint8Array(offset+cdSize+22),p=0;for(const b of [...locals,...centrals,e]){out.set(b,p);p+=b.length}return out;
}
const local=n=>n?.name?.split(':').at(-1),kids=(n,k)=>n?.children?.filter(x=>x.name&&local(x)===k)||[],one=(n,k)=>kids(n,k)[0],txt=n=>n?.children?.map(x=>x.text??(x.name?txt(x):'')).join('')||'';
const el=(name,attrs={},children=[])=>({name,attrs,children});const es=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
function parse(bytes){
 let str=td.decode(bytes);if(/<!\s*(?:DOCTYPE|ENTITY)/i.test(str))throw Error('Unsafe XML declaration');
 let root={children:[]},stack=[root],count=0,p=globalThis.sax.parser(true,{trim:false,normalize:false,lowercase:false});
 p.onopentag=t=>{if(stack.length>64||++count>2000000)throw Error('XML complexity limit');let n=el(t.name,t.attributes,[]);stack.at(-1).children.push(n);stack.push(n)};
 p.onclosetag=()=>stack.pop();p.ontext=t=>stack.at(-1).children.push({text:t});p.oncdata=t=>stack.at(-1).children.push({text:t});p.oncomment=t=>stack.at(-1).children.push({comment:t});p.onprocessinginstruction=t=>{if(t.name!=='xml')throw Error('Unsupported XML processing instruction')};p.onerror=e=>{throw e};p.write(str).close();
 return root.children.find(x=>x.name);
}
function xml(n){if(n.name){let a=Object.entries(n.attrs||{}).map(([k,v])=>' '+k+'="'+es(v)+'"').join('');return '<'+n.name+a+(n.children.length?'>'+n.children.map(xml).join('')+'</'+n.name+'>':'/>')}if(n.comment!==undefined)return '<!--'+n.comment+'-->';return es(n.text||'')}
const encode=n=>te.encode('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'+xml(n));
export function colName(n){let s='';while(n){n--;s=String.fromCharCode(65+n%26)+s;n=Math.floor(n/26)}return s}
export function coord(a){let m=/^([A-Z]{1,3})([1-9]\d{0,6})$/.exec(a);if(!m)throw Error('Invalid address');let c=0;for(let x of m[1])c=c*26+x.charCodeAt(0)-64;let r=+m[2];if(c>16384||r>1048576)throw Error('Address out of bounds');return [r,c]}
const normalize=a=>a.replaceAll('$','').toUpperCase();
export function valueOf(raw){if(raw===null||raw===undefined||raw==='')return null;if(typeof raw==='number')return raw;if(typeof raw==='string'&&raw[0]==='=')return raw;return raw}
export function inputValue(s){if(s==='')return null;if(s[0]==='=')return s;if(s[0]==="'")return s.slice(1);if(/^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$/.test(s)&&Number.isFinite(+s)&&!/^0\d/.test(s))return +s;return s}
const ERR=/^#(?:DIV\/0!|VALUE!|REF!|CYCLE!|NAME\?|NUM!|ERROR!)$/;
function tokens(formula){let src=formula.slice(1),out=[];while(src.length){let m=/^\s+/.exec(src);if(m){src=src.slice(m[0].length);continue}
 m=/^(?:\$?[A-Za-z]{1,3}\$?[1-9]\d{0,6}|(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?|[A-Za-z]+|[+\-*/():,])/.exec(src);if(!m)throw Error('#NAME?');out.push(m[0]);src=src.slice(m[0].length);if(out.length>2048)throw Error('#NUM!')}return out}
function scalar(x){if(Array.isArray(x))throw Error('#VALUE!');if(x===null)return 0;if(typeof x==='number'&&Number.isFinite(x))return x;if(typeof x==='string'&&ERR.test(x))throw Error(x);throw Error('#VALUE!')}
export function formulaEval(f,get){
 let ts=tokens(f),p=0, depth=0;if(ts.some(t=>/^[A-Za-z]+$/.test(t)&&!['SUM','AVERAGE'].includes(t.toUpperCase())))throw Error('#NAME?');
 function expr(){let x=term();while(['+','-'].includes(ts[p])){let op=ts[p++],y=term();x=op==='+'?scalar(x)+scalar(y):scalar(x)-scalar(y)}return x}
 function term(){let x=atom();while(['*','/'].includes(ts[p])){let op=ts[p++],y=scalar(atom());x=scalar(x);if(op==='/'&&y===0)throw Error('#DIV/0!');x=op==='*'?x*y:x/y}return x}
 function atom(){if(++depth>64)throw Error('#NUM!');try{let t=ts[p++];if(!t)throw Error('#ERROR!');
 if(t==='+'||t==='-')return (t==='-'?-1:1)*scalar(atom());
 if(t==='('){let n=expr();if(ts[p++]!==')')throw Error('#ERROR!');return n}
 if(/^\$?[a-z]{1,3}\$?[1-9]\d*$/i.test(t)){let a=normalize(t);coord(a);if(ts[p]!==':')return get(a);p++;let b=normalize(ts[p++]||''),[r1,c1]=coord(a),[r2,c2]=coord(b);if((Math.abs(r2-r1)+1)*(Math.abs(c2-c1)+1)>300000)throw Error('#NUM!');let vals=[];for(let r=Math.min(r1,r2);r<=Math.max(r1,r2);r++)for(let c=Math.min(c1,c2);c<=Math.max(c1,c2);c++)vals.push(get(colName(c)+r));return vals}
 if(/^[A-Za-z]+$/.test(t)){let fn=t.toUpperCase();if(!['SUM','AVERAGE'].includes(fn)||ts[p++]!=='(')throw Error('#NAME?');let args=[];if(ts[p]!==')'){while(true){let a=expr();args.push(...(Array.isArray(a)?a:[a]));if(ts[p]!==',')break;p++}}if(ts[p++]!==')')throw Error('#ERROR!');for(let a of args)if(typeof a==='string'&&ERR.test(a))throw Error(a);let ns=args.filter(a=>typeof a==='number'),sum=ns.reduce((a,b)=>a+b,0);if(fn==='AVERAGE'&&!ns.length)throw Error('#DIV/0!');return fn==='SUM'?sum:sum/ns.length}
 if(/^\d|^\./.test(t)&&Number.isFinite(+t))return +t;throw Error('#NAME?')
 }finally{depth--}}
 let x=scalar(expr());if(p!==ts.length)throw Error('#ERROR!');if(!Number.isFinite(x))throw Error('#NUM!');return x;
}
export function calculate(cells){
 let cache=new Map(),vis=new Set();
 function get(a){if(cache.has(a))return cache.get(a);let raw=cells.get(a)?.raw??null;if(typeof raw!=='string'||raw[0]!=='='||cells.get(a)?.formula===false)return raw;if(vis.has(a))return '#CYCLE!';if(vis.size>=128)return '#NUM!';vis.add(a);let n;try{n=formulaEval(raw,get)}catch(e){n=ERR.test(e.message)?e.message:'#ERROR!'}vis.delete(a);cache.set(a,n);return n}
 for(let [a,c] of cells)if(c.formula)get(a);return {get,cache};
}
function readCell(n,shared){let type=n.attrs.t||'n',v=one(n,'v'),f=one(n,'f');if(f)return {raw:'='+txt(f),formula:true,node:n};let x=txt(v);let raw=null;if(type==='s'){raw=shared[+x]??''}else if(type==='inlineStr'){raw=kids(one(n,'is'),'t').map(txt).join('')||kids(one(n,'is'),'r').map(r=>txt(one(r,'t'))).join('')}else if(type==='str'||type==='e'||type==='d')raw=x;else if(type==='b')raw=x==='1'?true:false;else if(x!=='')raw=Number(x);return {raw,formula:false,node:n}}
function pathTarget(target){let p=target.startsWith('/')?target.slice(1):'xl/'+target;if(!safeName(p))throw Error('Unsafe worksheet path');return p}

// Remove only unused external/broken workbook metadata from a new byte copy.
export async function prepareEditableCopy(input){
 let entries=await unzip(input),wb=parse(entries.get('xl/workbook.xml')),wr=parse(entries.get('xl/_rels/workbook.xml.rels')),ct=parse(entries.get('[Content_Types].xml'));
 const dn=one(wb,'definedNames'),bad=kids(dn,'definedName').filter(n=>/\[\d+\]|#REF!/.test(txt(n))),badNames=new Set(bad.map(n=>String(n.attrs.name||'').toLowerCase()));
 const external=/\[\d+\]|\[[^\]]+\.(?:xlsx|xlsm|xls|xlsb)\]/i;
 const used=expression=>external.test(expression)||[...badNames].some(n=>n&&new RegExp('(^|[^a-z0-9_.])'+n.replace(/[.*+?^$${}()|[\]\\]/g,'\\$&')+'($|[^a-z0-9_.])','i').test(expression));
 const scan=n=>{if(!n?.name)return;if(/^(?:f|formula|formula1|formula2|definedName)$/i.test(local(n))&&used(txt(n)))throw Error('A formula or validation rule may use an obsolete reference. No cleanup performed.');for(const c of n.children||[])scan(c)};
 for(const n of kids(dn,'definedName'))if(!bad.includes(n))scan(n);
 for(const [path,bytes] of entries)if(path.startsWith('xl/')&&path.endsWith('.xml')&&path!=='xl/workbook.xml'&&!path.startsWith('xl/externalLinks/'))scan(parse(bytes));
 const refs=one(wb,'externalReferences'),rels=kids(wr,'Relationship').filter(n=>(n.attrs.Type||'').endsWith('/externalLink'));
 const ids=new Set(rels.map(n=>n.attrs.Id));
 if(kids(refs,'externalReference').some(n=>!ids.has(n.attrs['r:id'])))throw Error('Unrecognized external reference structure; no cleanup performed.');
 if(kids(refs,'externalReference').length!==rels.length)throw Error('Unrecognized external relationship structure; no cleanup performed.');
 const removed=rels.length+bad.length;
 if(!removed)throw Error('No safely removable workbook references detected.');
 if(refs)wb.children=wb.children.filter(n=>n!==refs);
 if(dn){dn.children=dn.children.filter(n=>!bad.includes(n));if(!kids(dn,'definedName').length)wb.children=wb.children.filter(n=>n!==dn)}
 wr.children=wr.children.filter(n=>!rels.includes(n));
 ct.children=ct.children.filter(n=>!String(n.attrs?.PartName||'').startsWith('/xl/externalLinks/'));
 for(const path of entries.keys())if(path.startsWith('xl/externalLinks/'))entries.delete(path);
 entries.set('xl/workbook.xml',encode(wb));entries.set('xl/_rels/workbook.xml.rels',encode(wr));entries.set('[Content_Types].xml',encode(ct));
 return {bytes:zipStored(entries),removedLinks:rels.length,removedNames:bad.length};
}
function cellRange(ref){let parts=ref.replaceAll('$','').split(':');if(parts.length>2)throw Error('Unsupported protected range');let [r,c]=coord(parts[0]),[r2,c2]=coord(parts[1]||parts[0]);return {r1:Math.min(r,r2),r2:Math.max(r,r2),c1:Math.min(c,c2),c2:Math.max(c,c2)}}
export function restrictedCell(sheet,r,c){return sheet.restricted?.some(x=>r>=x.r1&&r<=x.r2&&c>=x.c1&&c<=x.c2)||false}

export async function openBook(buffer){
 let entries=await unzip(buffer), warnings=[], notices=[], blocked=false;
 const fail=s=>{warnings.push(s);blocked=true}, get=p=>{if(!entries.has(p))throw Error('Missing workbook component '+p);return parse(entries.get(p))};
 for(const p of entries.keys())if(!/^(?:\[Content_Types\]\.xml|_rels\/\.rels|docProps\/(?:core|app)\.xml|xl\/(?:workbook\.xml|_rels\/workbook\.xml\.rels|styles\.xml|sharedStrings\.xml|calcChain\.xml|theme\/theme\d+\.xml|worksheets\/(?:sheet\d+\.xml|_rels\/sheet\d+\.xml\.rels)))$/.test(p))fail('Unqualified package part: '+p.replace(/\d+/g,'#'));
 for(const p of entries.keys())if(/(?:externalLinks\/|vbaProject|activeX\/|embeddings\/|pivotTables\/|pivotCache\/|connections\.xml|queryTables\/|drawings\/|tables\/|threadedComments\/|\/comments\d*\.xml|customXml\/|_xmlsignatures\/)/i.test(p))fail('Unsupported workbook object: '+p.replace(/\d+/g,'#'));
 for(const [p,b] of entries)if(/\.rels$/i.test(p)){let r=parse(b);for(const n of kids(r,'Relationship')){let type=(n.attrs.Type||'unknown').split('/').at(-1);if(/^xl\/worksheets\/_rels\/sheet\d+\.xml\.rels$/.test(p)&&type==='hyperlink'&&n.attrs.TargetMode==='External'){notices.push('External hyperlink preserved, inactive in SS_Max.');continue}if(/^xl\/worksheets\/_rels\//.test(p))fail('Worksheet relationship: '+type+' ('+p+')');if(n.attrs.TargetMode==='External')fail('External relationship: '+type+' (not opened)')}}
 let types=get('[Content_Types].xml');if(types.children.some(n=>n.attrs&&/(macroEnabled|vbaProject|activeX|oleObject)/i.test(n.attrs.ContentType||'')))fail('Macro or embedded-object content type.');
 let wb=get('xl/workbook.xml'),rels=get('xl/_rels/workbook.xml.rels'),rel=new Map(kids(rels,'Relationship').map(n=>[n.attrs.Id,n.attrs.Target]));
 if(one(wb,'externalReferences'))fail('External workbook references present.');
 let names=kids(one(wb,'definedNames'),'definedName'),externalNames=names.filter(n=>/\[\d+\]/.test(txt(n))).length,brokenNames=names.filter(n=>/#REF!/.test(txt(n))).length;if(externalNames)fail('External defined names: '+externalNames);if(brokenNames)fail('Broken defined names: '+brokenNames);
 let styleRoot=entries.has('xl/styles.xml')?get('xl/styles.xml'):null,custom=new Map(kids(one(styleRoot,'numFmts'),'numFmt').map(n=>[+n.attrs.numFmtId,n.attrs.formatCode])),baseXfs=kids(one(styleRoot,'cellStyleXfs'),'xf'),formatXfs=kids(one(styleRoot,'cellXfs'),'xf').map(n=>formatCode(n.attrs.numFmtId??baseXfs[+n.attrs.xfId]?.attrs.numFmtId??0,custom)),date1904=['1','true'].includes(one(wb,'workbookPr')?.attrs.date1904);
 let shared=entries.has('xl/sharedStrings.xml')?kids(get('xl/sharedStrings.xml'),'si').map(n=>kids(n,'t').map(txt).join('')||kids(n,'r').map(r=>txt(one(r,'t'))).join('')):[];
 let sheets=[];
 for(const sh of kids(one(wb,'sheets'),'sheet')){
  let name=sh.attrs.name,p=pathTarget(rel.get(sh.attrs['r:id'])||''),root=get(p),data=one(root,'sheetData');if(!data)throw Error('Not a worksheet');
  let cells=new Map(),rowMap=new Map(),maxR=1,maxC=1,restricted=[];
  for(const [tag,label] of [['sheetProtection','Sheet protection'],['conditionalFormatting','Conditional formatting']])if(one(root,tag))fail('Sheet '+(sheets.length+1)+': '+label);
  for(const [tag,child,attr,label] of [['mergeCells','mergeCell','ref','Merged regions'],['dataValidations','dataValidation','sqref','Validated cells'],['hyperlinks','hyperlink','ref','Hyperlinked cells']]){
   let rules=kids(one(root,tag),child); if(!rules.length)continue;
   try{for(const rule of rules){if(!rule.attrs[attr])throw Error('Missing range');for(const r of rule.attrs[attr].trim().split(/\s+/))restricted.push(cellRange(r))}notices.push('Sheet '+(sheets.length+1)+': '+label+' preserved; editing those cells is locked.')}catch{fail('Sheet '+(sheets.length+1)+': unsupported '+label+' range.')}
  }
  for(const row of kids(data,'row')){let rn=+row.attrs.r;if(!rn)throw Error('Unsupported row position');rowMap.set(rn,row);maxR=Math.max(maxR,rn);
   for(const n of kids(row,'c')){let a=n.attrs.r,[r,c]=coord(a);maxR=Math.max(maxR,r);maxC=Math.max(maxC,c);let cell=readCell(n,shared);cells.set(a,cell);
    if(cell.formula){let f=one(n,'f');if(Object.keys(f.attrs||{}).length||!txt(f))fail('Shared/array/special formula present.');try{formulaEval(cell.raw,()=>1)}catch(e){if(['#NAME?','#ERROR!'].includes(e.message))fail('Formula outside prototype subset.')}}}
  }
  let dim=one(root,'dimension');if(dim?.attrs.ref){try{let [r,c]=coord(dim.attrs.ref.split(':').at(-1));maxR=Math.max(maxR,r);maxC=Math.max(maxC,c)}catch{}}
  sheets.push({name,p,root,data,cells,rowMap,maxR,maxC,changed:new Map(),restricted,calc:calculate(cells)});
 }
 if(!sheets.length)throw Error('No worksheets');
 return {entries,wb,sheets,formatXfs,date1904,styleRoot,themeRoot:entries.has('xl/theme/theme1.xml')?get('xl/theme/theme1.xml'):null,blocked,warnings:[...new Set(warnings)],notices:[...new Set(notices)]};
}
export function editMany(book,index,edits,{restore=false}={}){
 if(book.blocked)throw Error('Read-only: unsupported features detected');let s=book.sheets[index];
 // Validate every destination and formula before touching the model.
 let checked=edits.map(({address,raw,formula,style})=>{let [r,c]=coord(address);if(restrictedCell(s,r,c))throw Error('This cell belongs to a preserved merged, validated or linked region; editing is locked.');if(!restore&&(r>rowLimit(s)||c>colLimit(s)))throw Error('Outside prototype editing extent');
 if(formula){try{formulaEval(raw,()=>1)}catch(e){if(['#NAME?','#ERROR!'].includes(e.message))throw Error('Only basic arithmetic, SUM, AVERAGE and same-sheet references supported')}}
 if(style!==undefined&&(!Number.isInteger(style)||style<0||style>=Math.max(1,book.formatXfs.length)))throw Error("Invalid cell style");
 return {address,raw,formula,r,c,style}});
 for(let {address,raw,formula,r,c,style} of checked){let old=s.cells.get(address);style=style??old?.style;let patch={raw,formula,...(style===undefined?{}:{style})};s.cells.set(address,{...patch,node:old?.node});s.changed.set(address,patch);s.maxR=Math.max(s.maxR,r);s.maxC=Math.max(s.maxC,c)}
 s.calc=calculate(s.cells);
}
export function edit(book,index,address,raw,formula=typeof raw==='string'&&raw.startsWith('=')){editMany(book,index,[{address,raw,formula}])}
export function styleIndex(s,r,c){
 const cell=s.cells.get(colName(c)+r);if(cell?.style!==undefined)return cell.style;if(cell?.node?.attrs.s!==undefined)return +cell.node.attrs.s;
 const row=s.rowMap.get(r);if(row?.attrs.customFormat==='1'&&row.attrs.s!==undefined)return +row.attrs.s;
 const column=kids(one(s.root,'cols'),'col').find(n=>c>=+n.attrs.min&&c<=+n.attrs.max);
 return +(column?.attrs.style||0);
}
function ensureNode(s,a){let [r,c]=coord(a),row=s.rowMap.get(r);if(!row){row=el('row',{r:String(r)});let children=s.data.children,i=children.findIndex(x=>x.name&&local(x)==='row'&&+x.attrs.r>r);if(i<0)children.push(row);else children.splice(i,0,row);s.rowMap.set(r,row)}let cell=s.cells.get(a),n=cell.node;if(!n){let st=styleIndex(s,r,c);n=el('c',st?{r:a,s:String(st)}:{r:a});let i=row.children.findIndex(x=>x.name&&local(x)==='c'&&coord(x.attrs.r)[1]>c);if(i<0)row.children.push(n);else row.children.splice(i,0,n);cell.node=n}if(cell.style!==undefined)n.attrs.s=String(cell.style);return n}
function setContent(n,raw,formula,computed){
 n.children=n.children.filter(x=>!x.name||!['f','v','is'].includes(local(x)));delete n.attrs.t;
 const put=(name,t)=>n.children.unshift(el(name,{},[{text:String(t)}]));
 if(formula){if(typeof computed==='string'){n.attrs.t='e';put('v',computed==='#CYCLE!'||computed==='#ERROR!'?'#VALUE!':computed)}else put('v',computed);put('f',raw.slice(1))}
 else if(raw===null||raw===''){}else if(typeof raw==='number')put('v',raw);else if(typeof raw==='boolean'){n.attrs.t='b';put('v',raw?1:0)}else {n.attrs.t='inlineStr';n.children.unshift(el('is',{},[el('t',{'xml:space':'preserve'},[{text:raw}])]))}
}
export function exportBook(book){
 if(book.blocked)throw Error('Export blocked for unsupported workbook');let out=new Map(book.entries), changed=book.sheets.some(s=>s.changed.size);
 if(changed){
  for(let s of book.sheets)if(s.changed.size){for(let [a,c] of s.cells)if(s.changed.has(a)||c.formula)setContent(ensureNode(s,a),c.raw,c.formula,s.calc.get(a));let dim=one(s.root,'dimension');if(dim)dim.attrs.ref='A1:'+colName(s.maxC)+s.maxR;out.set(s.p,encode(s.root))}
  // A stale calculation chain cannot be used after formula changes: remove its relationship, part and content type.
  if(out.has('xl/calcChain.xml')){out.delete('xl/calcChain.xml');for(let p of ['xl/_rels/workbook.xml.rels','[Content_Types].xml']){let n=parse(out.get(p));n.children=n.children.filter(x=>!x.name||!(/calcChain/i.test(x.attrs?.Type||'')||/calcChain/i.test(x.attrs?.PartName||'')));out.set(p,encode(n))}}
  let calc=one(book.wb,'calcPr');if(calc){calc.attrs.fullCalcOnLoad='1';calc.attrs.forceFullCalc='1';calc.attrs.calcMode='auto';out.set('xl/workbook.xml',encode(book.wb))}
 }
 return zipStored(out);
}

// The viewport is independent of the stored worksheet dimension.
export const rowLimit=s=>Math.min(1048576,Math.max(15000,(s?.maxR||1)+100));
export const colLimit=s=>Math.min(16384,Math.max(256,(s?.maxC||1)+32));
export function clearRange(book,index,b){
 const s=book.sheets[index]; if(book.blocked)throw Error('Read-only workbook');
 if(s.restricted.some(x=>x.r1<=b.r2&&x.r2>=b.r1&&x.c1<=b.c2&&x.c2>=b.c1))throw Error('Selection contains protected cells. No cells cleared.');
 const edits=[];for(const [address,x] of s.cells){let [r,c]=coord(address);if(r>=b.r1&&r<=b.r2&&c>=b.c1&&c<=b.c2&&x.raw!==null)edits.push({address,raw:null,formula:false})}
 editMany(book,index,edits);return edits.length;
}

// Structural edits are transactional on a detached XLSX candidate. This narrow
// subset refuses ambiguous ranges and unsupported metadata rather than guessing.
function refParts(a){let m=/^(\$?)([A-Z]{1,3})(\$?)([1-9]\d*)$/i.exec(a);if(!m)throw Error('Unsupported cell reference');let [r,c]=coord(normalize(a));return {r,c,ac:m[1],ar:m[3]}}
function refText(x){if(x.r<1||x.c<1||x.r>1048576||x.c>16384)throw Error('Operation would produce an invalid reference');return x.ac+colName(x.c)+x.ar+x.r}
function rewriteFormula(f,oneRef,rangeRef){
 const ts=tokens(f),out=[];
 for(let i=0;i<ts.length;i++){
  const t=ts[i];if(/^\$?[a-z]{1,3}\$?[1-9]\d*$/i.test(t)){
   if(ts[i+1]===':'){let a=refParts(t),b=refParts(ts[i+2]||''),[x,y]=rangeRef(a,b);out.push(refText(x),':',refText(y));i+=2}
   else out.push(refText(oneRef(refParts(t))));
  }else out.push(t);
 }return '='+out.join('');
}
function transformPlan(op,axis){
 const {kind,at,count=1,source}=op,cap=axis==='c'?16384:1048576;
 if(!['insert','delete','copy','move'].includes(kind)||!Number.isInteger(at)||!Number.isInteger(count)||at<1||count<1||at+count-1>cap||count>256)throw Error('Invalid structural selection (maximum 256 at a time)');
 if(['copy','move'].includes(kind)&&(!Number.isInteger(source)||source<1||source+count-1>cap))throw Error('Select valid source rows or columns first');
 if(['copy','move'].includes(kind)&&at>source&&at<=source+count-1)throw Error('Destination lies inside the source selection');
 let dest=kind==='move'&&at>source?at-count:at;
 if(kind==='move'&&(at===source||at===source+count))throw Error('Selection is already at that position');
 const map=n=>{
  if(kind==='insert'||kind==='copy')return n>=at?n+count:n;
  if(kind==='delete')return n>=at&&n<at+count?null:n>=at+count?n-count:n;
  if(n>=source&&n<source+count)return dest+n-source;
  const k=n>=source+count?n-count:n;return k>=dest?k+count:k;
 };
 const single=x=>{let n=map(x[axis]);if(n===null)throw Error('A formula or named range directly refers to a deleted cell. No changes made.');return {...x,[axis]:n}};
 const range=(a,b)=>{
  let lo=Math.min(a[axis],b[axis]),hi=Math.max(a[axis],b[axis]),first,last;
  if(kind==='delete'){if(lo>=at&&hi<at+count)throw Error('A referenced range would be deleted. No changes made.');first=map(lo)??at;last=map(hi)??at-1}
  else if(kind==='move'){let min=Infinity,max=-Infinity;for(let i=lo;i<=hi;i++){let v=map(i);min=Math.min(min,v);max=Math.max(max,v)}if(max-min!==hi-lo)throw Error('Moving this selection would split a formula range. No changes made.');first=min;last=max}
  else {first=map(lo);last=map(hi)}
  return [{...a,[axis]:a[axis]<=b[axis]?first:last},{...b,[axis]:a[axis]<=b[axis]?last:first}];
 };
 return {map,single,range,dest,cap};
}
function mappedRange(ref,p){let bits=ref.split(':');if(bits.length===1)return refText(p.single(refParts(bits[0])));if(bits.length!==2)throw Error('Unsupported range metadata');return p.range(refParts(bits[0]),refParts(bits[1])).map(refText).join(':')}
function formulaNode(n,f){let fn=one(n,'f');if(fn){fn.children=[{text:f.slice(1)}];let v=one(n,'v');if(v)v.children=[]}}
function rectHas(x,axis,lo,hi){return axis==='c'?x.c1<=hi&&x.c2>=lo:x.r1<=hi&&x.r2>=lo}
export async function structuralEdit(book,index,op){
 if(book.blocked)throw Error('Read-only workbook');
 const axis=op.axis==='row'?'r':'c',p=transformPlan(op,axis),{kind,at,count=1,source}=op;
 // Serialize current edits, import into a private detached model; only return
 // verified bytes when all operations succeed. Live workbook is not replaced.
 const candidate=await openBook(exportBook(book)),s=candidate.sheets[index];
 if(!s||candidate.blocked)throw Error('Workbook cannot be structurally edited');
 // Preserve complex features: never shift their coordinates without support.
 if(s.restricted.length)throw Error('This worksheet contains merged, validated or linked ranges. Structural edits are not yet supported on it.');
 const allowed=new Set(['sheetPr','dimension','sheetViews','sheetFormatPr','cols','sheetData','pageMargins','pageSetup','printOptions','headerFooter','sortState']);
 for(const n of s.root.children)if(n.name&&!allowed.has(local(n)))throw Error('Structural edits not supported with '+local(n)+' on this worksheet.');
 // Standalone Excel sortState describes previous sort criteria, not cell
 // order or active filters. Structural changes may invalidate its ranges.
 // Discard only ordinary standalone sort history on this detached candidate;
 // preserve all unsupported features/extended sort metadata by refusing.
 const sortStates=kids(s.root,'sortState');
 if(sortStates.length>1||sortStates.some(n=>n.children.some(x=>x.name&&(local(x)!=='sortCondition'||x.children.some(y=>y.name)))))
  throw Error('Extended sort metadata is not supported for structural edits. No changes made.');
 if(sortStates.length)s.root.children=s.root.children.filter(n=>!sortStates.includes(n));
 const views=one(s.root,'sheetViews');
 if(kids(views,'sheetView').some(v=>one(v,'pane')))throw Error('Structural edits with frozen/split panes are not yet supported.');
 // Other sheets may carry validation references or named indirect dependencies.
 const sheetName=s.name.toLowerCase(),qualified=x=>x.toLowerCase().includes(sheetName+'!')||x.toLowerCase().includes("'"+sheetName.replaceAll("'","''")+"'!");
 for(const sh of candidate.sheets){for(let v of kids(one(sh.root,'dataValidations'),'dataValidation'))for(let n of [...kids(v,'formula1'),...kids(v,'formula2')])if(qualified(txt(n))||/INDIRECT\s*\(/i.test(txt(n)))throw Error('A validation rule may depend on this worksheet. No changes made.')}
 for(const n of kids(one(candidate.wb,'definedNames'),'definedName')){
  let raw=txt(n),localId=n.attrs.localSheetId,targets=qualified(raw)||String(localId)===String(index);
  if(!targets){if(localId===undefined&&!raw.includes('!'))throw Error('Unqualified workbook name may depend on this sheet.');continue}
  // Simple Excel print areas are safe to update. Other names can carry formulas.
  if(n.attrs.name!=='_xlnm.Print_Area')throw Error('A defined name depends on this worksheet. Structural edit refused.');
  let m=/^((?:'[^']*(?:''[^']*)*'|[^!]+)!)((?:\$?[A-Z]{1,3}\$?[1-9]\d*)(?::\$?[A-Z]{1,3}\$?[1-9]\d*)?)$/i.exec(raw);
  if(!m||!qualified(raw))throw Error('Unsupported print area.');n.children=[{text:m[1]+mappedRange(m[2],p)}];
 }
 const max=axis==='c'?s.maxC:s.maxR;
 if((kind==='insert'||kind==='copy')&&Math.max(max+count,at+count-1)>p.cap)throw Error('Insertion exceeds Excel worksheet capacity');
 // Calculate all formula replacements up front including stationary cells.
 const rows=kids(s.data,'row'),saved=[];
 for(const row of rows)for(const n of kids(row,'c')){
  const [r,c]=coord(n.attrs.r),v=axis==='c'?c:r,newV=p.map(v);if(newV===null)continue;
  let cell=s.cells.get(n.attrs.r),f=cell?.formula?rewriteFormula(cell.raw,p.single,p.range):null;
  saved.push({n,r,c,newV,f});
 }
 // Change dimensions and column definitions, preserving complete XML attributes.
 if(axis==='c'){
  let cols=one(s.root,'cols');
  if(cols){
   let old=kids(cols,'col'),m=new Map();
   for(const n of old)for(let i=+n.attrs.min;i<=+n.attrs.max;i++){let k=p.map(i);if(k===null)continue;if(k>p.cap)continue; m.set(k,{...n.attrs})}
   if(kind==='copy')for(const n of old)for(let i=Math.max(source,+n.attrs.min);i<=Math.min(source+count-1,+n.attrs.max);i++)m.set(at+i-source,{...n.attrs});
   const segments=[];
   for(const [k,a] of [...m].sort((a,b)=>a[0]-b[0])){let attrs={...a};delete attrs.min;delete attrs.max;let signature=JSON.stringify(attrs),prev=segments.at(-1);if(prev&&prev.signature===signature&&prev.last===k-1)prev.last=k;else segments.push({first:k,last:k,attrs,signature})}
   cols.children=segments.map(x=>el('col',{...x.attrs,min:String(x.first),max:String(x.last)}));
  }
  for(const row of rows){row.children=row.children.filter(n=>local(n)!=='c');delete row.attrs.spans}
  for(const item of saved){
   let {n,r,c,newV,f}=item,row=s.rowMap.get(r);n.attrs.r=colName(newV)+r;if(f)formulaNode(n,f);row.children.push(n);
   if(kind==='copy'&&c>=source&&c<source+count){let target=at+c-source,copy=structuredClone(n);copy.attrs.r=colName(target)+r;
    if(f){let relative=x=>({...x,c:x.ac?x.c:x.c+target-newV});formulaNode(copy,rewriteFormula(f,relative,(a,b)=>[relative(a),relative(b)]))}
    row.children.push(copy);
   }
  }
  for(const row of rows){row.children.sort((a,b)=>local(a)==='c'&&local(b)==='c'?coord(a.attrs.r)[1]-coord(b.attrs.r)[1]:local(a)==='c'?-1:local(b)==='c'?1:0)}
 }else{
  const keep=[],copies=[];
  if(kind==='copy')for(const row of rows){let rr=+row.attrs.r;if(rr<source||rr>=source+count)continue;let target=at+rr-source,clone=structuredClone(row);clone.attrs.r=String(target);delete clone.attrs.spans;
   for(const n of kids(clone,'c')){let [r,c]=coord(n.attrs.r),old=s.cells.get(n.attrs.r);n.attrs.r=colName(c)+target;
    if(old?.formula){let f=rewriteFormula(old.raw,p.single,p.range);formulaNode(n,translateFormula(f,target-p.map(rr),0))}
   } copies.push(clone)
  }
  for(const row of rows){let k=p.map(+row.attrs.r);if(k===null)continue;row.attrs.r=String(k);delete row.attrs.spans;keep.push(row)}
  for(const {n,c,newV,f} of saved){n.attrs.r=colName(c)+newV;if(f)formulaNode(n,f)}
  s.data.children=[...keep,...copies].sort((a,b)=>+a.attrs.r-+b.attrs.r);
 }
 for(const v of kids(views,'sheetView')){delete v.attrs.topLeftCell;for(const sel of kids(v,'selection')){sel.attrs.activeCell='A1';sel.attrs.sqref='A1';delete sel.attrs.activeCellId}}
 let dimension=one(s.root,'dimension'),newMax=kind==='insert'||kind==='copy'?Math.max(max+count,at+count-1):kind==='delete'?Math.max(1,max-Math.max(0,Math.min(count,max-at+1))):Math.max(max,p.dest+count-1);
 if(dimension)dimension.attrs.ref='A1:'+colName(axis==='c'?newMax:s.maxC)+(axis==='r'?newMax:s.maxR);
 let entries=new Map(candidate.entries);entries.set(s.p,encode(s.root));entries.set('xl/workbook.xml',encode(candidate.wb));
 let fresh=await openBook(zipStored(entries));if(fresh.blocked)throw Error('Structural result is incompatible. No changes made.');
 // Recompute every formula on changed sheet, remove calc chain and set recalc.
 let sh=fresh.sheets[index];for(const [a,c] of sh.cells)if(c.formula)sh.changed.set(a,{raw:c.raw,formula:true});
 // Force serialization even without formulas; preserve blank dimensions.
 if(!sh.changed.size)sh.changed.set('__structure__',{raw:null,formula:false});
 const bytes=exportBook(fresh),verified=await openBook(bytes);if(verified.blocked)throw Error('Structural verification failed.');
 return {bytes,book:verified,destination:p.dest,clearedSortState:sortStates.length>0};
}

// Relative references translate on copy, absolute references stay fixed.
// Invalid translated addresses fail the whole paste rather than silently changing meaning.
export function translateFormula(f,dr,dc){
 const shift=x=>({...x,r:x.ar?x.r:x.r+dr,c:x.ac?x.c:x.c+dc});
 return rewriteFormula(f,shift,(a,b)=>[shift(a),shift(b)]);
}
// A checkpoint references immutable original XLSX bytes and copies edit descriptors.
// History is deliberately bounded and lives only for the current open session.
export function checkpoint(book,original,position){
 return {original,patches:book.sheets.map(s=>[...s.changed].map(([a,x])=>[a,{...x}])),position:{...position,anchor:[...position.anchor]}};
}
export async function restoreCheckpoint(state){
 let b=await openBook(state.original);if(b.blocked)throw Error('History checkpoint is not editable');
 for(let i=0;i<state.patches.length;i++)editMany(b,i,state.patches[i].map(([address,x])=>({address,...x})),{restore:true});
 return b;
}
export class EditHistory{
 constructor(max=30,bytes=48*1024*1024){this.max=max;this.bytes=bytes;this.undo=[];this.redo=[]}
 clear(){this.undo=[];this.redo=[]}
 trim(){
  const size=()=>{let seen=new Set(),total=0;for(let s of [...this.undo,...this.redo]){if(!seen.has(s.original)){seen.add(s.original);total+=s.original.byteLength}for(const a of s.patches)for(const [addr,x] of a)total+=96+addr.length*2+(typeof x.raw==='string'?x.raw.length*2:8)}return total};
  while(this.undo.length+this.redo.length>this.max||size()>this.bytes){if(this.undo.length)this.undo.shift();else if(this.redo.length)this.redo.shift();else break}
 }
 record(state){this.redo=[];this.undo.push(state);this.trim();return this.undo.includes(state)}
 peek(redo=false){return (redo?this.redo:this.undo).at(-1)}
 complete(redo,current){const from=redo?this.redo:this.undo,to=redo?this.undo:this.redo;from.pop();to.push(current);this.trim()}
}

// P2.9: detached transactions for operations that change styles or dimensions.
function intersects(a,b){return a.r1<=b.r2&&a.r2>=b.r1&&a.c1<=b.c2&&a.c2>=b.c1}
function contains(b,r,c){return r>=b.r1&&r<=b.r2&&c>=b.c1&&c<=b.c2}
function checkRect(s,b){if(b.r1<1||b.c1<1||b.r2>rowLimit(s)||b.c2>colLimit(s)||b.r2<b.r1||b.c2<b.c1)throw Error('Selection outside worksheet');if(s.restricted.some(x=>intersects(x,b)))throw Error('Selection contains protected cells. No changes made.')}
async function checkedResult(candidate){let bytes=exportBook(candidate),book=await openBook(bytes);if(book.blocked)throw Error('Edited workbook failed compatibility check. No changes made.');return {bytes,book}}
export async function alignCells(book,index,b,horizontal){
 if(book.blocked||!['left','center','right'].includes(horizontal))throw Error('Alignment unavailable');
 const candidate=await openBook(exportBook(book)),s=candidate.sheets[index];checkRect(s,b);
 if((b.r2-b.r1+1)*(b.c2-b.c1+1)>30000)throw Error('Select at most 30,000 cells for alignment.');
 const xf=one(candidate.styleRoot,'cellXfs'),bases=kids(one(candidate.styleRoot,'cellStyleXfs'),'xf');if(!xf)throw Error('Workbook has no editable style table');
 const initial=kids(xf,'xf'),map=new Map(),edits=[];
 function aligned(id){
  if(map.has(id))return map.get(id);
  const old=initial[id];if(!old)throw Error('Invalid source style');
  const copy=structuredClone(old);let a=one(copy,'alignment');
  if(!a){a=structuredClone(one(bases[+copy.attrs.xfId],'alignment')||el('alignment'));let p=copy.children.findIndex(n=>n.name&&['protection','extLst'].includes(local(n)));if(p<0)copy.children.push(a);else copy.children.splice(p,0,a)}
  a.attrs.horizontal=horizontal;copy.attrs.applyAlignment='1';
  let all=kids(xf,'xf'),key=xml(copy),i=all.findIndex(n=>xml(n)===key);
  if(i<0){if(all.length>=64000)throw Error('Style table limit');i=all.length;xf.children.push(copy);candidate.formatXfs.push(candidate.formatXfs[id])}
  map.set(id,i);return i;
 }
 for(let r=b.r1;r<=b.r2;r++)for(let c=b.c1;c<=b.c2;c++){let address=colName(c)+r,x=s.cells.get(address);edits.push({address,raw:x?.raw??null,formula:!!x?.formula,style:aligned(styleIndex(s,r,c))})}
 xf.attrs.count=String(kids(xf,'xf').length);candidate.entries.set('xl/styles.xml',encode(candidate.styleRoot));editMany(candidate,index,edits);
 return checkedResult(candidate);
}
export async function resizeDimensions(book,index,axis,sizes){
 if(book.blocked||!['row','column'].includes(axis)||!Array.isArray(sizes)||!sizes.length||sizes.length>256)throw Error('Select 1–256 rows or columns');
 const candidate=await openBook(exportBook(book)),s=candidate.sheets[index],isCol=axis==='column',limit=isCol?colLimit(s):rowLimit(s);
 for(const {n,px} of sizes)if(!Number.isInteger(n)||n<1||n>limit||!Number.isFinite(px)||px<(isCol?16:12)||px>(isCol?800:600))throw Error('Dimension outside supported range');
 if(isCol){
  let cols=one(s.root,'cols');if(!cols){cols=el('cols');let i=s.root.children.indexOf(s.data);s.root.children.splice(i,0,cols)}
  const changes=new Map(sizes.map(x=>[x.n,x.px])),m=new Map();
  for(const n of kids(cols,'col'))for(let i=+n.attrs.min;i<=+n.attrs.max;i++){let attrs={...n.attrs};delete attrs.min;delete attrs.max;m.set(i,attrs)}
  for(const [n,px] of changes){let a=m.get(n)||{};m.set(n,{...a,width:String(Math.max(0,(px-5)/7)),customWidth:'1',hidden:'0'})}
  const segments=[];for(const [n,a] of [...m].sort((a,b)=>a[0]-b[0])){const sig=JSON.stringify(a),p=segments.at(-1);if(p&&p.last===n-1&&p.sig===sig)p.last=n;else segments.push({first:n,last:n,sig,a})}
  cols.children=segments.map(x=>el('col',{...x.a,min:String(x.first),max:String(x.last)}));
 }else{
  for(const {n,px} of sizes){let row=s.rowMap.get(n);if(!row){row=el('row',{r:String(n)});s.data.children.push(row);s.rowMap.set(n,row)}row.attrs.ht=String(px*3/4);row.attrs.customHeight='1';row.attrs.hidden='0';s.maxR=Math.max(s.maxR,n)}
  s.data.children.sort((a,b)=>local(a)==='row'&&local(b)==='row'?+a.attrs.r-+b.attrs.r:local(a)==='row'?-1:local(b)==='row'?1:0)
 }
 // Directly serialize dimension metadata; existing formulas/data unchanged.
 candidate.entries.set(s.p,encode(s.root));return checkedResult(candidate);
}
export async function moveCells(book,from,b,to,r,c,dimensions=null){
 if(book.blocked)throw Error('Read-only workbook');
 let candidate=await openBook(exportBook(book)),src=candidate.sheets[from],dst=candidate.sheets[to],dr=r-b.r1,dc=c-b.c1,d={r1:r,r2:r+b.r2-b.r1,c1:c,c2:c+b.c2-b.c1};
 checkRect(src,b);checkRect(dst,d);if((b.r2-b.r1+1)*(b.c2-b.c1+1)>30000)throw Error('Move limited to 30,000 cells');
 if(from===to&&!dr&&!dc)throw Error('Source and destination are the same.');
 // Named expressions, validation and external objects must not acquire dangling references.
 const name=src.name.toLowerCase(),mentions=t=>t.toLowerCase().includes(name+'!')||t.toLowerCase().includes("'"+name.replaceAll("'","''")+"'!");
 for(const n of kids(one(candidate.wb,'definedNames'),'definedName'))if(!['_xlnm.Print_Area','_xlnm.Print_Titles','_xlnm._FilterDatabase'].includes(n.attrs.name)&&(mentions(txt(n))||n.attrs.localSheetId===String(from)||!txt(n).includes('!')))throw Error('A defined name may depend on the cut cells. Move refused.');
 for(const sh of candidate.sheets)for(const v of kids(one(sh.root,'dataValidations'),'dataValidation'))for(const n of [...kids(v,'formula1'),...kids(v,'formula2')])if(mentions(txt(n))||/INDIRECT\s*\(/i.test(txt(n))||sh===src&&/[A-Z]+\$?\d/i.test(txt(n)))throw Error('A validation formula may depend on the cut cells. Move refused.');
 const shift=x=>{if(!contains(b,x.r,x.c))return x;if(from!==to)throw Error('Cross-worksheet move would require a sheet-qualified formula. Move refused.');return {...x,r:x.r+dr,c:x.c+dc}};
 const range=(a,z)=>{
  const rect={r1:Math.min(a.r,z.r),r2:Math.max(a.r,z.r),c1:Math.min(a.c,z.c),c2:Math.max(a.c,z.c)};
  if(!intersects(rect,b))return [a,z];if(contains(b,rect.r1,rect.c1)&&contains(b,rect.r2,rect.c2))return [shift(a),shift(z)];
  // Refuse partly moved ranges rather than silently altering aggregate membership.
  throw Error('Move would split or alter a referenced range. No changes made.');
 };
 const rewritten=new Map();
 for(const [address,x] of src.cells)if(x.formula){let [rr,cc]=coord(address);if(from===to&&contains(d,rr,cc)&&!contains(b,rr,cc))continue;
  if(from!==to&&contains(b,rr,cc))throw Error('Moving formula cells across worksheets is not supported. Move refused.');
  let f=rewriteFormula(x.raw,shift,range);if(f!==x.raw)rewritten.set(address,f)
 }
 const se=new Map(),de=from===to?se:new Map();
 for(const [address,raw] of rewritten){let x=src.cells.get(address);se.set(address,{address,raw,formula:true,style:x.style})}
 for(let rr=b.r1;rr<=b.r2;rr++)for(let cc=b.c1;cc<=b.c2;cc++){let address=colName(cc)+rr;if(from!==to||!contains(d,rr,cc))se.set(address,{address,raw:null,formula:false,style:0})}
 for(let rr=b.r1;rr<=b.r2;rr++)for(let cc=b.c1;cc<=b.c2;cc++){let old=colName(cc)+rr,x=src.cells.get(old),address=colName(cc+dc)+(rr+dr);de.set(address,{address,raw:rewritten.get(old)??x?.raw??null,formula:!!x?.formula,style:styleIndex(src,rr,cc)})}
 editMany(candidate,from,[...se.values()]);if(from!==to)editMany(candidate,to,[...de.values()]);let result=await checkedResult(candidate);return dimensions?applyDimensions(result.book,to,r,c,dimensions):result;
}

// P2.10: font/number style patches, inherited header formatting and native dimensions.
export const FONT_CHOICES=['Arial','Helvetica','Times New Roman','Courier New','Calibri'];
function columnMap(s){
 const m=new Map();for(const n of kids(one(s.root,'cols'),'col'))for(let i=+n.attrs.min;i<=+n.attrs.max;i++){let a={...n.attrs};delete a.min;delete a.max;m.set(i,a)}return m
}
function writeColumns(s,m){
 let cols=one(s.root,'cols');if(!cols){cols=el('cols');s.root.children.splice(s.root.children.indexOf(s.data),0,cols)}
 let segments=[];for(const [n,a] of [...m].sort((a,b)=>a[0]-b[0])){let sig=JSON.stringify(a),p=segments.at(-1);if(p&&p.last===n-1&&p.sig===sig)p.last=n;else segments.push({first:n,last:n,a,sig})}
 cols.children=segments.map(x=>el('col',{...x.a,min:String(x.first),max:String(x.last)}));
}
function rowNode(s,n){let x=s.rowMap.get(n);if(!x){x=el('row',{r:String(n)});s.rowMap.set(n,x);s.data.children.push(x)}return x}
function sortRows(s){s.data.children.sort((a,b)=>local(a)==='row'&&local(b)==='row'?+a.attrs.r-+b.attrs.r:local(a)==='row'?-1:local(b)==='row'?1:0)}
export function makeNumberFormat(kind,decimal=2){
 if(!Number.isInteger(decimal)||decimal<0||decimal>10)throw Error('Select 0–10 decimal places.');
 const frac=decimal?'.'+'0'.repeat(decimal):'';
 const f={General:'General',Number:'#,##0'+frac,Currency:'"$"#,##0'+frac,Percentage:'0'+frac+'%',Date:'m/d/yyyy',Text:'@'}[kind];
 if(!f)throw Error('Unsupported number format.');return f;
}
export function captureDimensions(book,index,b,mode){
 if(!['rows','columns'].includes(mode))return null;
 let s=book.sheets[index],fmt=one(s.root,'sheetFormatPr')?.attrs||{},axis=mode==='columns'?'column':'row',first=axis==='column'?b.c1:b.r1,last=axis==='column'?b.c2:b.r2;
 if(last-first+1>256)throw Error('Copy up to 256 rows or columns.');
 const cols=axis==='column'?columnMap(s):null;
 return {axis,values:Array.from({length:last-first+1},(_,i)=>axis==='column'?String(cols.get(first+i)?.width??fmt.defaultColWidth??12):String(s.rowMap.get(first+i)?.attrs.ht??fmt.defaultRowHeight??15)),styles:Array.from({length:last-first+1},(_,i)=>axis==='column'?(cols.get(first+i)?.style??null):(s.rowMap.get(first+i)?.attrs.customFormat==='1'?s.rowMap.get(first+i)?.attrs.s??null:null))};
}
export async function applyDimensions(book,index,r,c,dimensions){
 const candidate=await openBook(exportBook(book)),s=candidate.sheets[index],{axis,values}=dimensions,first=axis==='column'?c:r;
 if(!['row','column'].includes(axis)||!values.length||values.length>256||first+values.length-1>(axis==='column'?colLimit(s):rowLimit(s))||values.some(v=>!Number.isFinite(+v)||+v<0||+v>(axis==='column'?255:409.5)))throw Error('Unsupported copied dimensions');
 const styles=dimensions.styles;
 if(styles&& (styles.length!==values.length||styles.some(v=>v!==null&&(!Number.isInteger(+v)||+v<0||+v>=candidate.formatXfs.length))))throw Error('Invalid inherited clipboard style.');
 if(axis==='column'){let m=columnMap(s);values.forEach((v,i)=>{const a={...m.get(first+i),width:v,customWidth:'1',hidden:'0'};if(styles){if(styles[i]===null)delete a.style;else a.style=styles[i]}m.set(first+i,a)});writeColumns(s,m)}
 else{values.forEach((v,i)=>{let n=rowNode(s,first+i);n.attrs.ht=v;n.attrs.customHeight='1';n.attrs.hidden='0';if(styles){if(styles[i]===null){delete n.attrs.s;delete n.attrs.customFormat}else{n.attrs.s=styles[i];n.attrs.customFormat='1'}}});sortRows(s)}
 candidate.entries.set(s.p,encode(s.root));return checkedResult(candidate)
}
export async function formatCells(book,index,b,patch,mode='cells'){
 if(book.blocked)throw Error('Read-only workbook');
 const candidate=await openBook(exportBook(book)),s=candidate.sheets[index],xf=one(candidate.styleRoot,'cellXfs'),fonts=one(candidate.styleRoot,'fonts'),bases=kids(one(candidate.styleRoot,'cellStyleXfs'),'xf');
 if(!xf||!fonts)throw Error('Workbook has no editable style table.');
 if(patch.font!==undefined&&!FONT_CHOICES.includes(patch.font))throw Error('Unsupported font.');
 if(patch.size!==undefined&&(!Number.isFinite(patch.size)||patch.size<8||patch.size>72))throw Error('Font size must be 8–72 pt.');
 const code=patch.kind!==undefined?makeNumberFormat(patch.kind,patch.decimals??2):null;
 const axis=mode==='columns'?'column':mode==='rows'?'row':null;
 const area={...b};if(axis==='column'){area.r1=1;area.r2=1048576}else if(axis==='row'){area.c1=1;area.c2=16384}
 if(s.restricted.some(x=>intersects(x,area)))throw Error('Selection contains protected cells. No changes made.');
 checkRect(s,b);
 if(!axis&&(b.r2-b.r1+1)*(b.c2-b.c1+1)>30000)throw Error('Select at most 30,000 cells.');
 if(axis&&(axis==='column'?b.c2-b.c1+1:b.r2-b.r1+1)>256)throw Error('Select up to 256 rows or columns.');
 let numId=null;
 if(code!==null){
  if(code==='General')numId=0;else if(code==='@')numId=49;
  else if(code==='m/d/yyyy'||code.startsWith('"$"')||code.includes('#,##')||code.endsWith('%')){
   let nf=one(candidate.styleRoot,'numFmts');if(!nf){nf=el('numFmts',{count:'0'});candidate.styleRoot.children.unshift(nf)}
   let all=kids(nf,'numFmt'),match=all.find(n=>n.attrs.formatCode===code);numId=match?+match.attrs.numFmtId:Math.max(163,...all.map(n=>+n.attrs.numFmtId))+1;
   if(!match){if(numId>65535)throw Error('Number format limit');nf.children.push(el('numFmt',{numFmtId:String(numId),formatCode:code}));nf.attrs.count=String(all.length+1)}
  }
 }
 const initial=kids(xf,'xf'),map=new Map(),edits=[];
 function appendUnique(parent,tag,node){let all=kids(parent,tag),key=xml(node),i=all.findIndex(n=>xml(n)===key);if(i===-1){if(all.length>=64000)throw Error('Style table limit');i=all.length;parent.children.push(node);parent.attrs.count=String(i+1)}return i}
 function patched(id){
  if(map.has(id))return map.get(id);
  const old=initial[id];if(!old)throw Error('Invalid source style');const copy=structuredClone(old);
  if(patch.font!==undefined||patch.size!==undefined){
   const f=kids(fonts,'font')[+(copy.attrs.fontId??bases[+copy.attrs.xfId]?.attrs.fontId??0)];if(!f)throw Error('Invalid font style');
   const fc=structuredClone(f);
   const set=(tag,val)=>{const n=one(fc,tag);if(n)n.attrs.val=String(val);else fc.children.push(el(tag,{val:String(val)}))};
   if(patch.font!==undefined){set('name',patch.font);fc.children=fc.children.filter(n=>local(n)!=='scheme');set('family',patch.font==='Times New Roman'?1:patch.font==='Courier New'?3:2)}
   if(patch.size!==undefined)set('sz',patch.size);
   copy.attrs.fontId=String(appendUnique(fonts,'font',fc));copy.attrs.applyFont='1';
  }
  if(numId!==null){copy.attrs.numFmtId=String(numId);copy.attrs.applyNumberFormat='1'}
  const i=appendUnique(xf,'xf',copy);if(i>=candidate.formatXfs.length)candidate.formatXfs[i]=code??candidate.formatXfs[id];map.set(id,i);return i
 }
 const add=(r,c,x)=>edits.push({address:colName(c)+r,raw:x?.raw??null,formula:!!x?.formula,style:patched(styleIndex(s,r,c))});
 if(axis){
  // Update explicit cells before applying the inherited default; no huge blank-cell expansion.
  for(const [a,x] of s.cells){let [r,c]=coord(a);if(contains(area,r,c))add(r,c,x)}
  if(edits.length>30000)throw Error('Selection exceeds 30,000 stored cells.');
  if(axis==='column'){let m=columnMap(s);for(let c=b.c1;c<=b.c2;c++){let a=m.get(c)||{};m.set(c,{...a,style:String(patched(+(a.style||0)))})}writeColumns(s,m)}
  else{for(let r=b.r1;r<=b.r2;r++){let n=rowNode(s,r);n.attrs.s=String(patched(+(n.attrs.s||0)));n.attrs.customFormat='1'}sortRows(s)}
 }else for(let r=b.r1;r<=b.r2;r++)for(let c=b.c1;c<=b.c2;c++)add(r,c,s.cells.get(colName(c)+r));
 if(patch.size!==undefined){
  const minimum=Math.min(409.5,Math.ceil(patch.size*1.15+2)),rows=new Set(edits.map(x=>coord(x.address)[0]));
  if(axis==='row'||!axis)for(let r=b.r1;r<=b.r2;r++)rows.add(r);
  const def=+(one(s.root,'sheetFormatPr')?.attrs.defaultRowHeight??15);
  for(const r of rows){const old=s.rowMap.get(r),height=+(old?.attrs.ht??def);if(minimum>height){const n=rowNode(s,r);n.attrs.ht=String(minimum);n.attrs.customHeight='1'}}
  sortRows(s);
 }
 candidate.entries.set('xl/styles.xml',encode(candidate.styleRoot));candidate.entries.set(s.p,encode(s.root));
 if(edits.length)editMany(candidate,index,edits);return checkedResult(candidate)
}

// Interpret explicit dates/percentages only in applicable formatted cells.
export function formattedInput(book,index,r,c,text){
 const code=book.formatXfs[styleIndex(book.sheets[index],r,c)]??'General';
 if(code==='@')return {raw:text===''?null:text.startsWith("'")?text.slice(1):text,formula:false};
 if(text.startsWith('='))return {raw:text,formula:true};
 if(text.startsWith("'"))return {raw:text.slice(1),formula:false};
 if(isCalendarFormat(code)){
  const serial=calendarInput(text,book.date1904);if(serial!==null)return {raw:serial,formula:false};
 }
 if(code.includes('%')&&/^[+-]?(?:\d+\.?\d*|\.\d+)%$/.test(text)&&Number.isFinite(Number(text.slice(0,-1))))return {raw:Number(text.slice(0,-1))/100,formula:false};
 return {raw:inputValue(text),formula:false};
}
// A day-only calendar value is edited as a complete date, even when the grid
// displays only month/day or a short year. Fractional serials stay lossless.
export function cellEditText(book,index,r,c){
 const s=book.sheets[index],cell=s.cells.get(colName(c)+r),v=cell?.raw;
 if(cell?.formula)return v;
 if(typeof v==='string'&&v.startsWith('='))return "'"+v;
 const code=book.formatXfs[styleIndex(s,r,c)]??'General';
 if(typeof v==='number'&&Number.isInteger(v)&&v>=(book.date1904?0:1)&&isCalendarFormat(code)){
  const date=displayValue(v,'m/d/yyyy',book.date1904);
  if(date!==String(v))return date;
 }
 return v==null?'':String(v);
}
export async function newBlankWorkbook(bytes){
 const b=await openBook(bytes);
 if(b.blocked||b.sheets.some(s=>[...s.cells.values()].some(c=>c.raw!==null&&c.raw!=='')))throw Error('Blank template is not empty.');
 const font=kids(one(b.styleRoot,'fonts'),'font')[0];if(!font)throw Error('Blank template lacks a font.');
 for(const [tag,v] of [['name','Arial'],['sz','11'],['family','2']]){let n=one(font,tag);if(n)n.attrs.val=v;else font.children.push(el(tag,{val:v}))}
 font.children=font.children.filter(n=>local(n)!=='scheme');b.entries.set('xl/styles.xml',encode(b.styleRoot));return exportBook(b)
}

// P2.11: visibility changes preserve values, references and existing dimensions.
export async function setAxisVisibility(book,index,axis,first,last,hide,all=false){
 if(book.blocked||!['row','column'].includes(axis)||typeof hide!=='boolean'||(all&&hide))throw Error('Invalid visibility change.');
 const candidate=await openBook(exportBook(book)),s=candidate.sheets[index],isCol=axis==='column',limit=isCol?colLimit(s):rowLimit(s);
 if(!all&&(!Number.isInteger(first)||!Number.isInteger(last)||first<1||last>limit||last<first||last-first+1>15000))throw Error('Invalid selection (maximum 15,000 headers).');
 const yes=a=>['1','true'].includes(a?.hidden),fmt=one(s.root,'sheetFormatPr')?.attrs||{};
 if(isCol){
  const m=columnMap(s);
  if(hide){let visible=0;for(let n=1;n<=limit;n++)if(!yes(m.get(n))&&(n<first||n>last))visible++;if(!visible)throw Error('At least one column must remain visible.')}
  if(all){for(const a of m.values())if(yes(a))a.hidden='0'}
  else for(let n=first;n<=last;n++){let a=m.get(n);if(!a&&!hide)continue;m.set(n,{...(a||{width:String(fmt.defaultColWidth??12)}),hidden:hide?'1':'0'})}
  writeColumns(s,m);
 }else{
  if(hide){let visible=0;for(let n=1;n<=limit;n++)if(!yes(s.rowMap.get(n)?.attrs)&&(n<first||n>last))visible++;if(!visible)throw Error('At least one row must remain visible.')}
  if(all){for(const n of s.rowMap.values())if(yes(n.attrs))n.attrs.hidden='0'}
  else for(let n=first;n<=last;n++){let row=s.rowMap.get(n);if(!row&&!hide)continue;row=row||rowNode(s,n);row.attrs.hidden=hide?'1':'0'}sortRows(s);
 }
 candidate.entries.set(s.p,encode(s.root));return checkedResult(candidate);
}
