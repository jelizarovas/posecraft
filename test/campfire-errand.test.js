// Authored campfire fire recovery and cooking: interruption, disabled flames, reduced motion, perform
// completions and the helper's path, facing and depth. Reads and drives the scene only through the adapters.
import test from 'node:test';
import assert from 'node:assert/strict';
import {createCampfire} from '../examples/campfire.js';
import {SceneController} from '../src/scene.js';
import {observeCampfire,runScenario,runWith,campers,douse,retire,trigger,setRecoveryDelay,frameActor,home,distance,fireCenter,firstOf,ofType} from './helpers/choreography.js';

const fireOf=(d,f)=>observeCampfire(d,f).fire;
const helperOf=f=>f.behavior?.roles?.helper??null;
const ground=(d,id)=>{const a=d.actors.find(v=>v.id===id);return {x:a.transform.x,y:a.groundY};};
const groundNow=(d,f,id)=>{const a=frameActor(f,id),p=a.placement||d.actors.find(v=>v.id===id).transform;return {x:p.x,y:a.groundY??d.actors.find(v=>v.id===id).groundY};};
const fast=()=>{const d=createCampfire();setRecoveryDelay(d,1,1);return d;};
const flameSwitch=d=>{d.behaviorGraph.handlers.push({event:'disable-source',actions:[{type:'emitter',emitter:'fire-flame',enabled:false}]},{event:'enable-source',actions:[{type:'emitter',emitter:'fire-flame',enabled:true}]});return d;};

test('dousing again mid-approach or mid-relight cancels the walk, releases the helper and recovers later',()=>{
 for(const phase of ['approach','relight']){
  const d=fast(),c=new SceneController(d);
  try{douse(c);let f,t=0;for(;t<10;t+=.05){f=c.step(.05);if(fireOf(d,f).phase===phase&&(phase!=='approach'||frameActor(f,fireOf(d,f).actor).placement&&distance(groundNow(d,f,fireOf(d,f).actor),ground(d,fireOf(d,f).actor))>15))break;}
   const id=fireOf(d,f).actor;assert.ok(id,`a helper reached the ${phase} phase`);const away=distance(groundNow(d,f,id),ground(d,id));
   douse(c);f=c.step(.05);assert.equal(helperOf(f),null,'the reservation is released at once');assert.equal(f.behavior.state,'cold');
   let back=null;for(let s=0;s<8;s+=.05){f=c.step(.05);const g=distance(groundNow(d,f,id),ground(d,id));assert.ok(g<=away+1e-6,'the helper never continues toward the fire');if(g<1e-6&&!c.kernel.locomotion.busy(id)){back=s;break;}}
   assert.ok(back!==null,`${phase}: the helper walks back to the seat`);assert.equal(fireOf(d,f).lit,false,'nothing relights while cold');
   for(let s=0;s<16&&!fireOf(d,f).lit;s+=.1)f=c.step(.1);assert.equal(fireOf(d,f).lit,true,`${phase}: a later recovery relights the fire`);
  }finally{c.dispose();}
 }
});

test('a flame disabled mid-errand sends the helper home; a disabled flame keeps everyone seated',()=>{
 const d=flameSwitch(fast()),c=new SceneController(d);
 try{douse(c);let f;for(let t=0;t<6;t+=.05){f=c.step(.05);if(fireOf(d,f).phase==='approach'&&distance(groundNow(d,f,fireOf(d,f).actor),ground(d,fireOf(d,f).actor))>10)break;}
  const id=fireOf(d,f).actor;assert.ok(id);c.dispatch('disable-source');for(let t=0;t<6;t+=.1)f=c.step(.1);
  assert.equal(f.behavior.state,'blocked');assert.equal(helperOf(f),null);assert.ok(distance(groundNow(d,f,id),ground(d,id))<1e-6,'the helper is back on the seat, not stranded at the hearth');
  for(let t=0;t<20;t+=.1){f=c.step(.1);for(const v of campers(d))assert.ok(distance(groundNow(d,f,v),ground(d,v))<1e-6,'nobody walks to a dead hearth');}
  c.dispatch('enable-source');f=c.step(.05);assert.equal(fireOf(d,f).lit,true);assert.equal(f.behavior.state,'warm');
 }finally{c.dispose();}
 const off=createCampfire();off.emitters.find(e=>e.id==='fire-flame').enabled=false;const {trace}=runWith(off,{until:30});assert.equal(trace.displacements.length,0,'an authored-off flame never sends a helper');assert.ok(trace.events.some(e=>e.type==='fire-restart-blocked'));
});

test('reduced-motion dispatches choose the same helper as normal ticks and settle without spinning',()=>{
 const chosen=reduced=>{const d=createCampfire();setRecoveryDelay(d,.05,.05);const c=new SceneController(d,{reducedMotion:reduced}),picks=[];c.subscribe(e=>{if(e.type==='actor.arrived'&&e.id==='go-fire')picks.push(e.actor);});try{retire(c,campers(d).at(-1));if(reduced)c.tick();const before=c.frame().behavior.transitions;douse(c);if(!reduced)for(let t=0;t<4&&!picks.length;t+=.05)c.step(.05);const f=c.frame();return {pick:picks[0],transitions:f.behavior.transitions-before,lit:fireOf(d,f).lit,helper:helperOf(f),seated:campers(d).every(id=>distance(groundNow(d,f,id),ground(d,id))<1e-6)};}finally{c.dispose();}};
 const normal=chosen(false),quiet=chosen(true);assert.ok(normal.pick&&normal.pick!==createCampfire().ensemble.members.at(-1),'the retired camper is skipped');assert.equal(quiet.pick,normal.pick,'reduced motion picks the same helper');
 assert.equal(quiet.lit,true,'the dispatch settles forward to a relit fire');assert.equal(quiet.helper,null);assert.ok(quiet.seated,'and the helper is back on the seat');
 // With every camper busy, a reduced-motion douse tries once and waits.
 const d=createCampfire();setRecoveryDelay(d,.05,.05);const c=new SceneController(d,{reducedMotion:true});try{for(const id of campers(d))retire(c,id);c.tick();const before=c.frame().behavior.transitions;douse(c);const used=c.frame().behavior.transitions-before;assert.ok(used<=4,`${used} transitions for one douse`);c.tick();c.tick();assert.equal(c.frame().behavior.transitions-before,used,'idle reduced ticks do not retry');assert.equal(c.frame().behavior.state,'pick');}finally{c.dispose();}
});

test('serve and burn are scene activities whose completion resets the camper graph, also under reduced motion',()=>{
 const d=createCampfire(),c=new SceneController(d),scope=(f,id)=>f.actorBehaviors.find(s=>s.actor===id);
 try{let f,id;for(let t=0;t<30&&!id;t+=.05){f=c.step(.05);id=campers(d).find(v=>frameActor(f,v).state==='serve-'+v);}
  assert.ok(id,'a camper serves through a scene activity');assert.equal(scope(f,id).state,'serving');assert.equal(f.actorBehaviors.find(s=>s.actor===id).variables.cooking,true);
  for(let t=0;t<11;t+=.1)f=c.step(.1);assert.notEqual(frameActor(f,id).state,'serve-'+id,'the activity finished');assert.ok(['roasting','available','temperature','attention','waiting','blocked'].includes(scope(f,id).state),`back to cooking (${scope(f,id).state})`);assert.equal(scope(f,id).variables.cooking,false);assert.ok(scope(f,id).variables.heat<.1,'fresh snack');
 }finally{c.dispose();}
 const r=new SceneController(createCampfire(),{reducedMotion:true}),target=campers(d)[1];try{trigger(r,'burn',{actor:target});for(let i=0;i<4;i++)r.tick();const f=r.frame(),s=scope(f,target);assert.equal(frameActor(f,target).state,'campfire','the reduced-motion burn finished at once');assert.equal(s.state,'roasting');assert.equal(s.variables.heat,0);assert.equal(s.variables.cooking,false);}finally{r.dispose();}
});

test('each helper walks a short radial path on its own side, clear of the cast and the flame, and turns smoothly',()=>{
 const d0=createCampfire(),fire=fireCenter(d0),ids=campers(d0);
 for(const [k,id] of ids.entries()){
  const d=fast(),c=new SceneController(d);
  try{for(const other of ids.slice(k+1))retire(c,other);douse(c);let f,maxYawStep=0,prevYaw=null,closest=Infinity,minFire=Infinity,phases=new Set();
   for(let t=0;t<14;t+=1/60){f=c.step(1/60);const o=fireOf(d,f);phases.add(o.phase);if(o.actor!==id&&!(o.phase==='lit'&&phases.has('return')))continue;const a=frameActor(f,id),g=groundNow(d,f,id);
    for(const other of ids.filter(v=>v!==id))closest=Math.min(closest,distance(g,ground(d,other)));minFire=Math.min(minFire,distance(g,{x:fire.x,y:fire.y}));
    const yaw=a.pose['root.yaw'];if(prevYaw!==null)maxYawStep=Math.max(maxYawStep,Math.abs(((yaw-prevYaw+540)%360)-180));prevYaw=yaw;
    if(o.phase==='relight'){assert.ok(Math.abs(a.groundY-g.y)<1e-6);}
    if(o.phase==='lit'&&phases.has('return')&&!c.kernel.locomotion.busy(id)&&distance(g,ground(d,id))<1e-6)break;}
   assert.ok(phases.has('relight')&&phases.has('return'),`${id} relit the fire (${[...phases]})`);
   assert.ok(closest>=45,`${id} stays ${closest.toFixed(1)} px from the other campers`);assert.ok(minFire>=70-1e-6,`${id} stands ${minFire.toFixed(1)} px from the flame centre`);
   assert.ok(maxYawStep<=8,`${id} turns at most ${maxYawStep.toFixed(2)} degrees per 1/60 s`);
  }finally{c.dispose();}
 }
});

test('the helper carries the roasting stick upright while walking and back-facing campers keep stick and snack behind the body',()=>{
 const {document:d,trace}=runScenario('fire-out-fast-recovery'),approach=firstOf(trace,'fire-approach'),id=approach.actors[0],c=new SceneController(d);
 try{douse(c);let f;for(let t=0;t<approach.t+.9;t+=.05)f=c.step(.05);const a=frameActor(f,id);assert.equal(fireOf(d,f).phase,'approach');assert.ok(a.pose['skewer.opacity']>.9,'the stick is carried, not hidden');const r=((a.pose['skewer.rotation']+540)%360)-180;assert.ok(Math.abs(Math.abs(r)-90)<20,`the stick points up while walking (${r.toFixed(1)})`);assert.ok(a.pose['snack-flame.opacity']===0);}finally{c.dispose();}
 for(const id of campers(d)){const pack=d.packs[d.actors.find(a=>a.id===id).pack],back=Math.cos(pack.clips.campfire.tracks['root.yaw'][0][1]*Math.PI/180)<0;for(const clip of ['serve','burn'])for(const key of ['hold-upper.z','take-upper.z','skewer.z','food.z'])assert.ok(pack.clips[clip].tracks[key].every(([,v])=>back?v<0:v>0),`${id} ${clip} ${key}`);}
});
