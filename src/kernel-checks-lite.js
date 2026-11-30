// Lite schema hooks for size-budgeted builds. Each kernel construct needs its own declared
// `graph-*` capability here, which also makes the controller require the kernel provider;
// its full validator (`validateKernelDocument`) checks every construct before playback.
import {roleRef} from './kernel-refs.js';
const list=v=>Array.isArray(v)?v:[],kinds={role:'roles',reserve:'roles',release:'roles',broadcast:'broadcast',lookAt:'gaze',moveTo:'locomotion',cancelMotion:'locomotion',cancelActivity:'commands',contact:'contacts',say:'commands',timer:'timers',cancelTimer:'timers'};
const error=(doc,f)=>doc.requiredFeatures?.includes?.('graph-'+f)?'':'Unknown behavior action or undeclared graph-'+f+'.',flag=(doc,check,used,f)=>{if(used)check(!error(doc,f),'requiredFeatures',error(doc,f));};
export const kernelActionError=(doc,a)=>error(doc,kinds[a.type]??(roleRef.test(a.actor)?'roles':'commands'));
export function kernelGraphCheck(doc,g,check){const edges=[...list(g.edges),...list(g.handlers)];flag(doc,check,g.roles!==undefined||edges.some(e=>[].concat(e?.when??[]).some(c=>c?.role!==undefined)),'roles');flag(doc,check,edges.some(e=>e?.match!==undefined),'commands');flag(doc,check,list(g.handlers).some(h=>h?.when!==undefined),'conditions');}
export function validateKernelScene(doc,check){const contacts=list(doc.contacts);for(const [key,f] of [['anchors','anchors'],['gaze','gaze'],['locomotion','locomotion']])flag(doc,check,doc[key]!==undefined,f);flag(doc,check,contacts.some(c=>roleRef.test(c?.actor)||roleRef.test(c?.target?.actor)),'roles');flag(doc,check,contacts.some(c=>[c?.gate,c?.threshold,c?.onSatisfied,c?.timeout].some(v=>v!==undefined)),'contacts');}
