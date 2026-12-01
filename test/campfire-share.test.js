// Campfire sharing on authored graphs (Fire-3) and the generic primitives it added: held activities, walks that
// keep their facing, reduced-motion contacts, the transfer's grip recheck, object artwork and removal of role
// conditions that name a removed actor.
import test from 'node:test';
import assert from 'node:assert/strict';
import {SceneController} from '../src/scene.js';
import {IllustrationController} from '../src/illustration.js';
import {BehaviorRuntime} from '../src/behaviors.js';
import {ActorBehaviorRuntime} from '../src/actor-behaviors.js';
import {AnyCampfireEnsemble} from '../src/ensemble-legacy.js';
import {CampfireEnsemble,legacyCampfire as needsLegacy} from '../src/ensemble.js';
import {ScenePointerInteraction} from '../src/pointer-interactions.js';
import {validateDocument} from '../src/schema.js';
import {renderSVG} from '../src/svg.js';
import {evaluateDrawing} from '../src/render-evaluation.js';
import {removeSceneEntity} from '../src/scene-graph.js';
import {captureGameState,restoreGameState} from '../src/game-state.js';
import {captureIllustrationState,restoreIllustrationState} from '../src/illustration-checkpoint.js';
import {spatialKinematics} from '../src/spatial.js';
import {createCampfire,convertCampfireSharing} from '../examples/campfire.js';
import {shareStaging} from '../examples/campfire-share.js';
import {kernelProviders,preShareCampfire,campers,observeCampfire} from './helpers/choreography.js';

const lite=(d,options={})=>new IllustrationController(d,{...kernelProviders,behaviorFactory:BehaviorRuntime,actorBehaviorFactory:ActorBehaviorRuntime,ensembleFactory:AnyCampfireEnsemble,pointerFactory:ScenePointerInteraction,...options});
const snack=f=>f.objects.find(o=>o.id==='snack');
const roles=c=>(c.graph||c.behaviors).roles;
const state=c=>(c.graph||c.behaviors).state;
function until(c,when,limit=40,dt=.05){for(let t=0;t<limit;t+=dt){if(when(c))return c.time;c.step(dt);}assert.fail('condition not reached by '+c.time.toFixed(2));}
function hand(d,f,id){const a=f.actors.find(v=>v.id===id),src=d.actors.find(v=>v.id===id),w=spatialKinematics(d.packs[src.pack],a.pose)['take-hand'],t=a.placement||src.transform;return {x:t.x+t.scale*w.x,y:t.y+t.scale*w.y};}
const dist=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y),listen=c=>{const list=[];c.subscribe(e=>list.push(e));return list;};
// A compact, comparable view of a frame during a share.
const view=(d,f)=>{const o=observeCampfire(d,f),s=snack(f);return {share:o.share,actors:o.actors,snack:{visible:s.visible,owner:s.owner?.actor??null,x:+s.x.toFixed(3),y:+s.y.toFixed(3)},poses:f.actors.filter(a=>/^camper-/.test(a.id)).map(a=>[a.id,a.activity||'',+a.pose['take-hand.rotation'].toFixed(4),+a.pose['root.yaw'].toFixed(4)])};};

test('new campfires validate, round-trip through JSON and carry the share as data; the drawing ensemble decides nothing',()=>{
 const d=createCampfire(),v=validateDocument(d);assert.equal(v.valid,true,v.errors?.map(e=>e.path+': '+e.message).join('\n'));
 const json=JSON.parse(JSON.stringify(d));assert.deepEqual(json,d);assert.equal(validateDocument(json).valid,true);
 assert.equal(needsLegacy(d),false);assert.equal(needsLegacy(preShareCampfire()),true);const c=new SceneController(d);try{assert.ok(c.ensemble instanceof CampfireEnsemble&&c.ensemble.constructor===CampfireEnsemble);}finally{c.dispose();}
 const g=d.behaviorGraph;assert.ok(g.roles.giver&&g.roles.receiver&&g.roles.caller);assert.ok(d.objects.some(o=>o.id==='snack'&&o.path&&o.stroke&&o.enabled===false));
 for(const id of campers(d)){const pack=d.packs[d.actors.find(a=>a.id===id).pack];for(const clip of ['share-give','share-offer','share-wait','share-take','share-bite','share-chew','share-release','share-toss'])assert.ok(pack.clips[clip],id+' '+clip);assert.ok(g.activities['share-give-'+id].hold&&!g.activities['share-chew-'+id].hold);assert.ok(d.contacts.some(k=>k.id==='share-reach-'+id&&k.gate==='graph'&&k.threshold===3&&k.target.object==='snack'));}
 for(const s of d.actorBehaviors)assert.ok(s.graph.handlers.length<=28,s.actor+' leaves handler headroom for authors');
 assert.ok(Object.keys(g.states).length<=32&&g.edges.length<=128);
});

test('held activities, walks that keep facing, object artwork and graph contacts validate and reject bad data',()=>{
 const bad=(mutate,pattern)=>{const d=createCampfire();mutate(d);const v=validateDocument(d);assert.equal(v.valid,false);assert.match(v.errors.map(e=>e.path+': '+e.message).join('\n'),pattern);};
 bad(d=>{d.behaviorGraph.activities['share-give-camper-0'].hold='yes';},/hold/);
 bad(d=>{d.actorBehaviors[2].graph.states['share-carrying'].actions.find(a=>a.type==='moveTo').face='sideways';},/actorBehaviors/);
 bad(d=>{d.objects[0].path='<script>';},/objects\.0\.path/);
 bad(d=>{d.objects[0].path='   ';},/objects\.0\.path/);bad(d=>{d.objects[0].path='';},/objects\.0\.path/);bad(d=>{d.objects[0].path='L4 4';},/objects\.0\.path/);
 bad(d=>{d.objects[0].stroke='red';},/objects\.0\.stroke/);
 const many=createCampfire();for(let i=0;i<21;i++)many.behaviorGraph.activities['extra-'+i]={...many.behaviorGraph.activities['serve-camper-0']};const v=validateDocument(many);assert.equal(v.valid,false);assert.match(v.errors[0].message,/64 activity/);
});

test('objects draw their authored artwork in SVG and Canvas commands',()=>{
 const d=createCampfire(),c=new SceneController(d);try{c.triggerEnsemble('share');until(c,c=>snack(c.frame()).visible);const f=c.frame(),svg=renderSVG(d,f);
  assert.match(svg,/data-object="snack"[^>]*display="inline"/);assert.ok(svg.includes(`<path d="${d.objects[0].path}"`)&&svg.includes(`stroke="${d.objects[0].stroke}"`));
  const unit=evaluateDrawing(d,f).units.find(u=>u.id==='object:snack');assert.equal(unit.commands[0].d,d.objects[0].path);assert.equal(unit.commands[0].stroke.color,d.objects[0].stroke);assert.equal(unit.commands[0].visible,true);
 }finally{c.dispose();}
});

test('the walker keeps the facing it set off with (face keep) both ways; generic hold is covered in graph-kernel-errands',()=>{
 const d=createCampfire(),c=new SceneController(d);try{c.triggerEnsemble('share');until(c,c=>!!roles(c).giver);
  const walker=[roles(c).giver,roles(c).receiver].find(id=>Math.cos(d.packs[d.actors.find(x=>x.id===id).pack].clips.campfire.tracks['root.yaw'][0][1]*Math.PI/180)<0);let legs=0,walking=false;
  until(c,c=>{const w=c.frame().actors.find(v=>v.id===walker);if(w.state==='walk'){if(!walking)legs++;walking=true;assert.ok(Math.abs(Math.abs(w.pose['root.yaw'])-135)<1e-6,'the walker keeps facing the flames: '+w.pose['root.yaw']);}else walking=false;return legs===2&&!walking;},30);
 }finally{c.dispose();}
});

test('a share is identical on the Scene and Illustration controllers, at 60 and 40 Hz, cold and cached seeks and checkpoint continuation',()=>{
 const d=createCampfire(),full=new SceneController(d),light=lite(d),slow=new SceneController(d);
 try{
  for(const c of [full,light,slow])c.triggerEnsemble('share');
  for(let i=0;i<60*12;i++){full.step(1/60);light.step(1/60);}for(let i=0;i<40*12;i++)slow.step(1/40);
  // Mid-share snapshots at several points, including the hand-off and the walk.
  for(const t of [3.1,6.2,7.4,8.1,9.3,12]){const a=view(d,full.seek(t)),b=view(d,light.seek(t)),s=view(d,slow.seek(t));assert.deepEqual(b,a,'illustration at '+t);assert.deepEqual(s,a,'40 Hz at '+t);
   const cached=view(d,full.seek(t));assert.deepEqual(cached,a,'cached seek at '+t);}
  // Checkpoint continuation mid-walk: restore a captured state and keep stepping.
  full.seek(6.2);const saved=captureIllustrationState(full);for(let i=0;i<120;i++)full.step(1/60);const ahead=view(d,full.frame());restoreIllustrationState(full,saved);for(let i=0;i<120;i++)full.step(1/60);assert.deepEqual(view(d,full.frame()),ahead,'checkpoint continuation');
  assert.ok(full.checkpointStats().entries>0);
 }finally{full.dispose();light.dispose();slow.dispose();}
});

// Campfire scenes do not support semantic saves yet (specialized ensembles); the walk `keep` save field is
// covered on a plain kernel scene in graph-kernel-errands.test.js.

test('reduced motion settles a share into held beats: offers, the contact and the transfer complete without a running clock',()=>{
 for(const kind of ['share','share-missed']){
  const d=createCampfire(),c=new SceneController(d,{reducedMotion:true});
  try{c.triggerEnsemble(kind);const seen=new Set();for(let i=0;i<240;i++){const f=c.step(1/60),s=snack(f);seen.add(f.behavior.state);
    // Never a floating snack: when drawn it is in its owner's take hand.
    if(s.visible){assert.ok(s.owner,'a visible snack has an owner');assert.ok(dist(s,hand(d,f,s.owner.actor))<.5,`${kind}: snack ${dist(s,hand(d,f,s.owner.actor)).toFixed(2)} from the hand at ${f.time.toFixed(2)}`);}}
   if(kind==='share')assert.ok(seen.has('share-hold')&&state(c)==='share-hold','the still rests on both hands on the snack (its let-go timer waits for motion): '+[...seen]);
   else assert.ok([...seen].some(s=>['share-offer','share-wait'].includes(s)),'the missed offer holds on screen (its give-up timer waits for motion)');
  }finally{c.dispose();}
 }
});

test('reduced motion holds the meteor streak where the noticer points, so the arm, streak and gaze agree',()=>{
 const d=createCampfire(),c=new SceneController(d,{reducedMotion:true});try{c.triggerEnsemble('meteor');let first=null;
  for(let i=0;i<60*4;i++){const f=c.step(1/60),sky=f.actors.find(a=>a.id==='night').pose;if(sky['meteor-0.opacity']>0){const p={x:sky['meteor-0.x'],y:sky['meteor-0.y']};first??=p;assert.ok(dist(p,first)<1e-9,'the streak does not advance on the frozen clock at '+f.time.toFixed(2));}}
  assert.ok(first,'a streak is drawn');
 }finally{c.dispose();}
});

test('graph contacts settle under reduced motion and the transfer rechecks the held grip on that frame',()=>{
 const d=createCampfire(),c=new SceneController(d,{reducedMotion:true});try{const events=[];c.subscribe(e=>events.push(e.type));
  // The host request itself settles the share (no tick needed).
  c.triggerEnsemble('share');assert.ok(events.includes('share-reached'),'settled by the request');for(let i=0;i<240;i++)c.step(1/60);
  assert.ok(events.includes('share-reached'),'the reach contact is satisfied without a clock');assert.equal(events.filter(e=>e==='object-attached').length,1,'the snack is in the giver’s hand');
  // When motion resumes the held beat finishes and the transfer rechecks the grip on that frame (objects do not tick meanwhile).
  c.reducedMotion=false;for(let i=0;i<60;i++)c.step(1/60);assert.equal(events.filter(e=>e==='object-attached').length,2,'then transferred to the receiver');
 }finally{c.dispose();}
});

test('a meteor mid-share makes both partners look up while the share goes on; dousing ends it cleanly',()=>{
 const d=createCampfire(),c=new SceneController(d),looks=[];c.subscribe(e=>{if(e.type==='actor.look.completed'&&e.id==='glance-up')looks.push(e.actor);});
 try{c.triggerEnsemble('share');until(c,c=>state(c)==='share-offer'||state(c)==='share-wait');const pair=[roles(c).giver,roles(c).receiver];c.triggerEnsemble('meteor');until(c,c=>state(c)==='share-done'||state(c)==='share-end'||state(c)==='warm',20);assert.ok(pair.some(id=>looks.includes(id)),'a partner glanced at the meteor');
  // A forced share may find the pair busy (cooking or reserved); ask again until one starts.
  until(c,c=>{if(state(c)==='warm')c.triggerEnsemble('share');return state(c)==='share-carry'||state(c)==='share-offer';},40);c.dispatch('extinguish-fire');c.step(.05);assert.equal(state(c),'cold');assert.equal(roles(c).giver,null);assert.equal(snack(c.frame()).visible,false);
 }finally{c.dispose();}
});

test('removing a camper drops role conditions that name it; the pre-share fixture keeps its legacy director until converted',()=>{
 const d=createCampfire(),next=removeSceneEntity(d,'actor','camper-3');assert.ok(!next.behaviorGraph.handlers.some(h=>[].concat(h.when??[]).some(w=>w.value==='camper-3')));
 const old=preShareCampfire(),c=new SceneController(old);try{assert.equal(c.ensemble.constructor.name,'LegacyCampfireEnsemble');c.triggerEnsemble('share');c.step(.2);assert.ok(c.frame().ensemble.share.phase);}finally{c.dispose();}
 const converted=convertCampfireSharing(old);assert.equal(converted.revision,old.revision+1);assert.equal(validateDocument(converted).valid,true);assert.throws(()=>convertCampfireSharing(createCampfire().behaviorGraph.roles.chatA?{...old,behaviorGraph:{...old.behaviorGraph,roles:{}}}:old),/conversations, dozing and meteors first/);
 const fresh=createCampfire();for(const key of ['behaviorGraph','actorBehaviors','objects','contacts','packs'])assert.deepEqual(converted[key],fresh[key],key);
});

// Scenes saved before the per-pair consolidation carried one receiver/retry triple per giver.
function perGiverShareHandlers(d){
 const g=d.behaviorGraph,{campers:all}=shareStaging(d),sharing=all.filter(c=>c.partner),free=[{variable:'focus',op:'eq',value:0},{variable:'cooking',op:'eq',value:false},{variable:'busy',op:'eq',value:false}],events=['share-giver','share-other','share-retry'];
 const old=sharing.flatMap(c=>{const when={role:'giver',op:'eq',value:c.id},other=sharing.filter(o=>o.dir!==c.dir).map(o=>o.id),receiver=onFailure=>({type:'reserve',id:'share-to',roles:['receiver'],pool:[c.partner.id],where:[{variable:'cooking',op:'eq',value:false},{input:'busy',op:'eq',value:false}],onSuccess:'share-ready',onFailure});
  return [{event:'share-giver',when,actions:[receiver('share-retry')]},{event:'share-other',when,actions:[receiver('share-none')]},{event:'share-retry',when,actions:[{type:'reserve',id:'share',roles:['giver'],pool:other,where:free,order:'random',onSuccess:'share-other',onFailure:'share-none'}]}];});
 const at=g.handlers.findIndex(h=>events.includes(h.event)),rest=g.handlers.filter(h=>!events.includes(h.event));rest.splice(at,0,...old);g.handlers=rest;return d;
}

test('pairs share receiver handlers with identical choices (retries stay per giver), and old saves upgrade',()=>{
 const d=createCampfire(),g=d.behaviorGraph,legacy=perGiverShareHandlers(createCampfire());
 assert.equal(g.handlers.filter(h=>/^share-(giver|other|retry)$/.test(h.event)).length,8);assert.equal(legacy.behaviorGraph.handlers.length,g.handlers.length+4);assert.ok(g.handlers.length<=27,'scene handlers: '+g.handlers.length);
 assert.equal(validateDocument(legacy).valid,true);
 // Every giver, retry and fallback path: requests of each kind, a lost fire, then the same seeded run on both forms.
 for(const seed of [20260917,1,3,16])for(const reducedMotion of [false,true]){
  const run=doc=>{const s=structuredClone(doc);s.behaviorGraph.seed=seed;const c=new SceneController(s,{reducedMotion}),trace=[];
   try{for(let i=0;i<(reducedMotion?60:900);i++){if(i%(reducedMotion?7:61)===3)c.dispatch(['share','share-missed','share-help','share-beat'][i%4]);if(i===450)c.dispatch('extinguish-fire');if(i===500)c.dispatch('tend-fire');c.step(reducedMotion?0:1/20);const b=c.graph||c.behaviors;trace.push(JSON.stringify([b.state,b.roles,b.reservations,b.variables]));}}finally{c.dispose();}return trace;};
  const a=run(d),b=run(legacy);assert.deepEqual(b,a,'seed '+seed+(reducedMotion?' reduced':''));
 }
 const upgraded=convertCampfireSharing(legacy);assert.equal(upgraded.revision,legacy.revision+1);assert.deepEqual(upgraded.behaviorGraph.handlers,g.handlers);
 assert.equal(convertCampfireSharing(d),d,'a current campfire is already converted');
 // A save whose givers include someone outside the ensemble keeps its per-giver handlers: the pair handlers
 // rule givers in by ruling the other members out, so they would also fire for the guest.
 const guest=perGiverShareHandlers(createCampfire());guest.actors.push({...structuredClone(guest.actors.find(x=>x.id==='camper-0')),id:'guest'});guest.behaviorGraph.roles.giver.candidates.push('guest');
 assert.deepEqual(convertCampfireSharing(guest).behaviorGraph.handlers,guest.behaviorGraph.handlers);
 const moved=perGiverShareHandlers(createCampfire());moved.behaviorGraph.states['share-pick'].actions[0].id='share-giver-pick';assert.deepEqual(convertCampfireSharing(moved).behaviorGraph.handlers,moved.behaviorGraph.handlers);
 // Edited share handlers are the author's: conversion leaves them alone.
 const edited=perGiverShareHandlers(createCampfire());edited.behaviorGraph.handlers.find(h=>h.event==='share-other').actions[0].onFailure='share-retry';assert.deepEqual(convertCampfireSharing(edited).behaviorGraph.handlers,edited.behaviorGraph.handlers);
});

test('removing a camper keeps the other pair: a role condition that a holder is not it is dropped, not the handler',()=>{
 const d=createCampfire(),next=removeSceneEntity(d,'actor','camper-3'),shares=next.behaviorGraph.handlers.filter(h=>h.event==='share-giver');
 assert.equal(shares.length,2);assert.equal(validateDocument(next).valid,true,validateDocument(next).errors?.map(e=>e.path+': '+e.message).join('; '));
 for(const h of shares)assert.ok([].concat(h.when).every(w=>w.op==='neq'&&w.value!=='camper-3'));
 // An `eq` condition naming the removed actor can never hold again, so that handler goes.
 const e=createCampfire();e.behaviorGraph.handlers.push({event:'share-giver',when:{role:'giver',op:'eq',value:'camper-3'},actions:[]});assert.equal(removeSceneEntity(e,'actor','camper-3').behaviorGraph.handlers.filter(h=>h.event==='share-giver').length,2);
 // Handlers whose filters coincide once a condition is dropped become one, in order, so the graph stays valid.
 const twin=createCampfire();twin.behaviorGraph.handlers.push({event:'custom-ev',when:[{role:'giver',op:'neq',value:null},{role:'giver',op:'neq',value:'camper-3'}],actions:[{type:'set',variable:'sharing',value:1}]},{event:'custom-ev',when:{role:'giver',op:'neq',value:null},actions:[{type:'set',variable:'sharing',value:2}]});
 const merged=removeSceneEntity(twin,'actor','camper-3');assert.equal(validateDocument(merged).valid,true,validateDocument(merged).errors?.map(e=>e.path+': '+e.message).join('; '));
 assert.deepEqual(merged.behaviorGraph.handlers.filter(h=>h.event==='custom-ev'),[{event:'custom-ev',when:{role:'giver',op:'neq',value:null},actions:[{type:'set',variable:'sharing',value:1},{type:'set',variable:'sharing',value:2}]}]);
 // Removing every camper deletes the roles they were candidates for; conditions and actions that named those roles go too.
 let empty=createCampfire();for(const id of campers(empty)){empty=removeSceneEntity(empty,'actor',id);const v=validateDocument(empty);assert.equal(v.valid,true,id+': '+v.errors?.map(e=>e.path+': '+e.message).join('; '));}
 const left=new Set(Object.keys(empty.behaviorGraph.roles||{}));assert.ok([...empty.behaviorGraph.handlers,...empty.behaviorGraph.edges].every(e=>[].concat(e.when??[]).every(c=>c.role===undefined||left.has(c.role))));
});

test('under reduced motion one share request settles every pair to the held hand-off with zero steps, on both controllers',()=>{
 const pairs=new Set();
 for(const seed of [20260917,1,3,16])for(const request of ['dispatch','triggerEnsemble'])for(const make of [d=>new SceneController(d,{reducedMotion:true}),d=>lite(d,{reducedMotion:true})]){
  const d=createCampfire();d.behaviorGraph.seed=seed;const c=make(d);
  try{const seen=listen(c);c[request]('share');const r=roles(c),f=c.frame(),s=snack(f);pairs.add(r.giver+'>'+r.receiver);
   assert.equal(state(c),'share-hold',`seed ${seed} ${request}: ${r.giver}>${r.receiver} rests on both hands on the snack`);
   assert.ok(seen.some(e=>e.type==='share-reached'),'the reach contact was consumed');assert.ok(!seen.some(e=>e.type==='behavior.settle-limit'));
   assert.equal(s.owner?.actor,r.giver);assert.ok(dist(s,hand(d,f,r.receiver))<=3,'the receiver’s hand is on the snack');
  }finally{c.dispose();}
 }
 assert.deepEqual([...pairs].sort(),['camper-0>camper-2','camper-1>camper-3','camper-2>camper-0','camper-3>camper-1']);
});

test('dousing while a front-row giver holds the snack out turns it back to the fire before it walks home; the caller role is cleared',()=>{
 const d=createCampfire();d.behaviorGraph.seed=1;const c=new SceneController(d);try{c.triggerEnsemble('share');until(c,c=>state(c)==='share-offer'||state(c)==='share-wait');const walker=roles(c).giver;
  const yaw=()=>c.frame().actors.find(a=>a.id===walker).pose['root.yaw'];assert.ok(Math.abs(yaw())<90,'offering three-quarters to the camera: '+yaw());
  c.dispatch('extinguish-fire');const at=c.time;let walked=0;
  until(c,c=>{const f=c.frame().actors.find(a=>a.id===walker);if(f.state==='walk'){walked++;if(c.time-at>.35)assert.ok(Math.abs(f.pose['root.yaw'])>=125,'walks home facing the fire, not backlit: '+f.pose['root.yaw'].toFixed(1)+' at +'+(c.time-at).toFixed(2));}return walked>0&&f.state!=='walk';},12);
  assert.equal(roles(c).caller,null);
 }finally{c.dispose();}
});

test('converting an already converted campfire changes nothing',()=>{const d=createCampfire();assert.equal(convertCampfireSharing(d),d);assert.equal(d.revision,0);});
