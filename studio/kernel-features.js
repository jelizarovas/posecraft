import {roleRef,contactPacks} from '../src/kernel-refs.js';
import {actorChoices} from '../src/kernel-targets.js';

export const KERNEL_FEATURES=[
 'graph-roles',
 'graph-broadcast',
 'graph-commands',
 'graph-gaze',
 'graph-locomotion',
 'graph-anchors',
 'graph-contacts',
 'graph-timers',
 'graph-conditions',
 'target-interactions',
];

const record=v=>v&&typeof v==='object'&&!Array.isArray(v);
const isRole=v=>typeof v==='string'&&roleRef.test(v);

/** Collect every action list across one behavior graph (states, handlers, activities). */
export function graphActionLists(g){
 if(!record(g))return [];
 return [
  ...Object.values(record(g.states)?g.states:{}).map(s=>s?.actions),
  ...(Array.isArray(g.handlers)?g.handlers:[]).map(h=>h?.actions),
  ...Object.values(record(g.activities)?g.activities:{}).flatMap(r=>[
   r?.onStart,
   r?.onSuccess,
   r?.onFailure,
   ...[...(r?.variants||[]),...(r?.failureVariants||[])].map(v=>v?.onSuccess),
  ]),
 ].filter(Array.isArray);
}

/** Collect every `reserve` action id declared in a scene behavior graph. */
export function reserveIds(g){
 return [...new Set(graphActionLists(g).flat().filter(a=>a?.type==='reserve'&&typeof a.id==='string').map(a=>a.id))];
}

/** Determine the exact set of kernel/target-interaction features needed by `doc`. */
export function requiredKernelFeatures(doc){
 const needed=new Set();
 const graphs=[
  record(doc.behaviorGraph)?doc.behaviorGraph:null,
  ...(Array.isArray(doc.actorBehaviors)?doc.actorBehaviors.map(s=>s?.graph):[]),
 ].filter(record);

 if(doc.behaviorGraph?.roles!==undefined)needed.add('graph-roles');
 if(doc.anchors!==undefined)needed.add('graph-anchors');
 if(doc.gaze!==undefined)needed.add('graph-gaze');
 if(doc.locomotion!==undefined)needed.add('graph-locomotion');

 for(const c of Array.isArray(doc.contacts)?doc.contacts:[]){
  if(!record(c))continue;
  if(isRole(c.actor)||isRole(c.target?.actor))needed.add('graph-roles');
  if([c.gate,c.threshold,c.onSatisfied,c.timeout].some(v=>v!==undefined))needed.add('graph-contacts');
 }

 for(const r of Object.values(record(doc.behaviorGraph?.activities)?doc.behaviorGraph.activities:{}))if(r?.hold!==undefined)needed.add('graph-commands');

 for(const b of Array.isArray(doc.interactions)?doc.interactions:[]){
  if(record(b)&&(b.prop!==undefined||b.object!==undefined))needed.add('target-interactions');
 }

 for(const s of Array.isArray(doc.actorBehaviors)?doc.actorBehaviors:[]){
  for(const b of s?.sensors||[])if(typeof b?.source==='string'&&b.source.startsWith('role.'))needed.add('graph-roles');
 }

 for(const g of graphs){
  for(const h of Array.isArray(g.handlers)?g.handlers:[]){
   if(h?.when!==undefined){
    needed.add('graph-conditions');
    if([].concat(h.when).some(c=>c?.role!==undefined))needed.add('graph-roles');
   }
   if(h?.match!==undefined){
    needed.add('graph-commands');
    if(isRole(h.match.actor))needed.add('graph-roles');
   }
  }
  for(const e of Array.isArray(g.edges)?g.edges:[]){
   if(e?.match!==undefined){
    needed.add('graph-commands');
    if(isRole(e.match.actor))needed.add('graph-roles');
   }
   if(e?.when?.role!==undefined)needed.add('graph-roles');
  }
  // An actor graph performing a scene recipe is a graph-commands construct, with or without a command ID.
  const actorGraph=g!==doc.behaviorGraph;
  for(const a of graphActionLists(g).flat()){
   if(!record(a))continue;
   if(actorGraph&&a.type==='perform')needed.add('graph-commands');
   if(['role','reserve','release'].includes(a.type))needed.add('graph-roles');
   else if(a.type==='broadcast')needed.add('graph-broadcast');
   else if(a.type==='lookAt')needed.add('graph-gaze');
   else if(['moveTo','cancelMotion'].includes(a.type))needed.add('graph-locomotion');
   else if(a.type==='contact')needed.add('graph-contacts');
   else if(['say','cancelActivity'].includes(a.type))needed.add('graph-commands');
   else if(['timer','cancelTimer'].includes(a.type))needed.add('graph-timers');
   if(a.id!==undefined&&['perform','object'].includes(a.type))needed.add('graph-commands');
   if(a.type==='object'&&(['actor','from'].some(k=>typeof a.command?.[k]==='string'&&/^\$/.test(a.command[k]))))needed.add('graph-commands');
   if(isRole(a.actor)||isRole(a.target?.actor)||isRole(a.command?.actor)||isRole(a.command?.from)||a.assignRole!==undefined)needed.add('graph-roles');
   if(Array.isArray(a.target)&&a.target.some(isRole))needed.add('graph-roles');
   if(Array.isArray(a.exclude)&&a.exclude.some(isRole))needed.add('graph-roles');
   if(a.target?.type==='anchor')needed.add('graph-anchors');
  }
 }
 return needed;
}

/**
 * Clean up empty optional kernel containers and sync `requiredFeatures` so
 * kernel capabilities are added when used and removed when no longer needed.
 */
export function syncKernelFeatures(doc){
 if(doc.behaviorGraph&&record(doc.behaviorGraph.roles)&&Object.keys(doc.behaviorGraph.roles).length===0)delete doc.behaviorGraph.roles;
 if(record(doc.anchors)&&Object.keys(doc.anchors).length===0)delete doc.anchors;
 if(Array.isArray(doc.gaze)&&doc.gaze.length===0)delete doc.gaze;
 if(Array.isArray(doc.locomotion)&&doc.locomotion.length===0)delete doc.locomotion;
 const needed=requiredKernelFeatures(doc);
 const base=(doc.requiredFeatures||[]).filter(f=>!KERNEL_FEATURES.includes(f));
 const next=[...new Set([...base,...needed])];
 if(next.length)doc.requiredFeatures=next;
 else delete doc.requiredFeatures;
 return doc;
}

/** Valid 3-joint contact chains for a single pack. */
export function packChains(pack){
 if(!pack)return [];
 const joints=pack.joints||[];
 return joints.flatMap(end=>{
  const lower=joints.find(j=>j.id===end.parent);
  const upper=lower&&joints.find(j=>j.id===lower.parent);
  return upper&&Math.hypot(lower.x,lower.y)>.001&&Math.hypot(end.x,end.y)>.001?[{upper:upper.id,lower:lower.id,end:end.id}]:[];
 });
}

/** Candidate packs for an actor ID, `$actor`, or `$role.<name>`. */
export function packsForRef(doc,ref,owner){
 if(!ref)return [];
 if(isRole(ref))return (contactPacks(doc,ref)||[]).filter(Boolean);
 const choices=actorChoices(doc,ref,{roles:doc.behaviorGraph?.roles,owner})||[];
 return choices.map(id=>doc.packs[doc.actors.find(a=>a.id===id)?.pack]).filter(Boolean);
}

/** Joint IDs present in every candidate pack for `ref`. */
export function commonJointsForRef(doc,ref,owner){
 const packs=packsForRef(doc,ref,owner);
 if(!packs.length)return [];
 if(ref==='$actor'&&!owner){
  const seen=new Set();
  return packs.flatMap(p=>p.joints).filter(j=>{if(seen.has(j.id))return false;seen.add(j.id);return true;});
 }
 return packs[0].joints.filter(j=>packs.every(p=>p.joints.some(x=>x.id===j.id)));
}

/** 3-joint chains present in every candidate pack for `ref`. */
export function commonChainsForRef(doc,ref){
 const packs=packsForRef(doc,ref);
 if(!packs.length)return [];
 return packChains(packs[0]).filter(c=>packs.every(p=>packChains(p).some(x=>x.upper===c.upper&&x.lower===c.lower&&x.end===c.end)));
}

/** Clips present in every candidate pack for `ref`. */
export function commonClipsForRef(doc,ref){
 const packs=packsForRef(doc,ref);
 if(!packs.length)return [];
 return Object.keys(packs[0].clips||{}).filter(id=>packs.every(p=>Object.hasOwn(p.clips||{},id)));
}

/** Build `<select>` `[value, label]` options for an actor picker, including `$role.*`. */
export function actorPickerOptions(doc,{owner=null,includeTrigger=true,includeRoles=true,includeNone=false,noneLabel='None',filter=null}={}){
 const out=[];
 if(includeNone)out.push(['',noneLabel]);
 const check=id=>!filter||filter(id);
 if(owner){
  if(includeTrigger&&check(owner))out.push(['$actor','$actor (this character)']);
  const a=doc.actors.find(x=>x.id===owner);
  if(a&&check(a.id))out.push([a.id,a.name]);
  return out;
 }
 if(includeTrigger&&doc.actors.some(a=>check(a.id)))out.push(['$actor','$actor (triggering actor)']);
 for(const a of doc.actors)if(check(a.id))out.push([a.id,a.name]);
 if(includeRoles&&record(doc.behaviorGraph?.roles)){
  for(const [name,r] of Object.entries(doc.behaviorGraph.roles)){
   const candidates=Array.isArray(r.candidates)?r.candidates:doc.actors.map(a=>a.id);
   if(candidates.length&&candidates.every(check))out.push(['$role.'+name,'$role.'+name]);
  }
 }
 return out;
}

/** All actor-graph variables across the scene, grouped with their inferred type. */
export function actorGraphVariables(doc){
 const map=new Map();
 for(const s of doc.actorBehaviors||[]){
  for(const [k,v] of Object.entries(s.graph?.variables||{})){
   const t=typeof v;
   if(!map.has(k))map.set(k,{type:t,consistent:true,sample:v});
   else if(map.get(k).type!==t)map.get(k).consistent=false;
  }
 }
 return [...map.entries()].filter(([,info])=>info.consistent).map(([name,info])=>({name,...info}));
}

export {roleRef};
