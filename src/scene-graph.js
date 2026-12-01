import {validBehaviorInput} from './behaviors.js';
/** Scene folders organize visibility and editing; they do not change transforms. */
export function nodeVisible(document,node){
 if(!node||node.hidden)return false;
 const seen=new Set();let id=node.group;
 while(id){if(seen.has(id))return false;seen.add(id);const group=document.groups?.find(g=>g.id===id);if(!group||group.hidden)return false;id=group.parent;}
 return true;
}
export function createEmitter(type,id){
 if(!['flame','smoke','embers'].includes(type))throw new Error('Unknown emitter type.');
 return {id,name:{flame:'Flame',smoke:'Smoke',embers:'Embers'}[type],type,enabled:true,x:400,y:300,rate:type==='smoke'?1.5:type==='embers'?6:8,lifetime:type==='smoke'?5:3,speed:type==='smoke'?16:35,spread:type==='smoke'?28:32,randomness:.6,seed:17,size:type==='flame'?80:type==='smoke'?14:3,color:type==='flame'?'#ffae42':type==='smoke'?'#9da392':'#ffcd76',opacity:type==='smoke'?.18:1,maxParticles:type==='flame'?3:type==='smoke'?24:48};
}
export function removeGroup(document,id){
 const next=structuredClone(document),group=next.groups?.find(g=>g.id===id);if(!group)throw new Error('Missing folder.');
 next.groups=next.groups.filter(g=>g.id!==id);
 for(const g of next.groups)if(g.parent===id)g.parent=group.parent;
 for(const node of [...next.actors,...(next.props||[]),...(next.emitters||[])])if(node.group===id){if(group.parent)node.group=group.parent;else delete node.group;}
 return next;
}
export function removeSceneEntity(document,kind,id){
 const field={actor:'actors',prop:'props',emitter:'emitters',object:'objects'}[kind];if(!field)throw new Error('Unknown scene item.');
 const next=structuredClone(document);if(!next[field]?.some(n=>n.id===id))throw new Error('Missing scene item.');next[field]=next[field].filter(n=>n.id!==id);
 if(next.game){
  if(kind==='actor'&&next.game.actors)delete next.game.actors[id];
  if(next.game.anchors)next.game.anchors=Object.fromEntries(Object.entries(next.game.anchors).filter(([,target])=>!(kind==='actor'&&target.type==='joint'&&target.actor===id)&&!(kind==='prop'&&target.type==='prop'&&target.prop===id)&&!(kind==='object'&&target.type==='object'&&target.object===id)));
 }
 if(kind==='prop'&&next.contacts)next.contacts=next.contacts.filter(c=>c.target.type!=='prop'||c.target.prop!==id);
 if(kind==='object'){
  if(next.contacts)next.contacts=next.contacts.filter(c=>c.target.type!=='object'||c.target.object!==id);
  if(next.objectGames)next.objectGames=next.objectGames.filter(game=>game.object!==id);
  for(const prop of next.props||[])if(prop.attachment?.type==='object'&&prop.attachment.object===id)delete prop.attachment;
 }
 if(kind==='actor'){
  for(const p of next.props||[])if(p.attachment?.type==='joint'&&p.attachment.actor===id)delete p.attachment;
  if(next.motionLayers)next.motionLayers=next.motionLayers.filter(l=>l.actor!==id);
  if(next.scroll){if(next.scroll.clips)next.scroll.clips=next.scroll.clips.filter(c=>c.actor!==id);if(next.scroll.bindings)next.scroll.bindings=next.scroll.bindings.filter(b=>b.target.actor!==id);}
  if(next.actorBehaviors)next.actorBehaviors=next.actorBehaviors.filter(g=>g.actor!==id);
  if(next.objectGames)next.objectGames=next.objectGames.filter(g=>!g.participants.some(p=>p.actor===id));
  for(const object of next.objects||[])if(object.owner?.actor===id)delete object.owner;
  if(next.fluid&&(next.fluid.vessel===id||next.fluid.contents===id)){delete next.fluid;if(next.requiredFeatures)next.requiredFeatures=next.requiredFeatures.filter(feature=>feature!=='bottle-fluid');}
  if(next.poseBindings)next.poseBindings=next.poseBindings.filter(b=>b.actor!==id);
  if(next.interactions)next.interactions=next.interactions.filter(b=>b.actor!==id);
  if(next.contacts)next.contacts=next.contacts.filter(c=>c.actor!==id&&!(c.target.type==='joint'&&c.target.actor===id));
  if(next.emitters)next.emitters=next.emitters.filter(e=>e.actor!==id);
  if(next.ensemble&&(next.ensemble.sky===id||next.ensemble.members.includes(id))){delete next.ensemble;if(next.actorBehaviors)next.actorBehaviors=next.actorBehaviors.filter(s=>![...(s.sensors||[]),...(s.outputs||[])].some(b=>b.source.startsWith('campfire.')));}
 }
 // Kernel records (gaze rigs, walk profiles, anchors, roles, target clicks) never outlive what they name.
 const targetsRemoved=t=>!!t&&(kind==='actor'&&['actor','joint'].includes(t.type)&&t.actor===id||kind==='prop'&&t.type==='prop'&&t.prop===id||kind==='object'&&t.type==='object'&&t.object===id);
 if(kind==='actor'){if(next.gaze)next.gaze=next.gaze.filter(e=>e.actor!==id);if(next.locomotion)next.locomotion=next.locomotion.filter(e=>e.actor!==id);}
 if(next.anchors)next.anchors=Object.fromEntries(Object.entries(next.anchors).filter(([,t])=>!targetsRemoved(t)));
 // A walker's spot for an anchor goes with the anchor.
 for(const e of next.locomotion||[])if(e.spots){for(const name of Object.keys(e.spots))if(!Object.hasOwn(next.anchors||{},name))delete e.spots[name];if(!Object.keys(e.spots).length)delete e.spots;}
 if(kind!=='actor'&&next.interactions)next.interactions=next.interactions.filter(b=>!(kind==='prop'&&b.prop===id||kind==='object'&&b.object===id));
 const roles=next.behaviorGraph?.roles,heldRoles=Object.keys(roles||{});
 if(kind==='actor'&&roles)for(const [name,role] of Object.entries(roles)){if(role.initial===id)role.initial=null;if(role.candidates?.includes(id)){role.candidates=role.candidates.filter(a=>a!==id);if(!role.candidates.length)delete roles[name];}}
 const scopes=next.actorBehaviors||[];
 // Roles that went with their last candidate take every action that names them (`$role.x`, `roles`, `role`, `assignRole`).
 const goneRoles=heldRoles.filter(name=>!roles[name]),gone=name=>goneRoles.includes(name),namesGone=action=>goneRoles.length>0&&(gone(action.role)||gone(action.assignRole)||action.roles?.some(gone)||goneRoles.some(name=>JSON.stringify(action).includes('"$role.'+name+'"')));
 if(kind==='actor'&&next.behaviorGraph?.activities)for(const [key,activity]of Object.entries(next.behaviorGraph.activities))if(activity.actor===id)delete next.behaviorGraph.activities[key];
 for(const graph of [next.behaviorGraph,...scopes.map(s=>s.graph)].filter(Boolean)){
  // Actor graphs perform scene recipes; the scene graph performs its own.
  const recipes=graph===next.behaviorGraph?graph.activities:next.behaviorGraph?.activities;
  // A scene-graph `$actor` walk or look needs some walker or gaze rig left to stay valid.
  const orphan=action=>graph===next.behaviorGraph&&action.actor==='$actor'&&(['moveTo','cancelMotion'].includes(action.type)&&!next.locomotion?.length||action.type==='lookAt'&&!next.gaze?.length);
  const keep=action=>!namesGone(action)&&!orphan(action)&&!(action.type==='object'&&(kind==='actor'&&(action.command.actor===id||action.command.from===id)||kind==='object'&&action.command.object===id))&&!(action.type==='perform'&&!recipes?.[action.activity])&&!(action.actor&&action.actor!=='$actor'&&!(typeof action.actor==='string'&&action.actor.startsWith('$role.')&&next.behaviorGraph?.roles?.[action.actor.slice(6)])&&!next.actors.some(a=>a.id===action.actor))&&!targetsRemoved(action.target)&&!(action.type==='emitter'&&!next.emitters?.some(e=>e.id===action.emitter))&&!(action.type==='ensemble'&&!next.ensemble)&&!(action.type==='input'&&action.actor==='$actor'&&!next.actors.some(a=>validBehaviorInput(next,a.id,action.input,action.value)));
  // Every action list (states, handlers, recipe callbacks) drops dead actions and the removed actor from reserve pools.
  const prune=list=>(list||[]).filter(keep).map(action=>action.type==='reserve'&&Array.isArray(action.pool)?{...action,pool:action.pool.filter(actor=>actor!==id)}:action);
  for(const state of Object.values(graph.states))state.actions=prune(state.actions);
  // Event filters that name the removed actor can never fire again. A role condition that names it, or a role
  // that went with its last candidate (held by nobody), now always or never holds: the condition is dropped when
  // it always holds, the edge or handler when it never does.
  const fixed=c=>{if(c?.role===undefined)return null;const gone=!next.behaviorGraph?.roles?.[c.role];if(!gone&&c.value!==id)return null;return gone?(c.op==='eq')===(c.value===null):c.op==='neq';};
  const never=e=>e.match?.actor===id||goneRoles.some(name=>e.match?.actor==='$role.'+name)||[].concat(e.when??[]).some(c=>fixed(c)===false);
  const unlink=e=>{const list=[].concat(e.when??[]),when=list.filter(c=>fixed(c)!==true);if(when.length!==list.length){if(when.length)e.when=when.length===1?when[0]:when;else delete e.when;}return e;};
  if(kind==='actor'){if(graph.edges)graph.edges=graph.edges.filter(e=>!never(e)).map(unlink);
   // Handlers whose filters now coincide become one: the later one's actions follow the earlier one's while they fit.
   if(graph.handlers){const seen=new Map();graph.handlers=graph.handlers.filter(h=>!never(h)).map(unlink).filter(h=>{const key=h.event+JSON.stringify([h.match??0,h.when??0]),first=seen.get(key);if(!first){seen.set(key,h);return true;}if(first.actions.length+h.actions.length<=16)first.actions=[...first.actions,...h.actions];return false;});}}
  for(const handler of graph.handlers||[])handler.actions=prune(handler.actions);
  for(const activity of Object.values(graph.activities||{})){for(const key of ['onStart','onSuccess','onFailure'])activity[key]=prune(activity[key]);for(const variant of [...activity.variants,...activity.failureVariants||[]])if(variant.onSuccess)variant.onSuccess=prune(variant.onSuccess);}
 }
 // A release whose reservation no longer exists goes too.
 const lists=g=>[...Object.values(g.states).map(st=>st.actions),...(g.handlers||[]).map(h=>h.actions),...Object.values(g.activities||{}).flatMap(r=>[r.onStart,r.onSuccess,r.onFailure,...[...r.variants,...r.failureVariants||[]].map(v=>v.onSuccess)])].filter(Array.isArray);
 if(kind==='actor'&&goneRoles.length&&next.behaviorGraph){const g=next.behaviorGraph,reserves=new Set(lists(g).flat().filter(x=>x.type==='reserve').map(x=>x.id)),live=x=>!(x.type==='release'&&x.id!==undefined&&!reserves.has(x.id));for(const st of Object.values(g.states))st.actions=st.actions.filter(live);for(const h of g.handlers||[])h.actions=h.actions.filter(live);for(const r of Object.values(g.activities||{})){for(const key of ['onStart','onSuccess','onFailure'])if(r[key])r[key]=r[key].filter(live);for(const v of [...r.variants,...r.failureVariants||[]])if(v.onSuccess)v.onSuccess=v.onSuccess.filter(live);}}
 if(next.lighting?.emitter&&!next.emitters?.some(e=>e.id===next.lighting.emitter)){delete next.lighting.emitter;next.lighting.enabled=false;}
 return next;
}
