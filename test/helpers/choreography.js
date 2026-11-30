// Behavioural observation of the campfire and corner-shop choreography.
//
// Tests and tools/capture-choreography.mjs read choreography ONLY through this
// module. When the bespoke CampfireEnsemble is replaced by authored behavior
// graphs, update the adapter functions below (observeCampfire, sharingHands)
// so they read the same facts from the new frame shape; the invariants in the
// tests should not need to change.
import {spatialKinematics} from '../../src/spatial.js';
import {createCampfire} from '../../examples/campfire.js';
import {SceneController} from '../../src/scene.js';

export const TICK=.05;
const round=(v,n=3)=>Math.round(v*10**n)/10**n;
export const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);

export function members(document){return document.ensemble?.members||document.actors.filter(a=>/^camper-/.test(a.id)).map(a=>a.id);}
export function home(document,id){const t=document.actors.find(a=>a.id===id).transform;return {x:t.x,y:t.y};}
export const frameActor=(frame,id)=>frame.actors.find(a=>a.id===id);

/** Scene-space position of a joint, using the frame placement when the actor walked. */
export function jointPoint(document,frame,id,joint){
 const a=frameActor(frame,id),source=document.actors.find(v=>v.id===id),w=spatialKinematics(document.packs[source.pack],a.pose)[joint],t=a.placement||source.transform,r=(t.rotation||0)*Math.PI/180;
 return {x:t.x+t.scale*(w.x*Math.cos(r)-w.y*Math.sin(r)),y:t.y+t.scale*(w.x*Math.sin(r)+w.y*Math.cos(r))};
}

/** Normalised view of one frame. */
export function observeCampfire(document,frame){
 const e=frame.ensemble||{},s=e.share||null;
 return {
  time:frame.time,
  events:(e.events||[]).map(v=>({type:v.type,actors:[...v.actors],time:v.time,detail:v.detail||''})),
  fire:e.fire?{lit:e.fire.lit,phase:e.fire.phase,actor:e.fire.actor??null,available:e.fire.available,blocked:e.fire.blocked,heat:e.fire.heat}:null,
  share:s?{phase:s.phase,giver:s.giver,receiver:s.receiver,owner:s.owner??null,observer:s.observer??null,noticed:!!s.noticed,giverHand:s.giverHand,receiverHand:s.receiverHand,contact:s.contact??null}:null,
  behaviorState:frame.behavior?.state??null,
  actors:Object.fromEntries(members(document).map(id=>{const a=frameActor(frame,id),p=a.placement||document.actors.find(v=>v.id===id).transform;return [id,{activity:a.activity||'',placement:{x:p.x,y:p.y},away:distance(p,home(document,id)),food:a.pose['food.opacity']??0,heat:a.heat}];}))
 };
}

/** The two hands that must meet for a transfer: [giver hand, receiver hand]. */
export function sharingHands(document,frame,share){
 return [jointPoint(document,frame,share.giver,share.giverHand+'-hand'),jointPoint(document,frame,share.receiver,share.receiverHand+'-hand')];
}

/** Collects events from successive frames; frame event lists are a bounded recent window. */
export class EventLog {
 constructor(){this.seen=new Set();this.list=[];}
 add(events){for(const v of events){const key=JSON.stringify([v.type,v.actors,round(v.time,4),v.detail]);if(!this.seen.has(key)){this.seen.add(key);this.list.push(v);}}this.list.sort((a,b)=>a.time-b.time);return this;}
}

/**
 * Steps a controller and records a behavioural trace.
 * `script` maps a time (seconds, multiple of dt) to a function run before that step.
 */
export function recordCampfire(controller,{until,dt=TICK,script={},sampleEvery=.5}={}){
 const document=controller.document,ids=members(document),log=new EventLog(),trace={events:log.list,share:[],fire:[],ownership:[],displacements:[],activities:[],shares:[]};
 const open=new Map(),activity=new Map();let prevShare=null,prevFire=null,prevFrame=controller.frame(),current=null,lastSample=-Infinity;
 const keys=Object.keys(script).map(Number).sort((a,b)=>a-b);let k=0;
 const observe=frame=>{
  const o=observeCampfire(document,frame);log.add(o.events);const t=round(o.time);
  const shareKey=o.share?JSON.stringify([o.share.phase,o.share.owner,o.share.noticed]):null,prevKey=prevShare?JSON.stringify([prevShare.phase,prevShare.owner,prevShare.noticed]):null;
  if(o.share&&!prevShare){current={start:t,giver:o.share.giver,receiver:o.share.receiver,observer:o.share.observer,phases:[],foodJump:round(distance(jointPoint(document,prevFrame,o.share.giver,'food'),jointPoint(document,frame,o.share.giver,'food')))};trace.shares.push(current);}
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
  prevShare=o.share;prevFrame=frame;
 };
 observe(controller.frame());
 const steps=Math.round(until/dt);
 for(let i=0;i<steps;i++){
  const now=round(i*dt);while(k<keys.length&&keys[k]<=now+1e-9){script[keys[k]](controller);k++;observe(controller.frame());}
  observe(controller.step(dt));
 }
 for(const d of open.values())d.to=null; // still away when recording stopped
 trace.events=log.list.map(v=>({t:round(v.time),type:v.type,actors:v.actors,...(v.detail?{detail:v.detail}:{})}));
 return trace;
}

// ---------- trace queries used by the invariants ----------
export const ofType=(trace,type)=>trace.events.filter(e=>e.type===type);
export const firstOf=(trace,type,after=-Infinity)=>trace.events.find(e=>e.type===type&&e.t>=after);
export function phaseTimes(share){return Object.fromEntries(share.phases.map(p=>[p.phase,p.t]));}
export function count(trace,type){return ofType(trace,type).length;}
export function activitiesOf(trace,id){return trace.activities.filter(a=>a[1]===id);}
export function activityAt(trace,id,t){let value='';for(const [time,actor,a] of trace.activities)if(actor===id&&time<=t+1e-9)value=a;return value;}

// ---------- scenarios shared by the tests and tools/capture-choreography.mjs ----------
/** Authoring adapter: the scene graph's delay before an autonomous relight is attempted. */
export function setRecoveryDelay(document,min,max){document.behaviorGraph.edges.find(e=>e.id==='recover').after={min,max};return document;}
export function recoveryDelay(document){return document.behaviorGraph.edges.find(e=>e.id==='recover').after;}

export const forcedScenarios={
 share:{until:20,script:{0:c=>c.triggerEnsemble('share')}},
 'share-missed':{until:15,script:{0:c=>c.triggerEnsemble('share-missed')}},
 'share-help':{until:18,script:{0:c=>c.triggerEnsemble('share-help')}},
 'share-close':{until:14,document:d=>{Object.assign(d.actors.find(a=>a.id==='camper-3').transform,{x:565,y:d.actors.find(a=>a.id==='camper-1').transform.y});},script:{0:c=>c.triggerEnsemble('share')}},
 'share-interrupted':{until:12,script:{0:c=>c.triggerEnsemble('share'),6.1:c=>c.setInput('camper-3','action','wave')}},
 meteor:{until:6,script:{0:c=>c.triggerEnsemble('meteor')}},
 'meteor-unobserved':{until:6,script:{0:c=>{for(const id of c.document.ensemble.members)c.setInput(id,'action','wave');c.triggerEnsemble('meteor');}}},
 burn:{until:3,script:{0:c=>c.triggerEnsemble('burn')}},
 doze:{until:20,script:{4:c=>c.triggerEnsemble('doze')}},
 conversation:{until:18,script:{0:c=>c.triggerEnsemble('conversation')}},
 'fire-out':{until:40,script:{0:c=>c.dispatch('extinguish-fire')}},
 'fire-out-fast-recovery':{until:14,document:d=>{setRecoveryDelay(d,1,1);},script:{0:c=>c.dispatch('extinguish-fire')}},
 'fire-relighter-retired':{until:12,document:d=>{setRecoveryDelay(d,1,1);},script:{0:c=>c.dispatch('extinguish-fire'),2:c=>c.setInput(c.frame().ensemble.fire.actor,'action','wave')}},
 'fire-out-twice':{until:55,script:{0:c=>c.dispatch('extinguish-fire'),25:c=>c.dispatch('extinguish-fire')}},
 'food-throw':{until:6,script:{0:c=>c.dispatch('food-throw',{actor:'camper-0',x:390,y:160})}},
 'face-shoo':{until:3,script:{0:c=>c.dispatch('face-shoo',{actor:'camper-1',x:480,y:200})}}
};
export const naturalSeeds=[20260917,1,2,3,7,42];
export const NATURAL_DURATION=300;

const compact=trace=>({...trace,displacements:trace.displacements.map(d=>({...d,path:d.path.filter((_,i)=>i%2===0)}))});
export function scenarioDocument(name){const d=createCampfire();forcedScenarios[name].document?.(d);return d;}
export function captureForced(name){
 const s=forcedScenarios[name],d=scenarioDocument(name);const c=new SceneController(d);
 try{return compact(recordCampfire(c,{until:s.until,script:s.script}));}finally{c.dispose();}
}
export function captureNatural(seed,until=NATURAL_DURATION,{activities=false}={}){
 const d=createCampfire();d.ensemble.seed=seed;const c=new SceneController(d);
 try{const t=recordCampfire(c,{until,sampleEvery:1});if(!activities)delete t.activities;return compact(t);}finally{c.dispose();}
}
export function summarize(trace,duration){
 const n=type=>trace.events.filter(e=>e.type===type).length,perMinute=v=>Math.round(v/duration*60*1000)/1000;
 return {duration,meteors:n('meteor'),conversations:n('conversation'),dozes:n('dozing')+n('doze'),stars:n('stars'),readies:n('ready'),burns:n('burn'),shares:n('share'),handoffs:n('handoff'),missed:n('share-failed'),tosses:n('toss'),fireRelights:n('fire-lit'),
  perMinute:{meteors:perMinute(n('meteor')),conversations:perMinute(n('conversation')),shares:perMinute(n('share'))},
  sharePairs:trace.shares.map(s=>s.giver+'/'+s.receiver),
  shareOutcomes:trace.shares.map(s=>s.phases.map(p=>p.phase).join('>')),
  maxTransferContact:Math.max(0,...trace.ownership.filter(o=>o.from&&o.to).map(o=>o.contact))};
}

