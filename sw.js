// P2.9 -- verified, release-specific static app cache. No workbook access.
const CACHE='ssmax-phase2-v9';
const HASHES={
 "./": "c97ea9d9f385eeffd1757245c846eee301f16255baed07973bb4837134f3a6ad",
 "index.html": "c97ea9d9f385eeffd1757245c846eee301f16255baed07973bb4837134f3a6ad",
 "style.css": "9fbeff38f54659a1d6463fc78f286c705dce2520a54575518dd3ef0514a6cc85",
 "boot.js": "6fa315ffbf49ce555d442b3aee250f56a8cc635df435c7c74e082fbe289d85b3",
 "app.js": "1484735a8558be5a317670c5ff55b7cd1ef87fe1ab2bf559ce2646fca0b8fa9e",
 "engine.js": "8f5b2b82fb7cf9de95c92a70e9b6393b613b3ef5f3add54aa71cf0c5bee47920",
 "clipboard.js": "c984ec59cff50e7088f297c768e6978c579ac0a4d784dd571b051b812d0cb982",
 "formats.js": "d7ae4a38e9d6943ed74204bc7c03930830f8d945daff955eb1007f31cc6a0561",
 "grid-view.js": "d4868c4566a122d5394d7a61ad6ddbaeb1334b40aa45742326df222fc9ffba8c",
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
 if(event.data?.type!=='CHECK_OFFLINE_P29'||!event.ports?.[0])return;
 event.waitUntil(checkAll().then(r=>event.ports[0].postMessage(r)).catch(()=>event.ports[0].postMessage({complete:false,count:0,total:URLS.size})));
});
