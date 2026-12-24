import assert from 'node:assert/strict';
import vm from 'node:vm';
import fs from 'node:fs';
import {webcrypto} from 'node:crypto';
const scope='https://example.test/SS_Max/';
let listeners={},storage=new Map(),online=true,wrong=false,fetchCount=0;
const cache={match:async u=>storage.get(u)?.clone(),put:async(u,r)=>storage.set(u,r.clone())};
const self={registration:{scope},clients:{claim:async()=>{}},addEventListener:(n,fn)=>listeners[n]=fn};
const context=vm.createContext({self,URL,Response,Request,crypto:webcrypto,caches:{open:async()=>cache},fetch:async u=>{
 fetchCount++;if(!online)throw Error('Offline');const path=new URL(u).pathname.slice('/SS_Max/'.length)||'index.html';return new Response(wrong?'incorrect version':fs.readFileSync(new URL('../'+path,import.meta.url)));
}});
vm.runInContext(fs.readFileSync(new URL('../sw.js',import.meta.url),'utf8'),context);
async function install(){let p;listeners.install({waitUntil:x=>p=x});await p}
async function get(path){let p;listeners.fetch({request:new Request(scope+path),respondWith:x=>p=x});return p&&await p}
async function report(){let p,out;listeners.message({data:{type:'CHECK_OFFLINE_RC1'},ports:[{postMessage:x=>out=x}],waitUntil:x=>p=x});await p;return out}
await install();assert.equal(storage.size,14);
online=false;let n=fetchCount;assert.equal((await get('')).status,200);assert.equal(fetchCount,n);assert.equal((await report()).complete,true);
storage.delete(scope);assert.equal((await get('')).status,503);assert.equal((await report()).complete,false);
online=true;assert.equal((await get('')).status,200);assert.equal((await report()).complete,true);
storage.delete(scope+'app.js');wrong=true;assert.equal((await get('app.js')).status,503);assert.equal(storage.has(scope+'app.js'),false);
wrong=false;assert.equal((await get('app.js')).status,200);assert.equal((await report()).count,14);
assert.equal(await get('private.xlsx'),undefined);
console.log('PASS install, offline cache hit, missing asset offline failure, online repair, incomplete-cache report, wrong-release rejection and private URL exclusion.');
