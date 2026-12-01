// Scene posters must equal what the runtime has painted when a website swaps the poster out.
// For each Wwwzard website scene and theme this mounts the built @posecraft/runtime in Edge
// the way the portfolio does (autoplay on, stepRate 240, reduced motion from the system,
// data-theme on <html> before mount, then setInput(night) right after mountIllustration
// returns) and snapshots the DOM at that moment: the documented swap. It checks the poster
// equals that DOM after normalization, that the first animation frame paints the same DOM,
// and that rasters match pixel for pixel at 1x and 2x DPR with the theme set on <html>, on a
// nearer wrapper that overrides <html>, and (light) with no theme attribute at all. At 1x it
// also hides both under a visibility:hidden parent and requires identical rasters.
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

// Ordinary page CSS that sets custom properties on svg elements must not change the poster.
const html=`<!doctype html><html><head><style>body{margin:0;background:#fff}body svg{--p0:red;--p3:red}.host{position:absolute;top:0}.host>svg{display:block;width:100%;height:100%}</style></head><body><div id="liveWrap"><div id="live" class="host"></div></div><div id="posterWrap"><div id="poster" class="host"></div></div><script type="module">import * as runtime from '/rt/index.js';import {illustrationFeatures} from '/rt/features.js';window.runtime=runtime;window.features=illustrationFeatures;</script></body></html>`;
const browser=await chromium.launch({headless:true,channel:'msedge'}),report=[];
const compare=(page,runtimePng,posterPng,width,height,scale)=>page.evaluate(async({runtimePng,posterPng,width,height,scale})=>{
  const load=async png=>createImageBitmap(await (await fetch('data:image/png;base64,'+png)).blob()),runtimeImage=await load(runtimePng),posterImage=await load(posterPng),w=width*scale,h=height*scale,gap=16*scale;
  const pixelsOf=image=>{const canvas=new OffscreenCanvas(w,h),ctx=canvas.getContext('2d',{willReadFrequently:true});ctx.drawImage(image,0,0);return ctx.getImageData(0,0,w,h).data;};
  const a=pixelsOf(runtimeImage),b=pixelsOf(posterImage);let pixels=0,max=0,painted=0;
  const out=new OffscreenCanvas(w*3+gap*2,h),octx=out.getContext('2d');octx.fillStyle='#fff';octx.fillRect(0,0,out.width,out.height);octx.drawImage(runtimeImage,0,0);octx.drawImage(posterImage,w+gap,0);
  const marks=octx.createImageData(w,h);
  for(let i=0;i<a.length;i+=4){const d=Math.max(Math.abs(a[i]-b[i]),Math.abs(a[i+1]-b[i+1]),Math.abs(a[i+2]-b[i+2]),Math.abs(a[i+3]-b[i+3]));if(a[i]!==255||a[i+1]!==255||a[i+2]!==255)painted++;if(d){pixels++;max=Math.max(max,d);}marks.data[i]=d?255:a[i]*.25+191;marks.data[i+1]=d?0:a[i+1]*.25+191;marks.data[i+2]=d?0:a[i+2]*.25+191;marks.data[i+3]=255;}
  octx.putImageData(marks,(w+gap)*2,0);
  const blob=await out.convertToBlob({type:'image/png'}),bytes=new Uint8Array(await blob.arrayBuffer());let binary='';for(let i=0;i<bytes.length;i+=32768)binary+=String.fromCharCode(...bytes.subarray(i,i+32768));
  return {pixels,max,painted,total:w*h,sideBySide:btoa(binary)};
},{runtimePng:runtimePng.toString('base64'),posterPng:posterPng.toString('base64'),width,height,scale});
const settle=async()=>{for(let i=0;i<2;i++)await new Promise(resolve=>requestAnimationFrame(resolve));};
try{
  for(const scale of [1,2]){
    const context=await browser.newContext({viewport:{width:1100,height:640},deviceScaleFactor:scale,reducedMotion:'no-preference'}),page=await context.newPage(),errors=[];
    page.on('pageerror',error=>errors.push(error.message));
    await page.route('http://poster.test/**',async route=>{const url=new URL(route.request().url());if(url.pathname==='/')return route.fulfill({contentType:'text/html',body:html});const file=path.resolve(dist,'.'+url.pathname.replace(/^\/rt/,''));if(!file.startsWith(dist+path.sep))return route.abort();return route.fulfill({contentType:'text/javascript',body:await fs.readFile(file)});});
    await page.goto('http://poster.test/');await page.waitForFunction(()=>window.runtime&&window.features);
    await page.evaluate(`window.settle=${settle.toString()}`);
    for(const {name,label,idPrefix,scene} of scenes){
      const poster=await exportScenePoster(scene,{idPrefix,label});
      assert.equal(poster.mode,'css',`${name} merges light and dark paint into one SVG`);
      assert.doesNotMatch(poster.svg,/<script|<animate|<set\b|\son\w+=|@keyframes|animation:/i,'poster is static');
      const again=await exportScenePoster(scene,{idPrefix,label});assert.equal(again.svg,poster.svg,'poster bytes are deterministic');
      const width=512,height=Math.round(width*scene.bounds.height/scene.bounds.width),clip={x:0,y:0,width,height};
      for(const [theme,night] of [['light',0],['dark',1]]){
        const result=await page.evaluate(async({scene,svg,theme,night,width,height,label})=>{
          const live=document.getElementById('live'),poster=document.getElementById('poster'),native=window.requestAnimationFrame,frame=()=>new Promise(resolve=>native.call(window,()=>resolve()));
          for(const element of [document.documentElement,liveWrap,posterWrap])delete element.dataset.theme;liveWrap.style.visibility=posterWrap.style.visibility='';
          document.documentElement.dataset.theme=theme;
          Object.assign(live.style,{left:'0px',width:width+'px',height:height+'px'});Object.assign(poster.style,{left:'0px',width:width+'px',height:height+'px'});live.style.display='block';poster.style.display='none';
          poster.replaceChildren();live.replaceChildren();
          const nightActors=scene.actors.filter(actor=>scene.packs[actor.pack]?.inputs?.night?.type==='number').map(actor=>actor.id);
          // The first animation frame's DOM. The player pauses right after it, so the rasters
          // capture exactly that frame.
          let painted=null,paintedTime=null,player;
          window.requestAnimationFrame=callback=>native.call(window,now=>{callback(now);if(painted===null&&player){painted=live.innerHTML;paintedTime=player.controller.time;player.pause();}});
          // Mount as the portfolio does, then set the theme input as subscribeNight does.
          player=window.runtime.mountIllustration(live,scene,{...window.features,stepRate:240,label,reducedMotion:'system',hostMotion:false});
          for(const actor of nightActors)player.setInput(actor,'night',night);
          // The documented swap moment: synchronously after mount and the theme input.
          const swap=live.innerHTML,swapTime=player.controller.time,playing=player.controller.playing;
          while(painted===null)await frame();
          window.requestAnimationFrame=native;
          poster.innerHTML=svg;await frame();await frame();
          window.lastPlayer=player;
          return {swap,painted,swapTime,paintedTime,playing};
        },{scene,svg:poster.svg,theme,night,width,height,label});
        assert.equal(result.playing,true,'mounted with autoplay');
        assert.equal(result.swapTime,0);assert.equal(result.paintedTime,0,'first painted frame is t=0');
        const expected=resolvePosterTheme(poster.svg,theme,{sorted:true});
        const swapDOM=canonicalPosterSVG(result.swap,{idPrefix,label,sorted:true});
        if(swapDOM!==expected){await fs.mkdir('test-results',{recursive:true});await fs.writeFile(`test-results/poster-${name}-${theme}-swap.svg`,swapDOM);await fs.writeFile(`test-results/poster-${name}-${theme}-poster.svg`,expected);}
        assert.ok(swapDOM===expected,`${name} ${theme}: poster DOM equals the runtime DOM at the swap (see test-results/poster-${name}-${theme}-*.svg)`);
        assert.equal(canonicalPosterSVG(result.painted,{idPrefix,label,sorted:true}),expected,`${name} ${theme}: the first animation frame paints the same DOM`);
        assert.equal(resolvePosterTheme(poster.variants[theme],theme,{sorted:true}),expected,`${name} ${theme}: static variant matches`);
        // Rasterize both at the same page position: Edge's tiled rasterization can move a
        // seam pixel when identical markup is placed elsewhere. The paused runtime host is
        // shown afresh before its capture, as the poster is: tiles left over from the
        // animation frame's partial repaint can dither gradients by one level.
        await page.evaluate(async()=>{live.style.display='none';await window.settle();live.style.display='block';await window.settle();});
        const runtimeShot=await page.screenshot({clip,type:'png'});
        const other=theme==='light'?'dark':'light',placements=[['html',theme,null],['wrapper',other,theme],...(theme==='light'?[['none',null,null]]:[])];
        for(const [placement,htmlTheme,wrapperTheme] of placements){
          await page.evaluate(async({htmlTheme,wrapperTheme})=>{const set=(element,value)=>{if(value)element.dataset.theme=value;else delete element.dataset.theme;};set(document.documentElement,htmlTheme);set(posterWrap,wrapperTheme);live.style.display='none';poster.style.display='block';await window.settle();},{htmlTheme,wrapperTheme});
          // Identical markup can still rasterize differently: under load Edge re-rasters some 256-pixel tiles
          // with different gradient dithering (banded deltas of 1-5) or the capture lands mid-repaint. Repaint
          // both hosts afresh and recapture before calling it a difference; a real one survives every attempt.
          let diff=await compare(page,runtimeShot,await page.screenshot({clip,type:'png'}),width,height,scale),attempts=1;
          for(;diff.pixels&&attempts<4;attempts++){
            await page.evaluate(async theme=>{delete posterWrap.dataset.theme;document.documentElement.dataset.theme=theme;poster.style.display='none';live.style.display='none';await window.settle();live.style.display='block';await window.settle();},theme);
            const freshRuntime=await page.screenshot({clip,type:'png'});
            await page.evaluate(async({htmlTheme,wrapperTheme})=>{const set=(element,value)=>{if(value)element.dataset.theme=value;else delete element.dataset.theme;};set(document.documentElement,htmlTheme);set(posterWrap,wrapperTheme);live.style.display='none';await window.settle();poster.style.display='block';await window.settle();},{htmlTheme,wrapperTheme});
            diff=await compare(page,freshRuntime,await page.screenshot({clip,type:'png'}),width,height,scale);
          }
          if(attempts>1&&!diff.pixels)console.log(`${name} ${theme} @${scale}x on ${placement}: raster settled after ${attempts} captures`);
          if(evidence&&placement==='html')await fs.writeFile(path.join(evidence,`${name}-${theme}-${scale}x-runtime-poster-diff.png`),Buffer.from(diff.sideBySide,'base64'));
          assert.equal(diff.pixels,0,`${name} ${theme} @${scale}x, theme on ${placement}: poster raster equals the runtime at the swap (max channel delta ${diff.max})`);
          report.push({scene:name,theme,dpr:scale,themeOn:placement,domEqual:true,captures:attempts,differentPixels:diff.pixels,maxChannelDelta:diff.max,pixels:diff.total});
        }
        if(scale===1){
          // Host CSS such as [data-posecraft-ready=false] .runtime{visibility:hidden} must affect both alike.
          const shoot=async target=>{await page.evaluate(async({theme,target})=>{delete posterWrap.dataset.theme;document.documentElement.dataset.theme=theme;liveWrap.style.visibility=posterWrap.style.visibility='hidden';live.style.display=target==='live'?'block':'none';poster.style.display=target==='poster'?'block':'none';await window.settle();},{theme,target});return page.screenshot({clip,type:'png'});};
          const hidden=await compare(page,await shoot('live'),await shoot('poster'),width,height,scale);
          await page.evaluate(()=>{liveWrap.style.visibility=posterWrap.style.visibility='';});
          if(evidence)await fs.writeFile(path.join(evidence,`${name}-${theme}-hidden-parent-diff.png`),Buffer.from(hidden.sideBySide,'base64'));
          assert.equal(hidden.pixels,0,`${name} ${theme}: a visibility:hidden parent affects the poster and the runtime identically (max channel delta ${hidden.max})`);
          report.push({scene:name,theme,hiddenParent:true,differentPixels:hidden.pixels,stillPaintedPixels:hidden.painted});
        }
        await page.evaluate(()=>window.lastPlayer?.dispose());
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
