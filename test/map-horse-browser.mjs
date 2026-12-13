import assert from 'node:assert/strict';
import {writeFile} from 'node:fs/promises';
import {chromium} from '@playwright/test';
import {posecraftURL} from './helpers/server-url.mjs';
import {horseStep} from '../src/map-horse.js';

for(const gait of ['walk','run'])for(const front of [true,false])for(const side of [-1,1]){
  const stride=gait==='run'?4.8:3.42;
  const steps=Array.from({length:100},(_,index)=>horseStep(gait,index/100,front,side,stride));
  assert.ok(steps.some(step=>step.lift>.16));
  assert.ok(steps.filter(step=>step.lift===0).length>=(gait==='run'?32:42));
  for(const [index,step] of steps.entries()){
    const next=steps[(index+1)%100];
    assert.ok(Math.abs(step.travel-next.travel)<.05);
    if(!step.lift&&!next.lift)assert.ok(Math.abs(step.travel-next.travel-stride/100)<1e-8);
  }
}
const browser=await chromium.launch({channel:process.platform==='win32'?'chrome':undefined});
try{
  const page=await browser.newPage({viewport:{width:1280,height:800}}),errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  await page.goto(posecraftURL()+'/play.html');
  await page.waitForFunction(()=>window.mapPlay?.view.stats().characters?.mode==='3d');
  await page.locator('#loading').waitFor({state:'hidden'});
  await page.evaluate(()=>{
    const {view}=mapPlay;view.zoomTo(4);view.followActor('hero');view.setActorPresentation('hero',{action:'idle',mounted:true});
  });
  await page.keyboard.down('d');await page.waitForTimeout(300);
  await page.keyboard.press('Space');
  await page.waitForFunction(()=>{const hero=mapPlay.view.controller.actorPosition('hero');return hero.jumping&&hero.jumpProgress>.2;},null,{timeout:3000});
  if(process.env.HORSE_REVIEW)await page.screenshot({path:process.env.HORSE_REVIEW+'-play.png'});
  await page.keyboard.up('d');
  await page.waitForFunction(()=>!mapPlay.view.controller.actorPosition('hero').jumping);
  const result=await page.evaluate(async()=>{
    const {map}=mapPlay,{createMapCharacterAtlas}=await import('/src/map-character-atlas.js');
    const hero=map.actors.find(actor=>actor.id==='hero');
    const atlas=await createMapCharacterAtlas(map,[hero],'./assets/map/characters/adventurer.gltf',()=>{});
    const {drawMapActor}=await import('/src/map-character.js'),{projectMap}=await import('/src/map.js');
    const canvas=document.createElement('canvas');canvas.width=1024;canvas.height=1232;
    const context=canvas.getContext('2d',{willReadFrequently:true});
    let time=0,edges=0;
    function render(actor,mounted,reduced=false){
      atlas.prepare([{...hero,facing:0,...actor}],reduced,2,time+=200,new Map([['hero',{mounted,action:'idle',since:0}]]));
      const frame=atlas.frame('hero');
      return {...atlas.stats(),frame};
    }
    const normal=render({},false),original=normal.frame.image.toDataURL(),spec=normal.frame.spec;
    const mounted=render({},true),idle=mounted.frame.image.toDataURL();
    for(let row=0;row<6;row++)for(let index=0;index<8;index++){
      const {frame,drawCalls}=render({walking:row!==0,running:row>=2,phase:index*Math.PI/4,facing:row>=3?-Math.PI/4:index*Math.PI/4,jumping:row===4,jumpProgress:index/7,swimDepth:row===5?1:0},true);
      if(!frame.mounted||drawCalls!==2)throw Error('Missing mounted frame');
      const left=index*128,top=row*176;
      context.drawImage(frame.image,frame.x,frame.y,128,176,left,top,128,176);
      const pixels=context.getImageData(left,top,128,176).data;
      for(let pixel=0;pixel<128*176;pixel++)if((pixel%128===0||pixel%128===127||pixel<128||pixel>=128*175)&&pixels[pixel*4+3])edges++;
    }
    for(let index=0;index<8;index++){
      const actor={...hero,swimDepth:1,facing:index*Math.PI/4,walking:true},position=projectMap(map,actor);
      const {frame}=render(actor,true);
      context.save();context.fillStyle='#558999';context.fillRect(index*128,1056,128,176);
      context.translate(index*128+64-position.x,1160-position.y);
      drawMapActor(context,map,actor,hero,false,{time:time/1000,liveFrame:frame});context.restore();
    }
    const stillSwim=render({swimDepth:1},true,true).frame.image.toDataURL();
    const quiet=stillSwim!==idle&&render({swimDepth:1},true,true).frame.image.toDataURL()===stillSwim&&
      [{walking:true,phase:2},{jumping:true,jumpProgress:.5}].every(actor=>render(actor,true,true).frame.image.toDataURL()===idle);
    const restored=render({},false),same=restored.frame.image.toDataURL()===original&&restored.frame.spec===spec;
    for(const traversalAction of ['vault','climb-up','climb-down','hang','climb-ledge']){
      const {frame,drawCalls}=render({traversalAction,traversalProgress:.5},true);
      if(!frame.mounted||frame.hand||drawCalls!==2)throw Error(traversalAction);
    }
    const jumping=render({jumping:true,jumpProgress:.55},true).drawCalls;
    if(render({jumping:true,jumpProgress:.55},true).frame.image.toDataURL()===idle)throw Error('Missing jump tuck');
    if(render({swimDepth:1},true).frame.image.toDataURL()===render({swimDepth:1},true).frame.image.toDataURL())throw Error('Missing swim stroke');
    if(!render({},true).frame.mounted)throw Error('Missing horse on shore');
    if(render({rolling:true,rollProgress:.5},true).drawCalls!==2)throw Error('Mounted roll');
    const remount=render({},true).frame.image.toDataURL()===idle;
    atlas.dispose();
    return {image:canvas.toDataURL(),calls:[normal.drawCalls,mounted.drawCalls,restored.drawCalls,jumping],triangles:mounted.triangles-normal.triangles,edges,quiet,same,remount};
  });
  if(process.env.HORSE_REVIEW)await writeFile(process.env.HORSE_REVIEW+'.png',Buffer.from(result.image.split(',')[1],'base64'));
  delete result.image;console.log(result);
  assert.deepEqual(result.calls,[1,2,1,2]);assert.equal(result.edges,0);
  assert.ok(result.quiet&&result.same&&result.remount);assert.deepEqual(errors,[]);
}finally{await browser.close();}
