import {validBehaviorInput} from './behaviors.js';
import {validateDocument} from './schema.js';

// Removing a scene item removes what named it and nothing else. Lists that name it (pools, broadcast
// recipients, receivers) lose that entry; actions, conditions and records whose subject is gone go with it;
// a role that loses its last candidate is deleted with everything that names it. Where the remaining actors'
// behavior cannot be kept unambiguously, the removal is refused with a message and the document is unchanged.
const refuse=message=>{throw new Error('Cannot remove: '+message);};
const errorKeys=doc=>(validateDocument(doc).errors||[]).map(e=>e.path+': '+e.message);

export function removeSceneEntity(document,kind,id){
 const field={actor:'actors',prop:'props',emitter:'emitters',object:'objects'}[kind];if(!field)throw new Error('Unknown scene item.');
 const next=structuredClone(document);if(!next[field]?.some(n=>n.id===id))throw new Error('Missing scene item.');next[field]=next[field].filter(n=>n.id!==id);
 const actorGone=kind==='actor';
 if(next.game){
  if(actorGone&&next.game.actors)delete next.game.actors[id];
  if(next.game.anchors)next.game.anchors=Object.fromEntries(Object.entries(next.game.anchors).filter(([,target])=>!(actorGone&&target.type==='joint'&&target.actor===id)&&!(kind==='prop'&&target.type==='prop'&&target.prop===id)&&!(kind==='object'&&target.type==='object'&&target.object===id)));
 }
 if(kind==='prop'&&next.contacts)next.contacts=next.contacts.filter(c=>c.target.type!=='prop'||c.target.prop!==id);
 if(kind==='object'){
  if(next.contacts)next.contacts=next.contacts.filter(c=>c.target.type!=='object'||c.target.object!==id);
  if(next.objectGames)next.objectGames=next.objectGames.filter(game=>game.object!==id);
  for(const prop of next.props||[])if(prop.attachment?.type==='object'&&prop.attachment.object===id)delete prop.attachment;
 }
 if(actorGone){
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
  removeActorPresentation(next,id);
 }
 // Kernel records (gaze rigs, walk profiles, anchors, roles, target clicks) never outlive what they name.
 const targetsRemoved=t=>!!t&&(actorGone&&['actor','joint'].includes(t.type)&&t.actor===id||kind==='prop'&&t.type==='prop'&&t.prop===id||kind==='object'&&t.type==='object'&&t.object===id);
 if(actorGone){if(next.gaze)next.gaze=next.gaze.filter(e=>e.actor!==id);if(next.locomotion)next.locomotion=next.locomotion.filter(e=>e.actor!==id);}
 if(next.anchors)next.anchors=Object.fromEntries(Object.entries(next.anchors).filter(([,t])=>!targetsRemoved(t)));
 // A walker's spot for an anchor goes with the anchor.
 for(const e of next.locomotion||[])if(e.spots){for(const name of Object.keys(e.spots))if(!Object.hasOwn(next.anchors||{},name))delete e.spots[name];if(!Object.keys(e.spots).length)delete e.spots;}
 if(kind!=='actor'&&next.interactions)next.interactions=next.interactions.filter(b=>!(kind==='prop'&&b.prop===id||kind==='object'&&b.object===id));
 const roles=next.behaviorGraph?.roles,heldRoles=Object.keys(roles||{});
 if(actorGone&&roles)for(const [name,role] of Object.entries(roles)){if(role.initial===id)role.initial=null;if(role.candidates?.includes(id)){role.candidates=role.candidates.filter(a=>a!==id);if(!role.candidates.length)delete roles[name];}}
 const goneRoles=new Set(heldRoles.filter(name=>!roles[name])),roleGone=ref=>typeof ref==='string'&&ref.startsWith('$role.')&&goneRoles.has(ref.slice(6));
 // A reference that can no longer resolve: the removed actor itself or a deleted role.
 const lost=ref=>actorGone&&ref===id||roleGone(ref);
 // Contacts bound to a deleted role go too; so do sensors that read a deleted role.
 if(goneRoles.size&&next.contacts)next.contacts=next.contacts.filter(c=>!lost(c.actor)&&!lost(c.target?.actor));
 if(goneRoles.size)for(const s of next.actorBehaviors||[])for(const key of ['sensors','outputs'])if(s[key])s[key]=s[key].filter(b=>!(typeof b.source==='string'&&b.source.startsWith('role.')&&goneRoles.has(b.source.slice(5))));
 const contactIds=new Set((next.contacts||[]).map(c=>c.id)),contactGone=name=>name!==undefined&&(document.contacts||[]).some(c=>c.id===name)&&!contactIds.has(name);
 const anchorGone=t=>t?.type==='anchor'&&Object.hasOwn(document.anchors||{},t.name)&&!Object.hasOwn(next.anchors||{},t.name);
 const scopes=next.actorBehaviors||[],noActors=!next.actors.length;
 if(actorGone&&next.behaviorGraph?.activities)for(const [key,activity]of Object.entries(next.behaviorGraph.activities))if(activity.actor===id)delete next.behaviorGraph.activities[key];
 for(const graph of [next.behaviorGraph,...scopes.map(s=>s.graph)].filter(Boolean)){
  const scene=graph===next.behaviorGraph,recipes=scene?graph.activities:next.behaviorGraph?.activities;
  // A scene-graph `$actor` command needs an actor of the right kind to be left.
  const orphan=a=>scene&&a.actor==='$actor'&&(noActors||['moveTo','cancelMotion'].includes(a.type)&&!next.locomotion?.length||a.type==='lookAt'&&!next.gaze?.length);
  const dead=a=>orphan(a)||lost(a.actor)||a.type==='role'&&goneRoles.has(a.role)||a.type==='object'&&(lost(a.command?.actor)||lost(a.command?.from)||kind==='object'&&a.command?.object===id)||a.type==='perform'&&!recipes?.[a.activity]
   ||a.actor&&a.actor!=='$actor'&&!String(a.actor).startsWith('$role.')&&!next.actors.some(x=>x.id===a.actor)||targetsRemoved(a.target)||lost(a.target?.actor)||anchorGone(a.target)||a.type==='contact'&&contactGone(a.contact)
   ||a.type==='emitter'&&!next.emitters?.some(e=>e.id===a.emitter)||a.type==='ensemble'&&!next.ensemble||a.type==='input'&&a.actor==='$actor'&&!next.actors.some(x=>validBehaviorInput(next,x.id,a.input,a.value));
  // Pools and broadcast recipients drop a removed actor named literally; a broadcast with nobody left goes.
  // A deleted role in a reserve, an assignRole or a broadcast's recipients still decides what happens at runtime
  // (an atomic reservation, a candidate filter, an unbound-role failure), so those removals are refused.
  const roleUse=what=>refuse(`removing "${id}" deletes the role "${[...goneRoles].join('", "')}", which ${what} still uses. Change that first.`);
  const clean=a=>{if(dead(a))return null;a={...a};
   if(a.type==='reserve'){if(a.roles.some(r=>goneRoles.has(r)))roleUse(`the "${a.id}" reservation`);if(Array.isArray(a.pool))a.pool=a.pool.filter(v=>!(actorGone&&v===id));}
   if(a.type==='broadcast'){const label=`the "${a.event}" broadcast`;if(goneRoles.has(a.assignRole)||[...(Array.isArray(a.target)?a.target:[]),...(a.exclude||[])].some(roleGone))roleUse(label);
    if(Array.isArray(a.target)){a.target=a.target.filter(v=>!(actorGone&&v===id));if(!a.target.length)return null;}if(a.exclude){a.exclude=a.exclude.filter(v=>!(actorGone&&v===id));if(!a.exclude.length)delete a.exclude;}if(scene&&noActors)return null;}
   return a;};
  const prune=list=>(list||[]).map(clean).filter(Boolean);
  for(const state of Object.values(graph.states))state.actions=prune(state.actions);
  // A role condition naming the removed actor or a deleted role now always or never holds: the condition goes
  // when it always holds, the edge or handler when it never does. So does a filter on a lost actor or contact.
  // Only a literal compared value (null or an actor id) collapses statically: `$actor` and `$role.*` can resolve
  // to null at runtime, so a deleted role compared with them is refused.
  const fixed=c=>{if(c?.role===undefined)return null;const gone=goneRoles.has(c.role);if(!gone&&!(actorGone&&c.value===id))return null;
   if(gone&&typeof c.value==='string'&&c.value.startsWith('$'))roleUse(`a condition comparing it with "${c.value}"`);return gone?(c.op==='eq')===(c.value===null):c.op==='neq';};
  const never=e=>lost(e.match?.actor)||contactGone(e.match?.contact)||[].concat(e.when??[]).some(c=>fixed(c)===false);
  const unlink=e=>{const list=[].concat(e.when??[]),when=list.filter(c=>fixed(c)!==true);if(when.length!==list.length){if(when.length)e.when=when.length===1?when[0]:when;else delete e.when;}return e;};
  if(graph.edges)graph.edges=graph.edges.filter(e=>!never(e)).map(unlink);
  if(graph.handlers){graph.handlers=graph.handlers.filter(h=>!never(h)).map(unlink);
   // Two handlers whose filters now coincide would have to be merged or reordered; refuse instead.
   const seen=new Map();for(const [i,h] of graph.handlers.entries()){const key=h.event+JSON.stringify([h.match??0,h.when??0]);if(seen.has(key))refuse(`removing "${id}" would leave two "${h.event}" handlers (${seen.get(key)+1} and ${i+1}${scene?' in the scene graph':' in an actor graph'}) with the same filter. Edit one of their conditions first.`);seen.set(key,i);}}
  for(const handler of graph.handlers||[])handler.actions=prune(handler.actions);
  for(const activity of Object.values(graph.activities||{})){for(const key of ['onStart','onSuccess','onFailure'])activity[key]=prune(activity[key]);for(const variant of [...activity.variants,...activity.failureVariants||[]])if(variant.onSuccess)variant.onSuccess=prune(variant.onSuccess);}
  // A release or cancelTimer whose reserve or timer went with the cleanup goes too.
  const lists=[...Object.values(graph.states).map(s=>s.actions),...(graph.handlers||[]).map(h=>h.actions),...Object.values(graph.activities||{}).flatMap(r=>[r.onStart,r.onSuccess,r.onFailure,...[...r.variants,...r.failureVariants||[]].map(v=>v.onSuccess)])].filter(Array.isArray);
  const owned=type=>new Set(lists.flat().filter(a=>a.type===type).map(a=>a.id)),reserves=owned('reserve'),timers=owned('timer');
  const live=a=>!(a.type==='release'&&a.id!==undefined&&!reserves.has(a.id)||a.type==='cancelTimer'&&!timers.has(a.id));
  for(const list of lists){const kept=list.filter(live);list.splice(0,list.length,...kept);}
 }
 if(next.lighting?.emitter&&!next.emitters?.some(e=>e.id===next.lighting.emitter)){delete next.lighting.emitter;next.lighting.enabled=false;}
 // Nothing is edited on top of an invalid document, and whatever the cleanup cannot make valid is refused.
 const list=errors=>errors.slice(0,3).join('; ')+(errors.length>3?'; …':'');
 const input=errorKeys(document);if(input.length)refuse(`the scene is already invalid (${list(input)}). Fix it first.`);
 const output=errorKeys(next);if(output.length)refuse(`"${id}" is still referenced (${list(output)}).`);
 return next;
}
// Material lighting, host transitions and transition matches name actors for the remaining actors' looks.
function removeActorPresentation(next,id){
 const light=next.materialLighting;
 if(light){
  if(light.weight?.actor===id)refuse(`"${id}" drives the material lighting weight. Choose another weight channel first.`);
  if(light.actors)light.actors=light.actors.filter(a=>a!==id);
  for(const [i,l] of (light.lights||[]).entries()){
   if(l.actor===id)refuse(`material light ${i+1} follows "${id}". Detach the light first.`);
   if(l.gains?.some(g=>g.actor===id))refuse(`material light ${i+1} takes its gain from "${id}". Remove that gain first.`);
   if(l.actors)l.actors=l.actors.filter(a=>a!==id);
   for(const key of ['emission','highlights'])if(l[key]?.actor===id)delete l[key];
  }
 }
 if(next.hostTransition?.actors){next.hostTransition.actors=next.hostTransition.actors.filter(b=>b.actor!==id);if(!next.hostTransition.actors.length)delete next.hostTransition;}
 for(const [key,recipe] of Object.entries(next.behaviorGraph?.activities||{}))if(recipe.actor!==id&&recipe.transition?.match?.actor===id)refuse(`the "${key}" activity times its transition from "${id}". Change its transition match first.`);
}
