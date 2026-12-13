import test from 'node:test';
import assert from 'node:assert/strict';
import {statSync} from 'node:fs';
import {createTownMap} from '../examples/town-map.js';
import {MapIndex,projectMap,terrainHeightOffset} from '../src/map.js';
import {mapImageBounds} from '../src/map-art-layout.js';
import {ladderTravel,manualTraversalPlan,traversalEndpoints} from '../src/map-traversal.js';
import {ladderPose} from '../tools/adventurer-traversal-poses.mjs';

test('ladder poses alternate diagonal pairs while the supporting boot and wrist hold height',()=>{
 for(const steps of [6,10,14]){
  const poseAt=rungs=>ladderPose(.1+.76*rungs/steps,rungs,steps);
  assert.deepEqual(ladderPose(0,0,steps),ladderPose(1,steps,steps));
  assert.equal(ladderTravel(.08),0);assert.equal(ladderTravel(.9),1);
  for(let rung=0;rung<steps-3;rung++){
   const boot=rung%2?'leftBoot':'rightBoot',hand=rung%2?'rightHand':'leftHand';
   const before=poseAt(rung),after=poseAt(rung+1);
   assert.ok(before[boot][1]>after[boot][1]+.5);
   assert.ok(before[hand][1]>after[hand][1]+.5);
   for(const fraction of [.2,.5,.8]){
    const pose=poseAt(rung+fraction);
    assert.ok(Math.abs(pose[boot][1]+fraction*.58-before[boot][1])<1e-6);
    assert.ok(Math.abs(pose[hand][1]+fraction*.58-before[hand][1])<1e-6);
   }
  }
 }
});

test('timber ladders span dry faces with reversible crossings and aligned artwork',()=>{
 const map=createTownMap(),index=new MapIndex(map);
 const ladders=map.props.filter(prop=>prop.art?.startsWith('timber-ladder-'));
 assert.equal(ladders.length,3);
 let bytes=0;
 for(const prop of ladders){
  const [low,high]=traversalEndpoints(prop);
  const rise=terrainHeightOffset(map,high)-terrainHeightOffset(map,low);
  assert.equal(prop.art,`timber-ladder-${rise}`);
  const image=map.art.images[prop.art];
  bytes+=statSync(new URL(`../public/${image.src}`,import.meta.url)).size;
  const bounds=mapImageBounds(map,{x:prop.x+prop.width/2,y:prop.y+prop.height/2},image);
  for(const [entry,landing,action] of [[low,high,'climb-up'],[high,low,'climb-down']]){
   assert.notEqual(map.terrain[Math.floor(entry.y)*map.width+Math.floor(entry.x)],2);
   const plan=manualTraversalPlan(index,prop,entry);
   assert.equal(plan.action,action);assert.deepEqual(plan.landing,landing);
   assert.equal(plan.heading,Math.atan2(high.y-low.y,high.x-low.x));
   const feet=projectMap(map,entry);
   assert.ok(Math.abs(feet.x-bounds.x-bounds.width/2)<bounds.width/4);
   assert.ok(feet.y>=bounds.y&&feet.y<=bounds.y+bounds.height);
  }
 }
 assert.ok(bytes<50000);
});
