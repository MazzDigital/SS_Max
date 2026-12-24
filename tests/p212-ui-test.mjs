import fs from 'node:fs';import vm from 'node:vm';import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
globalThis.sax=createRequire(import.meta.url)('../vendor/sax.js');
const E=await import('../engine.js'),G=await import('../grid-view.js'),C=await import('../clipboard.js');
const src=fs.readFileSync(new URL('../app.js',import.meta.url),'utf8');
let book=await E.openBook(fs.readFileSync(new URL('../fixtures/Sample.xlsx',import.meta.url)));
E.edit(book,0,'AA1',100);E.edit(book,0,'AA2',200);E.edit(book,0,'AA3',300);
const editor=(value)=>({value,selectionStart:value.length,selectionEnd:value.length,setSelectionRange(a,b){this.selectionStart=a;this.selectionEnd=b}});
const inline=editor('='),entry=editor('='),document={activeElement:inline};
const geometry=G.sheetGeometry(book.sheets[0].root,15000,256);
let grid={scrollLeft:geometry.cols.offsets[26],scrollTop:0,getBoundingClientRect:()=>({left:0,top:0}),setPointerCapture(){}};
const ref=vm.createContext({...C,...E,...G,book,draft:true,entry,inline,refPick:null,refDrag:null,refClickUntil:0,document,geometry,grid,HEAD:30,GUTTER:56,safeFocus(ed){document.activeElement=ed},setEditing(){},note(){},paintViewport(){},r:5,c:27,Date});
vm.runInContext(src.slice(src.indexOf('function formulaEditor()'),src.indexOf('function cellClick(')),ref);
const point=(rr,cc)=>[56+geometry.cols.offsets[cc-1]-grid.scrollLeft+10,30+geometry.rows.offsets[rr-1]+5];
function pointer(rr,cc,dx=0,dy=0){const [x,y]=point(rr,cc);return {button:0,pointerId:1,clientX:x+dx,clientY:y+dy,target:{closest:()=>({dataset:{cell:E.colName(cc)+rr}})},preventDefault(){},stopPropagation(){}}}
function click(rr,cc){ref.formulaPointerDown(pointer(rr,cc));ref.formulaPointerUp(pointer(rr,cc,1,2))}
function op(key){const e={key,preventDefault(){this.prevented=true},stopPropagation(){}};assert.ok(ref.referenceOperator(e));assert.ok(e.prevented)}
click(1,27);assert.equal(entry.value,'=AA1');assert.equal(inline.value,'=AA1');assert.equal(document.activeElement,inline);assert.equal(inline.selectionStart,4);
op('+');assert.equal(entry.value,'=AA1+');assert.equal(ref.refPick,null);
click(2,27);assert.equal(entry.value,'=AA1+AA2');assert.equal(inline.selectionStart,8);assert.equal(E.formulaEval(entry.value,a=>book.sheets[0].calc.get(a)),300);
assert.equal(ref.r,5);assert.equal(ref.c,27);
op('*');click(3,27);assert.equal(entry.value,'=AA1+AA2*AA3');assert.equal(E.formulaEval(entry.value,a=>book.sheets[0].calc.get(a)),60100);
ref.refPick=null;document.activeElement=entry;entry.value=inline.value='=SUM(';entry.setSelectionRange(5,5);
ref.formulaPointerDown(pointer(1,27));ref.formulaPointerMove(pointer(3,27));ref.formulaPointerUp(pointer(3,27));assert.equal(entry.value,'=SUM(AA1:AA3');assert.equal(document.activeElement,entry);
op(')');assert.equal(entry.value,'=SUM(AA1:AA3)');assert.equal(E.formulaEval(entry.value,a=>book.sheets[0].calc.get(a)),600);
ref.refPick=null;entry.value=inline.value='=';entry.setSelectionRange(1,1);
const closeToBoundary=pointer(1,27,0,geometry.rows.sizes[1]-6);
ref.formulaPointerDown(closeToBoundary);ref.formulaPointerUp({...closeToBoundary,clientY:closeToBoundary.clientY+2});assert.equal(entry.value,'=AA1');
console.log('PASS actual pointer and operator handlers: click/operator/click, continuous expressions, original editor focus and destination, SUM drag, slight pointer movement remains a single cell');
