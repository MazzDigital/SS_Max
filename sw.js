// P2.10 -- verified, release-specific static app cache. No workbook access.
const CACHE='ssmax-phase2-v10';
const HASHES={
 "./": "9072f14bd99af59ce2ba293c9894bfb77c492e90caf12103ea21b3160b18be40",
 "index.html": "9072f14bd99af59ce2ba293c9894bfb77c492e90caf12103ea21b3160b18be40",
 "style.css": "35972cdafe7b2091e35d75de3c90b0baba8dbe82a55fd1708409d250f4e20b91",
 "boot.js": "6fa315ffbf49ce555d442b3aee250f56a8cc635df435c7c74e082fbe289d85b3",
 "app.js": "0cd384b624b5ff5a02ded6108398fa71d0fb843f2811d53c41d436c3d74e119b",
 "engine.js": "681301a3c86fd23eb5f9de2f0dd29af7b699b8263d9b37ea55411a0506e89a61",
 "clipboard.js": "851690192c0147a1a4f3150094fbdb82bc8db8f8bbba6af076a1e40a9b7a93a1",
 "formats.js": "d7ae4a38e9d6943ed74204bc7c03930830f8d945daff955eb1007f31cc6a0561",
 "grid-view.js": "e0c5486636083108252d7a57f7b2158387bbed0ccde2922b512b07ccea617a6c",
 "vendor/sax.js": "1cdc1270d987cb0f6ee66dd8efb01c50511aa14d17b6163bbbffb21df8cf1c06",
 "manifest.webmanifest": "72b4c8dec0b47f2f278180be0dabb72bd1c8f84cc2e738ac41b5b4ea287340d8",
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
 if(event.data?.type!=='CHECK_OFFLINE_P210'||!event.ports?.[0])return;
 event.waitUntil(checkAll().then(r=>event.ports[0].postMessage(r)).catch(()=>event.ports[0].postMessage({complete:false,count:0,total:URLS.size})));
});
