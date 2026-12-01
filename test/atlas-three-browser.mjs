import {posecraftURL} from './helpers/server-url.mjs';
posecraftURL(); // Exit before anything starts when the server variable is unset.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {chromium} from '@playwright/test';

const base=posecraftURL(),browser=await chromium.launch({headless:true,...process.platform==='win32'?{channel:'msedge'}:{}});
await fs.mkdir('test-results',{recursive:true});
try{
 const page=await browser.newPage({viewport:{width:1440,height:1000},reducedMotion:'reduce'}),errors=[],requests=[];
 page.setDefaultTimeout(30000);page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});page.on('request',r=>{if(r.resourceType()==='script')requests.push(r.url());});await page.route('**/favicon.ico',r=>r.fulfill({status:204,body:''}));
 await page.goto(base+'/atlas-3d.html');await page.waitForFunction(()=>window.atlas3d?.snapshot&&window.atlas3d.snapshot().ready&&window.atlas3d.snapshot().three?.triangles>0);
 const snapshot=()=>page.evaluate(()=>atlas3d.snapshot()),canvas=page.locator('#three-view canvas, canvas#three-view');
 assert.equal(await canvas.count(),1);assert.equal(await page.locator('#reference-view svg, svg#reference-view').count(),1);
 let state=await snapshot();assert.equal(state.playing,false,'reduced motion starts paused');assert.deepEqual(state.errors,[]);
 async function sharedFrame(){
  const values=await page.evaluate(()=>['three-view','reference-view'].map(id=>{const e=document.getElementById(id);return {time:e.dataset.time,clip:e.dataset.clip,frame:e.dataset.frame};}));assert.deepEqual(values[0],values[1],'both renderers receive the same frame');assert.ok(Number.isFinite(+values[0].time));assert.ok(values[0].clip);assert.ok(Number.isFinite(+values[0].frame));
  const s=await snapshot();for(const key of ['calls','triangles','geometries','textures'])assert.ok(Number.isFinite(s.three[key])&&s.three[key]>=0,'finite renderer metric '+key);for(const key of ['threeMs','referenceMs','simulationMs'])assert.ok(Number.isFinite(s.timing[key])&&s.timing[key]>=0,'finite CPU metric '+key);assert.ok(s.three.calls>0&&s.three.triangles>0);assert.deepEqual(s.errors,[]);return s;
 }
 await page.locator('#mode').selectOption('recorded');await page.waitForFunction(()=>atlas3d.snapshot().mode==='recorded'&&atlas3d.snapshot().ready);
 const options=await page.locator('#pose option').evaluateAll(nodes=>nodes.map(n=>n.value));for(const id of ['routine','turnaround','hang-switch','floor-walk'])assert.ok(options.includes(id),'required review '+id);
 const reviews=[['turnaround',[0,3,6,9]],['hang-switch',[1,3,5]],['floor-walk',[2,6,10]],['routine',[7.5,37.5,42,50]]];
 for(const [id,times]of [['tired-breaths',[1.12,2.48,3.84]],['jump-grab-left',[1.5,3]],['release-one-hand',[.5,1.5]]])if(options.includes(id))reviews.push([id,times]);
 const water=options.find(id=>/^drink-(?:at|from)-/.test(id));if(water)reviews.push([water,[4,8]]);
 const frames=[];
 for(const [id,times]of reviews){
  await page.locator('#pose').selectOption(id);await page.waitForFunction(()=>atlas3d.snapshot().ready);const max=+await page.locator('#timeline').getAttribute('max');assert.ok(Number.isFinite(max)&&max>0);
  for(const requested of times){const time=Math.min(requested,max);await page.locator('#timeline').fill(String(time));await page.locator('#timeline').dispatchEvent('input');await page.waitForFunction(t=>atlas3d.snapshot().ready&&Math.abs(atlas3d.snapshot().time-t)<.025,time);state=await sharedFrame();assert.equal(state.playing,false);frames.push({pose:id,requested:time,...state});if(id==='turnaround'&&time===6||id==='routine'&&time===42)await page.screenshot({path:'test-results/atlas-three-'+(id==='turnaround'?'back':'bench')+'.png'});}
  await page.screenshot({path:'test-results/atlas-three-'+id+'.png'});
 }
 await page.locator('#focus').selectOption('atlas');for(const [id,time]of [['turnaround',3],['routine',42]]){await page.locator('#pose').selectOption(id);await page.waitForFunction(()=>atlas3d.snapshot().ready);await page.locator('#timeline').fill(String(time));await page.locator('#timeline').dispatchEvent('input');await page.waitForFunction(t=>atlas3d.snapshot().ready&&Math.abs(atlas3d.snapshot().time-t)<.025,time);await sharedFrame();const size=await canvas.boundingBox();assert.ok(size.width>100&&size.height>100&&size.x>=0&&size.x+size.width<=1441);await page.screenshot({path:'test-results/atlas-three-'+(id==='turnaround'?'profile-closeup':'bench-closeup')+'.png'});}await page.locator('#focus').selectOption('scene');
 // Repeated updates should reuse GPU resources instead of allocating new meshes.
 await page.locator('#pose').selectOption('turnaround');await page.waitForFunction(()=>atlas3d.snapshot().ready);const before=await snapshot();for(const t of [1,5,9,1,5,9]){await page.locator('#timeline').fill(String(t));await page.locator('#timeline').dispatchEvent('input');await page.waitForFunction(t=>atlas3d.snapshot().ready&&Math.abs(atlas3d.snapshot().time-t)<.025,t);}const after=await sharedFrame();assert.equal(after.three.geometries,before.three.geometries);assert.equal(after.three.textures,before.three.textures);
 await page.locator('#play').click();await page.waitForFunction(()=>atlas3d.snapshot().playing);const start=(await snapshot()).time;await page.waitForFunction(t=>atlas3d.snapshot().time>t+.1,start);await page.locator('#play').click();assert.equal((await snapshot()).playing,false);await sharedFrame();
 await page.locator('#compare').uncheck();await page.waitForFunction(()=>!document.querySelector('#compare').checked);await page.locator('#timeline').fill('2');await page.locator('#timeline').dispatchEvent('input');assert.ok((await snapshot()).three.triangles>0);await page.locator('#compare').check();await sharedFrame();
 await page.locator('#mode').selectOption('live');await page.waitForFunction(()=>atlas3d.snapshot().mode==='live'&&atlas3d.snapshot().ready);await page.locator('#reset').click();await page.waitForFunction(()=>atlas3d.snapshot().ready);state=await snapshot();assert.ok(state.behavior&&state.behavior.variables,'live mode exposes original behavior state');assert.ok(Number.isFinite(state.behavior.variables.fatigue));assert.ok(Number.isFinite(state.behavior.variables.dehydration));await sharedFrame();
 await page.locator('#tired').click();await page.waitForFunction(()=>atlas3d.snapshot().behavior.variables.fatigue>=88);await page.locator('#thirsty').click();await page.waitForFunction(()=>atlas3d.snapshot().behavior.variables.dehydration>=92);await page.locator('#fresh').click();await page.waitForFunction(()=>atlas3d.snapshot().behavior.variables.fatigue===0&&atlas3d.snapshot().behavior.variables.dehydration===0);await page.locator('#play').click();await page.waitForFunction(()=>atlas3d.snapshot().playing&&atlas3d.snapshot().time>.2);await page.locator('#play').click();assert.equal(typeof(await snapshot()).behavior.state,'string');await sharedFrame();
 await page.setViewportSize({width:390,height:844});await page.waitForFunction(()=>document.querySelector('#three-view').getBoundingClientRect().width>0);assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'mobile has no horizontal overflow');const box=await canvas.boundingBox();assert.ok(box.width>100&&box.height>100&&box.width<=390);await page.screenshot({path:'test-results/atlas-three-mobile.png'});
 const threeRequests=[...new Set(requests.filter(url=>/three|atlas-3d|atlas3d/i.test(new URL(url).pathname)))];assert.ok(threeRequests.length,'comparison loads its optional entry');requests.length=0;
 await page.goto(base+'/demos.html#turn-and-pose');await page.locator('#demo-stage svg').waitFor();assert.equal(requests.some(url=>threeRequests.includes(url)),false,'ordinary gallery does not load comparison renderer chunks');
 assert.deepEqual(errors,[]);const report={passed:true,browser:await browser.version(),viewport:{desktop:[1440,1000],mobile:[390,844]},devicePixelRatio:await page.evaluate(()=>devicePixelRatio),frames,optionalScripts:threeRequests};await fs.writeFile('test-results/atlas-three-report.json',JSON.stringify(report,null,2));console.log(JSON.stringify({passed:true,samples:frames.length,geometries:after.three.geometries,triangles:after.three.triangles,optionalScripts:threeRequests.length}));
}finally{await browser.close();}
