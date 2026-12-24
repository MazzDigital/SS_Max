// Desktop Chromium with iPad-sized touch viewport; not a real iPadOS test.
import {createRequire} from 'node:module';
import assert from 'node:assert/strict';
const require=createRequire(process.env.CODEX_PRIMARY_RUNTIME_NODE_MODULES+'/playwright/package.json');
const {chromium}=require('playwright');
const browser=await chromium.launch({executablePath:'/usr/bin/chromium',headless:true,args:['--no-sandbox']});
try{
 const context=await browser.newContext({viewport:{width:1180,height:820},hasTouch:true});
 const p=await context.newPage();const errors=[];p.on('pageerror',e=>errors.push(e.message));
 await p.goto('http://127.0.0.1:8781/');await p.locator('#sample').click();
 await p.locator('[data-cell=C2]').waitFor();
 const fg=await p.locator('[data-cell=A1]').evaluate(el=>getComputedStyle(el).fontWeight);assert.equal(fg,'700');
 await p.locator('[data-cell=C2]').click();await p.keyboard.type('300');await p.keyboard.press('Enter');assert.match(await p.locator('[data-cell=C2]').textContent(),/300/);
 await p.waitForTimeout(700);await p.locator('[data-cell=C2]').click();await p.locator('[data-cell=C2]').click();await p.locator('.in-cell-editor').waitFor();
 await p.keyboard.type('350');await p.keyboard.press('Tab');assert.match(await p.locator('[data-cell=C2]').textContent(),/350/);
 assert.equal(await p.locator('#address').inputValue(),'D2');
 await p.evaluate(()=>{window.dispatchEvent(new Event('pageshow'))});
 await p.locator('[data-cell=C2]').click();await p.locator('[data-cell=C2]').click();await p.locator('.in-cell-editor').waitFor();
 await p.keyboard.type('400');await p.keyboard.press('Enter');assert.match(await p.locator('[data-cell=C2]').textContent(),/400/);
 await p.locator('#address').fill('T40');await p.locator('#address').press('Enter');await p.locator('[data-cell=T40]').waitFor();
 assert.ok(await p.locator('#grid').evaluate(g=>g.scrollLeft>0&&g.scrollTop>0));
 p.on('dialog',d=>d.accept());await p.locator('#file').setInputFiles(new URL('../fixtures/Stress.xlsx',import.meta.url).pathname);await p.locator('#meta').filter({hasText:'10 worksheets'}).waitFor();
 await p.locator('#address').fill('A1000');await p.locator('#address').press('Enter');await p.locator('[data-cell=A1000]').waitFor();
 assert.ok(await p.locator('#grid').evaluate(g=>g.scrollTop>10000));
 await p.locator('#grid').evaluate(g=>{g.scrollTop+=600;g.scrollLeft=500});await p.waitForTimeout(200);
 assert.ok(await p.locator('[data-cell]').count()<3000);
 await p.locator('#address').fill('C2');await p.locator('#address').press('Enter');await p.locator('[data-cell=C2]').waitFor();
 await p.locator('#save').click();await p.locator('#saveStatus').filter({hasText:'Saved locally'}).waitFor();
 await p.reload();await p.locator('#saveStatus').filter({hasText:'Restored local save'}).waitFor();
 await p.locator('#offline').filter({hasText:'Offline files verified (14/14)'}).waitFor();
 await context.setOffline(true);await p.reload();await p.locator('#saveStatus').filter({hasText:'Restored local save'}).waitFor();await p.locator('#offline').filter({hasText:'Offline files verified (14/14)'}).waitFor();
 assert.deepEqual(errors,[]);
 console.log('PASS desktop browser: formatted style, typing, double-tap-equivalent, Tab, explicit edit after simulated resume, scroll/jump, stress viewport, local save/reload and offline readiness.');
}finally{await browser.close()}
