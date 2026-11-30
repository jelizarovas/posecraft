import type {IllustrationProviders} from './index.js';
export const kernelFeatures:Readonly<Required<Pick<IllustrationProviders,'kernelFactory'|'gazeFactory'>>>;
export {BehaviorKernel} from './types/behavior-kernel.js';
export {GazeRuntime} from './types/gaze.js';
export type {GazeRig,GazeState,KernelEvent} from './types/gaze.js';
export type {ContactActivation} from './types/behavior-kernel.js';
export type {KernelTarget,KernelAction,ActorRef,BehaviorMatch,RoleCondition} from './types/behaviors.js';
export {validateKernelDocument,assertKernelDocument} from './types/kernel-validation.js';
