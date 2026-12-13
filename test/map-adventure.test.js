import test from 'node:test';
import assert from 'node:assert/strict';
import {expedition,sites,camps,supplies,chest} from '../examples/map-adventure.js';
import {createTownMap} from '../examples/town-map.js';
import {MapIndex,approachTiles} from '../src/map.js';

test('deliveries survive resume and invalid mixed cargo credits nothing',()=>{
  const game=expedition();
  game.deliver({wood:2});game.deliver({gold:8});
  assert.throws(()=>game.deliver({gold:1,wood:-1}),/Invalid delivery/);
  assert.deepEqual(expedition(JSON.parse(JSON.stringify(game.snapshot()))).bag,{gold:98,wood:2,stone:0});
});

test('expedition sites have entrances and supplies and guards stand on open ground',()=>{
  const map=createTownMap(),index=new MapIndex(map);
  for(const place of [...sites,chest])assert.ok(approachTiles(map,index,index.prop(place.id)).length,place.id);
  for(const place of [...camps,...supplies])assert.ok(!index.isBlocked(Math.floor(place.x),Math.floor(place.y)),place.id);
});

test('guard checks, daily production, recruiting limits and one-time rewards',()=>{
  const game=expedition(),[home,lodge,stable,mill,quarry,market,base]=sites;
  assert.equal(game.act(home),null);assert.equal(game.act(base),null);
  assert.equal(game.act(mill),null);assert.equal(game.act(camps[1]),null);
  game.act(camps[0]);game.act(mill);game.act(market);game.act(chest);
  assert.equal(game.act(chest),null);assert.equal(game.act(camps[0]),null);
  for(let count=0;count<3;count++)assert.ok(game.act(lodge));
  assert.equal(game.act(lodge),null);assert.ok(game.act(stable));assert.equal(game.act(stable),null);
  assert.equal(game.power(),16);game.advance();assert.ok(game.act(lodge));
  assert.deepEqual(game.bag,{gold:55,wood:5,stone:0});
  game.act(camps[2]);game.act(quarry);game.act(home);
  assert.deepEqual(game.income(),{gold:90,wood:3,stone:2});
  game.advance();game.advance();game.act(camps[1]);assert.ok(game.act(base));
  assert.equal(game.income().gold,140);
  const resumed=expedition(JSON.parse(JSON.stringify(game.snapshot())));
  assert.deepEqual(resumed.snapshot(),game.snapshot());
  assert.equal(resumed.act(chest),null);
});
