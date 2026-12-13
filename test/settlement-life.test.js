import test from 'node:test';
import assert from 'node:assert/strict';
import {MapController} from '../src/map-runtime.js';
import {createTownMap} from '../examples/town-map.js';
import {prepareFounding,startSettlement} from '../examples/settlement-life.js';
import {expedition,camps,supplies} from '../examples/map-adventure.js';

function settlement(context,saved){
  const map=createTownMap(),layout=prepareFounding(map,saved);
  const controller=new MapController(map,{execution:'main'});
  controller.setTraffic({actorRadius:.4,obstacles:[...camps,...supplies].map(item=>({...item,radius:item.power?.68:.45}))});
  const actions=new Set(),felled=new Set();
  const life=startSettlement({controller,setHiddenProps(){},
    setActorPresentation(id,pose){if(pose)actions.add(pose.action);},
    setTreeStages(stages){for(const [id,stage] of stages)if(stage===0)felled.add(id);}
  },map,layout,saved,{manual:true});
  context.after(()=>{life.dispose();controller.dispose();});
  return {life,controller,actions,felled};
}

test('keeper reaches all three pens and returns eggs to stores',async context=>{
  const {life,controller,actions}=settlement(context,{families:8,stock:{grain:20,berries:16}});
  for(let step=0;step<6000&&life.pasture.next();step++){
    if([...controller.active.values()].some(job=>job.planning||job.preparation))await new Promise(resolve=>setTimeout(resolve,1));
    controller.advance(.05);
    if(step%4===0)life.tick();
    await Promise.resolve();
  }
  for(const action of ['water-pasture','feed-pasture','gather-eggs','store-eggs'])assert.ok(actions.has(action),action);
  assert.equal(life.pasture.stored,3);
  assert.equal(life.pasture.next(),null);
});

test('site rankings respect occupations and preserve settled households',()=>{
  const {homes,plots}=prepareFounding(createTownMap());
  assert.equal(new Set(homes).size,16);
  assert.equal(homes[1],'cottage-orchard');
  assert.equal(homes[3],'homestead-8');
  assert.ok(plots.every(plot=>plot.commute<128&&plot.market<128&&plot.hut<128));
  const legacy=prepareFounding(createTownMap(),{families:4});
  assert.equal(legacy.homes[3],'cottage-east');
  assert.deepEqual(prepareFounding(createTownMap(),{families:4,homes:homes.slice(0,4)}).homes,homes);
});

test('founder travels to timber and builds before a second household appears',async context=>{
  const {life,controller,actions,felled}=settlement(context);
  assert.equal(life.isBuilt('cottage-orchard'),false);
  assert.equal(life.isBuilt('town-inn'),false);
  for(let step=0;step<6000&&life.status().families===1;step++){
    if([...controller.active.values()].some(job=>job.planning||job.preparation))await new Promise(resolve=>setTimeout(resolve,1));
    controller.advance(.05);
    if(step%4===0)life.tick();
    await Promise.resolve();
  }
  assert.ok(actions.has('chop')&&felled.size>0);
  assert.equal(life.status().families,2);
  assert.ok(life.isBuilt('cottage-orchard'));
  assert.ok(life.status().defence>=2);
  life.dispose();
  const saved=JSON.parse(JSON.stringify(life.snapshot()));
  life.tick();
  assert.deepEqual(life.snapshot(),saved);
  assert.deepEqual(settlement(context,saved).life.snapshot(),saved);
});

test('doctor and patient meet before payment and treatment persists',async context=>{
  const {life,controller}=settlement(context,{families:2,health:{'settler-1':{sick:1,wallet:6}}});
  assert.equal(life.status().doctor,'Nell');
  for(let step=0;step<1800&&!life.status().workers[0].visits;step++){
    if([...controller.active.values()].some(job=>job.planning||job.preparation))await new Promise(resolve=>setTimeout(resolve,1));
    controller.advance(.05);
    if(step%4===0)life.tick();
    await Promise.resolve();
  }
  const [patient,doctor]=life.status().workers;
  assert.equal(patient.visits,1);assert.equal(patient.wallet,2);assert.equal(doctor.wallet,7);
  for(const worker of [patient,doctor])assert.equal(controller.actorPosition(worker.id).y,67.5);
  const restored=settlement(context,JSON.parse(JSON.stringify(life.snapshot()))).life;
  assert.equal(restored.status().workers[0].sick,0);
  assert.deepEqual(restored.snapshot(),life.snapshot());
});

test('untreated fever during famine leaves a vacancy until succession',context=>{
  const {life}=settlement(context,{families:2,health:{'settler-1':{sick:1,wallet:0}}});
  assert.equal(life.status().doctor,null);
  for(let day=0;day<3;day++)life.advanceDay();
  const restored=settlement(context,life.snapshot()).life;
  assert.equal(restored.status().workers[0].vacant,true);
  restored.advanceDay();
  const heir=restored.status().workers[0];
  assert.equal(heir.name,'Rowan 2');assert.equal(heir.deaths,1);assert.equal(heir.vacant,false);
});

test('raids warn before removing real supplies and never debit the hero',context=>{
  const {life}=settlement(context,{families:3,stock:{wood:1}});
  const game=expedition(),events=[];
  for(let step=0;step<400;step++)game.raids.tick(.1,{},[],{x:0,y:0},()=>events.push(life.status().stock.wood),life.raidStores);
  assert.deepEqual(events,[1,0]);
  assert.equal(game.bag.gold,90);
});

test('smith trades require real stock and player gear survives reopening',context=>{
  const {life}=settlement(context,{families:16,stock:{gear:1}});
  assert.ok(life.isBuilt('town-inn'));
  const game=expedition(),power=game.power(),gold=game.bag.gold;
  assert.ok(game.tradeGear('buy',life));
  assert.equal(life.status().stock.gear,0);
  assert.equal(game.tradeGear('buy',life),false);
  const restored=expedition(game.snapshot());
  assert.equal(restored.power(),power+2);
  assert.ok(restored.tradeGear('sell',life));
  assert.equal(restored.bag.gold,gold-12);
  assert.equal(restored.power(),power);
});
