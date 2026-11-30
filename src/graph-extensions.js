import {BehaviorRuntime} from './behaviors.js';
import {validateObjectCommand} from './scene-objects.js';
import {roleRef} from './kernel-refs.js';
import {kernelActions} from './kernel-validation.js';
const compare={eq:(a,b)=>a===b,neq:(a,b)=>a!==b,gt:(a,b)=>a>b,gte:(a,b)=>a>=b,lt:(a,b)=>a<b,lte:(a,b)=>a<=b},sample=(r,random)=>r?r.min+(r.max>r.min?(r.max-r.min)*random():0):0;
// Broadcast due times are integer microseconds of graph time, so float noise cannot reorder deliveries.
const micro=t=>Math.round(t*1e6);
const refPaths=[['actor'],['target','actor'],['command','actor'],['command','from']];
const all=w=>w===undefined?[]:Array.isArray(w)?w:[w];
/** BehaviorRuntime with roles, reservations, broadcasts, named timers, `match` filters, handler and role
 * conditions, command IDs and routed outcomes. It ships with the command kernel; every new field
 * (`roles`, `reservations`, `deliveries`, `timers`, `serial`, `startActions`) is plain data that checkpoints copy.
 * Derived events and deliveries are only enqueued: each graph handles them inside its own
 * bounded tick (16 events, 8 transitions), so cycles cannot recurse. */
export class CommandBehaviorRuntime extends BehaviorRuntime {
 constructor(document,options={}){super(document,options);this.handlers=new Map();for(const h of this.graph.handlers||[])this.handlers.set(h.event,[...(this.handlers.get(h.event)||[]),h]);}
 // While the kernel starts, the initial state's actions wait until every runtime exists.
 reset(){this.roles=this.graph.roles?Object.fromEntries(Object.entries(this.graph.roles).map(([k,r])=>[k,r.initial??null])):undefined;this.reservations=[];this.deliveries=[];this.timers=[];this.serial=0;this.startActions=null;this.deferring=!!this.host.starting?.();try{return super.reset();}finally{this.deferring=false;}}
 begin(){const start=this.startActions;this.startActions=null;if(start)this.runActions(...start);}
 role(name){return this.roles&&Object.hasOwn(this.roles,name)?this.roles[name]:this.host.role?.(name)??null;}
 // `$actor` is the event actor (the owner in actor graphs); `$role.x` is the current holder.
 ref(value,payload){if(value==='$actor')return payload.actor??this.owner;const m=typeof value==='string'&&roleRef.exec(value);return m?this.role(m[1]):value;}
 // Handler and edge conditions: one condition or a list that must all hold.
 holds(w,payload){return all(w).every(c=>this.when(c,payload));}
 matches(m,payload){return !m||(m.actor===undefined||this.ref(m.actor,payload)===payload.actor)&&(m.id===undefined||m.id===payload.id)&&(m.contact===undefined||m.contact===payload.contact);}
 when(w,payload){if(!w)return true;if(w.role===undefined)return compare[w.op](this.variables[w.variable],w.value);const held=this.role(w.role),value=w.value===null?null:this.ref(w.value,payload)??null;return w.op==='eq'?held===value:held!==value;}
 // Derived outcomes enter this graph's queue and reach host listeners and the other scope's queue.
 route(event,payload){this.dispatch(event,payload);this.host.notify?.(event,payload);}
 fail(action,reason,actor){this.route('actor.command.failed',{...(actor?{actor}:{}),...(action.id?{id:action.id}:{}),reason});}
 // Host acknowledgements (`speech.continued`) are logged dispatches; the kernel clears pending speech.
 dispatch(event,payload={},meta){if(event==='speech.continued')this.host.continued?.(payload.id);const accepted=super.dispatch(event,payload);if(accepted&&meta)Object.assign(this.queue.at(-1),meta);return accepted;}
 // Resolve role references before an action runs; unbound mandatory references take the failure branch.
 runActions(actions,payload){if(this.deferring){this.startActions=[actions,payload];return;}
  for(const original of actions){const action={...original};if(action.actor==='$actor')action.actor=payload.actor;let unbound=false,command=false;
   for(const [k,f] of refPaths){const v=f?action[k]?.[f]:action[k];if(typeof v!=='string'||!(v==='$actor'&&f||roleRef.test(v)))continue;const r=this.ref(v,payload);if(r==null)unbound=true;else if(f){action[k]={...action[k],[f]:r};command||=k==='command';}else action.actor=r;}
   const actor=typeof action.actor==='string'&&action.actor[0]!=='$'?action.actor:this.owner;
   if(unbound){this.fail(action,'unbound-role',actor);continue;}
   if(command)try{validateObjectCommand(this.document,action.command);}catch{this.fail(action,'invalid-target',action.command.actor);continue;}
   const t=action.type;
   // An actor graph performs a scene recipe for its owner; the scene graph plays it and routes the completion back.
   if(t==='perform'&&this.owner){const ok=this.host.perform?.(action.activity,{...payload,actor:this.owner,...(action.id?{id:action.id}:{})});if(!ok&&action.id)this.fail(action,'unavailable',this.owner);}
   else if(t==='perform'&&action.id){if(!this.activities.start(action.activity,this.time,{...payload,id:action.id}))this.fail(action,'unavailable',this.graph.activities[action.activity]?.actor);}
   else if(t==='role'){const holder=action.actor===null?null:this.ref(action.actor,payload),c=this.graph.roles[action.role].candidates;if(holder&&c&&!c.includes(holder))this.fail(action,'not-candidate',holder);else this.roles[action.role]=holder??null;}
   else if(t==='reserve')this.reserve(action);
   else if(t==='release')this.release(action.id);
   else if(t==='broadcast')this.broadcast(action,payload);
   else if(t==='timer')this.timer(action);
   else if(t==='cancelTimer')this.timers=this.timers.filter(v=>v.id!==action.id);
   else if(kernelActions.includes(t)){if(action.actor===undefined&&t!=='contact')this.fail(action,'unbound-actor',this.owner);else this.apply(action,payload);}
   else super.runActions([{...action,...(original.actor==='$actor'?{actor:'$actor'}:{})}],payload);
  }
 }
 /** Atomic: candidates are judged against one snapshot, and only a complete pick changes anything.
  * The reservation replaces one with the same id. A requested role held by a different reservation
  * fails the request (reason 'role-held') instead of tearing that reservation down; actors of every
  * other reservation stay busy. Candidates follow `pool` order (else document order); `order` takes the
  * first ('document'), the last ('reverse') or a seeded pick ('random'). Every `where` condition must hold
  * for the candidate's actor-graph variable or numeric/boolean input; a missing scope or input never matches. */
 // Every `where` condition holds for the actor's actor-graph variable or numeric/boolean input.
 fits(v,where){return all(where).every(w=>{const value=w.input!==undefined?this.host.input?.(v,w.input):this.host.variable?.(v,w.variable);return value!==undefined&&compare[w.op](value,w.value);});}
 reserve(a){if(this.reservations.some(r=>r.id!==a.id&&r.roles.some(n=>a.roles.includes(n)))){this.dispatch(a.onFailure||'reservation.failed',{id:a.id,reason:'role-held'});return;}const replaced=new Set(this.reservations.filter(r=>r.id===a.id)),picked=[],busy=new Set(this.reservations.filter(r=>!replaced.has(r)).flatMap(r=>r.actors)),order=a.pool||this.document.actors.map(x=>x.id);
  for(const name of a.roles){const c=this.graph.roles[name].candidates,pool=order.filter(v=>!(c&&!c.includes(v)||busy.has(v)||picked.includes(v)||!(this.host.available?.(v)??true))&&this.fits(v,a.where));
   if(!pool.length){this.dispatch(a.onFailure||'reservation.failed',{id:a.id});return;}picked.push(a.order==='document'?pool[0]:a.order==='reverse'?pool.at(-1):pool[Math.floor(this.random()*pool.length)]);}
  for(const r of replaced)this.release(r.id);a.roles.forEach((name,i)=>this.roles[name]=picked[i]);this.reservations.push({id:a.id,roles:[...a.roles],actors:picked});this.dispatch(a.onSuccess||'reservation.succeeded',{id:a.id,actor:picked[0]});}
 release(id){this.reservations=this.reservations.filter(r=>{if(id!==undefined&&r.id!==id)return true;r.roles.forEach((name,i)=>{if(this.roles[name]===r.actors[i])this.roles[name]=null;});return false;});}
 // Recipients and delays are sampled once; delivery order is (due microsecond, serial).
 broadcast(a,payload){const scopes=this.host.scopes?.()||[],ex=(a.exclude||[]).map(v=>this.ref(v,payload)),targets=Array.isArray(a.target)?a.target.map(v=>this.ref(v,payload)):a.target==='others'?scopes.filter(v=>v!==(payload.actor??this.owner)):scopes;
  if(targets.includes(null)||ex.includes(null)){this.fail(a,'unbound-role',this.owner);return;}
  let list=[...new Set(targets)].filter(v=>scopes.includes(v)&&!ex.includes(v)&&this.fits(v,a.where));
  if(a.target==='one'){const c=a.assignRole&&this.graph.roles[a.assignRole].candidates;list=list.filter(v=>(this.host.available?.(v)??true)&&(!c||c.includes(v)));list=list.length?[list[Math.floor(this.random()*list.length)]]:[];}
  if(!list.length||this.deliveries.length+list.length>64){this.fail(a,list.length?'queue-full':'no-recipient',this.owner);return;}
  if(a.assignRole)this.roles[a.assignRole]=list[0];let stagger=0;
  for(const [i,actor] of list.entries()){if(i)stagger+=sample(a.stagger,()=>this.random());this.deliveries.push({due:micro(this.time+sample(a.delay,()=>this.random())+stagger),serial:++this.serial,actor,event:a.event,...(a.id?{id:a.id}:{})});}
  this.deliveries.sort((x,y)=>x.due-y.due||x.serial-y.serial);}
 /** A named timer sends `event` into this graph after a seeded delay. Setting it again restarts it unless
  * `keep` is set and it is still pending; at most 16 run at once. Timers count graph time, so they wait
  * while reduced motion or a paused scope stops the clock. */
 timer(a){const old=this.timers.find(v=>v.id===a.id);if(old&&a.keep)return;if(!old&&this.timers.length>=16){this.fail(a,'queue-full',this.owner);return;}this.timers=this.timers.filter(v=>v!==old);this.timers.push({id:a.id,event:a.event,due:micro(this.time+sample(a.after,()=>this.random())),serial:++this.serial});this.timers.sort((x,y)=>x.due-y.due||x.serial-y.serial);}
 // The ordinary bounded tick, plus filters, role conditions, activity completions and broadcast deliveries.
 tick(dt){if(!Number.isFinite(dt)||dt<0)throw Error('Behavior elapsed time must be finite and nonnegative.');this.time+=dt;
  // Reduced motion has no running clock: active performs finish at once, and timed edges count as due on
  // ticks that handled an event (each at most once per tick), so the graph settles forward after input but never churns.
  const reduced=!!this.host.reduced?.();if(reduced)for(const a of this.activities.actions.values()){if(a.active)a.startedAt=this.time-(a.end-a.start)/a.speed-1e-6;a.transition=null;}
  for(const a of this.activities.advance(this.time)){if(a.payload.id)this.route('actor.action.completed',{actor:a.recipe.actor,id:a.payload.id});this.host.finished?.(a.recipe.actor,this.activities.pose(a.recipe.actor)?.pose);if(!a.recipe.hold)this.activities.actions.delete(a.recipe.actor);}let transitions=0,events=0,handled=false;const taken=new Set();
  for(const now=micro(this.time);this.timers.length&&this.timers[0].due<=now;){const {id,event}=this.timers.shift();this.dispatch(event,{id,...(this.owner?{actor:this.owner}:{})});}
  while(transitions<8&&events<16){const pending=this.queue.shift();if(pending){events++;handled=true;for(const h of this.handlers.get(pending.event)||[])if(this.matches(h.match,pending.payload)&&this.holds(h.when,pending.payload))this.runActions(h.actions,pending.payload);}const choices=this.outgoing.get(this.state).filter(edge=>this.when(edge.when,pending?.payload||this.payload)&&(pending?edge.event===pending.event&&this.matches(edge.match,pending.payload):edge.after&&(reduced?!taken.has(edge.id)&&(handled||this.time+1e-9>=this.deadlines.get(edge.id)):this.time+1e-9>=this.deadlines.get(edge.id))));
   if(!choices.length){if(pending)continue;break;}
   let edge=choices[0];if(choices.length>1){let threshold=this.random()*choices.reduce((sum,e)=>sum+e.weight,0);for(const candidate of choices){threshold-=candidate.weight;if(threshold<0){edge=candidate;break;}}}
   // Under reduced motion each timed edge fires at most once per tick, so a retry loop settles instead of spinning.
   if(!pending)taken.add(edge.id);this.transitions++;transitions++;this.enter(edge.to,pending?.payload||this.payload);
  }
  // Deliveries are enqueued into the recipient scope; unavailable (sleeping, previewed) recipients drop them.
  // Reduced motion has no running clock, so a staggered cascade arrives at once.
  // Blends into activities started on this tick snap too.
  if(reduced)for(const a of this.activities.actions.values())a.transition=null;
  const now=reduced?Infinity:micro(this.time);while(this.deliveries.length&&this.deliveries[0].due<=now){const{actor,event,id}=this.deliveries.shift();if(this.host.available?.(actor)??true)this.host.deliver?.(actor,event,{actor,...(id?{id}:{})});}
  return this.snapshot();
 }
 snapshot(){const s=super.snapshot();return this.roles?{...s,roles:{...this.roles}}:s;}
}
