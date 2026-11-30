// Share the core chunks with the root entry so this opt-in entry does not split them.
import './index.js';
import {BehaviorKernel} from '../../../src/behavior-kernel.js';
import {GazeRuntime} from '../../../src/gaze.js';

/** Opt-in graph kernel: roles, reservations, broadcasts, command completions, speech,
 * switchable contacts and gaze. It validates kernel constructs before playback. */
export const kernelFeatures=/* @__PURE__ */ Object.freeze({kernelFactory:BehaviorKernel,gazeFactory:GazeRuntime});
export {BehaviorKernel,GazeRuntime};
