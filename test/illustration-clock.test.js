import test from 'node:test';
import assert from 'node:assert/strict';
import {createWwwzardHomeScene} from '../examples/wwwzard-home.js';
import {IllustrationController,mountIllustrationWithRenderer} from '../src/illustration-core.js';
import {applyMotionLayers} from '../src/motion-layers.js';
import {ActorBehaviorRuntime} from '../src/actor-behaviors.js';
import {BehaviorRuntime} from '../src/behaviors.js';
import {ScenePointerInteraction} from '../src/pointer-interactions.js';

const providers={motionLayerSolver:applyMotionLayers,actorBehaviorFactory:ActorBehaviorRuntime,behaviorFactory:BehaviorRuntime,pointerFactory:ScenePointerInteraction};

test('stepRate sets the simulation step and is validated',()=>{
 const scene=createWwwzardHomeScene();
 const fast=new IllustrationController(scene,{...providers,stepRate:240});fast.step(1/60);assert.ok(Math.abs(fast.time-4/240)<1e-9);
 const normal=new IllustrationController(scene,providers);normal.step(1/60);assert.ok(Math.abs(normal.time-2/120)<1e-9);
 for(const stepRate of [0,29,241,120.5])assert.throws(()=>new IllustrationController(scene,{...providers,stepRate}),/stepRate/);
});

test('host input while playing keeps the clock and renders on the next frame',()=>{
 const frames=[],saved={};
 for(const key of ['matchMedia','requestAnimationFrame','cancelAnimationFrame','document','IntersectionObserver','ResizeObserver'])saved[key]=globalThis[key];
 globalThis.matchMedia=()=>({matches:false,addEventListener(){},removeEventListener(){}});
 globalThis.requestAnimationFrame=fn=>{frames.push(fn);return frames.length;};globalThis.cancelAnimationFrame=()=>{};
 globalThis.document={hidden:false,addEventListener(){},removeEventListener(){}};
 delete globalThis.IntersectionObserver;delete globalThis.ResizeObserver;
 try{
  let updates=0;const scene=createWwwzardHomeScene(),night=scene.actors.find(a=>scene.packs[a.pack].inputs?.night?.type==='number').id;
  const player=mountIllustrationWithRenderer({},scene,()=>({update(){updates++;},dispose(){}}),{...providers,hostMotion:false});
  const run=now=>frames.shift()(now);
  run(0);for(let i=1;i<=30;i++){const before=updates;player.setInput(night,'night',i/30);assert.equal(updates,before,'setInput renders on the next frame, not synchronously');run(i*1000/60);}
  assert.ok(Math.abs(player.controller.time-30/60)<=1/120+1e-9,`scene time ${player.controller.time} after 0.5 s of frames`);
  player.dispose();
 }finally{for(const [key,value] of Object.entries(saved))if(value===undefined)delete globalThis[key];else globalThis[key]=value;}
});

test('host input set right after mount paints synchronously, before the first frame',()=>{
 const frames=[],saved={};
 for(const key of ['matchMedia','requestAnimationFrame','cancelAnimationFrame','document','IntersectionObserver','ResizeObserver'])saved[key]=globalThis[key];
 globalThis.matchMedia=()=>({matches:false,addEventListener(){},removeEventListener(){}});
 globalThis.requestAnimationFrame=fn=>{frames.push(fn);return frames.length;};globalThis.cancelAnimationFrame=()=>{};
 globalThis.document={hidden:false,addEventListener(){},removeEventListener(){}};
 delete globalThis.IntersectionObserver;delete globalThis.ResizeObserver;
 try{
  const painted=[];const scene=createWwwzardHomeScene(),night=scene.actors.find(a=>scene.packs[a.pack].inputs?.night?.type==='number').id;
  const player=mountIllustrationWithRenderer({},scene,()=>({update(frame){painted.push(frame);},dispose(){}}),{...providers,hostMotion:false});
  const before=painted.length;player.setInput(night,'night',1);
  assert.equal(painted.length,before+1,'the input is painted before the first animation frame');
  assert.equal(painted.at(-1).actors.find(a=>a.id===night).inputs.night,1);
  assert.equal(player.controller.time,0,'painting early does not advance time');
  frames.shift()(0);assert.equal(player.controller.time,0,'the first frame steps 0 s');
  const after=painted.length;player.setInput(night,'night',0);assert.equal(painted.length,after,'after the first frame, input waits for the next frame');
  player.dispose();
 }finally{for(const [key,value] of Object.entries(saved))if(value===undefined)delete globalThis[key];else globalThis[key]=value;}
});
