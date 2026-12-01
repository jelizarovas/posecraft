import {posecraftURL} from './helpers/server-url.mjs';
posecraftURL(); // Exit before anything starts when the server variable is unset.
// Studio handler conditions on a scene graph that holds roles but no variables (Fire-2 review):
// "Add condition" starts a role condition, a second handler for the same event starts conditioned,
// and removing a role that a handler condition names is refused with that handler listed.
//   POSECRAFT_URL=http://127.0.0.1:<port> node test/kernel-conditions-studio-browser.mjs
import assert from 'node:assert/strict';
import {chromium} from '@playwright/test';

const base=posecraftURL();
const key='posecraft.studio.v2.demo.game-of-catch';
const browser=await chromium.launch({headless:true,...(process.platform==='win32'?{channel:'msedge'}:{})});
const page=await browser.newPage({viewport:{width:1440,height:950}}),errors=[];
page.on('pageerror',e=>errors.push(e.message));page.setDefaultTimeout(15000);
const saved=()=>page.evaluate(k=>JSON.parse(localStorage.getItem(k)),key);
const change=async(sel,v)=>{const el=page.locator(sel);await el.fill(String(v));await el.dispatchEvent('change');};
const tab=async name=>{await page.locator(`[data-behavior-page="${name}"]`).click();};
const open=async()=>{await page.reload();await page.locator('#scene-workspace').click();await page.locator('#scene-behaviors').click();await tab('events');};
try{
 await page.goto(base+'/?demo=game-of-catch');
 await page.locator('#scene-workspace').click();
 await page.locator('#scene-objects').click();
 await page.locator('#object-game-remove').click();
 // A role-only scene graph: one role, no variables, one handler.
 await page.evaluate(k=>{const d=JSON.parse(localStorage.getItem(k));d.behaviorGraph={seed:3,variables:{},roles:{leader:{candidates:['pip','fern']}},initial:'idle',states:{idle:{actions:[]}},edges:[],handlers:[{event:'ping',actions:[]}]};d.requiredFeatures=[...new Set([...(d.requiredFeatures||[]),'behavior-graphs','graph-roles','graph-conditions'])];localStorage.setItem(k,JSON.stringify(d));},key);
 await open();
 await page.locator('#handler-when-add').click();
 assert.deepEqual((await saved()).behaviorGraph.handlers[0].when,{role:'leader',op:'eq',value:null},'Add condition starts a role condition');
 await page.locator('#handler-when-val-0').selectOption('pip');
 assert.deepEqual((await saved()).behaviorGraph.handlers[0].when,{role:'leader',op:'eq',value:'pip'});
 // The first handler is now conditioned, so a plain 'ping' handler is distinct; a further 'ping' handler starts
 // with a condition so it differs from both, and one more identical add is refused.
 const add=async()=>{await change('#handler-new-name','ping');await page.locator('#handler-add').click();};
 await add();await add();
 const handlers=(await saved()).behaviorGraph.handlers;
 assert.equal(handlers.length,3);assert.ok(handlers.every(h=>h.event==='ping'));assert.equal(handlers[1].when,undefined);assert.deepEqual(handlers[2].when,{role:'leader',op:'eq',value:null});
 await add();assert.equal((await saved()).behaviorGraph.handlers.length,3,'an indistinguishable handler is refused');
 await page.waitForFunction(()=>document.querySelector('#toast')?.textContent.includes('already has a handler with that filter'));
 // Removing the role is refused and names the handlers whose conditions use it.
 await tab('roles');
 await page.locator('#role-remove').click();
 await page.waitForFunction(()=>/Remove role references first: .*handler ping/.test(document.querySelector('#toast')?.textContent||''));
 assert.ok((await saved()).behaviorGraph.roles.leader,'the role stays');
 assert.deepEqual(errors,[]);
 console.log(JSON.stringify({passed:true,checks:['role-only add condition','second conditioned handler','role delete names handler condition']}));
}finally{await browser.close();}
