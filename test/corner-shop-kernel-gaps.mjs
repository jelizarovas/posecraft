// Reproducible failing tests documenting behavior-kernel gaps encountered while
// migrating "The corner shop" (without modifying src/behavior-kernel.js,
// src/graph-extensions.js, src/gaze.js or src/locomotion.js).
// Run directly: node --test test/corner-shop-kernel-gaps.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import ona from '../examples/characters/ona.json' with {type:'json'};
import {IllustrationController} from '../packages/runtime/src/index.js';
import {kernelFeatures} from '../packages/runtime/src/kernel.js';
import {locomotionFeatures} from '../packages/runtime/src/locomotion.js';

const providers={...kernelFeatures,...locomotionFeatures};
const step=(c,seconds,dt=1/60)=>{for(let i=0;i<Math.round(seconds/dt);i++)c.step(dt);return c.frame();};

function performScene(){
 const d=structuredClone(ona);
 d.id='gap-repro';d.presentation='live';
 d.requiredFeatures=[...new Set([...d.requiredFeatures.filter(f=>f!=='rigid-body-physics'),'behavior-graphs','action-variations','graph-commands','graph-gaze','graph-locomotion'])];
 d.gaze=[{actor:'ona',joint:'head',maxAngle:20,omega:8}];
 d.locomotion=[{actor:'ona',mode:'ground-x',speed:100,clip:'walk'}];
 d.behaviorGraph={
  seed:1,initial:'idle',variables:{},
  activities:{
   inspect:{actor:'ona',transition:{duration:.2,interrupt:true},variants:[{id:'v1',clip:'think',weight:1,speed:{min:1,max:1}}],success:{base:1,modifiers:[]},onStart:[],onSuccess:[],onFailure:[]},
  },
  states:{
   idle:{actions:[]},
   inspecting:{actions:[{type:'perform',id:'inspect',activity:'inspect'}]},
   done:{actions:[{type:'input',actor:'ona',input:'action',value:'idle'}]},
   looking:{actions:[{type:'lookAt',id:'look',actor:'ona',target:{type:'point',x:450,y:150},duration:.4}]},
   looked:{actions:[]},
  },
  edges:[
   {id:'go',from:'*',to:'inspecting',event:'go',weight:1},
   {id:'done',from:'inspecting',to:'done',event:'actor.action.completed',match:{actor:'ona',id:'inspect'},weight:1},
   {id:'look',from:'*',to:'looking',event:'look',weight:1},
   {id:'looked',from:'looking',to:'looked',event:'actor.look.completed',match:{actor:'ona',id:'look'},weight:1},
  ],
 };
 return d;
}

test('GAP 1: completed perform activity stays latched forever, blocking live idle and leaving actor.state stuck on the activity name',()=>{
 const c=new IllustrationController(performScene(),providers);
 try{
  c.dispatch('go');
  step(c,4);
  assert.equal(c.frame().behavior.state,'done');
  // Expected: after perform completes, actor returns to live idle (state === 'idle', hasActivity === false).
  // Actual: ActionVariations.advance() sets active=false without removing the entry, so hasActivity stays true forever.
  assert.equal(c.frame().actors[0].state,'idle','actor should return to idle after perform completes');
  assert.equal(c.behaviors.hasActivity('ona'),false,'completed perform should release activity ownership');
 }finally{c.dispose();}
});

test('GAP 2: perform activity never completes under reducedMotion: true (unlike moveTo which completes immediately)',()=>{
 const c=new IllustrationController(performScene(),{...providers,reducedMotion:true});
 try{
  c.dispatch('go');
  step(c,5);
  // Expected: reducedMotion completes bounded perform commands (as moveTo does) so quests reach dialogue.
  // Actual: IllustrationController.tick() passes dt=0 to behaviors.tick(0) and ActionVariations ignores reducedMotion.
  assert.equal(c.frame().behavior.state,'done','perform should complete under reducedMotion');
 }finally{c.dispose();}
});

test('GAP 3: timed lookAt snaps pose under reducedMotion: true but never emits actor.look.completed',()=>{
 const c=new IllustrationController(performScene(),{...providers,reducedMotion:true});
 try{
  c.dispatch('look');
  step(c,1);
  // Expected: timed lookAt completes immediately under reducedMotion so edges waiting on actor.look.completed fire.
  // Actual: GazeRuntime.tick(0, time, ..., true) snaps s.x but checks time >= s.until (time + duration), which never triggers.
  assert.equal(c.frame().behavior.state,'looked','timed lookAt should emit actor.look.completed under reducedMotion');
 }finally{c.dispose();}
});
