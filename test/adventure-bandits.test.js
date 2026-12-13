import test from 'node:test';
import assert from 'node:assert/strict';
import {MapIndex,projectMap} from '../src/map.js';
import {createTownMap} from '../examples/town-map.js';
import {camps,expedition,sites} from '../examples/map-adventure.js';
import {startBandits} from '../examples/adventure-bandits.js';
import {millbrook} from '../examples/millbrook.js';

const hero={x:64,y:64};
function advance(game,stocks,seconds,watch=[],player=hero){
  const events=[];
  for(let index=0;index<seconds*10;index++)game.raids.tick(.1,stocks,watch,player,text=>events.push(text));
  return events;
}

test('both roads stay on clear ground, raid once and return to their own camps',()=>{
  const game=expedition(),index=new MapIndex(createTownMap()),stocks={wood:1,grain:2};
  assert.equal(game.raids.active.size,2);
  for(let frame=0;frame<580;frame++){
    advance(game,stocks,.1);
    for(const raid of game.raids.active.values())assert.equal(index.isPointBlocked(raid.x,raid.y,.4),false,`${raid.x},${raid.y}`);
  }
  assert.deepEqual(stocks,{wood:0,grain:1});
  for(const raid of game.raids.active.values()){
    assert.equal(raid.phase,'rest');assert.equal(raid.x,raid.camp.x);assert.equal(raid.y,raid.camp.y);
  }
  advance(game,stocks,200);
  assert.deepEqual(stocks,{wood:0,grain:0});
  assert.deepEqual(game.bag,{gold:90,wood:0,stone:0});
});

test('only unguarded camp stock can be returned, once, within storage capacity',()=>{
  const game=expedition(),town=millbrook({wood:1,grain:2});
  advance(game,town.stocks,58);
  assert.deepEqual(game.raids.stash('highwayman'),{wood:1});
  assert.deepEqual(game.raids.stash('brigands'),{grain:1});
  assert.deepEqual(game.raids.reclaim('highwayman',town.restore),{});
  game.claimed.add('highwayman');
  const reopened=expedition(JSON.parse(JSON.stringify(game.snapshot())));
  town.stocks.wood=3;
  assert.deepEqual(reopened.raids.reclaim('highwayman',town.restore),{});
  town.stocks.wood--;
  assert.deepEqual(reopened.raids.reclaim('highwayman',town.restore),{wood:1});
  assert.equal(town.stocks.wood,3);
  assert.deepEqual(expedition(reopened.snapshot()).raids.reclaim('highwayman',town.restore),{});
  advance(reopened,town.stocks,52);
  assert.deepEqual(reopened.raids.reclaim('brigands',town.restore),{grain:1});
  assert.equal(town.stocks.grain,2);
});

test('defeating a returning highwayman preserves stolen cargo separately from rewards',()=>{
  const game=expedition(),town=millbrook({wood:1});
  advance(game,town.stocks,33);
  assert.equal(town.stocks.wood,0);
  assert.deepEqual(game.raids.stash('highwayman'),{});
  game.act(game.raids.intercept(camps[0]));
  assert.deepEqual(expedition(game.snapshot()).raids.reclaim('highwayman',town.restore),{wood:1});
  assert.equal(game.bag.wood,2);
  assert.equal(town.stocks.wood,1);
});

test('watch interrupts the threat after reopen without rewards or a permanent clear',()=>{
  const game=expedition(),stocks={wood:1};
  assert.match(advance(game,stocks,25).join(' '),/Protect the wood/);
  const resumed=expedition(JSON.parse(JSON.stringify(game.snapshot())));
  assert.deepEqual(resumed.snapshot(),game.snapshot());
  assert.match(advance(resumed,stocks,1,[{x:80,y:55}]).join(' '),/watch/);
  advance(resumed,stocks,10);
  assert.equal(stocks.wood,1);assert.equal(resumed.claimed.size,0);
  assert.equal(resumed.offer(sites[3]).travel.id,'highwayman');
  advance(game,stocks,10);assert.equal(stocks.wood,0);
});

test('live challenge holds the target, rejects stale and underpowered encounters, persists defeat',()=>{
  const game=expedition(),stocks={wood:2};
  advance(game,stocks,17);
  const first=game.raids.intercept(camps[0]);
  assert.notEqual(first.y,camps[0].y);assert.equal(first.approach,undefined);
  advance(game,stocks,3,[],first);
  assert.equal(game.raids.active.get(first.id).y,first.y);
  advance(game,stocks,1);assert.equal(game.act(first),null);
  assert.equal(game.act(game.raids.intercept(camps[2])),null);
  const target=game.raids.intercept(camps[0]);
  assert.deepEqual(game.act(target).gain,{gold:40,wood:2});assert.equal(game.act(target),null);
  assert.ok(game.act(sites[3]));
  const resumed=expedition(game.snapshot());
  assert.equal(resumed.raids.active.has(target.id),false);
  advance(resumed,stocks,120);assert.equal(stocks.wood,2);
});

test('cancelled travel releases a raid and an older cancellation cannot release a new challenge',()=>{
  const game=expedition();
  advance(game,{},16);
  const first=game.raids.intercept(camps[0]);
  advance(game,{},4);assert.equal(game.act(first),null);
  const next=game.raids.intercept(camps[0]);
  game.raids.release(first);assert.ok(game.raids.current(next));
  game.raids.release(next);assert.equal(game.act(next),null);
});

test('world item follows projection, drops stale obstacle and suspends when hidden or disposed',()=>{
  const game=expedition(),map=createTownMap(),host=new EventTarget(),village={stocks:{wood:1}};
  const items=camps.map(({id,x,y})=>({id,x,y,radius:.68,bounds:{width:48,height:50}}));
  const actors=new Map([['hero',hero]]);
  let time=0,pending,traffic=0,updates=0;
  const view={controller:{actors},invalidate(){}};
  const runtime=startBandits(view,map,{items,game,village,host,announce(){},updateTraffic(){traffic++;},updateClock(){updates++;},
    now:()=>time,setTimer(callback,delay){pending=()=>{time+=delay;callback();};},clearTimer(){pending=null;}});
  while(time<16000)pending();
  const item=items[0],point=projectMap(map,item);
  assert.equal(item.bounds.x,point.x-24);assert.equal(item.bounds.y,point.y-44);
  assert.equal(item.radius,undefined);assert.equal(traffic,1);
  host.hidden=true;host.dispatchEvent(new Event('visibilitychange'));assert.equal(pending,null);
  time+=100000;host.hidden=false;host.dispatchEvent(new Event('visibilitychange'));
  pending();assert.equal(runtime.snapshot().highwayman.phase,'outbound');
  while(time<140000)pending();
  assert.equal(updates,1);assert.equal(item.radius,.68);
  runtime.dispose();host.dispatchEvent(new Event('visibilitychange'));assert.equal(pending,null);
});
