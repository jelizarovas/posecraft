import assert from 'node:assert/strict';
import test from 'node:test';
import {startVillageLife} from '../examples/map-village-life.js';
import {createTownMap} from '../examples/town-map.js';

function fixture({savedFarm,moveTo,props,workers=['carrier']}={}){
 let time=0,timer,stages;
 const gold=[],errors=[],calls=[],events=[];
 const actors=workers.map(id=>({id,npc:{species:'human',role:id,home:{x:0,y:0,width:2,height:2}}}));
 const map={actors,props:props??[{id:'corn',art:'farm-corn',x:4,y:5},{id:'town-granary',x:10,y:11}]};
 const view={controller:{map,actor:id=>({moveTo(target){calls.push({id,target});return moveTo?.(target);}})},setCropStages(next){stages=next;}};
 const life=startVillageLife(view,{savedFarm,document:null,intervalMs:100,retryMs:500,onError:error=>errors.push(error),onHarvest:amount=>gold.push(amount),
  onEvent(event){if(event.type==='village.farm.work')events.push(event);},
  now:()=>time,setTimer(fn,delay){timer={fn,due:time+delay};return 1;},clearTimer(){timer=null;}});
 async function advance(ms){time+=ms;if(timer&&timer.due<=time)timer.fn();await new Promise(resolve=>setImmediate(resolve));}
 return{life,gold,errors,calls,events,advance,get stages(){return stages;}};
}

test('stock crops have mixed stages and plowing changes one fallow tile',()=>{
 const farm=fixture({props:createTownMap().props,workers:[]});
 for(const prefix of ['wheat','pumpkin','vegetables','corn']){
  const stages=[...farm.stages].filter(([id])=>id.startsWith(`${prefix}-`)).map(([,stage])=>stage);
  assert.deepEqual(new Set(stages),new Set([0,1,2,3]));
 }
 assert.equal(farm.life.plow('corn-0-0'),false);
 assert.equal(farm.life.plow('fallow-0-0'),true);
 assert.equal(farm.stages.get('fallow-0-0'),1);
 assert.equal(farm.stages.get('fallow-0-1'),0);
 assert.equal(farm.life.plow('fallow-0-0'),false);
 assert.equal(farm.stages.get('fallow-0-9'),0);
 farm.life.dispose();assert.equal(farm.life.plow('fallow-0-9'),false);
});

test('one crop has one worker and advances only after each full work dwell',async()=>{
 const farm=fixture({workers:['farmer','carrier'],savedFarm:{stages:{corn:0}}});
 await farm.advance(0);await farm.advance(25);
 assert.equal(farm.calls.length,1);
 farm.life.pause();await farm.advance(5000);farm.life.resume();
 await farm.advance(1974);assert.equal(farm.stages.get('corn'),0);
 await farm.advance(1);assert.equal(farm.stages.get('corn'),1);
 for(const stage of [2,3]){await farm.advance(100);await farm.advance(2000);assert.equal(farm.stages.get('corn'),stage);}
 assert.deepEqual(farm.gold,[]);assert.equal(farm.life.collectHarvest(),0);farm.life.dispose();
});

test('a worker walks between neighboring crops and saves each stage independently',async()=>{
 const props=['first','second','third','last'].map((id,index)=>({id,art:'wheat',x:4+index,y:5,width:1,height:1}));
 props.push({id:'town-granary',x:10,y:11});
 let arrive;
 const farm=fixture({props,workers:['farmer'],savedFarm:{stages:{first:0,second:1,third:2,last:3}},
  moveTo:()=>new Promise(resolve=>{arrive=resolve;})});
 for(const [index,task] of ['sow','tend','tend'].entries()){
  const before=new Map(farm.stages),id=props[index].id;
  assert.equal(farm.calls.length,index+1);
  assert.equal(Math.floor(farm.calls[index].target.x),props[index].x);
  await farm.advance(3000);assert.deepEqual(farm.stages,before);
  arrive();await farm.advance(0);await farm.advance(1999);assert.deepEqual(farm.stages,before);
  await farm.advance(1);before.set(id,(index+1)%4);assert.deepEqual(farm.stages,before);
  assert.equal(farm.events[index].propId,id);assert.equal(farm.events[index].task,task);
  const savedFarm=JSON.parse(JSON.stringify(farm.life.farmSnapshot()));
  const restored=fixture({props,savedFarm,workers:[]});assert.deepEqual(restored.stages,before);restored.life.dispose();
  await farm.advance(100);
 }
 const savedFarm=farm.life.farmSnapshot();farm.life.dispose();
 const carrier=fixture({props,savedFarm});await carrier.advance(0);await carrier.advance(2000);
 assert.equal(carrier.events[0].task,'harvest');assert.equal(carrier.events[0].propId,'third');
 assert.equal(carrier.stages.get('third'),0);assert.equal(carrier.stages.get('last'),3);
 assert.deepEqual(carrier.life.farmSnapshot().loads,['carrier']);carrier.life.dispose();
});

test('two workers can claim neighboring crops without sharing the work or cargo',async()=>{
 const props=[{id:'seed',art:'wheat',x:4,y:5},{id:'ripe',art:'wheat',x:5,y:5},{id:'town-granary',x:10,y:11}];
 const farm=fixture({props,workers:['farmer','carrier'],savedFarm:{stages:{seed:0,ripe:3}}});
 await farm.advance(0);await farm.advance(25);assert.equal(farm.calls.length,2);
 await farm.advance(1975);assert.deepEqual(farm.life.farmSnapshot(),{stages:{seed:1,ripe:3},loads:[],surplus:0});
 await farm.advance(25);assert.deepEqual(farm.life.farmSnapshot(),{stages:{seed:1,ripe:0},loads:['carrier'],surplus:4});
 farm.life.dispose();
});

test('blocked delivery preserves earned cargo across JSON resume and pays once on arrival',async()=>{
 const farm=fixture({moveTo(target){if(target==='town-granary')throw Error('Route is occupied.');}});
 await farm.advance(0);await farm.advance(1999);assert.equal(farm.stages.get('corn'),3);
 await farm.advance(1);assert.equal(farm.stages.get('corn'),0);
 await farm.advance(1000);assert.deepEqual(farm.gold,[]);assert.deepEqual(farm.errors,[]);
 const savedFarm=JSON.parse(JSON.stringify(farm.life.farmSnapshot()));farm.life.dispose();
 let arrive;
 const resumed=fixture({savedFarm,moveTo:()=>new Promise(resolve=>{arrive=resolve;})});
 assert.equal(resumed.stages.get('corn'),0);assert.equal(resumed.calls[0].target,'town-granary');
 assert.ok(resumed.life.collectHarvest()>0);assert.equal(resumed.life.collectHarvest(),0);
 assert.deepEqual(resumed.gold,[]);arrive();await resumed.advance(0);
 assert.equal(resumed.gold.length,1);assert.ok(resumed.gold[0]>0);assert.deepEqual(resumed.life.farmSnapshot().loads,[]);
 resumed.life.dispose();
});

test('greeting a worker suspends the remaining work without releasing a crop early',async()=>{
 const farm=fixture();await farm.advance(0);await farm.advance(750);
 assert.equal(farm.life.greet('carrier',{x:5,y:6}),true);await farm.advance(0);
 await farm.advance(1850);await farm.advance(1249);
 assert.equal(farm.stages.get('corn'),3);assert.equal(farm.life.collectHarvest(),0);
 await farm.advance(1);assert.equal(farm.stages.get('corn'),0);
 assert.deepEqual(farm.gold,[]);farm.life.dispose();
});

test('an inaccessible field never produces a load or a reward',async()=>{
 const farm=fixture({moveTo(){throw Error('blocked-target');}});
 await farm.advance(0);await farm.advance(500);await farm.advance(100);
 assert.equal(farm.calls.length,2);assert.equal(farm.stages.get('corn'),3);
 assert.deepEqual(farm.errors,[]);assert.deepEqual(farm.gold,[]);assert.equal(farm.life.collectHarvest(),0);farm.life.dispose();
});
