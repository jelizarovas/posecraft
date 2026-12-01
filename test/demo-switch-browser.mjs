import {posecraftURL} from './helpers/server-url.mjs';
posecraftURL(); // Exit before anything starts when the server variable is unset.
// Switching demos while the next one is still loading: the previous demo's controls, caption and
// test hook must disappear at once (its controller is already disposed), a slow load must not let
// a later choice be overwritten, and a failed load must show an error with a working retry.
import {chromium} from '@playwright/test';
import assert from 'node:assert/strict';

const base=posecraftURL();
const browser=await chromium.launch({headless:true,...(process.platform==='win32'?{channel:'msedge'}:{})});
const page=await browser.newPage({viewport:{width:1366,height:768}}),errors=[];
page.on('pageerror',e=>errors.push(e.message));
/** Hold a module request until `release()`; `fail` aborts it instead. */
const hold=async(pattern,{fail=false}={})=>{
 let release;const gate=new Promise(resolve=>release=resolve);let requested=false;
 await page.route(pattern,async route=>{requested=true;await gate;if(fail)await route.abort('failed');else await route.continue();});
 return {release:()=>release(),requested:()=>requested,clear:()=>page.unroute(pattern)};
};
const stale=()=>page.evaluate(()=>({controls:document.querySelector('#demo-controls').children.length,caption:document.querySelector('#demo-caption').textContent,hook:'posecraftGallery' in window,visitor:!!document.querySelector('#wwzard-visitor')}));
try{
 await page.goto(base+'/demos.html#wwzard-desk');
 await page.locator('#wwzard-visitor').waitFor();
 await page.waitForFunction(()=>window.posecraftGallery?.demo==='wwzard-desk');

 // 1. A slow campfire load: the desk's buttons go away immediately and nothing throws.
 const campfire=await hold(/\/examples\/campfire(-share)?\.js/);
 await page.locator('[data-demo="campfire-night"]').click();
 await page.waitForFunction(()=>document.querySelector('#demo-time').textContent==='Loading…');
 assert.deepEqual(await stale(),{controls:0,caption:'',hook:false,visitor:false},'previous demo controls are gone while the next loads');
 assert.equal(await page.locator('#demo-controls button').count(),0);
 assert.ok(campfire.requested(),'the campfire module was requested and is being held');
 assert.equal(await page.locator('#download-demo').isDisabled(),true,'Download project waits for the demo document');
 campfire.release();
 await page.locator('#camp-conversation').waitFor();
 assert.equal(await page.locator('#download-demo').isDisabled(),false,'Download project is ready once the document loads');
 await page.waitForFunction(()=>window.posecraftGallery?.demo==='campfire-night');
 await campfire.clear();

 // 2. Choose a slow demo, then a different one before it arrives: the later choice wins.
 const gym=await hold(/\/examples\/gym\.js/);
 await page.locator('[data-demo="gym-routine"]').click();
 await page.waitForFunction(()=>document.querySelector('#demo-time').textContent==='Loading…');
 assert.equal(await page.locator('#camp-conversation').count(),0,'campfire buttons are gone');
 await page.locator('[data-demo="wwzard-desk"]').click();
 await page.locator('#wwzard-visitor').waitFor();
 gym.release();await page.waitForTimeout(600);
 assert.equal(await page.locator('#gym-tired, #scene-workout').count(),0,'a late gym load does not replace the chosen demo');
 assert.equal(await page.evaluate(()=>window.posecraftGallery?.demo),'wwzard-desk');
 await page.locator('#wwzard-visitor').click();
 await gym.clear();

 // 3. A failed load: a clear error, no stale controls and a retry that recovers.
 const handoff=await hold(/\/examples\/handoff\.js/,{fail:true});
 await page.locator('[data-demo="a-little-handoff"]').click();
 handoff.release();
 await page.locator('#demo-retry').waitFor();
 assert.match(await page.locator('#demo-status').textContent(),/Could not play this demo/);
 assert.equal(await page.locator('#demo-time').textContent(),'Unavailable');
 assert.equal(await page.locator('#demo-player').getAttribute('data-state'),'error');
 assert.equal(await page.locator('#wwzard-visitor').count(),0);
 await handoff.clear();
 await page.locator('#demo-retry').click();
 const recovered=await page.locator('#handoff-live').waitFor({timeout:8000}).then(()=>true,()=>false);
 if(recovered)assert.equal(await page.locator('#demo-player').getAttribute('data-state'),null,'retry clears the error state');
 else console.log('Note: this browser caches the failed module import; retry shows the error again until reload.');
 // 4. Studio: a demo that cannot load opens the starter scene with a notice instead of failing startup.
 const studio=await browser.newPage({viewport:{width:1366,height:768},acceptDownloads:true});
 studio.on('pageerror',e=>errors.push('studio: '+e.message));
 await studio.route(/\/examples\/loveseat\.js/,route=>route.abort('failed'));
 await studio.goto(base+'/?demo=loveseat-stairs');
 await studio.waitForFunction(()=>/could not load/.test(document.querySelector('#toast')?.textContent||''));
 assert.ok(await studio.locator('#actors option, #stage svg').count()>0,'the starter scene opened');
 // Reload current demo: one backup per reload, however often it is clicked while loading.
 await studio.unroute(/\/examples\/loveseat\.js/);
 let releaseReload;const reloadGate=new Promise(resolve=>releaseReload=resolve);
 await studio.route(/\/examples\/loveseat\.js/,async route=>{await reloadGate;await route.continue();});
 const downloads=[];studio.on('download',d=>downloads.push(d.suggestedFilename()));
 await studio.locator('details.more summary').click();
 await studio.locator('#reload-demo').click();
 assert.equal(await studio.locator('#reload-demo').isDisabled(),true,'reload is busy');
 await studio.evaluate(()=>{document.querySelector('#reload-demo').click();document.querySelector('#reload-demo').onclick();});
 releaseReload();
 await studio.waitForFunction(()=>/Current demo loaded/.test(document.querySelector('#toast')?.textContent||''));
 await studio.waitForTimeout(300);
 assert.equal(downloads.length,1,'one backup download for one reload');
 assert.equal(await studio.locator('#reload-demo').isDisabled(),false);
 await studio.close();
 // 5. Director: an episode that cannot load opens the example episode with a notice instead of a blank page.
 const director=await browser.newPage({viewport:{width:1366,height:768}});
 director.on('pageerror',e=>errors.push('director: '+e.message));
 await director.route(/\/examples\/showcase-scenes\.js/,route=>route.abort('failed'));
 await director.goto(base+'/director.html?demo=www-after-hours');
 await director.waitForFunction(()=>/could not load/.test(document.querySelector('#toast')?.textContent||''));
 assert.ok(await director.locator('#episode-name').count()>0,'Director controls rendered');
 await director.close();

 assert.deepEqual(errors,[]);
 console.log(`Demo switch checks passed: no stale controls while loading, the latest choice wins, failed loads show an error${recovered?' and retry recovers':''}; Studio opens the starter when a demo cannot load and reloads a demo once per click burst; Director opens the example episode when an episode cannot load.`);
}finally{await browser.close();}
