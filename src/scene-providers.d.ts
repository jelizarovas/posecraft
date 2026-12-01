import type {SceneDocument} from './schema.js';
import type {SceneProviders} from './scene.js';
/** Providers this scene needs, or null while any of them is still unloaded. */
export function currentSceneProviders(document:SceneDocument):SceneProviders|null;
/** Load the ensemble/fluid providers this scene needs; a scene without either loads nothing. */
export function loadSceneProviders(document:SceneDocument):Promise<SceneProviders>;
