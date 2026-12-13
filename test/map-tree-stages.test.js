import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createTreeStages,treePoseWidth} from '../src/map-tree-stages.js';

const map={props:[...['oak','birch','fir'].map(id=>({id,kind:'tree'})),{id:'barn',kind:'house'}]};
function frame(trees,now,animate=true){
  const objects=Object.create(null);
  const active=trees.paint(objects,now,animate);
  return {active,poses:Object.fromEntries(Object.entries(objects).map(([id,state])=>[id,state.treePose]))};
}

test('stage maps are copied, replace previous stages and only key changed trees',()=>{
  const trees=createTreeStages(map);
  const input=new Map([['oak',0],['birch',1],['fir',2],['barn',0],['missing',1]]);
  assert.equal(trees.set(input,0,false),true);
  input.clear();
  assert.deepEqual(frame(trees,0),{active:false,poses:{oak:0,birch:1,fir:2}});
  assert.ok(treePoseWidth(1)<treePoseWidth(2)&&treePoseWidth(2)<1);
  assert.throws(()=>trees.set(new Map([['oak',2],['fir',1.5]]),0,true),TypeError);
  assert.equal(frame(trees,0).poses.oak,0);
  assert.equal(trees.set(new Map([['birch',3]]),0,true),true);
  assert.deepEqual(frame(trees,0).poses,{});
  assert.equal(trees.set(input,0,true),false);
});

test('fall is bounded, repeated updates do not restart it, and regrowth interrupts it',()=>{
  const trees=createTreeStages(map),cut=new Map([['oak',0],['birch',0],['fir',0]]);
  trees.set(cut,100,true);
  assert.deepEqual(frame(trees,100).poses,{oak:4,birch:4,fir:0});
  assert.equal(trees.set(cut,300,true),false);
  assert.ok(frame(trees,300).poses.oak>4);
  cut.set('oak',1);trees.set(cut,310,true);
  assert.equal(frame(trees,310).poses.oak,1);
  assert.deepEqual(frame(trees,520),{active:false,poses:{oak:1,birch:0,fir:0}});
});

test('reduced motion settles a fall permanently without scheduling more frames',()=>{
  const trees=createTreeStages(map);
  trees.set(new Map([['oak',0]]),100,true);
  assert.deepEqual(frame(trees,110,false),{active:false,poses:{oak:0}});
  assert.deepEqual(frame(trees,120),{active:false,poses:{oak:0}});
});
