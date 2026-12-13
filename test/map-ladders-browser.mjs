import {posecraftURL} from './helpers/server-url.mjs';
import {chromium} from '@playwright/test';
import {mkdir,writeFile} from 'node:fs/promises';
import assert from 'node:assert/strict';

const base=posecraftURL();
const browser=await chromium.launch(process.platform==='win32'?{channel:'msedge'}:{});
try{
 const page=await browser.newPage({viewport:{width:900,height:760},hasTouch:true}),errors=[];
 await page.routeWebSocket(/.*/,socket=>socket.close());
 page.on('pageerror',error=>{errors.push(error.message);console.error(error.message);});
 await page.goto(base+'/play.html');
 await page.waitForFunction(()=>window.mapPlay?.view);
 await page.waitForSelector('#loading.done',{state:'attached'});
 await page.waitForFunction(()=>mapPlay.view.stats().characters?.mode==='3d');
 const dismount=page.getByRole('button',{name:'Dismount'});
 await dismount.waitFor();
 await page.evaluate(async()=>{
  const {view,map}=mapPlay;
  await Promise.all([view.ready,view.controller.ready]);
  const actor=view.controller.actors.get('hero'),ridge=map.props.find(prop=>prop.id==='showcase-ridge');
  Object.assign(actor,{x:ridge.x+1.5,y:ridge.y+2.5});view.controller.indexActor(actor);
  view.zoomTo(2);view.panTo(ridge.x-5,ridge.y-5);view.play();
 });
 await mkdir('test-results',{recursive:true});
 const ids=['showcase-ridge','ladder-middle-falls','ladder-eagle-crag'];
 for(const up of [true,false])for(const id of up?ids:ids.slice().reverse()){
  const action=up?'climb-up':'climb-down';
  const landing=await page.evaluate(async({id,up})=>{
   const {view,map}=mapPlay,prop=map.props.find(item=>item.id===id);
   const {traversalEndpoints}=await import('/src/map-traversal.js');
   const endpoints=traversalEndpoints(prop);
   view.panTo(prop.x+1.5,prop.y+1);
   return endpoints[up?1:0];
  },{id,up});
  await page.waitForTimeout(500);
  await page.waitForFunction(()=>!mapPlay.view.stats().sceneryCache?.pending);
  const point=await page.evaluate(async id=>{
   const {view,map}=mapPlay,prop=map.props.find(item=>item.id===id);
   const {groundHeight}=await import('/src/map-art-layout.js');
   const wall={x:prop.x+1.5,y:prop.y+1};
   return view.mapToScreen({...wall,z:groundHeight(map,wall)+Number(prop.art.split('-').at(-1))/2});
  },id);
  if(up)await page.screenshot({path:`test-results/${id}-approach.png`});
  const review=id==='showcase-ridge'&&page.evaluate(async action=>{
   const {view,map}=mapPlay,canvas=document.querySelector('#game canvas');
   const {groundHeight}=await import('/src/map-art-layout.js');
   const strip=document.createElement('canvas');strip.width=720;strip.height=384;
   const [low,high]=map.props.find(prop=>prop.id==='showcase-ridge').traversal.endpoints;
   const heading=Math.atan2(high.y-low.y,high.x-low.x);
   const context=strip.getContext('2d'),scale=canvas.width/canvas.clientWidth;
   const deadline=performance.now()+15000;
   let index=0;
   while(performance.now()<deadline){
    await new Promise(requestAnimationFrame);
    const hero=view.controller.actorPosition('hero');
    if(hero.traversalAction!==action){if(index)break;continue;}
    if(Math.abs(hero.facing-heading)>.001)throw Error('Hero turned away from ladder');
    if(index>=18||hero.traversalProgress<index/18)continue;
    const point=view.mapToScreen({...hero,z:groundHeight(map,hero)+hero.lift});
    context.drawImage(canvas,(point.x-60)*scale,(point.y-98)*scale,120*scale,128*scale,index%6*120,Math.floor(index/6)*128,120,128);index++;
   }
   return {index,image:strip.toDataURL()};
  },action);
  if(up)await page.mouse.click(point.x,point.y);else await page.touchscreen.tap(point.x,point.y);
  await page.waitForFunction(({action,id})=>{
   const actor=mapPlay.view.controller.actorPosition('hero');
   return actor.vaultId===id&&actor.traversalAction===action&&actor.traversalProgress>.36;
  },{action,id},{timeout:15000});
  assert.equal(await page.evaluate(()=>mapPlay.adventure.snapshot().mounted),false);
  await page.screenshot({path:`test-results/${id}-${action}.png`});
  await page.waitForFunction(()=>!mapPlay.view.controller.active.has('hero'));
  if(review){
   const {index,image}=await review;
   assert.ok(index>=12,`Only ${index} ladder samples`);
   await writeFile(`test-results/ladder-${action}-strip.png`,Buffer.from(image.split(',')[1],'base64'));
  }
  const actor=await page.evaluate(()=>mapPlay.view.controller.actorPosition('hero'));
  assert.ok(Math.hypot(actor.x-landing.x,actor.y-landing.y)<.01,id);
  console.log(id,action,actor.x,actor.y);
 }
 assert.deepEqual(errors,[]);
}finally{await browser.close();}
