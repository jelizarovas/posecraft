import test from 'node:test';
import assert from 'node:assert/strict';
import {createTownMap} from '../examples/town-map.js';
import {prepareSettlement} from '../examples/settlement-land.js';
import {assertMap,MapIndex,approachTiles,MapPathJob} from '../src/map.js';
import {continuousSegmentClear} from '../src/map-collision.js';

test('settlement preserves stock actors, traversal, water and occupied lots',()=>{
 const map=createTownMap(),stock=structuredClone(map);
 prepareSettlement(map);
 const oak=stock.props.find(prop=>prop.id==='oak-lawn-west');
 assert.deepEqual(map.props.slice(0,stock.props.length),stock.props.map(prop=>prop===oak?{...oak,x:57,y:64}:prop));
 assert.deepEqual({...map,props:stock.props,terrain:stock.terrain},stock);
 const index=new MapIndex(map);
 const additions=new Set(map.props.slice(stock.props.length));
 for(const prop of additions){
  assert.ok(prop.fence||map.art.images[prop.art],prop.id);
  for(let row=prop.y;row<prop.y+prop.height;row++)for(let column=prop.x;column<prop.x+prop.width;column++){
   assert.equal(index.propsAt(column,row).length,1,prop.id);
   assert.equal(map.terrain[row*map.width+column],0,prop.id);
  }
 }
 for(const actor of map.actors)assert.equal(index.isPointBlocked(actor.x,actor.y),false,actor.id);
 for(const prop of stock.props)for(const endpoint of prop.traversal?.endpoints??[]){
  const {x,y}=endpoint;
  assert.ok(index.propsAt(prop.x+x,prop.y+y).every(item=>!additions.has(item)),prop.id);
 }
 assert.ok(index.isPointBlocked(58.5,40.5));
 assert.ok(!index.isPointBlocked(64.5,40.5));
});

test('all settlement destinations are reachable and every new road joins the plaza after reopen',()=>{
 const original=createTownMap(),before=original.terrain.slice();
 const {homes,sites}=prepareSettlement(original);
 assert.deepEqual(homes,['cottage-south','cottage-orchard','cottage-north','cottage-east',...Array.from({length:12},(_,index)=>`homestead-${index+5}`)]);
 assert.deepEqual(Object.keys(sites).sort(),'wood stone iron berries hemp cotton grapes milk meat game grain beer wine cheese cloth gear defence'.split(' ').sort());
 assert.equal(sites.gear,'town-workshop');
 const map=assertMap(JSON.parse(JSON.stringify(original))),index=new MapIndex(map);
 const hero=map.actors.find(actor=>actor.id==='hero');
 const cell=({x,y})=>Math.floor(y)*map.width+Math.floor(x);
 const flood=roadsOnly=>{
  const reached=new Set([cell(hero)]),queue=[hero];
  for(const point of queue){
   for(const [dx,dy] of [[0,1],[1,0],[0,-1],[-1,0]]){
    const next={x:point.x+dx,y:point.y+dy},key=cell(next);
    if(reached.has(key)||(roadsOnly&&map.terrain[key]!==1)||index.isBlocked(next.x,next.y))continue;
    if(!continuousSegmentClear(index,point,next,map.navigation.radius))continue;
    reached.add(key);queue.push(next);
   }
  }
  return reached;
 };
 const roads=flood(true),walkable=flood(false);
 for(const [key,tile] of map.terrain.entries())if(tile!==before[key]){
  assert.equal(before[key],0);
  if(tile===2){
   assert.ok(key%map.width>=31&&key%map.width<=40&&Math.floor(key/map.width)>=83&&Math.floor(key/map.width)<=89);
   assert.ok(index.isBlocked(key%map.width,Math.floor(key/map.width)));
   continue;
  }
  assert.equal(tile,1);
  assert.ok(roads.has(key),`road ${key%map.width},${Math.floor(key/map.width)}`);
 }
 for(const id of [...homes,...Object.values(sites),'doctor-hut']){
  const prop=index.prop(id);assert.ok(prop,id);
  const goals=approachTiles(map,index,prop).filter(goal=>walkable.has(cell(goal)));
  assert.ok(goals.length,id);
  if(homes.includes(id))assert.ok(goals.some(goal=>roads.has(cell(goal))),id);
  const job=new MapPathJob(map,index,hero,goals);
  while(job.result.status==='pending')job.step(256);
  assert.equal(job.result.status,'complete',id);
 }
});
