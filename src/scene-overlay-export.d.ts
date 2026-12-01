import type {SceneDocument,CharacterPack} from './schema.js';
import type {SceneLibrary,SceneOverlay,LibraryPackReference} from './scene-compose.js';
export interface SceneSplitPlan {
  /** The pack the scenes share and the scene whose version becomes the library's base. */
  character:{id:string;pack:string;base:string};
  /** Prop packs taken whole from the base scene. A scene uses this library only when it has every listed pack and at
   * least one of them is identical to the base scene's version; it then derives the other listed packs from it.
   * Otherwise it keeps all of them as scene-only packs. */
  props?:{id:string;packs:string[];base:string};
}
/** `deep` also inherits equal values deeper inside changed map entries. */
export function derivePack(pack:CharacterPack,base:Record<string,unknown>,reference:{library:string;pack:string;deep?:boolean}):LibraryPackReference;
/** Smallest RFC 7386 merge patch from `base` to `value`. */
export function patchFrom(base:unknown,value:unknown):unknown;
/** Apply an RFC 7386 merge patch, keeping the base's key order. */
export function applyMergePatch<T>(base:T,patch:unknown):T;
/** Split scenes into libraries and overlays. Throws unless every overlay resolves to its scene's exact JSON. */
export function splitScenes(scenes:Record<string,SceneDocument>,plan:SceneSplitPlan):{libraries:SceneLibrary[];overlays:Record<string,SceneOverlay>};
