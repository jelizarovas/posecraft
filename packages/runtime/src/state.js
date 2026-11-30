// Share the core chunks with the root entry so this opt-in entry does not split them.
import './index.js';
import {captureGameState,restoreGameState,validateGameState,gameSceneSignature} from '../../../src/game-state.js';

/** Opt-in semantic saves: `controller.snapshot()` and `controller.restore(state)`. */
export const stateFeatures=/* @__PURE__ */ Object.freeze({gameState:Object.freeze({capture:captureGameState,restore:restoreGameState})});
export {captureGameState,restoreGameState,validateGameState,gameSceneSignature};
