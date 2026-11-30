// Scene posters must equal the runtime's first painted frame. For each Wwwzard website scene
// and theme this mounts the built @posecraft/runtime in Edge, snapshots the DOM the first
// animation frame paints, and compares it with the poster after both are normalized. It then
// compares rasters of the frozen first frame and the inline poster at 1x and 2x DPR.
// PORTFOLIO_SCENES=<dir> uses a website's exported *.scene.json instead of the repository
// factories; POSTER_EVIDENCE=<dir> writes the posters and side-by-side PNGs.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {gzipSync} from 'node:zlib';
import {chromium} from '@playwright/test';
import {exportScenePoster,canonicalPosterSVG,resolvePosterTheme} from '../src/scene-poster.js';
import {createWwwzardHomeScene} from '../examples/wwwzard-home.js';
import {createWwwzardContactScene} from '../examples/wwwzard-contact.js';
import {createWwwzardStoriesScene} from '../examples/wwwzard-stories.js';
import {createWwwzardProjectsScene} from '../examples/wwwzard-projects.js';

const dist=path.resolve('packages/runtime/dist'),sceneDir=process.env.PORTFOLIO_SCENES,evidence=process.env.POSTER_EVIDENCE&&path.resolve(process.env.POSTER_EVIDENCE);
const entries=[
  ['home','wwwzard',createWwwzardHomeScene,'Wwwzard working at his laptop'],
  ['contact','wwwzard-contact',createWwwzardContactScene,'Wwwzard contact illustration'],
  ['stories','wwwzard-stories',createWwwzardStoriesScene,'Wwwzard stories illustration'],
  ['projects','wwwzard-projects',createWwwzardProjectsScene,'Wwwzard projects illustration'],
];
const scenes=[];
for(const [name,file,create,label] of entries)scenes.push({name,label,idPrefix:`wwz-${name}`,scene:sceneDir?JSON.parse(await fs.readFile(path.join(sceneDir,`${file}.scene.json`),'utf8')):create()});
if(evidence)await fs.mkdir(evidence,{recursive:true});

const html=`<!doctype html><html><head><style>body{margin:0;background:#fff}.host{position:absolute;top:0}.host>svg{display:block;width:100%;height:100%}</style></head><body><div id="live" class="host"></div><div id="poster" class="host"></div><script type="module">import * as runtime from '/rt/index.js';import {illustrationFeatures} from '/rt/features.js';window.runtime=runtime;window.features=illustrationFeatures;</script></body></html>`;
const browser=await chromium.launch({headless:true,channel:'msedge'}),report=[];
try{
  for(const scale of [1,2]){
    const context=await browser.newContext({viewport:{width:1100,height:640},deviceScaleFactor:scale,reducedMotion:'no-preference'}),page=await context.newPage(),errors=[];
    page.on('pageerror',error=>errors.push(error.message));
    await page.route('http://poster.test/**',async route=>{const url=new URL(route.request().url());if(url.pathname==='/')return route.fulfill({contentType:'text/html',body:html});const file=path.resolve(dist,'.'+url.pathname.replace(/^\/rt/,''));if(!file.startsWith(dist+path.sep))return route.abort();return route.fulfill({contentType:'text/javascript',body:await fs.readFile(file)});});
    await page.goto('http://poster.test/');await page.waitForFunction(()=>window.runtime&&window.features);
    for(const {name,label,idPrefix,scene} of scenes){
      const poster=await exportScenePoster(scene,{idPrefix,label});
      assert.equal(poster.mode,'css',`${name} merges light and dark paint into one SVG`);
      assert.doesNotMatch(poster.svg,/<script|<animate|<set\b|\son\w+=|@keyframes|animation:/i,'poster is static');
      const again=await exportScenePoster(scene,{idPrefix,label});assert.equal(again.svg,poster.svg,'poster bytes are deterministic');
      const width=512,height=Math.round(width*scene.bounds.height/scene.bounds.width);
      for(const [theme,night] of [['light',0],['dark',1]]){
        const result=await page.evaluate(async({scene,svg,theme,night,width,height,label})=>{
          const live=document.getElementById('live'),poster=document.getElementById('poster'),native=window.requestAnimationFrame,frame=()=>new Promise(resolve=>native.call(window,()=>resolve()));
          document.documentElement.dataset.theme=theme;
          Object.assign(live.style,{left:'0px',width:width+'px',height:height+'px'});Object.assign(poster.style,{left:'0px',width:width+'px',height:height+'px'});live.style.display='block';poster.style.display='none';
          poster.replaceChildren();live.replaceChildren();
          const nightActors=scene.actors.filter(actor=>scene.packs[actor.pack]?.inputs?.night?.type==='number').map(actor=>actor.id);
          // The DOM the first animation frame paints, as a website mounts it: night is set
          // right after mount, before the first frame.
          let painted=null,times=[];
          window.requestAnimationFrame=callback=>native.call(window,now=>{callback(now);if(painted===null&&live.firstElementChild){painted=live.innerHTML;times.push(player.controller.time);}});
          let player=window.runtime.mountIllustration(live,scene,{...window.features,stepRate:240,label,reducedMotion:false,hostMotion:false});
          for(const actor of nightActors)player.setInput(actor,'night',night);
          while(painted===null)await frame();
          window.requestAnimationFrame=native;player.dispose();
          // A frozen first frame for rasters: autoplay off renders the same t=0 frame now.
          player=window.runtime.mountIllustration(live,scene,{...window.features,stepRate:240,label,reducedMotion:false,hostMotion:false,autoplay:false});
          for(const actor of nightActors)player.setInput(actor,'night',night);
          const frozen=live.innerHTML,time=player.controller.time;
          poster.innerHTML=svg;await frame();await frame();
          window.lastPlayer=player;
          return {painted,frozen,paintedTime:times[0],frozenTime:time};
        },{scene,svg:poster.svg,theme,night,width,height,label});
        assert.equal(result.paintedTime,0,'first painted frame is t=0');assert.equal(result.frozenTime,0);
        const expected=resolvePosterTheme(poster.svg,theme,{sorted:true});
        const paintedDOM=canonicalPosterSVG(result.painted,{idPrefix,label,sorted:true});
        if(paintedDOM!==expected){await fs.mkdir('test-results',{recursive:true});await fs.writeFile(`test-results/poster-${name}-${theme}-runtime.svg`,paintedDOM);await fs.writeFile(`test-results/poster-${name}-${theme}-frozen.svg`,canonicalPosterSVG(result.frozen,{idPrefix,label,sorted:true}));await fs.writeFile(`test-results/poster-${name}-${theme}-poster.svg`,expected);}
        assert.ok(paintedDOM===expected,`${name} ${theme}: poster DOM equals the runtime's first painted DOM (see test-results/poster-${name}-${theme}-*.svg)`);
        assert.equal(canonicalPosterSVG(result.frozen,{idPrefix,label,sorted:true}),expected,`${name} ${theme}: frozen first frame matches`);
        assert.equal(resolvePosterTheme(poster.variants[theme],theme,{sorted:true}),expected,`${name} ${theme}: static variant matches`);
        // Rasterize both at the same page position: Edge's tiled rasterization can move a
        // seam pixel when identical markup is placed elsewhere.
        const clip={x:0,y:0,width,height},runtimeShot=await page.screenshot({clip,type:'png'});
        await page.evaluate(async()=>{live.style.display='none';poster.style.display='block';for(let i=0;i<2;i++)await new Promise(resolve=>requestAnimationFrame(resolve));});
        const posterShot=await page.screenshot({clip,type:'png'});
        const diff=await page.evaluate(async({runtimePng,posterPng,width,height,scale})=>{
          const load=async png=>createImageBitmap(await (await fetch('data:image/png;base64,'+png)).blob()),runtimeImage=await load(runtimePng),posterImage=await load(posterPng),w=width*scale,h=height*scale,gap=16*scale;
          const pixelsOf=image=>{const canvas=new OffscreenCanvas(w,h),ctx=canvas.getContext('2d',{willReadFrequently:true});ctx.drawImage(image,0,0);return ctx.getImageData(0,0,w,h).data;};
          const a=pixelsOf(runtimeImage),b=pixelsOf(posterImage);let pixels=0,max=0;
          const out=new OffscreenCanvas(w*3+gap*2,h),octx=out.getContext('2d');octx.fillStyle='#fff';octx.fillRect(0,0,out.width,out.height);octx.drawImage(runtimeImage,0,0);octx.drawImage(posterImage,w+gap,0);
          const marks=octx.createImageData(w,h);
          for(let i=0;i<a.length;i+=4){const d=Math.max(Math.abs(a[i]-b[i]),Math.abs(a[i+1]-b[i+1]),Math.abs(a[i+2]-b[i+2]),Math.abs(a[i+3]-b[i+3]));if(d){pixels++;max=Math.max(max,d);}marks.data[i]=d?255:a[i]*.25+191;marks.data[i+1]=d?0:a[i+1]*.25+191;marks.data[i+2]=d?0:a[i+2]*.25+191;marks.data[i+3]=255;}
          octx.putImageData(marks,(w+gap)*2,0);
          const blob=await out.convertToBlob({type:'image/png'}),bytes=new Uint8Array(await blob.arrayBuffer());let binary='';for(let i=0;i<bytes.length;i+=32768)binary+=String.fromCharCode(...bytes.subarray(i,i+32768));
          return {pixels,max,total:w*h,sideBySide:btoa(binary)};
        },{runtimePng:runtimeShot.toString('base64'),posterPng:posterShot.toString('base64'),width,height,scale});
        await page.evaluate(()=>window.lastPlayer?.dispose());
        if(evidence)await fs.writeFile(path.join(evidence,`${name}-${theme}-${scale}x-runtime-poster-diff.png`),Buffer.from(diff.sideBySide,'base64'));
        assert.equal(diff.pixels,0,`${name} ${theme} @${scale}x: poster raster equals the runtime's first frame (max channel delta ${diff.max})`);
        report.push({scene:name,theme,dpr:scale,domEqual:true,differentPixels:diff.pixels,maxChannelDelta:diff.max,pixels:diff.total});
      }
      if(evidence&&scale===1){
        await fs.writeFile(path.join(evidence,`${name}.poster.svg`),poster.svg);
        for(const theme of ['light','dark'])await fs.writeFile(path.join(evidence,`${name}.${theme}.svg`),poster.variants[theme]);
      }
      if(scale===1)report.push({scene:name,poster:{bytes:Buffer.byteLength(poster.svg),gzip:gzipSync(poster.svg,{level:9}).byteLength},light:{bytes:Buffer.byteLength(poster.variants.light),gzip:gzipSync(poster.variants.light,{level:9}).byteLength},dark:{bytes:Buffer.byteLength(poster.variants.dark),gzip:gzipSync(poster.variants.dark,{level:9}).byteLength}});
    }
    assert.deepEqual(errors,[]);await context.close();
  }
}finally{await browser.close();}
for(const row of report)console.log(JSON.stringify(row));
