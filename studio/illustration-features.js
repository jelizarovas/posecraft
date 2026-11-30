import {supportsIllustration} from '@posecraft/runtime';
import {applyMotionLayers,ActorBehaviorRuntime} from '@posecraft/runtime/features';
import {SceneObjects} from '../src/scene-objects.js';
import {PropGameRuntime} from '../src/prop-games.js';
import {BottleFluid} from '../src/bottle-fluid.js';
import {AnyCampfireEnsemble} from '../src/ensemble-legacy.js';
import {applyContacts} from '../src/contacts.js';
import {kernelNeeded} from '../src/kernel-refs.js';

/**
 * Base optional providers for Studio and the showcase gallery. Heavy opt-in
 * kernel, locomotion and state entries load lazily only for scenes that
 * declare `graph-*` capabilities, so non-kernel bundles do not carry them.
 */
export const basePreviewFeatures=Object.freeze({
 motionLayerSolver:applyMotionLayers,
 actorBehaviorFactory:ActorBehaviorRuntime,
 objectFactory:SceneObjects,
 gameFactory:PropGameRuntime,
 fluidFactory:BottleFluid,
 ensembleFactory:AnyCampfireEnsemble,
 contactSolver:applyContacts,
});

export const previewFeatures=basePreviewFeatures;

const previewSupportProbe=Object.freeze({...basePreviewFeatures,kernelFactory:true,gazeFactory:true,locomotionFactory:true});
/** Whether `@posecraft/runtime` can play this scene once any required lazy providers are loaded. */
export const canUseIllustrationPreview=scene=>supportsIllustration(scene,previewSupportProbe);

export const needsKernelPreview=scene=>!!scene&&(kernelNeeded(scene)||!!scene.gaze?.length||!!scene.locomotion?.length);
export const needsLocomotionPreview=scene=>!!scene&&(!!scene.locomotion?.length||!!scene.requiredFeatures?.includes?.('graph-locomotion'));

let cachedKernel=null,kernelPromise=null;
let cachedLocomotion=null,locomotionPromise=null;
let cachedState=null,statePromise=null;

export function currentPreviewFeatures(scene){
 if(!needsKernelPreview(scene))return basePreviewFeatures;
 if(!cachedKernel||!cachedState)return null;
 if(needsLocomotionPreview(scene)&&!cachedLocomotion)return null;
 return Object.freeze({...basePreviewFeatures,...cachedKernel,...(cachedLocomotion||{}),...cachedState});
}

export async function loadPreviewFeatures(scene){
 if(!needsKernelPreview(scene))return basePreviewFeatures;
 const tasks=[];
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
