import {BehaviorKernel} from '../../../src/behavior-kernel.js';
import {GazeRuntime} from '../../../src/gaze.js';
import {validateKernelDocument,assertKernelDocument} from '../../../src/kernel-validation.js';

/** Opt-in graph kernel: roles, reservations, broadcasts, command completions, speech,
 * switchable contacts and gaze. It validates kernel constructs before playback. */
export const kernelFeatures=/* @__PURE__ */ Object.freeze({kernelFactory:BehaviorKernel,gazeFactory:GazeRuntime});
export {BehaviorKernel,GazeRuntime,validateKernelDocument,assertKernelDocument};
