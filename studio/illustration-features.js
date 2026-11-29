import {applyMotionLayers,ActorBehaviorRuntime} from '@posecraft/runtime/features';
import {SceneObjects} from '../src/scene-objects.js';
import {PropGameRuntime} from '../src/prop-games.js';
import {BottleFluid} from '../src/bottle-fluid.js';
import {CampfireEnsemble} from '../src/ensemble.js';
import {applyContacts} from '../src/contacts.js';

/**
 * The optional providers an exported scene can load (see src/illustration-entry.js),
 * installed eagerly so Studio and the showcase preview scenes on the same
 * `@posecraft/runtime` controller that their website export uses.
 */
export const previewFeatures=Object.freeze({motionLayerSolver:applyMotionLayers,actorBehaviorFactory:ActorBehaviorRuntime,objectFactory:SceneObjects,gameFactory:PropGameRuntime,fluidFactory:BottleFluid,ensembleFactory:CampfireEnsemble,contactSolver:applyContacts});
