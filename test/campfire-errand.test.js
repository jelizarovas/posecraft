// Authored campfire fire recovery and cooking: interruption, disabled flames, reduced motion, perform
// completions and the helper's path, facing and depth. Reads and drives the scene only through the adapters.
import test from 'node:test';
import {assertLocomotion} from '../src/locomotion-validation.js';
import assert from 'node:assert/strict';
import {createCampfire} from '../examples/campfire.js';
import {SceneController} from '../src/scene.js';
import {addFlameSwitch,observeCampfire,runScenario,runWith,campers,douse,retire,trigger,setRecoveryDelay,relightDue,frameActor,home,distance,fireCenter,firstOf,ofType} from './helpers/choreography.js';

const fireOf=(d,f)=>observeCampfire(d,f).fire;
const helperOf=f=>f.behavior?.roles?.helper??null;
const ground=(d,id)=>{const a=d.actors.find(v=>v.id===id);return {x:a.transform.x,y:a.groundY};};
const groundNow=(d,f,id)=>{const a=frameActor(f,id),p=a.placement||d.actors.find(v=>v.id===id).transform;return {x:p.x,y:a.groundY??d.actors.find(v=>v.id===id).groundY};};
const fast=()=>{const d=createCampfire();setRecoveryDelay(d,1,1);return d;};
const flameSwitch=addFlameSwitch;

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
  c.dispatch('enable-source');f=c.step(.05);assert.equal(fireOf(d,f).lit,true);assert.equal(fireState(f),'warm');
 }finally{c.dispose();}
 const off=createCampfire();off.emitters.find(e=>e.id==='fire-flame').enabled=false;const {trace}=runWith(off,{until:30});assert.equal(trace.displacements.length,0,'an authored-off flame never sends a helper');assert.ok(trace.events.some(e=>e.type==='fire-restart-blocked'));
});

// Reduced motion holds the cold fire on its named relight timer (only named timers wait), so a douse stays visible;
// the host stand-in `relightDue` finishes that timer, and the errand then settles forward at once.
test('a reduced-motion douse stays cold until the relight timer finishes, then picks the same helper as normal ticks and settles without spinning',()=>{
 const chosen=reduced=>{const d=createCampfire();setRecoveryDelay(d,.05,.05);const c=new SceneController(d,{reducedMotion:reduced}),picks=[];c.subscribe(e=>{if(e.type==='actor.arrived'&&e.id==='go-fire')picks.push(e.actor);});try{retire(c,campers(d).at(-1));if(reduced)c.tick();const before=c.frame().behavior.transitions;douse(c);if(reduced){c.tick();c.tick();const held=c.frame();if(held.behavior.state!=='cold'||fireOf(d,held).lit)throw Error('a reduced-motion douse leaves the fire out');relightDue(c);}if(!reduced)for(let t=0;t<4&&!picks.length;t+=.05)c.step(.05);const f=c.frame();return {pick:picks[0],transitions:f.behavior.transitions-before,lit:fireOf(d,f).lit,helper:helperOf(f),seated:campers(d).every(id=>distance(groundNow(d,f,id),ground(d,id))<1e-6)};}finally{c.dispose();}};
 const normal=chosen(false),quiet=chosen(true);assert.ok(normal.pick&&normal.pick!==createCampfire().ensemble.members.at(-1),'the retired camper is skipped');assert.equal(quiet.pick,normal.pick,'reduced motion picks the same helper');
 assert.equal(quiet.lit,true,'the dispatch settles forward to a relit fire');assert.equal(quiet.helper,null);assert.ok(quiet.seated,'and the helper is back on the seat');
 // With every camper busy, a reduced-motion douse tries once and waits.
 const d=createCampfire();setRecoveryDelay(d,.05,.05);const c=new SceneController(d,{reducedMotion:true});try{for(const id of campers(d))retire(c,id);c.tick();const before=c.frame().behavior.transitions;douse(c);assert.equal(c.frame().behavior.state,'cold');relightDue(c);const used=c.frame().behavior.transitions-before;assert.ok(used<=4,`${used} transitions for one douse`);c.tick();c.tick();assert.equal(c.frame().behavior.transitions-before,used,'idle reduced ticks do not retry');assert.equal(c.frame().behavior.state,'pick');}finally{c.dispose();}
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
    const yaw=a.pose['root.yaw'];
    // Every turn is continuous, including the quick sweep through the edge-on profile band (walks and the relight alike).
    if(prevYaw!==null)maxYawStep=Math.max(maxYawStep,Math.abs(((yaw-prevYaw+540)%360)-180));prevYaw=yaw;
    if(o.phase==='relight'){assert.ok(Math.abs(a.groundY-g.y)<1e-6);}
    if(o.phase==='lit'&&phases.has('return')&&!c.kernel.locomotion.busy(id)&&distance(g,ground(d,id))<1e-6)break;}
   assert.ok(phases.has('relight')&&phases.has('return'),`${id} relit the fire (${[...phases]})`);
   assert.ok(closest>=45,`${id} stays ${closest.toFixed(1)} px from the other campers`);assert.ok(minFire>=70-1e-6,`${id} stands ${minFire.toFixed(1)} px from the flame centre`);
   assert.ok(maxYawStep<=15,`${id} turns at most ${maxYawStep.toFixed(2)} degrees per 1/60 s`);
  }finally{c.dispose();}
 }
});

test('the helper carries the roasting stick upright while walking and back-facing campers keep stick and snack behind the body',()=>{
 const {document:d,trace}=runScenario('fire-out-fast-recovery'),approach=firstOf(trace,'fire-approach'),id=approach.actors[0],c=new SceneController(d);
 try{douse(c);let f;for(let t=0;t<approach.t+.9;t+=.05)f=c.step(.05);const a=frameActor(f,id);assert.equal(fireOf(d,f).phase,'approach');assert.ok(a.pose['skewer.opacity']>.9,'the stick is carried, not hidden');const r=((a.pose['skewer.rotation']+540)%360)-180;assert.ok(Math.abs(Math.abs(r)-90)<20,`the stick points up while walking (${r.toFixed(1)})`);assert.ok(a.pose['snack-flame.opacity']===0);}finally{c.dispose();}
 for(const id of campers(d)){const pack=d.packs[d.actors.find(a=>a.id===id).pack],back=Math.cos(pack.clips.campfire.tracks['root.yaw'][0][1]*Math.PI/180)<0;for(const clip of ['serve','burn'])for(const key of ['hold-upper.z','take-upper.z','skewer.z','food.z'])assert.ok(pack.clips[clip].tracks[key].every(([,v])=>back?v<0:v>0),`${id} ${clip} ${key}`);}
});

// Review fixes (Fire-1): interrupted relights, stale arrivals, hearth spots, near-arm reach and profile turns.
import {IllustrationController} from '../src/illustration.js';
import {BehaviorRuntime} from '../src/behaviors.js';
import {ActorBehaviorRuntime} from '../src/actor-behaviors.js';
import {AnyCampfireEnsemble as CampfireEnsemble} from '../src/ensemble-legacy.js';
import {ScenePointerInteraction} from '../src/pointer-interactions.js';
import {kernelProviders,jointPoint,fireState} from './helpers/choreography.js';
import {sampleClip,wrapAngle} from '../src/index.js';
const controllers=d=>[new SceneController(d),new IllustrationController(d,{...kernelProviders,actorBehaviorFactory:ActorBehaviorRuntime,ensembleFactory:CampfireEnsemble,behaviorFactory:BehaviorRuntime,pointerFactory:ScenePointerInteraction})];
const graphOf=c=>c.graph||c.behaviors;

test('dousing or disabling the flame about 2.5 s into the errand cancels the relight; the helper walks home in the carry posture',()=>{
 for(const interrupt of ['extinguish-fire','disable-source'])for(const c of controllers(flameSwitch(fast()))){
  try{douse(c);let f,id=null,start=null;
   for(let t=0;t<12;t+=1/60){f=c.step(1/60);id??=helperOf(f);start??=id?f.time:null;if(start!==null&&f.time-start>=2.5)break;}
   assert.ok(id,'a helper was chosen');assert.equal(graphOf(c).hasActivity(id),true,`${interrupt}: the helper is relighting at 2.5 s`);assert.match(frameActor(f,id).activity,/relight/);
   c.dispatch(interrupt);f=c.step(1/60);
   assert.equal(graphOf(c).hasActivity(id),false,`${interrupt}: the relight activity is cancelled`);assert.ok(c.kernel.locomotion.busy(id),`${interrupt}: the helper walks home`);
   for(let i=0;i<30;i++)f=c.step(1/60);
   const a=frameActor(f,id),pack=d0(c).packs[d0(c).actors.find(v=>v.id===id).pack],carry=sampleClip({...pack.clips.carry,loop:false},0);
   assert.equal(a.state,'walk');assert.doesNotMatch(a.activity||'',/relight/);
   for(const key of ['take-upper.rotation','take-elbow.rotation','hold-upper.rotation','skewer.rotation'])assert.ok(Math.abs(wrapAngle(a.pose[key]-carry[key]))<1e-6,`${interrupt}: ${key} follows the carry posture`);
   assert.equal(a.pose['camp-blow.opacity'],0,`${interrupt}: no blowing on the way home`);
  }finally{c.dispose();}
 }
});
const d0=c=>c.document;

test('a helper arriving home from an earlier errand never releases the next helper\'s reservation',()=>{
 const d=createCampfire();setRecoveryDelay(d,.5,.5);const c=new SceneController(d);
 try{douse(c);let f,first=null;
  for(let t=0;t<12&&!(first&&fireOf(d,f).lit);t+=.05){f=c.step(.05);first??=helperOf(f);}
  assert.ok(first&&fireOf(d,f).lit,'the first helper relit the fire');assert.ok(c.kernel.locomotion.busy(first),'and walks home');
  douse(c);let second=null;for(let t=0;t<3&&!second;t+=.05){f=c.step(.05);const h=helperOf(f);if(h&&h!==first)second=h;}
  assert.ok(second,'a second helper is reserved after the short recovery delay');assert.ok(c.kernel.locomotion.busy(first),'while the first is still walking home');
  let arrived=false;for(let t=0;t<8&&!arrived;t+=.05){f=c.step(.05);arrived=!c.kernel.locomotion.busy(first);if(!arrived)continue;assert.equal(helperOf(f),second,'the second helper keeps the reservation when the first arrives');}
  assert.ok(arrived,'the first helper arrives home');
 }finally{c.dispose();}
});

test('helpers walk to their authored hearth spots, reach with the near arm and never hide a seated camper',()=>{
 const d=createCampfire();
 for(const e of d.locomotion){
  const pack=d.packs[d.actors.find(a=>a.id===e.actor).pack],clip=pack.clips.relight,shoulder=pack.joints.find(j=>j.id==='take-upper');
  // The free hand stays on its own side of the torso for the whole clip (the arm is 52 units long).
  for(let t=0;t<=clip.duration;t+=1/24){const p=sampleClip({...clip,loop:false},t),u=p['take-upper.rotation']*Math.PI/180,l=u+p['take-elbow.rotation']*Math.PI/180,hand={x:shoulder.x+26*Math.cos(u)+26*Math.cos(l),y:shoulder.y+26*Math.sin(u)+26*Math.sin(l)};
   assert.ok(Math.sign(hand.x)===Math.sign(shoulder.x)&&Math.abs(hand.x)<=Math.abs(shoulder.x)+52,`${e.actor}: the free hand never crosses the torso at ${t.toFixed(2)} s`);}
 }
 // Front helpers kneel with the top of the hair (head joint, minus the hair shell) below the back row's feet.
 for(const [id,keep] of [['camper-3',[]],['camper-2',['camper-3']]]){
  const d=fast(),c=new SceneController(d);
  try{for(const other of keep)retire(c,other);douse(c);let f;for(let t=0;t<12;t+=1/60){f=c.step(1/60);if(fireOf(d,f).actor===id&&fireOf(d,f).phase==='relight'&&graphOf(c).activities.actions.get(id)?.elapsed>1.2)break;}
   assert.equal(fireOf(d,f).actor,id,`${id} is relighting`);
   const spot=d.locomotion.find(e=>e.actor===id).spots.fire;assert.ok(distance(groundNow(d,f,id),spot)<1,`${id} stands on its hearth spot`);
   const scale=d.actors.find(a=>a.id===id).transform.scale,top=jointPoint(d,f,id,'head').y-38.5*scale;
   for(const back of ['camper-0','camper-1'])for(const foot of ['leftFoot','rightFoot'])assert.ok(top>=jointPoint(d,f,back,foot).y,`${id} keeps ${back}'s ${foot} and everything above it in view`);
  }finally{c.dispose();}
 }
});

test('turning walkers sweep through profile in a few frames, never cut, never linger edge-on and turn at most once per leg',()=>{
 const band=y=>Math.abs(Math.abs(wrapAngle(y))-90)<22,front=y=>Math.abs(wrapAngle(y))<90;
 for(const interrupt of [null,'extinguish-fire'])for(const [hz,c] of [...controllers(fast()).map(c=>[60,c]),[40,new SceneController(fast())]]){
  try{douse(c);let f,id=null,start=null,last=null,run=0,longest=0,maxStep=0,legs=new Map();
   for(let n=0;n<14*hz;n++){f=c.step(1/hz);id??=helperOf(f);start??=id?f.time:null;if(interrupt&&start!==null&&f.time-start>=2.5&&f.time-start<2.5+1/hz)c.dispatch(interrupt);
    if(!id)continue;const a=frameActor(f,id),yaw=wrapAngle(a.pose['root.yaw']),leg=a.state==='walk'?fireOf(d0(c),f).phase+(fireOf(d0(c),f).actor===id?'':'-home'):null;
    run=band(yaw)?run+1:0;longest=Math.max(longest,run);
    if(last!==null){maxStep=Math.max(maxStep,Math.abs(wrapAngle(yaw-last))*hz/60);if(leg&&front(yaw)!==front(last))legs.set(leg,(legs.get(leg)||0)+1);}
    last=yaw;}
   assert.ok(maxStep<=20,`${interrupt||'errand'} ${hz} Hz: at most ${maxStep.toFixed(1)} degrees per 1/60 s`);
   assert.ok(longest/hz<=.1+1e-9,`${interrupt||'errand'} ${hz} Hz: edge-on for at most 0.1 s at a time (${longest} frames)`);
   for(const [leg,n] of legs)assert.ok(n<=1,`${interrupt||'errand'} ${hz} Hz: ${leg} walk changes between front and back at most once (${n})`);
  }finally{c.dispose();}
 }
});

test('locomotion never changes the yaw of an activity, even mid-transition through profile',()=>{
 for(const c of controllers(fast())){
  try{for(const other of campers(d0(c)).slice(1))retire(c,other);douse(c);let f,checked=0,inBand=0;
   for(let t=0;t<10;t+=1/60){f=c.step(1/60);const id=helperOf(f);if(!id||!graphOf(c).hasActivity(id))continue;const shown=frameActor(f,id).pose['root.yaw'],authored=graphOf(c).actionPose(id).pose['root.yaw'];
    assert.ok(Math.abs(wrapAngle(shown-authored))<1e-9,`activity yaw ${authored.toFixed(2)} is shown unchanged (${shown.toFixed(2)})`);checked++;if(Math.abs(Math.abs(wrapAngle(authored))-90)<22)inBand++;}
   assert.ok(checked>60,'the relight was checked');assert.ok(inBand>0,'including frames whose activity yaw crosses the profile band');
  }finally{c.dispose();}
 }
});

test('short moves and headings near the profile band do not flip facing; walking toward the camera shows the front',()=>{
 // Straight walks (planar, no avoid circle), so the heading is the one each case names.
 const straight=()=>{const d=createCampfire();for(const e of d.locomotion){e.mode='planar';delete e.avoid;}return d;};
 const yawOf=(c,id)=>wrapAngle(frameActor(c.frame(),id).pose['root.yaw']),walk=(c,id,target,seconds=3)=>{c.kernel.action({type:'moveTo',actor:id,target});const seen=[];for(let t=0;t<seconds;t+=1/60){c.step(1/60);seen.push(yawOf(c,id));}return seen;};
 // A 2 px shuffle keeps the authored facing throughout.
 {const d=createCampfire(),c=new SceneController(d),id='camper-1',g=ground(d,id),rest=yawOf(c,id);
  try{for(const seen of [walk(c,id,{type:'point',x:g.x+2,y:g.y+.5},1),walk(c,id,{type:'home'},1)])for(const y of seen)assert.ok(Math.abs(wrapAngle(y-rest))<1e-6,`a 2 px move does not turn (${y.toFixed(1)} vs ${rest})`);}finally{c.dispose();}}
 // A front-facing walker heading just past the band (up to 32 degrees beyond profile) keeps its front three-quarter view.
 {const d=straight(),c=new SceneController(d),id='camper-0',g=ground(d,id);
  try{for(const heading of [115,118,-116]){const r=heading*Math.PI/180,seen=walk(c,id,{type:'point',x:g.x+Math.sin(r)*30,y:g.y+Math.cos(r)*30},1);for(const y of seen)assert.ok(Math.abs(y)<90,`heading ${heading}: stays front (${y.toFixed(1)})`);assert.ok(Math.abs(Math.abs(seen.at(-1))-68)<1e-6,`heading ${heading}: front three-quarter view`);walk(c,id,{type:'home'},1.5);}}finally{c.dispose();}}
 // From the back, a heading toward the camera turns the front to the viewer; a sideways heading keeps the back.
 {const d=straight(),c=new SceneController(d),id='camper-3',g=ground(d,id);
  try{const away=walk(c,id,{type:'point',x:g.x-40,y:g.y-40},1.2);assert.ok(Math.abs(away.at(-1))>90,'walking away shows the back');
   const side=walk(c,id,{type:'point',x:g.x-70,y:g.y-40},1);for(const y of side)assert.ok(Math.abs(y)>90,`a level step keeps the back (${y.toFixed(1)})`);
   const toward=walk(c,id,{type:'point',x:g.x-100,y:g.y-30},1);assert.ok(Math.abs(toward.at(-1))<90,`a step toward the camera shows the front (${toward.at(-1).toFixed(1)})`);}finally{c.dispose();}}
 // A turn of more than 160 degrees commits to the camera-facing side: it never reverses and arrives where reduced motion snaps.
 {const finalYaw=reduced=>{const d=straight(),c=new SceneController(d,{reducedMotion:reduced}),id='camper-0',g=ground(d,id),r=-170*Math.PI/180;
   try{const seen=walk(c,id,{type:'point',x:g.x+Math.sin(r)*60,y:g.y+Math.cos(r)*60},5);
    if(!reduced){let reversals=0,dir=0;for(let i=1;i<seen.length;i++){const step=wrapAngle(seen[i]-seen[i-1]);if(Math.abs(step)<1e-6)continue;const sign=Math.sign(step);if(dir&&sign!==dir)reversals++;dir=sign;}
     assert.ok(reversals<=1,`a large turn does not oscillate (${reversals} reversals)`);
     const tail=seen.slice(-30);assert.ok(Math.max(...tail)-Math.min(...tail)<1e-6,'the walker settles on its facing');}
    return seen.at(-1);}finally{c.dispose();}};
  const eased=finalYaw(false),snapped=finalYaw(true);assert.ok(Math.abs(wrapAngle(eased-snapped))<1e-6,`eased ${eased.toFixed(2)} and reduced ${snapped.toFixed(2)} agree`);}
 // Reduced motion snaps straight to the three-quarter facing, never edge-on and identical on repeat.
 const snap=()=>{const d=createCampfire(),c=new SceneController(d,{reducedMotion:true}),id='camper-0',g=ground(d,id);try{c.kernel.action({type:'moveTo',actor:id,target:{type:'point',x:g.x+30,y:g.y+1}});c.tick();return yawOf(c,id);}finally{c.dispose();}};
 const y=snap();assert.ok(Math.abs(Math.abs(y)-90)>=22-1e-6,`reduced motion facing ${y}`);assert.equal(snap(),y);
});

test('an errand interrupted mid-relight is deterministic across controllers, 60 vs 40 Hz and cold vs cached seek',()=>{
 const run=(c,hz,until)=>{let f;douse(c);for(let n=1;n<=Math.round(until*hz);n++){f=c.step(1/hz);if(Math.abs(f.time-3.6)<1e-9){assert.match(frameActor(f,helperOf(f)).activity,/relight/,'the second douse lands mid-relight');douse(c);}}return c.frame();};
 const view=(d,f)=>({state:f.behavior.state,roles:f.behavior.roles,fire:fireOf(d,f),actors:campers(d).map(id=>{const a=frameActor(f,id);return {id,activity:a.activity||'',state:a.state||'',x:(a.placement||{}).x,y:a.groundY,yaw:wrapAngle(a.pose['root.yaw']),take:a.pose['take-upper.rotation']};})});
 const close=(a,b,label)=>{assert.equal(a.state,b.state,label);assert.deepEqual(a.roles,b.roles,label);assert.equal(a.fire.lit,b.fire.lit,label);assert.equal(a.fire.actor,b.fire.actor,label);for(const [i,x] of a.actors.entries()){const y=b.actors[i];assert.equal(x.activity,y.activity,`${label} ${x.id}`);for(const k of ['x','y','yaw','take'])assert.ok(x[k]===y[k]||Math.abs(x[k]-y[k])<1e-6,`${label} ${x.id}.${k}: ${x[k]} vs ${y[k]}`);}};
 const d=fast();
 for(const until of [3.7,4.6,6]){
  const [full,lite]=controllers(d),slow=new SceneController(d);
  try{const a=view(d,run(full,60,until)),b=view(d,run(lite,60,until)),s=view(d,run(slow,40,until));close(a,b,`full vs lite at ${until} s`);close(a,s,`60 vs 40 Hz at ${until} s`);
   assert.ok(full.log.length>=2,'both douses are logged');full.checkpoints.clear();close(a,view(d,full.seek(until)),`cold seek at ${until} s`);full.seek(1);close(a,view(d,full.seek(until)),`cached seek at ${until} s`);
  }finally{full.dispose();lite.dispose();slow.dispose();}
 }
});

test('clicking the fire out, then the dark logs to relight, then out again is deterministic across controllers, 60 vs 40 Hz and cold vs cached seek',()=>{
 const tend=c=>c.dispatch('tend-fire'),at=(f,t)=>Math.abs(f.time-t)<1e-9;
 const run=(c,hz,until)=>{let f;tend(c);for(let n=1;n<=Math.round(until*hz);n++){f=c.step(1/hz);if(at(f,.5)){assert.equal(f.behavior.state,'cold');tend(c);}if(at(f,6.5)){assert.equal(f.behavior.state,'warm','relit by the click errand');tend(c);}}return c.frame();};
 const view=(d,f)=>({state:f.behavior.state,roles:f.behavior.roles,fire:fireOf(d,f),actors:campers(d).map(id=>{const a=frameActor(f,id);return {id,activity:a.activity||'',x:(a.placement||{}).x,y:a.groundY,yaw:wrapAngle(a.pose['root.yaw'])};})});
 const close=(a,b,label)=>{assert.equal(a.state,b.state,label);assert.deepEqual(a.roles,b.roles,label);assert.equal(a.fire.lit,b.fire.lit,label);assert.equal(a.fire.actor,b.fire.actor,label);for(const [i,x] of a.actors.entries()){const y=b.actors[i];assert.equal(x.activity,y.activity,`${label} ${x.id}`);for(const k of ['x','y','yaw'])assert.ok(x[k]===y[k]||Math.abs(x[k]-y[k])<1e-6,`${label} ${x.id}.${k}: ${x[k]} vs ${y[k]}`);}};
 const d=createCampfire();
 for(const until of [1.5,4,7]){
  const [full,lite]=controllers(d),slow=new SceneController(d);
  try{const a=view(d,run(full,60,until)),b=view(d,run(lite,60,until)),s=view(d,run(slow,40,until));close(a,b,`full vs lite at ${until} s`);close(a,s,`60 vs 40 Hz at ${until} s`);
   if(until===1.5)assert.ok(a.roles.helper,'a helper is on the way');if(until===7)assert.equal(a.state,'cold','out again');
   full.checkpoints.clear();close(a,view(d,full.seek(until)),`cold seek at ${until} s`);full.seek(1);close(a,view(d,full.seek(until)),`cached seek at ${until} s`);
  }finally{full.dispose();lite.dispose();slow.dispose();}
 }
});
test('a douse mid-relight routes actor.command.cancelled into the scene graph, the helper\'s actor graph and host listeners',()=>{
 const make=()=>{const d=fast();d.behaviorGraph.variables.cancelled=false;d.behaviorGraph.handlers.push({event:'actor.command.cancelled',match:{id:'relight'},actions:[{type:'set',variable:'cancelled',value:true}]});
  for(const s of d.actorBehaviors){s.graph.variables.stopped=false;s.graph.handlers.push({event:'actor.command.cancelled',match:{id:'relight'},actions:[{type:'set',variable:'stopped',value:true}]});}return d;};
 for(const c of controllers(make())){
  const heard=[];c.subscribe(e=>{if(e.type==='actor.command.cancelled')heard.push(e);});
  try{douse(c);let f,id=null;for(let t=0;t<12;t+=1/60){f=c.step(1/60);id??=helperOf(f);if(id&&graphOf(c).activities.actions.get(id)?.elapsed>.8)break;}
   assert.ok(id&&graphOf(c).hasActivity(id),'the helper is mid-relight');assert.equal(f.behavior.variables.cancelled,false);
   douse(c);f=c.step(1/60);f=c.step(1/60);
   assert.equal(f.behavior.variables.cancelled,true,'the scene graph handler ran');
   assert.equal(f.actorBehaviors.find(s=>s.actor===id).variables.stopped,true,'the owning actor graph handler ran');
   assert.ok(f.actorBehaviors.filter(s=>s.actor!==id).every(s=>s.variables.stopped===false),'other actor graphs did not receive it');
   const e=heard.find(e=>e.reason==='cancelActivity');assert.ok(e,'host listeners receive it');assert.equal(e.actor,id);assert.equal(e.id,'relight');
  }finally{c.dispose();}
 }
});

import {assertKernelDocument} from '../src/kernel-validation.js';
import {removeSceneEntity} from '../src/scene-graph.js';
test('locomotion spots name existing anchors, stay within 16 and go with a removed anchor',()=>{
 const d=createCampfire();assertKernelDocument(d);
 const stray=structuredClone(d);stray.locomotion[0].spots.nowhere={x:300,y:300};assert.throws(()=>assertLocomotion(stray),/each for an existing anchor/);assert.throws(()=>new SceneController(stray),/each for an existing anchor/,'checked before playback');
 const many=structuredClone(d);for(let i=0;i<17;i++){many.anchors['a'+i]={type:'point',x:i,y:i};many.locomotion[0].spots['a'+i]={x:i,y:i};}delete many.locomotion[0].spots.fire;assert.throws(()=>assertLocomotion(many),/at most 16 spots/);
 delete many.locomotion[0].spots.a16;assertLocomotion(many);
 // Removing camper-3 removes the anchor that follows it, and with it camper-0's spot for that anchor; other spots stay.
 const follow=structuredClone(d);follow.anchors.beside={type:'joint',actor:'camper-3',joint:'head'};assertKernelDocument(follow);follow.locomotion[0].spots.beside={x:500,y:400};follow.locomotion[1].spots={beside:{x:510,y:400}};
 const removed=removeSceneEntity(follow,'actor','camper-3');assert.equal(removed.anchors.beside,undefined);
 assert.deepEqual(Object.keys(removed.locomotion.find(e=>e.actor==='camper-0').spots),['fire']);assert.equal(removed.locomotion.find(e=>e.actor==='camper-1').spots,undefined,'an emptied spot table is removed');
 assertKernelDocument(removed);
});
