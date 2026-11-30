// Share the core chunks with the root entry so this opt-in entry does not split them.
import './index.js';
import {LocomotionRuntime} from '../../../src/locomotion.js';

/** Opt-in root locomotion (`scene.locomotion` and `moveTo`). Combine with `illustrationFeatures`. */
export const locomotionFeatures=/* @__PURE__ */ Object.freeze({locomotionFactory:LocomotionRuntime});
export {LocomotionRuntime};
