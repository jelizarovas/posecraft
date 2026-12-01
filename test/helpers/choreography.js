// Behavioural observation of the campfire choreography.
//
// Tests and tools/capture-choreography.mjs reach the campfire ONLY through this
// module. Everything that knows the baseline's frame, document or command
// shapes sits in the ADAPTER section below. When the bespoke CampfireEnsemble
// is replaced by authored behavior graphs, update that section so it reads and
// drives the same facts through the new shapes; the recorder, the scenarios and
// the invariants in the tests should not need to change.
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {spatialKinematics} from '../../src/spatial.js';
import {createCampfire} from '../../examples/campfire.js';
import {SceneController} from '../../src/scene.js';
import {BehaviorKernel} from '../../src/behavior-kernel.js';
import {GazeRuntime} from '../../src/gaze.js';
import {LocomotionRuntime} from '../../src/locomotion.js';
import {SceneObjects} from '../../src/scene-objects.js';
import {applyContacts} from '../../src/contacts.js';

export const TICK=.05;
/** Controllers clamp one step() to this many seconds. */
export const MAX_STEP=.1;
const round=(v,n=3)=>Math.round(v*10**n)/10**n;
export const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
export const frameActor=(frame,id)=>frame.actors.find(a=>a.id===id);
export function home(document,id){const t=document.actors.find(a=>a.id===id).transform;return {x:t.x,y:t.y};}

// =====================================================================
// ADAPTER — baseline shapes (src/ensemble.js, examples/campfire.js).
// =====================================================================

/** Kernel providers a lightweight IllustrationController needs for the authored campfire (the plain
 * illustration entry no longer imports them). */
export const kernelProviders=Object.freeze({kernelFactory:BehaviorKernel,gazeFactory:GazeRuntime,locomotionFactory:LocomotionRuntime,
 // The authored share: the snack object and the receivers' graph-gated contacts.
 objectFactory:SceneObjects,contactSolver:applyContacts});
/** A campfire saved before cooking graphs existed (createCampfire at 0f98016^): no actor graphs, no cooking
 * inputs and the old fire graph without a helper role. */
export function legacyCampfire(){return JSON.parse(gunzipSync(readFileSync(new URL('../fixtures/campfire-pre-cooking.json.gz',import.meta.url))));}
/** A campfire saved before sharing moved into graphs (createCampfire at 7b5ac48): conversations, dozing and meteors
 * on graphs, sharing still in the legacy ensemble director. */
export function preShareCampfire(){return JSON.parse(gunzipSync(readFileSync(new URL('../fixtures/campfire-pre-share.json.gz',import.meta.url))));}
/** The campers that take part in the choreography, in document order. */
/** A host flame-source switch, as an author would add it: two scene handlers. The campfire graph uses 31 of the
 * 32 scene handlers, so the switch replaces the host `doze` request handler, which these fire tests never send. */
export function addFlameSwitch(document){const g=document.behaviorGraph;g.handlers=g.handlers.filter(h=>h.event!=='doze');g.handlers.push({event:'disable-source',actions:[{type:'emitter',emitter:'fire-flame',enabled:false}]},{event:'enable-source',actions:[{type:'emitter',emitter:'fire-flame',enabled:true}]});return document;}
export function campers(document){return document.ensemble?.members||document.actors.filter(a=>/^camper-/.test(a.id)).map(a=>a.id);}
/** Changes the seed that drives unprompted social choices. */
export function setEnsembleSeed(document,seed){document.ensemble.seed=seed;
 // Graph-driven social life draws from the scene and camper graph seeds.
 if(document.behaviorGraph&&campers(document).every(id=>document.packs[document.actors.find(a=>a.id===id).pack].inputs?.social)){document.behaviorGraph.seed=(seed*2654435761)>>>0;for(const [i,s] of (document.actorBehaviors||[]).entries())s.graph.seed=(seed*2654435761+(i+1)*7919)>>>0;}
 return document;}
/** A copy of the document with its campfire configuration (seed, members, sky, type) patched. */
export function withCampfireConfig(document,patch){const d=structuredClone(document);Object.assign(d.ensemble,patch);return d;}
/** Authoring: the scene graph's delay before an autonomous relight is attempted. */
// Current files hold the cold fire with the `relight-clock` timer (it waits under reduced motion); older files used an `after` edge.
export function setRecoveryDelay(document,min,max){const timer=document.behaviorGraph.states.cold?.actions?.find(a=>a.type==='timer'&&a.id==='relight-clock');if(timer)timer.after={min,max};else document.behaviorGraph.edges.find(e=>e.id==='recover').after={min,max};return document;}
/** Host stand-in for the relight timer finishing: reduced motion has no running clock, so the timer waits. */
export function relightDue(controller){return controller.dispatch('relight-due',{id:'relight-clock'});}
/** Scene-space centre of the fire (where tossed food should land). */
export function fireCenter(document){const e=document.emitters?.find(v=>v.id==='fire-flame');return {x:e.x,y:e.y};}

/** Forced choreography beats a host (gallery buttons) can request. */
export const BEATS=['share','share-missed','share-help','meteor','burn','doze','conversation'];
/** unchecked passes unknown names to the controller, to test its own rejection. */
export function trigger(controller,beat,payload,{unchecked=false}={}){if(!unchecked&&!BEATS.includes(beat))throw Error('Unknown campfire beat '+beat);controller.triggerEnsemble(beat,payload);}
/** Scene-graph inputs wired to the fire and food interactions. */
export const douse=controller=>controller.dispatch('extinguish-fire');
export const ignite=controller=>controller.dispatch('ignite-fire');
export const throwFood=(controller,payload)=>controller.dispatch('food-throw',payload);
export const shoo=(controller,payload)=>controller.dispatch('face-shoo',payload);
/** Takes a camper out of the choreography (another action owns them). */
export const retire=(controller,id)=>controller.setInput(id,'action','wave');

/** Scene-space position of a joint, using the frame placement when the actor walked. */
export function jointPoint(document,frame,id,joint){
 const a=frameActor(frame,id),source=document.actors.find(v=>v.id===id),w=spatialKinematics(document.packs[source.pack],a.pose)[joint],t=a.placement||source.transform,r=(t.rotation||0)*Math.PI/180;
 return {x:t.x+t.scale*(w.x*Math.cos(r)-w.y*Math.sin(r)),y:t.y+t.scale*(w.x*Math.sin(r)+w.y*Math.cos(r))};
}

/** The scene graph's fire-recovery state. Conversations, dozes and stargazing are sub-states of a warm fire. */
const fireStates=new Set(['warm','cold','blocked','pick','approach','relight','light','abort']);
export function fireState(frame){const s=frame.behavior?.state??null;return s===null||fireStates.has(s)?s:'warm';}
/** Normalised view of one frame. */
/** The share in progress. Legacy files report it from the ensemble; authored shares are read from the scene graph
 * (giver/receiver/caller roles and its `share-*` state), the snack object's owner and the receiver's reach contact. */
// Scene-graph share states in the baseline's phase vocabulary (`carry`: the giver holds the gift ready or walks it over).
const SHARE_PHASES={'share-pick':'prepare','share-prep':'prepare','share-carry':'carry','share-offer':'offer','share-call':'offer','share-wait':'offer','share-noticed':'notice','share-reach':'handoff','share-hold':'handoff','share-pass':'handoff','share-done':'eat','share-fail':'toss','share-end':'return','share-abort':'cancelled'};
function shareOf(frame){
 const e=frame.ensemble||{};if(e.share?.phase)return e.share;const roles=frame.behavior?.roles||{},state=frame.behavior?.state||'';if(!roles.giver||!roles.receiver)return null;
 const snack=frame.objects?.find(o=>o.id==='snack'),phase=SHARE_PHASES[state]??'return',reach=frame.contacts?.find(c=>c.id==='share-reach-'+roles.receiver);
 return {phase,giver:roles.giver,receiver:roles.receiver,owner:snack?.enabled&&snack.visible!==false?snack.owner?.actor??null:null,observer:roles.caller??null,noticed:['notice','handoff','eat'].includes(phase),giverHand:'take',receiverHand:'take',contact:reach?.active?reach.error:null};
}
export function observeCampfire(document,frame){
 const e=frame.ensemble||{},s=shareOf(frame);
 return {
  time:frame.time,
  events:(e.events||[]).map(v=>({type:v.type,actors:[...v.actors],time:v.time,detail:v.detail||''})),
  fire:e.fire?{lit:e.fire.lit,phase:e.fire.phase,actor:e.fire.actor??null,available:e.fire.available,blocked:e.fire.blocked,heat:e.fire.heat}:null,
  share:s?{phase:s.phase,giver:s.giver,receiver:s.receiver,owner:s.owner??null,observer:s.observer??null,noticed:!!s.noticed,giverHand:s.giverHand,receiverHand:s.receiverHand,contact:s.contact??null}:null,
  behaviorState:fireState(frame),
  actors:Object.fromEntries(campers(document).map(id=>{const a=frameActor(frame,id),p=a.placement||document.actors.find(v=>v.id===id).transform;return [id,{activity:a.activity||'',placement:{x:p.x,y:p.y},away:distance(p,home(document,id)),food:a.pose['food.opacity']??0,heat:a.heat}];}))
 };
}

/** The joint names of the two hands that must meet for a transfer. */
export function sharingJoints(share){return [share.giverHand+'-hand',share.receiverHand+'-hand'];}
/** The two hands that must meet for a transfer: [giver hand, receiver hand]. */
export function sharingHands(document,frame,share){const [g,r]=sharingJoints(share);return [jointPoint(document,frame,share.giver,g),jointPoint(document,frame,share.receiver,r)];}

/** Activity strings shown in captions. ATTENTIVE means watching one's own food. */
export const ATTENTIVE='fire';
export const POINTING='pointing at meteor',WATCHING='watching meteor',DOZING='dozing';

// =====================================================================
// Recorder and trace queries (implementation independent).
// =====================================================================

/** Collects events from successive frames; frame event lists are a bounded recent window. */
export class EventLog {
 constructor(){this.seen=new Set();this.list=[];}
 add(events){for(const v of events){const key=JSON.stringify([v.type,v.actors,round(v.time,4),v.detail]);if(!this.seen.has(key)){this.seen.add(key);this.list.push(v);}}this.list.sort((a,b)=>a.time-b.time);return this;}
}

/**
 * Steps a controller and records a behavioural trace.
 * steps: [{at, run}] fire at a scene time; [{when(o,trace), run(c,o), repeat?}] fire on the first
 * observation satisfying `when` (again after `repeat` seconds while it holds). The time each step
 * actually fired is kept in trace.inputs so replay() can reproduce the run with seeks.
 * coarse: step size used while no share is in progress (natural evenings); TICK otherwise.
 * stopWhen(trace): ends the recording early.
 */
export function recordCampfire(controller,{until,steps=[],coarse=TICK,stopWhen,sampleEvery=.5}={}){
 const document=controller.document,ids=campers(document),log=new EventLog(),trace={events:log.list,share:[],fire:[],ownership:[],displacements:[],activities:[],shares:[],inputs:[]};
 const open=new Map(),activity=new Map(),fired=new Map();let prevShare=null,prevFire=null,prevFrame=controller.frame(),current=null,lastSample=-Infinity,last;
 const observe=frame=>{
  const o=observeCampfire(document,frame);log.add(o.events);const t=round(o.time);
  const shareKey=o.share?JSON.stringify([o.share.phase,o.share.owner,o.share.noticed]):null,prevKey=prevShare?JSON.stringify([prevShare.phase,prevShare.owner,prevShare.noticed]):null;
  if(o.share&&!prevShare){current={start:t,giver:o.share.giver,receiver:o.share.receiver,observer:o.share.observer,phases:[],foodJump:round(distance(jointPoint(document,prevFrame,o.share.giver,'food'),jointPoint(document,frame,o.share.giver,'food'))),foodJumpWindow:round(frame.time-prevFrame.time)};trace.shares.push(current);}
  if(shareKey!==prevKey){trace.share.push(o.share?{t,phase:o.share.phase,giver:o.share.giver,receiver:o.share.receiver,owner:o.share.owner,noticed:o.share.noticed}:{t,phase:null});if(o.share&&current&&current.phases.at(-1)?.phase!==o.share.phase)current.phases.push({phase:o.share.phase,t});}
  if(!o.share&&prevShare&&current){current.end=t;current=null;}
  if(o.share&&prevShare&&o.share.owner!==prevShare.owner){
   const [g,r]=sharingHands(document,frame,o.share),[pg,pr]=sharingHands(document,prevFrame,prevShare);
   // contact: worst of the last frame before and the first frame after the change, so a transfer
   // committed while the hands were apart is caught even if the next pose brings them together.
   trace.ownership.push({t,from:prevShare.owner,to:o.share.owner,phase:o.share.phase,contact:round(Math.max(distance(g,r),distance(pg,pr))),contactAfter:round(distance(g,r)),contactBefore:round(distance(pg,pr)),reported:o.share.contact===null?null:round(o.share.contact),foodVisible:Object.fromEntries([o.share.giver,o.share.receiver].map(id=>[id,o.actors[id].food]))});
  }
  const fireKey=o.fire&&JSON.stringify([o.fire.lit,o.fire.phase,o.fire.actor,o.behaviorState]);if(o.fire&&fireKey!==prevFire){trace.fire.push({t,lit:o.fire.lit,phase:o.fire.phase,actor:o.fire.actor,state:o.behaviorState});prevFire=fireKey;}
  for(const id of ids){
   const a=o.actors[id];
   if(a.activity!==activity.get(id)){trace.activities.push([t,id,a.activity]);activity.set(id,a.activity);}
   if(a.away>1e-6){let d=open.get(id);if(!d){d={actor:id,from:t,maxDistance:0,path:[]};open.set(id,d);trace.displacements.push(d);}d.maxDistance=Math.max(d.maxDistance,round(a.away,2));if(t-lastSample>=sampleEvery-1e-9)d.path.push([t,round(a.placement.x,1),round(a.placement.y,1)]);}
   else if(open.has(id)){open.get(id).to=t;open.delete(id);}
  }
  if(t-lastSample>=sampleEvery-1e-9)lastSample=t;
  prevShare=o.share;prevFrame=frame;last=o;
 };
 const runDue=()=>{let ran=false;for(const [i,s] of steps.entries()){const prev=fired.get(i),now=round(last.time);const due=s.at!==undefined?prev===undefined&&now>=s.at-1e-9:(prev===undefined||s.repeat&&now-prev>=s.repeat-1e-9)&&s.when(last,trace);if(due){s.run(controller,last);fired.set(i,now);trace.inputs.push({t:now,step:i});ran=true;observe(controller.frame());}}return ran;};
 observe(controller.frame());
 while(last.time<until-1e-9){
  runDue();if(stopWhen?.(trace))break;
  const dt=Math.min(MAX_STEP,coarse),step=last.share||steps.some((s,i)=>s.at!==undefined&&!fired.has(i)&&s.at-last.time<dt-1e-9)?TICK:dt;
  observe(controller.step(Math.min(step,until-last.time)));
 }
 for(const d of open.values())d.to=null; // still away when recording stopped
 trace.events=log.list.map(v=>({t:round(v.time),type:v.type,actors:v.actors,...(v.detail?{detail:v.detail}:{})}));
 return trace;
}

/** Rebuilds a recorded run on a fresh controller by seeking to each recorded input time. */
export function replay(document,steps,trace){const c=new SceneController(document);for(const {t,step} of trace.inputs){c.seek(t);steps[step].run(c,observeCampfire(document,c.frame()));}return c;}

export const ofType=(trace,type)=>trace.events.filter(e=>e.type===type);
export const firstOf=(trace,type,after=-Infinity)=>trace.events.find(e=>e.type===type&&e.t>=after);
export function phaseTimes(share){return Object.fromEntries(share.phases.map(p=>[p.phase,p.t]));}
export function count(trace,type){return ofType(trace,type).length;}
export function activitiesOf(trace,id){return trace.activities.filter(a=>a[1]===id);}
export function activityAt(trace,id,t){let value='';for(const [time,actor,a] of trace.activities)if(actor===id&&time<=t+1e-9)value=a;return value;}
/** Deep comparison with a numeric tolerance (for runs at different cadences). */
export function near(a,b,eps=1e-6,path='$'){
 if(typeof a==='number'&&typeof b==='number'){if(!(Math.abs(a-b)<=eps||a===b))throw Error(`${path}: ${a} != ${b}`);return true;}
 if(a&&b&&typeof a==='object'&&typeof b==='object'){const keys=new Set([...Object.keys(a),...Object.keys(b)]);for(const k of keys)near(a[k],b[k],eps,path+'.'+k);return true;}
 if(a!==b)throw Error(`${path}: ${JSON.stringify(a)} != ${JSON.stringify(b)}`);return true;
}

// =====================================================================
// Scenarios shared by the tests and tools/capture-choreography.mjs.
// Actors are chosen from what the run shows, never by id.
// =====================================================================

const once=(at,run)=>({at,run});
export const forcedScenarios={
 share:{until:20,steps:[once(0,c=>trigger(c,'share'))]},
 'share-missed':{until:15,steps:[once(0,c=>trigger(c,'share-missed'))]},
 'share-help':{until:18,steps:[once(0,c=>trigger(c,'share-help'))]},
  // The walker stops 10 units farther out than its clips were baked for and the reach contacts are nearly off: the hands
 // end about 10 units apart, the contacts accept that, and the snack object's own transfer recheck (4 units) must refuse.
 'share-far':{until:18,document:d=>{for(const g of d.actorBehaviors)for(const st of Object.values(g.graph.states))for(const a of st.actions)if(a.id==='share-walk')a.target.standOff+=10;for(const c of d.contacts.filter(c=>c.id.startsWith('share-reach-')))Object.assign(c,{threshold:1000,weight:.001});},steps:[once(0,c=>trigger(c,'share'))]},
 // Interrupt whichever partner is actually walking, part-way along.
 'share-interrupted':{until:14,steps:[once(0,c=>trigger(c,'share')),{when:o=>!!o.share&&[o.share.giver,o.share.receiver].some(id=>o.actors[id].away>20),run:(c,o)=>retire(c,[o.share.giver,o.share.receiver].find(id=>o.actors[id].away>20))}]},
 // Douse the fire while the gift is being carried or offered.
 'share-doused':{until:16,steps:[once(0,c=>trigger(c,'share')),{when:o=>['carry','offer'].includes(o.share?.phase),run:douse}]},
 meteor:{until:6,steps:[once(0,c=>trigger(c,'meteor'))]},
 'meteor-unobserved':{until:6,steps:[once(0,c=>{for(const id of campers(c.document))retire(c,id);trigger(c,'meteor');})]},
 burn:{until:3,steps:[once(0,c=>trigger(c,'burn'))]},
 doze:{until:20,steps:[once(4,c=>trigger(c,'doze'))]},
 conversation:{until:18,steps:[once(0,c=>trigger(c,'conversation'))]},
 'fire-out':{until:30,steps:[once(0,douse)]},
 'fire-out-fast-recovery':{until:14,document:d=>{setRecoveryDelay(d,1,1);},steps:[once(0,douse)]},
 // Retire whoever volunteered, once they have visibly set off.
 'fire-relighter-retired':{until:12,document:d=>{setRecoveryDelay(d,1,1);},steps:[once(0,douse),{when:o=>o.fire?.phase==='approach'&&o.fire.actor&&o.actors[o.fire.actor].away>2,run:(c,o)=>retire(c,o.fire.actor)}]},
 // Douse again two seconds after the first helper is back on the seat.
 'fire-out-twice':{until:62,steps:[once(0,douse),{when:(o,trace)=>{const back=trace.fire.find(f=>f.t>0&&f.lit&&f.actor===null);return !!back&&o.time>=back.t+2;},run:douse}]},
 'food-throw':{until:6,steps:[once(0,c=>throwFood(c,{actor:campers(c.document)[0],x:390,y:160}))]},
 'face-shoo':{until:3,steps:[once(0,c=>shoo(c,{actor:campers(c.document)[1],x:480,y:200}))]}
};
export const naturalSeeds=[20260917,1,2,3,7,42];
export const NATURAL_DURATION=300;

const compact=trace=>({...trace,displacements:trace.displacements.map(d=>({...d,path:d.path.filter((_,i)=>i%2===0)}))});
export function scenarioDocument(name){const d=createCampfire();forcedScenarios[name].document?.(d);return d;}
export function runScenario(name,{document=scenarioDocument(name),steps=[],...options}={}){
 const s=forcedScenarios[name],all=[...s.steps,...steps],c=new SceneController(document);
 try{return {document,steps:all,trace:recordCampfire(c,{until:s.until,steps:all,...options})};}finally{c.dispose();}
}
/** Records an ad-hoc run on a fresh controller. */
export function runWith(document,{until,steps=[],...options}){const c=new SceneController(document);try{return {document,steps,trace:recordCampfire(c,{until,steps,...options})};}finally{c.dispose();}}
export function captureForced(name){return compact(runScenario(name).trace);}
/** Unprompted evening: coarse steps between shares keep long runs cheap; shares are observed per tick. */
export function captureNatural(seed,until=NATURAL_DURATION,{activities=false,coarse=MAX_STEP}={}){
 const d=setEnsembleSeed(createCampfire(),seed),c=new SceneController(d);
 try{
  const t=recordCampfire(c,{until,coarse,sampleEvery:1});
  // foodJump spans one step (<= MAX_STEP): ordinary cooking motion is ~1 unit there, a restarted clip >10.
  if(!activities)delete t.activities;delete t.inputs;return compact(t);
 }finally{c.dispose();}
}
export function summarize(trace,duration){
 const n=type=>trace.events.filter(e=>e.type===type).length,perMinute=v=>Math.round(v/duration*60*1000)/1000;
 return {duration,meteors:n('meteor'),conversations:n('conversation'),dozes:n('dozing')+n('doze'),stars:n('stars'),readies:n('ready'),burns:n('burn'),shares:n('share'),handoffs:n('handoff'),missed:n('share-failed'),tosses:n('toss'),fireRelights:n('fire-lit'),
  perMinute:{meteors:perMinute(n('meteor')),conversations:perMinute(n('conversation')),shares:perMinute(n('share'))},
  sharePairs:trace.shares.map(s=>s.giver+'/'+s.receiver),
  shareOutcomes:trace.shares.map(s=>s.phases.map(p=>p.phase).join('>')),
  maxTransferContact:Math.max(0,...trace.ownership.filter(o=>o.from&&o.to).map(o=>o.contact))};
}
