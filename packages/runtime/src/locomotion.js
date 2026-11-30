import {LocomotionRuntime} from '../../../src/locomotion.js';
import {validateLocomotion,assertLocomotion} from '../../../src/locomotion-validation.js';

/** Opt-in root locomotion (`scene.locomotion`, `moveTo`, `cancelMotion`). It needs the command kernel:
 * pass `{...kernelFeatures, ...locomotionFeatures}` (kernelFeatures from `@posecraft/runtime/kernel`).
 * It validates `scene.locomotion` profiles itself (`validateLocomotion`), so the kernel entry does not carry that check. */
export const locomotionFeatures=/* @__PURE__ */ Object.freeze({locomotionFactory:LocomotionRuntime});
export {LocomotionRuntime,validateLocomotion,assertLocomotion};
