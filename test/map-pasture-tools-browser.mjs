import assert from 'node:assert/strict';
import {writeFile} from 'node:fs/promises';
import {chromium} from '@playwright/test';
import {suiteServer} from './helpers/server-url.mjs';

const server=await suiteServer('pasture-tools',{server:{host:'0.0.0.0'},optimizeDeps:{entries:['play.html']}});
const browser=await chromium.launch(process.platform==='win32'?{channel:'msedge'}:{});
try{
  const page=await browser.newPage(),errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  await page.goto(server.base+'/play.html?characters=sprites');
  await page.waitForFunction(()=>window.mapPlay?.map);
  const review=await page.evaluate(async()=>{
    const {map,view}=mapPlay;view.pause();
    const {createMapCharacterAtlas}=await import('/src/map-character-atlas.js');
    const actor={...map.actors.find(actor=>actor.id==='npc-herder'),gait:'walk',facing:1};
    const atlas=await createMapCharacterAtlas(map,[actor],'./assets/map/characters/adventurer.gltf',()=>{});
    const canvas=document.createElement('canvas');canvas.width=1024;canvas.height=1056;
    const context=canvas.getContext('2d'),rows=[];
    context.fillStyle='#779553';context.fillRect(0,0,canvas.width,canvas.height);
    function pose(state,time,reduced=false){
      atlas.prepare([actor],reduced,2,time,new Map([[actor.id,state]]));
      return {...atlas.stats(),tool:atlas.frame(actor.id).tool};
    }
    const idle=pose({},0);
    for(const [action,carrying] of [['water-pasture','bucket'],['feed-pasture','seed'],['gather-eggs','eggs']]){
      for(const walking of [true,false]){
        const state=walking?{carrying}:{action,since:2},samples=[];
        for(let index=0;index<8;index++){
          Object.assign(actor,{walking,phase:index*Math.PI/4,facing:walking?index*Math.PI/4:0});
          samples.push(pose(state,2000+index*200));
          const frame=atlas.frame(actor.id);
          context.drawImage(frame.image,frame.x,frame.y,128,176,index*128,rows.length*176,128,176);
        }
        rows.push({carrying,walking,samples});
      }
    }
    const watering={action:'water-pasture',since:4};
    const pouring=pose(watering,4800);
    actor.walking=true;
    const interrupted=pose({...watering,carrying:'bucket'},4850);
    actor.walking=false;
    const reduced=pose(watering,4900,true),still=pose(watering,4950,true);
    const clear=pose({},5000);
    atlas.dispose();return {rows,idle,pouring,interrupted,reduced,still,clear,image:canvas.toDataURL()};
  });
  if(process.env.TOOL_REVIEW)await writeFile(process.env.TOOL_REVIEW,Buffer.from(review.image.split(',')[1],'base64'));
  for(const {carrying,walking,samples} of review.rows){
    assert.ok(samples.every(sample=>sample.tool===carrying&&sample.triangles-review.idle.triangles<=320));
    assert.deepEqual(samples.map(sample=>sample.drawCalls),walking||carrying==='eggs'?[2,2,2,2,2,2,2,2]:carrying==='bucket'?[2,2,2,3,3,3,2,2]:[2,2,2,2,3,3,2,2]);
    assert.equal(samples.at(-1).updates-samples[0].updates,7);
  }
  assert.equal(review.pouring.drawCalls,3);assert.equal(review.interrupted.drawCalls,2);
  assert.equal(review.reduced.drawCalls,2);assert.equal(review.still.updates,review.reduced.updates);
  assert.equal(review.clear.drawCalls,1);assert.equal(review.clear.tool,null);
  assert.deepEqual(errors,[]);
  console.log(review.rows.map(({carrying,walking,samples})=>({carrying,walking,extraTriangles:Math.max(...samples.map(sample=>sample.triangles))-review.idle.triangles})));
}finally{await browser.close();await server.close();}
