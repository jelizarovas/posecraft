import assert from 'node:assert/strict';
import {chromium} from '@playwright/test';
import {posecraftURL} from './helpers/server-url.mjs';

const base=posecraftURL(),browser=await chromium.launch({channel:'chrome',headless:true});
try{
 const page=await browser.newPage({viewport:{width:1000,height:800},hasTouch:true}),errors=[];
 await page.routeWebSocket(/.*/,socket=>socket.close());
 page.on('pageerror',error=>errors.push(error.message));
 await page.goto(base+'/play.html');
 await page.waitForFunction(()=>window.mapPlay?.view);
 await page.locator('#loading').waitFor({state:'hidden'});
 await page.evaluate(async()=>{
  const {view,townLife}=mapPlay;
  townLife?.dispose();await view.ready;await view.controller.ready;
  view.zoomTo(1.5);
 });
 async function travel(start,target,input,action,expected=target){
  const click=await page.evaluate(async({start,target})=>{
   const {view}=mapPlay,controller=view.controller,hero=controller.actors.get('hero');
   Object.assign(hero,start,{lastGround:{...start}});controller.indexActor(hero);view.focusActor('hero');view.play();
   await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
   const point=view.mapToScreen(target);
   if(document.elementFromPoint(point.x,point.y)?.tagName!=='CANVAS')throw Error('Terrain is covered');
   return point;
  },{start,target});
  if(input==='mouse')await page.mouse.click(click.x,click.y);else await page.touchscreen.tap(click.x,click.y);
  if(action)await page.waitForFunction(action=>mapPlay.view.controller.actorPosition('hero').traversalAction===action,action,{timeout:12000});
  await page.waitForFunction(()=>!mapPlay.view.controller.active.has('hero'),null,{timeout:12000});
  const result=await page.evaluate(async start=>{
   const {map,view}=mapPlay,hero=view.controller.actorPosition('hero'),{groundHeight}=await import('/src/map.js');
   return{x:hero.x,y:hero.y,rise:groundHeight(map,hero)-groundHeight(map,start)};
  },start);
  console.log(input,action??'slope',result);
  assert.ok(Math.hypot(result.x-expected.x,result.y-expected.y)<.07);
  assert.ok(action==='climb-down'?result.rise<-2:result.rise>.1);
 }
 const foot={x:102.5,y:62.05},shelf={x:100.5,y:55.5};
 await travel(foot,shelf,'mouse','climb-up');
 await travel(shelf,foot,'touch','climb-down');
 await travel(foot,{x:102.5,y:59,z:2},'touch','climb-up',{x:102.5,y:58.15});
 for(const input of ['mouse','touch'])await travel({x:28.5,y:28.5},{x:28.5,y:24.5},input);
 assert.deepEqual(errors,[]);
}finally{await browser.close();}
