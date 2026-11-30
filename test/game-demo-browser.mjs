// Corner shop: behavioural checks of the repair quest and host controls.
// Asserts order and visible outcomes (arrive → inspect → react → dialogue → ack → light → friend → open),
// not exact timings. Reference trace: test/fixtures/choreography/corner-shop-quest.json.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {chromium} from '@playwright/test';
import {assertDocument} from '../src/schema.js';
const base=(process.env.POSECRAFT_URL||'http://127.0.0.1:5230').replace(/\/$/,''),browser=await chromium.launch({headless:true,...(process.platform==='win32'?{channel:'msedge'}:{})});
await fs.mkdir('test-results',{recursive:true});
// Records controller completions plus host-visible state, on scene time.
const record=page=>page.evaluate(()=>{const c=gameDemo.player.controller,log=window.__shop=[],sample=type=>{if(!document.querySelector('#quest')||!window.gameDemo)return;const f=c.frame(),keeper=f.actors.find(a=>a.id==='shopkeeper');log.push({type,t:f.time,quest:document.querySelector('#quest').textContent,dialogue:!document.querySelector('#continue').hidden,light:f.objects.find(o=>o.id==='shop-light').enabled,keeperX:keeper.pose['root.x']||0,keeperState:keeper.state});};window.__shopSample=sample;window.__shopStop?.();const unsubscribe=c.subscribe(e=>{if(/^actor\./.test(e.type))sample([e.type,e.actor,e.command,e.cancelled?'cancelled':''].filter(Boolean).join(':'));});const watch=new MutationObserver(()=>{if(!document.querySelector('#quest'))return;const last=log.at(-1),now={quest:document.querySelector('#quest').textContent,dialogue:!document.querySelector('#continue').hidden};if(!last||last.quest!==now.quest||last.dialogue!==now.dialogue)sample('host');});watch.observe(document.querySelector('#demo-art'),{subtree:true,childList:true,characterData:true});watch.observe(document.querySelector('#demo-controls'),{subtree:true,childList:true,characterData:true,attributes:true,attributeFilter:['hidden']});window.__shopStop=()=>{unsubscribe();watch.disconnect();};sample('start');});
const log=page=>page.evaluate(()=>window.__shop);
const index=(entries,predicate,label)=>{const i=entries.findIndex(predicate);assert.ok(i>=0,label+' never happened: '+JSON.stringify(entries.map(e=>e.type)));return i;};
const keeperX=page=>page.evaluate(()=>gameDemo.player.controller.frame().actors.find(a=>a.id==='shopkeeper').pose['root.x']||0);
const settled=page=>page.waitForFunction(()=>document.querySelector('#cancel').disabled,null,{timeout:30000});
try{
 const page=await browser.newPage({viewport:{width:1280,height:960}}),errors=[];page.on('pageerror',error=>errors.push(error.message));
 await page.goto(base+'/game-demo.html');await page.waitForURL('**/demos.html#corner-shop');
 await page.waitForFunction(()=>window.gameDemo?.player?.controller?.frame()?.actors?.length);
 assert.equal(await page.locator('[data-demo="corner-shop"]').getAttribute('aria-pressed'),'true');
 await settled(page);await record(page);const homeX=await keeperX(page);

 // Quest: repair → arrive and inspect → react → dialogue (host ack) → light → friend → open.
 await page.locator('#sign').click();await page.locator('#continue').waitFor({state:'visible',timeout:30000});
 assert.match(await page.locator('#speech').textContent(),/You fixed it/);
 let q=await log(page);const arrived=index(q,e=>e.type==='actor.command.completed:shopkeeper:move','shopkeeper arrival'),inspected=index(q,(e,i)=>i>arrived&&e.type==='actor.command.completed:shopkeeper:action','inspect after arriving'),dialogue=index(q,e=>e.dialogue,'dialogue');
 assert.ok(inspected<dialogue,'dialogue waits for the inspection and reaction');assert.ok(q.slice(0,dialogue+1).every(e=>!e.light),'the light stays off until the dialogue is acknowledged');
 assert.ok(Math.abs(q[dialogue].keeperX-homeX)>50,'Ona walked to the shop front');assert.equal(q[dialogue].keeperState,'idle','Ona stands still while talking');
 await page.waitForTimeout(600);assert.equal(await page.locator('#continue').isHidden(),false,'dialogue waits for the host acknowledgement');assert.equal(await page.evaluate(()=>gameDemo.player.controller.frame().objects.find(o=>o.id==='shop-light').enabled),false);
 await page.locator('#continue').click();
 await page.waitForFunction(()=>document.querySelector('#quest').textContent==='The shop is open.');
 q=await log(page);const ack=index(q,(e,i)=>i>dialogue&&!e.dialogue,'acknowledgement'),lit=index(q,(e,i)=>i>=ack&&e.light,'light on'),friend=index(q,(e,i)=>i>=lit&&e.type==='actor.command.completed:friend:action','friend reaction'),open=index(q,e=>e.quest==='The shop is open.','quest open');
 assert.ok(ack<=lit&&lit<=friend&&friend<=open,'ack → light → friend → open');assert.ok(q.every(e=>e.quest!=='The shop is open.'||e.light),'the shop never reads open with the light off');
 await page.waitForFunction(()=>gameDemo.player.controller.frame().objects.find(o=>o.id==='shop-light').enabled);
 const questX=await keeperX(page);

 // Save and restore keeps the quest, the light and where Ona stands; interrupted dialogue stays closed.
 await page.locator('#save-game').click();await page.waitForFunction(()=>document.querySelector('#demo-status').textContent.startsWith('Game saved'));
 const saved=await page.evaluate(()=>JSON.parse(localStorage.getItem('posecraft.corner-shop.game-state.v1')));assert.equal(saved.quest.opened,true);
 await page.reload();await page.waitForFunction(()=>window.gameDemo?.player);await page.locator('#restore-game').click();await page.waitForFunction(()=>document.querySelector('#demo-status').textContent.startsWith('Game restored'));
 assert.equal(await page.locator('#quest').textContent(),'The shop is open.');assert.equal(await page.locator('#continue').isHidden(),true);
 assert.equal(await page.evaluate(()=>gameDemo.player.controller.frame().objects.find(o=>o.id==='shop-light').enabled),true);
 assert.ok(Math.abs(await keeperX(page)-questX)<2,'restored Ona stands where she was saved');
 await page.screenshot({path:'test-results/game-demo-complete.png'});
 await page.locator('#shop-lamp').click();await page.waitForFunction(()=>!gameDemo.player.controller.frame().objects.find(o=>o.id==='shop-light').enabled);

 // Cancel stops the sequence: no later arrival, Ona stops moving, nothing waits for dialogue.
 await settled(page);await record(page);await page.locator('#explore').click();await page.waitForFunction(()=>gameDemo.player.controller.frame().actors.find(a=>a.id==='shopkeeper').state==='walk',null,{timeout:10000});await page.locator('#cancel').click();
 assert.equal(await page.locator('#cancel').isDisabled(),true);assert.equal(await page.locator('#continue').isHidden(),true);
 const cancelledAt=(await log(page)).length;await page.waitForTimeout(400);const stopX=await keeperX(page);await page.waitForTimeout(800);
 assert.ok(Math.abs(await keeperX(page)-stopX)<1,'Ona stops when the sequence is cancelled');assert.ok(!(await log(page)).slice(cancelledAt).some(e=>/:move$/.test(e.type)&&e.type.startsWith('actor.command.completed')),'cancelled walk never reports arrival');
 await page.locator('#pet-rusty').click();assert.match(await page.locator('#speech').textContent(),/Rusty has/);
 await page.locator('#cancel').click();

 // Pause freezes scene time; play resumes it.
 await page.locator('#demo-play').click();assert.equal(await page.locator('#demo-time').textContent(),'Paused');
 const paused=await page.evaluate(()=>gameDemo.player.controller.frame().time);await page.waitForTimeout(400);assert.equal(await page.evaluate(()=>gameDemo.player.controller.frame().time),paused,'paused scene time does not advance');
 await page.locator('#demo-play').click();assert.equal(await page.locator('#demo-time').textContent(),'Live illustration');

 // Reduced motion still completes the quest beats up to the dialogue; reset clears it.
 await page.emulateMedia({reducedMotion:'reduce'});await page.locator('#repair').click();await page.locator('#continue').waitFor({state:'visible'});
 await page.locator('#demo-reset').click();assert.equal(await page.locator('#continue').isHidden(),true);
 assert.match(await page.locator('#quest').textContent(),/needs a little help/);
 const downloadPromise=page.waitForEvent('download');await page.locator('#download-demo').click();const download=await downloadPromise;
 const data=assertDocument(JSON.parse(await fs.readFile(await download.path(),'utf8')));assert.equal(data.game.anchors['shop.sign'].prop,'shop');
 assert.match(await page.locator('#edit-demo').getAttribute('href'),/demo=corner-shop/);
 await page.evaluate(()=>window.__shopStop?.());await page.locator('[data-demo="light-and-shade"]').click();assert.equal(await page.evaluate(()=>!!window.gameDemo),false);
 await page.locator('[data-demo="corner-shop"]').click();await page.waitForFunction(()=>window.gameDemo?.player?.controller?.frame()?.actors?.length);
 await page.setViewportSize({width:390,height:844});assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);await page.screenshot({path:'test-results/game-demo-mobile.png'});
 assert.deepEqual(errors,[]);console.log(JSON.stringify({passed:true,gallery:true,questOrder:true,hostDialogue:true,saveRestore:true,cancellation:true,pause:true,reducedMotion:true,portableBindings:true,mobile:true}));
}finally{await browser.close();}
