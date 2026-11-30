// Resolved scene overlays must play exactly like the full scenes they replace. For each Wwwzard website
// scene this mounts the built @posecraft/runtime in Edge twice at the same page position: the full scene
// with its own controller, and the overlay resolved in the page by @posecraft/runtime/compose with a
// controller built ahead of the mount (options.controller). In light and dark it requires identical DOM
// and identical PNG bytes at t = 0 and after 0.5 s and 3 s of 240 Hz steps, identical DOM for every
// Wwwzard clip at five times (part order and occlusion), and identical frames through behavior sequences
// (Home laptop and visitor, Contact typing with keyboard variables, sending and sent, Stories visitor and
// turn-page, Projects visitor and repeated inspect-project, the model click's event).
// With reduced motion both stay at t = 0 and step identically on input. It also times resolve,
// controller construction and both mounts.
// PORTFOLIO_SCENES=<dir> splits a website's exported *.scene.json instead of releases/.
// COMPOSE_EVIDENCE=<dir> writes the screenshots of each compared pair.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {chromium} from '@playwright/test';
import {exportPortfolioOverlays,readScenes,PORTFOLIO_SCENES} from '../tools/export-portfolio-overlays.mjs';

const dist=path.resolve('packages/runtime/dist'),sceneDir=path.resolve(process.env.PORTFOLIO_SCENES||'releases'),evidence=process.env.COMPOSE_EVIDENCE&&path.resolve(process.env.COMPOSE_EVIDENCE);
await fs.access(path.join(dist,'compose.js')).catch(()=>{throw Error('Run npm run build:runtime first.');});
const scenes=await readScenes(sceneDir),shared=exportPortfolioOverlays(scenes);
if(evidence)await fs.mkdir(evidence,{recursive:true});
// Every scene's overlay is compared, including Stories and Projects, which the exporter ships as resolved full scenes;
// those resolved files are the full scenes byte for byte (asserted by the exporter and test/scene-compose.test.js).
const libraries=Object.fromEntries(shared.libraries.map(({id})=>[`${id}.library.json`,JSON.stringify(JSON.parse(exportPortfolioOverlays(scenes,undefined,{resolved:[]}).files[`${id}.library.json`]))]));
const files={...libraries,...Object.fromEntries(PORTFOLIO_SCENES.map(name=>[`${name}.overlay.json`,shared.overlays[name]])),...Object.fromEntries(PORTFOLIO_SCENES.map(name=>[`${name}.scene.json`,JSON.stringify(scenes[name])]))};

const html=`<!doctype html><html><head><style>body{margin:0;background:#fff}#stage{position:absolute;left:0;top:0;width:520px;height:520px}#stage>svg{display:block;width:100%;height:100%}</style></head><body><div id="stage"></div><script type="module">
import {mountIllustration,createIllustrationController} from '/rt/index.js';
import {illustrationFeatures} from '/rt/features.js';
import {resolveScene} from '/rt/compose.js';
const json=file=>fetch('/files/'+file).then(r=>r.json());
window.load=async name=>{
  const overlay=await json(name+'.overlay.json'),libraries=await Promise.all(Object.keys(overlay.libraries).map(id=>json(id+'.library.json')));
  const t=performance.now(),resolved=resolveScene(overlay,libraries),resolveMs=performance.now()-t;
  window.docs={full:await json(name+'.scene.json'),resolved};return {resolveMs};
};
const stage=()=>document.querySelector('#stage');
window.mount=(which,{reducedMotion=false,autoplay=false,night}={})=>{
  window.player?.dispose();const scene=window.docs[which],options={...illustrationFeatures,stepRate:240,reducedMotion,autoplay,hostMotion:false};
  window.player=mountIllustration(stage(),scene,which==='resolved'?{...options,controller:createIllustrationController(scene,{...illustrationFeatures,stepRate:240})}:options);
  const actor=scene.actors.find(a=>scene.packs[a.pack].inputs?.night)?.id;if(night!==undefined&&actor)window.player.setInput(actor,'night',night);
  return actor||null;
};
window.markup=()=>stage().innerHTML.replace(/pc-view-\\d+/g,'pc-view');
window.ready=true;
</script></body></html>`;

const browser=await chromium.launch({headless:true,channel:'msedge'}),report={scenes:{},timings:{}};
try{
  const page=await browser.newPage({viewport:{width:560,height:560},deviceScaleFactor:1,reducedMotion:'no-preference'}),errors=[];
  page.on('pageerror',error=>errors.push(error.message));page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});
  await page.route('http://compose.test/**',async route=>{
    const url=new URL(route.request().url());
    if(url.pathname==='/')return route.fulfill({contentType:'text/html',body:html});
    if(url.pathname.startsWith('/files/')){const text=files[decodeURIComponent(url.pathname.slice(7))];return text?route.fulfill({contentType:'application/json',body:text}):route.fulfill({status:404,body:''});}
    const file=path.resolve(dist,'.'+url.pathname.replace(/^\/rt/,''));if(!file.startsWith(dist+path.sep))return route.fulfill({status:404,body:''});
    route.fulfill({contentType:'text/javascript',body:await fs.readFile(file)});
  });
  await page.goto('http://compose.test/');await page.waitForFunction(()=>window.ready);
  const shot=()=>page.locator('#stage').screenshot();
  // Mount each document, bring it to the same state, and compare DOM and PNG bytes at the same page position.
  async function pair(label,prepare,args,{pixels=true}={}){
    const out={};
    for(const which of ['full','resolved']){
      await page.evaluate(prepare,[which,...args]);
      out[which]={markup:await page.evaluate(()=>window.markup()),time:await page.evaluate(()=>window.player.controller.time),png:pixels?await shot():null};
    }
    assert.equal(out.resolved.time,out.full.time,`${label}: time`);
    assert.equal(out.resolved.markup,out.full.markup,`${label}: DOM`);
    if(pixels){
      if(evidence){await fs.writeFile(path.join(evidence,`${label.replace(/[^\w-]+/g,'_')}.full.png`),out.full.png);await fs.writeFile(path.join(evidence,`${label.replace(/[^\w-]+/g,'_')}.resolved.png`),out.resolved.png);}
      assert.ok(out.full.png.equals(out.resolved.png),`${label}: pixels`);
    }
    return out.full;
  }
  const behavior={
    'wwwzard':[[.1,'dispatch','visitor'],[.4,'dispatch','close-laptop'],[2.2,'dispatch','open-laptop'],[3,'dispatch','mood-angry']],
    'wwwzard-contact':[[.1,'dispatch','compose'],[.3,'dispatch','typing'],[.3,'setVariable','keyLeftX',.4],[.3,'setVariable','keyLeftNX',-.4],[.5,'setVariable','keyRightY',-.3],[.5,'setVariable','keyRightNY',.3],[.6,'dispatch','typing'],[1.4,'dispatch','sending'],[2.6,'dispatch','sent']],
    'wwwzard-stories':[[.2,'dispatch','visitor'],[2.4,'dispatch','turn-page']],
    'wwwzard-projects':[[.2,'dispatch','visitor'],[1.8,'dispatch','inspect-project'],[3.2,'dispatch','inspect-project']],
  };
  for(const name of PORTFOLIO_SCENES){
    const {resolveMs}=await page.evaluate(name=>window.load(name),name),entry=report.scenes[name]={resolveMs,checks:0};
    // Both themes at t = 0 and after 0.5 s (120 steps) and 3 s (720 steps).
    const seen={};
    for(const night of [0,1])for(const time of [0,.5,3]){
      seen[night+'@'+time]=await pair(`${name} night=${night} t=${time}`,async([which,night,time])=>{window.mount(which,{night});if(time)window.player.seek(time);},[night,time]);entry.checks++;
    }
    assert.notEqual(seen['0@0'].markup,seen['1@0'].markup,`${name}: dark differs from light`);
    assert.notEqual(seen['0@0'].markup,seen['0@3'].markup,`${name}: 3 s of steps change the frame`);
    // Paint order and occlusion for every clip of the shared character.
    const clips=Object.keys(scenes[name].packs.wwzard.clips);
    for(const clip of clips)for(const fraction of [0,.25,.5,.75,1]){
      const duration=scenes[name].packs.wwzard.clips[clip].duration;
      await pair(`${name} clip=${clip}@${fraction}`,async([which,clip,time])=>{window.mount(which,{night:0});window.player.previewClip('wwzard',clip,time);},[clip,duration*fraction],{pixels:fraction===.5});entry.checks++;
    }
    // Behavior sequences (interaction, interruption, recovery) replayed at fixed times.
    const steps=behavior[name],idle=await pair(`${name} idle t=4`,async([which])=>{window.mount(which,{night:1});window.player.seek(4);},[]);
    for(const end of [...new Set(steps.map(s=>s[0]+.25)),4]){
      const last=await pair(`${name} behavior t=${end}`,async([which,steps,end])=>{
        window.mount(which,{night:1});
        for(const [time,op,...args] of steps.filter(s=>s[0]<=end)){window.player.seek(time);window.player[op](...args);}
        window.player.seek(end);
      },[steps,end]);entry.checks++;
      if(end===4&&steps.length)assert.notEqual(last.markup,idle.markup,`${name}: the behavior sequence changes the frame`);
    }
    // Reduced motion: no clock, and host input advances one identical step.
    const reduced=[];
    for(const which of ['full','resolved'])reduced.push(await page.evaluate(async which=>{
      const actor=window.mount(which,{reducedMotion:true,autoplay:true});
      await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));const still=window.player.controller.time===0;
      if(actor)window.player.setInput(actor,'night',1);
      return {still,time:window.player.controller.time,markup:window.markup(),reduced:window.player.controller.reducedMotion};
    },which));
    assert.deepEqual(reduced[1],reduced[0],`${name} reduced motion`);assert.equal(reduced[0].still,true);assert.equal(reduced[0].reduced,true);entry.checks++;
    // Typing input on Contact changes the frame (the comparison above is not vacuous).
    if(name==='wwwzard-contact'){
      const moved=await page.evaluate(()=>{window.mount('resolved',{night:0});window.player.seek(.3);const before=window.markup();window.player.dispatch('typing');window.player.setVariable('keyLeftX',.8);window.player.setVariable('keyLeftNX',-.8);window.player.seek(.8);return before!==window.markup();});
      assert.equal(moved,true,'Contact typing and keyboard variables change the resolved scene');
    }
    // Timing: resolve, controller construction and mount, alternating order, median of 7.
    report.timings[name]=await page.evaluate(async()=>{
      const {mountIllustration,createIllustrationController}=await import('/rt/index.js'),{illustrationFeatures}=await import('/rt/features.js');
      const scene=window.docs.resolved,stage=document.querySelector('#stage'),options={...illustrationFeatures,stepRate:240,autoplay:false,reducedMotion:false,hostMotion:false};
      const median=list=>list.sort((a,b)=>a-b)[list.length>>1],own=[],build=[],adopt=[];
      for(let i=0;i<7;i++){
        window.player?.dispose();window.player=null;
        let t=performance.now(),p=mountIllustration(stage,scene,options);own.push(performance.now()-t);p.dispose();
        t=performance.now();const controller=createIllustrationController(scene,{...illustrationFeatures,stepRate:240});build.push(performance.now()-t);
        t=performance.now();p=mountIllustration(stage,scene,{...options,controller});adopt.push(performance.now()-t);p.dispose();
      }
      return {mountWithOwnControllerMs:median(own),buildControllerMs:median(build),mountWithPrebuiltControllerMs:median(adopt)};
    });
    await page.evaluate(()=>{window.player?.dispose();window.player=null;});
  }
  assert.equal(await page.locator('#stage svg').count(),0,'disposal removes the SVG');
  assert.deepEqual(errors,[]);
}finally{await browser.close();}
const total=Object.values(report.scenes).reduce((sum,s)=>sum+s.checks,0);
console.log(JSON.stringify({sceneDir,total,...report},null,2));
