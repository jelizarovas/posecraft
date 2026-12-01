import {posecraftURL} from './helpers/server-url.mjs';
posecraftURL(); // Exit before anything starts when the server variable is unset.
// Studio actor delete commits every key the removal changes, undo restores the exact document, and a removal
// that would rewrite the remaining actors is refused with a message instead of saving a broken scene.
//   POSECRAFT_URL=http://127.0.0.1:<port> node test/studio-delete-browser.mjs
import assert from 'node:assert/strict';
import {chromium} from '@playwright/test';

const base=posecraftURL();
const browser=await chromium.launch({headless:true,...(process.platform==='win32'?{channel:'msedge'}:{})});
try{
 const page=await browser.newPage({viewport:{width:1440,height:950}}),errors=[];
 page.on('pageerror',e=>errors.push(e.message));page.setDefaultTimeout(20000);
 const saved=demo=>page.evaluate(k=>JSON.parse(localStorage.getItem(k)),'posecraft.studio.v2.demo.'+demo);
 const open=async demo=>{await page.goto(base+'/?demo='+demo);await page.locator('#scene-workspace').waitFor();await page.locator('#scene-workspace').click();};
 const remove=async id=>{await page.locator('#scene-workspace').click();await page.locator(`[data-scene-kind="actor"][data-scene-id="${id}"]`).click();await page.locator('#scene-edit-entity').click();await page.locator('#delete').click();};
 const valid=demo=>page.evaluate(async demo=>{const {validateDocument}=await import('/src/schema.js');return validateDocument(JSON.parse(localStorage.getItem('posecraft.studio.v2.demo.'+demo))).errors||[];},demo);

 // Campfire: deleting camper-3 removes it everywhere it was named (gaze, walks, roles, graphs) and the result validates.
 await open('campfire-night');await page.locator('[data-scene-kind="actor"][data-scene-id="camper-3"]').waitFor();
 // Studio saves a demo on its first edit; the exact document it opened is the demo as loaded.
 const fresh=demo=>page.evaluate(async demo=>{const {loadDemo}=await import('/examples/demo-catalog.js');return loadDemo(demo);},demo),before=await fresh('campfire-night');
 await remove('camper-3');await page.waitForFunction(()=>!JSON.parse(localStorage.getItem('posecraft.studio.v2.demo.campfire-night')).actors.some(a=>a.id==='camper-3'));
 const after=await saved('campfire-night');assert.deepEqual(await valid('campfire-night'),[],'the saved campfire validates');
 for(const key of ['gaze','locomotion'])assert.ok(!JSON.stringify(after[key]??[]).includes('"camper-3"'),key+' no longer names camper-3');
 assert.ok(!after.behaviorGraph.roles.giver.candidates.includes('camper-3'));
 await page.locator('#undo').click();await page.waitForFunction(()=>JSON.parse(localStorage.getItem('posecraft.studio.v2.demo.campfire-night')).actors.some(a=>a.id==='camper-3'));
 const undone=await saved('campfire-night');// The store counts every commit, undo included, in `revision`; everything else is the document as it was.
 assert.ok(undone.revision>before.revision);assert.deepEqual({...undone,revision:before.revision},before,'undo restores the exact document');

 // Wwwzard at work: the sky drives the material lighting weight, so deleting it is refused with a message and nothing changes.
 await open('wwzard-desk');const desk=await fresh('wwzard-desk');
 await remove('sky');await page.locator('#toast:not(.hidden)').waitFor();assert.match(await page.locator('#toast').textContent(),/Cannot remove: "sky" drives the material lighting weight/);
 assert.equal(await saved('wwzard-desk'),null,'a refused delete saves nothing');
 // An actor that nothing else depends on deletes cleanly.
 const free=desk.actors.map(a=>a.id).find(id=>!['sky','wwzard','screen'].includes(id));
 if(free){await remove(free);await page.waitForFunction(id=>!JSON.parse(localStorage.getItem('posecraft.studio.v2.demo.wwzard-desk')).actors.some(a=>a.id===id),free);assert.deepEqual(await valid('wwzard-desk'),[],'the saved desk validates');}
 assert.deepEqual(errors,[]);
 console.log('Studio delete passed: campfire camper-3 removed validly and undone exactly; Wwwzard sky refused with a message'+(free?', '+free+' removed':'')+'.');
}finally{await browser.close();}
