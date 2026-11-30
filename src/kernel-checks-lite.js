// Lite schema hooks for size-budgeted builds. A kernel construct only needs a declared
// kernel feature here, which makes the controller require the kernel provider; its
// full validator (`validateKernelDocument`) checks every construct before playback.
import {kernelNeeded} from './kernel-refs.js';
const error=doc=>kernelNeeded(doc)?'':'Unknown behavior action or undeclared graph-* feature.',flag=(doc,check,used)=>{if(used)check(!error(doc),'requiredFeatures',error(doc));};
export const kernelActionError=error;
export function kernelGraphCheck(doc,g,check){flag(doc,check,g.roles||[...(g.edges||[]),...(g.handlers||[])].some(e=>e?.match||e?.when?.role));}
export function validateKernelScene(doc,check){flag(doc,check,doc.anchors||doc.gaze||doc.locomotion||doc.contacts?.some?.(c=>/^\$/.test(c?.actor)||/^\$/.test(c?.target?.actor)||(c?.gate??c?.threshold??c?.onSatisfied??c?.timeout)!==undefined));}
