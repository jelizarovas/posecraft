// Core schema hooks for kernel constructs. Package and website builds alias this
// module to kernel-checks-lite.js; their kernel provider runs the full validator.
import {validateKernelScene as scene} from './kernel-validation.js';
import {validateLocomotion} from './locomotion-validation.js';
export {kernelGraphCheck,kernelActionError} from './kernel-validation.js';
export function validateKernelScene(doc,check){scene(doc,check);validateLocomotion(doc,check);}
