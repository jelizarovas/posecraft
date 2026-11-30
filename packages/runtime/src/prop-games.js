import {objectFeatures} from './objects.js';
import {PropGameRuntime,predictIntercept} from '../../../src/prop-games.js';

/** Opt-in providers for autonomous prop games (includes shared scene objects). */
export const propGameFeatures=/* @__PURE__ */ Object.freeze({
  ...objectFeatures,
  gameFactory:PropGameRuntime,
});
export {PropGameRuntime,predictIntercept};
