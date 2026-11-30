import {CommandBehaviorRuntime} from './graph-extensions.js';
import {assertKernelDocument} from './kernel-validation.js';
import {roleRef} from './kernel-refs.js';
const sceneGraph=c=>c.graph||c.behaviors,clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
/** Route a derived outcome once into the scene graph, the owning actor graph and host listeners. */
// Both graphs only enqueue, so neither can react before the other has received the event.
export function routeGraphEvent(controller,event,payload,meta){controller.emit({type:event,...payload});if(payload.actor)controller.actorBehaviors?.enqueue(event,payload,meta);sceneGraph(controller)?.dispatch(event,payload,meta);}
/** Controller-side state for graph commands: roles and broadcasts (via graph extensions),
 * gaze, locomotion, switchable contacts and speech. Every field is plain data captured by
 * checkpoints and saves. Commands carry a runtime generation; completions of replaced
 * commands are dropped before a graph handles them. */
export class BehaviorKernel {
 constructor(controller,{gazeFactory,locomotionFactory}={}){const d=assertKernelDocument(controller.document);this.controller=controller;this.document=d;
  for(const [needed,provider,name] of [[d.gaze?.length,gazeFactory,'gaze'],[d.locomotion?.length,locomotionFactory,'locomotion']])if(needed&&!provider)throw Error('Missing illustration provider: '+name+'.');
  this.Runtime=CommandBehaviorRuntime;this.gaze=d.gaze?.length?new gazeFactory(d):null;this.locomotion=d.locomotion?.length?new locomotionFactory(d):null;this.reset();}
 reset(){this.starting=true;this.clock=0;this.serial=0;this.latest={};this.speech={};this.contacts=Object.fromEntries((this.document.contacts||[]).filter(c=>c.gate==='graph').map(c=>[c.id,{enabled:c.enabled,at:0,release:null,target:null,status:c.enabled?'pending':'off',id:null,gen:0}]));this.gaze?.reset();this.locomotion?.reset();}
 // Services for BehaviorRuntime hosts. Scene outcomes notify the owning actor scope; actor outcomes notify the scene.
 host(scoped){const c=this.controller;return {Runtime:CommandBehaviorRuntime,
  available(actor){const a=c.actors.find(a=>a.actor.id===actor);return !!a&&!a.sleeping&&!a.preview&&!a.physics&&!a.recovery&&(a.behavior?.mode||'animated')==='animated';},
  variable:(actor,name)=>c.actorBehaviors?.scopes.find(s=>s.spec.actor===actor)?.runtime.variables[name],
  // Numeric and boolean actor inputs; anything else (or an undeclared input) reads as missing.
  input(actor,name){const a=c.actors.find(a=>a.actor.id===actor),v=a?.pack.inputs?.[name]?a.runtime.inputs[name]:undefined;return typeof v==='number'||typeof v==='boolean'?v:undefined;},
  // An actor graph performs a scene activity recipe; the scene graph owns, plays and completes it.
  // The pose on screen (without gaze or contacts), for activity transitions that start from rest.
  displayed:actor=>this.probe().actors.find(f=>f.id===actor)?.pose,
  perform(activity,payload){const g=sceneGraph(c);return !!g?.activities&&g.activities.start(activity,g.time,payload);},
  scopes:()=>c.actorBehaviors?.scopes.map(s=>s.spec.actor)||[],
  starting:()=>this.starting,
  reduced:()=>!!c.reducedMotion,
  deliver:(actor,event,payload)=>c.actorBehaviors?.enqueue(event,payload),
  role:name=>sceneGraph(c)?.roles?.[name]??null,
  continued:id=>this.continued(id),
  // A walker leaves a finished activity facing where the activity left it.
  finished:(actor,pose)=>this.locomotion?.hold(actor,pose),
  notify(event,payload){c.emit({type:event,...payload});if(scoped)sceneGraph(c)?.dispatch(event,payload);else if(payload.actor)c.actorBehaviors?.enqueue(event,payload);}};}
 /** Reduced motion has no running clock, so one input settles forward through every scope it reaches:
  * deliveries, scoped performs, their completions and satisfied or failed contacts run in zero-time rounds
  * until nothing is waiting except named timers. A graph that keeps feeding itself stops at 32 rounds and
  * reports `behavior.settle-limit` to host listeners. */
 // `round` runs one zero-time pass: actor graphs, then the scene graph.
 settle(round){const c=this.controller;if(!c.reducedMotion)return;
  for(let i=0;;i++){if(i&&!this.waiting())return;if(i===32){c.emit({type:'behavior.settle-limit',rounds:i,waiting:this.waiting()});return;}round();this.contactCheck();}}
 // Work a zero-time round would consume: queued events, deliveries, active performs and unchecked contacts.
 waiting(){const c=this.controller,g=sceneGraph(c);return this.pending().length+(g?.queue.length||0)+(g?.deliveries?.length||0)+[...(g?.activities?.actions.values()||[])].filter(a=>a.active).length+(c.actorBehaviors?.scopes||[]).reduce((n,s)=>n+s.runtime.queue.length+(s.runtime.deliveries?.length||0),0);}
 disabled(){return new Set(this.controller.actors.filter(a=>a.preview||a.sleeping).map(a=>a.actor.id));}
 busy(actor){return !!(this.gaze?.busy(actor)||this.locomotion?.busy(actor)||this.speech[actor]);}
 // Run initial-state actions once the scene graph and every actor graph exist (scene graph first).
 start(){this.starting=false;const c=this.controller;sceneGraph(c)?.begin?.();for(const s of c.actorBehaviors?.scopes||[]){s.runtime.begin?.();c.actorBehaviors.output(s);}}
 // A completion is stale when a newer command on its channel was issued before it was routed.
 stale(channel,payload,gen){return this.latest[channel+':'+(channel==='contact'?payload.contact:payload.actor)]!==gen;}
 // A frame without gaze, contacts, pointers or pose bindings: the base for look goals and walks.
 probe(){this.probing=true;try{const f=this.controller.frame(),objects=this.controller.objects;return f.objects||!objects?f:objects.apply(f);}finally{this.probing=false;}}
 route(events,channel){for(const {type,gen,id,...rest} of events){const payload=Object.fromEntries(Object.entries({...rest,id}).filter(([,v])=>v!=null)),meta=channel&&type!=='actor.command.cancelled'?{gen,channel}:undefined;if(meta&&this.stale(channel,payload,gen))continue;routeGraphEvent(this.controller,type,payload,meta);}}
 target(t){return t.type==='anchor'?{...this.document.anchors[t.name]}:t;}
 objectOutcome(action,ok){routeGraphEvent(this.controller,ok?'actor.action.completed':'actor.command.failed',{...(action.command.actor?{actor:action.command.actor}:{}),object:action.command.object,id:action.id,...(ok?{}:{reason:'object-command'})});}
 action(a){const c=this.controller,gen=++this.serial,time=this.clock,rig=a.type==='lookAt'?this.gaze?.entries:['moveTo','cancelMotion'].includes(a.type)?this.locomotion?.entries:null;
  // `$actor` may resolve to an actor without the rig this command needs: take the failure branch.
  if(rig!==null&&!rig?.has(a.actor)){this.route([{type:'actor.command.failed',actor:a.actor,id:a.id,reason:'unsupported-actor'}]);return;}
  if(a.type==='lookAt'){this.latest['look:'+a.actor]=gen;const old=this.gaze.command(a.actor,{...a,target:this.target(a.target)},time,gen);if(old)this.route([{type:'actor.command.cancelled',actor:a.actor,...old}]);if(c.reducedMotion)this.route(this.gaze.tick(0,time,()=>this.probe(),true,this.disabled()),'look');}
  else if(a.type==='moveTo'){this.latest['move:'+a.actor]=gen;this.route(this.locomotion.command(a.actor,a,this.probe(),time,gen,c.reducedMotion),'move');}
  else if(a.type==='cancelMotion'){this.latest['move:'+a.actor]=gen;this.route(this.locomotion.cancel(a.actor));}
  // Cancelling a running perform reaches the scene graph, the owning actor graph and host listeners, with the perform's
  // id (activities carry no kernel generation, so it is never dropped as stale). Releasing a held pose whose perform
  // already completed cancels nothing.
  else if(a.type==='cancelActivity'){const g=sceneGraph(c),run=g?.activities?.actions.get(a.actor);if(run){this.locomotion?.hold(a.actor,g.actionPose(a.actor)?.pose);g.cancelActivity(a.actor);if(run.active)this.route([{type:'actor.command.cancelled',actor:a.actor,id:run.payload?.id,reason:'cancelActivity'}]);}}
  else if(a.type==='contact'){const s=this.contacts[a.contact];this.latest['contact:'+a.contact]=gen;if(a.enabled)Object.assign(s,{enabled:true,at:time,release:null,target:a.target?this.target(a.target):null,status:'pending',id:a.id??null,gen});else if(s.enabled){const spec=this.document.contacts.find(v=>v.id===a.contact);Object.assign(s,{enabled:false,release:time,from:spec.fadeIn>0?clamp((time-s.at-spec.start)/spec.fadeIn,0,1):1,status:'off'});}}
  else if(a.type==='say'){const old=this.speech[a.actor];if(old)this.route([{type:'actor.command.cancelled',actor:a.actor,id:old.id}]);if(a.awaitAck)this.speech[a.actor]={id:a.id,text:a.text};else delete this.speech[a.actor];c.emit({type:'actor.speech.requested',actor:a.actor,id:a.id,text:a.text,awaitAck:!!a.awaitAck});}
 }
 // Host acknowledgement, logged by the controller as an ordinary dispatch.
 continued(id){for(const [actor,s] of Object.entries(this.speech))if(s.id===id)delete this.speech[actor];}
 /** Per-contact overrides for the contact solver: resolved role endpoints, graph switching and release fades. */
 contactActivations(time=this.clock){const out={},roles=sceneGraph(this.controller)?.roles||{},ref=v=>{const m=typeof v==='string'&&roleRef.exec(v);return m?roles[m[1]]??null:v;};
  for(const c of this.document.contacts||[]){const s=this.contacts[c.id];if(!s&&!roleRef.test(c.actor)&&!roleRef.test(c.target?.actor))continue;const t=s?.target||c.target,actor=ref(c.actor),other=t.actor===undefined?undefined:ref(t.actor),reduced=this.controller.reducedMotion,weight=!s||s.enabled?1:!reduced&&s.release!==null&&c.fadeOut>0?(s.from??1)*clamp(1-(time-s.release)/c.fadeOut,0,1):0;
   out[c.id]={actor,target:other===undefined?t:{...t,actor:other},enabled:(s?weight>0:c.enabled)&&actor!==null&&other!==null,weight,...(s?{elapsed:reduced?Math.max(time-s.at,c.start+(c.fadeIn||0)):time-s.at}:{})};}
  return out;}
 tick(dt){const c=this.controller,reduced=c.reducedMotion,disabled=this.disabled(),time=this.clock+=dt;let probe;const frame=()=>probe??=this.probe();
  if(this.locomotion){this.route(this.locomotion.tick(dt,time,frame,reduced,disabled),'move');probe=undefined;}
  if(this.gaze)this.route(this.gaze.tick(dt,time,frame,reduced,disabled),'look');
  this.contactCheck();}
 pending(){return Object.entries(this.contacts).filter(([,s])=>s.enabled&&s.status==='pending');}
 // Reduced motion has no running clock: an activation is already faded in, and one that is not satisfied fails at once.
 contactCheck(){const c=this.controller,reduced=c.reducedMotion,time=this.clock,pending=this.pending();if(!pending.length)return;const results=c.frame().contacts||[],activations=this.contactActivations();
  for(const [contact,s] of pending){const spec=this.document.contacts.find(v=>v.id===contact),r=results.find(r=>r.id===contact),base={actor:activations[contact].actor,contact,id:s.id,gen:s.gen};
   if(r?.active&&r.error!==null&&r.error<=(spec.threshold??3)){s.status='done';this.route([{...base,type:spec.onSatisfied||'contact.satisfied',error:r.error}],'contact');}
   else if(reduced||time-s.at+1e-9>=(spec.timeout??1)+spec.start+(spec.fadeIn||0)){s.status='failed';this.route([{...base,type:'actor.command.failed',reason:!activations[contact].enabled?'unbound-role':r?.reason==='target-unavailable'?'lost-target':'unreachable'}],'contact');}
  }
 }
 apply(frame){const disabled=this.disabled(),g=sceneGraph(this.controller),performing=new Set(g?.activities?[...g.activities.actions.keys()]:[]);let f=this.locomotion?this.locomotion.apply(frame,disabled,performing):frame;if(this.gaze&&!this.probing)f=this.gaze.apply(f,disabled);const speech=Object.entries(this.speech);return speech.length?{...f,speech:speech.map(([actor,s])=>({actor,...s}))}:f;}
 capture(){return structuredClone({clock:this.clock,serial:this.serial,latest:this.latest,speech:this.speech,contacts:this.contacts,gaze:this.gaze?.state??null,locomotion:this.locomotion?.state??null});}
 restore(state){const s=structuredClone(state);this.starting=false;this.clock=s.clock??0;this.serial=s.serial;this.latest=s.latest;this.speech=s.speech;this.contacts=s.contacts;if(this.gaze)this.gaze.state=s.gaze;if(this.locomotion)this.locomotion.state=s.locomotion;}
}
