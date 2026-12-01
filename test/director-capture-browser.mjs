import {posecraftURL} from './helpers/server-url.mjs';
posecraftURL(); // Exit before anything starts when the server variable is unset.
// Director capture -> take review -> apply, with no camera and no model
// fixture: getUserMedia returns a synthetic canvas stream and the vision
// worker is replaced by one that answers with scripted blendshapes.
import {chromium} from '@playwright/test';
import assert from 'node:assert/strict';
const base=posecraftURL(),browser=await chromium.launch({headless:true,...(process.platform==='win32'?{channel:'msedge'}:{})});
const page=await browser.newPage({viewport:{width:1366,height:768}}),errors=[],external=[];
page.on('pageerror',e=>errors.push(e.message));page.on('request',r=>{if(!r.url().startsWith(base)&&!r.url().startsWith('data:')&&!r.url().startsWith('blob:'))external.push(r.url());});
await page.addInitScript(()=>{
 // Scripted tracker state: the test switches expressions by changing these blendshapes.
 window.__synth={roll:0,blendshapes:{}};window.__cameraRequests=0;window.__visionFrames=0;
 navigator.mediaDevices.getUserMedia=async options=>{
  window.__cameraRequests++;if(options.audio!==false)throw Error('Unexpected microphone request');
  const canvas=document.createElement('canvas');canvas.width=640;canvas.height=480;const ctx=canvas.getContext('2d');let n=0;
  const draw=()=>{ctx.fillStyle=`hsl(${n++%360} 30% 50%)`;ctx.fillRect(0,0,640,480);requestAnimationFrame(draw);};draw();
  return canvas.captureStream(30);
 };
 const Native=window.Worker;
 window.Worker=function(url,options){
  if(!String(url).includes('vision-worker'))return new Native(url,options);
  const fake={onmessage:null,onerror:null,terminated:false,terminate(){this.terminated=true;},
   postMessage(m){
    if(this.terminated)return;
    if(m.type==='init')setTimeout(()=>this.onmessage?.({data:{type:'ready'}}),20);
    if(m.type==='frame'){m.bitmap?.close?.();window.__visionFrames++;const {roll,blendshapes}=window.__synth,face=Array.from({length:478},()=>({x:.5,y:.5,z:0})),r=roll*Math.PI/180;
     face[33]={x:.4,y:.45,z:0};face[263]={x:.4+.2*Math.cos(r),y:.45+.2*Math.sin(r),z:0};
     setTimeout(()=>{if(!this.terminated)this.onmessage?.({data:{type:'result',time:m.time,computeMs:3,face,blendshapes:{...blendshapes},hands:[]}});},5);}
   }};
  return fake;
 };
});
const saved=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('posecraft.director.v1')));
try{
 await page.goto(base+'/director.html');await page.locator('[data-camera]').waitFor();
 // Put the playhead inside the first shot so the take applies from a nonzero start.
 await page.locator('#frame-number').fill('12');await page.locator('#frame-number').press('Tab');await page.waitForTimeout(150);
 await page.locator('[data-panel="perform"]').click();assert.equal(await page.evaluate(()=>window.__cameraRequests),0,'no camera before Enable camera');
 await page.locator('#camera-start').click();
 await page.waitForFunction(()=>!document.querySelector('#capture-calibrate').disabled,{},{timeout:20000});
 assert.ok(await page.evaluate(()=>window.__visionFrames)>0,'synthetic frames reach the tracker');
 await page.locator('#capture-calibrate').click();await page.locator('#capture-record').click();
 await page.waitForTimeout(500);
 await page.evaluate(()=>{window.__synth={roll:12,blendshapes:{mouthSmileLeft:.8,mouthSmileRight:.8}};});await page.waitForTimeout(600);
 await page.evaluate(()=>{window.__synth={roll:-8,blendshapes:{jawOpen:.7}};});await page.waitForTimeout(600);
 await page.locator('#capture-record').click();
 await page.waitForFunction(()=>!document.querySelector('#take-apply').disabled);
 // The recorded take: neutral, then happy, then surprised, with head roll.
 const download=page.waitForEvent('download');await page.locator('#take-save').click();const take=JSON.parse(await (await (await download).createReadStream()).toArray().then(chunks=>Buffer.concat(chunks).toString('utf8')));
 const recorded=take.frames.map(f=>f.emotion);assert.equal(recorded[0],'neutral');
 assert.ok(recorded.includes('happy')&&recorded.includes('surprised'),`synthetic blendshapes map to stepped emotions: ${[...new Set(recorded)]}`);
 assert.ok(Math.max(...take.frames.map(f=>f.pose['head.rotation']))>5&&Math.min(...take.frames.map(f=>f.pose['head.rotation']))<-3,'head roll is retargeted');

 await page.locator('#camera-stop').click().catch(()=>{});
 // Review drives the preview from the take; scrubbing must not error or request the camera.
 const requests=await page.evaluate(()=>window.__cameraRequests);
 for(const t of ['0','0.4','0.9','1.4'])await page.locator('#take-scrub').evaluate((el,v)=>{el.value=v;el.dispatchEvent(new Event('input'));},t);
 assert.match(await page.locator('#capture-status').textContent(),/Review/);
 assert.equal(await page.evaluate(()=>window.__cameraRequests),requests,'review never reopens the camera');
 // Capture the cue before applying, then apply at the playhead.
 // Nothing is stored until the first edit; Director then starts from the bundled episode.
 const before=await page.evaluate(async()=>JSON.parse(localStorage.getItem('posecraft.director.v1'))??structuredClone((await import('/examples/episode.js')).episodeExample));
 await page.locator('#take-apply').click();
 await page.waitForFunction(()=>{const p=JSON.parse(localStorage.getItem('posecraft.director.v1'));return p?.shots[0].actors?.ona?.pose?.['head.rotation'];},{},{timeout:20000});
 const after=await saved(),keys=after.shots[0].actors.ona.expressions||[];
 const emotions=new Set(keys.map(k=>k[1]));
 assert.ok(emotions.has('happy')&&emotions.has('surprised'),`stepped expressions survive apply: ${JSON.stringify(keys)}`);
 const start=12/before.fps;assert.ok(keys.some(k=>Math.abs(k[0]-start)<1e-9),`the take starts at the playhead: ${JSON.stringify(keys)}`);
 // Review/apply parity: the offsets the review shows at take time t are the
 // offsets the applied episode plays at start+t, through every key.
 const worst=await page.evaluate(async({before,after,start,take})=>{
  const {takeReviewOffsets}=await import('/src/performance.js'),{EpisodeController}=await import('/src/episode.js');
  const shot=before.shots[0],scene=before.scenes[shot.scene],actor=scene.actors.find(a=>a.id==='ona'),pack=scene.packs[actor.pack],controller=new EpisodeController(after);
  let worst=[0,''];
  for(let t=0;t<=Math.min(take.duration,shot.duration-start);t+=1/60){
   const reviewed=takeReviewOffsets(pack,actor,shot.actors?.ona,start,take,t),applied=controller.frame(start+t).actors.find(a=>a.id==='ona').expression;
   for(const key of new Set([...Object.keys(reviewed),...Object.keys(applied)])){const d=Math.abs((reviewed[key]||0)-(applied[key]||0));if(d>worst[0])worst=[d,`${key} at ${t.toFixed(3)}`];}
  }
  return worst;
 },{before,after,start,take});
 assert.ok(worst[0]<1e-6,`review and applied take differ by ${worst[0]} (${worst[1]})`);
 await page.screenshot({path:'test-results/director-capture.png'});
 assert.deepEqual(errors,[]);assert.deepEqual(external,[]);
 console.log(JSON.stringify({frames:take.frames.length,duration:take.duration,keys:keys.length,emotions:[...emotions],parity:worst[0]}));
}finally{await browser.close();}
