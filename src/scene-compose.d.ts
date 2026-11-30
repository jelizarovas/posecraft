import type {SceneDocument,CharacterPack,Joint,Part} from './schema.js';

export const OVERLAY_FORMAT:'posecraft-scene-overlay';
export const LIBRARY_FORMAT:'posecraft-library';

/** Copy the library value at the same path. */
export interface InheritValue {$inherit:true}
/** A library joint or part, optionally changed by an RFC 7386 merge patch (null removes a key). */
export type InheritItem={$inherit:string}&Record<string,unknown>;
/** Ordered joint or part entries: a library id, an inherited item with a patch, or a scene-only item. */
export type OverlayItem<T>=string|InheritItem|T;
/** A pack taken from a library. With no other keys it copies the whole library pack. Otherwise it has
 * exactly the listed keys, in the listed order; library keys that are not listed are left out. */
export type LibraryPackReference={$library:string;$pack:string}&{
  joints?:OverlayItem<Joint>[];parts?:OverlayItem<Part>[];
}&Record<string,unknown>;
export interface SceneOverlay {
  format:'posecraft-scene-overlay';
  version:1;
  /** Library id to the content hash the overlay was exported against. */
  libraries:Record<string,string>;
  /** A scene document whose packs may be library references. Key order is kept. */
  scene:Omit<SceneDocument,'packs'>&{packs:Record<string,CharacterPack|LibraryPackReference>};
}
export interface SceneLibrary {
  format:'posecraft-library';
  version:1;
  id:string;
  /** contentHash(JSON.stringify(library without hash)). */
  hash:string;
  packs:Record<string,Partial<CharacterPack>&Record<string,unknown>>;
}
/** `h64-` and 16 hex digits. Detects edited or mismatched libraries; not a security boundary. */
export function contentHash(text:string):string;
export function libraryHash(library:Omit<SceneLibrary,'hash'>&{hash?:string}):string;
export function createLibrary(id:string,packs:SceneLibrary['packs'],extra?:Record<string,unknown>):SceneLibrary;
export function isSceneOverlay(value:unknown):value is SceneOverlay;
/** Resolve an overlay into a complete scene document, to pass to assertDocument, mountIllustration,
 * createIllustrationController, exportScenePoster or Studio. Pure and synchronous. Throws when a
 * declared library is missing, its hash differs, or the overlay is malformed: reserved `$` keys outside their
 * positions (arrays included), `__proto__`/`constructor`/`prototype` keys, nesting deeper than 256 levels or
 * non-object library items. Errors start with `Scene overlay <path>:`. */
export function resolveScene(overlay:SceneOverlay,libraries?:SceneLibrary[]|Record<string,SceneLibrary>):SceneDocument;
