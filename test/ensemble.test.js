// Campfire social choreography: behavioural invariants.
//
// These assertions describe what the campfire must do, not when an exact seed
// happens to do it. They hold for the bespoke CampfireEnsemble baseline and must
// keep holding after the choreography moves into authored behavior graphs
// (random draw order and tick timing are allowed to change). Drive and read the
// campfire only through test/helpers/choreography.js (its ADAPTER section is the
// one place the migration updates). Actors are taken from what the run shows.
// Reference traces: test/fixtures/choreography/ (tools/capture-choreography.mjs).
import test from 'node:test';
import assert from 'node:assert/strict';
import {createCampfire} from '../examples/campfire.js';
import {SceneController} from '../src/scene.js';
import {validateDocument} from '../src/schema.js';
import {observeCampfire,recordCampfire,captureNatural,runScenario,runWith,replay,trigger,retire,campers,fireCenter,jointPoint,sharingHands,sharingJoints,frameActor,home,distance,ofType,firstOf,phaseTimes,activityAt,activitiesOf,near,ATTENTIVE,POINTING,WATCHING,DOZING} from './helpers/choreography.js';

const actor=frameActor;
const naturalSeeds=[1,2,3],naturalDuration=300;
let naturalCache;
const natural=()=>naturalCache??=naturalSeeds.map(seed=>({seed,trace:captureNatural(seed,naturalDuration,{activities:true})}));
const transfers=trace=>trace.ownership.filter(o=>o.from&&o.to);
const outcome=(trace,id)=>trace.events.find(e=>(e.type==='ready'||e.type==='burn')&&e.actors[0]===id);

// ---------- determinism (must hold within any implementation) ----------

test('same document and inputs replay identically: stepped, cold seek and a second controller agree, and the evening does not loop',()=>{
 const doc=createCampfire(),a=new SceneController(doc),b=new SceneController(doc);for(let i=0;i<300;i++)a.step(.05);const af=a.frame(),bf=b.seek(15);
 near(observeCampfire(doc,af),observeCampfire(doc,bf));for(const [i,v]of af.actors.entries())for(const key of Object.keys(v.pose))assert.ok(Math.abs(v.pose[key]-bf.actors[i].pose[key])<1e-6,key);
 const first=observeCampfire(doc,bf).events,beyond=observeCampfire(doc,b.seek(60)).events;assert.ok(beyond.some(e=>e.time>24),'events continue past one 24 s cooking cycle');assert.notDeepEqual(first,beyond);
 b.pause();const frozen=JSON.stringify(b.frame());b.step(1);assert.equal(JSON.stringify(b.frame()),frozen,'paused controllers do not advance');a.dispose();b.dispose();
 // Same cadence, same inputs: the traces must be identical, not merely close.
 const x=new SceneController(doc),y=new SceneController(doc);try{assert.deepEqual(recordCampfire(x,{until:40}),recordCampfire(y,{until:40}),'identical traces');}finally{x.dispose();y.dispose();}
});

test('shared offer replay is cadence independent',()=>{
 const d=createCampfire(),a=new SceneController(d),b=new SceneController(d);trigger(a,'share-help');trigger(b,'share-help');for(let i=0;i<720;i++)a.step(1/60);const af=a.frame(),bf=b.seek(12);
 near(observeCampfire(d,af),observeCampfire(d,bf));for(const id of campers(d)){for(const key of Object.keys(actor(af,id).pose))assert.ok(Math.abs(actor(af,id).pose[key]-actor(bf,id).pose[key])<1e-6,key);}a.dispose();b.dispose();
});

// ---------- attention and cooking ----------

test('sustained distraction turns a serve into a burn for the same camper and snack',()=>{
 const d=createCampfire(),[target,...others]=campers(d),alone={at:0,run:c=>others.forEach(id=>retire(c,id))},settled=tr=>!!outcome(tr,target);
 const attentive=runWith(d,{until:30,steps:[alone],stopWhen:settled}).trace,served=outcome(attentive,target);
 assert.equal(served?.type,'ready','an attentive camper serves the snack');assert.equal(activityAt(attentive,target,served.t-.1),ATTENTIVE);
 // Same document; keep the camper dozing from shortly before the snack would have been ready.
 const distracted=runWith(d,{until:40,steps:[alone,{when:(o,tr)=>o.time>=served.t-1.5&&!settled(tr),repeat:.5,run:c=>trigger(c,'doze')}],stopWhen:settled}).trace,result=outcome(distracted,target);
 assert.equal(result?.type,'burn',`the distracted camper burns it (got ${result?.type})`);assert.ok(result.t>served.t,'the burn comes after the moment it would have been served');
 let away=0,n=0;for(let t=served.t-1;t<result.t-.01;t+=.05){n++;if(activityAt(distracted,target,t)!==ATTENTIVE)away++;}assert.ok(away/n>=.9,'the distraction is visible throughout');assert.equal(activityAt(distracted,target,served.t),DOZING,'dozing at the moment it would have served');
});

test('natural burns happen and follow sustained visible distraction; attentive campers serve at least twice as often',()=>{
 for(const {seed,trace} of natural()){
  const burns=ofType(trace,'burn'),readies=ofType(trace,'ready');assert.ok(burns.length>=1,`seed ${seed}: an evening has at least one burnt snack (baseline 7–11 per 300 s)`);
  for(const burn of burns){const id=burn.actors[0];let attentive=0,n=0;for(let t=burn.t-3;t<burn.t-.01;t+=.05){n++;if(activityAt(trace,id,t)===ATTENTIVE)attentive++;}assert.ok(attentive/n<=.25,`seed ${seed}: ${id} burned at ${burn.t} after attending ${Math.round(attentive/n*100)}% of the last 3 s`);}
  assert.ok(readies.length>=2*burns.length,`seed ${seed}: ${readies.length} served vs ${burns.length} burned`);
  for(const id of campers(createCampfire()))assert.ok(readies.some(e=>e.actors[0]===id),`seed ${seed}: ${id} serves at least once in ${naturalDuration} s`);
 }
});

test('a dozing camper does not serve while dozing and the doze is visible for several seconds',()=>{
 const {trace}=runScenario('doze'),doze=firstOf(trace,'doze');assert.ok(doze,'doze event');const id=doze.actors[0];
 const spans=[];let start=null;for(const [t,,activity] of activitiesOf(trace,id)){if(activity===DOZING&&start===null)start=t;else if(activity!==DOZING&&start!==null){spans.push([start,t]);start=null;}}if(start!==null)spans.push([start,Infinity]);
 const span=spans.find(([s])=>s>=doze.t-1e-9);assert.ok(span&&span[1]-span[0]>=5,'dozing lasts at least 5 s');
 for(const e of ofType(trace,'ready').filter(e=>e.actors[0]===id))assert.ok(e.t<span[0]||e.t>=span[1]-.1+1e-9,`${id} served at ${e.t} while dozing`);
});

// ---------- natural sharing ----------

test('natural offers are rare, reserve two distinct campers, vary pairs, succeed sometimes and do not rewind the prepared snack',()=>{
 const pairs=new Set(),busy=['conversation','doze','dozing','stars','share','fire-approach','ready','burn'];let handoffs=0;
 for(const {seed,trace} of natural()){
  assert.ok(trace.shares.length>=1&&trace.shares.length<=3,`seed ${seed}: ${trace.shares.length} offers in ${naturalDuration} s`);handoffs+=transfers(trace).length;
  let previousEnd=-Infinity;
  for(const s of trace.shares){
   pairs.add(s.giver+'/'+s.receiver);assert.notEqual(s.giver,s.receiver);assert.ok(s.start>=previousEnd,'one offer at a time');previousEnd=s.end??Infinity;
   assert.ok(s.foodJump<3,`seed ${seed}: offer at ${s.start} restarted the cooking clip (moved ${s.foodJump} in ${s.foodJumpWindow} s)`);
   const p=phaseTimes(s),receiverReserved=p.notice??Infinity;
   for(const e of trace.events.filter(e=>e.t>s.start&&e.t<(s.end??Infinity)&&busy.includes(e.type)))assert.ok(!e.actors.includes(s.giver)&&!(e.t>=receiverReserved&&e.actors.includes(s.receiver)),`seed ${seed}: reserved ${e.actors} pulled into ${e.type} at ${e.t}`);
   const phases=s.phases.map(v=>v.phase);if(s.end!==undefined)assert.ok(phases.includes('eat')!==phases.includes('toss'),`seed ${seed}: offer ends in exactly one of eating or a toss (${phases})`);
  }
 }
 assert.ok(pairs.size>=3,`pairs vary across evenings: ${[...pairs]}`);assert.ok(handoffs>=1,'at least one natural offer is accepted');
});

test('every natural transfer waits for hand contact within 3 units; the event window stays bounded',()=>{
 for(const {seed,trace} of natural()){
  for(const o of transfers(trace))assert.ok(o.contact<=3,`seed ${seed}: ownership moved at ${o.t} with hands ${o.contact} apart`);
  for(const o of trace.ownership.filter(o=>o.from&&!o.to))assert.ok(['return','toss','eat'].includes(o.phase),`seed ${seed}: snack released during ${o.phase}`);
 }
 const c=new SceneController(createCampfire());try{assert.ok(observeCampfire(c.document,c.seek(180)).events.length<=32);}finally{c.dispose();}
});

// ---------- meteor ----------

test('one camper notices a meteor and points before the others follow its streak',()=>{
 const {document:d,steps,trace}=runScenario('meteor'),meteor=firstOf(trace,'meteor');assert.ok(meteor);assert.equal(meteor.actors.length,1,'exactly one noticer');const noticer=meteor.actors[0];
 const point=firstOf(trace,'point',meteor.t),follow=firstOf(trace,'follow-gaze',meteor.t);assert.deepEqual(point.actors,[noticer]);assert.ok(point.t-meteor.t>=.2&&point.t-meteor.t<=1.2,'noticing takes a beat');
 assert.ok(follow.t>point.t&&follow.t-point.t<=1.5,'followers react after the point');assert.deepEqual([...follow.actors].sort(),campers(d).filter(id=>id!==noticer).sort());
 const pointing=trace.activities.filter(a=>a[2]===POINTING),watching=trace.activities.filter(a=>a[2]===WATCHING&&a[1]!==noticer);assert.ok(pointing.length&&pointing.every(a=>a[1]===noticer),'only the noticer points');assert.ok(watching.length>=2);assert.ok(watching[0][0]>pointing[0][0],'followers watch only after the point');
 let together=false;for(let t=meteor.t;t<meteor.t+4;t+=.05){const doing=campers(d).map(id=>activityAt(trace,id,t));if(doing.filter(a=>a===POINTING).length===1&&doing.filter(a=>a===WATCHING).length>=2)together=true;}assert.ok(together,'one points while at least two watch');
 // The streak itself: the head travels along its rotation and the tail fades away from it.
 const c=replay(d,steps,trace);try{const a=c.seek(meteor.t+.8),b=c.seek(meteor.t+1.6),ap=actor(a,'night').pose,bp=actor(b,'night').pose,theta=bp['meteor-0.rotation']*Math.PI/180,dx=bp['meteor-0.x']-ap['meteor-0.x'],dy=bp['meteor-0.y']-ap['meteor-0.y'];
 assert.ok(Math.abs(dx*Math.sin(theta)-dy*Math.cos(theta))<1e-7);assert.ok(dx*Math.cos(theta)+dy*Math.sin(theta)>0);assert.ok(bp['meteor-0-tail-0.opacity']>bp['meteor-0-tail-15.opacity']*20);assert.ok(actor(c.seek(meteor.t+3.5),'night').pose['meteor-0.opacity']<bp['meteor-0.opacity'],'meteor fades');}finally{c.dispose();}
});

test('one brief meteor indication holds a fixed sighting, then lowers the hand while the head keeps following',()=>{
 const {document:d,steps,trace}=runScenario('meteor'),id=firstOf(trace,'meteor').actors[0],c=replay(d,steps,trace);
 try{
  const spans=activitiesOf(trace,id),start=spans.find(a=>a[2]===POINTING)[0],end=spans.find(a=>a[0]>start&&a[2]!==POINTING)[0];assert.ok(end-start>=.4&&end-start<=2.5,`pointing lasts ${end-start} s`);assert.equal(activityAt(trace,id,end),WATCHING,'the noticer keeps watching after pointing');
  const frames=[];for(let t=start;t<end;t+=.05)frames.push(c.seek(t));let streak=1,best=1,peak=frames[0];for(let i=1;i<frames.length;i++){const p=actor(frames[i],id).pose,q=actor(frames[i-1],id).pose,still=['take-upper','take-elbow','hold-upper','hold-elbow'].every(j=>Math.abs(p[j+'.rotation']-q[j+'.rotation'])<.5);streak=still?streak+1:1;if(streak>best){best=streak;peak=frames[i];}}
  assert.ok(best>=3,'the arm holds one fixed sighting for at least 0.1 s');
  const lowered=c.seek(end+.6),hands=['take-hand','hold-hand'].map(j=>distance(actor(peak,id).world[j],actor(lowered,id).world[j]));assert.ok(Math.max(...hands)>20,'the pointing hand comes down');
  assert.notEqual(actor(c.seek(end+.6),id).pose['head.yaw'],actor(c.seek(end+1.3),id).pose['head.yaw'],'the head keeps tracking');assert.ok(!d.packs[id].parts.some(p=>p.id==='camp-point'));
 }finally{c.dispose();}
});

test('an unobserved meteor does not invent a pointing participant',()=>{
 const {trace}=runScenario('meteor-unobserved'),meteor=firstOf(trace,'meteor');assert.ok(meteor);assert.deepEqual(meteor.actors,[]);assert.ok(!trace.events.some(e=>e.type==='point'||e.type==='follow-gaze'));assert.ok(trace.events.every(e=>e.actors.every(id=>typeof id==='string')));
});

test('gaze eases through social and meteor changes without frame jumps',()=>{
 const c=new SceneController(createCampfire());let before=c.frame();for(let i=0;i<720;i++){const f=c.step(1/60);for(const id of campers(c.document))for(const key of ['head.yaw','head.pitch','head.rotation'])assert.ok(Math.abs(actor(f,id).pose[key]-actor(before,id).pose[key])<6.5,`${id} ${key} at ${f.time}`);before=f;}c.dispose();
});

// ---------- forced sharing scenarios ----------

test('an offer is visible before notice; the receiver walks over and ownership waits for projected hand contact',()=>{
 const {document:d,steps,trace}=runScenario('share'),[s]=trace.shares;assert.ok(s,'share started');const {giver,receiver}=s,p=phaseTimes(s);
 assert.deepEqual(s.phases.map(v=>v.phase),['prepare','offer','notice','approach','handoff','eat','return']);assert.ok(p.notice-p.offer>=.5,'the offer is readable before it is noticed');
 assert.ok(firstOf(trace,'notice').t<firstOf(trace,'approach').t&&firstOf(trace,'approach').t<firstOf(trace,'handoff').t);
 assert.equal(transfers(trace).length,1);const [transfer]=transfers(trace);assert.deepEqual([transfer.from,transfer.to],[giver,receiver]);assert.ok(transfer.t>p.handoff,'no transfer before the hands reach');assert.ok(transfer.contact<=3,`hands ${transfer.contact} apart at transfer`);
 const walk=trace.displacements.find(v=>v.actor===receiver);assert.ok(walk&&walk.maxDistance>5,'receiver walks');assert.ok(walk.from>=p.notice,'receiver leaves only after noticing');assert.notEqual(walk.to,null,'receiver gets back to the seat');assert.ok(!trace.displacements.some(v=>v.actor!==receiver),'only the receiver walks');assert.ok(s.end-s.start<=25,'the whole exchange is bounded');
 const c=replay(d,steps,trace);
 try{
  const waiting=observeCampfire(d,c.seek((p.offer+p.notice)/2)).share;assert.equal(waiting.phase,'offer');assert.equal(waiting.noticed,false);assert.equal(waiting.owner,giver);
  const walking=c.seek((p.approach+p.handoff)/2);assert.ok(actor(walking,receiver).groundY!==undefined,'walking receiver keeps a ground contact');
  const before=c.seek(transfer.t-.05),after=c.seek(transfer.t),share=observeCampfire(d,after).share;assert.equal(observeCampfire(d,before).share.owner,giver);assert.ok(distance(...sharingHands(d,before,observeCampfire(d,before).share))<=3,'hands already meet the frame before');
  assert.equal(actor(before,giver).pose['food.opacity'],1);assert.equal(actor(before,receiver).pose['food.opacity'],0);assert.equal(actor(before,receiver).pose['toast.opacity'],0);
  assert.equal(actor(after,giver).pose['food.opacity'],0);assert.equal(actor(after,giver).pose['toast.opacity'],0);assert.equal(actor(after,receiver).pose['food.opacity'],1);
  assert.ok(distance(jointPoint(d,after,receiver,'food'),jointPoint(d,after,receiver,sharingJoints(share)[1]))<.5,'food sits in the receiving hand');
  const eating=actor(c.seek((p.eat+p.return)/2+.4),receiver).pose;assert.equal(eating['camp-smile.opacity'],0);assert.equal(eating['camp-chew-open.opacity']+eating['camp-chew-closed.opacity'],1);
  const done=c.seek(s.end+.5);assert.equal(observeCampfire(d,done).share,null,'the share is over');for(const id of campers(d))assert.deepEqual(actor(done,id).placement,d.actors.find(a=>a.id===id).transform,id+' back on the seat');
 }finally{c.dispose();}
});

test('an unnoticed receiver keeps cooking, and the missed offer ends in a continuous ballistic toss into the fire',()=>{
 const {document:d,steps,trace}=runScenario('share-missed'),[s]=trace.shares,p=phaseTimes(s),{giver,receiver}=s;
 assert.deepEqual(s.phases.map(v=>v.phase).slice(0,5),['prepare','offer','disappointed','toss','return']);assert.ok(!trace.events.some(e=>['notice','handoff','approach'].includes(e.type)));assert.ok(p.disappointed-p.offer>=4&&p.disappointed-p.offer<=8,'the giver waits a few seconds');assert.ok(p.toss-p.disappointed>=.5&&p.toss-p.disappointed<=3);
 assert.deepEqual(trace.ownership.map(o=>[o.from,o.to,o.phase]),[[giver,null,'toss']],'the snack is released only by the toss');assert.ok(!trace.displacements.length,'nobody walks');
 const c=replay(d,steps,trace);
 try{
  // No reaching before notice: the receiver stays seated, keeps facing its own fire and keeps its own skewer
  // (a camper who notices turns ~115 degrees toward the giver and puts the skewer away).
  let yaw0=null;for(let t=p.offer;t<p.disappointed;t+=.1){const f=c.seek(t),o=observeCampfire(d,f),pose=actor(f,receiver).pose;yaw0??=pose['root.yaw'];assert.equal(o.share.noticed,false);assert.ok(o.actors[receiver].away<1e-6,'receiver stays seated');assert.ok(Math.abs(pose['root.yaw']-yaw0)<5,`receiver turns toward the unnoticed offer at ${t}`);assert.ok(pose['skewer.opacity']>.5,`receiver puts its own skewer away at ${t}`);}
  assert.ok(actor(c.seek(p.disappointed+.4),giver).pose['camp-disappointed.opacity']>0);
  const release=trace.ownership[0].t,path=[];for(let t=release-.05;t<p.return+.6;t+=.05){const f=c.seek(t);path.push({t,...jointPoint(d,f,giver,'food'),opacity:actor(f,giver).pose['food.opacity']});}
  const visible=path.filter(v=>v.opacity>.5),launch=visible[0],top=visible.reduce((a,b)=>b.y<a.y?b:a),last=visible.at(-1);
  assert.ok(top.y<launch.y-10,'the toss arcs upward first');assert.ok(last.y>top.y+20,'then falls');assert.ok(visible.every((v,i)=>!i||distance(v,visible[i-1])<40),'the flight is continuous');
  assert.ok(visible.some((v,i)=>i>=6&&distance(v,visible[i-6])>10),'the snack actually travels');assert.ok(distance(last,fireCenter(d))<60,'it lands in the fire');
  const landed=actor(c.seek(p.return+.6),giver).pose;assert.equal(landed['food.opacity'],0);assert.equal(landed['toast.opacity'],0);
 }finally{c.dispose();}
});

test('an observer can call out before the deadline, leading to notice and a successful handoff',()=>{
 const {document:d,steps,trace}=runScenario('share-help'),[s]=trace.shares,help=firstOf(trace,'help'),notice=firstOf(trace,'notice'),handoff=firstOf(trace,'handoff');
 assert.ok(help&&notice&&handoff);const caller=help.actors[0];assert.ok(![s.giver,s.receiver].includes(caller),'a third camper calls');assert.ok(help.actors.includes(s.receiver));
 assert.ok(help.t>phaseTimes(s).offer&&help.t<notice.t&&notice.t<handoff.t);assert.ok(notice.t-help.t<=2,'the call is heard quickly');assert.deepEqual(transfers(trace).map(o=>[o.from,o.to]),[[s.giver,s.receiver]]);
 const c=replay(d,steps,trace);try{let shout=0;for(let t=help.t;t<notice.t;t+=.1)shout=Math.max(shout,actor(c.seek(t),caller).pose['camp-shout.opacity']);assert.ok(shout>.5,'the caller visibly shouts');assert.equal(observeCampfire(d,c.seek((help.t+notice.t)/2)).share.noticed,false);}finally{c.dispose();}
});

test('a burn has a brief visible startle and explicit events',()=>{
 const {document:d,steps,trace}=runScenario('burn'),burn=firstOf(trace,'burn');assert.ok(burn);const id=burn.actors[0];assert.ok(ofType(trace,'burn-startle').some(e=>e.actors[0]===id&&Math.abs(e.t-burn.t)<.2));
 const c=replay(d,steps,trace);
 try{let peak=0,lift=0;for(let t=burn.t;t<burn.t+.8;t+=.05){const p=actor(c.seek(t),id).pose;peak=Math.max(peak,p['camp-startle.opacity']);lift=Math.min(lift,p['root.y']);}assert.ok(peak>.8,'startle face shows');assert.ok(lift<0,'the camper jolts upward');assert.ok(actor(c.seek(burn.t+1.5),id).pose['camp-startle.opacity']<.01,'the startle is brief');}finally{c.dispose();}
});

test('a close handoff skips walking, and interruption cancels without leaving displaced actors',()=>{
 const close=runScenario('share-close'),[s]=close.trace.shares;assert.ok(!close.trace.events.some(e=>e.type==='approach'));assert.ok(!s.phases.some(v=>v.phase==='approach'));assert.ok(firstOf(close.trace,'handoff'));assert.ok(!close.trace.displacements.length,'nobody walks');assert.ok(transfers(close.trace).length===1&&transfers(close.trace).every(o=>o.contact<=3));
 const cut=runScenario('share-interrupted'),retiredAt=cut.trace.inputs.find(v=>v.step===1)?.t,cancelled=firstOf(cut.trace,'share-cancelled');assert.ok(retiredAt!==undefined,'the walking receiver was retired');assert.ok(cancelled,'share-cancelled event');assert.ok(cancelled.t-retiredAt<=.2,'cancelled promptly');assert.equal(transfers(cut.trace).length,0);assert.ok(cut.trace.shares[0].end-retiredAt<=.2);
 for(const v of cut.trace.displacements)assert.ok(v.to!==null&&v.to<=retiredAt+4,`${v.actor} left displaced`);
 const c=replay(cut.document,cut.steps,cut.trace);try{const f=c.seek(retiredAt+5);for(const id of campers(c.document))assert.ok(distance(actor(f,id).placement||home(c.document,id),home(c.document,id))<1e-6,id);}finally{c.dispose();}
});

test('ensemble configuration and scene events reject invalid inputs',()=>{
 const doc=createCampfire();for(const patch of [{seed:-1},{members:['camper-0']},{sky:'missing'},{type:'script'}]){const d=structuredClone(doc);Object.assign(d.ensemble,patch);assert.equal(validateDocument(d).valid,false);}const c=new SceneController(doc);assert.throws(()=>trigger(c,'execute',undefined,{unchecked:true}),'the controller itself rejects unknown beats');c.dispose();
});
