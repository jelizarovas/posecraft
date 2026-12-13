import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createTownMap} from '../examples/town-map.js';
import {applyAuthenticCast,getAuthenticCast} from '../examples/village-cast.js';
import {assertMap,MapIndex} from '../src/map.js';
import {Group,Matrix4} from 'three';
import {villageRigs,villagePoseAge} from '../src/map-village-rigs.js';
import {startWatch} from '../examples/map-watch.js';
import {MapController} from '../src/map-runtime.js';
import {camps,supplies} from '../examples/map-adventure.js';

test('both guards circle the town with traffic and release commands on hide and disposal',async()=>{
 const map=createTownMap(),controller=new MapController(map,{execution:'main'}),host=new EventTarget();
 const guards=map.actors.filter(actor=>actor.npc?.role==='patrol');assert.equal(guards.length,2);
 controller.setTraffic({actorRadius:.4,obstacles:[...camps,...supplies].map(item=>({...item,radius:item.power?.68:.45}))});
 const timers=new Map(),posts=new Map(),errors=[],waves=new Set();let time=0;
 const watch=startWatch({controller,setActorPresentation(id,state){
  if(state?.action==='social')waves.add(id);
  if(!state?.target)return;
  if(!posts.has(id))posts.set(id,new Set());
  posts.get(id).add(JSON.stringify(state.target));
 }},map,{document:host,setTimer(callback,delay){timers.set(callback,time+delay);return callback;},clearTimer:callback=>timers.delete(callback),onError:error=>errors.push(error.message)});
 try{
  for(;time<48000;time+=50){
   if([...controller.active.values()].some(job=>job.planning||job.preparation))await new Promise(resolve=>setTimeout(resolve,1));
   controller.advance(.05);
   for(const [callback,at] of timers)if(at<=time){timers.delete(callback);callback();}
   await Promise.resolve();await Promise.resolve();
  }
  assert.deepEqual(errors,[]);
  for(const guard of guards){
   assert.ok(posts.get(guard.id).size>=8,guard.id);
   assert.ok(posts.get(guard.id).has(JSON.stringify({x:guard.x,y:guard.y})),guard.id);
  }
  assert.ok(waves.size);assert.ok(controller.stats.expanded<2000,controller.stats.expanded);
  host.hidden=true;host.dispatchEvent(new Event('visibilitychange'));
  assert.equal(timers.size,0);assert.equal(controller.active.size,0);
  host.hidden=false;host.dispatchEvent(new Event('visibilitychange'));assert.equal(timers.size,2);
 }finally{watch.dispose();controller.dispose();}
 assert.equal(timers.size,0);
});

test('children catch at release height and recover without extra draws',()=>{
 const create=villageRigs();
 for(const actor of createTownMap().actors.filter(actor=>actor.npc?.species==='child')){
  const root=new Group(),frame={},pose=create(root,actor,frame),[mesh]=root.children;
  assert.equal(root.children.length,1);assert.ok(mesh.isInstancedMesh&&mesh.count<=25);
  const sample=(action,time)=>{
   pose('idle',0,action,villagePoseAge(action,time));
   const hand=new Matrix4();mesh.getMatrixAt(mesh.count-1,hand);
   return hand.elements;
  };
  const release=sample('throw-ball',0),caught=sample('catch-ball',1);
  assert.deepEqual(caught,release);
  const height=caught[13]*frame.spec.height*actor.appearance.scale*Math.cos(Math.PI/6)/2.6;
  assert.ok(Math.abs(height-16)<1,`${actor.name}: ${height}px`);
  assert.ok(sample('throw-ball',.15)[14]>release[14]);
  assert.deepEqual(sample('throw-ball',1),sample('idle',0));
 }
});

test('village cast exports nine distinct adults, four children and nine animal actors',()=>{
 const map=assertMap(JSON.parse(JSON.stringify(createTownMap()))),adults=map.actors.filter(a=>a.npc?.species==='human'),children=map.actors.filter(a=>a.npc?.species==='child'),animals=map.actors.filter(a=>a.appearance?.kind==='livestock');
 assert.equal(adults.length,9);assert.equal(new Set(adults.map(a=>JSON.stringify(a.appearance))).size,9);
 assert.equal(new Set(adults.map(actor=>actor.appearance.design)).size,9);
 assert.equal(children.length,4);assert.ok(children.every(a=>a.appearance.scale<.8));
 assert.equal(new Set(children.map(actor=>actor.name)).size,4);
 assert.equal(new Set(children.map(actor=>actor.appearance.hat)).size,4);
 const index=new MapIndex(map);
 for(const actor of children){
  const {x,y,width,height}=actor.npc.home;
  assert.ok(actor.x>=x&&actor.x<x+width&&actor.y>=y&&actor.y<y+height);
  assert.ok(!index.isPointBlocked(actor.x,actor.y),actor.name);
  assert.ok(map.actors.every(other=>other===actor||Math.hypot(other.x-actor.x,other.y-actor.y)>=1));
 }
 assert.equal(animals.length,9);assert.ok(animals.every(a=>!map.props.some(p=>p.id===a.id)));
 assert.deepEqual(animals.reduce((counts,a)=>(counts[a.npc.species]=(counts[a.npc.species]||0)+1,counts),{}),{sheep:3,chicken:3,cow:2,ox:1});
});

test('actor artwork and routine metadata reject broken imports',()=>{
 for(const edit of [a=>a.appearance.design='unknown',a=>a.appearance.scale=100,a=>a.appearance.palette='bogus',a=>a.npc.home.width=-1,a=>a.npc.species='unknown']){
  const map=createTownMap();edit(map.actors.find(a=>a.npc?.species==='human'));assert.throws(()=>assertMap(map),/appearance|NPC/);
 }
 const map=createTownMap();map.actors.find(a=>a.npc?.species==='cow').appearance.image='missing';assert.throws(()=>assertMap(map),/appearance image/);
});

test('prototype cast bindings survive save and reopen only on opted-in actors',()=>{
 const map=createTownMap();
 assert.ok(map.actors.every(actor=>getAuthenticCast(actor.id,actor)===null));
 const preview=assertMap(JSON.parse(JSON.stringify(applyAuthenticCast(map))));
 const bound=preview.actors.filter(actor=>getAuthenticCast(actor.id,actor));
 assert.equal(bound.length,11);
 for(const actor of bound)assert.equal(getAuthenticCast(actor.id,actor).id,actor.appearance.authenticId);
 assert.equal(preview.actors.find(actor=>actor.id==='npc-child-1').appearance.scale,1);
 assert.equal(preview.actors.find(actor=>actor.id==='npc-child-2').appearance.scale,.66);
});
