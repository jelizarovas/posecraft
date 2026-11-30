import type {IllustrationProviders} from './index.js';
export const stateFeatures:Readonly<Required<Pick<IllustrationProviders,'gameState'>>>;
export {captureGameState,restoreGameState,validateGameState,gameSceneSignature} from './types/game-state.js';
export type {GameSceneSnapshot} from './types/game-state.js';
