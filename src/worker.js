import {sceneProviders} from './scene.js';
import {WorkerSceneController as CoreWorkerSceneController} from './worker-controller.js';

/**
 * Full worker client: the main-thread first frame can play any scene. Bundles that should not
 * carry ensemble/fluid code use `worker-controller.js` with `loadSceneProviders()`.
 */
export class WorkerSceneController extends CoreWorkerSceneController {
 constructor(document,options={}){super(document,{...sceneProviders,...options});}
}
