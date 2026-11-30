// Data-only validation for roles, commands, gaze, locomotion and anchors.
// Runtime modules never import this file, so opt-in entries stay separate.
const id=/^[a-zA-Z][a-zA-Z0-9_-]{0,63}$/,eventName=/^[a-zA-Z][a-zA-Z0-9_.-]{0,63}$/;
import {roleRef,contactPacks,kernelNeeded,kernelConstruct} from './kernel-refs.js';
export const kernelActions=['role','reserve','release','broadcast','lookAt','moveTo','cancelMotion','contact','say'];
import {validateObjectCommand} from './scene-objects.js';
import {validBehaviorInput} from './behaviors.js';
export {roleRef,contactPacks,kernelNeeded,kernelConstruct};
/** Actors an authored reference (`id`, `$actor` or `$role.<name>`) can resolve to, or null. */
export function actorChoices(doc,ref,{roles,owner}={}){
 if(ref==='$actor')return owner?[owner]:doc.actors.map(a=>a.id);const m=typeof ref==='string'&&roleRef.exec(ref);
 if(m)return record(roles?.[m[1]])?roles[m[1]].candidates||doc.actors.map(a=>a.id):null;return doc.actors.some(a=>a.id===ref)?[ref]:null;
}
// A scene-graph `$actor` may be any actor at run time, so one valid choice suffices.
export function refValid(doc,ref,ctx,valid=()=>true){const c=actorChoices(doc,ref,ctx);return !!c&&(ref==='$actor'&&!ctx.owner?c.some(valid):c.every(valid));}
const record=v=>v&&typeof v==='object'&&!Array.isArray(v),keys=(v,k)=>record(v)&&Object.keys(v).every(x=>k.includes(x));
const fin=(v,a,b)=>Number.isFinite(v)&&v>=a&&v<=b,range=(v,b)=>keys(v,['min','max'])&&fin(v.min,0,b)&&fin(v.max,v.min,b);
const ops=['eq','neq','gt','gte','lt','lte'],packOf=(doc,a)=>doc.packs?.[doc.actors.find(x=>x.id===a)?.pack];
const has=(doc,list,v)=>Array.isArray(doc[list])&&doc[list].some(n=>n?.id===v);
const offsets=t=>['offsetX','offsetY'].every(k=>t[k]===undefined||fin(t[k],-1000,1000));
/** Point, actor, joint, prop, object, anchor, home and clear targets. */
export function validTarget(doc,t,ctx,allowed){
 if(!record(t)||!allowed.includes(t.type))return false;const ref=a=>refValid(doc,a,ctx);
 switch(t.type){
  case 'point':return keys(t,['type','x','y'])&&fin(t.x,-10000,10000)&&fin(t.y,-10000,10000);
  case 'actor':return keys(t,['type','actor','standOff','side'])&&ref(t.actor)&&(t.standOff===undefined||fin(t.standOff,0,1000))&&(t.side===undefined||['left','right','near'].includes(t.side));
  case 'joint':return keys(t,['type','actor','joint','offsetX','offsetY'])&&offsets(t)&&refValid(doc,t.actor,ctx,a=>packOf(doc,a)?.joints.some(j=>j.id===t.joint));
  case 'prop':case 'object':return keys(t,['type',t.type,'offsetX','offsetY'])&&offsets(t)&&has(doc,t.type+'s',t[t.type]);
  case 'anchor':return keys(t,['type','name'])&&record(doc.anchors)&&Object.hasOwn(doc.anchors,t.name);
  default:return keys(t,['type']);
 }
}
/** Optional `match` filters on handlers and event edges. */
export function validMatch(doc,m,ctx){return m===undefined||keys(m,['actor','id','contact'])&&Object.keys(m).length>0&&(m.actor===undefined||!!actorChoices(doc,m.actor,ctx))&&(m.id===undefined||typeof m.id==='string'&&id.test(m.id))&&(m.contact===undefined||has(doc,'contacts',m.contact));}
export function validRoleCondition(doc,w,ctx){return keys(w,['role','op','value'])&&record(ctx.roles?.[w.role])&&['eq','neq'].includes(w.op)&&(w.value===null||!!actorChoices(doc,w.value,ctx));}
export function validateRoles(doc,g,check){
 if(g.roles===undefined)return;const roles=g.roles;check(record(roles)&&Object.keys(roles).length<=16,'behaviorGraph.roles','Expected at most 16 roles.');
 for(const [name,r] of Object.entries(record(roles)?roles:{})){const c=r?.candidates;check(id.test(name)&&keys(r,['candidates','initial'])&&(c===undefined||Array.isArray(c)&&c.length>0&&c.length<=24&&new Set(c).size===c.length&&c.every(a=>doc.actors.some(x=>x.id===a)))&&(r.initial===undefined||r.initial===null||doc.actors.some(x=>x.id===r.initial)&&(!c||c.includes(r.initial))),'behaviorGraph.roles.'+name,'Expected candidate actors and an optional initial candidate.');}
 check(doc.requiredFeatures?.includes('graph-roles'),'requiredFeatures','Declare graph-roles.');
}
const plain=v=>typeof v==='string'&&v.length>0&&v.length<=280&&!/[<>\u0000-\u001f\u007f]/.test(v);
const kernelFeature={role:'graph-roles',reserve:'graph-roles',release:'graph-roles',broadcast:'graph-broadcast',lookAt:'graph-gaze',moveTo:'graph-locomotion',cancelMotion:'graph-locomotion',contact:'graph-contacts',say:'graph-commands'};
function kernelTypeError(doc,a,ctx){
 const roles=ctx.roles||{},scene=!ctx.owner,gazed=v=>doc.gaze?.some(e=>e.actor===v),walks=v=>doc.locomotion?.some(e=>e.actor===v),scopes=new Set((doc.actorBehaviors||[]).map(s=>s.actor));
 if(!doc.requiredFeatures?.includes(kernelFeature[a.type]))return 'Declare '+kernelFeature[a.type]+'.';
 const optId=a.id===undefined||typeof a.id==='string'&&id.test(a.id),ok=v=>v?'':'Invalid '+a.type+' action.';
 switch(a.type){
  case 'role':return ok(scene&&keys(a,['type','role','actor'])&&record(roles[a.role])&&(a.actor===null||refValid(doc,a.actor,ctx,v=>!roles[a.role].candidates||roles[a.role].candidates.includes(v))));
  case 'reserve':{const w=a.where,typed=(doc.actorBehaviors||[]).filter(s=>record(s.graph?.variables)&&Object.hasOwn(s.graph.variables,w?.variable));return ok(scene&&keys(a,['type','id','roles','pool','where','order','onSuccess','onFailure'])&&typeof a.id==='string'&&id.test(a.id)&&Array.isArray(a.roles)&&a.roles.length>=1&&a.roles.length<=4&&new Set(a.roles).size===a.roles.length&&a.roles.every(r=>record(roles[r]))&&(a.pool===undefined||Array.isArray(a.pool)&&a.pool.length<=24&&new Set(a.pool).size===a.pool.length&&a.pool.every(v=>doc.actors.some(x=>x.id===v)))&&(w===undefined||keys(w,['variable','op','value'])&&ops.includes(w.op)&&typed.length>0&&typed.every(s=>typeof s.graph.variables[w.variable]===typeof w.value)&&(['eq','neq'].includes(w.op)||Number.isFinite(w.value)))&&(a.order===undefined||['random','document'].includes(a.order))&&[a.onSuccess,a.onFailure].every(e=>e===undefined||typeof e==='string'&&eventName.test(e)));}
  case 'release':return ok(scene&&keys(a,['type','id'])&&(a.id===undefined||ctx.reserves?.has(a.id)));
  case 'broadcast':{const refs=v=>Array.isArray(v)&&v.length>=1&&v.length<=24&&v.every(r=>refValid(doc,r,ctx,x=>scopes.has(x)));return ok(keys(a,['type','id','event','target','exclude','delay','stagger','assignRole'])&&optId&&scopes.size>0&&typeof a.event==='string'&&eventName.test(a.event)&&(['all','others','one'].includes(a.target)||refs(a.target))&&(a.exclude===undefined||refs(a.exclude))&&(a.delay===undefined||range(a.delay,60))&&(a.stagger===undefined||range(a.stagger,60))&&(a.assignRole===undefined||scene&&a.target==='one'&&record(roles[a.assignRole])));}
  case 'lookAt':return ok(keys(a,['type','id','actor','target','duration','weight'])&&optId&&refValid(doc,a.actor,ctx,gazed)&&validTarget(doc,a.target,ctx,['point','actor','joint','prop','object','anchor','clear'])&&(a.duration===undefined||fin(a.duration,.05,180))&&(a.weight===undefined||fin(a.weight,0,1)));
  case 'moveTo':return ok(keys(a,['type','id','actor','target','stopDistance','speed','timeout'])&&optId&&refValid(doc,a.actor,ctx,walks)&&validTarget(doc,a.target,ctx,['point','home','anchor','actor','prop','object'])&&(a.stopDistance===undefined||fin(a.stopDistance,0,500))&&(a.speed===undefined||fin(a.speed,1,1000))&&(a.timeout===undefined||fin(a.timeout,.1,600)));
  case 'cancelMotion':return ok(keys(a,['type','actor'])&&refValid(doc,a.actor,ctx,walks));
  case 'contact':{const c=doc.contacts?.find(c=>c.id===a.contact);return ok(keys(a,['type','id','contact','enabled','target'])&&optId&&c?.gate==='graph'&&typeof a.enabled==='boolean'&&(a.target===undefined||validTarget(doc,a.target,ctx,['point','joint','prop','object','anchor'])));}
  case 'say':return ok(keys(a,['type','id','actor','text','awaitAck'])&&typeof a.id==='string'&&id.test(a.id)&&refValid(doc,a.actor,ctx)&&plain(a.text)&&(a.awaitAck===undefined||typeof a.awaitAck==='boolean'));
 }
 return 'Unknown behavior action.';
}
/** Scene-level gaze rigs, locomotion profiles, anchors and switchable contacts. */
export function validateKernelScene(doc,check){
 const feature=f=>check(doc.requiredFeatures?.includes(f),'requiredFeatures','Declare '+f+'.'),roles=doc.behaviorGraph?.roles;
 if(doc.anchors!==undefined){check(record(doc.anchors)&&Object.keys(doc.anchors).length<=128,'anchors','Expected at most 128 named anchors.');for(const [name,t] of Object.entries(record(doc.anchors)?doc.anchors:{}))check(id.test(name)&&!/^\$/.test(t?.actor??'')&&validTarget(doc,t,{},['point','joint','prop','object']),'anchors.'+name,'Expected a named point, joint, prop or object anchor.');feature('graph-anchors');}
 for(const [field,limits] of [['gaze',['actor','joint','maxAngle','maxYaw','maxPitch','omega','forward']],['locomotion',['actor','mode','speed','clip','clearance','avoid','timeout']]]){
  const list=doc[field];if(list===undefined)continue;check(Array.isArray(list)&&list.length<=24,field,'Expected at most 24 entries.');const seen=new Set();
  for(const [i,e] of (Array.isArray(list)?list:[]).entries()){const p=field+'.'+i,pack=packOf(doc,e?.actor);check(keys(e,limits)&&!!pack&&!seen.has(e.actor),p,'Expected one entry for an existing actor.');if(!record(e)||!pack)continue;seen.add(e.actor);
   if(field==='gaze')check(pack.joints.some(j=>j.id===e.joint)&&[['maxAngle',0,180],['maxYaw',0,90],['maxPitch',0,90],['omega',.5,60],['forward',-180,180]].every(([k,a,b])=>e[k]===undefined||fin(e[k],a,b))&&(e.maxYaw===undefined&&e.maxPitch===undefined||!!pack.spatial),p,'Expected an existing joint and bounded limits; yaw and pitch need a spatial rig.');
   else check(['ground-x','planar','arc'].includes(e.mode)&&fin(e.speed,1,1000)&&(e.clip===undefined||Object.hasOwn(pack.clips,e.clip))&&(e.clearance===undefined||fin(e.clearance,0,500))&&(e.timeout===undefined||fin(e.timeout,.1,600))&&(e.avoid===undefined?e.mode!=='arc':keys(e.avoid,['x','y','radius'])&&fin(e.avoid.x,-10000,10000)&&fin(e.avoid.y,-10000,10000)&&fin(e.avoid.radius,1,2000)),p,'Expected ground-x, planar or arc mode, speed 1..1000, an existing clip and bounded clearance; arc mode needs an avoid circle.');
  }
  feature('graph-'+field);
 }
 for(const c of Array.isArray(doc.contacts)?doc.contacts:[]){if(!record(c)||[c.gate,c.threshold,c.onSatisfied,c.timeout].every(v=>v===undefined)&&!roleRef.test(c.actor)&&!roleRef.test(c.target?.actor))continue;const p='contacts.'+c.id;
  check((c.gate===undefined||['window','graph'].includes(c.gate))&&(c.threshold===undefined||fin(c.threshold,0,1000))&&(c.timeout===undefined||fin(c.timeout,.1,600))&&(c.onSatisfied===undefined||typeof c.onSatisfied==='string'&&eventName.test(c.onSatisfied))&&(c.gate==='graph'||c.onSatisfied===undefined&&c.timeout===undefined),p,'Expected window or graph gate, bounded threshold and timeout; satisfaction events need a graph gate.');
  // Role-bound endpoints: every candidate rig must provide the chain, clip and target joint.
  const actors=contactPacks(doc,c.actor),targets=contactPacks(doc,c.target?.actor),chain=c.chain||{};
  if(actors)check(actors.length>0&&actors.every(pack=>{const j=id=>pack?.joints.find(v=>v.id===id),u=j(chain.upper),l=j(chain.lower),e=j(chain.end);return u&&l&&e&&l.parent===u.id&&e.parent===l.id&&(c.clip===undefined||!!pack.clips?.[c.clip]);}),p+'.actor','Role contacts need candidates whose rigs have the chain and clip.');
  if(targets)check(c.target.type==='joint'&&targets.length>0&&targets.every(pack=>pack?.joints.some(j=>j.id===c.target.joint)),p+'.target','Role targets need candidates with the target joint.');
  if(actors||targets)feature('graph-roles');if([c.gate,c.threshold,c.onSatisfied,c.timeout].some(v=>v!==undefined))feature('graph-contacts');}
}
/** Error message for a kernel construct in one action (new action types, command IDs,
 * role-bound actors and object-command references), or an empty string. */
export function kernelActionError(doc,a,ctx){
 const commands=doc.requiredFeatures?.includes('graph-commands');
 if(kernelActions.includes(a.type))return kernelTypeError(doc,a,ctx);
 if(a.id!==undefined&&!(['perform','object'].includes(a.type)&&commands&&typeof a.id==='string'&&id.test(a.id)))return 'Command IDs need graph-commands.';
 if(a.type==='object')return refFields(a).length&&!commands?'Object command actor references need graph-commands.':objectCommandError(doc,a,ctx);
 if(roleRef.test(a.actor)&&!refValid(doc,a.actor,ctx,a.type==='input'?v=>validBehaviorInput(doc,v,a.input,a.value):undefined))return 'Invalid role-bound actor.';
 return coreActions.includes(a.type)?'':'Unknown behavior action.';
}
const coreActions=['set','add','perform','input','emitter','ensemble','object','event'];
/** Roles, handler/edge `match` filters and role conditions of one graph. */
export function kernelGraphCheck(doc,g,check,ctx){
 if(!ctx.owner)validateRoles(doc,g,check);else check(g.roles===undefined,'behaviorGraph.roles','Only the scene graph owns roles.');const commands=doc.requiredFeatures?.includes('graph-commands');ctx.reserves=new Set(actionLists(g).flat().filter(a=>a?.type==='reserve').map(a=>a.id));
 for(const h of Array.isArray(g.handlers)?g.handlers:[])if(h?.match!==undefined)check(commands&&validMatch(doc,h.match,ctx),'behaviorGraph.handlers','Invalid handler match; declare graph-commands.');
 for(const e of Array.isArray(g.edges)?g.edges:[]){if(e?.match!==undefined)check(commands&&e.event!==undefined&&validMatch(doc,e.match,ctx),'behaviorGraph.edges','Event edges may match actor, id or contact; declare graph-commands.');if(e?.when?.role!==undefined)check(!ctx.owner&&validRoleCondition(doc,e.when,ctx),'behaviorGraph.edges','Invalid role condition.');}
}
const actionLists=g=>[...Object.values(record(g.states)?g.states:{}).map(s=>s?.actions),...(Array.isArray(g.handlers)?g.handlers:[]).map(h=>h?.actions),...Object.values(record(g.activities)?g.activities:{}).flatMap(r=>[r?.onStart,r?.onSuccess,r?.onFailure,...[...(r?.variants||[]),...(r?.failureVariants||[])].map(v=>v?.onSuccess)])].filter(Array.isArray);
const refFields=a=>['actor','from'].filter(k=>typeof a.command?.[k]==='string'&&(a.command[k]==='$actor'||roleRef.test(a.command[k])));
/** Object commands may name `$actor` or `$role.x`; every possible holder must accept the grip. */
export function objectCommandError(doc,a,ctx){const c=a.command,refs=refFields(a);if(!refs.length){try{validateObjectCommand(doc,c);return '';}catch(e){return e.message;}}let error='Unknown object command actor.';const each=v=>{try{validateObjectCommand(doc,v);return true;}catch(e){error=e.message;return false;}},expand=(v,i)=>i===refs.length?[v]:(actorChoices(doc,v[refs[i]],ctx)||[]).flatMap(x=>expand({...v,[refs[i]]:x},i+1)),all=expand(c,0);return all.length&&(refs.some(k=>c[k]==='$actor'&&!ctx.owner)?all.some(each):all.every(each))?'':error;}
/** Full validation of every kernel construct. Package and website builds use lite core
 * checks (feature declarations only); the kernel provider runs this before playback. */
export function validateKernelDocument(doc,check){
 validateKernelScene(doc,check);const g=doc.presentation==='sequence'?null:doc.behaviorGraph,roles=g?.roles;
 const graphs=[...(record(g)?[[g,{roles},'behaviorGraph']]:[]),...(Array.isArray(doc.actorBehaviors)?doc.actorBehaviors:[]).map((s,i)=>[s?.graph,{roles,owner:s?.actor},'actorBehaviors.'+i+'.graph'])];
 for(const [graph,ctx,p] of graphs){if(!record(graph))continue;kernelGraphCheck(doc,graph,(ok,path,message)=>check(ok,path.replace(/^behaviorGraph/,p),message),ctx);for(const a of actionLists(graph).flat())if(record(a)&&(kernelConstruct(a)||!coreActions.includes(a.type))){const error=kernelActionError(doc,a,ctx);check(!error,p,error);}}
}
/** Throws every kernel-construct error; package hosts call it after the lite `assertDocument`. */
export function assertKernelDocument(doc){const errors=[];validateKernelDocument(doc,(ok,path,message)=>{if(!ok)errors.push(path+': '+message);});if(errors.length)throw Error(errors.join('\n'));return doc;}
