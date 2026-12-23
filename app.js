import {displayValue} from './formats.js';
import {openBook,editMany,edit,exportBook,colName,coord,inputValue,prepareEditableCopy,restrictedCell} from './engine.js';
import {bounds,selectionText,pasteValues} from './clipboard.js';
const $=id=>document.getElementById(id),grid=$('grid'),entry=$('entry');let book=null,original=null,name='',tab=0,r=1,c=1,anchor=[1,1],rowStart=1,colStart=1,dirty=false,saveTimer=null,epoch=0,saveQueue=Promise.resolve(),lastSaved=null,lastExport=null,draft=false,inline=null,lastCellTap=null,mode='cells',clipboardWaiting=false;
const PAGE=40,COLS=12;let dbPromise;
const proxy=document.createElement('textarea');proxy.className='grid-keyboard';proxy.setAttribute('aria-label','Grid keyboard and clipboard');proxy.setAttribute('inputmode','none');proxy.setAttribute('autocapitalize','off');proxy.spellcheck=false;proxy.autocomplete='off';
function db(){if(!dbPromise)dbPromise=new Promise((resolve,reject)=>{let req=indexedDB.open('ssmax-phase2',1);req.onupgradeneeded=()=>req.result.createObjectStore('work');req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error)});return dbPromise}
async function writeSnapshot(snapshot){let d=await db();return new Promise((resolve,reject)=>{let t=d.transaction('work','readwrite');t.oncomplete=resolve;t.onerror=()=>reject(t.error);t.onabort=()=>reject(t.error||Error('Save aborted'));t.objectStore('work').put(snapshot,'active')})}
async function readSnapshot(){let d=await db();return new Promise((resolve,reject)=>{let req=d.transaction('work','readonly').objectStore('work').get('active');req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error)})}
function note(s){$('saveStatus').textContent=s}
function message(s){$('warning').hidden=!s;$('warning').textContent=s||''}
const sheet=()=>book?.sheets[tab],address=()=>colName(c)+r,rawText=x=>x===null||x===undefined?'':String(x),limitR=()=>Math.max(40,sheet()?.maxR||1),limitC=()=>Math.max(20,sheet()?.maxC||1);
const selectionBounds=()=>bounds(r,c,anchor,mode,limitR(),limitC());
function selected(rr,cc){let b=selectionBounds();return rr>=b.r1&&rr<=b.r2&&cc>=b.c1&&cc<=b.c2}
function focusGrid(){if(!book)return;try{proxy.value=clipboardText()}catch{proxy.value=''}proxy.focus({preventScroll:true});proxy.select();}
function setEditing(active){$('cancel').disabled=$('editNext').disabled=!active||!book||book.blocked;}
function headerSelect(kind,n,extend){lastCellTap=null;if(draft&&!apply())return;let oldMode=mode;mode=kind;if(kind==='columns'){r=1;c=n;if(!extend||oldMode!==kind)anchor=[1,n]}else if(kind==='rows'){r=n;c=1;if(!extend||oldMode!==kind)anchor=[n,1]}else{r=c=1;anchor=[1,1]}render();focusGrid()}
function clipboardNote(text){$('clipboardStatus').textContent=text;}

function render(){if(!book)return;inline=null;let s=sheet();$('book').textContent=name;$('meta').textContent=book.sheets.length+' worksheet'+(book.sheets.length===1?'':'s')+' · '+s.name+' · '+s.maxR.toLocaleString()+' × '+s.maxC+' extent';
 $('address').value=address();let cell=s.cells.get(address());entry.value=cell?.formula?cell.raw:(typeof cell?.raw==='string'&&cell.raw.startsWith('=')?"'"+cell.raw:rawText(cell?.raw));draft=false;setEditing(false);$('copy').disabled=false;$('paste').disabled=book.blocked;let b=selectionBounds();$('selectionStatus').textContent=mode==='columns'?colName(b.c1)+':'+colName(b.c2)+' · rows 1–'+b.r2:mode==='rows'?b.r1+':'+b.r2:mode==='all'?'Entire prototype extent':address();entry.disabled=$('apply').disabled=book.blocked||restrictedCell(s,r,c);$('save').disabled=$('export').disabled=book.blocked;
 $('tabs').replaceChildren(...book.sheets.map((sh,i)=>{let b=document.createElement('button');b.textContent=sh.name;b.classList.toggle('active',tab===i);b.onclick=()=>{if(draft&&!apply())return;lastCellTap=null;tab=i;r=c=rowStart=colStart=1;anchor=[1,1];mode='cells';render();focusGrid()};return b}));
 $('range').textContent='Rows '+rowStart+'–'+Math.min(rowStart+PAGE-1,limitR());$('prev').disabled=rowStart===1;$('next').disabled=rowStart+PAGE>limitR();$('left').disabled=colStart===1;$('right').disabled=colStart+COLS>limitC();
 let table=document.createElement('table');table.className='grid';let thead=table.createTHead(),tr=thead.insertRow();let th=document.createElement('th');th.textContent='';th.onclick=()=>headerSelect('all',1,false);tr.append(th);for(let cc=colStart;cc<=Math.min(colStart+COLS-1,limitC());cc++){let th=document.createElement('th');th.textContent=colName(cc);th.classList.toggle('header-selected',mode==='columns'&&cc>=b.c1&&cc<=b.c2);th.onclick=e=>headerSelect('columns',cc,e.shiftKey);tr.append(th)}
 let tbody=table.createTBody();for(let rr=rowStart;rr<=Math.min(rowStart+PAGE-1,limitR());rr++){let row=tbody.insertRow(),head=document.createElement('th');head.className='rownum';head.textContent=rr;head.classList.toggle('header-selected',mode==='rows'&&rr>=b.r1&&rr<=b.r2);head.onclick=e=>headerSelect('rows',rr,e.shiftKey);row.append(head);for(let cc=colStart;cc<=Math.min(colStart+COLS-1,limitC());cc++){let td=row.insertCell(),x=s.calc.get(colName(cc)+rr);td.dataset.cell=colName(cc)+rr;td.textContent=displayValue(x,book.formatXfs?.[+(s.cells.get(td.dataset.cell)?.node?.attrs.s||0)]??'General',book.date1904);td.classList.toggle('num',typeof x==='number');td.classList.toggle('restricted',restrictedCell(s,rr,cc));td.classList.toggle('err',typeof x==='string'&&x.startsWith('#'));td.classList.toggle('selected',selected(rr,cc));td.classList.toggle('active',rr===r&&cc===c);td.onclick=e=>{if(e.target===inline)return;let key=tab+':'+colName(cc)+rr,now=Date.now(),double=lastCellTap?.key===key&&now-lastCellTap.time<500&&!e.shiftKey;lastCellTap=double?null:{key,time:now};if(!select(rr,cc,e.shiftKey))return;if(double&&!book.blocked&&r===rr&&c===cc&&!draft)startInline();else focusGrid()}}}
 grid.replaceChildren(table,proxy);
}
function restoreSaveNote(){note(dirty?'Unsaved local changes':lastSaved?'Saved locally · '+new Date(lastSaved).toLocaleTimeString():'Not saved')}
function cancelDraft(){draft=false;inline=null;render();restoreSaveNote();focusGrid()}
function moveAfter(key,shift){select(r+(key==='Enter'?(shift?-1:1):0),c+(key==='Tab'?(shift?-1:1):0))}
function startInline(initial=null){
 if(!book||book.blocked||restrictedCell(sheet(),r,c))return;
 if(draft&&!apply())return;
 let td=grid.querySelector('[data-cell="'+address()+'"]');if(!td)return;
 let input=document.createElement('textarea');input.rows=1;input.setAttribute('enterkeyhint','done');input.className='in-cell-editor';input.autocomplete='off';input.setAttribute('aria-label','Edit '+address());input.value=initial===null?entry.value:initial;inline=input;td.replaceChildren(input);setEditing(true);
 if(initial!==null){entry.value=initial;draft=true;note('Uncommitted cell edit')}
 input.addEventListener('input',()=>{entry.value=input.value;draft=true;setEditing(true);note('Uncommitted cell edit')});
 input.addEventListener('beforeinput',e=>{if(e.data==='\t'&&!e.isComposing){e.preventDefault();finishEdit('Tab',false)}});
 input.addEventListener('click',e=>e.stopPropagation());
 for(let ev of ['copy','paste','cut'])input.addEventListener(ev,e=>e.stopPropagation());
 input.focus();if(initial===null)input.select();else input.setSelectionRange(input.value.length,input.value.length);
}
function select(rr,cc,extend=false){if(draft&&!apply()){(inline||entry).focus();return false;}r=Math.max(1,Math.min(limitR(),rr));c=Math.max(1,Math.min(limitC(),cc));mode='cells';if(!extend)anchor=[r,c];if(r<rowStart||r>=rowStart+PAGE)rowStart=Math.floor((r-1)/PAGE)*PAGE+1;if(c<colStart||c>=colStart+COLS)colStart=Math.floor((c-1)/COLS)*COLS+1;render();return true}
function save(){if(!book||book.blocked)return Promise.resolve(false);clearTimeout(saveTimer);let e=epoch,snapshot={original,name,patches:book.sheets.map(s=>[...s.changed]),savedAt:Date.now(),exportedAt:lastExport};note(draft?'Uncommitted cell edit; saving prior changes…':'Saving local copy…');
 let work=saveQueue.catch(()=>{}).then(()=>writeSnapshot(snapshot)).then(()=>{if(e===epoch){lastSaved=snapshot.savedAt;dirty=false;note(draft?'Uncommitted cell edit':'Saved locally · '+new Date(lastSaved).toLocaleTimeString())}return true}).catch(err=>{if(e===epoch){dirty=true;note('Save failed — edits retained');message('Local save failed: '+err.message)}return false});saveQueue=work;return work}
function changed(){dirty=true;epoch++;note('Unsaved local changes');clearTimeout(saveTimer);saveTimer=setTimeout(save,500)}
function apply(){if(!book||book.blocked||restrictedCell(sheet(),r,c))return false;let value=entry.value;try{edit(book,tab,address(),inputValue(value),value.startsWith('='));changed();render();focusGrid();return true}catch(e){message(e.message);(inline||entry).focus();return false}}
async function load(bytes,filename,restored=null){
 if(draft&&!restored&&!apply())return;
 if(book&&!restored&&!confirm('Replace the current prototype workspace? Export an independent copy first if you need to retain it.'))return;
 if(dirty&&!restored){let ok=await save();if(!ok)return}
 clearTimeout(saveTimer);await saveQueue;let candidate=await openBook(bytes);book=candidate;epoch++;original=bytes;name=filename;lastCellTap=null;tab=0;r=c=rowStart=colStart=1;anchor=[1,1];mode='cells';dirty=false;lastExport=null;lastSaved=null;
 if(restored){for(let i=0;i<restored.patches.length;i++)editMany(book,i,restored.patches[i].map(([address,x])=>({address,...x})));lastSaved=restored.savedAt;lastExport=restored.exportedAt}
 exportOpen(false);exportNotice('');closeClip();clipboardWaiting=false;clipboardNote('');$('prepareCopy').hidden=!candidate.blocked||!candidate.warnings.some(x=>/external workbook references|external defined names|broken defined names/i.test(x));message(candidate.blocked?'Read-only compatibility warning:\n'+candidate.warnings.join('\n')+'\nOriginal preserved. Editing/export disabled.':candidate.notices?.length?'Compatibility notes:\n'+candidate.notices.join('\n'):'');
 note(restored?'Restored local save · '+new Date(lastSaved).toLocaleTimeString():candidate.blocked?'Read-only, not saved':'Not saved');$('exportStatus').textContent=lastExport?'Last export · '+new Date(lastExport).toLocaleTimeString():'';render();if(!candidate.blocked&&!restored){changed();focusGrid()}
}
$('prepareCopy').onclick=async()=>{
 if(!book?.blocked||!original)return;
 if(!confirm('Create a separate local copy removing only unused external workbook links and broken names? Merged, validated and linked cells will remain protected. The original file is not changed.'))return;
 const source=original,filename=name.replace(/\.xlsx$/i,'')+'-SSMax-Copy.xlsx';
 try{let result=await prepareEditableCopy(source),candidate=await openBook(result.bytes);if(candidate.blocked){message('Copy not created: additional compatibility restrictions remain. Original unchanged.\n'+candidate.warnings.join('\n'));return}if(original!==source)return;await load(result.bytes,filename);if(name===filename)clipboardNote('Local copy prepared: '+result.removedLinks+' external link(s), '+result.removedNames+' obsolete name(s).');}
 catch(e){message('Copy not created: '+e.message+'\nOriginal unchanged.')}
};
async function loadFixture(file){try{let res=await fetch('fixtures/'+file);if(!res.ok)throw Error('Fixture unavailable');await load(await res.arrayBuffer(),file)}catch(e){message('Open failed: '+e.message)}}
$('open').onclick=()=>$('file').click();$('file').onchange=async e=>{let f=e.target.files[0];if(!f)return;try{if(f.size>64*1024*1024)throw Error('File exceeds prototype limit');await load(await f.arrayBuffer(),f.name)}catch(err){message('Open failed: '+err.message)}finally{e.target.value=''}};
$('sample').onclick=()=>loadFixture('Sample.xlsx');$('blank').onclick=()=>loadFixture('Blank.xlsx');$('save').onclick=()=>{if(!draft||apply())save()};$('apply').onclick=apply;
$('editNext').onclick=()=>finishEdit('Tab',false);$('cancel').onclick=cancelDraft;
entry.oninput=()=>{if(inline)inline.value=entry.value;draft=true;setEditing(true);note('Uncommitted cell edit')};entry.onfocus=()=>{if(book&&!book.blocked)setEditing(true)};
function finishEdit(key,shift){if(!book||book.blocked)return;if(draft&&!apply())return;inline=null;moveAfter(key,shift);focusGrid()}
function editKey(e){
 if(!book||e.isComposing||!(e.target===inline||e.target===entry||(inline&&document.activeElement===inline)||document.activeElement===entry))return;
 let key=e.code==='Tab'||e.keyCode===9?'Tab':e.code==='Enter'||e.keyCode===13?'Enter':e.key==='Unidentified'?e.code:e.key;
 if(key==='Escape'||((e.metaKey||e.ctrlKey)&&key==='.')){e.preventDefault();e.stopPropagation();cancelDraft();return}
 if(key==='Enter'||key==='Tab'){e.preventDefault();e.stopPropagation();finishEdit(key,e.shiftKey)}
}
document.addEventListener('keydown',editKey,true);
// Some hardware/browser combinations deliver Tab only on keyup. Do not handle
// keyup after keydown committed the edit (the editor has been removed).
document.addEventListener('keyup',e=>{if((e.key==='Tab'||e.code==='Tab'||e.keyCode===9)&&(e.target===inline||e.target===entry))editKey(e)},true);
$('address').onkeydown=e=>{if(e.key==='Enter'&&book){try{let [rr,cc]=coord(e.target.value.trim().toUpperCase());if(rr>limitR()||cc>limitC())throw Error('Outside visible prototype extent');select(rr,cc);focusGrid()}catch(err){message(err.message)}}};
const MIME='application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
function defaultExportName(){return name.replace(/\.xlsx$/i,'').slice(0,120)+'-SSMax-test-'+new Date().toISOString().replace(/[:.]/g,'-')+'.xlsx'}
function exportFilename(value){let base=value.trim().replace(/\.xlsx$/i,'').trim();if(!base||base==='.'||base==='..'||/[<>:"/\\|?*\u0000-\u001f\u007f]/.test(base)||base.endsWith('.')||base.length>175)throw Error('Enter a valid file name (no slashes, reserved characters or trailing dots).');return base+'.xlsx'}
function exportPayload(){if(!book||book.blocked)throw Error('No editable workbook');let filename=exportFilename($('exportFilename').value);if(draft&&!apply())throw Error('Complete the current edit first');let bytes=exportBook(book);return {blob:new Blob([bytes],{type:MIME}),filename}}
const exportInstructions='In the system sheet, choose Save to Files (may be under More), then On My iPad or iCloud Drive. The system controls the available destinations.';
function exportNotice(text){$('exportNotice').textContent=text||'';$('exportNotice').hidden=!text}
function exportOpen(open){
 $('exportPanel').hidden=!open;$('export').setAttribute('aria-expanded',String(open));
 if(open){$('exportFilename').value=defaultExportName();$('exportHelp').textContent=exportInstructions;exportNotice('Choose how to export your workbook.');$('exportPanel').scrollIntoView({block:'nearest'})}
 else {$('exportHelp').textContent=exportInstructions}
}
function markExport(text){lastExport=Date.now();$('exportStatus').textContent=text+' · '+new Date(lastExport).toLocaleTimeString();changed();exportOpen(false);exportNotice(text);}
$('export').onclick=()=>{let open=$('exportPanel').hidden;exportOpen(open);if(!open)exportNotice('Export closed; no new file created.')};
$('exportClose').onclick=()=>{exportOpen(false);exportNotice('Export canceled; no new file created.');$('export').focus()};
$('downloadFile').onclick=()=>{try{let {blob,filename}=exportPayload(),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=filename;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);markExport('Download initiated; check Downloads or Files.')}catch(e){$('exportHelp').textContent='Export failed: '+e.message;exportNotice('Export failed. No successful download confirmed.');message('Export failed: '+e.message)}};
$('shareFile').onclick=async()=>{let share=$('shareFile'),download=$('downloadFile');try{let {blob,filename}=exportPayload(),file=new File([blob],filename,{type:MIME});if(!navigator.share||!navigator.canShare?.({files:[file]})){$('exportHelp').textContent='File sharing is unavailable here. Choose Download .xlsx, then locate the file in Downloads.';exportNotice('Sharing unavailable; download is available.');return}share.disabled=download.disabled=true;exportNotice('Opening system share sheet…');await navigator.share({files:[file]});markExport('Share returned; verify the named file in Files.')}catch(e){if(e.name==='AbortError'){$('exportHelp').textContent='Share canceled. Choose a destination or download instead.';exportNotice('Share canceled.')}else{$('exportHelp').textContent='Share unavailable: '+e.message+'. Try Download .xlsx.';exportNotice('Sharing failed; download remains available.')}}finally{share.disabled=download.disabled=false}};
function occupied(rr,cc){let a=sheet().cells.get(colName(cc)+rr);return a?.raw!==null&&a?.raw!==undefined&&a?.raw!==''}
function jump(dr,dc){let inside=(rr,cc)=>rr>=1&&rr<=limitR()&&cc>=1&&cc<=limitC();let rr=r,cc=c,next=inside(rr+dr,cc+dc)&&occupied(rr+dr,cc+dc);if(occupied(rr,cc)&&next){while(inside(rr+dr,cc+dc)&&occupied(rr+dr,cc+dc)){rr+=dr;cc+=dc}}else{while(inside(rr+dr,cc+dc)){rr+=dr;cc+=dc;if(occupied(rr,cc))break}}return [rr,cc]}
grid.addEventListener('keydown',e=>{
 if(!book||e.target===inline||e.isComposing)return;
 let dir={ArrowLeft:[0,-1],ArrowRight:[0,1],ArrowUp:[-1,0],ArrowDown:[1,0]}[e.key],mod=e.metaKey||e.ctrlKey,key=e.key.toLowerCase();
 if(mod&&key==='c'){if(navigator.clipboard?.writeText){e.preventDefault();copySelection()}else {try{proxy.value=clipboardText();proxy.select()}catch(err){e.preventDefault();clipboardNote(err.message)}}return}
 if(mod&&key==='v'){clipboardWaiting=true;setTimeout(()=>{if(clipboardWaiting){clipboardWaiting=false;clipboardNote('If paste did not occur, use Paste values.')}},700);return}
 if(e.ctrlKey&&e.code==='Space'){e.preventDefault();headerSelect('columns',c,false);return}
 if(e.shiftKey&&e.code==='Space'){e.preventDefault();headerSelect('rows',r,false);return}
 if(dir){lastCellTap=null;e.preventDefault();let [dr,dc]=dir;let pos=mod?jump(dr,dc):[r+dr,c+dc];if(e.shiftKey&&mode==='columns'&&dc){headerSelect('columns',Math.max(1,Math.min(limitC(),pos[1])),true)}else if(e.shiftKey&&mode==='rows'&&dr){headerSelect('rows',Math.max(1,Math.min(limitR(),pos[0])),true)}else select(...pos,e.shiftKey);focusGrid()}
 else if(e.key==='Tab'||e.key==='Enter'){e.preventDefault();select(r+(e.key==='Enter'?(e.shiftKey?-1:1):0),c+(e.key==='Tab'?(e.shiftKey?-1:1):0));focusGrid()}
 else if(!book.blocked&&(e.key==='Delete'||e.key==='Backspace')){e.preventDefault();try{edit(book,tab,address(),null,false);changed();render();focusGrid()}catch(err){clipboardNote(err.message)}}
 else if(!book.blocked&&e.key==='F2'){e.preventDefault();startInline()}
 else if(!book.blocked&&!mod&&e.key.length===1){e.preventDefault();startInline(e.key)}
});
document.addEventListener('keydown',e=>{if((e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==='s'&&book){e.preventDefault();if(!draft||apply())save()}});
function clipboardText(){return selectionText(sheet(),selectionBounds())}
let clipDestination=null;
function closeClip(){ $('clipPanel').hidden=true;$('copy').setAttribute('aria-expanded','false');$('paste').setAttribute('aria-expanded','false'); }
function showClip(kind,text=''){
 clipDestination={book,tab,r,c,mode,anchor:[...anchor]};
 $('clipPanel').hidden=false;$('copy').setAttribute('aria-expanded',String(kind==='copy'));$('paste').setAttribute('aria-expanded',String(kind==='paste'));$('clipLabel').textContent=kind==='copy'?'Copy selected values: select text and press Command + C':'Paste values: press Command + V in this box, then Apply paste';
 $('clipApply').hidden=kind==='copy';$('clipText').readOnly=kind==='copy';$('clipText').value=text;$('clipText').focus();if(kind==='copy')$('clipText').select()
}
async function copySelection(){
 if(!book)return;let text;try{text=clipboardText()}catch(e){clipboardNote(e.message);return}
 if(navigator.clipboard?.writeText){try{await navigator.clipboard.writeText(text);clipboardNote('Copied values');return}catch{}}
 showClip('copy',text);clipboardNote('Use the clipboard text box to copy.');
}
function pasteText(text){if(!book||book.blocked)return false;try{if(draft&&!apply())return false;let b=selectionBounds();let n=pasteValues(book,tab,b.r1,b.c1,text,limitR(),limitC());changed();render();focusGrid();clipboardNote('Pasted '+n+' cell'+(n===1?'':'s'));return true}catch(e){clipboardNote(e.message);return false}}
function gridTarget(e){return e.target===proxy||e.target===grid}
document.addEventListener('copy',e=>{if(!book||!gridTarget(e)||!e.clipboardData)return;try{e.clipboardData.setData('text/plain',clipboardText());e.preventDefault();clipboardNote('Copied values')}catch(err){e.preventDefault();clipboardNote(err.message)}},true);
document.addEventListener('paste',e=>{if(!book||book.blocked||!gridTarget(e)||!e.clipboardData)return;clipboardWaiting=false;e.preventDefault();let text=e.clipboardData.getData('text/plain');if(text===''&&!Array.from(e.clipboardData.types||[]).includes('text/plain')){clipboardNote('Clipboard has no text. Use Paste values to try again.');return}pasteText(text)},true);
proxy.addEventListener('input',e=>{let text=proxy.value;proxy.value='';if(clipboardWaiting||e.inputType==='insertFromPaste'){clipboardWaiting=false;if(text)pasteText(text)}else if(text&&!book.blocked)startInline(text)});
$('copy').onclick=copySelection;$('paste').onclick=()=>{if(!book||book.blocked)return;if(draft&&!apply())return;showClip('paste')};
$('clipClose').onclick=()=>{closeClip();focusGrid()};$('clipApply').onclick=()=>{let t=$('clipText').value;if(!clipDestination||clipDestination.book!==book||clipDestination.tab!==tab||clipDestination.r!==r||clipDestination.c!==c||clipDestination.mode!==mode||clipDestination.anchor.join()!==anchor.join()){clipboardNote('Selection changed. Close this box and choose Paste values again.');return}if(t&&pasteText(t))closeClip();else if(!t)clipboardNote('Paste text into the box first.')};
$('prev').onclick=()=>{select(Math.max(1,rowStart-PAGE),c);focusGrid()};$('next').onclick=()=>{select(Math.min(limitR(),rowStart+PAGE),c);focusGrid()};$('left').onclick=()=>{select(r,Math.max(1,colStart-COLS));focusGrid()};$('right').onclick=()=>{select(r,Math.min(limitC(),colStart+COLS));focusGrid()};
window.addEventListener('beforeunload',e=>{if(dirty||draft){e.preventDefault();e.returnValue=''}});
async function init(){try{let snapshot=await readSnapshot();if(snapshot)await load(snapshot.original,snapshot.name,snapshot)}catch(e){message('Recovery unavailable: '+e.message)}
 startCache();
}
async function startCache(){
 let status=$('offline');if(!('serviceWorker'in navigator)){status.textContent='Offline cache unavailable (HTTPS or localhost required)';return}
 status.textContent='Checking offline files…';
 try{
  let reg=await navigator.serviceWorker.getRegistration();if(!reg||navigator.onLine!==false)try{reg=await navigator.serviceWorker.register('sw.js',{updateViaCache:'none'})}catch(e){if(!reg)throw e}
  if(reg.waiting){status.textContent='Update ready; close and reopen all SS_Max windows online';return}
  let active=(await navigator.serviceWorker.ready).active;
  if(!active)throw Error('No active offline worker');
  let report=await new Promise((resolve,reject)=>{
   const channel=new MessageChannel();const timer=setTimeout(()=>{channel.port1.close();reject(Error('Offline check timed out; reopen online'))},30000);
   channel.port1.onmessage=e=>{clearTimeout(timer);channel.port1.close();resolve(e.data)};
   active.postMessage({type:'CHECK_OFFLINE_P25'},[channel.port2]);
  });
  if(reg.waiting){status.textContent='Update ready; close and reopen all SS_Max windows online';return}
  status.textContent=report?.complete?'Offline files verified ('+report.count+'/'+report.total+')':'Offline files incomplete; reconnect and reopen ('+(report?.count??0)+'/'+(report?.total??'?')+')';
 }catch(e){status.textContent='Offline readiness not verified; reconnect and reopen';console.warn('Offline check:',e.message)}
}
export const ready=init();
