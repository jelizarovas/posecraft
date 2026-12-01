import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {chromium} from '@playwright/test';
import {createDemo} from '../examples/showcase.js';
import {createCampfire} from '../examples/campfire.js';

// Studio's live look/walk previews and kernel guides on the three controller paths: a physics scene
// (simulation worker) drawn as SVG and as Canvas, and an animated Canvas scene (runtime illustration
// controller). Also: worker/main parity and seek replay of logged kernel actions, and the Feel tab
// moving an animated scene to the worker when an actor turns physical.
const base=(process.env.POSECRAFT_URL||'http://127.0.0.1:5329').replace(/\/$/,'');
const shotDir='test-results/kernel-physics-canvas';
await fs.mkdir(shotDir,{recursive:true});
const browser=await chromium.launch({headless:true,...(process.platform==='win32'?{channel:'msedge'}:{})});

function shop({renderer,physical}){
 const d=createDemo('corner-shop');
 if(renderer)d.renderer=renderer;
 if(physical)d.actors.find(a=>a.id==='friend').behavior={mode:'protective',strategy:'protect',resistance:.75,gravity:1,autoRecover:true};
 return d;
}

async function studio(doc,demo='corner-shop'){
 const page=await browser.newPage({viewport:{width:1440,height:950}}),errors=[],toasts=[];
 page.on('pageerror',e=>errors.push(e.message));page.setDefaultTimeout(15000);
 await page.goto(base+'/demos.html');
 await page.evaluate(([k,v])=>{localStorage.clear();if(v)localStorage.setItem(k,v);},['posecraft.studio.v2.demo.'+demo,doc&&JSON.stringify(doc)]);
 await page.goto(base+'/?demo='+demo);
 await page.locator('#art canvas, #art svg').first().waitFor();
 await page.evaluate(()=>{const t=document.getElementById('toast');window.__toasts=[];new MutationObserver(()=>__toasts.push(t.textContent)).observe(t,{childList:true,characterData:true,subtree:true});});
 return {page,errors,toasts:()=>page.evaluate(()=>window.__toasts)};
}
const change=async(page,sel,v)=>{const el=page.locator(sel);await el.fill(String(v));await el.dispatchEvent('change');};
const tab=(page,name)=>page.locator(`[data-behavior-page="${name}"]`).click();

try{
 for(const variant of [{name:'physics-svg',renderer:undefined,physical:true},{name:'physics-canvas',renderer:'canvas',physical:true},{name:'animated-canvas',renderer:'canvas',physical:false}]){
  console.log(variant.name);
  const {page,errors,toasts}=await studio(shop(variant));
  await page.locator('#scene-workspace').click();await page.locator('#scene-behaviors').click();
  // Studio draws the scene with its own renderer while a scene tool is open.
  if(variant.renderer==='canvas'){await page.locator('#art canvas').waitFor();assert.equal(await page.locator('#art svg').count(),1,'Canvas scenes get one guide layer');assert.equal(await page.locator('#art svg.guide-overlay').count(),1);}
  // Look preview: pick a point on the stage, the guide draws and the live inspector shows the look.
  await tab(page,'gaze');
  const box=await page.locator('#stage').boundingBox();
  await page.locator('#gaze-preview-pick').click();await page.locator('#kernel-pick-banner').waitFor();
  await page.mouse.click(box.x+box.width*.8,box.y+box.height*.2);
  const gx=+await page.locator('#gaze-preview-x').inputValue(),gy=+await page.locator('#gaze-preview-y').inputValue();
  assert.ok(gx>0&&gy>0,'picked look target in scene coordinates');
  await page.locator('[data-gaze-guide="shopkeeper"]').waitFor({state:'visible'});
  const handle=await page.locator('[data-gaze-preview-handle]').boundingBox();
  assert.ok(Math.abs(handle.x+handle.width/2-(box.x+box.width*.8))<4&&Math.abs(handle.y+handle.height/2-(box.y+box.height*.2))<4,'look handle drawn where the stage was picked');
  await page.screenshot({path:`${shotDir}/${variant.name}-gaze.png`});
  await tab(page,'live');
  await page.waitForFunction(()=>/shopkeeper/.test(document.querySelector('#live-gaze')?.textContent||''));
  // Walk preview: the shopkeeper walks toward the goal; the live inspector lists the walk.
  await tab(page,'locomotion');
  await change(page,'#loco-preview-x',120);await page.locator('#loco-preview-walk').click();
  await tab(page,'live');
  await page.waitForFunction(()=>/shopkeeper/.test(document.querySelector('#live-walks')?.textContent||''));
  // Anchor spot for the walker: the spot guide draws on the stage.
  await tab(page,'locomotion');
  await change(page,'#loco-spot-x-0',200);await change(page,'#loco-spot-y-0',300);
  await page.locator('[data-spot-guide]').first().waitFor({state:'visible'});
  await tab(page,'anchors');await page.locator('[data-anchor-guide]').first().waitFor({state:'visible'});
  await page.screenshot({path:`${shotDir}/${variant.name}-anchors.png`});
  assert.deepEqual((await toasts()).filter(t=>/needs|could not|invalid/i.test(t)),[]);
  assert.deepEqual(errors,[]);
  await page.close();
 }

 console.log('profile band guide');
 {
  const {page,errors}=await studio(null,'campfire-night');
  await page.locator('#scene-workspace').click();await page.locator('#scene-behaviors').click();await tab(page,'locomotion');
  const walker=await page.evaluate(()=>[...document.querySelectorAll('#loco-selected option')].map(o=>o.value));
  const turning=createCampfire().locomotion.find(e=>e.turn&&walker.includes(e.actor));assert.ok(turning,'campfire has a turning walker');
  await page.locator('#loco-selected').selectOption(turning.actor);
  await page.locator(`[data-band-guide="${turning.actor}"]`).waitFor({state:'attached'});
  await page.screenshot({path:`${shotDir}/profile-band.png`});
  assert.deepEqual(errors,[]);await page.close();
 }

 console.log('worker/main parity, seek replay');
 {
  const page=await browser.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/kernel-fixture',r=>r.fulfill({contentType:'text/html',body:'<!doctype html><p>kernel fixture</p>'}));
  await page.goto(base+'/kernel-fixture');
  const report=await page.evaluate(async doc=>{
   const [{SceneController},{WorkerSceneController}]=await Promise.all([import('/src/scene.js'),import('/src/worker.js')]);
   const main=new SceneController(doc),worker=new WorkerSceneController(doc);
   const frameZeroState=!!worker.kernelState()?.gaze;let syncRejected='';try{worker.kernelAction({type:'lookAt',actor:'friend',target:{type:'point',x:1,y:1}});}catch(e){syncRejected=e.message;}
   await worker.ready;const readyState=!!worker.kernelState()?.gaze;
   const next=()=>new Promise((resolve,reject)=>{const t=setTimeout(()=>reject(Error('worker frame timeout')),15000);worker.onFrame=f=>{clearTimeout(t);resolve(f);};});
   const both=async fn=>{fn(main);const f=next();fn(worker);await f;};
   const steps=async n=>{for(let i=0;i<n;i++){main.step(1/60);const f=next();worker.step(1/60);await f;}};
   await steps(30);
   await both(c=>c.kernelAction({type:'lookAt',actor:'shopkeeper',target:{type:'point',x:600,y:120}}));
   await both(c=>c.interact('friend','toss',1));
   await steps(30);
   await both(c=>c.kernelAction({type:'moveTo',actor:'shopkeeper',target:{type:'point',x:150,y:330}}));
   await steps(60);
   const live=main.frame(),liveState=main.kernelState(),workerState=worker.kernelState();
   const poses=f=>JSON.stringify(f.actors.map(a=>[a.id,a.pose,a.placement]));
   const parity=poses(worker.frame())===poses(live);
   main.seek(0.2);const replayed=main.seek(live.time);
   await both(c=>c.seek(live.time));
   let rejected='';try{main.kernelAction({type:'lookAt',actor:'friend',target:{type:'point',x:1,y:1}});}catch(e){rejected=e.message;}
   const r={time:live.time,parity,seekEqual:poses(replayed)===poses(live),workerSeekEqual:poses(worker.frame())===poses(live),gazeLive:!!liveState?.gaze?.shopkeeper,walkLive:!!liveState?.locomotion,workerState:JSON.stringify(workerState)===JSON.stringify(main.kernelState()),log:main.log.filter(e=>e.type==='kernel').length,rejected,friendPhysical:!!main.actors.find(a=>a.actor.id==='friend').physics,frameZeroState,readyState,syncRejected};
   main.dispose();worker.dispose();return r;
  },shop({physical:true}));
  console.log(JSON.stringify(report));
  assert.ok(report.parity,'worker matches main-thread poses after kernel actions');
  assert.ok(report.seekEqual,'seek replays logged kernel actions');
  assert.ok(report.workerSeekEqual,'worker seek replays logged kernel actions');
  assert.ok(report.gazeLive&&report.walkLive&&report.workerState,'kernel state readable from both controllers');
  assert.equal(report.log,2);assert.ok(report.friendPhysical);
  assert.match(report.rejected,/./,'an actor without a gaze rig is refused');
  assert.ok(report.frameZeroState&&report.readyState,'worker kernel state exists from frame 0');
  assert.match(report.syncRejected,/Invalid lookAt/,'the worker controller validates kernel actions synchronously');
  assert.deepEqual(errors,[]);await page.close();
 }

 console.log('Feel: physical mode moves an animated scene to the worker');
 {
  const page=await browser.newPage({viewport:{width:1440,height:950}}),errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto(base+'/');await page.evaluate(()=>localStorage.clear());await page.goto(base+'/');
  await page.locator('#art svg').first().waitFor();
  await page.evaluate(()=>{const t=document.getElementById('toast');window.__toasts=[];new MutationObserver(()=>__toasts.push(t.textContent)).observe(t,{childList:true,characterData:true,subtree:true});});
  if(await page.locator('#character-workspace').isVisible())await page.locator('#character-workspace').click();
  await page.locator('[data-panel="feel"]').click();await page.locator('#body-mode').selectOption('protective');
  await page.waitForTimeout(300);
  const draft=await page.evaluate(()=>JSON.parse(localStorage.getItem('posecraft.studio.v2')));
  assert.equal(draft.actors[0].behavior.mode,'protective');
  await page.locator('[data-interact="drop"]').click();await page.waitForTimeout(1200);
  assert.match(await page.locator('#face-live').textContent(),/./);
  assert.deepEqual((await page.evaluate(()=>__toasts)).filter(t=>/physics runtime/.test(t)),[]);
  await page.screenshot({path:`${shotDir}/feel-physical.png`});
  assert.deepEqual(errors,[]);await page.close();
 }
 // A failed simulation worker (module blocked, or Worker unavailable at construction) is cleared with a
 // clear status; Feel keeps working without page errors and the actor can return to Animated.
 for(const failure of ['async','sync']){
  console.log('Feel: '+failure+' worker failure');
  const context=await browser.newContext({viewport:{width:1440,height:950}}),page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
  if(failure==='async')await context.route(/simulation-worker\.js/,r=>r.abort());
  else await page.addInitScript(()=>{window.Worker=class{constructor(){throw new Error('Workers are blocked here.');}};});
  await page.goto(base+'/');await page.evaluate(()=>localStorage.clear());await page.goto(base+'/');
  await page.locator('#art svg').first().waitFor();
  if(await page.locator('#character-workspace').isVisible())await page.locator('#character-workspace').click();
  await page.locator('[data-panel="feel"]').click();await page.locator('#body-mode').selectOption('protective');
  await page.waitForFunction(()=>/simulation stopped|Could not start the scene simulation/.test(document.querySelector('#status').textContent));
  assert.equal(await page.locator('#art svg, #art canvas').count(),0,'no stale frame stays on stage');
  for(const n of ['drop','tap','pet']){const b=page.locator(`[data-interact="${n}"]`);if(await b.count())await b.first().click();}
  const draft=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('posecraft.studio.v2')).actors[0].behavior.mode);
  assert.equal(await draft(),'protective');
  await page.locator('#body-mode').selectOption('animated');
  await page.locator('#art svg').first().waitFor();
  assert.equal(await draft(),'animated');assert.equal(await page.locator('#body-mode').inputValue(),'animated');
  await page.waitForTimeout(300);assert.doesNotMatch(await page.locator('#status').textContent(),/stopped|Could not start|Worker/);
  assert.equal(await page.locator('#redo').isDisabled(),true);
  assert.deepEqual(errors,[]);await context.close();
 }

 console.log('Canvas: bitmap and guides follow a resized stage');
 {
  const page=await browser.newPage({viewport:{width:1280,height:620}}),errors=[];page.on('pageerror',e=>errors.push(e.message));page.setDefaultTimeout(15000);
  await page.goto(base+'/demos.html');
  await page.evaluate(v=>{localStorage.clear();localStorage.setItem('posecraft.studio.v2.demo.corner-shop',v);},JSON.stringify(shop({renderer:'canvas',physical:true})));
  await page.goto(base+'/?demo=corner-shop');await page.locator('#scene-workspace').click();await page.locator('#scene-behaviors').click();await page.locator('#art canvas').waitFor();
  await tab(page,'anchors');
  const measure=()=>page.evaluate(()=>{const c=document.querySelector('#art canvas'),r=c.getBoundingClientRect(),h=document.querySelector('[data-anchor-guide="home"] path').getBoundingClientRect(),s=Math.min(r.width/900,r.height/500);
   return {bitmapAspect:c.width/c.height,cssAspect:r.width/r.height,dx:Math.abs(h.x+h.width/2-(r.left+(r.width-900*s)/2+175*s)),dy:Math.abs(h.y+h.height/2-(r.top+(r.height-500*s)/2+440*s))};});
  await page.locator('[data-anchor-guide="home"]').waitFor();
  const before=await measure();
  await page.setViewportSize({width:1440,height:950});await page.waitForTimeout(500);
  const after=await measure();
  console.log(JSON.stringify({before,after}));
  for(const m of [before,after]){assert.ok(Math.abs(m.bitmapAspect-m.cssAspect)<.01,'canvas bitmap follows the stage');assert.ok(m.dx<1.5&&m.dy<1.5,'anchor guide sits on the scene point');}
  await page.screenshot({path:`${shotDir}/canvas-resized.png`});
  assert.deepEqual(errors,[]);await page.close();
 }

 console.log('Canvas: guide overlay follows a camera');
 {
  const page=await browser.newPage({viewport:{width:1000,height:700}}),errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/camera-fixture',r=>r.fulfill({contentType:'text/html',body:'<!doctype html><div id="host" style="position:relative;width:760px;height:500px"></div>'}));
  await page.goto(base+'/camera-fixture');
  const r=await page.evaluate(async doc=>{
   const [{mountCanvas,drawingViewport},{mountGuideOverlay,guideLayer,scenePoint},{cameraMatrix,multiplyMatrix,transformPoint},{SceneController}]=await Promise.all([import('/src/canvas.js'),import('/studio/guide-overlay.js'),import('/src/render-geometry.js'),import('/src/scene.js')]);
   const host=document.querySelector('#host'),c=new SceneController(doc),base=c.frame(),out=[];
   const renderer=mountCanvas(host,doc,base),overlay=mountGuideOverlay(host,doc,renderer,base);
   for(const camera of [undefined,{x:300,y:260,width:900,height:500,zoom:1.8,rotation:12},{x:620,y:180,width:900,height:500,zoom:.7,rotation:-30}]){
    const f={...base,camera};renderer.update(f);overlay.sync(f);
    const canvas=host.querySelector('canvas'),rect=canvas.getBoundingClientRect(),d=renderer.drawing,m=multiplyMatrix(drawingViewport(d,rect.width,rect.height),cameraMatrix(camera,doc.bounds));
    for(const p of [{x:175,y:440},{x:600,y:120}]){
     const expected=transformPoint(m,p.x,p.y),screen=new DOMPoint(p.x,p.y).matrixTransform(guideLayer(host).getScreenCTM()),back=scenePoint(host,doc,screen.x,screen.y);
     out.push(Math.max(Math.abs(screen.x-rect.left-expected.x),Math.abs(screen.y-rect.top-expected.y),Math.abs(back.x-p.x),Math.abs(back.y-p.y)));
    }
   }
   overlay.dispose();renderer.dispose();c.dispose();return {maxError:Math.max(...out),overlayGone:!host.querySelector('.guide-overlay')};
  },shop({}));
  console.log(JSON.stringify(r));
  assert.ok(r.maxError<.5,'overlay and scenePoint match the Canvas camera');assert.ok(r.overlayGone);
  assert.deepEqual(errors,[]);await page.close();
 }
 console.log('Kernel previews and guides passed for worker, Canvas and runtime controllers; seek replay, Feel physics routing, worker failure, resize and camera passed.');
}finally{await browser.close();}
