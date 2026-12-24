import assert from 'node:assert/strict';import fs from 'node:fs/promises';import {createRequire} from 'node:module';
globalThis.sax=createRequire(import.meta.url)('../vendor/sax.js');
const E=await import('../engine.js'),C=await import('../clipboard.js');
const bytes=await fs.readFile(new URL('../fixtures/Sample.xlsx',import.meta.url));
let b=await E.openBook(bytes),base=bytes;const pos={tab:0,r:1,c:1,mode:'cells',anchor:[1,1]},H=new E.EditHistory(),snap=()=>E.checkpoint(b,base,pos),v=(s,a)=>b.sheets[s].calc.get(a),raw=(s,a)=>b.sheets[s].cells.get(a)?.raw;
async function traverse(redo=false){const t=H.peek(redo);assert.ok(t);let now=snap();b=await E.restoreCheckpoint(t);base=t.original;H.complete(redo,now)}
let before=snap();E.edit(b,0,'C2',500,false);H.record(before);assert.equal(v(0,'C2'),500);await traverse();assert.equal(v(0,'C2'),275);await traverse(true);assert.equal(v(0,'C2'),500);
before=snap();let n=E.clearRange(b,0,{r1:2,r2:3,c1:3,c2:3});assert.equal(n,2);H.record(before);assert.equal(v(0,'C2'),null);await traverse();assert.equal(v(0,'C2'),500);assert.equal(v(0,'C3'),200);
let clip=C.captureCells(b,1,{r1:2,r2:3,c1:1,c2:1}),dateStyle=E.styleIndex(b.sheets[1],2,1);before=snap();C.pasteCells(b,1,2,7,clip,15000,256);H.record(before);
assert.equal(E.styleIndex(b.sheets[1],2,7),dateStyle);assert.equal(v(1,'G2'),v(1,'A2'));await traverse();assert.equal(v(1,'G2'),null);await traverse(true);assert.equal(E.styleIndex(b.sheets[1],2,7),dateStyle);
const formattedRound=await E.openBook(E.exportBook(b));assert.equal(E.styleIndex(formattedRound.sheets[1],2,7),dateStyle);
let formulas=C.captureCells(b,0,{r1:2,r2:3,c1:4,c2:4});before=snap();C.pasteCells(b,0,2,5,formulas,15000,256);H.record(before);assert.equal(raw(0,'E2'),'=C2-D2');assert.equal(E.styleIndex(b.sheets[0],2,5),E.styleIndex(b.sheets[0],2,4));
let cross=C.captureCells(b,0,{r1:2,r2:2,c1:4,c2:4});C.pasteCells(b,1,2,4,cross,15000,256);assert.equal(raw(1,'D2'),'=B2-C2');
let checkpoint=E.checkpoint(b,base,pos);let restored=await E.restoreCheckpoint(checkpoint);assert.equal(E.styleIndex(restored.sheets[1],2,7),dateStyle);
before=snap();let result=await E.structuralEdit(b,0,{axis:'row',kind:'copy',at:4,count:1,source:2});H.record(before);b=result.book;base=result.bytes;assert.equal(v(0,'C4'),500);assert.equal(raw(0,'D4'),'=B4-C4');assert.equal(v(0,'D5'),1500);await traverse();assert.equal(v(0,'C4'),700);await traverse(true);assert.equal(v(0,'C4'),500);
let moved=await E.structuralEdit(b,0,{axis:'row',kind:'move',at:2,count:1,source:4});assert.equal(vFrom(moved.book,0,'C2'),500);
function vFrom(b,s,a){return b.sheets[s].calc.get(a)}
before=snap();E.edit(b,0,'A9','new',false);H.record(before);await traverse();assert.ok(H.peek(true));H.record(snap());assert.equal(H.peek(true),undefined);
let output=E.exportBook(b);await fs.writeFile(new URL('../fixtures/p28-roundtrip.xlsx',import.meta.url),output);
console.log('PASS edit/clear undo and redo, styled dates, formula translation, cross-tab copy, checkpoint style restoration, row copy/move, structural undo/redo, redo invalidation.');
let sample=await E.openBook(bytes),clip2=C.captureCells(sample,0,{r1:1,r2:2,c1:4,c2:4});
assert.throws(()=>C.pasteCells(sample,0,1,1,clip2,15000,256),/invalid reference/i);assert.equal(sample.sheets[0].cells.get('A1').raw,'Category');
let h=new E.EditHistory(2);for(let i=0;i<4;i++)h.record(E.checkpoint(sample,bytes,pos));assert.equal(h.undo.length,2);
console.log('PASS out-of-grid formula translation atomic refusal and bounded history.');
