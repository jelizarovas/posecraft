import type {MaterialLighting} from './material-lighting.js';
export type {MaterialLighting,MaterialLight,MaterialSignal} from './material-lighting.js';
import type {HostTransitionConfig} from './host-transition.js';
import type {GameBindings} from './game-bindings.js';
import type {ActorBehavior} from './actor-behaviors.js';
import type {ScrollConfig} from './scroll-bindings.js';
import type {MotionLayer} from './motion-layers.js';
export type {MotionLayer} from './motion-layers.js';
import type {SceneObject,ObjectPhysics} from './scene-objects.js';
import type {PropGame} from './prop-games.js';
export type {SceneObject,ObjectOwner,ObjectCommand,ObjectPhysics} from './scene-objects.js';
export type {PropGame,CatchParticipant} from './prop-games.js';
import type {BottleFluidConfig} from './bottle-fluid.js';
export type {BottleFluidConfig,FluidCommand} from './bottle-fluid.js';
import type {BehaviorGraph} from './behaviors.js';
import type {PoseBinding} from './pose-bindings.js';
export type {PoseBinding} from './pose-bindings.js';
export interface SceneLighting {emitter?:string;shadowLength?:number;celThickness?:number;celIntensity?:number;type?:'directional'|'point';receiver?:'corner'|'floor';pointX?:number;pointY?:number;pointHeight?:number;range?:number;motion?:'none'|'orbit'|'flicker';motionRadius?:number;motionSpeed?:number;flicker?:number;showSource?:boolean;shading?:'gradient'|'cel';enabled?:boolean;angle?:number;elevation?:number;intensity?:number;ambient?:number;color?:string;shadowColor?:string;softness?:number;floorY?:number;wallY?:number;floorShadow?:number;wallShadow?:number;reflection?:number;gloss?:number}
/** Offsets added to the joint in its parent space, read from another channel through increasing [value, x, y] stops. */
export interface JointDriver { channel:string; stops:Array<[number, number, number]> }
export interface Joint { id:string; parent:string|null; x:number; y:number; length:number; rotation:number; min:number; max:number; drivers?:JointDriver[] }
export interface Camera {x:number;y:number;zoom:number;rotation:number;width:number;height:number}
export type Keyframe = [number, number, ('linear'|'smooth'|'step')?];
export interface ClipMarker { time:number; name:string }
export interface Clip { duration:number; loop:boolean; tracks:Record<string,Keyframe[]>; events?:ClipMarker[] }
export type Input = {type:'boolean'; default:boolean}|{type:'number';default:number;min:number;max:number}|{type:'string';default:string;options:string[]};
export interface MeshWeight {joint:string;x:number;y:number;z?:number;weight:number}
export interface MeshVertex {weights:MeshWeight[]}
export interface MeshCorrective {joint:string;channel:'rotation'|'yaw'|'pitch'|'bend';min:number;max:number;offsets:Array<{vertex:number;x?:number;y?:number;z?:number}>}
export interface SkinnedMesh {vertices:MeshVertex[];triangles:Array<[number,number,number]>;correctives?:MeshCorrective[];creaseAngle?:number}
export interface DepthSplit {axis:'x'|'y';at:number;low:SceneDepth;high:SceneDepth}
export interface MorphShape {channel:string;target:string;frames?:Array<{value:number;target:string}>}
export interface SpatialPart {depthSplit?:DepthSplit;mesh?:SkinnedMesh;sceneDepth?:SceneDepth;surfaceOf?:string;turnaround?:{views:Array<{angle:number;d:string}>};hairShell?:{width:number;height:number;depth:number;y:number};facingFade?:number;softLimb?:{elbow:string;hand:string;radius:number};depth?:number;order?:number;center?:[number,number];thickness?:number;axis?:'x'|'y';facing?:'front'|'back';mask?:string;surface?:{x:number;width:number;depth:number};morph?:MorphShape&{layers?:MorphShape[]}}
export interface PartGradient {type:'linear';x1:number;y1:number;x2:number;y2:number;stops:Array<[number,string]>}
export interface Part {opacityChannel?:string; spatial?:SpatialPart; id:string; joint:string; d:string; fill:string; gradient?:PartGradient; channel?:string; transform?:string; stroke?:string; strokeWidth?:number; variantInput?:string; variants?:Record<string,{d?:string;transform?:string;visible?:boolean}>;showWhen?:{input:string;equals:string|number|boolean} }
export interface CharacterPack { spatial?:boolean; name:string; joints:Joint[]; parts:Part[]; clips:Record<string,Clip>; inputs:Record<string,Input>; initial:string; states:Record<string,{clip:string;transitions?:{to:string;duration:number;when:{input:string;equals:string|number|boolean}}[]}>; reaction?:{joint:string;strength:number;stiffness:number;damping:number}; physics?:PhysicsProfile; expressions?:Record<string,Record<string,number>>; /** Seconds over which expression offsets crossfade when the shown emotion changes (default 0.25; 0 switches at once). */ expressionBlend?:number; appearanceDefaults?:Record<string,string>; description?:string; provenance?:Record<string,string> }
export interface BehaviorSettings {mode?:'animated'|'floating'|'ragdoll'|'protective';resistance?:number;gravity?:number;bounce?:number;strategy?:'auto'|'brace'|'protect'|'curl';autoFace?:boolean;autoRecover?:boolean}
export interface PhysicsProfile {root:string;head:string;bodies:Record<string,{width:number;height:number;x:number;y:number;density:number}>;responses:Record<string,Record<string,number>>}
export type SceneDepth={value:number;channel?:string}|{joint:string;offset?:number};
export interface Actor {depth?:SceneDepth;group?:string;hidden?:boolean;groundY?:number;layer?:'background'|'characters'|'foreground';role?:'character'|'prop';unlit?:boolean;id:string;name:string;pack:string;transform:{x:number;y:number;scale:number;rotation:number};appearance?:Record<string,string>;inputs?:Record<string,string|number|boolean>;behavior?:BehaviorSettings}
export type PropAttachment=({type:'joint';actor:string;joint:string}|{type:'object';object:string})&{offsetX?:number;offsetY?:number;rotation?:number;inheritRotation?:boolean};
export interface SceneProp {attachment?:PropAttachment;depth?:{value:number};group?:string;hidden?:boolean;layer?:'background'|'characters'|'foreground';id:string;name:string;x:number;y:number;width:number;height:number;rotation:number;fill:string;collider:{enabled:boolean;width:number;height:number;x:number;y:number;friction:number;bounce:number}}
export interface SceneGroup {id:string;name:string;parent:string|null;hidden?:boolean}
export interface SceneEmitter {id:string;name:string;type:'flame'|'smoke'|'embers';actor?:string;group?:string;hidden?:boolean;layer?:'background'|'characters'|'foreground';enabled:boolean;x:number;y:number;rate:number;lifetime:number;speed:number;spread:number;randomness:number;seed:number;size:number;color:string;opacity:number;maxParticles:number}
export interface SceneContact {gate?:'window'|'graph';threshold?:number;onSatisfied?:string;timeout?:number;fadeIn?:number;fadeOut?:number;id:string;name:string;enabled:boolean;actor:string;chain:{upper:string;lower:string;end:string};target:{type:'point';x:number;y:number}|{type:'joint';actor:string;joint:string;offsetX?:number;offsetY?:number}|{type:'object';object:string;offsetX?:number;offsetY?:number}|{type:'prop';prop:string;offsetX?:number;offsetY?:number};bend:1|-1;weight:number;start:number;end:number;period?:number;clip?:string;keepOrientation?:boolean}
export interface PointerBinding {id:string;actor?:string;prop?:string;object?:string;joint?:string;part?:string;gesture:'click'|'drag'|'hover-fast';response:'event'|'carry'|'resist';event:string;resistance:number;threshold?:number;cooldown?:number;radius?:number;direction?:'left'|'right'}
export interface PointerCommand {binding:string;phase:'start'|'move'|'end'|'cancel'|'click'|'hover';x:number;y:number}
export interface SceneDocument {gaze?:import('./gaze.js').GazeRig[];locomotion?:import('./locomotion.js').LocomotionProfile[];anchors?:Record<string,import('./behaviors.js').KernelTarget>;materialLighting?:MaterialLighting;hostTransition?:HostTransitionConfig;game?:GameBindings;canvasDepth?:'actor';actorBehaviors?:ActorBehavior[];renderer?:'svg'|'canvas';scroll?:ScrollConfig;motionLayers?:MotionLayer[];objects?:SceneObject[];objectPhysics?:ObjectPhysics;objectGames?:PropGame[];poseBindings?:PoseBinding[];fluid?:BottleFluidConfig;interactions?:PointerBinding[];presentation?:'live'|'sequence';behaviorGraph?:BehaviorGraph;contacts?:SceneContact[];groups?:SceneGroup[];emitters?:SceneEmitter[];ensemble?:{type:'campfire';seed:number;members:string[];sky:string}; lighting?:SceneLighting; schemaVersion:1;kind:'scene';id:string;name:string;revision:number;bounds:{width:number;height:number};requiredFeatures?:string[];packs:Record<string,CharacterPack>;actors:Actor[];props?:SceneProp[] }
export const capabilities: {schemaVersion:1;renderer:string;renderers:readonly ('svg'|'canvas')[];features:readonly string[];unavailable:readonly string[]};
export function validateDocument(doc:unknown):{valid:boolean;errors:{path:string;message:string}[]};
export function assertDocument(doc:unknown):SceneDocument;
