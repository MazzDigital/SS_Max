const CACHE='ssmax-phase2-v4';const ASSETS=['./','index.html','style.css','boot.js','app.js','engine.js','clipboard.js','formats.js','vendor/sax.js','manifest.webmanifest','icon.png','fixtures/Sample.xlsx','fixtures/Blank.xlsx'];
self.addEventListener('install',e=>e.waitUntil(caches.open(CACHE).then(c=>c.addAll(ASSETS))));
self.addEventListener('activate',e=>e.waitUntil(self.clients.claim()));
self.addEventListener('fetch',e=>{let u=new URL(e.request.url);if(e.request.method!=='GET'||u.origin!==self.location.origin)return;let known=ASSETS.some(path=>new URL(path,self.registration.scope).href===u.href);if(!known)return;e.respondWith(caches.open(CACHE).then(c=>c.match(e.request)).then(r=>r||new Response('Offline asset unavailable',{status:503})))});
