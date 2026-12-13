import assert from 'node:assert/strict';
import test from 'node:test';
import {createVillageEconomy} from '../examples/village-economy.js';
import {startVillageLife} from '../examples/map-village-life.js';
import {createTownMap} from '../examples/town-map.js';
import {MapController} from '../src/map-runtime.js';

const map={actors:[{id:'mara',npc:{species:'human'}},{id:'pip',npc:{species:'child'}},{id:'ox',npc:{species:'ox',role:'forestry'}}],props:[{id:'town-granary'}]};
const create=(savedEconomy,now=()=>0)=>createVillageEconomy(map,{savedEconomy,now});

test('play builds reciprocal friendships once per pass and survives reopening',()=>{
 const scene={...map,actors:[...map.actors,{id:'kit',name:'Kit',npc:{species:'child'}}]};
 const economy=createVillageEconomy(scene);
 economy.activity('pip','throw-ball','kit');economy.activity('kit','catch-ball','pip');
 economy.status().villagers[1].friends.kit=90;
 const [,pip,kit]=createVillageEconomy(scene,{savedEconomy:economy.snapshot()}).status().villagers;
 assert.equal(pip.friends.kit,2);assert.equal(kit.friends.pip,2);assert.match(pip.log[0],/to Kit/);
});

test('resident logs are bounded, isolated and survive reopening',()=>{
 const economy=create();economy.greet('mara');economy.arrive('mara','work');
 const person=economy.status().villagers[0];assert.match(person.log[0],/07:00.*Met you/);
 person.log.length=0;
 assert.equal(create(economy.snapshot()).status().villagers[0].log.length,2);
 for(let turn=0;turn<12;turn++)economy.activity('pip',turn%2?'throw-ball':'catch-ball');
 assert.equal(economy.status().villagers[1].log.length,10);
});

test('wages stop after three shifts, shopping spends wallet and children do not work',()=>{
 let time=0;const economy=create(null,()=>time);
 for(let shift=0;shift<8;shift++)economy.arrive('mara','work');
 assert.equal(economy.arrive('pip','work'),false);
 assert.equal(economy.status().villagers.length,2);
 time=5*15000;
 assert.equal(economy.status().villagers[0].want,'material');
 assert.equal(economy.intent('mara'),'shop');
 economy.arrive('mara','shop');assert.equal(economy.snapshot().villagers.mara.wallet,23);
 assert.equal(economy.arrive('mara','shop'),false);
 time+=2*15000;
 assert.equal(economy.status().villagers[0].want,'food');
 economy.arrive('mara','shop');assert.equal(economy.snapshot().villagers.mara.wallet,19);
 assert.equal(economy.snapshot().villagers.mara.hunger,0);
 const tomorrow=economy.advanceDay().villagers[0];
 assert.equal(tomorrow.marketFoodPrice,3);assert.equal(tomorrow.marketMaterialPrice,6);
 assert.deepEqual(tomorrow.lastPurchase,{kind:'food',cost:4});
 const reopened=create(economy.snapshot(),()=>time);time+=3*15000;
 assert.equal(reopened.arrive('mara','shop'),true);
 assert.deepEqual(reopened.status().villagers[0].lastPurchase,{kind:'food',cost:3});
 assert.equal(reopened.snapshot().villagers.mara.wallet,16);
});

test('one market visit unlocks both discounts by the following dawn',()=>{
 const economy=create({version:1,villagers:{pip:{hunger:80}}});
 assert.equal(economy.arrive('pip','shop'),true);
 const child=economy.advanceDay().villagers[1];
 assert.equal(child.marketFoodPrice,3);assert.equal(child.marketMaterialPrice,6);
});

test('relationship discounts are charged and survive JSON save and reopen',()=>{
 const original=create();
 for(let day=0;day<4;day++){original.greet('mara');original.greet('mara');original.advanceDay();}
 const economy=create(JSON.parse(JSON.stringify(original.snapshot())));
 assert.equal(economy.status().villagers[0].relationship,60);
 for(const kind of ['food','material']){
  const cost=economy.quote('mara',kind),wallet=economy.snapshot().villagers.mara.wallet;
  assert.ok(cost<economy.quote('pip',kind));
  assert.equal(economy.trade('mara',kind,undefined,2),cost*2);
  assert.equal(economy.snapshot().villagers.mara.wallet,wallet+cost*2);
 }
 assert.equal(economy.trade('mara','food',4,-2),null);
});

test('end day always reaches the next dawn, including after midnight',()=>{
 for(let tick=0;tick<360000;tick+=137){
  const economy=create({version:1,hour:tick/15000});
  const status=economy.advanceDay();assert.equal(status.day,2);assert.equal(status.hour,6);
 }
});

test('real town resident returns home, sleeps, pauses, wakes and buys food at the market',async()=>{
 const town=createTownMap(),id='npc-villager';
 for(const actor of town.actors)if(actor.id!==id)delete actor.npc;
 const controller=new MapController(town,{execution:'main'});
 let time=0,timer;const errors=[];
 const life=startVillageLife({controller},{document:null,economy:true,savedEconomy:{version:1,hour:21,villagers:{[id]:{energy:10,hunger:75}}},
  now:()=>time,setTimer(fn,delay){timer={fn,due:time+delay};return 1;},clearTimer(){timer=null;},onError:error=>errors.push(error)});
 const person=()=>life.economy.status().villagers[0];
 async function drive(until){
  for(let step=0;step<1000&&!until();step++){
   time+=50;if(timer?.due<=time)timer.fn();controller.advance(.1);
   if(step%5===0)await new Promise(resolve=>setTimeout(resolve,0));else await Promise.resolve();
  }
  assert.deepEqual(errors,[]);assert.ok(until());
 }
 try{
  await drive(()=>person().activity==='sleep');
  const before=person().energy;life.pause();time+=360000;life.resume();assert.equal(person().energy,before);
  time+=30000;assert.ok(person().energy>before);
  life.economy.advanceDay();await drive(()=>person().wallet===8);
  assert.equal(person().activity,'shop');assert.ok(person().hunger<55);
 }finally{life.dispose();controller.dispose();}
});
