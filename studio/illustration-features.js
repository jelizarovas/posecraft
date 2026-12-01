import {supportsIllustration} from '@posecraft/runtime';
import {applyMotionLayers,ActorBehaviorRuntime} from '@posecraft/runtime/features';
import {SceneObjects} from '../src/scene-objects.js';
import {PropGameRuntime} from '../src/prop-games.js';
import {applyContacts} from '../src/contacts.js';
import {kernelNeeded} from '../src/kernel-refs.js';
import {currentSceneProviders,loadSceneProviders} from '../src/scene-providers.js';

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

export function currentPreviewFeatures(scene){
 const providers=currentSceneProviders(scene);
 if(!providers)return null;
 const scoped=scene?.ensemble||scene?.fluid?Object.freeze({...basePreviewFeatures,...providers}):basePreviewFeatures;
 if(!needsKernelPreview(scene))return scoped;
 if(!cachedKernel||!cachedState)return null;
 if(needsLocomotionPreview(scene)&&!cachedLocomotion)return null;
 return Object.freeze({...scoped,...cachedKernel,...(cachedLocomotion||{}),...cachedState});
}

export async function loadPreviewFeatures(scene){
 const tasks=[];
 if(!currentSceneProviders(scene))tasks.push(loadSceneProviders(scene));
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
