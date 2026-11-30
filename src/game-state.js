import {validBehaviorInput,validateBehaviorVariable,validateBehaviorEvent} from './behaviors.js';
import {behaviorConfig} from './behavior-config.js';
import {validTarget} from './kernel-targets.js';

const record=v=>v!==null&&typeof v==='object'&&!Array.isArray(v)&&(Object.getPrototypeOf(v)===Object.prototype||Object.getPrototypeOf(v)===null);
const fields=(v,keys)=>record(v)&&Object.keys(v).every(k=>keys.includes(k));
const finite=(v,min=-1000000,max=1000000)=>Number.isFinite(v)&&v>=min&&v<=max;
const check=(ok,message)=>{if(!ok)throw new Error('Invalid game snapshot: '+message);};
const sameKeys=(a,b)=>record(a)&&Object.keys(a).length===Object.keys(b).length&&Object.keys(b).every(k=>Object.hasOwn(a,k));
const copy=v=>structuredClone(v);
const rootOf=pack=>pack.physics?.root??pack.joints.find(j=>!j.parent)?.id;

// A compatibility stamp, not a security signature. Sorting makes JSON round trips
// independent of object insertion order. Changed scene content requires migration.
export function gameSceneSignature(document){
 const canonical=v=>Array.isArray(v)?'['+v.map(canonical).join(',')+']':record(v)?'{'+Object.keys(v).filter(k=>v[k]!==undefined).sort().map(k=>JSON.stringify(k)+':'+canonical(v[k])).join(',')+'}':JSON.stringify(v);
 const text=canonical(document);let a=2166136261,b=0x9e3779b9;
 for(let i=0;i<text.length;i++){a=Math.imul(a^text.charCodeAt(i),16777619);b=Math.imul(b^text.charCodeAt(i),2246822519);}
 return `pc1-${(a>>>0).toString(16)}-${(b>>>0).toString(16)}-${text.length}`;
}

function supported(document){
 check(!document.ensemble&&!document.fluid&&!document.objectGames?.length,'specialized ensembles, fluids and prop games do not support semantic saves yet.');
}
function graphState(runtime){
 if(!runtime)return null;
 return {state:runtime.state,variables:copy(runtime.variables),age:Math.max(0,runtime.time-runtime.enteredAt),rng:runtime.rng>>>0,payload:copy(runtime.payload),deadlines:Object.fromEntries([...runtime.deadlines].map(([id,time])=>[id,Math.max(0,time-runtime.time)])),emitters:copy(runtime.emitterOverrides),...heldState(runtime),...(runtime.roles?{roles:copy(runtime.roles)}:{}),...(runtime.deliveries?{reservations:copy(runtime.reservations),deliveries:runtime.deliveries.map(({due,...d})=>({...d,remaining:Math.max(0,due/1e6-runtime.time)})),timers:runtime.timers.map(({due,...t})=>({...t,remaining:Math.max(0,due/1e6-runtime.time)})),serial:runtime.serial}:{})};
}
// Held recipes that already completed keep their final pose until the next perform or cancelActivity, so a save
// records them (running performs are not resumable; see restoreGraph).
function heldState(runtime){const held=[...(runtime.activities?.actions||[])].filter(([,a])=>!a.active&&a.recipe.hold);return held.length?{held:Object.fromEntries(held.map(([actor,a])=>[actor,{activity:a.activity,variant:a.variant.id,success:a.success}]))}:{};}
function validateHeld(graph,held){if(held===undefined)return;check(record(held)&&Object.entries(held).every(([actor,h])=>{const r=record(graph.activities)&&Object.hasOwn(graph.activities,h?.activity)?graph.activities[h.activity]:null;return fields(h,['activity','variant','success'])&&!!r&&r.hold===true&&r.actor===actor&&typeof h.success==='boolean'&&[...(r.variants||[]),...(r.failureVariants||[])].some(v=>v.id===h.variant);}),'invalid held activities.');}
function restoreHeld(runtime,held){const v=runtime.activities;if(!v)return;for(const [actor,h] of Object.entries(held||{})){const recipe=v.recipes[h.activity],variant=[...recipe.variants,...(recipe.failureVariants||[])].find(x=>x.id===h.variant),pack=v.document.packs[v.document.actors.find(a=>a.id===actor).pack],clip=pack.clips[variant.clip],start=variant.start??0,end=variant.end??clip.duration;
 v.actions.set(actor,{recipe,activity:h.activity,variant,pack,compiled:v.packs.get(pack),clip,speed:variant.speed.min,offsets:{},start,end,startedAt:runtime.time,elapsed:end-start,transition:null,success:h.success,active:false,payload:{actor}});}}
function validateGraph(document,graph,state){
 if(!graph){check(state===null,'unexpected behavior state.');return;}
 check(fields(state,['state','variables','age','rng','payload','deadlines','emitters','roles','reservations','deliveries','timers','serial','held'])&&Object.hasOwn(graph.states,state.state),'unknown behavior state.');validateHeld(graph,state.held);
 validateGraphMemory(document,graph,state);
 check(sameKeys(state.variables,graph.variables),'behavior variables differ.');
 for(const [name,value] of Object.entries(state.variables)){validateBehaviorVariable(graph,name,value);const bounds=graph.variableBounds?.[name];check(!bounds||finite(value,bounds.min,bounds.max),'behavior variable outside authored bounds.');}
 check(finite(state.age,0,1e9)&&Number.isInteger(state.rng)&&finite(state.rng,0,4294967295),'invalid behavior clock or random seed.');
 validateBehaviorEvent(document,'restore',state.payload);
 const timed=Object.fromEntries(graph.edges.filter(e=>(e.from===state.state||e.from==='*')&&e.after).map(e=>[e.id,e]));
 check(sameKeys(state.deadlines,timed)&&Object.values(state.deadlines).every(v=>finite(v,0,86400)),'invalid behavior timers.');
 check(record(state.emitters)&&Object.entries(state.emitters).every(([id,v])=>document.emitters?.some(e=>e.id===id)&&fields(v,['enabled'])&&typeof v.enabled==='boolean'),'unknown emitter override.');
}
function restoreGraph(runtime,state,time){
 if(!runtime)return;
 runtime.state=state.state;runtime.variables=copy(state.variables);runtime.time=time;runtime.enteredAt=time-state.age;runtime.rng=state.rng;runtime.payload=copy(state.payload);
 runtime.deadlines=new Map(Object.entries(state.deadlines).map(([id,remaining])=>[id,time+remaining]));runtime.emitterOverrides=copy(state.emitters);
 // Never re-enter a state or replay handlers/rewards during loading. Host calls,
 // running graph activities and queued events are deliberately not resumable promises (held final poses are restored).
 runtime.queue=[];runtime.activities.actions.clear();restoreHeld(runtime,state.held);runtime.transitions=0;runtime.droppedEvents=0;
 if(runtime.roles)runtime.roles=state.roles?copy(state.roles):Object.fromEntries(Object.entries(runtime.graph.roles).map(([k,r])=>[k,r.initial??null]));
 if(runtime.deliveries){runtime.reservations=copy(state.reservations||[]);runtime.deliveries=(state.deliveries||[]).map(({remaining,...d})=>({...copy(d),due:Math.round((time+remaining)*1e6)}));runtime.timers=(state.timers||[]).map(({remaining,...t})=>({...copy(t),due:Math.round((time+remaining)*1e6)}));runtime.serial=state.serial||0;
  // Restored queues keep the runtime's (due, serial) order whatever order the save lists them in.
  for(const list of [runtime.deliveries,runtime.timers])list.sort((x,y)=>x.due-y.due||x.serial-y.serial);}
}
const actorIds=document=>new Set(document.actors.map(a=>a.id)),eventName=/^[a-zA-Z][a-zA-Z0-9_.-]{0,63}$/,idName=/^[a-zA-Z][a-zA-Z0-9_-]{0,63}$/;
// Roles, reservations and pending broadcast deliveries (relative to the save time).
function validateGraphMemory(document,graph,state){
 const ids=actorIds(document),roles=graph.roles||{};
 if(state.roles!==undefined)check(graph.roles&&sameKeys(state.roles,roles)&&Object.entries(state.roles).every(([k,v])=>v===null||ids.has(v)&&(!roles[k].candidates||roles[k].candidates.includes(v))),'invalid role holders.');
 if(state.reservations!==undefined)check(Array.isArray(state.reservations)&&state.reservations.length<=16&&state.reservations.every(r=>fields(r,['id','roles','actors'])&&idName.test(r.id)&&Array.isArray(r.roles)&&Array.isArray(r.actors)&&r.roles.length===r.actors.length&&r.roles.length<=4&&r.roles.every(k=>Object.hasOwn(roles,k))&&r.actors.every(a=>ids.has(a))),'invalid reservations.');
 if(state.deliveries!==undefined)check(Array.isArray(state.deliveries)&&state.deliveries.length<=64&&state.deliveries.every(d=>fields(d,['remaining','serial','actor','event','id'])&&finite(d.remaining,0,86400)&&Number.isInteger(d.serial)&&d.serial>=0&&(document.actorBehaviors||[]).some(s=>s.actor===d.actor)&&eventName.test(d.event)&&(d.id===undefined||idName.test(d.id))),'invalid broadcast deliveries.');
 if(state.timers!==undefined)check(Array.isArray(state.timers)&&state.timers.length<=16&&state.timers.every(t=>fields(t,['remaining','serial','id','event'])&&finite(t.remaining,0,86400)&&Number.isInteger(t.serial)&&t.serial>=0&&idName.test(t.id)&&eventName.test(t.event))&&new Set(state.timers.map(t=>t.id)).size===state.timers.length,'invalid graph timers.');
 if(state.serial!==undefined)check(Number.isInteger(state.serial)&&finite(state.serial,0,1e9),'invalid broadcast serial.');
}
const vec=v=>Array.isArray(v)&&v.length===3&&v.every(n=>finite(n,-1e6,1e6)),point=v=>fields(v,['x','y'])&&finite(v.x)&&finite(v.y),target=(document,t,types)=>t===null||validTarget(document,t,{},types)&&!/^\$/.test(t.actor??'');
// Gaze springs, walks, contact activations and pending speech. Times are scene times.
function validateKernel(document,k){
 const ids=actorIds(document),gen=v=>Number.isInteger(v)&&v>=0&&v<=1e9,optId=v=>v===null||typeof v==='string'&&idName.test(v),graphContacts=(document.contacts||[]).filter(c=>c.gate==='graph');
 check(fields(k,['clock','serial','latest','speech','contacts','gaze','locomotion'])&&(k.clock===undefined||finite(k.clock,0,1e9))&&gen(k.serial)&&record(k.latest)&&Object.values(k.latest).every(gen),'invalid command kernel.');
 check(record(k.speech)&&Object.entries(k.speech).every(([a,v])=>ids.has(a)&&fields(v,['id','text'])&&idName.test(v.id)&&typeof v.text==='string'&&v.text.length>0&&v.text.length<=280&&!/[<>\u0000-\u001f\u007f]/.test(v.text)),'invalid pending speech.');
 check(record(k.contacts)&&sameKeys(k.contacts,Object.fromEntries(graphContacts.map(c=>[c.id,1])))&&Object.values(k.contacts).every(c=>fields(c,['enabled','at','release','target','status','id','gen','from'])&&(c.from===undefined||finite(c.from,0,1))&&typeof c.enabled==='boolean'&&finite(c.at,0,1e9)&&(c.release===null||finite(c.release,0,1e9))&&target(document,c.target,['point','joint','prop','object'])&&['pending','done','failed','off'].includes(c.status)&&optId(c.id)&&gen(c.gen)),'invalid contact activations.');
 check(!!document.gaze?.length===(k.gaze!==null)&&(k.gaze===null||record(k.gaze)&&Object.entries(k.gaze).every(([a,g])=>document.gaze.some(e=>e.actor===a)&&fields(g,['target','id','gen','until','weight','x','v'])&&target(document,g.target,['point','actor','joint','prop','object'])&&optId(g.id)&&gen(g.gen)&&(g.until===null||finite(g.until,0,1e9))&&finite(g.weight,0,1)&&vec(g.x)&&vec(g.v))),'invalid gaze state.');
 const walk=(a,w)=>fields(w,['id','gen','target','stop','speed','timeout','start','v','clip','retargets','path','seg','pos','length','traveled','reason','heading','keep'])&&(w.keep===undefined||w.keep===1)&&(w.heading===undefined||finite(w.heading,-360,360))&&optId(w.id)&&gen(w.gen)&&target(document,w.target,['point','home','anchor','actor','prop','object'])&&w.target!==null&&finite(w.stop,0,500)&&finite(w.speed,1,1000)&&(w.timeout===null||finite(w.timeout,.1,600))&&finite(w.start,0,1e9)&&finite(w.v,0,1000)&&finite(w.clip,0,1e9)&&Number.isInteger(w.retargets)&&w.retargets>=0&&w.retargets<=3&&Array.isArray(w.path)&&w.path.length>=2&&w.path.length<=18&&w.path.every(point)&&Number.isInteger(w.seg)&&w.seg>=1&&w.seg<=w.path.length&&point(w.pos)&&finite(w.length,0,1e6)&&finite(w.traveled,0,w.length+1e-6);
 check(!!document.locomotion?.length===(k.locomotion!==null)&&(k.locomotion===null||fields(k.locomotion,['offsets','walks','away'])&&(k.locomotion.away===undefined||record(k.locomotion.away)&&Object.entries(k.locomotion.away).every(([a,s])=>document.locomotion.some(e=>e.actor===a)&&fields(s,['weight','yaw','rest','goal'])&&finite(s.weight,0,1)&&[s.yaw,s.rest??null,s.goal??null].every(v=>v===null||finite(v,-360,360))))&&record(k.locomotion.offsets)&&Object.entries(k.locomotion.offsets).every(([a,o])=>document.locomotion.some(e=>e.actor===a)&&point(o))&&record(k.locomotion.walks)&&Object.entries(k.locomotion.walks).every(([a,w])=>document.locomotion.some(e=>e.actor===a)&&walk(a,w))),'invalid locomotion state.');
}

/** JSON-safe semantic save. Transient performances/velocities are not captured. */
export function captureGameState(controller){
 supported(controller.document);
 check(controller.actors.every(a=>(a.behavior.mode||'animated')==='animated'&&!a.physics&&!a.preview&&!a.recovery),'save requires animated actors without physical recovery or preview.');
 controller.frame();
 const state={format:'posecraft-game-state',version:1,scene:gameSceneSignature(controller.document),time:controller.time,
  actors:controller.actors.map(a=>{const root=rootOf(a.pack),position=controller.gamePerformance?.ground.get(a.actor.id);return {id:a.actor.id,sleeping:!!a.sleeping,inputs:copy(a.runtime.inputs),state:a.runtime.layers[0].state,clipTime:a.runtime.layers[0].time,root,position:position?{x:position[root+'.x']??0,y:position[root+'.y']??0}:null};}),
  behavior:graphState(controller.graph||controller.behaviors),...(controller.kernel?{kernel:controller.kernel.capture()}:{}),actorBehaviors:(controller.actorBehaviors?.scopes||[]).map(({spec,runtime})=>({id:spec.id,state:graphState(runtime)})),
  objects:(controller.objects?.bodies||[]).map(b=>({id:b.id,x:b.x,y:b.y,rotation:b.rotation,enabled:b.enabled,owner:copy(b.owner)}))};
 return validateGameState(controller.document,state);
}

/** All validation precedes mutation, including references and authored bounds. */
export function validateGameState(document,input){
 supported(document);
 check(fields(input,['format','version','scene','time','actors','behavior','actorBehaviors','objects','kernel'])&&input.format==='posecraft-game-state'&&input.version===1,'unsupported format/version.');
 if(input.kernel!==undefined)validateKernel(document,input.kernel);
 check(input.scene===gameSceneSignature(document),'scene content differs; migrate the save explicitly.');
 check(finite(input.time,0,1e9),'invalid scene clock.');
 check(Array.isArray(input.actors)&&input.actors.length===document.actors.length,'actor layout differs.');
 const seen=new Set();
 for(const a of input.actors){const actor=document.actors.find(v=>v.id===a?.id),pack=document.packs[actor?.pack];check(fields(a,['id','sleeping','inputs','state','clipTime','root','position'])&&actor&&!seen.has(a.id),'unknown or duplicate actor.');seen.add(a.id);check(typeof a.sleeping==='boolean','invalid sleep state.');
  check(sameKeys(a.inputs,pack.inputs)&&Object.entries(a.inputs).every(([name,value])=>validBehaviorInput(document,a.id,name,value)),'invalid actor inputs.');
  check(Object.hasOwn(pack.states,a.state)&&finite(a.clipTime,0,1e9),'invalid animation state or clock.');
  check(a.root===rootOf(pack)&&(a.position===null||fields(a.position,['x','y'])&&finite(a.position.x)&&finite(a.position.y)),'invalid actor position.');
 }
 validateGraph(document,document.presentation==='sequence'?null:document.behaviorGraph,input.behavior);
 const scopes=document.presentation==='sequence'?[]:document.actorBehaviors||[];
 check(Array.isArray(input.actorBehaviors)&&input.actorBehaviors.length===scopes.length,'actor behavior layout differs.');seen.clear();
 for(const entry of input.actorBehaviors){const spec=scopes.find(s=>s.id===entry?.id);check(fields(entry,['id','state'])&&spec&&!seen.has(entry.id),'unknown or duplicate actor behavior.');seen.add(entry.id);validateGraph(document,spec.graph,entry.state);}
 check(Array.isArray(input.objects)&&input.objects.length===(document.objects?.length||0),'object layout differs.');seen.clear();
 for(const entry of input.objects){const spec=document.objects.find(s=>s.id===entry?.id);check(fields(entry,['id','x','y','rotation','enabled','owner'])&&spec&&!seen.has(entry.id),'unknown or duplicate object.');seen.add(entry.id);
  check(finite(entry.x)&&finite(entry.y)&&finite(entry.rotation)&&typeof entry.enabled==='boolean','invalid object transform or enabled state.');
  if(entry.owner!==null){const o=entry.owner,actor=document.actors.find(a=>a.id===o?.actor),pack=document.packs[actor?.pack];check(fields(o,['actor','joint','offsetX','offsetY','breakDistance'])&&spec.mass>0&&entry.enabled&&pack?.joints.some(j=>j.id===o.joint)&&!input.actors.find(a=>a.id===o.actor)?.sleeping,'invalid object owner.');for(const k of ['offsetX','offsetY','breakDistance'])if(o[k]!==undefined)check(finite(o[k],k==='breakDistance'?1:-2000,k==='breakDistance'?500:2000),'invalid grip offset.');}
 }
 return copy(input);
}

export function restoreGameState(controller,input){
 const state=validateGameState(controller.document,input);
 // Controllers without sleep support (IllustrationController) cannot resume sleeping actors.
 check(!!controller.setActorSleeping||state.actors.every(a=>!a.sleeping),'this controller cannot restore sleeping actors.');
 const performance=controller.gamePerformance;performance?.cancelAll('Scene restored.');performance?.held.clear();performance?.ground.clear();
 controller.time=state.time;controller.accumulator=0;controller.motion={ax:0,ay:0};controller.baseline=null;controller.log=[];controller.checkpoints.clear();controller.pointers?.reset();
 for(const saved of state.actors){const a=controller.actors.find(a=>a.actor.id===saved.id);a.sleeping=false;a.sleepFrame=null;a.physics=null;a.recovery=null;a.preview=null;a.quiet=0;a.spring={x:0,y:0,vx:0,vy:0};a.response={state:'calm',until:0};a.behavior=behaviorConfig({...a.actor.behavior,mode:'animated'});
  a.runtime.inputs=copy(saved.inputs);a.runtime.time=state.time;Object.assign(a.runtime.layers[0],{state:saved.state,time:saved.clipTime,transition:null});a.expression={emotion:controller.face?.(a)??a.runtime.inputs.emotion,from:null,elapsed:0};a.runtime.frame=a.runtime.evaluate();
  if(saved.position)performance?.ground.set(saved.id,{[saved.root+'.x']:saved.position.x,[saved.root+'.y']:saved.position.y});
 }
 restoreGraph(controller.graph||controller.behaviors,state.behavior,state.time);controller.kernel?.reset();if(state.kernel)controller.kernel?.restore(state.kernel);
 for(const saved of state.actorBehaviors)restoreGraph(controller.actorBehaviors.scopes.find(s=>s.spec.id===saved.id).runtime,saved.state,state.time);
 if(controller.objects){controller.objects.reset();controller.objects.time=state.time;for(const saved of state.objects){const b=controller.objects.bodies.find(b=>b.id===saved.id);Object.assign(b,copy(saved),{previousX:saved.x,previousY:saved.y,vx:0,vy:0});}}
 const frame=controller.frame();for(const saved of state.actors)if(saved.sleeping){const a=controller.actors.find(a=>a.actor.id===saved.id);a.sleeping=true;a.sleepFrame=copy(frame.actors.find(f=>f.id===saved.id));}
 return controller.frame();
}
