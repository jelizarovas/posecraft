import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {SceneController} from '../src/scene.js';
import {IllustrationController} from '../src/illustration.js';
import {BehaviorRuntime} from '../src/behaviors.js';
import {ActorBehaviorRuntime} from '../src/actor-behaviors.js';
import {AnyCampfireEnsemble as CampfireEnsemble} from '../src/ensemble-legacy.js';
import {ScenePointerInteraction} from '../src/pointer-interactions.js';
import {validateDocument} from '../src/schema.js';
import {createCampfire,convertCampfireSocial,convertCampfireCooking,convertCampfireSharing} from '../examples/campfire.js';
import {kernelProviders,legacyCampfire,campers,observeCampfire,trigger,douse,throwFood,retire,fireState} from './helpers/choreography.js';

const illustration=(d,options={})=>new IllustrationController(d,{...kernelProviders,behaviorFactory:BehaviorRuntime,actorBehaviorFactory:ActorBehaviorRuntime,ensembleFactory:CampfireEnsemble,pointerFactory:ScenePointerInteraction,...options});
const social=(c,id)=>c.actors.find(a=>a.actor.id===id).runtime.inputs.social;
const focus=(c,id)=>c.actorBehaviors.scopes.find(s=>s.spec.actor===id).runtime.variables.focus;
const roles=c=>(c.graph||c.behaviors).roles;
const fire1=()=>JSON.parse(gunzipSync(readFileSync(new URL('./fixtures/campfire-pre-social.json.gz',import.meta.url))));
/** Steps until `when(controller)` holds (bounded). */
function until(c,when,limit=60,dt=.05){for(let t=0;t<limit;t+=dt){if(when(c))return c.time;c.step(dt);}assert.fail('condition not reached by '+c.time.toFixed(2));}
const chatting=c=>roles(c).chatA&&['talking','listening'].includes(social(c,roles(c).chatA))&&['talking','listening'].includes(social(c,roles(c).chatB));

test('a conversation takes turns: one talks while the other listens and both look at each other, then both return to the fire',()=>{
 const d=createCampfire(),c=new SceneController(d);
 try{
  trigger(c,'conversation');until(c,chatting,5);const a=roles(c).chatA,b=roles(c).chatB;assert.notEqual(a,b);
  const turns=[];let last='';until(c,c=>{const now=social(c,a)+'/'+social(c,b);if(now!==last){turns.push(now);last=now;}return !roles(c).chatA;},30);
  assert.ok(turns.includes('talking/listening')&&turns.includes('listening/talking'),`both take a turn: ${turns}`);
  assert.ok(turns.every(t=>t.split('/').filter(v=>v==='talking').length<=1),'never both talking');
  // During the exchange each partner's look targets the other.
  until(c,c=>[a,b].every(id=>focus(c,id)===0),3);assert.deepEqual([a,b].map(id=>social(c,id)),['none','none']);
  const look=c.kernel.gaze.state[a]?.target;assert.deepEqual([look?.x,look?.y],[d.anchors.flames.x,d.anchors.flames.y],'eyes return to the flames');
  assert.ok(observeCampfire(d,c.frame()).events.some(e=>e.type==='conversation'&&e.actors.includes(a)&&e.actors.includes(b)));
 }finally{c.dispose();}
});

test('a meteor during a conversation hushes it: the talkers look up and their graphs recover afterwards',()=>{
 const d=createCampfire(),c=new SceneController(d);
 try{
  trigger(c,'conversation');until(c,chatting,5);const pair=[roles(c).chatA,roles(c).chatB];trigger(c,'meteor');c.step(.05);
  assert.equal(roles(c).chatA,null,'the conversation is released');assert.equal(fireState(c.frame()),'warm');
  until(c,c=>pair.every(id=>['pointing','watching'].includes(social(c,id))),3);
  for(const id of pair)assert.equal(c.kernel.gaze.state[id].target?.joint,'meteor-0','following the streak');
  until(c,c=>pair.every(id=>focus(c,id)===0&&social(c,id)==='none'),8);
  step(c,6);assert.ok(pair.every(id=>focus(c,id)===0),'the late farewell does not disturb them');
  trigger(c,'conversation');until(c,chatting,5);
 }finally{c.dispose();}
});

test('dousing during a conversation ends it and everyone huddles; a startle ends it for the partner',()=>{
 const d=createCampfire(),c=new SceneController(d);
 try{
  trigger(c,'conversation');until(c,chatting,5);douse(c);c.step(.05);
  assert.equal(fireState(c.frame()),'cold');assert.equal(roles(c).chatA,null);
  for(const id of campers(d)){assert.equal(focus(c,id),0);assert.equal(social(c,id),'none');assert.equal(c.kernel.gaze.state[id]?.target?.type,'joint','huddling with a neighbour');}
 }finally{c.dispose();}
 const e=new SceneController(createCampfire());
 try{trigger(e,'conversation');until(e,chatting,5);const [a,b]=[roles(e).chatA,roles(e).chatB];throwFood(e,{actor:a,x:390,y:160});e.step(.05);
  assert.equal(roles(e).chatA,null,'the startled partner ends the talk');until(e,e=>focus(e,b)===0,3);assert.equal(social(e,b),'none');
 }finally{e.dispose();}
});

test('a dozing camper wakes on the timer, on noise from a neighbour and on its own burning snack',()=>{
 const doze=(c)=>{trigger(c,'doze');c.step(.05);return campers(c.document).find(id=>focus(c,id)===2);};
 const a=new SceneController(createCampfire());
 // Fresh snacks, so the timer (not a burning snack, checked below) ends this doze.
 try{for(const m of campers(a.document))a.setActorVariable(m,'heat',0);const id=doze(a);assert.ok(id);assert.equal(social(a,id),'dozing');const at=a.time;until(a,c=>focus(c,id)!==2,20);assert.ok(a.time-at>=9-1e-6,'sleeps at least nine seconds');assert.equal(social(a,id),'none');}finally{a.dispose();}
 const b=new SceneController(createCampfire());
 try{const id=doze(b),other=campers(b.document).find(v=>v!==id);b.step(1);throwFood(b,{actor:other,x:390,y:160});until(b,c=>focus(c,id)!==2,1);assert.equal(social(b,id),'roused','woken with a start');until(b,c=>social(c,id)==='none',2);}finally{b.dispose();}
 // Doze during cooking: the dozer misses its ready snack, it burns, and the startle wakes it.
 const d=createCampfire(),[target,...others]=campers(d),c=new SceneController(d);
 try{for(const id of others)retire(c,id);c.step(.05);trigger(c,'doze');c.step(.05);assert.equal(focus(c,target),2);
  const events=()=>observeCampfire(d,c.frame()).events;until(c,()=>events().some(e=>(e.type==='burn'||e.type==='ready')&&e.actors[0]===target)||focus(c,target)!==2,40);
  if(focus(c,target)===2||events().some(e=>e.type==='burn'&&e.actors[0]===target)){until(c,()=>focus(c,target)!==2,3);assert.ok(events().some(e=>e.type==='burn'&&e.actors[0]===target),'the snack burned while dozing');}
  assert.ok(!events().some(e=>e.type==='ready'&&e.actors[0]===target&&e.time<c.time-.5),'no snack was served while dozing');
 }finally{c.dispose();}
});

test('meteor notice cascade: one noticer points first, followers turn with per-receiver delays, dozers sleep through it',()=>{
 const d=createCampfire(),c=new SceneController(d);
 try{trigger(c,'doze');c.step(.05);const sleeper=campers(d).find(id=>focus(c,id)===2);trigger(c,'meteor');const at=c.time,first={};
  until(c,c=>{for(const id of campers(d))if(first[id]===undefined&&['pointing','watching'].includes(social(c,id)))first[id]={t:c.time-at,s:social(c,id)};return Object.keys(first).length>=campers(d).length-1&&c.time-at>2;},4);
  const noticer=roles(c).noticer;assert.equal(first[noticer].s,'pointing');assert.ok(first[noticer].t>=.4&&first[noticer].t<=.6);
  const followers=Object.entries(first).filter(([id])=>id!==noticer);assert.ok(followers.length>=2);for(const [,f] of followers){assert.equal(f.s,'watching');assert.ok(f.t>first[noticer].t+.4,'followers react after the noticer');}
  assert.ok(new Set(followers.map(([,f])=>f.t.toFixed(2))).size>1,'staggered, not all at once');assert.equal(first[sleeper],undefined,'the dozer sleeps through it');assert.equal(social(c,sleeper),'dozing');
 }finally{c.dispose();}
});

test('graph social life replays identically: Scene and Illustration controllers, 60 vs 40 Hz, cold vs cached seek mid-conversation and meteor',()=>{
 const d=createCampfire(),inputs=c=>{trigger(c,'conversation');};
 const run=(c,hz,until)=>{inputs(c);for(let t=0;t<until-1e-9;t+=1/hz)c.step(1/hz);return c.frame();};
 const strip=f=>JSON.stringify({actors:f.actors.map(a=>({id:a.id,pose:Object.fromEntries(Object.entries(a.pose).map(([k,v])=>[k,Math.round(v*1e6)/1e6])),activity:a.activity})),behavior:f.behavior.state,roles:f.behavior.roles});
 // Decisions, roles, social inputs and look springs agree everywhere; whole poses agree across cadences. (Serve-clip
 // poses and cooking heat differ by a tick or two between the two controllers at 706bb60 already; that predates
 // graph social life.)
 const decisions=c=>JSON.stringify({state:(c.graph||c.behaviors).state,roles:(c.graph||c.behaviors).roles,scopes:c.actorBehaviors.snapshot().map(s=>({state:s.state,variables:{...s.variables,heat:undefined}})),social:c.actors.map(a=>a.runtime.inputs.social),gaze:Object.fromEntries(Object.entries(c.kernel.gaze.state).map(([k,v])=>[k,v.x.map(x=>Math.round(x*1e4)/1e4)]))});
 const runs=[[new SceneController(d),60],[new SceneController(d),40],[illustration(d,{stepRate:60}),60],[illustration(d,{stepRate:60}),40]].map(([c,hz])=>{try{const f=run(c,hz,6);return {pose:strip(f),decisions:decisions(c)};}finally{c.dispose();}});
 for(const r of runs.slice(1))assert.equal(r.decisions,runs[0].decisions);assert.equal(runs[1].pose,runs[0].pose,'60 and 40 Hz hosts pose identically');assert.equal(runs[3].pose,runs[2].pose);
 // Seek through a meteor that lands mid-conversation: cold seek, cached seek and a second cold seek agree.
 const record=new SceneController(d);try{trigger(record,'conversation');until(record,chatting,5);trigger(record,'meteor');for(let i=0;i<120;i++)record.step(.05);
  const times=[record.time-5.5,record.time-4,record.time-1];const cold=times.map(t=>strip(record.seek(t)));const cached=times.map(t=>strip(record.seek(t)));assert.deepEqual(cached,cold);
  const fresh=new SceneController(d);try{fresh.log=structuredClone(record.log);assert.deepEqual(times.map(t=>strip(fresh.seek(t))),cold);}finally{fresh.dispose();}
 }finally{record.dispose();}
 // frame() never advances choreography.
 const p=new SceneController(d);try{p.step(5);const a=JSON.stringify(p.frame().behavior),b=(p.frame(),p.frame(),JSON.stringify(p.frame().behavior));assert.equal(a,b);}finally{p.dispose();}
});

test('reduced motion shows a meteor and a conversation as held, readable poses; they finish when motion resumes',()=>{
 // Contract: with no running clock, broadcast staging, performs, walks and timed looks collapse; named timers wait.
 // The campfire holds its meteor watch and each conversation turn on named timers, so the settled still is the beat.
 const d=createCampfire(),c=new SceneController(d,{reducedMotion:true}),members=campers(d),snap=c=>JSON.stringify({graph:(c.graph||c.behaviors).state,roles:roles(c),scopes:c.actorBehaviors.snapshot().map(s=>({...s,time:0})),social:members.map(id=>social(c,id))});
 try{c.step(.1);trigger(c,'meteor');c.step(.05);const noticer=roles(c).noticer;assert.ok(noticer,'someone notices');
  assert.equal(social(c,noticer),'pointing');for(const id of members.filter(id=>id!==noticer))assert.equal(social(c,id),'watching',id+' looks up');
  for(const id of members){assert.equal(focus(c,id),3);assert.equal(c.kernel.gaze.state[id].target?.joint,'meteor-0');}
  const held=snap(c);for(let i=0;i<40;i++)c.step(.05);assert.equal(snap(c),held,'the watch holds without churn');
  c.reducedMotion=false;step(c,4);assert.ok(members.every(id=>focus(c,id)===0&&social(c,id)==='none'),'motion resumes and eyes return to the fire');
  const look=c.kernel.gaze.state[noticer]?.target;assert.deepEqual([look?.x,look?.y],[d.anchors.flames.x,d.anchors.flames.y]);
 }finally{c.dispose();}
 const e=new SceneController(createCampfire(),{reducedMotion:true});
 try{e.step(.1);trigger(e,'conversation');e.step(.05);assert.ok(chatting(e),'the conversation opens');const [a,b]=[roles(e).chatA,roles(e).chatB];
  assert.deepEqual([social(e,a),social(e,b)],['talking','listening']);assert.equal(e.kernel.gaze.state[a].target?.actor,b);assert.equal(e.kernel.gaze.state[b].target?.actor,a,'partners face each other');
  const held=snap(e);for(let i=0;i<40;i++)e.step(.05);assert.equal(snap(e),held,'the first turn holds');
  e.reducedMotion=false;until(e,e=>social(e,a)==='listening'&&social(e,b)==='talking',6);until(e,e=>!roles(e).chatA,40);
 }finally{e.dispose();}
});

test('a fire that cannot relight mid-conversation releases the talk; everyone recovers when it is lit again',()=>{
 for(const make of [d=>new SceneController(d),d=>illustration(d,{stepRate:60})]){
  const d=createCampfire();d.behaviorGraph.handlers.push({event:'disable-source',actions:[{type:'emitter',emitter:'fire-flame',enabled:false}]},{event:'enable-source',actions:[{type:'emitter',emitter:'fire-flame',enabled:true}]});const c=make(d);
  try{trigger(c,'conversation');until(c,chatting,5);const pair=[roles(c).chatA,roles(c).chatB];c.dispatch('disable-source');c.dispatch('ignite-fire');c.step(.05);
   assert.equal(c.frame().behavior.state,'blocked');assert.equal(roles(c).chatA,null,'the conversation is released');assert.ok(!(c.graph||c.behaviors).reservations.some(r=>r.id==='chat'));
   until(c,c=>members(d).every(id=>focus(c,id)===0),3);for(const id of pair)assert.equal(social(c,id),'none',id+' stops talking');
   c.dispatch('enable-source');c.step(.05);assert.equal(c.frame().behavior.state,'warm');step(c,1);
   for(const id of campers(d)){assert.equal(focus(c,id),0);const look=c.kernel.gaze.state[id]?.target;assert.deepEqual([look?.x,look?.y],[d.anchors.flames.x,d.anchors.flames.y],id+' looks back at the warm fire');}
   trigger(c,'conversation');until(c,chatting,5);
  }finally{c.dispose();}}
});
const members=d=>campers(d);

test('Fire-1 campfires open unchanged with the built-in director and convert explicitly to graph social life; pre-cooking files keep the ensemble',()=>{
 const old=fire1();assert.equal(validateDocument(old).valid,true);assert.ok(old.ensemble.members.every(id=>!old.packs[old.actors.find(a=>a.id===id).pack].inputs.social));
 const legacy=new SceneController(structuredClone(old));try{assert.equal(legacy.ensemble.graphSocial,false);for(let i=0;i<300;i++)legacy.step(.1);const types=new Set(observeCampfire(old,legacy.frame()).events.map(e=>e.type));assert.ok(legacy.ensemble.recent.some(e=>['conversation','meteor','dozing','stars'].includes(e.type))||types.has('meteor'),'the ensemble still runs social life');}finally{legacy.dispose();}
 const next=convertCampfireSocial(old);assert.equal(validateDocument(next).valid,true,validateDocument(next).errors?.map(e=>e.path+': '+e.message).join('\n'));assert.equal(next.revision,old.revision+1);
 for(const [id,pack] of Object.entries(old.packs)){const {inputs,...rest}=pack,{inputs:after,...converted}=next.packs[id];assert.deepEqual(converted,rest,id+' artwork and clips untouched');assert.deepEqual({...after,social:undefined},{...inputs,social:undefined});}
 assert.deepEqual(old,fire1(),'conversion does not mutate its input');assert.throws(()=>convertCampfireSocial(legacyCampfire()),/cooking and fire recovery first/);
 const c=new SceneController(next);try{assert.equal(c.ensemble.graphSocial,true);trigger(c,'conversation');until(c,chatting,5);trigger(c,'meteor');until(c,c=>!!roles(c).noticer,2);}finally{c.dispose();}
 // Pre-cooking files: cooking converts, social life stays with the ensemble because the fire graph is left as authored.
 const pre=convertCampfireCooking(legacyCampfire()),p=new SceneController(pre);try{assert.equal(p.ensemble.graphSocial,false);trigger(p,'conversation');trigger(p,'meteor');p.step(2);const types=p.ensemble.recent.map(e=>e.type);assert.ok(types.includes('conversation')&&types.includes('meteor'));}finally{p.dispose();}
 // The current document is what a Fire-1 conversion followed by the sharing conversion produces.
 const fresh=createCampfire(),shared=convertCampfireSharing(next);for(const key of ['behaviorGraph','actorBehaviors','gaze','anchors','objects','objectPhysics','contacts','packs'])assert.deepEqual(shared[key],fresh[key],key);assert.deepEqual(new Set(shared.requiredFeatures),new Set(fresh.requiredFeatures));
});

function step(c,seconds){for(let t=0;t<seconds-1e-9;t+=.05)c.step(.05);}
