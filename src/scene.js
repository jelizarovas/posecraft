import {BottleFluid} from './bottle-fluid.js';
import {AnyCampfireEnsemble} from './ensemble-legacy.js';
import {SceneController as CoreSceneController} from './scene-controller.js';
export {STEP,compilePack} from './scene-controller.js';

/** Every optional simulation provider, loaded eagerly for synchronous callers. */
export const sceneProviders=Object.freeze({ensembleFactory:AnyCampfireEnsemble,fluidFactory:BottleFluid});

/**
 * Full synchronous controller: plays any scene, including ensembles and fluids. Bundles that
 * should not carry those modules use `scene-controller.js` with `loadSceneProviders()`.
 */
export class SceneController extends CoreSceneController {
  constructor(document,options={}){super(document,{...sceneProviders,...options});}
}
