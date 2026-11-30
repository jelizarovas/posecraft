import {supportsIllustration} from '@posecraft/runtime';
import {applyMotionLayers,ActorBehaviorRuntime} from '@posecraft/runtime/features';
import {SceneObjects} from '../src/scene-objects.js';
import {PropGameRuntime} from '../src/prop-games.js';
import {applyContacts} from '../src/contacts.js';
import {kernelNeeded} from '../src/kernel-refs.js';

/**
 * Base optional providers for Studio and the showcase gallery. Heavy opt-in
 * kernel, locomotion and state entries load lazily only for scenes that
 * declare `graph-*` capabilities, so non-kernel bundles do not carry them.
 * Like the website entry, ensemble and fluid providers load only for scenes
 * that have an ensemble or fluid.
 */
export const basePreviewFeatures=Object.freeze({
 motionLayerSolver:applyMotionLayers,
 actorBehaviorFactory:ActorBehaviorRuntime,
 objectFactory:SceneObjects,
 gameFactory:PropGameRuntime,
 contactSolver:applyContacts,
});

export const previewFeatures=basePreviewFeatures;

const previewSupportProbe=Object.freeze({...basePreviewFeatures,fluidFactory:true,ensembleFactory:true,kernelFactory:true,gazeFactory:true,locomotionFactory:true});
/** Whether `@posecraft/runtime` can play this scene once any required lazy providers are loaded. */
export const canUseIllustrationPreview=scene=>supportsIllustration(scene,previewSupportProbe);

export const needsKernelPreview=scene=>!!scene&&(kernelNeeded(scene)||!!scene.gaze?.length||!!scene.locomotion?.length);
export const needsLocomotionPreview=scene=>!!scene&&(!!scene.locomotion?.length||!!scene.requiredFeatures?.includes?.('graph-locomotion'));

let cachedKernel=null,kernelPromise=null;
let cachedLocomotion=null,locomotionPromise=null;
let cachedState=null,statePromise=null;
let cachedEnsemble=null,ensemblePromise=null;
let cachedFluid=null,fluidPromise=null;

export function currentPreviewFeatures(scene){
 if(scene?.ensemble&&!cachedEnsemble||scene?.fluid&&!cachedFluid)return null;
 const scoped=scene?.ensemble||scene?.fluid?Object.freeze({...basePreviewFeatures,...(scene.ensemble?cachedEnsemble:{}),...(scene.fluid?cachedFluid:{})}):basePreviewFeatures;
 if(!needsKernelPreview(scene))return scoped;
 if(!cachedKernel||!cachedState)return null;
 if(needsLocomotionPreview(scene)&&!cachedLocomotion)return null;
 return Object.freeze({...scoped,...cachedKernel,...(cachedLocomotion||{}),...cachedState});
}

export async function loadPreviewFeatures(scene){
 const tasks=[];
 if(scene?.ensemble&&!cachedEnsemble){
  ensemblePromise??=import('../src/ensemble-legacy.js').then(m=>(cachedEnsemble={ensembleFactory:m.AnyCampfireEnsemble}),error=>{ensemblePromise=null;throw error;});
  tasks.push(ensemblePromise);
 }
 if(scene?.fluid&&!cachedFluid){
  fluidPromise??=import('../src/bottle-fluid.js').then(m=>(cachedFluid={fluidFactory:m.BottleFluid}),error=>{fluidPromise=null;throw error;});
  tasks.push(fluidPromise);
 }
 if(!needsKernelPreview(scene)){if(tasks.length)await Promise.all(tasks);return currentPreviewFeatures(scene);}
 if(!cachedKernel){
  kernelPromise??=import('@posecraft/runtime/kernel').then(m=>(cachedKernel=m.kernelFeatures),error=>{kernelPromise=null;throw error;});
  tasks.push(kernelPromise);
 }
 if(!cachedState){
  statePromise??=import('@posecraft/runtime/state').then(m=>(cachedState=m.stateFeatures),error=>{statePromise=null;throw error;});
  tasks.push(statePromise);
 }
 if(needsLocomotionPreview(scene)&&!cachedLocomotion){
  locomotionPromise??=import('@posecraft/runtime/locomotion').then(m=>(cachedLocomotion=m.locomotionFeatures),error=>{locomotionPromise=null;throw error;});
  tasks.push(locomotionPromise);
 }
 if(tasks.length)await Promise.all(tasks);
 return currentPreviewFeatures(scene);
}
