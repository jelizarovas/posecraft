import {posecraftURL} from './helpers/server-url.mjs';
posecraftURL(); // Exit before anything starts when the server variable is unset.
// Studio controls added for authored campfire sharing (Fire-3 review): a recipe's "When it finishes" hold, a
// moveTo's Facing, and a shared object's artwork path and outline. Each edit saves, survives a reload and undoes.
//   POSECRAFT_URL=http://127.0.0.1:<port> node test/share-controls-studio-browser.mjs
import assert from 'node:assert/strict';
import {chromium} from '@playwright/test';

const base=posecraftURL();
const key='posecraft.studio.v2.demo.game-of-catch';
const browser=await chromium.launch({headless:true,...(process.platform==='win32'?{channel:'msedge'}:{})});
const page=await browser.newPage({viewport:{width:1440,height:950}}),errors=[];
page.on('pageerror',e=>errors.push(e.message));page.setDefaultTimeout(15000);
const saved=()=>page.evaluate(k=>JSON.parse(localStorage.getItem(k)),key);
const change=async(sel,v)=>{const el=page.locator(sel);await el.fill(String(v));await el.dispatchEvent('change');};
const undo=()=>page.locator('#undo').click();
const behaviors=async name=>{await page.locator('#scene-workspace').click();await page.locator('#scene-behaviors').click();await page.locator(`[data-behavior-page="${name}"]`).click();};
const objects=async()=>{await page.locator('#scene-workspace').click();await page.locator('#scene-objects').click();await page.locator('#object-select').selectOption('ball');};
try{
 await page.goto(base+'/?demo=game-of-catch');await page.locator('#scene-workspace').click();
 // Removing the catch game saves the document (and keeps the ball still for the artwork check).
 await page.locator('#scene-objects').click();await page.locator('#object-game-remove').click();
 // A recipe for pip, a handler that walks pip, and a walk profile; graph-commands is not declared yet.
 await page.evaluate(k=>{const d=JSON.parse(localStorage.getItem(k));d.behaviorGraph={seed:1,variables:{},initial:'idle',states:{idle:{actions:[]}},edges:[],handlers:[{event:'go',actions:[{type:'moveTo',actor:'pip',target:{type:'point',x:200,y:300}}]}],activities:{wave:{actor:'pip',variants:[{id:'once',clip:'wave',weight:1,speed:{min:1,max:1}}],success:{base:1,modifiers:[]},onStart:[],onSuccess:[],onFailure:[]}}};
  d.locomotion=[{actor:'pip',mode:'planar',speed:100}];d.requiredFeatures=[...new Set([...d.requiredFeatures,'behavior-graphs','action-variations','graph-locomotion'])];localStorage.setItem(k,JSON.stringify(d));},key);
 await page.reload();

 // Recipe hold: declares graph-commands with it, undoes, and reopens.
 await behaviors('actions');await page.locator('#recipe-selected').selectOption('wave');
 await page.locator('#recipe-hold').selectOption('hold');let d=await saved();assert.equal(d.behaviorGraph.activities.wave.hold,true);assert.ok(d.requiredFeatures.includes('graph-commands'),'hold declares graph-commands');
 await undo();assert.equal((await saved()).behaviorGraph.activities.wave.hold,undefined,'undo removes hold');
 await page.locator('#recipe-hold').selectOption('hold');await page.reload();await behaviors('actions');await page.locator('#recipe-selected').selectOption('wave');
 assert.equal(await page.locator('#recipe-hold').inputValue(),'hold','hold reopens');assert.equal((await saved()).behaviorGraph.activities.wave.hold,true);
 await page.locator('#recipe-hold').selectOption('release');assert.equal((await saved()).behaviorGraph.activities.wave.hold,undefined);

 // moveTo facing.
 await behaviors('events');assert.equal(await page.locator('#action-face-0').inputValue(),'heading');
 await page.locator('#action-face-0').selectOption('keep');assert.equal((await saved()).behaviorGraph.handlers[0].actions[0].face,'keep');
 await undo();assert.equal((await saved()).behaviorGraph.handlers[0].actions[0].face,undefined,'undo restores heading');
 await page.locator('#action-face-0').selectOption('keep');await page.reload();await behaviors('events');
 assert.equal(await page.locator('#action-face-0').inputValue(),'keep','facing reopens');

 // Object artwork path and outline.
 await objects();const path='M-8 -10Q0 -14 8 -10L8 10Q0 14 -8 10Z';
 await change('#object-path',path);assert.equal((await saved()).objects[0].path,path);
 await change('#object-stroke','#123456');assert.equal((await saved()).objects[0].stroke,'#123456');
 await page.waitForFunction(()=>!!document.querySelector('[data-object="ball"] path'));
 await undo();assert.notEqual((await saved()).objects[0].stroke,'#123456','undo restores the outline');
 for(const bad of ['L4 4','<script>']){await change('#object-path',bad);assert.equal((await saved()).objects[0].path,path,'rejected: '+bad);}
 await page.reload();await objects();assert.equal(await page.locator('#object-path').inputValue(),path,'path reopens');
 await change('#object-path','   ');assert.equal((await saved()).objects[0].path,undefined,'a blank path removes the artwork');
 await undo();assert.equal((await saved()).objects[0].path,path,'undo restores the artwork');
 assert.deepEqual(errors,[]);
 console.log(JSON.stringify({passed:true,checks:['recipe-hold edit/undo/reopen + graph-commands','action-face edit/undo/reopen','object-path/stroke edit/undo/reopen/reject/clear']}));
}finally{await browser.close();}
