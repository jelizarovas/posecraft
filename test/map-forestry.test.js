import test from 'node:test';
import assert from 'node:assert/strict';
import {createTownMap} from '../examples/town-map.js';
import {startForestry} from '../examples/map-forestry.js';
import {MapController} from '../src/map-runtime.js';
import {camps,supplies} from '../examples/map-adventure.js';
import {createVillageFarm} from '../examples/map-village-farm.js';
import {createVillageEconomy} from '../examples/village-economy.js';

test('Rowan goes home to the Wood family while the team returns to the stable yard',async()=>{
 const map=createTownMap(),targets=new Map(),indoors=new Set(),timers=[];
 const controller={actor:id=>({moveTo:async target=>targets.set(id,target)}),setActorIndoors:id=>indoors.add(id)};
 const economy={homeId:()=> 'cottage-east',intent:()=> 'sleep',arrive(){}};
 const forestry=startForestry({controller,setActorPresentation(){}},map,{
  townLife:{economy},setTimer:callback=>timers.push(callback),clearTimer(){}
 });
 try{
  await timers.shift()();
  assert.equal(targets.get('npc-forester'),'cottage-east');
  assert.equal(targets.get('npc-ox').id,'npc-ox');
  assert.deepEqual([...indoors],['npc-forester']);
 }finally{forestry.dispose();}
});

test('occupied approach rotates groves and blocked cutting stance switches sides',async()=>{
 const map=createTownMap(),timers=new Map(),targets=[];
 let serial=0,blocked=true;
 const controller={actor:id=>({faceTo:async()=>{},moveTo:async point=>{
  if(id!=='npc-forester')return;
  targets.push(point);
  if(blocked){blocked=false;throw Object.assign(Error('traffic'),{name:'OccupiedError'});}
 }})};
 const forestry=startForestry({controller,setActorPresentation(){}},map,{
  setTimer(callback,delay){timers.set(++serial,{callback,delay});return serial;},clearTimer:id=>timers.delete(id)
 });
 async function tick(){
  const [id,task]=timers.entries().next().value;timers.delete(id);task.callback();
  await new Promise(resolve=>setImmediate(resolve));
 }
 try{
  await tick();assert.equal(forestry.snapshot().phase,'retry');
  await tick();assert.equal(forestry.snapshot().phase,'unhitch');
  blocked=true;await tick();assert.equal(forestry.snapshot().parkedTree,'oak-workshop');
  await tick();assert.equal(forestry.snapshot().phase,'chop');
  assert.notDeepEqual(targets.at(-1),targets.at(-2));
 }finally{forestry.dispose();}
});

test('stock crew cuts, reloads a saved cart, delivers, plows and regrows trees',async()=>{
 const map=createTownMap(),controller=new MapController(map,{execution:'main'});
 controller.setTraffic({actorRadius:.4,obstacles:[...camps,...supplies].map(item=>({...item,radius:item.power?.68:.45}))});
 const timers=new Map(),deliveries=[],stages=[],errors=[],actions=new Map(),host=new EventTarget();
 let time=0,serial=0,wagon,plowFrames=0;
 const counts=new Set();
 const view={controller,setActorPresentation(id,state){actions.set(id,state);},setTreeStages(values){stages.push(values.get('oak-stable'));},
  setParkedWagon(state){wagon=state;if(state?.carrying==='logs')counts.add(state.logCount);}};
 const townLife=createVillageFarm(view,{savedFarm:{surplus:4},disposed:()=>false,openPoint:()=>true,center:prop=>({x:prop.x+.5,y:prop.y+.5})});
 let clock=0;
 townLife.economy=createVillageEconomy(map,{now:()=>clock});
 const options={townLife,document:host,now:()=>time,setTimer(callback,delay){timers.set(++serial,{callback,at:time+delay});return serial;},clearTimer:id=>timers.delete(id),
  onDelivery:goods=>deliveries.push(goods),onError:error=>errors.push(error.message)};
 let forestry=startForestry(view,map,options);
 function reopen(){
  const saved=JSON.parse(JSON.stringify(forestry.snapshot())),before=wagon;
  forestry.dispose();assert.equal(wagon,null);assert.equal(timers.size,0);
  forestry=startForestry(view,map,{...options,saved});assert.deepEqual(wagon,before);
 }
 async function until(done){
  for(let step=0;step<6000;step++){
   if(done())return;
   if([...controller.active.values()].some(job=>job.planning||job.preparation))await new Promise(resolve=>setTimeout(resolve,1));
   controller.advance(.05);time+=50;
   for(const [id,task] of timers)if(task.at<=time){timers.delete(id);task.callback();}
   await Promise.resolve();await Promise.resolve();
   const worker=controller.actorPosition('npc-forester'),team=controller.actorPosition('npc-ox');
   assert.ok(Math.hypot(worker.x-team.x,worker.y-team.y)>=.7999);
   assert.equal(actions.get('npc-ox').cartDetached,!!wagon);
   if(wagon)assert.equal(actions.get('npc-ox').carrying,null);
   if(actions.get('npc-ox').action==='plow'){
    assert.equal(actions.get('npc-forester').action,'plow');assert.ok(wagon);
    assert.ok(Math.abs(worker.y-team.y)<.01&&Math.abs(team.x-worker.x-1.64)<.13,JSON.stringify([worker.x,worker.y,team.x,team.y]));
    if(worker.walking&&team.walking)plowFrames++;
   }
  }
  assert.fail(JSON.stringify({state:forestry.snapshot(),errors:errors.slice(-3),active:[...controller.active.keys()]}));
 }
 try{
  await until(()=>forestry.snapshot().chopped>=6000);
  const tree=actions.get('npc-forester').target,position=controller.actorPosition('npc-forester');
  assert.equal(actions.get('npc-forester').action,'chop');
  assert.ok(position.x+position.y>tree.x+tree.y);
  host.hidden=true;host.dispatchEvent(new Event('visibilitychange'));time+=100000;
  assert.equal(forestry.snapshot().chopped,6000);assert.equal(timers.size,0);
  clock=14*15000;host.hidden=false;host.dispatchEvent(new Event('visibilitychange'));
  await until(()=>forestry.snapshot().sleeping);reopen();
  assert.equal(forestry.snapshot().chopped,6000);
  townLife.economy.advanceDay();assert.equal(townLife.economy.day,2);
  await until(()=>forestry.snapshot().phase==='chop');
  const resumed=time;
  await until(()=>forestry.snapshot().felled);
  assert.equal(time-resumed,12000);
  await until(()=>wagon?.logCount===2&&actions.get('npc-forester').carrying==='logs');
  const parked=wagon;reopen();assert.equal(actions.get('npc-forester').carrying,'logs');
  await until(()=>wagon?.logCount===5);
  assert.deepEqual([...counts],[1,2,3,4,5]);assert.equal(wagon.x,parked.x);assert.equal(wagon.y,parked.y);
  await until(()=>actions.get('npc-ox')?.carrying==='logs');
  assert.deepEqual(deliveries,[]);assert.equal(stages.at(-1),0);
  reopen();
  await until(()=>forestry.snapshot().phase==='deliver');
  host.hidden=true;host.dispatchEvent(new Event('visibilitychange'));time+=100000;
  assert.equal(timers.size,0);assert.deepEqual(deliveries,[]);
  host.hidden=false;host.dispatchEvent(new Event('visibilitychange'));
  await until(()=>forestry.snapshot().phase==='handoff');reopen();
  assert.equal(actions.get('npc-ox').carrying,null);assert.equal(actions.get('npc-forester').carrying,'logs');
  assert.deepEqual(deliveries,[]);
  await until(()=>forestry.snapshot().plowed===1&&plowFrames>0);
  const interruptedX=controller.actorPosition('npc-ox').x;reopen();
  await until(()=>forestry.snapshot().phase==='plow');
  assert.ok(controller.actorPosition('npc-ox').x>=interruptedX-.01);
  for(let tile=1;tile<=5;tile++){
   await until(()=>forestry.snapshot().plowed>=tile);assert.equal(forestry.snapshot().plowed,tile);
  }
  reopen();
  await until(()=>actions.get('npc-forester').carrying==='harvest');
  assert.ok(plowFrames>60);assert.equal(wagon.carrying,null);reopen();
  await until(()=>wagon?.carrying==='harvest');reopen();
  await until(()=>deliveries.length===2);
  assert.deepEqual(deliveries,[{wood:2},{gold:4}]);assert.equal(townLife.collectHarvest(),0);
  for(let column=0;column<10;column++)assert.equal(townLife.snapshot().stages[`fallow-0-${column}`],1);
  await until(()=>stages.includes(2)&&stages.at(-1)===3);
  assert.ok(stages.includes(1));assert.deepEqual(errors,[]);
 }finally{forestry.dispose();townLife.economy.dispose();controller.dispose();}
 assert.equal(timers.size,0);assert.equal(actions.get('npc-ox'),null);
});
