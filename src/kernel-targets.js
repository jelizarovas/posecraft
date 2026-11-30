// Kernel target and actor-reference checks, shared by full validation and semantic saves.
import {roleRef} from './kernel-refs.js';
const record=v=>v&&typeof v==='object'&&!Array.isArray(v),keys=(v,k)=>record(v)&&Object.keys(v).every(x=>k.includes(x));
const fin=(v,a,b)=>Number.isFinite(v)&&v>=a&&v<=b,packOf=(doc,a)=>doc.packs?.[doc.actors.find(x=>x.id===a)?.pack];
const has=(doc,list,v)=>Array.isArray(doc[list])&&doc[list].some(n=>n?.id===v);
/** Actors an authored reference (`id`, `$actor` or `$role.<name>`) can resolve to, or null. */
export function actorChoices(doc,ref,{roles,owner}={}){
 if(ref==='$actor')return owner?[owner]:doc.actors.map(a=>a.id);const m=typeof ref==='string'&&roleRef.exec(ref);
 if(m)return record(roles?.[m[1]])?roles[m[1]].candidates||doc.actors.map(a=>a.id):null;return doc.actors.some(a=>a.id===ref)?[ref]:null;
}
// A scene-graph `$actor` may be any actor at run time, so one valid choice suffices.
export function refValid(doc,ref,ctx,valid=()=>true){const c=actorChoices(doc,ref,ctx);return !!c&&(ref==='$actor'&&!ctx.owner?c.some(valid):c.every(valid));}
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
