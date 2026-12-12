import assert from 'node:assert/strict';
import {writeFile} from 'node:fs/promises';
import {chromium} from '@playwright/test';
import {posecraftURL} from './helpers/server-url.mjs';
import {horseStep} from '../src/map-horse.js';

for(const gait of ['walk','run'])for(const front of [true,false])for(const side of [-1,1]){
  const steps=Array.from({length:100},(_,index)=>horseStep(gait,index/100,front,side,gait==='run'?2.4:1.71));
  assert.ok(steps.some(step=>step.lift>.16));
  assert.ok(steps.filter(step=>step.lift===0).length>=43);
  for(const [index,step] of steps.entries()){
    const next=steps[(index+1)%100];
    assert.ok(Math.abs(step.travel-next.travel)<.043);
    if(!step.lift&&!next.lift)assert.ok(next.travel<step.travel);
  }
}
const browser=await chromium.launch({channel:process.platform==='win32'?'chrome':undefined});
try{
  const page=await browser.newPage({viewport:{width:1280,height:800}}),errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  await page.goto(posecraftURL()+'/play.html');
  await page.waitForFunction(()=>window.mapPlay?.view.stats().characters?.mode==='3d');
  await page.evaluate(()=>{
    const {view}=mapPlay;view.zoomTo(4);view.followActor('hero');view.setActorPresentation('hero',{action:'idle',mounted:true});
  });
  await page.keyboard.down('d');await page.waitForTimeout(900);
  if(process.env.HORSE_REVIEW)await page.screenshot({path:process.env.HORSE_REVIEW+'-play.png'});
  await page.keyboard.up('d');
  const result=await page.evaluate(async()=>{
    const {map}=mapPlay,{createMapCharacterAtlas}=await import('/src/map-character-atlas.js');
    const hero=map.actors.find(actor=>actor.id==='hero');
    const atlas=await createMapCharacterAtlas(map,[hero],'./assets/map/characters/adventurer.gltf',()=>{});
    const canvas=document.createElement('canvas');canvas.width=1024;canvas.height=704;
    const context=canvas.getContext('2d',{willReadFrequently:true});
    let time=0,edges=0;
    function render(actor,mounted,reduced=false){
      atlas.prepare([{...hero,facing:0,...actor}],reduced,2,time+=200,new Map([['hero',{mounted,action:'idle',since:0}]]));
      const frame=atlas.frame('hero');
      return {...atlas.stats(),frame};
    }
    const normal=render({},false),original=normal.frame.image.toDataURL(),spec=normal.frame.spec;
    const mounted=render({},true),idle=mounted.frame.image.toDataURL();
    for(let row=0;row<4;row++)for(let index=0;index<8;index++){
      const {frame}=render({walking:row!==0,running:row>=2,phase:index*Math.PI/8,facing:row===3?-Math.PI/4:index*Math.PI/4},true);
      const left=index*128,top=row*176;
      context.drawImage(frame.image,frame.x,frame.y,128,176,left,top,128,176);
      const pixels=context.getImageData(left,top,128,176).data;
      for(let pixel=0;pixel<128*176;pixel++)if((pixel%128===0||pixel%128===127||pixel<128||pixel>=128*175)&&pixels[pixel*4+3])edges++;
    }
    const quiet=render({walking:true,phase:2},true,true).frame.image.toDataURL()===idle;
    const restored=render({},false),same=restored.frame.image.toDataURL()===original&&restored.frame.spec===spec;
    const jumping=render({jumping:true,jumpProgress:.55},true).drawCalls;
    const remount=render({},true).frame.image.toDataURL()===idle;
    atlas.dispose();
    return {image:canvas.toDataURL(),calls:[normal.drawCalls,mounted.drawCalls,restored.drawCalls,jumping],triangles:mounted.triangles-normal.triangles,edges,quiet,same,remount};
  });
  if(process.env.HORSE_REVIEW)await writeFile(process.env.HORSE_REVIEW+'.png',Buffer.from(result.image.split(',')[1],'base64'));
  delete result.image;console.log(result);
  assert.deepEqual(result.calls,[1,2,1,1]);assert.equal(result.edges,0);
  assert.ok(result.quiet&&result.same&&result.remount);assert.deepEqual(errors,[]);
}finally{await browser.close();}
