import {posecraftURL} from './helpers/server-url.mjs';
posecraftURL(); // Exit before anything starts when the server variable is unset.
// Character roles in the browser: a one-joint Draw & Rig character opens in Studio as a character, the bottle's
// articulated ship is a prop (in Studio and the gallery) whose role is editable and saved, and Studio selects
// Wwwzard rather than the first actor on the characters layer (the projects scene's shadow).
import {chromium} from '@playwright/test';
import assert from 'node:assert/strict';
const base=posecraftURL();
const browser=await chromium.launch({headless:true,...(process.platform==='win32'?{channel:'msedge'}:{})});
try{
 const context=await browser.newContext({viewport:{width:1280,height:800}}),page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
 const studioReady=()=>page.waitForFunction(()=>document.querySelector('#actors')?.value);
 const saved=key=>page.evaluate(key=>JSON.parse(localStorage.getItem(key)),key);

 // Draw & Rig: one shape, one joint, then Animate in Studio.
 await page.goto(base+'/draw.html');await page.evaluate(()=>localStorage.clear());await page.reload();
 await page.locator('#new').click();await page.locator('[data-shape="ellipse"]').click();await page.locator('#add-joint').click();
 await page.locator('#studio').click();await page.waitForURL('**/?from=draw');await studioReady();
 const drawn=await saved('posecraft.studio.v2.draw');assert.equal(drawn.actors.length,1);
 assert.equal(await page.locator('#actors').inputValue(),drawn.actors[0].id);
 await page.waitForFunction(()=>/^1 character ·/.test(document.querySelector('#status')?.textContent||''));
 console.log('Draw & Rig → Studio:',await page.locator('#status').textContent());
 await page.locator('#scene-workspace').click();await page.locator(`[data-scene-kind="actor"][data-scene-id="${drawn.actors[0].id}"]`).click();
 const tree=await page.evaluate(()=>[...document.querySelectorAll('.scene-tree-label')].map(l=>l.textContent));assert.ok(tree.includes('Characters'),'the drawing is listed with the characters: '+tree);
 assert.equal(await page.locator('#scene-role').inputValue(),'');assert.match(await page.locator('#scene-role option[value=""]').textContent(),/character/);

 // The bottle: the ship is a prop; Studio still opens on it, the role saves and reopens.
 await page.goto(base+'/?demo=ship-in-a-bottle');await studioReady();
 assert.equal(await page.locator('#actors').inputValue(),'ship','Studio opens on the ship to animate it');
 const key='posecraft.studio.v2.demo.ship-in-a-bottle';
 await page.locator('#scene-workspace').click();await page.locator('[data-scene-kind="actor"][data-scene-id="ship"]').click();
 assert.equal(await page.locator('#scene-role').inputValue(),'prop');
 await page.locator('#scene-role').selectOption('character');await page.waitForFunction(key=>JSON.parse(localStorage.getItem(key)).actors.find(a=>a.id==='ship').role==='character',key);
 await page.reload();await studioReady();await page.locator('#scene-workspace').click();await page.locator('[data-scene-kind="actor"][data-scene-id="ship"]').click();
 assert.equal(await page.locator('#scene-role').inputValue(),'character','the role reopens');
 await page.locator('#scene-role').selectOption('');await page.waitForFunction(key=>!('role' in JSON.parse(localStorage.getItem(key)).actors.find(a=>a.id==='ship')),key);
 await page.locator('#scene-role').selectOption('prop');await page.waitForFunction(key=>JSON.parse(localStorage.getItem(key)).actors.find(a=>a.id==='ship').role==='prop',key);
 await page.locator('#character-workspace').click();
 const status=await page.locator('#status').textContent();assert.ok(!/\b1 character\b/.test(status),'the ship is not counted: '+status);

 // Gallery: no character count for the bottle, and no demo-specific status.
 // A separate context: Studio's service worker must not serve the gallery.
 const galleryContext=await browser.newContext({viewport:{width:1280,height:800},serviceWorkers:'block'}),gallery=await galleryContext.newPage();gallery.on('pageerror',e=>errors.push(e.message));
 const galleryStatus=async id=>{await gallery.goto(base+'/demos.html#'+id);await gallery.waitForFunction(()=>/^Live ·/.test(document.querySelector('#demo-status')?.textContent||''),null,{timeout:30000});return gallery.locator('#demo-status').textContent();};
 assert.equal(await galleryStatus('ship-in-a-bottle'),'Live · props and scenery');

 // Wwwzard's projects scene: the shadow is first on the characters layer; Studio selects Wwwzard.
 await page.goto(base+'/?demo=wwwzard-projects');await studioReady();
 assert.equal(await page.locator('#actors').inputValue(),'wwzard');
 await page.locator('#scene-workspace').click();await page.locator('#scene-flows').click();await page.locator('#flow-add').click();
 const added=()=>JSON.parse(localStorage.getItem('posecraft.studio.v2.demo.wwwzard-projects'))?.motionLayers?.find(l=>l.id.startsWith('motion-'));
 await page.waitForFunction(added);assert.equal((await page.evaluate(added)).actor,'wwzard','a new motion layer targets Wwwzard, not the environment');
 assert.equal(await galleryStatus('wwwzard-projects'),'Live · 1 character');

 assert.deepEqual(errors,[]);
 console.log('Scene roles passed: Draw & Rig character counted, bottle ship a saved editable prop, Wwwzard selected in the projects scene.');
}finally{await browser.close();}
