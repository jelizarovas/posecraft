import {ActorBehaviorRuntime} from '../src/actor-behaviors.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {createCampfire} from '../examples/campfire.js';
import {IllustrationController} from '../src/illustration.js';
import {AnyCampfireEnsemble as CampfireEnsemble} from '../src/ensemble-legacy.js';
import {BehaviorRuntime} from '../src/behaviors.js';
import {ScenePointerInteraction} from '../src/pointer-interactions.js';
import {SceneController} from '../src/scene.js';
import {spatialKinematics} from '../src/spatial.js';
import {sampleEmitters} from '../src/emitters.js';
import {lightingConfig,sampleLighting} from '../src/lighting.js';
import {observeCampfire,runScenario,replay,scenarioDocument,campers,firstOf,ofType,near,trigger,douse,ignite,throwFood,shoo,kernelProviders,fireState} from './helpers/choreography.js';
const fireOf=(d,f)=>observeCampfire(d,f).fire;
const volunteered=trace=>trace.events.some(e=>e.type==='fire-approach');
const actor=(frame,id)=>frame.actors.find(a=>a.id===id);
const world=(document,frame,id,joint)=>{const a=actor(frame,id),source=document.actors.find(v=>v.id===id),w=spatialKinematics(document.packs[source.pack],a.pose)[joint],p=a.placement;return {x:p.x+w.x*p.scale,y:p.y+w.y*p.scale};};
const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);

test('editable fire graph disables heat, all fire effects and linked lighting without changing authored emitters',()=>{
 const d=createCampfire(),c=new SceneController(d),first=campers(d)[0];assert.equal(d.presentation,'live');douse(c);const initial=c.frame(),cold=c.seek(5);assert.equal(cold.behavior.state,'cold');assert.equal(cold.behavior.variables.fireEnabled,false);assert.equal(fireOf(d,cold).lit,false);
 for(const id of campers(d)){assert.equal(actor(cold,id).heat,actor(initial,id).heat,'no heating without fire');assert.ok(actor(cold,id).pose['camp-cold.opacity']>.3);assert.match(actor(cold,id).activity,/cold/);assert.equal(actor(cold,id).pose['snack-flame.opacity'],0);}
 assert.ok(sampleEmitters(d,5,cold).every(e=>e.particles.every(p=>p.opacity===0)));assert.equal(sampleLighting(lightingConfig(d,cold),5).intensity,0);assert.ok(c.document.emitters.every(e=>e.enabled));trigger(c,'burn');assert.equal(actor(c.frame(),first).heat,actor(cold,first).heat,'a cold fire cannot burn food');assert.ok(!observeCampfire(d,c.frame()).events.some(e=>e.type==='burn'));c.dispose();
});

test('a cold fire stays cold for the authored recovery window before a camper volunteers',()=>{
 for(const seed of [20260917,5,11]){const d=scenarioDocument('fire-out');d.behaviorGraph.seed=seed;const {trace}=runScenario('fire-out',{document:d,stopWhen:volunteered}),off=firstOf(trace,'fire-off'),approach=firstOf(trace,'fire-approach');
  assert.ok(off&&approach,'seed '+seed);const delay=approach.t-off.t;assert.ok(delay>=8-1e-9&&delay<=20,`seed ${seed}: relight attempt ${delay} s after the fire went out`);assert.ok(!trace.fire.some(f=>f.lit&&f.t>off.t&&f.t<approach.t),'nothing relights before the volunteer');}
});

test('editing recovery delay changes the live sequence and helper walks, relights, and returns before cooking resumes',()=>{
 const {document:d,steps,trace}=runScenario('fire-out-fast-recovery'),approach=firstOf(trace,'fire-approach'),lit=firstOf(trace,'fire-lit'),back=firstOf(trace,'fire-returned');
 assert.ok(approach&&lit&&back);assert.ok(approach.t<=3,`a 1 s recovery delay starts the walk promptly (${approach.t})`);const id=approach.actors[0],bystander=campers(d).find(v=>v!==id);assert.deepEqual(lit.actors,[id]);assert.deepEqual(back.actors,[id]);assert.ok(approach.t<lit.t&&lit.t<back.t,'walk, relight, return');
 assert.ok(lit.t-approach.t>=1&&lit.t-approach.t<=8,'the walk and relight take visible time');assert.ok(back.t-lit.t<=8);
 const walk=trace.displacements.find(v=>v.actor===id);assert.ok(walk&&walk.maxDistance>4,'the helper walks to the fire');assert.ok(walk.to!==null&&walk.to<=back.t+.1,'and back to the seat');assert.ok(!trace.displacements.some(v=>v.actor!==id),'only the helper moves');
 const c=replay(d,steps,trace);
 try{
  const walking=c.seek((approach.t+lit.t)/2);assert.equal(fireOf(d,walking).actor,id);assert.ok(actor(walking,id).groundY!==undefined);
  const restored=c.seek(lit.t+.5);assert.equal(fireOf(d,restored).lit,true);assert.equal(fireState(restored),'warm');assert.equal(restored.behavior.variables.fireEnabled,true);assert.ok(sampleEmitters(d,lit.t+.5,restored).some(e=>e.particles.some(p=>p.opacity>0)));
  const returned=c.seek(back.t+.5);assert.equal(fireOf(d,returned).actor,null);assert.deepEqual(actor(returned,id).placement,d.actors.find(a=>a.id===id).transform);assert.ok(actor(returned,bystander).heat>actor(walking,bystander).heat,'cooking resumes');
 }finally{c.dispose();}
});

test('food release produces one ballistic snack, anger, disappearance and replacement without interrupting fire state',()=>{
 const d=createCampfire(),c=new SceneController(d),id=campers(d)[0];throwFood(c,{actor:id,x:390,y:160});const first=c.frame();assert.ok(distance(world(d,first,id,'food'),{x:390,y:160})<.01,'the snack starts where it was released');
 const samples=[];for(let t=.05;t<=5.001;t+=.05){const f=c.seek(t);samples.push({t,f,food:world(d,f,id,'food'),opacity:actor(f,id).pose['food.opacity']});}
 assert.ok(samples.some((s,i)=>i>=4&&s.t<=1&&distance(s.food,samples[i-4].food)>8),'the snack flies');assert.ok(samples.some(s=>s.t<=.6&&actor(s.f,id).pose['camp-angry.opacity']>.9),'anger shows promptly');
 const gone=samples.find(s=>s.opacity===0);assert.ok(gone&&gone.t<=3,'the snack disappears within 3 s');assert.equal(actor(gone.f,id).pose['toast.opacity'],0);assert.ok(samples.some(s=>s.t>gone.t&&s.opacity===1),'a fresh snack replaces it within 5 s');
 assert.ok(samples.every(s=>fireState(s.f)==='warm'),'the fire state is untouched');assert.ok(observeCampfire(d,samples.at(-1).f).events.some(e=>e.type==='angry'&&e.actors[0]===id));c.dispose();
});

test('shoo gesture is actor targeted and does not reset the cold recovery deadline',()=>{
 const d=createCampfire(),[other,target]=campers(d),gesture={at:2,run:c=>shoo(c,{actor:target,x:480,y:200})},plain=runScenario('fire-out',{stopWhen:volunteered}),shooed=runScenario('fire-out',{steps:[gesture],stopWhen:volunteered});
 assert.ok(Math.abs(firstOf(shooed.trace,'fire-approach').t-firstOf(plain.trace,'fire-approach').t)<=.05,'the relight is not postponed by the shoo');
 const c=replay(shooed.document,shooed.steps,shooed.trace);try{const f=c.seek(2.5);assert.match(actor(f,target).activity,/shooing/);assert.ok(actor(f,target).pose['camp-angry.opacity']>.9);assert.equal(actor(f,other).pose['camp-angry.opacity'],0);}finally{c.dispose();}
});

test('fire recovery and pointer reactions replay identically across frame cadence',()=>{
 const d=createCampfire(),a=new SceneController(d),b=new SceneController(d),target=campers(d)[1];for(const c of [a,b]){douse(c);shoo(c,{actor:target,x:480,y:200});}for(let i=0;i<1200;i++)a.step(1/60);const af=a.frame(),bf=b.seek(20);near(observeCampfire(d,af),observeCampfire(d,bf));assert.equal(af.behavior.state,bf.behavior.state);for(const id of campers(d)){assert.ok(distance(actor(af,id).placement,actor(bf,id).placement)<1e-6);for(const key of Object.keys(actor(af,id).pose))assert.ok(Math.abs(actor(af,id).pose[key]-actor(bf,id).pose[key])<1e-6,key);}a.dispose();b.dispose();
});

test('retiring a relighter releases their reservation and another camper can recover the fire',()=>{
 const {document:d,steps,trace}=runScenario('fire-relighter-retired'),[first,second]=ofType(trace,'fire-approach'),cancelled=firstOf(trace,'fire-recovery-cancelled'),retiredAt=trace.inputs.find(v=>v.step===1)?.t;
 assert.ok(retiredAt!==undefined,'the walking volunteer was retired');assert.ok(first&&cancelled&&second,'recovery is cancelled and re-offered');const id=first.actors[0];assert.deepEqual(cancelled.actors,[id]);assert.ok(cancelled.t-retiredAt<=.2);assert.notEqual(second.actors[0],id,'a different camper volunteers');assert.ok(second.t>=cancelled.t&&second.t-cancelled.t<=1);
 const lit=firstOf(trace,'fire-lit',second.t),back=firstOf(trace,'fire-returned',second.t);assert.ok(lit,'the fire is recovered');assert.deepEqual(lit.actors,second.actors);assert.ok(back,'the second helper returns');
 const c=replay(d,steps,trace);try{const done=c.seek(back.t+.5);assert.equal(fireOf(d,done).lit,true);assert.deepEqual(actor(done,id).placement||d.actors.find(a=>a.id===id).transform,d.actors.find(a=>a.id===id).transform,'the retired volunteer is back on the seat');}finally{c.dispose();}
});

test('a second extinguishing cycle restarts autonomously while the social scene continues',()=>{
 const {trace}=runScenario('fire-out-twice'),again=trace.inputs.find(v=>v.step===1)?.t;assert.ok(again!==undefined,'the fire was doused a second time after the first recovery');
 const relit=firstOf(trace,'fire-lit',again),back=firstOf(trace,'fire-returned',again);assert.ok(relit&&back,'the second cycle recovers on its own');assert.ok(relit.t-again>=8-1e-9,'after the authored delay');
 const final=trace.fire.at(-1);assert.equal(final.lit,true);assert.equal(final.state,'warm');assert.ok(trace.events.some(e=>['conversation','meteor','stars','dozing','doze'].includes(e.type)&&e.t>again),'social life continues during and after');
});


test('unavailable authored flames cannot heat food or signal restoration in full and lightweight runtimes',()=>{
 for(const patch of [{enabled:false},{rate:0},{opacity:0}]){const d=createCampfire();Object.assign(d.emitters.find(e=>e.id==='fire-flame'),patch);const full=new SceneController(d),lite=new IllustrationController(d,{...kernelProviders,actorBehaviorFactory:ActorBehaviorRuntime,ensembleFactory:CampfireEnsemble,behaviorFactory:BehaviorRuntime,pointerFactory:ScenePointerInteraction});for(const c of [full,lite]){const initial=c.frame(),cold=c.seek(25);assert.equal(fireOf(d,cold).lit,false);assert.equal(fireOf(d,cold).available,false);assert.equal(fireOf(d,cold).blocked,true);assert.equal(fireOf(d,cold).heat,0);assert.ok(!observeCampfire(d,cold).events.some(e=>e.type==='fire-lit'));assert.ok(observeCampfire(d,cold).events.some(e=>e.type==='fire-restart-blocked'));for(const id of campers(d))assert.equal(actor(cold,id).heat,actor(initial,id).heat);ignite(c);assert.equal(fireOf(d,c.frame()).lit,false);assert.ok(sampleEmitters(d,25,c.frame()).every(e=>e.particles.every(p=>p.opacity===0)));assert.equal(sampleLighting(lightingConfig(d,c.frame()),25).intensity,0);}assert.deepEqual(observeCampfire(d,full.frame()),observeCampfire(d,lite.frame()));assert.deepEqual(full.frame().emitterOverrides,lite.frame().emitterOverrides);full.dispose();lite.dispose();}
});

test('graph flame disable controls heat and visuals; an explicit enable restores both runtimes',()=>{
 const d=createCampfire();d.behaviorGraph.handlers.push({event:'disable-source',actions:[{type:'emitter',emitter:'fire-flame',enabled:false}]},{event:'enable-source',actions:[{type:'emitter',emitter:'fire-flame',enabled:true}]});const full=new SceneController(d),lite=new IllustrationController(d,{...kernelProviders,actorBehaviorFactory:ActorBehaviorRuntime,ensembleFactory:CampfireEnsemble,behaviorFactory:BehaviorRuntime,pointerFactory:ScenePointerInteraction});for(const c of [full,lite]){c.dispatch('disable-source');const cold=c.seek(25);assert.equal(fireOf(d,cold).available,false);assert.equal(fireOf(d,cold).blocked,true);assert.equal(cold.emitterOverrides['fire-flame'].enabled,false);assert.ok(!observeCampfire(d,cold).events.some(e=>e.type==='fire-lit'));c.dispatch('enable-source');c.step(.05);const warm=c.frame();assert.equal(fireOf(d,warm).lit,true);assert.equal(fireOf(d,warm).available,true);assert.equal(fireOf(d,warm).blocked,false);assert.equal(warm.emitterOverrides['fire-flame'].enabled,true);assert.equal(warm.behavior.state,'warm');assert.ok(observeCampfire(d,warm).events.some(e=>e.type==='fire-lit'));}assert.deepEqual(observeCampfire(d,full.frame()),observeCampfire(d,lite.frame()));full.dispose();lite.dispose();
});
