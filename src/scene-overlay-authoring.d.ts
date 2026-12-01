import type {SceneDocument} from './schema.js';
import type {SceneLibrary,SceneOverlay} from './scene-compose.js';

export const SHARED_SCENES_FORMAT:'posecraft-shared-scenes';
/** Libraries by id and overlays by scene name. */
export interface SharedScenesWorkspace {libraries:Record<string,SceneLibrary>;overlays:Record<string,SceneOverlay>}
/** A saved set: the library and overlay documents unchanged, in one file. */
export interface SharedScenesFile {format:'posecraft-shared-scenes';version:1;libraries:SceneLibrary[];overlays:Record<string,SceneOverlay>}
export function sharedSceneKind(doc:unknown):'library'|'overlay'|'set'|null;
/** Open libraries, overlays (named by file: `<scene>.overlay.json`) and saved sets. Other files are skipped. */
export function openSharedScenes(files:{name:string;doc:unknown}[]):{workspace:SharedScenesWorkspace;skipped:string[]};
export function sharedSceneNames(workspace:SharedScenesWorkspace):string[];
export function resolveSharedScene(workspace:SharedScenesWorkspace,name:string):SceneDocument;
export function sharedSceneReferences(workspace:SharedScenesWorkspace,name:string):Record<string,string[]>;
export function scenesUsingLibrary(workspace:SharedScenesWorkspace,id:string):string[];
/** Whether `edited` differs from `baseline`, ignoring `revision`. */
export function hasSceneEdits(baseline:SceneDocument,edited:SceneDocument):boolean;
/** Commit an edited scene to its overlay (patches) or to the shared libraries (rehashed; every overlay updated). */
export function commitSharedSceneEdit(workspace:SharedScenesWorkspace,name:string,edited:SceneDocument,options?:{target?:'overlay'|'library';baseline?:SceneDocument}):{workspace:SharedScenesWorkspace;changedLibraries:string[];changedScenes:string[];sceneOnly:boolean};
export function saveSharedScenes(workspace:SharedScenesWorkspace):SharedScenesFile;
/** `<id>.library.json`, `<scene>.overlay.json` and resolved `<scene>.scene.json` texts. */
export function exportSharedScenes(workspace:SharedScenesWorkspace):Record<string,string>;
/** Point an overlay at changed libraries and drop its references to deleted library values (keeping its own keys).
 * Bare-id listings of a deleted joint or part are dropped; throws when the overlay has its own patch on one, naming `name` and the path. */
export function rebaseOverlay(overlay:SceneOverlay,libraries:Record<string,SceneLibrary>,name?:string):SceneOverlay;
