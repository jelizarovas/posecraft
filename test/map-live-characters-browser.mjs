import assert from 'node:assert/strict';
import {chromium} from '@playwright/test';
import {posecraftURL} from './helpers/server-url.mjs';
import {stubViteClient} from './helpers/vite-client-stub.mjs';

const base=posecraftURL(),phone=process.env.MAP_PERF_PHONE==='1';
const browser=await chromium.launch(process.platform==='win32'?{channel:'msedge'}:{});
try{
  const page=await browser.newPage(phone?{viewport:{width:390,height:844},deviceScaleFactor:2,hasTouch:true}:{viewport:{width:1440,height:900}});
  await stubViteClient(page);
  const errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  if(phone)await (await page.context().newCDPSession(page)).send('Emulation.setCPUThrottlingRate',{rate:4});
  await page.addInitScript(()=>{
    const getContext=HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext=function(type,options){
      const context=getContext.call(this,type,options);
      if(type==='webgl2'&&options?.preserveDrawingBuffer)window.atlas=context;
      return context;
    };
  });
  for(const [renderer,characters] of [['canvas2d','sprites'],['canvas2d','3d'],['webgl2','3d']]){
    await page.goto(`${base}/play.html?renderer=${renderer}&characters=${characters}`);
    await page.waitForFunction(()=>window.mapPlay?.view.stats().characters?.mode!=='loading'&&window.mapPlay?.view.stats().characters);
    assert.equal(await page.evaluate(()=>mapPlay.view.stats().characters.mode),characters);
    if(characters==='sprites')assert.equal(await page.evaluate(()=>!!window.atlas),false);
    for(const zoom of [2.5,1,.45]){
      await page.evaluate(zoom=>{mapPlay.view.stopFollowing();mapPlay.view.zoomTo(zoom);mapPlay.view.panTo(64,64);},zoom);
      await page.waitForTimeout(1800);
      const sample=await page.evaluate(()=>new Promise(resolve=>{
        const {view}=mapPlay,start=performance.now(),paints=[],poses=[],intervals=[];
        let previous,frame;
        function measure(now){
          const elapsed=now-start,stats=view.frameTiming();
          if(stats.drawnFrames!==frame){
            if(previous!==undefined)intervals.push(now-previous);
            previous=now;frame=stats.drawnFrames;paints.push(stats.paintMs);poses.push(stats.characters.paintMs??0);
          }
          if(elapsed<3500){view.panTo(64+4*Math.sin(elapsed*.002),64+3*Math.cos(elapsed*.002));requestAnimationFrame(measure);return;}
          const p95=values=>values.sort((first,second)=>first-second)[Math.floor(values.length*.95)];
          const {renderer,gpu}=view.stats();
          resolve({renderer,active:stats.characters.active,updates:stats.characters.updates,textureBytes:gpu?.textureBytes,fps:Math.round(1000*intervals.length/(previous-start)),paint95:p95(paints),pose95:p95(poses),interval95:p95(intervals),over17:intervals.filter(value=>value>17).length});
        }
        requestAnimationFrame(measure);
      }));
      console.log(JSON.stringify({phone,characters,zoom,...sample}));
      assert.equal(sample.renderer,renderer);
      if(characters==='3d'&&zoom===1){assert.ok(sample.active>1);assert.ok(sample.updates>1);}
    }
    if(characters==='3d'){
      await page.evaluate(()=>window.atlas.getExtension('WEBGL_lose_context').loseContext());
      await page.waitForFunction(()=>mapPlay.view.stats().characters.mode==='sprites');
    }
    await page.evaluate(()=>{mapPlay.townLife?.dispose();mapPlay.view.dispose();});
  }
  assert.deepEqual(errors,[]);
}finally{await browser.close();}
