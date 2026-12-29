import {sheetGeometry,visibleRange,ensureVisible,stylePalette,indexAt,visibleIndex} from './grid-view.js';
import {displayValue} from './formats.js';
import {openBook,editMany,edit,exportBook,colName,coord,inputValue,prepareEditableCopy,restrictedCell,styleIndex,rowLimit,colLimit,clearRange,structuralEdit,checkpoint,restoreCheckpoint,EditHistory,alignCells,resizeDimensions,moveCells,formatCells,captureDimensions,applyDimensions,formattedInput,cellEditText,newBlankWorkbook,setAxisVisibility} from './engine.js';
import {bounds,selectionText,pasteValues,captureCells,pasteCells,captureValues,pasteCapturedValues,referenceSlot,referenceText} from './clipboard.js';
const $=id=>document.getElementById(id),grid=$('grid'),entry=$('entry');let book=null,original=null,name='',tab=0,r=1,c=1,anchor=[1,1],rowStart=1,colStart=1,dirty=false,saveTimer=null,epoch=0,saveQueue=Promise.resolve(),lastSaved=null,lastExport=null,draft=false,inline=null,lastCellTap=null,mode='cells',clipboardWaiting=false;
const history=new EditHistory();let richClip=null,valueClip=null,cutClip=null,addressJumpUntil=0,layoutTab=-1,resizeAxis="column",lastResizeTap=null,resizeDrag=null;
let rowPress=null,refPick=null,refDrag=null,refClickUntil=0;let HEAD=30,GUTTER=56,zoom=100,layoutZoom=0,structureSource=null,structuralBusy=false;let dbPromise,geometry=null,layoutSheet=null,layoutBook=null,palette=[],paintFrame=0,canvas=null,cellLayer=null,needsRefocus=false;
const proxy=document.createElement('textarea');proxy.className='grid-keyboard';proxy.setAttribute('aria-label','Grid keyboard and clipboard');proxy.setAttribute('inputmode','none');proxy.setAttribute('autocapitalize','off');proxy.spellcheck=false;proxy.autocomplete='off';
function db(){if(!dbPromise)dbPromise=new Promise((resolve,reject)=>{let req=indexedDB.open('ssmax-phase2',1);req.onupgradeneeded=()=>req.result.createObjectStore('work');req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error)});return dbPromise}
async function writeSnapshot(snapshot){let d=await db();return new Promise((resolve,reject)=>{let t=d.transaction('work','readwrite');t.oncomplete=resolve;t.onerror=()=>reject(t.error);t.onabort=()=>reject(t.error||Error('Save aborted'));t.objectStore('work').put(snapshot,'active')})}
async function readSnapshot(){let d=await db();return new Promise((resolve,reject)=>{let req=d.transaction('work','readonly').objectStore('work').get('active');req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error)})}
function note(s){$('saveStatus').textContent=s}
// Keep compatibility notes separate from action errors so a failed edit never
// erases a workbook's compatibility information. Reviewed warnings remain available.
let workbookMessage=null,messageSequence=0;const actionMessages=new Map();
const messageItems=()=>[workbookMessage,...actionMessages.values()].filter(Boolean);
const hasCritical=items=>items.some(x=>x.severity==='critical');
const messagePriority=x=>x.severity==='critical'?0:x.severity==='warning'?1:2;
const messageHeadings=[['critical','Errors'],['warning','Warnings'],['advisory','Advisories']];
function updateMessages(open=null,review=false){
 const w=$('warning'),button=$('warningToggle'),items=messageItems().sort((a,b)=>messagePriority(a)-messagePriority(b)||b.sequence-a.sequence);
 const critical=hasCritical(items),warning=items.some(x=>x.severity==='warning'),unread=items.some(x=>x.severity==='warning'&&x.unread);
 if(open!==null)w.hidden=!open;else if(!items.length)w.hidden=true;
 const severity=critical?'critical':unread&&items.length?'warning':'none';
 w.textContent=items.length?messageHeadings.map(([kind,heading])=>{const group=items.filter(x=>x.severity===kind);return group.length?heading+'\n'+group.map(x=>x.text).join('\n\n'):''}).filter(Boolean).join('\n\n'):'No messages.';
 // A newly raised critical error must be visible, even after scrolling old notes.
 if(open===true)w.scrollTop=0;
 if(review&&!w.hidden)items.forEach(x=>x.unread=false);
 button.dataset.severity=severity;w.dataset.severity=critical?'critical':warning?'warning':'none';
 button.textContent=(w.hidden?'Messages':'Hide messages')+(severity==='critical'?' · Error':severity==='warning'?' · Review':'');
 button.setAttribute('aria-expanded',String(!w.hidden));button.setAttribute('aria-label',button.textContent);
 schedulePaint();
}
function setWorkbookMessage(text,severity='advisory'){
 workbookMessage=text?{text,severity,unread:severity==='warning',sequence:++messageSequence}:null;for(const key of actionMessages.keys())if(key!=='offline')actionMessages.delete(key);
 // Every open/restore starts collapsed unless the workbook is actually blocked.
 updateMessages(hasCritical(messageItems()));
}
function message(text,severity='warning',key='action'){
 if(!text){clearMessage(key);return}
 const hadCritical=hasCritical(messageItems());
 const previous=actionMessages.get(key);
 // Repeated identical unresolved warnings do not become unread again. A changed
 // or resolved-and-reissued warning is new; critical failures always reopen.
 if(!previous||previous.text!==text||previous.severity!==severity)actionMessages.set(key,{text,severity,unread:severity==='warning',sequence:++messageSequence});
 else if(severity==='critical')previous.sequence=++messageSequence;
 // Critical failures open immediately; an ordinary warning never opens the panel.
 updateMessages(severity==='critical'?true:hadCritical&&!hasCritical(messageItems())?false:null);
}
function clearMessage(key){
 const hadCritical=hasCritical(messageItems());
 if(actionMessages.delete(key))updateMessages(hadCritical&&!hasCritical(messageItems())?false:null);
}
$('warningToggle').onclick=()=>updateMessages($('warning').hidden,$('warning').hidden);
const sheet=()=>book?.sheets[tab],address=()=>colName(c)+r,rawText=x=>x===null||x===undefined?'':String(x),limitR=()=>rowLimit(sheet()),limitC=()=>colLimit(sheet());
const selectionBounds=()=>bounds(r,c,anchor,mode,limitR(),limitC());
function selected(rr,cc){let b=selectionBounds();return rr>=b.r1&&rr<=b.r2&&cc>=b.c1&&cc<=b.c2}
function stableScroll(fn){let top=grid.scrollTop,left=grid.scrollLeft,x=window.scrollX,y=window.scrollY;fn();grid.scrollTop=top;grid.scrollLeft=left;if(window.scrollX!==x||window.scrollY!==y)window.scrollTo(x,y)}
function safeFocus(target){if(!target||target.disabled)return;stableScroll(()=>{if(needsRefocus&&document.activeElement===target)target.blur();needsRefocus=false;try{target.focus({preventScroll:true})}catch{target.focus()}})}
function positionProxy(){const g=grid.getBoundingClientRect();proxy.style.left=Math.max(0,g.left+5)+'px';proxy.style.top=Math.max(0,Math.min(window.innerHeight-20,g.top+5))+'px'}
function focusGrid(){if(!book)return;try{proxy.value=clipboardText()}catch{proxy.value=''}positionProxy();safeFocus(proxy);stableScroll(()=>proxy.select());}
function setEditing(active){const show=active&&!!book&&!book.blocked&&!entry.disabled;for(const id of ['commit','cancel']){$(id).hidden=!show;$(id).disabled=!show}}
function headerSelect(kind,n,extend){if(structuralBusy)return;lastCellTap=null;if(draft&&!apply())return;let oldMode=mode;mode=kind;if(kind==='columns'){r=1;c=n;if(!extend||oldMode!==kind)anchor=[1,n]}else if(kind==='rows'){r=n;c=1;if(!extend||oldMode!==kind)anchor=[n,1]}else{r=c=1;anchor=[1,1]}render();focusGrid()}
function clipboardNote(text){$('clipboardStatus').textContent=text;}

function ensureGrid(){
 if(!canvas){canvas=document.createElement('div');canvas.className='virtual-sheet';cellLayer=document.createElement('div');cellLayer.className='virtual-cells';canvas.append(cellLayer);grid.replaceChildren(canvas,proxy)}
 if(layoutBook!==book){palette=stylePalette(book.styleRoot,book.themeRoot);layoutBook=book}
 if(layoutSheet!==sheet()||geometry?.rows.count!==limitR()||geometry?.cols.count!==limitC()||layoutZoom!==zoom){
  if(layoutSheet!==sheet()){if(layoutTab!==tab){grid.scrollLeft=grid.scrollTop=0;layoutTab=tab}layoutSheet=sheet()}
  layoutZoom=zoom;HEAD=30*zoom/100;GUTTER=56*zoom/100;geometry=sheetGeometry(sheet().root,limitR(),limitC(),zoom/100);canvas.style.fontSize=13*zoom/100+"px";canvas.style.width=(geometry.cols.total+GUTTER)+'px';canvas.style.height=(geometry.rows.total+HEAD)+'px';
 }
}
function revealCell(){ensureGrid();if(mode!=='columns')grid.scrollTop=ensureVisible(geometry.rows,r,grid.scrollTop,grid.clientHeight,HEAD);if(mode!=='rows')grid.scrollLeft=ensureVisible(geometry.cols,c,grid.scrollLeft,grid.clientWidth,GUTTER);positionProxy()}
function place(node,x,y,w,h){Object.assign(node.style,{left:x+'px',top:y+'px',width:w+'px',height:h+'px'})}

function formulaEditor(){return document.activeElement===inline?inline:document.activeElement===entry?entry:refPick?.editor??inline??entry}
function formulaPicking(){if(!book||!draft||!entry.value.startsWith('='))return false;let ed=formulaEditor();return !!refPick||referenceSlot(entry.value,ed.selectionStart??entry.value.length)}
function startReference(rr,cc,extend=false){
 if(!formulaPicking())return false;
 if(!refPick){let ed=formulaEditor(),pos=ed.selectionStart??entry.value.length,end=ed.selectionEnd??pos;refPick={prefix:entry.value.slice(0,pos),suffix:entry.value.slice(end),a:[rr,cc],b:[rr,cc],editor:ed}}
 else if(!extend){refPick.a=[rr,cc];refPick.b=[rr,cc]}
 refPick.b=[rr,cc];return updateReference()
}
function updateReference(){
 if(!refPick)return false;
 const result=referenceText(refPick.prefix,refPick.suffix,refPick.a,refPick.b);
 entry.value=result.text;if(inline)inline.value=result.text;draft=true;setEditing(true);note('Selecting formula references — complete formula, then Return');
 // Keep the original keyboard editor, and synchronize both carets. Do not
 // transfer focus to the formula bar mid-expression on iPad.
 const ed=refPick.editor??formulaEditor();safeFocus(ed);
 entry.setSelectionRange(result.caret,result.caret);if(inline)inline.setSelectionRange(result.caret,result.caret);
 paintViewport();return true
}
function formulaKeyPick(e){
 const dir={ArrowLeft:[0,-1],ArrowRight:[0,1],ArrowUp:[-1,0],ArrowDown:[1,0]}[e.key];if(!dir||!formulaPicking()||e.metaKey||e.ctrlKey||e.altKey)return false;
 ensureGrid();let p=refPick?.b??[r,c];let rr=visibleIndex(geometry.rows,p[0]+dir[0],dir[0]<0?-1:1),cc=visibleIndex(geometry.cols,p[1]+dir[1],dir[1]<0?-1:1);
 if(!startReference(rr,cc,e.shiftKey))return false;
 grid.scrollTop=ensureVisible(geometry.rows,rr,grid.scrollTop,grid.clientHeight,HEAD);grid.scrollLeft=ensureVisible(geometry.cols,cc,grid.scrollLeft,grid.clientWidth,GUTTER);paintViewport();e.preventDefault();e.stopPropagation();return true
}
// Complete the picked reference before accepting an operator. This avoids
// stale Safari selection/caret state replacing a reference on the next click.
function referenceOperator(e){
 if(!refPick||e.metaKey||e.ctrlKey||e.altKey||e.isComposing||!['+','-','*','/',',',')','('].includes(e.key))return false;
 const ref=referenceText(refPick.prefix,refPick.suffix,refPick.a,refPick.b),ed=refPick.editor??formulaEditor(),at=ref.caret+1;
 const value=ref.text.slice(0,ref.caret)+e.key+ref.text.slice(ref.caret);
 refPick=null;entry.value=value;if(inline)inline.value=value;draft=true;safeFocus(ed);
 entry.setSelectionRange(at,at);if(inline)inline.setSelectionRange(at,at);paintViewport();setEditing(true);note('Uncommitted cell edit');e.preventDefault();e.stopPropagation();return true;
}
function referenceHit(e){
 const g=grid.getBoundingClientRect(),x=e.clientX-g.left-GUTTER+grid.scrollLeft,y=e.clientY-g.top-HEAD+grid.scrollTop;
 return [indexAt(geometry.rows,Math.max(0,y)),indexAt(geometry.cols,Math.max(0,x))]
}
function formulaPointerDown(e){
 if(e.button!==0||!e.target.closest?.('[data-cell]')||!formulaPicking())return;
 e.preventDefault();e.stopPropagation();let [rr,cc]=coord(e.target.closest('[data-cell]').dataset.cell);
 if(startReference(rr,cc,e.shiftKey)){refDrag={id:e.pointerId,x:e.clientX,y:e.clientY,moved:false};try{grid.setPointerCapture(e.pointerId)}catch{}refClickUntil=Date.now()+500}
}
function formulaPointerMove(e){if(refDrag?.id!==e.pointerId||!refPick)return;
 e.preventDefault();
 // A stationary click/tap is one cell, even if release coordinates straddle
 // a boundary or the virtual viewport was repainted after pointerdown.
 if(!refDrag.moved&&Math.hypot(e.clientX-refDrag.x,e.clientY-refDrag.y)<8)return;
 refDrag.moved=true;let [rr,cc]=referenceHit(e);if(refPick.b[0]!==rr||refPick.b[1]!==cc){refPick.b=[rr,cc];updateReference()}
}
function formulaPointerUp(e){if(refDrag?.id!==e.pointerId)return;formulaPointerMove(e);refDrag=null;refClickUntil=Date.now()+500;e.preventDefault();e.stopPropagation()}

function cellClick(rr,cc,e){
 if(Date.now()<refClickUntil)return;
 if(formulaPicking()&&startReference(rr,cc,e.shiftKey))return;
 if(e.target===inline)return;
 if(inline&&rr===r&&cc===c){safeFocus(inline);return}
 const key=tab+':'+colName(cc)+rr,now=Date.now(),double=lastCellTap?.key===key&&now-lastCellTap.time<650&&!e.shiftKey;
 lastCellTap=double?null:{key,time:now};
 if(!select(rr,cc,e.shiftKey))return;
 if(double&&!book.blocked&&!restrictedCell(sheet(),r,c))startInline();else focusGrid();
}
function paintViewport(){
 if(!book||!geometry||!cellLayer)return;
 const s=sheet(),b=selectionBounds(),top=grid.scrollTop,left=grid.scrollLeft,rs=visibleRange(geometry.rows,top,Math.max(1,grid.clientHeight-HEAD)),cs=visibleRange(geometry.cols,left,Math.max(1,grid.clientWidth-GUTTER)),frag=document.createDocumentFragment();
 rowStart=rs[0];colStart=cs[0];
 const make=(className,text,x,y,w,h)=>{let d=document.createElement('div');d.className=className;d.textContent=text;place(d,x,y,w,h);frag.append(d);return d};
 for(let rr=rs[0];rr<=rs[1];rr++){let h=geometry.rows.sizes[rr];if(!h)continue;let y=HEAD+geometry.rows.offsets[rr-1];for(let cc=cs[0];cc<=cs[1];cc++){let w=geometry.cols.sizes[cc];if(!w)continue;let a=colName(cc)+rr,x=s.calc.get(a),styleId=styleIndex(s,rr,cc),d=make('vcell',displayValue(x,book.formatXfs?.[styleId]??'General',book.date1904),GUTTER+geometry.cols.offsets[cc-1],y,w,h);d.dataset.cell=a;d.setAttribute('role','gridcell');d.classList.toggle('num',typeof x==='number');d.classList.toggle('err',typeof x==='string'&&x.startsWith('#'));d.classList.toggle('restricted',restrictedCell(s,rr,cc));d.classList.toggle('selected',rr>=b.r1&&rr<=b.r2&&cc>=b.c1&&cc<=b.c2);d.classList.toggle('active',rr===r&&cc===c);d.classList.toggle('formula-reference',!!refPick&&rr>=Math.min(refPick.a[0],refPick.b[0])&&rr<=Math.max(refPick.a[0],refPick.b[0])&&cc>=Math.min(refPick.a[1],refPick.b[1])&&cc<=Math.max(refPick.a[1],refPick.b[1]));d.classList.toggle('cut-mark',cutClip?.book===book&&cutClip.tab===tab&&rr>=cutClip.b.r1&&rr<=cutClip.b.r2&&cc>=cutClip.b.c1&&cc<=cutClip.b.c2);Object.assign(d.style,palette[styleId]||{});if(palette[styleId]?.fontSize)d.style.fontSize=parseFloat(palette[styleId].fontSize)*zoom/100+"px";d.onclick=e=>cellClick(rr,cc,e);}}
 for(let rr=rs[0];rr<=rs[1];rr++){let h=geometry.rows.sizes[rr];if(!h)continue;let d=make('vhead vrow',String(rr),left,HEAD+geometry.rows.offsets[rr-1],GUTTER,h);d.classList.toggle('header-selected',mode==='rows'&&rr>=b.r1&&rr<=b.r2);d.classList.toggle('hidden-before',rr>1&&!geometry.rows.sizes[rr-1]);d.classList.toggle('hidden-after',rr<limitR()&&!geometry.rows.sizes[rr+1]);d.dataset.row=String(rr);d.setAttribute('aria-label','Select row '+rr);d.onclick=e=>{if(!e.detail)headerSelect('rows',rr,e.shiftKey)};addResizeHandle(d,'row',rr)}
 for(let cc=cs[0];cc<=cs[1];cc++){let w=geometry.cols.sizes[cc];if(!w)continue;let d=make('vhead vcol',colName(cc),GUTTER+geometry.cols.offsets[cc-1],top,w,HEAD);d.classList.toggle('header-selected',mode==='columns'&&cc>=b.c1&&cc<=b.c2);d.classList.toggle('hidden-before',cc>1&&!geometry.cols.sizes[cc-1]);d.classList.toggle('hidden-after',cc<limitC()&&!geometry.cols.sizes[cc+1]);d.onclick=e=>headerSelect('columns',cc,e.shiftKey);addResizeHandle(d,'column',cc)}
 make('vhead vcorner','',left,top,GUTTER,HEAD).onclick=()=>headerSelect('all',1,false);
 cellLayer.replaceChildren(frag);
 positionProxy();
 $('range').textContent='Rows '+indexAtTop(geometry.rows,top)+'–'+rs[1];
 $('prev').disabled=top<=0;$('next').disabled=top+grid.clientHeight>=geometry.rows.total+HEAD-1;$('left').disabled=left<=0;$('right').disabled=left+grid.clientWidth>=geometry.cols.total+GUTTER-1;
}
function indexAtTop(axis,pos){return visibleRange(axis,pos,0,0)[0]}
function schedulePaint(){if(paintFrame)return;paintFrame=requestAnimationFrame(()=>{paintFrame=0;paintViewport()})}
grid.addEventListener('scroll',schedulePaint,{passive:true});
grid.addEventListener('pointerdown',e=>{const h=e.target.closest?.('.vrow');if(h&&!e.target.closest('.resize-handle')){rowPress={id:e.pointerId,n:+h.dataset.row,x:e.clientX,y:e.clientY,shift:e.shiftKey}}});
grid.addEventListener('pointerup',e=>{const p=rowPress;rowPress=null;if(p?.id===e.pointerId&&Math.hypot(e.clientX-p.x,e.clientY-p.y)<8){e.preventDefault();e.stopPropagation();headerSelect('rows',p.n,p.shift||e.shiftKey)}});
grid.addEventListener('pointercancel',()=>{rowPress=null});
if(typeof ResizeObserver!=='undefined')new ResizeObserver(schedulePaint).observe(grid);
grid.addEventListener('pointerdown',formulaPointerDown,true);
grid.addEventListener('pointermove',formulaPointerMove,{passive:false});
grid.addEventListener('pointerup',formulaPointerUp,true);
grid.addEventListener('pointercancel',()=>{refDrag=null});
function render(preserveViewport=false){
 if(!book)return;refPick=null;refDrag=null;refClickUntil=0;grid.classList.remove('formula-picking');if(inline){inline.remove();inline=null}let s=sheet();
 $('book').textContent=name;$('book').title=name;$('meta').textContent=book.sheets.length+' worksheet'+(book.sheets.length===1?'':'s')+' · '+s.name+' · '+s.maxR.toLocaleString()+' × '+s.maxC+' extent';
 $('address').value=address();entry.value=cellEditText(book,tab,r,c);draft=false;setEditing(false);$('copy').disabled=false;$('paste').disabled=book.blocked;
 let b=selectionBounds();updateStructureButtons();$('selectionStatus').textContent=mode==='columns'?colName(b.c1)+':'+colName(b.c2)+' · rows 1–'+b.r2:mode==='rows'?b.r1+':'+b.r2:mode==='all'?'Entire prototype extent':b.r1===b.r2&&b.c1===b.c2?address():colName(b.c1)+b.r1+':'+colName(b.c2)+b.r2;
 entry.disabled=book.blocked||restrictedCell(s,r,c);$('save').disabled=$('export').disabled=book.blocked;
 $('tabs').replaceChildren(...book.sheets.map((sh,i)=>{let b=document.createElement('button');b.textContent=sh.name;b.classList.toggle('active',tab===i);b.onclick=()=>{if(structuralBusy||draft&&!apply())return;lastCellTap=null;tab=i;r=c=rowStart=colStart=1;anchor=[1,1];mode='cells';render();focusGrid()};return b}));
 if(preserveViewport){ensureGrid();positionProxy()}else revealCell();paintViewport();
}
function restoreSaveNote(){note(dirty?'Unsaved local changes':lastSaved?'Saved locally · '+new Date(lastSaved).toLocaleTimeString():'Not saved')}
function cancelDraft(){clearMessage('edit');draft=false;render();restoreSaveNote();focusGrid()}
function moveAfter(key,shift){select(r+(key==='Enter'?(shift?-1:1):0),c+(key==='Tab'?(shift?-1:1):0))}
function startInline(initial=null){
 if(structuralBusy||!book||book.blocked||restrictedCell(sheet(),r,c))return;
 if(inline&&initial===null){safeFocus(inline);return}
 if(draft&&!apply())return;
 let td=grid.querySelector('[data-cell="'+address()+'"]');if(!td)return;
 let input=document.createElement('textarea');input.rows=1;input.setAttribute('enterkeyhint','done');input.className='in-cell-editor';input.autocomplete='off';input.setAttribute('aria-label','Edit '+address());input.value=initial===null?entry.value:initial;inline=input;canvas.append(input);place(input,GUTTER+geometry.cols.offsets[c-1],HEAD+geometry.rows.offsets[r-1],Math.max(geometry.cols.sizes[c],40),Math.max(geometry.rows.sizes[r],28));setEditing(true);
 if(initial!==null){entry.value=initial;draft=true;grid.classList.toggle('formula-picking',initial.startsWith('='));note('Uncommitted cell edit')}
 input.addEventListener('input',()=>{if(refPick){refPick=null;paintViewport()}entry.value=input.value;draft=true;grid.classList.toggle('formula-picking',entry.value.startsWith('='));setEditing(true);note('Uncommitted cell edit')});
 input.addEventListener('beforeinput',e=>{if(e.data==='\t'&&!e.isComposing){e.preventDefault();finishEdit('Tab',false)}});
 input.addEventListener('click',e=>{if(refPick){refPick=null;paintViewport()}e.stopPropagation()});
 for(let ev of ['copy','paste','cut'])input.addEventListener(ev,e=>e.stopPropagation());
 safeFocus(input);if(initial===null)stableScroll(()=>input.select());else stableScroll(()=>input.setSelectionRange(input.value.length,input.value.length));
}
function select(rr,cc,extend=false){if(structuralBusy)return false;if(draft&&!apply()){(inline||entry).focus();return false;}ensureGrid();r=visibleIndex(geometry.rows,rr,rr<r?-1:1);c=visibleIndex(geometry.cols,cc,cc<c?-1:1);mode='cells';if(!extend)anchor=[r,c];render();return true}
function save(){if(structuralBusy||!book||book.blocked)return Promise.resolve(false);clearTimeout(saveTimer);let e=epoch,snapshot={original,name,patches:book.sheets.map(s=>[...s.changed]),savedAt:Date.now(),exportedAt:lastExport};note(draft?'Uncommitted cell edit; saving prior changes…':'Saving local copy…');
 let work=saveQueue.catch(()=>{}).then(()=>writeSnapshot(snapshot)).then(()=>{if(e===epoch){lastSaved=snapshot.savedAt;dirty=false;clearMessage('save');note(draft?'Uncommitted cell edit':'Saved locally · '+new Date(lastSaved).toLocaleTimeString())}return true}).catch(err=>{if(e===epoch){dirty=true;note('Save failed — edits retained');message('Local save failed: '+err.message,'critical','save')}return false});saveQueue=work;return work}
function currentCheckpoint(){return checkpoint(book,original,{tab,r,c,mode,anchor,top:grid.scrollTop,left:grid.scrollLeft})}
function recordChange(before){cutClip=null;structureSource=null;const kept=history.record(before);changed();$('historyStatus').textContent=kept?'':'Undo unavailable for this change: history size limit.';return kept}
async function changeHistory(redo=false){
 if(!book||book.blocked||structuralBusy)return;
 if(draft){cancelDraft();clipboardNote('Uncommitted edit canceled; press Undo again to undo a committed change.');return}
 const target=history.peek(redo);if(!target){clipboardNote(redo?'Nothing to redo.':'Nothing to undo.');return}
 const current=currentCheckpoint();structuralBusy=true;updateStructureButtons();note(redo?'Redoing…':'Undoing…');
 try{const candidate=await restoreCheckpoint(target);clearTimeout(saveTimer);await saveQueue;
  history.complete(redo,current);$('historyStatus').textContent='';book=candidate;original=target.original;({tab,r,c,mode,anchor}=target.position);anchor=[...anchor];richClip=null;valueClip=null;cutClip=null;structureSource=null;structuralBusy=false;ensureGrid();grid.scrollTop=target.position.top??grid.scrollTop;grid.scrollLeft=target.position.left??grid.scrollLeft;
  changed();render(true);focusGrid();clipboardNote(redo?'Change redone.':'Change undone.');await save();
 }catch(e){restoreSaveNote();clipboardNote('History change refused: '+e.message)}finally{structuralBusy=false;updateStructureButtons();if(dirty){clearTimeout(saveTimer);saveTimer=setTimeout(save,500)}}
}
function changed(){dirty=true;epoch++;note('Unsaved local changes');clearTimeout(saveTimer);saveTimer=setTimeout(save,500)}
function apply(){if(structuralBusy||!book||book.blocked||restrictedCell(sheet(),r,c))return false;let value=entry.value;try{const before=currentCheckpoint();const parsed=formattedInput(book,tab,r,c,value);edit(book,tab,address(),parsed.raw,parsed.formula);clearMessage('edit');recordChange(before);render();focusGrid();return true}catch(e){message(e.message,'critical','edit');(inline||entry).focus();return false}}
async function load(bytes,filename,restored=null){
 if(draft&&!restored&&!apply())return;
 if(structuralBusy)return;structureSource=null;if(book&&!restored&&!confirm('Replace the current workspace? Export an independent copy first if you need to retain it.'))return;
 if(dirty&&!restored){let ok=await save();if(!ok)return}
 clearTimeout(saveTimer);await saveQueue;let candidate=await openBook(bytes);book=candidate;layoutTab=-1;cutClip=null;history.clear();$('historyStatus').textContent='';richClip=null;valueClip=null;epoch++;original=bytes;name=filename;lastCellTap=null;tab=0;r=c=rowStart=colStart=1;anchor=[1,1];mode='cells';dirty=false;lastExport=null;lastSaved=null;
 if(restored){for(let i=0;i<restored.patches.length;i++)editMany(book,i,restored.patches[i].map(([address,x])=>({address,...x})),{restore:true});lastSaved=restored.savedAt;lastExport=restored.exportedAt}
 exportOpen(false);exportNotice('');closeClip();clipboardWaiting=false;clipboardNote('');$('prepareCopy').hidden=!candidate.blocked||!candidate.warnings.some(x=>/external workbook references|external defined names|broken defined names/i.test(x));setWorkbookMessage(candidate.blocked?'Read-only compatibility warning:\n'+candidate.warnings.join('\n')+'\nOriginal preserved. Editing/export disabled.':candidate.notices?.length?'Compatibility notes:\n'+candidate.notices.join('\n'):'',candidate.blocked?'critical':'advisory');
 note(restored?'Restored local save · '+new Date(lastSaved).toLocaleTimeString():candidate.blocked?'Read-only, not saved':'Not saved');$('exportStatus').textContent=lastExport?'Last export · '+new Date(lastExport).toLocaleTimeString():'';render();if(!candidate.blocked&&!restored){changed();focusGrid()}
}
$('prepareCopy').onclick=async()=>{
 if(!book?.blocked||!original)return;
 if(!confirm('Create a separate local copy removing only unused external workbook links and broken names? Merged, validated and linked cells will remain protected. The original file is not changed.'))return;
 const source=original,filename=name.replace(/\.xlsx$/i,'')+'-SSMax-Copy.xlsx';
 try{let result=await prepareEditableCopy(source),candidate=await openBook(result.bytes);if(candidate.blocked){message('Copy not created: additional compatibility restrictions remain. Original unchanged.\n'+candidate.warnings.join('\n'),'critical','copy');return}if(original!==source)return;await load(result.bytes,filename);if(name===filename)clipboardNote('Local copy prepared: '+result.removedLinks+' external link(s), '+result.removedNames+' obsolete name(s).');}
 catch(e){message('Copy not created: '+e.message+'\nOriginal unchanged.','critical','copy')}
};
async function loadFixture(file){try{let res=await fetch('fixtures/'+file);if(!res.ok)throw Error('Fixture unavailable');const bytes=await res.arrayBuffer();await load(file==='Blank.xlsx'?await newBlankWorkbook(bytes):bytes,file)}catch(e){message('Open failed: '+e.message,'critical','open')}}
$('open').onclick=()=>$('file').click();$('file').onchange=async e=>{let f=e.target.files[0];if(!f)return;try{if(f.size>64*1024*1024)throw Error('File exceeds prototype limit');await load(await f.arrayBuffer(),f.name)}catch(err){message('Open failed: '+err.message,'critical','open')}finally{e.target.value=''}};
$('sample').onclick=()=>loadFixture('Sample.xlsx');$('blank').onclick=()=>loadFixture('Blank.xlsx');$('save').onclick=()=>{if(!draft||apply())save()};$('commit').onclick=()=>{if(draft)apply();else cancelDraft()};
$('cancel').onclick=cancelDraft;
entry.oninput=()=>{if(refPick){refPick=null;paintViewport()}if(inline)inline.value=entry.value;draft=true;grid.classList.toggle('formula-picking',entry.value.startsWith('='));setEditing(true);note('Uncommitted cell edit')};entry.onfocus=()=>{if(book&&!book.blocked&&!entry.disabled)setEditing(true)};entry.addEventListener('click',()=>{if(refPick){refPick=null;paintViewport()}safeFocus(entry)});$('address').addEventListener('click',()=>safeFocus($('address')));
let restoreGridFocus=false;function resumed(){lastCellTap=null;clipboardWaiting=false;needsRefocus=true;const a=document.activeElement;if(a===proxy||a===entry||a===inline)a?.blur();schedulePaint();if(restoreGridFocus&&book&&!draft&&!inline){restoreGridFocus=false;requestAnimationFrame(()=>{if(!document.hidden)focusGrid()})}}
document.addEventListener('visibilitychange',()=>{if(document.hidden){restoreGridFocus=document.activeElement===proxy;richClip=null;valueClip=null;cutClip=null;structureSource=null;updateStructureButtons()}else resumed()});window.addEventListener('pageshow',resumed);window.addEventListener('focus',()=>{lastCellTap=null;needsRefocus=true});
function finishEdit(key,shift){if(!book||book.blocked)return;if(draft&&!apply())return;if(inline){inline.remove();inline=null}moveAfter(key,shift);focusGrid()}
function editKey(e){
 if(!book||e.isComposing||!(e.target===inline||e.target===entry||(inline&&document.activeElement===inline)||document.activeElement===entry))return;
 let key=e.code==='Tab'||e.keyCode===9?'Tab':e.code==='Enter'||e.keyCode===13?'Enter':e.key==='Unidentified'?e.code:e.key;
 if(referenceOperator(e)||formulaKeyPick(e))return;
 if(key==='Escape'||((e.metaKey||e.ctrlKey)&&key==='.')){e.preventDefault();e.stopPropagation();cancelDraft();return}
 if(key==='Enter'||key==='Tab'){e.preventDefault();e.stopPropagation();finishEdit(key,e.shiftKey)}
}
document.addEventListener('keydown',editKey,true);
// Some hardware/browser combinations deliver Tab only on keyup. Do not handle
// keyup after keydown committed the edit (the editor has been removed).
document.addEventListener('keyup',e=>{if((e.key==='Enter'||e.code==='Enter')&&Date.now()<addressJumpUntil&&e.target===proxy){e.preventDefault();e.stopPropagation();addressJumpUntil=0;return}if((e.key==='Tab'||e.code==='Tab'||e.keyCode===9)&&(e.target===inline||e.target===entry))editKey(e)},true);
$('address').onkeydown=e=>{if((e.key==='Enter'||e.code==='Enter')&&book){e.preventDefault();e.stopPropagation();addressJumpUntil=Date.now()+450;lastCellTap=null;try{let [rr,cc]=coord(e.target.value.trim().toUpperCase());if(rr>limitR()||cc>limitC())throw Error('Outside visible prototype extent');if(typeof geometry!=='undefined'&&geometry&&(!geometry.rows.sizes[rr]||!geometry.cols.sizes[cc]))throw Error('Cell is hidden. Unhide the row or column first.');if(select(rr,cc)){clearMessage('address');focusGrid()}}catch(err){clipboardNote(err.message);message(err.message,'warning','address')}}};
const MIME='application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
function defaultExportName(){return name.replace(/\.xlsx$/i,'').slice(0,120)+'-SSMax-test-'+new Date().toISOString().replace(/[:.]/g,'-')+'.xlsx'}
function exportFilename(value){let base=value.trim().replace(/\.xlsx$/i,'').trim();if(!base||base==='.'||base==='..'||/[<>:"/\\|?*\u0000-\u001f\u007f]/.test(base)||base.endsWith('.')||base.length>175)throw Error('Enter a valid file name (no slashes, reserved characters or trailing dots).');return base+'.xlsx'}
function exportPayload(){if(typeof structuralBusy!=='undefined'&&structuralBusy)throw Error('Wait for the structural change to finish');if(!book||book.blocked)throw Error('No editable workbook');let filename=exportFilename($('exportFilename').value);if(draft&&!apply())throw Error('Complete the current edit first');let bytes=exportBook(book);return {blob:new Blob([bytes],{type:MIME}),filename}}
const exportInstructions='In the system sheet, choose Save to Files (may be under More), then On My iPad or iCloud Drive. The system controls the available destinations.';
function exportNotice(text){$('exportNotice').textContent=text||'';$('exportNotice').hidden=!text}
function exportOpen(open){
 $('exportPanel').hidden=!open;$('export').setAttribute('aria-expanded',String(open));
 if(open){$('exportFilename').value=defaultExportName();$('exportHelp').textContent=exportInstructions;exportNotice('Choose how to export your workbook.');$('exportPanel').scrollIntoView({block:'nearest'})}
 else {$('exportHelp').textContent=exportInstructions}
}
function markExport(text){clearMessage('export');lastExport=Date.now();$('exportStatus').textContent=text+' · '+new Date(lastExport).toLocaleTimeString();changed();exportOpen(false);exportNotice(text);}
$('export').onclick=()=>{let open=$('exportPanel').hidden;exportOpen(open);if(!open)exportNotice('Export closed; no new file created.')};
$('exportClose').onclick=()=>{exportOpen(false);exportNotice('Export canceled; no new file created.');$('export').focus()};
$('downloadFile').onclick=()=>{try{let {blob,filename}=exportPayload(),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=filename;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);markExport('Download initiated; check Downloads or Files.')}catch(e){$('exportHelp').textContent='Export failed: '+e.message;exportNotice('Export failed. No successful download confirmed.');message('Export failed: '+e.message,'critical','export')}};
$('shareFile').onclick=async()=>{let share=$('shareFile'),download=$('downloadFile');try{let {blob,filename}=exportPayload(),file=new File([blob],filename,{type:MIME});if(!navigator.share||!navigator.canShare?.({files:[file]})){$('exportHelp').textContent='File sharing is unavailable here. Choose Download .xlsx, then locate the file in Downloads.';exportNotice('Sharing unavailable; download is available.');return}share.disabled=download.disabled=true;exportNotice('Opening system share sheet…');await navigator.share({files:[file]});markExport('Share returned; verify the named file in Files.')}catch(e){if(e.name==='AbortError'){$('exportHelp').textContent='Share canceled. Choose a destination or download instead.';exportNotice('Share canceled.')}else{$('exportHelp').textContent='Share unavailable: '+e.message+'. Try Download .xlsx.';exportNotice('Sharing failed; download remains available.');message('Sharing failed: '+e.message+'. Try Download .xlsx.','warning','export')}}finally{share.disabled=download.disabled=false}};
function occupied(rr,cc){let a=sheet().cells.get(colName(cc)+rr);return a?.raw!==null&&a?.raw!==undefined&&a?.raw!==''}
function jump(dr,dc){let inside=(rr,cc)=>rr>=1&&rr<=limitR()&&cc>=1&&cc<=limitC();let rr=r,cc=c,next=inside(rr+dr,cc+dc)&&occupied(rr+dr,cc+dc);if(occupied(rr,cc)&&next){while(inside(rr+dr,cc+dc)&&occupied(rr+dr,cc+dc)){rr+=dr;cc+=dc}}else{while(inside(rr+dr,cc+dc)){rr+=dr;cc+=dc;if(occupied(rr,cc))break}}return [rr,cc]}
grid.addEventListener('keydown',e=>{
 if(!book||structuralBusy||e.target===inline||e.isComposing)return;
 if(e.key==='Enter'&&Date.now()<addressJumpUntil){e.preventDefault();return}
 let dir={ArrowLeft:[0,-1],ArrowRight:[0,1],ArrowUp:[-1,0],ArrowDown:[1,0]}[e.key],mod=e.metaKey||e.ctrlKey,key=e.key.toLowerCase();
 if(mod&&key==='z'){e.preventDefault();changeHistory(e.shiftKey);return}
 if(mod&&key==='y'){e.preventDefault();changeHistory(true);return}
 if(mod&&key==='x'){e.preventDefault();markCut();return}
 if(mod&&key==='c'){if(navigator.clipboard?.writeText){e.preventDefault();copySelection(false)}else{try{if(['columns','rows'].includes(mode))rememberColumns('copy',true);proxy.value=rememberRich();stableScroll(()=>proxy.select());clipboardNote(richClip?'Copied cells and formatting.':'Values only: '+(valueClip?.reason||'use Paste values.'))}catch(err){e.preventDefault();structureSource=null;updateStructureButtons();clipboardNote(err.message)}}return}
 if(mod&&key==='v'){if(cutClip?.book===book||richClip?.book===book){e.preventDefault();pasteRich();return}if(valueClip?.book===book){e.preventDefault();clipboardNote('Only values are available for this protected or unsupported selection. Use Paste values.');return}clipboardWaiting=true;setTimeout(()=>{if(clipboardWaiting){clipboardWaiting=false;clipboardNote('If paste did not occur, use Paste values.')}},700);return}
 if(e.key==='Escape'&&cutClip){e.preventDefault();cutClip=null;structureSource=null;updateStructureButtons();paintViewport();clipboardNote('Cut canceled.');return}
 if(e.ctrlKey&&(e.code==='Space'||e.key===' ')){e.preventDefault();headerSelect('columns',c,false);return}
 if(e.shiftKey&&(e.code==='Space'||e.key===' ')){e.preventDefault();headerSelect('rows',r,false);return}
 if(dir){lastCellTap=null;e.preventDefault();let [dr,dc]=dir;let pos=mod?jump(dr,dc):[r+dr,c+dc];if(e.shiftKey&&mode==='columns'&&dc){headerSelect('columns',Math.max(1,Math.min(limitC(),pos[1])),true)}else if(e.shiftKey&&mode==='rows'&&dr){headerSelect('rows',Math.max(1,Math.min(limitR(),pos[0])),true)}else select(...pos,e.shiftKey);focusGrid()}
 else if(e.key==='Tab'||e.key==='Enter'){e.preventDefault();select(r+(e.key==='Enter'?(e.shiftKey?-1:1):0),c+(e.key==='Tab'?(e.shiftKey?-1:1):0));focusGrid()}
 else if(!book.blocked&&(e.key==='Delete'||e.key==='Backspace')){e.preventDefault();clearSelected()}
 else if(!book.blocked&&e.key==='F2'){e.preventDefault();startInline()}
 else if(!book.blocked&&!mod&&e.key.length===1){e.preventDefault();startInline(e.key)}
});
document.addEventListener('keydown',e=>{if(!(e.metaKey||e.ctrlKey)||!book)return;let k=e.key.toLowerCase();if(k==='s'){e.preventDefault();if(!draft||apply())save();return}
 if(!gridTarget(e)&&!['INPUT','TEXTAREA'].includes(e.target?.tagName)&&!e.target?.isContentEditable&&(k==='z'||k==='y')){e.preventDefault();changeHistory(k==='y'||e.shiftKey)}
});
function clipboardBounds(){let b=selectionBounds();if(mode==='columns')b.r2=Math.max(40,sheet().maxR);if(mode==='rows')b.c2=Math.max(20,sheet().maxC);return b}
function clipboardText(){return selectionText(sheet(),clipboardBounds())}
function rememberRich(){richClip=null;valueClip=null;cutClip=null;if(!['columns','rows'].includes(mode))structureSource=null;let b=clipboardBounds(),text=selectionText(sheet(),b);richClip=null;valueClip={book,data:captureValues(book,tab,b)};try{richClip={book,text,data:captureCells(book,tab,b),dimensions:captureDimensions(book,tab,b,mode)}}catch(e){valueClip.reason=e.message}updateStructureButtons();return text}
function pasteRich(){if(cutClip?.book===book)return pasteCut();if(!richClip||richClip.book!==book||structuralBusy||book.blocked){clipboardNote(valueClip?.reason||'No formatted internal copy. Copy cells again, or use Paste values.');return false;}try{if(draft&&!apply())return false;let b=selectionBounds(),before=currentCheckpoint(),clip=richClip;
 if(clip.dimensions){if(clip.dimensions.axis==='column')b.r1=1;else b.c1=1;let to=tab,lr=limitR(),lc=limitC(),values=valueClip;return modelChange('Pasted cells and dimensions',async prev=>{const detached=await openBook(exportBook(prev));pasteCells(detached,to,b.r1,b.c1,clip.data,lr,lc);return applyDimensions(detached,to,b.r1,b.c1,clip.dimensions)},{keepCopy:{clip,values}})}
 let n=pasteCells(book,tab,b.r1,b.c1,clip.data,limitR(),limitC());recordChange(before);render();focusGrid();clipboardNote('Pasted '+n+' cells with formulas and formatting.');return true}catch(e){clipboardNote(e.message);return false}}
function pasteIncoming(text){if(cutClip?.book===book||richClip?.book===book)return pasteRich();if(valueClip?.book===book){clipboardNote(valueClip.reason||'Use Paste values for this selection.');return false}return pasteText(text)}

let clipDestination=null;
function closeClip(){ $('clipPanel').hidden=true;$('copy').setAttribute('aria-expanded','false');$('paste').setAttribute('aria-expanded','false'); }
function showClip(kind,text=''){
 clipDestination={book,tab,r,c,mode,anchor:[...anchor]};
 $('clipPanel').hidden=false;$('copy').setAttribute('aria-expanded',String(kind==='copy'));$('paste').setAttribute('aria-expanded',String(kind==='paste'));$('clipLabel').textContent=kind==='copy'?'Copy selected values: select text and press Command + C':'Paste values: press Command + V in this box, then Apply paste';
 $('clipApply').hidden=kind==='copy';$('clipText').readOnly=kind==='copy';$('clipText').value=text;$('clipText').focus();if(kind==='copy')$('clipText').select()
}
async function copySelection(external=true){
 if(!book||structuralBusy)return;if(['columns','rows'].includes(mode))rememberColumns('copy',true);
 let text;try{text=rememberRich()}catch(e){structureSource=null;updateStructureButtons();paintViewport();clipboardNote(e.message);return}
 const source=book,clip=richClip,values=valueClip;
 const info=clip?(clip.dimensions?'Copied cells, formatting and '+(clip.dimensions.axis==='column'?'column widths':'row heights')+'.':'Copied cells and formatting.'):'Values only: '+(values?.reason||'unsupported selection')+' Use Paste values.';
 clipboardNote(info);
 if(navigator.clipboard?.writeText){try{await navigator.clipboard.writeText(text);return}catch{}}
 if(external&&book===source&&richClip===clip&&valueClip===values){showClip('copy',text);clipboardNote(info+' External clipboard needs the text box.')}
 else if(book===source&&richClip===clip&&valueClip===values)clipboardNote(info+' For external copy, use Copy cells.');
}
function pasteText(text){if(structuralBusy||!book||book.blocked)return false;try{if(draft&&!apply())return false;let b=selectionBounds(),before=currentCheckpoint();let n=pasteValues(book,tab,b.r1,b.c1,text,limitR(),limitC());recordChange(before);render();focusGrid();clipboardNote('Pasted '+n+' cell'+(n===1?'':'s'));return true}catch(e){clipboardNote(e.message);return false}}
function gridTarget(e){return e.target===proxy||e.target===grid}
document.addEventListener('copy',e=>{if(!book||!e.clipboardData)return;if(!gridTarget(e)){if(e.target!==$('clipText')||!$('clipText').readOnly){richClip=null;valueClip=null;cutClip=null;structureSource=null;updateStructureButtons()}return;}try{if(['columns','rows'].includes(mode))rememberColumns('copy',true);e.clipboardData.setData('text/plain',rememberRich());e.preventDefault();clipboardNote(richClip?'Copied cells (formulas and formatting within SS_Max).':'Copied values')}catch(err){e.preventDefault();clipboardNote(err.message)}},true);
document.addEventListener('cut',e=>{if(!gridTarget(e)&&book){richClip=null;valueClip=null;cutClip=null;structureSource=null;updateStructureButtons()}},true);
document.addEventListener('paste',e=>{if(!book||book.blocked||!gridTarget(e)||!e.clipboardData)return;clipboardWaiting=false;e.preventDefault();let text=e.clipboardData.getData('text/plain');if(text===''&&!Array.from(e.clipboardData.types||[]).includes('text/plain')){clipboardNote('Clipboard has no text. Use Paste values to try again.');return}pasteIncoming(text)},true);
proxy.addEventListener('beforeinput',e=>{if(!clipboardWaiting&&(/insertLineBreak|insertParagraph/.test(e.inputType||'')||e.data==='\n'||e.data==='\r'))e.preventDefault()});
proxy.addEventListener('input',e=>{let text=proxy.value;proxy.value='';if(clipboardWaiting||e.inputType==='insertFromPaste'){clipboardWaiting=false;if(text)pasteIncoming(text)}else if(text&&!book.blocked&&!/insertLineBreak|insertParagraph/.test(e.inputType||'')&&!/^[\r\n]+$/.test(text))startInline(text)});
$('pasteCells').onclick=pasteRich;$('undo').onclick=()=>changeHistory(false);$('redo').onclick=()=>changeHistory(true);
$('copy').onclick=copySelection;$('paste').onclick=()=>{if(!book||book.blocked||structuralBusy)return;if(draft&&!apply())return;
 if(valueClip?.book===book){try{let b=selectionBounds(),before=currentCheckpoint(),n=pasteCapturedValues(book,tab,b.r1,b.c1,valueClip.data,limitR(),limitC());recordChange(before);closeClip();render();focusGrid();clipboardNote('Pasted '+n+' calculated values. Destination formatting retained.')}catch(e){clipboardNote(e.message)}return}
 if(cutClip?.book===book){clipboardNote('Cut is pending. Use Paste cells to move or copy again for Paste values.');return}showClip('paste')};
$('clipClose').onclick=()=>{closeClip();focusGrid()};$('clipApply').onclick=()=>{let t=$('clipText').value;if(!clipDestination||clipDestination.book!==book||clipDestination.tab!==tab||clipDestination.r!==r||clipDestination.c!==c||clipDestination.mode!==mode||clipDestination.anchor.join()!==anchor.join()){clipboardNote('Selection changed. Close this box and choose Paste values again.');return}if(t&&pasteText(t))closeClip();else if(!t)clipboardNote('Paste text into the box first.')};
$('prev').onclick=()=>grid.scrollBy(0,-grid.clientHeight+HEAD);$('next').onclick=()=>grid.scrollBy(0,grid.clientHeight-HEAD);$('left').onclick=()=>grid.scrollBy(-grid.clientWidth+GUTTER,0);$('right').onclick=()=>grid.scrollBy(grid.clientWidth-GUTTER,0);
window.addEventListener('beforeunload',e=>{if(dirty||draft){e.preventDefault();e.returnValue=''}});
function updateStructureButtons(){
 const enabled=!!book&&!book.blocked&&!structuralBusy;
 $('clearCells').disabled=!enabled;for(const id of ['cutCells','alignLeft','alignCenter','alignRight','widthBtn','heightBtn','fontPick','fontSize','fontApply','numberPick','decimals','numberApply','selectRow'])$(id).disabled=!enabled;$('undo').disabled=!enabled||!history.peek();$('redo').disabled=!enabled||!history.peek(true);$('pasteCells').disabled=!enabled||(richClip?.book!==book&&cutClip?.book!==book&&valueClip?.book!==book);
 $('structureMenu').disabled=!enabled;$('unhideRows').disabled=$('unhideCols').disabled=!enabled;
 for(const id of ['insertAxis','deleteAxis','hideAxis','unhideAxis'])$(id).disabled=!enabled||!['columns','rows'].includes(mode);
 $('copyColumns').disabled=$('cutColumns').disabled=!enabled||!['columns','rows'].includes(mode);
 $('insertSource').disabled=!enabled||!['columns','rows'].includes(mode)||!structureSource||structureSource.mode!==mode||structureSource.book!==book||structureSource.tab!==tab||structureSource.epoch!==epoch;
 $('sourceStatus').textContent=structureSource?(structureSource.kind==='move'?'Cut pending: ':'Copied: ')+(structureSource.mode==='rows'?structureSource.first+':'+(structureSource.first+structureSource.count-1):colName(structureSource.first)+':'+colName(structureSource.first+structureSource.count-1))+' (same sheet)':'Select a column or row header.';
 let unit=mode==='rows'?'rows':'columns';$('copyColumns').textContent='Copy '+unit+' for insert';$('cutColumns').textContent='Cut '+unit+' for insert';$('insertSource').textContent=(structureSource?.kind==='move'?'Insert cut ':'Insert copied ')+unit;
}
function clearSelected(){
 if(!book||book.blocked||structuralBusy)return;
 if(draft&&!apply())return;
 try{let b=selectionBounds(),before=currentCheckpoint(),n=clearRange(book,tab,b);if(n)recordChange(before);render();focusGrid();clipboardNote('Cleared '+n+' cell(s); formatting retained.')}catch(e){clipboardNote(e.message)}
}
function rememberColumns(kind,quiet=false){
 if(!book||book.blocked||!['columns','rows'].includes(mode)||structuralBusy)return;
 const b=selectionBounds();structureSource={book,tab,epoch,mode,first:mode==='rows'?b.r1:b.c1,count:mode==='rows'?b.r2-b.r1+1:b.c2-b.c1+1,kind};updateStructureButtons();
 if(!quiet){$('structurePanel').hidden=false;clipboardNote(kind==='move'?'Selection marked for move; nothing removed yet.':'Selection copied for insertion.')}
}
async function structure(kind){
 if(!book||book.blocked||structuralBusy||!['columns','rows'].includes(mode))return;
 let b=selectionBounds(),axis=mode==='columns'?'column':'row',at=axis==='column'?b.c1:b.r1,count=axis==='column'?b.c2-b.c1+1:b.r2-b.r1+1,source;
 if(kind==='source'){if(!structureSource||structureSource.book!==book||structureSource.tab!==tab||structureSource.mode!==mode||structureSource.epoch!==epoch){clipboardNote('Copy or cut the source again.');return}kind=structureSource.kind;count=structureSource.count;source=structureSource.first}
 const sortNote=sheet().root.children.some(n=>n.name?.split(':').at(-1)==='sortState')?' Previous Excel sort settings on this worksheet will be cleared if successful; the operation does not re-sort data.':'';
 if(!confirm((kind==='delete'?'Delete ':kind==='move'?'Move ':kind==='copy'?'Insert copied ':'Insert ')+count+' '+axis+'(s) '+(kind==='delete'?'starting at ':'before ')+(axis==='column'?colName(at):at)+'? The original XLSX file is unchanged.'+sortNote))return;
 if(draft&&!apply())return;
 let before=currentCheckpoint(),prev=book,oldEpoch=epoch,oldTab=tab;structuralBusy=true;updateStructureButtons();note('Checking structural change…');
 try{let result=await structuralEdit(prev,oldTab,{axis,kind,at,count,source});
  if(book!==prev||epoch!==oldEpoch||tab!==oldTab)throw Error('Workbook changed during operation; try again.');
  clearTimeout(saveTimer);await saveQueue;book=result.book;original=result.bytes;structureSource=null;richClip=null;valueClip=null;
  mode=axis==='column'?'columns':'rows';r=axis==='row'?result.destination:1;c=axis==='column'?result.destination:1;anchor=[r,c];
  structuralBusy=false;recordChange(before);render();focusGrid();clearMessage('structure');clipboardNote(result.clearedSortState?'Structural change completed; previous Excel sort settings cleared. Save or export a new copy.':'Structural change completed. Save or export a new copy.');
  await save();
 }catch(e){restoreSaveNote();clipboardNote(e.message);message('Structural change refused: '+e.message,'warning','structure')}finally{structuralBusy=false;updateStructureButtons();if(dirty){clearTimeout(saveTimer);saveTimer=setTimeout(save,500)}}
}
$('clearCells').onclick=clearSelected;
$('structureMenu').onclick=()=>{$('structurePanel').hidden=!$('structurePanel').hidden;updateStructureButtons()};
$('insertAxis').onclick=()=>structure('insert');$('deleteAxis').onclick=()=>structure('delete');
$('copyColumns').onclick=()=>rememberColumns('copy');$('cutColumns').onclick=()=>rememberColumns('move');$('insertSource').onclick=()=>structure('source');
function visibilityChange(hide,axis=null,all=false){
 if(!book||book.blocked||structuralBusy)return;
 const b=selectionBounds(),i=tab;axis=axis||(mode==='columns'?'column':mode==='rows'?'row':null);if(!axis){clipboardNote('Select row or column headers first.');return}
 const first=axis==='column'?b.c1:b.r1,last=axis==='column'?b.c2:b.r2;
 return modelChange((hide?'Hide ':'Unhide ')+axis+'s',prev=>setAxisVisibility(prev,i,axis,first,last,hide,all),{preserveViewport:true,normalizeSelection:true})
}
$('hideAxis').onclick=()=>visibilityChange(true);$('unhideAxis').onclick=()=>visibilityChange(false);
$('unhideRows').onclick=()=>visibilityChange(false,'row',true);$('unhideCols').onclick=()=>visibilityChange(false,'column',true);
$('zoom').oninput=()=>{if(!book||structuralBusy){$('zoom').value=zoom;return;}if(draft&&!apply())return;zoom=+$('zoom').value;$('zoomValue').textContent=zoom+'%';render();};
async function modelChange(label,action,{preserveViewport=false,normalizeSelection=false,keepCopy=null}={}){
 if(!book||book.blocked||structuralBusy)return false;
 if(draft&&!apply())return false;
 let before=currentCheckpoint(),previous=book,oldEpoch=epoch,view=null;
 if(preserveViewport&&geometry){let vr=indexAt(geometry.rows,grid.scrollTop),vc=indexAt(geometry.cols,grid.scrollLeft);view={vr,vc,y:grid.scrollTop-geometry.rows.offsets[vr-1],x:grid.scrollLeft-geometry.cols.offsets[vc-1]}}
 structuralBusy=true;updateStructureButtons();note('Checking '+label+'…');
 try{const result=await action(previous);if(book!==previous||epoch!==oldEpoch)throw Error('Workbook changed; try again.');
  clearTimeout(saveTimer);await saveQueue;book=result.book;original=result.bytes;richClip=null;valueClip=null;cutClip=null;structureSource=null;structuralBusy=false;
  recordChange(before);if(keepCopy&&keepCopy.clip&&!document.hidden){richClip={...keepCopy.clip,book};if(keepCopy.values)valueClip={...keepCopy.values,book}}ensureGrid();if(normalizeSelection){r=visibleIndex(geometry.rows,r);c=visibleIndex(geometry.cols,c);anchor=[r,c];mode='cells'}
  if(preserveViewport){
   if(view){let vr=visibleIndex(geometry.rows,view.vr),vc=visibleIndex(geometry.cols,view.vc);grid.scrollTop=geometry.rows.offsets[vr-1]+Math.min(view.y,Math.max(0,geometry.rows.sizes[vr]-1));grid.scrollLeft=geometry.cols.offsets[vc-1]+Math.min(view.x,Math.max(0,geometry.cols.sizes[vc]-1))}
   else{grid.scrollTop=before.position.top??grid.scrollTop;grid.scrollLeft=before.position.left??grid.scrollLeft}
  }
  render(preserveViewport);focusGrid();clipboardNote(label+' completed.');await save();return true;
 }catch(e){restoreSaveNote();clipboardNote(label+' refused: '+e.message);return false}
 finally{structuralBusy=false;updateStructureButtons();if(dirty){clearTimeout(saveTimer);saveTimer=setTimeout(save,500)}}
}
function markCut(){
 if(!book||book.blocked||structuralBusy)return;
 if(draft&&!apply())return;
 const b=clipboardBounds();
 richClip=null;valueClip=null;cutClip=null;structureSource=null;try{captureCells(book,tab,b);cutClip={book,tab,b,epoch,dimensions:captureDimensions(book,tab,b,mode)};if(['columns','rows'].includes(mode))rememberColumns('move',true);else structureSource=null;updateStructureButtons();paintViewport();focusGrid();clipboardNote('Cut marked. Select a destination, then Cmd+V or Paste cells.')}
 catch(e){updateStructureButtons();paintViewport();clipboardNote('Cut refused: '+e.message)}
}
async function pasteCut(){
 const clip=cutClip;if(!clip||clip.book!==book||clip.epoch!==epoch)return false;
 let b=selectionBounds(),to=tab;if(clip.dimensions?.axis==='column')b.r1=1;if(clip.dimensions?.axis==='row')b.c1=1;return modelChange('Cut and paste',prev=>moveCells(prev,clip.tab,clip.b,to,b.r1,b.c1,clip.dimensions));
}
function applyFormat(patch,label){let b=clipboardBounds(),i=tab,kind=mode;return modelChange(label,prev=>formatCells(prev,i,b,patch,kind),{preserveViewport:true})}
$('fontApply').onclick=async()=>{let p={};if($('fontPick').value)p.font=$('fontPick').value;if($('fontSize').value)p.size=Number($('fontSize').value);if(!Object.keys(p).length){clipboardNote('Choose a font or size.');return}if(await applyFormat(p,'Font formatting')){$('fontPick').value='';$('fontSize').value=''}};
$('numberApply').onclick=()=>applyFormat({kind:$('numberPick').value,decimals:Number($('decimals').value)},'Number formatting');
$('selectRow').onclick=()=>headerSelect('rows',r,false);
function alignment(which){const b=clipboardBounds(),i=tab;return modelChange('Alignment',prev=>alignCells(prev,i,b,which))}
function dimensionSelection(axis,n=null){let b=selectionBounds(),first=axis==='column'?b.c1:b.r1,last=axis==='column'?b.c2:b.r2;if(n===null&&(axis==='column'&&mode==='rows'||axis==='row'&&mode==='columns'))return [axis==='column'?c:r];
 if(n!==null&&(!(axis==='column'&&mode==='columns'||axis==='row'&&mode==='rows')||n<first||n>last))return [n];
 if(last-first+1>256)throw Error('Select up to 256 rows or columns.');return Array.from({length:last-first+1},(_,i)=>first+i)}
function dimensionSize(axis,n){return (axis==='column'?geometry.cols:geometry.rows).sizes[n]/(zoom/100)}
function fitDimensions(axis,ns){
 let lookup=new Map(ns.map(n=>[n,axis==='column'?48:20])),ctx=document.createElement('canvas').getContext('2d'),s=sheet();
 for(const [a,cell] of s.cells){let [rr,cc]=coord(a),n=axis==='column'?cc:rr;if(!lookup.has(n))continue;
  let id=styleIndex(s,rr,cc),style=palette[id]||{},font=parseFloat(style.fontSize)||13,text=displayValue(s.calc.get(a),book.formatXfs?.[id]??'General',book.date1904),px;
  if(axis==='column'){ctx.font=(style.fontStyle||'normal')+' '+(style.fontWeight||'400')+' '+font+'px '+(style.fontFamily||'Arial, sans-serif');px=Math.max(...String(text).split('\n').map(t=>Math.max(ctx.measureText(t).width,typeof s.calc.get(a)==='number'?ctx.measureText(t.replace(/\d/g,'8')).width:0)))+24}
  else {ctx.font=(style.fontStyle||'normal')+' '+(style.fontWeight||'400')+' '+font+'px '+(style.fontFamily||'Arial, sans-serif');let m=ctx.measureText(String(text));px=String(text).split('\n').length*Math.max(font*1.35,(m.fontBoundingBoxAscent||0)+(m.fontBoundingBoxDescent||0))+8};
  lookup.set(n,Math.max(lookup.get(n),px));
 }return [...lookup].map(([n,px])=>({n,px:Math.min(axis==='column'?800:600,Math.ceil(px))}))
}
function resizeSelected(axis,n,px,fit=false){
 try{const ns=dimensionSelection(axis,n),i=tab,sizes=fit?fitDimensions(axis,ns):ns.map(n=>({n,px:Math.min(axis==='column'?800:600,Math.max(axis==='column'?16:12,px))}));return modelChange(fit?'AutoFit':'Resize',prev=>resizeDimensions(prev,i,axis,sizes),{preserveViewport:true})}
 catch(e){clipboardNote(e.message)}
}
function resizeGuide(e){
 const g=grid.getBoundingClientRect(),guide=$('resizeGuide'),axis=resizeDrag.axis;
 Object.assign(guide.style,axis==='column'?{left:Math.max(g.left,Math.min(g.right,e.clientX))+'px',top:g.top+'px',width:'2px',height:g.height+'px'}:{left:g.left+'px',top:Math.max(g.top,Math.min(g.bottom,e.clientY))+'px',width:g.width+'px',height:'2px'});
 guide.hidden=false;
}
function addResizeHandle(header,axis,n){
 if(book.blocked)return;let h=document.createElement('span');h.className='resize-handle '+axis;h.title='Drag to resize; double-tap to AutoFit';h.setAttribute('aria-hidden','true');header.append(h);
 h.addEventListener('click',e=>{e.preventDefault();e.stopPropagation()});
 h.addEventListener('pointerdown',e=>{if(structuralBusy||resizeDrag)return;e.preventDefault();e.stopPropagation();const p=axis==='column'?e.clientX:e.clientY;resizeDrag={axis,n,p,initial:dimensionSize(axis,n),id:e.pointerId};try{grid.setPointerCapture(e.pointerId)}catch{}resizeGuide(e)});
}
window.addEventListener('pointermove',e=>{if(resizeDrag?.id===e.pointerId)resizeGuide(e)});
window.addEventListener('pointerup',e=>{let drag=resizeDrag;if(!drag||drag.id!==e.pointerId)return;resizeDrag=null;$('resizeGuide').hidden=true;e.preventDefault();e.stopPropagation();
 let {axis,n}=drag,p=axis==='column'?e.clientX:e.clientY,delta=(p-drag.p)/(zoom/100),key=tab+':'+axis+':'+n,now=Date.now();
 if(Math.abs(delta)>3){lastResizeTap=null;resizeSelected(axis,n,drag.initial+delta)}
 else if(lastResizeTap?.key===key&&now-lastResizeTap.time<650){lastResizeTap=null;resizeSelected(axis,n,0,true)}
 else lastResizeTap={key,time:now};
},true);
window.addEventListener('pointercancel',()=>{resizeDrag=null;$('resizeGuide').hidden=true});
function openResize(axis){if(!book||book.blocked)return;resizeAxis=axis;$('sizePanel').hidden=false;$('sizeLabel').textContent=axis==='column'?'Column width (px at 100%)':'Row height (px at 100%)';$('sizeInput').min=axis==='column'?16:12;$('sizeInput').max=axis==='column'?800:600;$('sizeInput').value=Math.round(dimensionSize(axis,axis==='column'?c:r))}
$('cutCells').onclick=markCut;
$('alignLeft').onclick=()=>alignment('left');$('alignCenter').onclick=()=>alignment('center');$('alignRight').onclick=()=>alignment('right');
$('widthBtn').onclick=()=>openResize('column');$('heightBtn').onclick=()=>openResize('row');
$('sizeApply').onclick=()=>{const px=Number($('sizeInput').value);if(!Number.isFinite(px)||px<+$('sizeInput').min||px>+$('sizeInput').max){clipboardNote('Enter a size within the displayed limits.');return}$('sizePanel').hidden=true;resizeSelected(resizeAxis,null,px)};
$('sizeFit').onclick=()=>{$('sizePanel').hidden=true;resizeSelected(resizeAxis,null,0,true)};$('sizeClose').onclick=()=>{$('sizePanel').hidden=true;focusGrid()};
// Keyboard-first formatting fields share their existing touch button action.
function bindFormatReturn(inputId,buttonId,panelId=null){
 const input=$(inputId),button=$(buttonId);
 input.addEventListener('keydown',e=>{
  const enter=e.key==='Enter'||e.code==='Enter'||e.code==='NumpadEnter'||e.keyCode===13;
  if(!enter||e.isComposing||e.metaKey||e.ctrlKey||e.altKey||e.shiftKey)return;
  e.preventDefault();e.stopPropagation();
  if(e.repeat||input.disabled||button.disabled||!book||book.blocked||structuralBusy||panelId&&$(panelId).hidden)return;
  button.click();
 });
}
bindFormatReturn('fontSize','fontApply');bindFormatReturn('decimals','numberApply');bindFormatReturn('sizeInput','sizeApply','sizePanel');
$('fullMode').onclick=()=>{if(structuralBusy)return;if(draft&&!apply())return;const on=document.body.classList.toggle('full-worksheet');$('fullMode').textContent=on?'Standard view':'Full worksheet';$('fullMode').setAttribute('aria-pressed',String(on));if(on&&book&&!book.blocked&&!$('warning').hidden&&$('warningToggle').dataset.severity!=='critical')updateMessages(false);$('structurePanel').hidden=true;$('sizePanel').hidden=true;closeClip();if(book){ensureGrid();paintViewport();focusGrid();requestAnimationFrame(paintViewport)}};
async function init(){try{let snapshot=await readSnapshot();if(snapshot)await load(snapshot.original,snapshot.name,snapshot)}catch(e){message('Recovery unavailable: '+e.message,'critical','recovery')}
 startCache();
}
async function startCache(){
 let status=$('offline');if(!('serviceWorker'in navigator)){status.textContent='Offline cache unavailable (HTTPS or localhost required)';message(status.textContent,'warning','offline');return}
 status.textContent='Checking offline files…';
 try{
  let reg=await navigator.serviceWorker.getRegistration();if(!reg||navigator.onLine!==false)try{reg=await navigator.serviceWorker.register('sw.js',{updateViaCache:'none'})}catch(e){if(!reg)throw e}
  if(reg.waiting){status.textContent='Update ready; close and reopen all SS_Max windows online';return}
  let active=(await navigator.serviceWorker.ready).active;
  if(!active)throw Error('No active offline worker');
  let report=await new Promise((resolve,reject)=>{
   const channel=new MessageChannel();const timer=setTimeout(()=>{channel.port1.close();reject(Error('Offline check timed out; reopen online'))},30000);
   channel.port1.onmessage=e=>{clearTimeout(timer);channel.port1.close();resolve(e.data)};
   active.postMessage({type:'CHECK_OFFLINE_RC3A'},[channel.port2]);
  });
  if(reg.waiting){status.textContent='Update ready; close and reopen all SS_Max windows online';return}
  status.textContent=report?.complete?'Offline files verified ('+report.count+'/'+report.total+')':'Offline files incomplete; reconnect and reopen ('+(report?.count??0)+'/'+(report?.total??'?')+')';if(report?.complete)clearMessage('offline');else message(status.textContent,'warning','offline');
 }catch(e){status.textContent='Offline readiness not verified; reconnect and reopen';message(status.textContent,'warning','offline');console.warn('Offline check:',e.message)}
}
export const ready=init();
