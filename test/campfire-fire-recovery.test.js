// Fire recovery as authored graph data: `cold` has room for authored actions, converters stay inside the engine's
// limits (or say why not), an already converted file still gets the relight timer, `blocked` cancels the relight
// clock, and a click on the fire toggles it under every motion setting.
import test from 'node:test';
import assert from 'node:assert/strict';
import {SceneController} from '../src/scene.js';
import {IllustrationController} from '../src/illustration.js';
import {BehaviorRuntime} from '../src/behaviors.js';
import {ActorBehaviorRuntime} from '../src/actor-behaviors.js';
import {AnyCampfireEnsemble} from '../src/ensemble-legacy.js';
import {ScenePointerInteraction} from '../src/pointer-interactions.js';
import {validateDocument} from '../src/schema.js';
import {createCampfire,convertCampfireSharing,upgradeCampfireFire} from '../examples/campfire.js';
import {addFlameSwitch,kernelProviders,preShareCampfire,observeCampfire} from './helpers/choreography.js';

const lite=(d,options={})=>new IllustrationController(d,{...kernelProviders,behaviorFactory:BehaviorRuntime,actorBehaviorFactory:ActorBehaviorRuntime,ensembleFactory:AnyCampfireEnsemble,pointerFactory:ScenePointerInteraction,...options});
const controllers=(d,options)=>[new SceneController(structuredClone(d),options),lite(structuredClone(d),options)];
const graph=c=>c.graph||c.behaviors;
const lit=(c)=>observeCampfire(c.document,c.frame()).fire.lit;
const custom={type:'broadcast',event:'shiver',target:'all'};

/** A Fire-3 file saved before this change: the cleanup repeated in `cold` and `blocked`, an `after` relight edge,
 * a click that only douses, and no `fire-out` handler. */
function savedFire3(){
 const d=createCampfire(),g=d.behaviorGraph,cleanup=g.handlers.find(h=>h.event==='fire-out').actions;
 g.handlers=g.handlers.filter(h=>h.event!=='fire-out');
 g.states.cold.actions=[{type:'set',variable:'fireEnabled',value:false},{type:'ensemble',event:'fire-off'},...structuredClone(cleanup)];
 g.states.blocked.actions=[{type:'set',variable:'fireEnabled',value:false},{type:'ensemble',event:'fire-off'},...structuredClone(cleanup)];
 g.states.warm.actions=g.states.warm.actions.filter(a=>a.id!=='relight-clock');
 const recover=g.edges.find(e=>e.id==='recover');delete recover.event;recover.after={min:8,max:14};
 g.edges=g.edges.filter(e=>!e.id.startsWith('tend-'));
 d.interactions.find(i=>i.id==='fire-click').event='extinguish-fire';delete d.actors.find(a=>a.id==='fire').role;
 return d;
}

test('cold keeps room for authored actions; the lost-fire cleanup lives in one fire-out handler',()=>{
 const d=createCampfire(),g=d.behaviorGraph;
 assert.ok(g.states.cold.actions.length<=4,'cold: '+g.states.cold.actions.length);
 assert.ok(g.states.blocked.actions.length<=4,'blocked: '+g.states.blocked.actions.length);
 const out=g.handlers.find(h=>h.event==='fire-out');assert.ok(out&&out.actions.length<=16);
 for(const id of ['cold','blocked'])assert.ok(g.states[id].actions.some(a=>a.type==='event'&&a.event==='fire-out'),id+' raises fire-out');
 assert.ok(g.handlers.length<=31,'leaves a scene handler for authors: '+g.handlers.length);
 g.states.cold.actions.push(...Array.from({length:12},(_,i)=>({...custom,event:'shiver-'+i})));
 assert.equal(validateDocument(d).valid,true,'twelve more cold actions still validate');
});

test('dousing ends a conversation and a share through fire-out, on both controllers',()=>{
 for(const c of controllers(createCampfire())){
  try{c.triggerEnsemble('share');for(let i=0;i<60&&!graph(c).roles.giver;i++)c.step(1/20);assert.ok(graph(c).roles.giver,'a share started');
   c.dispatch('extinguish-fire');c.step(.05);
   assert.equal(graph(c).state,'cold');assert.equal(graph(c).roles.giver,null);assert.equal(graph(c).roles.receiver,null);
   assert.ok(!graph(c).reservations.some(r=>r.id==='share'||r.id==='chat'),'reservations released');
   assert.ok(graph(c).timers.some(t=>t.id==='relight-clock'),'the relight clock runs');
  }finally{c.dispose();}
 }
});

test('the pre-share fixture with a custom cold action converts inside the 16-action limit',()=>{
 const old=preShareCampfire();old.behaviorGraph.states.cold.actions.push(custom);
 const next=convertCampfireSharing(old),cold=next.behaviorGraph.states.cold.actions;
 assert.equal(validateDocument(next).valid,true,JSON.stringify(validateDocument(next).errors));
 assert.ok(cold.length<=16);assert.deepEqual(cold.at(-1),custom,'the custom action stays in cold');
 assert.ok(!next.behaviorGraph.states.blocked.actions.some(a=>a.event==='shiver'),'it is not copied to blocked');
 const fresh=createCampfire();for(const key of ['handlers','edges'])assert.deepEqual(next.behaviorGraph[key],fresh.behaviorGraph[key],key);
 assert.deepEqual(next.interactions,fresh.interactions);assert.equal(next.actors.find(a=>a.id==='fire').role,'prop');
});

test('a conversion that cannot fit says which state is full instead of producing an invalid file',()=>{
 const old=preShareCampfire();old.behaviorGraph.states.cold.actions.push(...Array.from({length:13},(_,i)=>({...custom,event:'shiver-'+i})));
 assert.throws(()=>convertCampfireSharing(old),/"cold" state 17 actions; a state holds at most 16/);
});

test('an already converted Fire-3 file gets the timer, fire-out, blocked clock cancel and click toggle; once',()=>{
 const saved=savedFire3();assert.equal(validateDocument(saved).valid,true);
 const next=convertCampfireSharing(saved),fresh=createCampfire();
 assert.equal(next.revision,saved.revision+1);
 for(const key of ['behaviorGraph','interactions','actors','requiredFeatures'])assert.deepEqual(next[key],fresh[key],key);
 assert.equal(convertCampfireSharing(next),next,'idempotent: a second conversion changes nothing');
 assert.deepEqual(upgradeCampfireFire(structuredClone(next)),next);
});

test('blocked cancels the relight clock',()=>{
 for(const c of controllers(addFlameSwitch(createCampfire()))){
  try{c.dispatch('extinguish-fire');c.step(.05);assert.ok(graph(c).timers.some(t=>t.id==='relight-clock'));
   c.dispatch('disable-source');c.dispatch('ignite-fire');c.step(.05);assert.equal(graph(c).state,'blocked');
   assert.ok(!graph(c).timers.some(t=>t.id==='relight-clock'),'no relight is pending while the flame is unavailable');
   for(let i=0;i<20*20;i++)c.step(1/20);assert.equal(graph(c).state,'blocked');assert.equal(graph(c).roles.helper,null);
  }finally{c.dispose();}
 }
});

test('a click on the fire toggles it: lit fire goes out, dark logs call a helper to relight, under reduced and full motion',()=>{
 for(const reducedMotion of [true,false])for(const c of controllers(createCampfire(),{reducedMotion})){
  const label=(reducedMotion?'reduced ':'full ')+c.constructor.name;
  try{assert.equal(c.document.interactions.find(i=>i.id==='fire-click').event,'tend-fire');
   c.dispatch('tend-fire');if(!reducedMotion)c.step(.05);assert.equal(graph(c).state,'cold',label);assert.equal(lit(c),false,label);
   c.dispatch('tend-fire');
   if(reducedMotion)assert.equal(graph(c).state,'warm',label+': relit inside the click without a running clock');
   else{assert.notEqual(graph(c).state,'cold',label);const helper=graph(c).roles.helper;assert.ok(helper,label+': a camper goes to relight');for(let i=0;i<20*12&&graph(c).state!=='warm';i++)c.step(1/20);assert.equal(graph(c).state,'warm',label);}
   assert.equal(lit(c),true,label);
   c.dispatch('tend-fire');if(!reducedMotion)c.step(.05);assert.equal(graph(c).state,'cold',label+': and out again');
  }finally{c.dispose();}
 }
});

test('the host extinguish-fire event never relights dark logs',()=>{
 for(const c of controllers(createCampfire(),{reducedMotion:true})){
  try{c.dispatch('extinguish-fire');assert.equal(graph(c).state,'cold');c.dispatch('extinguish-fire');assert.equal(graph(c).state,'cold');assert.equal(lit(c),false);}finally{c.dispose();}
 }
});

test('a click binding cooldown collapses on the next click under reduced motion; with motion it still spaces clicks',()=>{
 const click=c=>c.pointer({binding:'fire-click',phase:'click',x:400,y:315});
 for(const c of controllers(createCampfire(),{reducedMotion:true})){
  try{click(c);assert.equal(graph(c).state,'cold');click(c);assert.equal(graph(c).state,'warm','the second click relights without a running clock');click(c);assert.equal(graph(c).state,'cold');}finally{c.dispose();}
 }
 for(const c of controllers(createCampfire())){
  try{click(c);c.step(.05);assert.equal(graph(c).state,'cold');click(c);c.step(.05);assert.equal(graph(c).state,'cold','a click inside the 0.8 s cooldown is ignored');
   for(let i=0;i<20;i++)c.step(.05);click(c);c.step(.05);assert.notEqual(graph(c).state,'cold','after the cooldown the click starts the relight');}finally{c.dispose();}
 }
});

test('reduced-motion clicks replay the same way on cold and cached seek',()=>{
 const click=c=>c.pointer({binding:'fire-click',phase:'click',x:400,y:315});
 for(const c of controllers(createCampfire(),{reducedMotion:true})){
  try{click(c);click(c);assert.equal(graph(c).state,'warm');
   assert.ok(c.log.filter(e=>e.type==='pointer').every(e=>e.reset),'reduced-motion clicks are logged with their cooldown reset');
   // Seek replays at full motion (as for dispatched events), so the relight click starts the walk rather than settling.
   const viaEvents=controllers(createCampfire(),{reducedMotion:true})[c instanceof SceneController?0:1];viaEvents.dispatch('tend-fire');viaEvents.dispatch('tend-fire');viaEvents.seek(0);const expected=graph(viaEvents).state;viaEvents.dispose();
   c.seek(0);const first=graph(c).state;assert.notEqual(first,'cold','cold seek replays the relight click');assert.equal(first,expected,'the click replays like the same events');
   c.seek(0);assert.equal(graph(c).state,first,'cached seek matches cold seek');
  }finally{c.dispose();}
 }
});
