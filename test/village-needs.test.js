import test from 'node:test';
import assert from 'node:assert/strict';
import {MapIndex} from '../src/map.js';
import {hauling} from '../src/map-hauling.js';
import {createTownMap} from '../examples/town-map.js';
import {prepareFounding} from '../examples/settlement-life.js';
import {createSettlementEconomy} from '../examples/settlement-economy.js';
import {expedition} from '../examples/map-adventure.js';
import {millbrook} from '../examples/millbrook.js';
import {startBandits} from '../examples/adventure-bandits.js';

const reopen=value=>JSON.parse(JSON.stringify(value.snapshot()));

test('the next harvest reserves building materials and schedules a granary before overflow',()=>{
  let town=createSettlementEconomy({families:5,defence:6,stock:{grain:16,berries:20}});
  for(const site of ['wood','wood','stone','stone','storage']){
    const job=town.nextJob(1);
    assert.equal(job.site,site);
    if(site==='storage'){
      assert.equal(town.trade('wood',3),0);
      assert.equal(town.trade('stone',3),0);
      assert.ok(town.complete(town.nextJob(5)));
      assert.equal(town.nextJob(5),null);
    }
    assert.ok(town.complete(job));
    assert.ok(!town.complete(job));
    town=createSettlementEconomy(reopen(town));
  }
  const {stock,granary,expansion}=town.status();
  assert.deepEqual([stock.wood,stock.stone,stock.grain,granary,expansion],[2,2,24,48,null]);
  assert.equal(town.nextJob(5).site,'grain');
});

test('regular deliveries pay for extra space once and preserve the surplus',()=>{
  const town=millbrook({grain:2,wood:1});
  town.deliver({wood:2});
  for(let count=0;count<6;count++)town.deliver({gold:4});
  const restored=millbrook(reopen(town));
  assert.deepEqual([restored.granary,restored.stocks.grain,restored.stocks.wood],[6,6,0]);
});

test('carrying a log requires both training and capacity',()=>{
  const trained={role:'forestry',strength:10};
  for(const npc of [{...trained,species:'child'},{...trained,elder:true},{...trained,strength:8},{strength:10}]){
    assert.equal(hauling({npc}).canLog,false);
  }
  assert.deepEqual(hauling({npc:trained}),{strength:10,capacity:20,canLog:true});
});

test('a repeat theft dispatches a party and only its arrival clears the camp',()=>{
  const game=expedition(),village=millbrook({grain:2}),map=createTownMap();
  game.claimed.add('highwayman');
  const raid=game.raids.active.get('brigands');
  const item={id:'brigands',bounds:{width:48,height:50}};
  const view={controller:{actors:new Map()},invalidate(){}};
  let next,time=0;
  const calls=[];
  const runtime=startBandits(view,map,{items:[item],game,village,host:new EventTarget(),announce(){},updateTraffic(){},updateClock(){},
    now:()=>time,setTimer(callback){next=()=>{time+=100;callback();};},clearTimer(){next=null;}});
  runtime.connect(null,{respond(target,count,arrive){calls.push({target,count,arrive});}});
  for(const count of [1,2]){
    Object.assign(raid,{phase:'threat',distance:raid.length,wait:0});next();
    assert.equal(calls.at(-1).count,count);
    assert.equal(game.claimed.has('brigands'),false);
    calls.at(-1).arrive();
  }
  assert.equal(item.hidden,true);
  assert.equal(game.bag.gold,90);
  assert.equal(expedition(reopen(game)).raids.active.size,0);
  runtime.dispose();
});

for(const kind of ['cow','meat'])test(`${kind} raid debits once, feeds only on return and waits for depletion`,()=>{
  const map=createTownMap(),plain=new MapIndex(createTownMap());
  prepareFounding(map);
  const founding=new MapIndex(map);
  let town=createSettlementEconomy({families:7,herd:kind==='cow'?2:1,stock:{meat:3,grain:10}});
  let game=expedition();
  game.claimed.add('highwayman');
  const crew=()=>game.raids.active.get('brigands');
  Object.assign(crew(),{trips:2,food:0,forage:0,wait:0});
  function step(day=1){
    game.raids.tick(.1,{},[],{},()=>{},town.raidStores,day);
    const {x,y}=crew();
    for(const index of [plain,founding])assert.equal(index.isPointBlocked(x,y,.4),false,`${x},${y}`);
  }
  for(let count=0;count<400&&!crew().load;count++)step();
  const days=kind==='cow'?6:3;
  assert.deepEqual([crew().kind,crew().load,crew().food],[kind,kind==='cow'?1:3,0]);
  assert.equal(town.herd,1);
  assert.equal(town.raidStores('cow',true),false);
  assert.equal(town.status().stock.meat,kind==='cow'?3:0);
  game=expedition(reopen(game));town=createSettlementEconomy(reopen(town));
  for(let count=0;count<900;count++)step();
  assert.deepEqual([crew().food,crew().phase,crew().crimes,crew().due],[days,'rest',1,days]);
  step(days-1);assert.equal(crew().phase,'rest');
  step(days);assert.equal(crew().phase,'outbound');
  assert.equal(game.bag.gold,90);
  assert.ok(town.complete(town.nextJob(7)));
  assert.equal(town.status().stock.milk,2);
});
