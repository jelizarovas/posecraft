import {BehaviorRuntime} from './behaviors.js';
import {validateObjectCommand} from './scene-objects.js';
import {roleRef} from './kernel-refs.js';
import {kernelActions} from './kernel-validation.js';
const compare={eq:(a,b)=>a===b,neq:(a,b)=>a!==b,gt:(a,b)=>a>b,gte:(a,b)=>a>=b,lt:(a,b)=>a<b,lte:(a,b)=>a<=b},sample=(r,random)=>r?r.min+(r.max>r.min?(r.max-r.min)*random():0):0;
const refPaths=[['actor'],['target','actor'],['command','actor'],['command','from']];
/** BehaviorRuntime with roles, reservations, broadcasts, `match` filters, role conditions,
 * command IDs and routed outcomes. It ships with the command kernel; every new field
 * (`roles`, `reservations`, `deliveries`, `serial`) is plain data that checkpoints copy. */
export class CommandBehaviorRuntime extends BehaviorRuntime {
 constructor(document,options={}){super(document,options);this.handlers=new Map();for(const h of this.graph.handlers||[])this.handlers.set(h.event,[...(this.handlers.get(h.event)||[]),h]);}
 reset(){this.roles=this.graph.roles?Object.fromEntries(Object.entries(this.graph.roles).map(([k,r])=>[k,r.initial??null])):undefined;this.reservations=[];this.deliveries=[];this.serial=0;return super.reset();}
 role(name){return this.roles&&Object.hasOwn(this.roles,name)?this.roles[name]:this.host.role?.(name)??null;}
 // `$actor` is the event actor (the owner in actor graphs); `$role.x` is the current holder.
 ref(value,payload){if(value==='$actor')return payload.actor??this.owner;const m=typeof value==='string'&&roleRef.exec(value);return m?this.role(m[1]):value;}
 matches(m,payload){return !m||(m.actor===undefined||this.ref(m.actor,payload)===payload.actor)&&(m.id===undefined||m.id===payload.id)&&(m.contact===undefined||m.contact===payload.contact);}
 when(w,payload){if(!w)return true;if(w.role===undefined)return compare[w.op](this.variables[w.variable],w.value);const held=this.role(w.role),value=w.value===null?null:this.ref(w.value,payload)??null;return w.op==='eq'?held===value:held!==value;}
 // Derived outcomes enter this graph's queue and reach host listeners and the other scope.
 route(event,payload){this.dispatch(event,payload);this.host.notify?.(event,payload);}
 fail(action,reason,actor){this.route('actor.command.failed',{...(actor?{actor}:{}),...(action.id?{id:action.id}:{}),reason});}
 // Host acknowledgements (`speech.continued`) are logged dispatches; the kernel clears pending speech.
 dispatch(event,payload={},meta){if(event==='speech.continued')this.host.continued?.(payload.id);const accepted=super.dispatch(event,payload);if(accepted&&meta)Object.assign(this.queue.at(-1),meta);return accepted;}
 // Resolve role references before an action runs; unbound mandatory references take the failure branch.
 runActions(actions,payload){for(const original of actions){const action={...original};if(action.actor==='$actor')action.actor=payload.actor;let unbound=false,command=false;
   for(const [k,f] of refPaths){const v=f?action[k]?.[f]:action[k];if(typeof v!=='string'||!(v==='$actor'&&f||roleRef.test(v)))continue;const r=this.ref(v,payload);if(r==null)unbound=true;else if(f){action[k]={...action[k],[f]:r};command||=k==='command';}else action.actor=r;}
   if(unbound){this.fail(action,'unbound-role',this.owner);continue;}
   if(command)try{validateObjectCommand(this.document,action.command);}catch{this.fail(action,'invalid-target',action.command.actor);continue;}
   const t=action.type;
   if(t==='perform'&&action.id)this.activities.start(action.activity,this.time,{...payload,id:action.id});
   else if(t==='role'){const holder=action.actor===null?null:this.ref(action.actor,payload),c=this.graph.roles[action.role].candidates;if(holder&&c&&!c.includes(holder))this.fail(action,'not-candidate',holder);else this.roles[action.role]=holder??null;}
   else if(t==='reserve')this.reserve(action);
   else if(t==='release')this.release(action.id);
   else if(t==='broadcast')this.broadcast(action,payload);
   else if(kernelActions.includes(t)){if(action.actor===undefined&&t!=='contact')this.fail(action,'unbound-actor',this.owner);else this.apply(action,payload);}
   else super.runActions([{...action,...(original.actor==='$actor'?{actor:'$actor'}:{})}],payload);
  }
 }
 // Every candidate is judged against one snapshot before any role is assigned.
 reserve(a){this.release(a.id);const picked=[],busy=new Set(this.reservations.flatMap(r=>r.actors)),where=a.where;
  for(const name of a.roles){const c=this.graph.roles[name].candidates,pool=this.document.actors.map(x=>x.id).filter(v=>(!c||c.includes(v))&&(!a.pool||a.pool.includes(v))&&!busy.has(v)&&!picked.includes(v)&&(this.host.available?.(v)??true)&&(!where||compare[where.op](this.host.variable?.(v,where.variable),where.value)));
   if(!pool.length){this.dispatch(a.onFailure||'reservation.failed',{id:a.id});return;}picked.push(pool[a.order==='document'?0:Math.floor(this.random()*pool.length)]);}
  a.roles.forEach((name,i)=>this.roles[name]=picked[i]);this.reservations.push({id:a.id,roles:[...a.roles],actors:picked});this.dispatch(a.onSuccess||'reservation.succeeded',{id:a.id,actor:picked[0]});}
 release(id){this.reservations=this.reservations.filter(r=>{if(id!==undefined&&r.id!==id)return true;r.roles.forEach((name,i)=>{if(this.roles[name]===r.actors[i])this.roles[name]=null;});return false;});}
 // Recipients and delays are sampled once; delivery order is (due time, serial).
 broadcast(a,payload){const scopes=this.host.scopes?.()||[],ex=(a.exclude||[]).map(v=>this.ref(v,payload)),targets=Array.isArray(a.target)?a.target.map(v=>this.ref(v,payload)):a.target==='others'?scopes.filter(v=>v!==(payload.actor??this.owner)):scopes;
  if(targets.includes(null)||ex.includes(null)){this.fail(a,'unbound-role',this.owner);return;}
  let list=[...new Set(targets)].filter(v=>scopes.includes(v)&&!ex.includes(v));if(a.target==='one'){list=list.filter(v=>this.host.available?.(v)??true);list=list.length?[list[Math.floor(this.random()*list.length)]]:[];}
  if(!list.length||this.deliveries.length+list.length>64){this.fail(a,list.length?'queue-full':'no-recipient',this.owner);return;}
  if(a.assignRole)this.roles[a.assignRole]=list[0];let stagger=0;
  for(const [i,actor] of list.entries()){if(i)stagger+=sample(a.stagger,()=>this.random());this.deliveries.push({due:this.time+sample(a.delay,()=>this.random())+stagger,serial:++this.serial,actor,event:a.event,...(a.id?{id:a.id}:{})});}
  this.deliveries.sort((x,y)=>x.due-y.due||x.serial-y.serial);}
 // The ordinary bounded tick, plus filters, role conditions, stale-generation drops,
 // activity completions and broadcast deliveries.
 tick(dt){if(!Number.isFinite(dt)||dt<0)throw Error('Behavior elapsed time must be finite and nonnegative.');this.time+=dt;for(const a of this.activities.advance(this.time))if(a.payload.id)this.route('actor.action.completed',{actor:a.recipe.actor,id:a.payload.id});let transitions=0,events=0;
  while(transitions<8&&events<16){const pending=this.queue.shift();if(pending?.gen&&this.host.stale?.(pending))continue;if(pending){events++;for(const h of this.handlers.get(pending.event)||[])if(this.matches(h.match,pending.payload))this.runActions(h.actions,pending.payload);}const choices=this.outgoing.get(this.state).filter(edge=>this.when(edge.when,pending?.payload||this.payload)&&(pending?edge.event===pending.event&&this.matches(edge.match,pending.payload):edge.after&&this.time+1e-9>=this.deadlines.get(edge.id)));
   if(!choices.length){if(pending)continue;break;}
   let edge=choices[0];if(choices.length>1){let threshold=this.random()*choices.reduce((sum,e)=>sum+e.weight,0);for(const candidate of choices){threshold-=candidate.weight;if(threshold<0){edge=candidate;break;}}}
   this.transitions++;transitions++;this.enter(edge.to,pending?.payload||this.payload);
  }
  while(this.deliveries[0]?.due<=this.time+1e-9){const{actor,event,id}=this.deliveries.shift();this.host.deliver?.(actor,event,{actor,...(id?{id}:{})});}
  return this.snapshot();
 }
 snapshot(){const s=super.snapshot();return this.roles?{...s,roles:{...this.roles}}:s;}
}
