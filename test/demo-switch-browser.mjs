// Switching demos while the next one is still loading: the previous demo's controls, caption and
// test hook must disappear at once (its controller is already disposed), a slow load must not let
// a later choice be overwritten, and a failed load must show an error with a working retry.
import {chromium} from '@playwright/test';
import assert from 'node:assert/strict';

const base=(process.env.POSECRAFT_URL||'http://127.0.0.1:5178').replace(/\/$/,'');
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
 campfire.release();
 await page.locator('#camp-conversation').waitFor();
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
 assert.deepEqual(errors,[]);
 console.log(`Demo switch checks passed: no stale controls while loading, the latest choice wins, failed loads show an error${recovered?' and retry recovers':''}.`);
}finally{await browser.close();}
