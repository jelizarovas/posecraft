import type {IllustrationProviders} from './index.js';
export const kernelFeatures:Readonly<Required<Pick<IllustrationProviders,'kernelFactory'|'gazeFactory'>>>;
export {BehaviorKernel} from './types/behavior-kernel.js';
export {GazeRuntime} from './types/gaze.js';
export {validateKernelDocument,assertKernelDocument} from './types/kernel-validation.js';
