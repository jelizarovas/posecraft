import {LocomotionRuntime} from '../../../src/locomotion.js';

/** Opt-in root locomotion (`scene.locomotion`, `moveTo`, `cancelMotion`). It needs the command kernel:
 * pass `{...kernelFeatures, ...locomotionFeatures}` (kernelFeatures from `@posecraft/runtime/kernel`). */
export const locomotionFeatures=/* @__PURE__ */ Object.freeze({locomotionFactory:LocomotionRuntime});
export {LocomotionRuntime};
