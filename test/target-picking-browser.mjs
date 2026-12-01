import {posecraftURL} from './helpers/server-url.mjs';
posecraftURL(); // Exit before anything starts when the server variable is unset.
import assert from 'node:assert/strict';
import {chromium} from '@playwright/test';
// Prop and object click bindings pick the frontmost visible entity identically in SVG and Canvas.
const base=posecraftURL(),browser=await chromium.launch({headless:true,...(process.platform==='win32'?{channel:'msedge'}:{})});
try{
 const page=await browser.newPage({viewport:{width:800,height:600}}),errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto(base+'/package.json');
 const results={};
 for(const renderer of ['svg','canvas']){
  await page.evaluate(async renderer=>{
   document.body.innerHTML='<div id="host" style="position:fixed;left:0;top:0;width:600px;height:400px"></div>';
   const [{mountIllustration},{BehaviorRuntime},{ScenePointerInteraction},{mountScenePointers},{SceneObjects}]=await Promise.all(['/src/illustration.js','/src/behaviors.js','/src/pointer-interactions.js','/src/pointer-browser.js','/src/scene-objects.js'].map(u=>import(u)));
   const joint={id:'root',parent:null,x:0,y:0,rotation:0,min:-180,max:180,length:20};
   const scene={schemaVersion:1,kind:'scene',id:'picking',name:'Picking',revision:0,bounds:{width:600,height:400},renderer,requiredFeatures:['behavior-graphs','pointer-interactions','target-interactions','scene-objects'],
    packs:{rig:{joints:[joint],parts:[{id:'dot',joint:'root',d:'M-2 0L2 0',fill:'none',stroke:'#000000'}],inputs:{},clips:{idle:{duration:1,loop:true,tracks:{}}},initial:'idle',states:{idle:{clip:'idle',transitions:[]}}}},
    actors:[{id:'a',name:'A',pack:'rig',transform:{x:40,y:360,rotation:0,scale:1},appearance:{}}],
    props:[{id:'lamp',name:'Lamp',x:300,y:200,width:160,height:100,rotation:0,fill:'#334455',collider:{enabled:false,x:0,y:0,width:160,height:100,bounce:0,friction:.5}}],
    objects:[{id:'ball',name:'Ball',shape:'circle',x:300,y:200,radius:24,mass:1,fill:'#abcdef',damping:0}],objectPhysics:{gravity:0},
    interactions:[{id:'lamp-click',prop:'lamp',gesture:'click',response:'event',event:'lamp',cooldown:0},{id:'ball-click',object:'ball',gesture:'click',response:'event',event:'ball',cooldown:0}],
    behaviorGraph:{seed:1,variables:{},initial:'idle',states:{idle:{actions:[]}},edges:[]}};
   window.picks=[];window.player=mountIllustration(document.getElementById('host'),scene,{behaviorFactory:BehaviorRuntime,pointerFactory:ScenePointerInteraction,mountPointers:mountScenePointers,objectFactory:SceneObjects,reducedMotion:true,autoplay:false});
   const dispatch=player.controller.dispatch.bind(player.controller);player.controller.dispatch=(event,payload)=>{picks.push([event,payload.prop||payload.object]);return dispatch(event,payload);};
  },renderer);
  await page.waitForTimeout(100);
  for(const [x,y] of [[300,200],[230,200],[300,330]])await page.mouse.click(x,y);
  results[renderer]=await page.evaluate(()=>{const p=picks;player.dispose();return p;});
 }
 const expected=[['ball','ball'],['lamp','lamp']];
 assert.deepEqual(results.svg,expected,'SVG: the object drawn over the prop wins; the prop alone is the prop; empty space dispatches nothing');
 assert.deepEqual(results.canvas,expected,'Canvas picks the same targets');
 assert.deepEqual(errors,[]);
 console.log('Target picking: frontmost prop/object click bindings agree in SVG and Canvas.');
}finally{await browser.close();}
