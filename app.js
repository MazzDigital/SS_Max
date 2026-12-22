import {openBook,edit,exportBook,colName,coord,inputValue} from './engine.js';
const $=id=>document.getElementById(id),grid=$('grid'),entry=$('entry');let book=null,original=null,name='',tab=0,r=1,c=1,anchor=[1,1],rowStart=1,colStart=1,dirty=false,saveTimer=null,epoch=0,saveQueue=Promise.resolve(),lastSaved=null,lastExport=null,draft=false,inline=null,lastCellTap=null;
const PAGE=40,COLS=12;let dbPromise;
function db(){if(!dbPromise)dbPromise=new Promise((resolve,reject)=>{let req=indexedDB.open('ssmax-phase2',1);req.onupgradeneeded=()=>req.result.createObjectStore('work');req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error)});return dbPromise}
async function writeSnapshot(snapshot){let d=await db();return new Promise((resolve,reject)=>{let t=d.transaction('work','readwrite');t.oncomplete=resolve;t.onerror=()=>reject(t.error);t.onabort=()=>reject(t.error||Error('Save aborted'));t.objectStore('work').put(snapshot,'active')})}
async function readSnapshot(){let d=await db();return new Promise((resolve,reject)=>{let req=d.transaction('work','readonly').objectStore('work').get('active');req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error)})}
function note(s){$('saveStatus').textContent=s}
function message(s){$('warning').hidden=!s;$('warning').textContent=s||''}
const sheet=()=>book?.sheets[tab],address=()=>colName(c)+r,rawText=x=>x===null||x===undefined?'':String(x),limitR=()=>Math.max(40,sheet()?.maxR||1),limitC=()=>Math.max(20,sheet()?.maxC||1);
function selected(rr,cc){return rr>=Math.min(r,anchor[0])&&rr<=Math.max(r,anchor[0])&&cc>=Math.min(c,anchor[1])&&cc<=Math.max(c,anchor[1])}
function render(){if(!book)return;inline=null;let s=sheet();$('book').textContent=name;$('meta').textContent=book.sheets.length+' worksheet'+(book.sheets.length===1?'':'s')+' · '+s.name+' · '+s.maxR.toLocaleString()+' × '+s.maxC+' extent';
 $('address').value=address();let cell=s.cells.get(address());entry.value=cell?.formula?cell.raw:(typeof cell?.raw==='string'&&cell.raw.startsWith('=')?"'"+cell.raw:rawText(cell?.raw));draft=false;entry.disabled=$('apply').disabled=$('save').disabled=$('export').disabled=book.blocked;
 $('tabs').replaceChildren(...book.sheets.map((sh,i)=>{let b=document.createElement('button');b.textContent=sh.name;b.classList.toggle('active',tab===i);b.onclick=()=>{if(draft&&!apply())return;lastCellTap=null;tab=i;r=c=rowStart=colStart=1;anchor=[1,1];render();grid.focus()};return b}));
 $('range').textContent='Rows '+rowStart+'–'+Math.min(rowStart+PAGE-1,limitR());$('prev').disabled=rowStart===1;$('next').disabled=rowStart+PAGE>limitR();$('left').disabled=colStart===1;$('right').disabled=colStart+COLS>limitC();
 let table=document.createElement('table');table.className='grid';let thead=table.createTHead(),tr=thead.insertRow();let th=document.createElement('th');th.textContent='';tr.append(th);for(let cc=colStart;cc<=Math.min(colStart+COLS-1,limitC());cc++){let th=document.createElement('th');th.textContent=colName(cc);tr.append(th)}
 let tbody=table.createTBody();for(let rr=rowStart;rr<=Math.min(rowStart+PAGE-1,limitR());rr++){let row=tbody.insertRow(),head=document.createElement('th');head.className='rownum';head.textContent=rr;row.append(head);for(let cc=colStart;cc<=Math.min(colStart+COLS-1,limitC());cc++){let td=row.insertCell(),x=s.calc.get(colName(cc)+rr);td.dataset.cell=colName(cc)+rr;td.textContent=rawText(x);td.classList.toggle('num',typeof x==='number');td.classList.toggle('err',typeof x==='string'&&x.startsWith('#'));td.classList.toggle('selected',selected(rr,cc));td.classList.toggle('active',rr===r&&cc===c);td.onclick=e=>{if(e.target===inline)return;let key=tab+':'+colName(cc)+rr,now=Date.now(),double=lastCellTap?.key===key&&now-lastCellTap.time<500&&!e.shiftKey;lastCellTap=double?null:{key,time:now};if(!select(rr,cc,e.shiftKey))return;if(double&&!book.blocked&&r===rr&&c===cc&&!draft)startInline();else grid.focus()}}}
 grid.replaceChildren(table);
}
function restoreSaveNote(){note(dirty?'Unsaved local changes':lastSaved?'Saved locally · '+new Date(lastSaved).toLocaleTimeString():'Not saved')}
function cancelDraft(){draft=false;inline=null;render();restoreSaveNote();grid.focus()}
function moveAfter(key,shift){select(r+(key==='Enter'?(shift?-1:1):0),c+(key==='Tab'?(shift?-1:1):0))}
function startInline(initial=null){
 if(!book||book.blocked)return;
 if(draft&&!apply())return;
 let td=grid.querySelector('[data-cell="'+address()+'"]');if(!td)return;
 let input=document.createElement('input');input.type='text';input.className='in-cell-editor';input.autocomplete='off';input.setAttribute('aria-label','Edit '+address());input.value=initial===null?entry.value:initial;inline=input;td.replaceChildren(input);
 if(initial!==null){entry.value=initial;draft=true;note('Uncommitted cell edit')}
 input.addEventListener('input',()=>{entry.value=input.value;draft=true;note('Uncommitted cell edit')});
 input.addEventListener('click',e=>e.stopPropagation());
 input.addEventListener('keydown',e=>{
  e.stopPropagation();if(e.isComposing)return;
  if((e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==='s'){e.preventDefault();if(!draft||apply())save();return}
  if(e.key==='Escape'){e.preventDefault();cancelDraft();return}
  if(e.key==='Enter'||e.key==='Tab'){e.preventDefault();let key=e.key,shift=e.shiftKey;if(draft&&!apply()){input.focus();return}if(!draft){inline=null;moveAfter(key,shift);grid.focus()}return}
 });
 for(let ev of ['copy','paste','cut'])input.addEventListener(ev,e=>e.stopPropagation());
 input.focus();if(initial===null)input.select();else input.setSelectionRange(input.value.length,input.value.length);
}
function select(rr,cc,extend=false){if(draft&&!apply()){(inline||entry).focus();return false;}r=Math.max(1,Math.min(limitR(),rr));c=Math.max(1,Math.min(limitC(),cc));if(!extend)anchor=[r,c];if(r<rowStart||r>=rowStart+PAGE)rowStart=Math.floor((r-1)/PAGE)*PAGE+1;if(c<colStart||c>=colStart+COLS)colStart=Math.floor((c-1)/COLS)*COLS+1;render();return true}
function save(){if(!book||book.blocked)return Promise.resolve(false);clearTimeout(saveTimer);let e=epoch,snapshot={original,name,patches:book.sheets.map(s=>[...s.changed]),savedAt:Date.now(),exportedAt:lastExport};note(draft?'Uncommitted cell edit; saving prior changes…':'Saving local copy…');
 let work=saveQueue.catch(()=>{}).then(()=>writeSnapshot(snapshot)).then(()=>{if(e===epoch){lastSaved=snapshot.savedAt;dirty=false;note(draft?'Uncommitted cell edit':'Saved locally · '+new Date(lastSaved).toLocaleTimeString())}return true}).catch(err=>{if(e===epoch){dirty=true;note('Save failed — edits retained');message('Local save failed: '+err.message)}return false});saveQueue=work;return work}
function changed(){dirty=true;epoch++;note('Unsaved local changes');clearTimeout(saveTimer);saveTimer=setTimeout(save,500)}
function apply(){if(!book||book.blocked)return false;let value=entry.value;try{edit(book,tab,address(),inputValue(value),value.startsWith('='));changed();render();grid.focus();return true}catch(e){message(e.message);(inline||entry).focus();return false}}
async function load(bytes,filename,restored=null){
 if(draft&&!restored&&!apply())return;
 if(book&&!restored&&!confirm('Replace the current prototype workspace? Export an independent copy first if you need to retain it.'))return;
 if(dirty&&!restored){let ok=await save();if(!ok)return}
 clearTimeout(saveTimer);await saveQueue;let candidate=await openBook(bytes);book=candidate;epoch++;original=bytes;name=filename;lastCellTap=null;tab=0;r=c=rowStart=colStart=1;anchor=[1,1];dirty=false;lastExport=null;lastSaved=null;
 if(restored){for(let i=0;i<restored.patches.length;i++)for(let [a,x] of restored.patches[i])edit(book,i,a,x.raw,x.formula);lastSaved=restored.savedAt;lastExport=restored.exportedAt}
 message(candidate.warnings.length?'Read-only compatibility warning:\n'+candidate.warnings.join('\n')+'\nOriginal preserved. Editing/export disabled.':'');
 note(restored?'Restored local save · '+new Date(lastSaved).toLocaleTimeString():candidate.blocked?'Read-only, not saved':'Not saved');$('exportStatus').textContent=lastExport?'Last export · '+new Date(lastExport).toLocaleTimeString():'';render();if(!candidate.blocked&&!restored)changed();
}
async function loadFixture(file){try{let res=await fetch('fixtures/'+file);if(!res.ok)throw Error('Fixture unavailable');await load(await res.arrayBuffer(),file)}catch(e){message('Open failed: '+e.message)}}
$('open').onclick=()=>$('file').click();$('file').onchange=async e=>{let f=e.target.files[0];if(!f)return;try{if(f.size>64*1024*1024)throw Error('File exceeds prototype limit');await load(await f.arrayBuffer(),f.name)}catch(err){message('Open failed: '+err.message)}finally{e.target.value=''}};
$('sample').onclick=()=>loadFixture('Sample.xlsx');$('blank').onclick=()=>loadFixture('Blank.xlsx');$('save').onclick=()=>{if(!draft||apply())save()};$('apply').onclick=apply;entry.oninput=()=>{if(inline)inline.value=entry.value;draft=true;note('Uncommitted cell edit')};entry.onkeydown=e=>{if(e.isComposing)return;if(e.key==='Enter'||e.key==='Tab'){e.preventDefault();let key=e.key,shift=e.shiftKey;if(!draft||apply()){moveAfter(key,shift);grid.focus()}}else if(e.key==='Escape'){e.preventDefault();cancelDraft()}};
$('address').onkeydown=e=>{if(e.key==='Enter'&&book){try{let [rr,cc]=coord(e.target.value.trim().toUpperCase());if(rr>limitR()||cc>limitC())throw Error('Outside visible prototype extent');select(rr,cc);grid.focus()}catch(err){message(err.message)}}};
$('export').onclick=()=>{if(draft&&!apply())return;try{let bytes=exportBook(book),url=URL.createObjectURL(new Blob([bytes],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'})),a=document.createElement('a');a.href=url;a.download=name.replace(/\.xlsx$/i,'')+'-SSMax-test-'+new Date().toISOString().replace(/[:.]/g,'-')+'.xlsx';a.click();setTimeout(()=>URL.revokeObjectURL(url),60000);lastExport=Date.now();$('exportStatus').textContent='Export initiated · '+new Date(lastExport).toLocaleTimeString();changed()}catch(e){message('Export failed: '+e.message)}};
function occupied(rr,cc){let a=sheet().cells.get(colName(cc)+rr);return a?.raw!==null&&a?.raw!==undefined&&a?.raw!==''}
function jump(dr,dc){let inside=(rr,cc)=>rr>=1&&rr<=limitR()&&cc>=1&&cc<=limitC();let rr=r,cc=c,next=inside(rr+dr,cc+dc)&&occupied(rr+dr,cc+dc);if(occupied(rr,cc)&&next){while(inside(rr+dr,cc+dc)&&occupied(rr+dr,cc+dc)){rr+=dr;cc+=dc}}else{while(inside(rr+dr,cc+dc)){rr+=dr;cc+=dc;if(occupied(rr,cc))break}}return [rr,cc]}
grid.addEventListener('keydown',e=>{if(!book||e.target===inline||e.isComposing)return;let dir={ArrowLeft:[0,-1],ArrowRight:[0,1],ArrowUp:[-1,0],ArrowDown:[1,0]}[e.key];if(dir){lastCellTap=null;e.preventDefault();let [dr,dc]=dir;let pos=(e.metaKey||e.ctrlKey)?jump(dr,dc):[r+dr,c+dc];select(...pos,e.shiftKey)}else if(e.key==='Tab'||e.key==='Enter'){e.preventDefault();select(r+(e.key==='Enter'?(e.shiftKey?-1:1):0),c+(e.key==='Tab'?(e.shiftKey?-1:1):0))}else if(!book.blocked&&(e.key==='Delete'||e.key==='Backspace')){e.preventDefault();edit(book,tab,address(),null,false);changed();render()}else if(!book.blocked&&e.key==='F2'){e.preventDefault();startInline()}else if(!book.blocked&&!e.metaKey&&!e.ctrlKey&&e.key.length===1){e.preventDefault();startInline(e.key)}});
document.addEventListener('keydown',e=>{if((e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==='s'&&book){e.preventDefault();if(!draft||apply())save()}});
grid.addEventListener('copy',e=>{if(!book||e.target===inline)return;let rows=[];for(let rr=Math.min(r,anchor[0]);rr<=Math.max(r,anchor[0]);rr++){let a=[];for(let cc=Math.min(c,anchor[1]);cc<=Math.max(c,anchor[1]);cc++)a.push(rawText(sheet().calc.get(colName(cc)+rr)).replace(/[\t\r\n]/g,' '));rows.push(a.join('\t'))}e.clipboardData.setData('text/plain',rows.join('\n'));e.preventDefault()});
grid.addEventListener('paste',e=>{if(!book||book.blocked||e.target===inline)return;e.preventDefault();let data=e.clipboardData.getData('text/plain').replace(/\r\n/g,'\n').replace(/\n$/,'').split('\n').map(x=>x.split('\t'));let count=data.reduce((a,x)=>a+x.length,0);if(count>400||r+data.length-1>limitR()||data.some(x=>c+x.length-1>limitC()))return message('Paste exceeds prototype range/400-cell limit. No changes made.');try{for(let i=0;i<data.length;i++)for(let j=0;j<data[i].length;j++){let raw=data[i][j];edit(book,tab,colName(c+j)+(r+i),raw.startsWith('=')?raw:inputValue(raw),false)}changed();render()}catch(err){message('Paste stopped: '+err.message)}});
$('prev').onclick=()=>select(Math.max(1,rowStart-PAGE),c);$('next').onclick=()=>select(Math.min(limitR(),rowStart+PAGE),c);$('left').onclick=()=>select(r,Math.max(1,colStart-COLS));$('right').onclick=()=>select(r,Math.min(limitC(),colStart+COLS));
window.addEventListener('beforeunload',e=>{if(dirty||draft){e.preventDefault();e.returnValue=''}});
async function init(){try{let snapshot=await readSnapshot();if(snapshot)await load(snapshot.original,snapshot.name,snapshot)}catch(e){message('Recovery unavailable: '+e.message)}
 startCache();
}
async function startCache(){let status=$('offline');if(!('serviceWorker'in navigator)){status.textContent='Offline cache unavailable (HTTPS or localhost required)';return}
 status.textContent='Preparing offline cache…';try{await navigator.serviceWorker.register('sw.js');await navigator.serviceWorker.ready;status.textContent='Offline assets cached (device test pending)'}catch(e){status.textContent='Offline installation failed';message(e.message)}}
export const ready=init();
