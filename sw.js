// P2.4a -- verified, release-specific static app cache. No workbook access.
const CACHE='ssmax-phase2-v4a';
const HASHES={
 "./": "b982479b55164ec1ae509ac09dc35f7c471aabe8223b11f56a05ff73d3a7c5a1",
 "index.html": "b982479b55164ec1ae509ac09dc35f7c471aabe8223b11f56a05ff73d3a7c5a1",
 "style.css": "b829853176748cb99762f7dd5f58715f282f858bdf5c43e9e1e1ed52af1f25b2",
 "boot.js": "6fa315ffbf49ce555d442b3aee250f56a8cc635df435c7c74e082fbe289d85b3",
 "app.js": "701df80b8b92bcddd7f088792b8f92579528f8ea0e4a85d3959315ff4adc4d17",
 "engine.js": "3ef5786358f58b1e515ae6c8774d7ce2afa8145af4ce9899266077e7a6c06c13",
 "clipboard.js": "f05bc6b6ab9d1004bf7ea8e19a65e541228b920aa41769dd2bcc54651a12a4ae",
 "formats.js": "d7ae4a38e9d6943ed74204bc7c03930830f8d945daff955eb1007f31cc6a0561",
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
 if(event.data?.type!=='CHECK_OFFLINE_P24A'||!event.ports?.[0])return;
 event.waitUntil(checkAll().then(r=>event.ports[0].postMessage(r)).catch(()=>event.ports[0].postMessage({complete:false,count:0,total:URLS.size})));
});
