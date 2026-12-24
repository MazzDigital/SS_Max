import fs from 'node:fs';import vm from 'node:vm';import assert from 'node:assert/strict';import {createRequire} from 'node:module';
globalThis.sax=createRequire(import.meta.url)('../vendor/sax.js');
const E=await import('../engine.js'),G=await import('../grid-view.js'),C=await import('../clipboard.js');
const src=fs.readFileSync(new URL('../app.js',import.meta.url),'utf8'),html=fs.readFileSync(new URL('../index.html',import.meta.url),'utf8');
let raw=fs.readFileSync(new URL('../fixtures/Sample.xlsx',import.meta.url)),base=await E.openBook(raw);
let fmt=await E.formatCells(base,0,{r1:1,r2:40,c1:8,c2:8},{kind:'Number',decimals:2},'columns');E.edit(fmt.book,0,'H2',123.9);E.edit(fmt.book,0,'H3','=H2+1');
let sized=await E.resizeDimensions(fmt.book,0,'column',[{n:8,px:212}]),handlers={},notes=[];
let ctx=vm.createContext({...E,...C,book:sized.book,tab:0,mode:'columns',richClip:null,valueClip:null,cutClip:null,structureSource:null,structuralBusy:false,draft:false,clipboardWaiting:false,
  selectionBounds:()=>({r1:1,r2:15000,c1:ctx.col,c2:ctx.col}),col:8,sheet:()=>ctx.book.sheets[ctx.tab],currentCheckpoint:()=>({}),limitR:()=>15000,limitC:()=>256,
  rememberColumns(){},updateStructureButtons(){},paintViewport(){},clipboardNote:s=>notes.push(s),recordChange(){},render(){},focusGrid(){},document:{hidden:false},
  navigator:{clipboard:{writeText:async()=>{throw Error('simulated iPad clipboard rejection')}}},
  modelChange:async(label,act,opts)=>{let result=await act(ctx.book);ctx.book=result.book;ctx.richClip=opts?.keepCopy?.clip?{...opts.keepCopy.clip,book:ctx.book}:null;ctx.valueClip=opts?.keepCopy?.values?{...opts.keepCopy.values,book:ctx.book}:null;return true},pasteText:()=>{throw Error('unexpected silent text fallback')},showClip(){throw Error('unexpected internal modal')},
  grid:{addEventListener(k,f){handlers[k]=f}},inline:null,addressJumpUntil:0,Date,setTimeout,clearTimeout
});
vm.runInContext(src.slice(src.indexOf('function clipboardBounds()'),src.indexOf('let clipDestination')),ctx);
vm.runInContext(src.slice(src.indexOf('async function copySelection('),src.indexOf('function pasteText(')),ctx);
vm.runInContext(src.slice(src.indexOf("grid.addEventListener('keydown'"),src.indexOf("document.addEventListener('keydown',e=>{if(!(e.metaKey")),ctx);
// Actual app shortcut path, not just engine test. Rich copy survives unavailable OS clipboard.
let e=k=>({key:k,metaKey:true,target:{},preventDefault(){this.prevented=true}}),copy=e('c');handlers.keydown(copy);
assert.ok(copy.prevented);assert.ok(ctx.richClip.dimensions);assert.equal(ctx.richClip.dimensions.axis,'column');assert.match(notes[0],/column widths/);
ctx.col=11;let paste=e('v');handlers.keydown(paste);assert.ok(paste.prevented);
for(let i=0;i<100&&!ctx.book.sheets[0].cells.get('K2');i++)await new Promise(r=>setTimeout(r,10));
assert.equal(ctx.book.sheets[0].calc.get('K2'),123.9);assert.equal(ctx.book.formatXfs[E.styleIndex(ctx.book.sheets[0],2,11)],'#,##0.00');
assert.equal(G.sheetGeometry(ctx.book.sheets[0].root,15000,256).cols.sizes[11],212);
assert.equal(ctx.book.sheets[0].cells.get('K3').raw,'=K2+1');
for(let i=0;i<100&&!ctx.richClip;i++)await new Promise(r=>setTimeout(r,5));
ctx.col=12;await ctx.pasteIncoming('clipboard normalized to unrelated plaintext');assert.equal(ctx.book.sheets[0].calc.get('L2'),123.9);assert.equal(G.sheetGeometry(ctx.book.sheets[0].root,15000,256).cols.sizes[12],212);
ctx.richClip=null;ctx.valueClip={book:ctx.book,reason:'Protected source cells can be copied as values only.'};let guarded=e('v');handlers.keydown(guarded);assert.ok(guarded.prevented);assert.match(notes.at(-1),/Paste values/);
// Formula builder mock: input remains in original target, range is updated, prefix/suffix preserved.
let entry={value:'=SUM(',selectionStart:5,selectionEnd:5,setSelectionRange(a,b){this.selectionStart=a;this.selectionEnd=b}};
let ref=vm.createContext({...C,book:base,draft:true,entry,inline:null,refPick:null,refDrag:null,refClickUntil:0,document:{activeElement:entry},safeFocus(){},setEditing(){},note(){},paintViewport(){},r:21,c:3});
vm.runInContext(src.slice(src.indexOf('function formulaEditor()'),src.indexOf('function cellClick(')),ref);
assert.ok(ref.startReference(3,3));assert.equal(entry.value,'=SUM(C3');assert.ok(ref.startReference(20,3,true));assert.equal(entry.value,'=SUM(C3:C20');assert.equal(ref.r,21);assert.equal(ref.c,3);
entry.value+=')';assert.equal(E.formulaEval(entry.value,()=>1),18);
// Footer must follow pager, not consume worksheet heading space.
assert.ok(html.indexOf('id="book"')<html.indexOf('id="open"'));assert.ok(html.indexOf('id="warningToggle"')>html.indexOf('id="right"'));assert.ok(html.indexOf('id="saveStatus"')>html.indexOf('id="right"'));
for(let id of ['hideAxis','unhideAxis','unhideRows','unhideCols','sample'])assert.ok(html.includes('id="'+id+'"'));
console.log('PASS app-level keyboard copy/paste with failed OS clipboard, whole-column formatting and dimensions, repeat paste, refusal rather than values fallback, formula pick, and compact footer.');
// Actual modelChange preserves logical top-left viewport when a prior column grows.
let geom=G.sheetGeometry(base.sheets[0].root,15000,256),fakeGrid={scrollTop:geom.rows.offsets[49],scrollLeft:geom.cols.offsets[8]+4},rendered=false;
let viewport=vm.createContext({...E,...G,book:base,original:raw,tab:0,r:1,c:1,mode:'cells',anchor:[1,1],geometry:geom,grid:fakeGrid,epoch:0,draft:false,structuralBusy:false,saveTimer:null,saveQueue:Promise.resolve(),dirty:false,richClip:null,valueClip:null,cutClip:null,structureSource:null,document:{hidden:false},clearTimeout,setTimeout,
 currentCheckpoint(){return {position:{top:fakeGrid.scrollTop,left:fakeGrid.scrollLeft}}},updateStructureButtons(){},note(){},recordChange(){},ensureGrid(){viewport.geometry=G.sheetGeometry(viewport.book.sheets[0].root,15000,256)},render(p){rendered=p},focusGrid(){},clipboardNote(){},restoreSaveNote(){},save:async()=>true});
vm.runInContext(src.slice(src.indexOf('async function modelChange('),src.indexOf('function markCut()')),viewport);
assert.ok(await viewport.modelChange('Resize',prev=>E.resizeDimensions(prev,0,'column',[{n:3,px:300}]),{preserveViewport:true}));
assert.equal(G.indexAt(viewport.geometry.cols,fakeGrid.scrollLeft),9);assert.equal(G.indexAt(viewport.geometry.rows,fakeGrid.scrollTop),50);assert.equal(rendered,true);
console.log('PASS actual modelChange retains logical viewport with offscreen active A1.');
