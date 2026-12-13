import assert from 'node:assert/strict';
import {writeFile} from 'node:fs/promises';
import {chromium} from '@playwright/test';
import {posecraftURL} from './helpers/server-url.mjs';

const browser=await chromium.launch({channel:process.platform==='win32'?'chrome':undefined});
try{
  const page=await browser.newPage({hasTouch:true}),errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  await page.goto(posecraftURL()+'/play.html');
  await page.waitForFunction(()=>window.mapPlay?.view.stats().characters?.mode==='3d');
  const review=await page.evaluate(async()=>{
    const {view,map}=mapPlay;
    await view.ready;
    const {createMapCharacterAtlas}=await import('/src/map-character-atlas.js');
    const actor=map.actors.find(actor=>actor.id==='npc-farmer');
    const atlas=await createMapCharacterAtlas(map,[actor],'./assets/map/characters/adventurer.gltf',()=>{});
    const canvas=document.createElement('canvas');canvas.width=1024;canvas.height=704;
    const context=canvas.getContext('2d'),calls=[];
    context.fillStyle='#779553';context.fillRect(0,0,1024,704);
    for(let row=0;row<5;row++)for(let index=0;index<8;index++){
      const state={action:['till','till','harvest','carry','idle'][row],carrying:row===3?'wheelbarrow':null,since:0};
      atlas.prepare([{...actor,walking:row===3,gait:'walk',phase:index*.78,facing:index*Math.PI/4}],false,2,1000+row*500+index*.01,new Map([[actor.id,state]]));
      const frame=atlas.frame(actor.id);
      if(!index)calls.push(atlas.stats().drawCalls);
      context.drawImage(frame.image,frame.x,frame.y,128,176,index*128,row*176,128,176);
    }
    atlas.dispose();return {image:canvas.toDataURL(),calls};
  });
  if(process.env.TOOL_REVIEW)await writeFile(process.env.TOOL_REVIEW,Buffer.from(review.image.split(',')[1],'base64'));
  assert.deepEqual(review.calls,[2,2,3,3,1]);
  await page.evaluate(async()=>{
    const {view}=mapPlay,state=view.controller.snapshot();
    const herder=state.actors.find(actor=>actor.id==='npc-herder');
    Object.assign(state.actors.find(actor=>actor.id==='hero'),{x:herder.x+.95,y:herder.y,facing:Math.PI});
    await view.controller.restore(state);view.zoomTo(3);view.focusActor('npc-herder');
  });
  const waitAction=action=>page.waitForFunction(expected=>mapPlay.townLife.state().actors['npc-herder'].action===expected,action,{timeout:6000});
  await page.keyboard.press('e');
  await waitAction('social');
  if(process.env.TOOL_REVIEW)await page.screenshot({path:process.env.TOOL_REVIEW+'.world.png'});
  await waitAction('idle');
  const point=await page.evaluate(()=>mapPlay.view.mapToScreen(mapPlay.view.controller.actorPosition('npc-herder')));
  await page.touchscreen.tap(point.x,point.y-40);
  await page.locator('[data-go=hello]').tap({timeout:3000});
  await waitAction('social');
  assert.deepEqual(errors,[]);
}finally{await browser.close();}
