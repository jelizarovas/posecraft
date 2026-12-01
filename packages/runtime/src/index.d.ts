export type {MaterialLighting,MaterialLight,MaterialSignal} from './types/material-lighting.js';
export {ActorBehaviorRuntime} from './types/actor-behaviors.js';
export type {HostTransitionConfig,HostTransitionSample} from './types/host-transition.js';
import type {SceneDocument} from './types/schema.js';
import type {IllustrationProviders,IllustrationPlayer,IllustrationController as CoreController} from './types/illustration.js';
import type {SceneEvent} from './types/scene.js';
import type {CheckpointOptions} from './types/replay-checkpoints.js';
import type {ScrollOptions} from './types/scroll-bindings.js';

export type {SceneDocument,CharacterPack,Actor,Part,Joint,Clip,Keyframe,SceneContact,SpatialPart,MorphShape,SceneDepth,SceneLighting,PointerBinding,PointerCommand} from './types/schema.js';
export type {BehaviorGraph,BehaviorPayload,BehaviorSnapshot,BehaviorAction,BehaviorEdge,BehaviorCondition} from './types/behaviors.js';
export type {ActivityRecipe,ActionVariant,ActionPose,ActionSummary} from './types/action-variations.js';
export type {IllustrationPlayer,IllustrationProviders} from './types/illustration.js';
export type {Frame,SceneEvent} from './types/scene.js';
export type {ScrollOptions,ScrollConfig} from './types/scroll-bindings.js';
export type {MotionLayer} from './types/motion-layers.js';
export type {CheckpointOptions,CheckpointStats} from './types/replay-checkpoints.js';
export {assertDocument,validateDocument} from './types/schema.js';
export {renderSVG} from './types/svg.js';
export {mountRenderer} from './types/render-mount.js';

export interface MountIllustrationOptions extends IllustrationProviders {
  host?:HTMLElement;
  /** Disable automatic host-position sampling when supplying explicit page transitions. Defaults to true. */
  hostMotion?:boolean;
  scroll?:ScrollOptions|false;
  checkpoints?:CheckpointOptions|false;
  reducedMotion?:boolean|'system';
  /** Simulation steps per second, an integer 30..240 (default 120). Pass 240 so a faster display advances the scene every frame. */
  stepRate?:number;
  onEvent?:(event:SceneEvent)=>void;
  onError?:(error:Error)=>void;
  label?:string;
  autoplay?:boolean;
  /** A controller built ahead (for example in idle time) with createIllustrationController(scene, sameOptions).
   * It must come from this same scene object (unmutated since), with providers identical in both directions and
   * the mount's effective stepRate (default 120), and must be fresh: not stepped, paused, mounted or disposed.
   * Otherwise the mount throws `Invalid options.controller.` and leaves it untouched. The mount applies its
   * reducedMotion policy to it, owns it and disposes it with the player, or immediately if the mount then fails.
   * Calls made on it before mounting are kept, unless the controller or the mount uses reduced motion: then a
   * controller with recorded calls is refused, so make those calls on the player after mounting instead.
   * An invalid scroll config or source throws before anything renders, leaving the host and controller untouched. */
  controller?:CoreController;
  /** Pass `mountRenderer` from `@posecraft/runtime/canvas` when mounting Canvas scenes. */
  mountRenderer?:typeof import('./types/render-mount.js').mountRenderer;
}
/** Controller options. Mount-only options (host, scroll, label, autoplay, hostMotion, onEvent, onError, mountRenderer) are
 * accepted and ignored, so the options object given to mountIllustration can be passed unchanged. */
export type ControllerOptions=Omit<MountIllustrationOptions,'controller'>;
export const runtimeCapabilities:Readonly<{
  packageVersion:'0.1.0-alpha.8';schemaVersion:1;
  renderers:readonly ('svg'|'canvas')[];features:readonly string[];
}>;
export class IllustrationController extends CoreController {
  constructor(scene:SceneDocument,options?:ControllerOptions);
}
export function supportsIllustration(scene:SceneDocument,features?:IllustrationProviders):boolean;
export function createIllustrationController(scene:SceneDocument,options?:ControllerOptions):IllustrationController;
export function mountIllustration(element:HTMLElement,scene:SceneDocument,options?:MountIllustrationOptions):IllustrationPlayer;
