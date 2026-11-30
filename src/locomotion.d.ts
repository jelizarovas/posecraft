import type {SceneDocument} from './schema.js';
import type {Frame} from './scene.js';
import type {KernelTarget} from './behaviors.js';
import type {KernelEvent} from './gaze.js';
export interface LocomotionProfile {actor:string;mode:'ground-x'|'planar'|'arc';speed:number;clip?:string;clearance?:number;avoid?:{x:number;y:number;radius:number};timeout?:number;
 /** `placement` moves the frame placement and ground line (targets are feet positions); `pose` offsets the root joint. */
 space?:'pose'|'placement';
 /** Clip whose first frame is eased in as the posture while walking or standing away from home. */
 posture?:string;
 /** Spatial rigs turn to face the walk at this rate (degrees per second), never resting edge-on: a turn through profile sweeps the band in about 0.08 s. */
 turn?:number;
 /** This walker's own spot for a named anchor; it replaces the anchor and the command's stop distance. */
 spots?:Record<string,{x:number;y:number}>}
export interface LocomotionState {offsets:Record<string,{x:number;y:number}>;walks:Record<string,{id:string|null;gen:number;target:KernelTarget;path:Array<{x:number;y:number}>;pos:{x:number;y:number};length:number;traveled:number;speed:number;v:number}&Record<string,unknown>>;
 /** Eased posture weight and facing for profiles with `posture` or `turn`. `yaw`, `rest` (the facing to turn back to at home) and `goal` are in profile-band facing degrees, not the root yaw shown. */
 away?:Record<string,{weight:number;yaw:number|null;rest:number|null;goal?:number}>}
/** Plain-data root locomotion for animated actors; no Planck dependency. */
export class LocomotionRuntime {constructor(document:SceneDocument);state:LocomotionState;reset():void;busy(actor:string):boolean;position(actor:string):{x:number;y:number};command(actor:string,command:{id?:string;target:KernelTarget;stopDistance?:number;speed?:number;timeout?:number},frame:Frame,time:number,gen:number,reduced:boolean):KernelEvent[];cancel(actor:string):KernelEvent[];hold(actor:string,pose:Record<string,number>|undefined):void;tick(dt:number,time:number,frame:()=>Frame,reduced:boolean,disabled:Set<string>):KernelEvent[];apply(frame:Frame,disabled:Set<string>,performing?:Set<string>):Frame}
