// v1.0 RC3a -- verified, release-specific static app cache. No workbook access.
const CACHE='ssmax-v1-rc3a';
const HASHES={
 "./": "7f830c9afbedcb2ddc11d14aef4049d647dba3a748486c9616a9ca839a78f915",
 "index.html": "7f830c9afbedcb2ddc11d14aef4049d647dba3a748486c9616a9ca839a78f915",
 "style.css": "3e107b2718ab64cfcc378a31dc7d1e61b6e195647ce13cc5f5f8538a8d822a41",
 "boot.js": "190ceda4c52b605d2aa99ac59c9ff62086977f20ad66406124870fc733852a8a",
 "app.js": "2e7f3757b4ed8f9991141ac5346232dc9e965011cf43d797997deea5d009ff68",
 "engine.js": "8c694615c157916bd97202a2d3884d2fef37c5e218eb5c6d4df54f207a79ba1a",
 "clipboard.js": "687ed7d95bcc014377e59e252e7ec84090fd4a7b08a8b159af9959d8af27ea63",
 "formats.js": "4b25c3360c6b88fb68317d9f76f94297b7c04f47c841fb5aa6cc0912af5b1718",
 "grid-view.js": "aa2739b1c68c86855b19f66b5f26d33d4b486983457abfba2abf82ab21b89a70",
 "vendor/sax.js": "1cdc1270d987cb0f6ee66dd8efb01c50511aa14d17b6163bbbffb21df8cf1c06",
 "manifest.webmanifest": "2c02761c5964266cc6f19d865d319f505fec657beee0b51c8f1522e07a84e164",
 "icon.png": "fe3c0cee3483c2debde8c04506c44775e0a89c83e42800a672601bc8f543c69c",
 "fixtures/Sample.xlsx": "a95615b277c6b4b00f51334114fd65c4627ec2f58e4a256fd1fc6d4fc4b7ae4e",
 "fixtures/Blank.xlsx": "631535b278b92078abe09bcf5495d415face8cc7681be471671a3f5f16567a18"
};
const SCOPE=self.registration.scope;
const URLS=new Map(Object.entries(HASHES).map(([p,h])=>[new URL(p,SCOPE).href,h]));
const inFlight=new Map();
async function verifiedNetwork(url){
 const response=await fetch(url,{cache:'reload',credentials:'same-origin',redirect:'error'});
 if(!response.ok||response.type==='opaque')throw Error('Asset download failed');
 const bytes=await response.clone().arrayBuffer();
 const digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),x=>x.toString(16).padStart(2,'0')).join('');
 if(digest!==URLS.get(url))throw Error('Incorrect release asset');
 return response;
}
async function ensure(url){
 if(inFlight.has(url))return (await inFlight.get(url)).clone();
 const task=(async()=>{
  const cache=await caches.open(CACHE);
  const existing=await cache.match(url);
  if(existing)return existing;
  const response=await verifiedNetwork(url);
  await cache.put(url,response.clone());
  return response;
 })();
 inFlight.set(url,task);
 try{return (await task).clone()}finally{inFlight.delete(url)}
}
async function checkAll(){
 const checks=await Promise.allSettled([...URLS.keys()].map(ensure));
 const count=checks.filter(x=>x.status==='fulfilled').length;
 return {complete:count===URLS.size,count,total:URLS.size};
}
self.addEventListener('install',event=>event.waitUntil((async()=>{
 const report=await checkAll();if(!report.complete)throw Error('Release assets incomplete');
})()));
// Do not skip waiting: old pages may still be using the previous release.
self.addEventListener('activate',e=>e.waitUntil(self.clients.claim()));
self.addEventListener('fetch',event=>{
 const req=event.request,url=req.url;
 if(req.method!=='GET'||!URLS.has(url))return;
 event.respondWith(ensure(url).catch(()=>new Response('SS_Max application files unavailable. Connect to Wi-Fi, close and reopen the app. Do not clear website data.',{status:503,headers:{'Content-Type':'text/plain; charset=utf-8','Cache-Control':'no-store'}})));
});
self.addEventListener('message',event=>{
 if(event.data?.type!=='CHECK_OFFLINE_RC3A'||!event.ports?.[0])return;
 event.waitUntil(checkAll().then(r=>event.ports[0].postMessage(r)).catch(()=>event.ports[0].postMessage({complete:false,count:0,total:URLS.size})));
});
