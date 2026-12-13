import assert from 'node:assert/strict';
import test from 'node:test';
import {createTownMap} from '../examples/town-map.js';
import {createVillageEconomy} from '../examples/village-economy.js';
import {startVillageLife} from '../examples/map-village-life.js';

const town=createTownMap();
const economyAt=(hour,villagers={})=>createVillageEconomy(town,{now:()=>0,savedEconomy:{version:1,hour,villagers}});

test('families share their own cottage independent of actor order and saved views',()=>{
 const economy=economyAt(7),state=economy.status();
 const families=state.households.filter(family=>family.memberIds.some(id=>id.startsWith('npc-child-')));
 assert.deepEqual(families.map(family=>family.homeId),['cottage-south','cottage-orchard','cottage-north','cottage-east']);
 const reversed=createVillageEconomy({...town,actors:town.actors.slice().reverse()});
 for(const family of families){
  assert.ok(family.memberIds.length>=2);
  for(const id of family.memberIds)assert.equal(reversed.homeId(id),family.homeId);
 }
 families[0].memberIds.length=0;
 assert.equal(economy.snapshot().households[0].memberIds.length,3);
});

test('daily work is paid once within wage cap, laundry clears and brewing accumulates',()=>{
 const wash='npc-villager',brew='npc-miller',economy=economyAt(9);
 assert.equal(economy.intent(wash),'wash');assert.equal(economy.intent(brew),'brew');
 assert.equal(economy.completeVisit(wash,'hang-laundry',1),false);
 assert.ok(economy.completeVisit(wash,'wash',1));
 assert.ok(economy.completeVisit(brew,'brew',1));
 const reopened=createVillageEconomy(town,{now:()=>0,savedEconomy:JSON.parse(JSON.stringify(economy.snapshot()))});
 assert.equal(reopened.intent(wash),'hang-laundry');
 assert.ok(reopened.completeVisit(wash,'hang-laundry',1));
 assert.equal(reopened.completeVisit(wash,'hang-laundry',1),false);
 assert.equal(reopened.completeVisit(brew,'brew',1),false);
 assert.equal(reopened.snapshot().villagers[wash].wallet,18);
 assert.equal(reopened.status().hungLaundry,1);
 for(let shift=0;shift<4;shift++)reopened.arrive(brew,'work');
 assert.equal(reopened.snapshot().villagers[brew].wallet,30);
 const dawn=reopened.advanceDay();assert.equal(dawn.hungLaundry,0);assert.equal(dawn.brewingOutput,1);
 assert.equal(reopened.completeVisit(wash,'wash',1),false);
 assert.equal(economyAt(21).intent(wash),'sleep');
});

test('evening outings pair residents at both venues without taking children from play',()=>{
 const economy=economyAt(18),child='npc-child-1';
 assert.equal(economy.intent(child),'play');assert.equal(economy.completeVisit(child,'inn',1),false);
 assert.equal(economy.intent('npc-villager'),'inn');assert.equal(economy.intent('npc-farmer'),'brewery');
 assert.ok(economy.completeVisit('npc-villager','inn',1,'npc-herder'));
 assert.match(economy.snapshot().villagers['npc-villager'].log.at(-1),/Chatted with Ivo at the inn/);
 assert.equal(economy.completeVisit('npc-villager','inn',1),false);
});

test('patrol is never scheduled; interrupted laundry resumes before hanging and pays only after dwell',async()=>{
 const id='npc-villager',actors=town.actors.filter(actor=>actor.id===id||actor.npc?.role==='patrol');
 let time=0,timer;
 const events=[],controller={map:{...town,actors},actor(actorId){assert.equal(actorId,id);return{async moveTo(){},async faceTo(){}};}};
 const life=startVillageLife({controller},{document:null,economy:true,savedEconomy:{version:1,hour:8},intervalMs:100,
  now:()=>time,setTimer(fn,delay){timer={fn,due:time+delay};return 1;},clearTimer(){timer=null;},onEvent:event=>{if(event.type==='village.visit')events.push(event.visit);}});
 async function tick(ms){time+=ms;if(timer?.due<=time)timer.fn();await new Promise(resolve=>setImmediate(resolve));}
 try{
  await tick(0);assert.equal(life.state().actors[id].action,'wash');
  assert.ok(life.greet(id,{x:2,y:3}));await tick(0);await tick(1850);
  assert.deepEqual(events,[]);await tick(100);await tick(4200);await tick(100);
  assert.equal(life.state().actors[id].action,'hang-laundry');assert.equal(life.economy.status().hungLaundry,0);
  life.pause();await tick(90000);life.resume();await tick(3000);
  assert.deepEqual(events,['wash','hang-laundry']);assert.equal(life.economy.status().hungLaundry,1);
  assert.equal(life.economy.snapshot().villagers[id].wallet,18);
 }finally{life.dispose();}
});
