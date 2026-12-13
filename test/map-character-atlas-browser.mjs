import assert from 'node:assert/strict';
import {chromium} from '@playwright/test';
import {posecraftURL} from './helpers/server-url.mjs';
import {stubViteClient} from './helpers/vite-client-stub.mjs';

const browser=await chromium.launch(process.platform==='win32'?{channel:'msedge'}:{});
try{
  const page=await browser.newPage({viewport:{width:390,height:844},deviceScaleFactor:2,hasTouch:true});
  const errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  await stubViteClient(page);
  await page.goto(posecraftURL()+'/play.html?characters=sprites');
  await page.waitForFunction(()=>window.mapPlay?.map);
  const result=await page.evaluate(async()=>{
    const {view,map}=mapPlay;view.pause();
    const {characterLoader}=await import('/src/map-character-loader.js');
    const atlas=await characterLoader(map,true)(map,()=>{});
    const cast=map.actors.filter(actor=>actor.motion||['hero','hero-horse'].includes(actor.id)||['villager','livestock'].includes(actor.appearance?.kind));
    const actors=cast.map(actor=>({...actor,facing:0,phase:0}));
    const states=new Map([['hero',{mounted:true}],['npc-wagon',{cartOnly:true}]]);
    if(cast.some(actor=>actor.npc?.species==='ox'))actors.push({id:'npc-wagon',facing:0,x:0,y:0});
    const hero=actors.find(actor=>actor.id==='hero');
    function pixels(){
      const {image}=atlas.frame(hero.id),context=image.getContext('2d');
      const sheet=context.getImageData(0,0,image.width,image.height).data;
      return actors.map(({id})=>{
        const {x,y,width,height}=atlas.frame(id);
        let hash=0,opaque=0;
        for(let row=y;row<y+height;row++)for(let column=x;column<x+width;column++){
          const index=4*(row*image.width+column);
          if(sheet[index+3]>128)opaque++;
          hash=Math.imul(hash,31)+(sheet[index+3]>128?1:0)|0;
        }
        if(!opaque)throw Error('Blank frame: '+id);
        return hash;
      });
    }
    atlas.prepare(actors,false,.45,0,states);
    const full=atlas.stats(),initial=pixels();
    hero.facing=1;
    atlas.prepare(actors,false,.45,50,states);
    const partial=atlas.stats(),updated=pixels();
    const other=actors.length-2;
    actors[other].facing=1;hero.facing=0;
    atlas.prepare(actors,false,.45,90,states);
    const separated=pixels();
    if(separated[other]===initial[other]||separated.some((hash,index)=>index!==other&&hash!==initial[index]))throw Error('Disjoint cell update');
    actors[other].facing=0;
    atlas.prepare([hero],false,.45,100,states);
    if(actors.slice(1).some(actor=>atlas.frame(actor.id)))throw Error('Stale frame');
    hero.facing=1;
    atlas.prepare([hero],false,.45,110,states);
    hero.facing=0;
    atlas.prepare(actors,false,.45,120,states);
    const restored=pixels();
    atlas.dispose();
    return {full,partial,initial,updated,restored};
  });
  const {full,partial,initial,updated,restored}=result;
  console.log({full,partial});
  assert.equal(full.active,initial.length);
  assert.equal(partial.active,full.active);
  assert.ok(partial.drawCalls<full.drawCalls);
  assert.notEqual(updated[0],initial[0]);
  assert.deepEqual(updated.slice(1),initial.slice(1));
  assert.deepEqual(restored,initial);
  assert.deepEqual(errors,[]);
}finally{await browser.close();}
