'use strict';
(async()=>{
 const warning=document.getElementById('warning'), status=document.getElementById('offline');
 try{
  if(!globalThis.sax)throw Error('Local XML parser did not load.');
  const app=await import('./app.js');
  await app.ready;
  for(const id of ['open','sample','blank'])document.getElementById(id).disabled=false;
 }catch(e){
  warning.hidden=false;warning.textContent='Application startup failed: '+(e?.message||String(e))+'\nPlease report this message; no workbook was opened.';
  warning.dataset.severity='critical';
  const button=document.getElementById('warningToggle');
  button.dataset.severity='critical';button.textContent='Hide messages · Error';button.setAttribute('aria-expanded','true');
  button.onclick=()=>{warning.hidden=!warning.hidden;button.textContent=(warning.hidden?'Messages':'Hide messages')+' · Error';button.setAttribute('aria-expanded',String(!warning.hidden))};
  status.textContent='Application startup failed';
 }
})();
