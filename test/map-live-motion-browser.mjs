import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
import {chromium} from '@playwright/test';
import {posecraftURL} from './helpers/server-url.mjs';

const base=posecraftURL(),browser=await chromium.launch(process.platform==='win32'?{channel:'msedge'}:{});
try{
  const page=await browser.newPage({viewport:{width:820,height:620}}),errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  await page.goto(base+'/play.html?renderer=canvas2d');
  await page.waitForFunction(()=>window.mapPlay?.view.stats().characters?.mode==='3d');
  await page.evaluate(async()=>{
    const {view,map,townLife}=mapPlay;
    await view.ready;townLife?.dispose();
    const state=view.controller.snapshot(),fence=map.props.find(prop=>prop.id==='pasture-north-west-a');
    Object.assign(state.actors.find(actor=>actor.id==='hero'),{x:fence.x+1.5,y:fence.y-1.45});
    view.controller.restore(state);view.stopFollowing();view.zoomTo(4);view.panTo(fence.x+1.5,fence.y+.42);
  });
  await page.waitForTimeout(1200);
  const review=await page.evaluate(async()=>{
    const {view,map}=mapPlay,fence=map.props.find(prop=>prop.id==='pasture-north-west-a');
    const canvas=document.querySelector('#game canvas'),result=document.createElement('canvas');
    result.width=1200;result.height=840;const context=result.getContext('2d');
    let index=0,contact=false,done=false;
    const move=view.moveTo('hero',{x:fence.x+1.5,y:fence.y+2}).finally(()=>{done=true;});
    view.stopFollowing();
    const deadline=performance.now()+10000;
    while(!done){
      if(performance.now()>deadline)throw Error('Vault timed out');
      await new Promise(requestAnimationFrame);
      const hero=view.controller.actorPosition('hero');
      if(hero.supportContact)contact=true;
      if(hero.jumping&&hero.jumpProgress>=index/15&&index<15){
        context.drawImage(canvas,290,110,240,280,index%5*240,Math.floor(index/5)*280,240,280);index++;
      }
    }
    await move;
    return {image:result.toDataURL(),index,contact};
  });
  await mkdir('test-results',{recursive:true});
  await writeFile('test-results/live-fence.png',Buffer.from(review.image.split(',')[1],'base64'));
  assert.ok(review.contact&&review.index>=10,JSON.stringify([review.index,review.contact]));
  await page.evaluate(async()=>{
    const {createMapSceneryChunks}=await import('/src/map-scenery-chunks.js');
    const rect={x:0,y:0,width:512,height:512};
    const chunks=createMapSceneryChunks({props:[{id:'wall',kind:'decoration',x:0,y:0,width:1,height:1,cliffBounds:rect}]},document,{
      drawShadow(){},drawProp(context){context.fillRect(0,0,512,512);}
    });
    const canvas=document.createElement('canvas');canvas.width=canvas.height=300;
    const context=canvas.getContext('2d',{willReadFrequently:true});
    for(const scale of [.555,.45]){
      context.reset();context.setTransform(scale,0,0,scale,.3,.6);
      const transform=context.getTransform().toString();
      chunks.draw(context,rect,{}, {scale,budgetMs:100});
      if(context.getTransform().toString()!==transform)throw Error('Lost scenery transform');
      const size=Math.floor(scale*512)-6,pixels=context.getImageData(3,3,size,size).data;
      for(let offset=3;offset<pixels.length;offset+=4)if(pixels[offset]!==255)throw Error('Scenery seam at '+scale);
    }
    chunks.dispose();
  });
  const cast=await page.evaluate(async()=>{
    const {view,map}=mapPlay;view.pause();
    const {createMapCharacterAtlas}=await import('/src/map-character-atlas.js');
    const atlas=await createMapCharacterAtlas(map,map.actors,'/assets/map/characters/adventurer.gltf',()=>{});
    const actors=map.actors.map(actor=>({...actor,facing:0,phase:0})),hero=actors.find(actor=>actor.id==='hero');
    const canvas=document.createElement('canvas');canvas.width=128;canvas.height=176;
    const context=canvas.getContext('2d',{willReadFrequently:true});
    function sample(id){
      const frame=atlas.frame(id);
      context.clearRect(0,0,128,176);context.drawImage(frame.image,frame.x,frame.y,128,176,0,0,128,176);
      if(!context.getImageData(0,0,128,176).data.some(value=>value))throw Error('Empty frame: '+id);
      return canvas.toDataURL();
    }
    atlas.prepare(actors,false,2,0);
    const idle=new Map(actors.map(actor=>[actor.id,sample(actor.id)]));
    const states=new Map(actors.map(actor=>[actor.id,{action:actor.npc?.species==='child'?'play-ball':'graze',since:0}]));
    atlas.prepare(actors,false,2,180,states);
    for(const actor of actors)if(['child','cow','chicken','sheep'].includes(actor.npc?.species)&&idle.get(actor.id)===sample(actor.id))throw Error(actor.id);
    atlas.prepare(actors,true,2,250,states);
    for(const actor of actors)if(idle.get(actor.id)!==sample(actor.id))throw Error('Reduced motion: '+actor.id);
    const poses=new Set();
    for(const state of [{jumping:true,jumpProgress:.5},{rolling:true,rollProgress:.5},{swimDepth:1},...['vault','hang','climb-ledge','climb-up','climb-down'].map(traversalAction=>({traversalAction,traversalProgress:.37}))]){
      atlas.prepare([{...hero,...state}],false,2,400);
      const frame=atlas.frame(hero.id);
      if(['vault','hang','climb-ledge'].includes(state.traversalAction)&&!(frame.hand?.x>0&&frame.hand.x<128&&frame.hand.y>0&&frame.hand.y<176))throw Error('Missing wrist contact');
      poses.add(sample(hero.id));
    }
    atlas.prepare([hero],false,2,600);
    const recovered=sample(hero.id)===idle.get(hero.id);
    const walk={...hero,walking:true,phase:1.4};
    if(!atlas.prepare([walk],false,.45,620))throw Error('Missing walk blend');
    atlas.prepare([walk],false,.45,676);
    const middle=sample(hero.id);
    if(middle===idle.get(hero.id))throw Error('Frozen walk blend');
    if(!atlas.prepare([hero],false,.45,680)||sample(hero.id)!==middle)throw Error('Interrupted transition snapped');
    if(atlas.prepare([hero],false,.45,805)||sample(hero.id)!==idle.get(hero.id))throw Error('Blend did not settle');
    const villagers=actors.filter(actor=>actor.appearance?.kind==='villager');
    const lineup=document.createElement('canvas');lineup.width=villagers.length*128;lineup.height=176*4;
    const brush=lineup.getContext('2d');brush.fillStyle='#d6dfc6';brush.fillRect(0,0,lineup.width,lineup.height);
    for(const [row,facing] of [0,Math.PI/4,-Math.PI/4,Math.PI].entries()){
      atlas.prepare(villagers.map(actor=>({...actor,facing,walking:row>1,phase:row*1.4})),false,2,0);
      villagers.forEach(({id},index)=>{const frame=atlas.frame(id);brush.drawImage(frame.image,frame.x,frame.y,128,176,index*128,row*176,128,176);});
    }
    const {drawCalls,triangles}=atlas.stats();
    atlas.dispose();return {actors:idle.size,motions:poses.size,recovered,drawCalls,triangles,lineup:lineup.toDataURL()};
  });
  await writeFile('test-results/villager-sculpt.png',Buffer.from(cast.lineup.split(',')[1],'base64'));delete cast.lineup;
  assert.equal(cast.drawCalls,8);assert.ok(cast.triangles<25000);
  assert.equal(cast.actors,17);assert.equal(cast.motions,8);assert.ok(cast.recovered);assert.deepEqual(errors,[]);
  console.log(cast);
  await page.setViewportSize({width:1440,height:900});
  await page.goto(base+'/map-editor.html?template=town');
  await page.check('[data-rig]');
  async function author(action,region,redesign=false){
    await page.click('[data-edit-pose]');
    await page.waitForSelector('dialog [data-apply]:enabled',{timeout:8000});
    await page.selectOption('dialog [name=clip]',action);
    const pixels=()=>page.locator('dialog canvas').evaluate(canvas=>canvas.toDataURL());
    const original=await pixels();
    await page.click('dialog [data-mode=sculpt]');
    const slider=page.locator(`dialog [name=${region}]`);
    await slider.press('End');assert.notEqual(await pixels(),original);
    await page.click('dialog [data-clear-shape]');assert.equal(await pixels(),original);
    await slider.press('End');
    if(redesign){
      await page.locator('dialog').screenshot({path:'test-results/sculpt-dialog.png'});
      const before=await pixels();await page.selectOption('dialog [name=design]','mill');assert.notEqual(await pixels(),before);
    }
    await page.click('dialog [data-mode=pose]');
    const initial=await pixels();
    await page.locator('dialog [name=head]').press('End');
    const scaled=await pixels();assert.notEqual(scaled,initial);
    await page.locator('dialog [name=turn]').press('End');
    const posed=await pixels();assert.notEqual(posed,scaled);
    await page.click('dialog [data-remove]');assert.equal(await pixels(),scaled);
    await page.locator('dialog [name=turn]').press('End');assert.equal(await pixels(),posed);
    await page.click('dialog [data-apply]');
    await page.click('[data-edit-pose]');
    await page.selectOption('dialog [name=clip]',action);
    assert.equal(await page.inputValue('dialog [name=turn]'),'30');
    await page.click('dialog [data-mode=sculpt]');assert.equal(await slider.inputValue(),'25');
    await page.click('dialog [data-clear-shape]');
    await page.click('dialog [data-reset]');await page.click('dialog [data-cancel]');
  }
  await author('jump','waist');
  await page.fill('[data-blend]','155');await page.keyboard.press('Tab');
  await page.selectOption('[data-character]','npc-farmer');await page.check('[data-rig]');
  await page.click('[data-action="undo"]');assert.equal(await page.isChecked('[data-rig]'),false);
  await page.click('[data-action="redo"]');assert.equal(await page.isChecked('[data-rig]'),true);
  await author('walk','jaw',true);
  await page.selectOption('[data-character]','cow-1');await page.check('[data-rig]');
  await author('walk','belly');
  const download=page.waitForEvent('download');await page.click('[data-action="save"]');
  const file=await (await download).path();
  await page.goto(base+'/map-editor.html');
  await page.uncheck('[data-rig]');
  await page.setInputFiles('[data-input="load"]',file);
  await page.waitForFunction(()=>document.querySelector('[data-blend]').value==='155');
  await page.goto(base+'/play.html?draft=1');
  await page.waitForFunction(()=>window.mapPlay?.view.stats().characters?.mode==='3d');
  assert.deepEqual(await page.evaluate(()=>mapPlay.map.actors.filter(actor=>actor.motion).map(actor=>actor.motion.sculpt)),[{waist:25},{jaw:25},{belly:25}]);
  assert.equal(await page.evaluate(()=>mapPlay.map.actors.find(actor=>actor.id==='npc-farmer').appearance.design),'mill');
  assert.deepEqual(await page.evaluate(()=>mapPlay.map.actors.filter(actor=>actor.motion).map(({id,motion})=>[id,motion.blendMs,motion.head,motion.poses[id==='hero'?'jump':'walk'][0].turn])),[['hero',155,115,30],['npc-farmer',110,115,30],['cow-1',110,115,30]]);
  const sheet=await page.evaluate(async()=>{
    const {map,view}=mapPlay;view.pause();
    const {characterLoader}=await import('/src/map-character-loader.js');
    const atlas=await characterLoader(map)(map,()=>{});
    const actors=map.actors.filter(actor=>actor.motion);
    const canvas=document.createElement('canvas');canvas.width=11*88;canvas.height=3*121;
    const context=canvas.getContext('2d');context.fillStyle='#d2decb';context.fillRect(0,0,canvas.width,canvas.height);
    for(let index=0;index<=10;index++){
      const progress=index/10;
      atlas.prepare(actors.map(actor=>({...actor,facing:0,walking:actor.id!=='hero',jumping:actor.id==='hero',jumpProgress:progress,phase:progress*Math.PI*2})),false,2,index*100);
      actors.forEach((actor,row)=>{
        const frame=atlas.frame(actor.id);
        context.drawImage(frame.image,frame.x,frame.y,128,176,index*88,row*121,88,121);
      });
    }
    atlas.dispose();return canvas.toDataURL();
  });
  await writeFile('test-results/authored-poses.png',Buffer.from(sheet.split(',')[1],'base64'));
  assert.deepEqual(errors,[]);
}finally{await browser.close();}
