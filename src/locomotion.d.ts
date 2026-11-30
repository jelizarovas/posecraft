import type {SceneDocument} from './schema.js';
import type {Frame} from './scene.js';
import type {KernelTarget} from './behaviors.js';
import type {KernelEvent} from './gaze.js';
export interface LocomotionProfile {actor:string;mode:'ground-x'|'planar'|'arc';speed:number;clip?:string;clearance?:number;avoid?:{x:number;y:number;radius:number};timeout?:number}
export interface LocomotionState {offsets:Record<string,{x:number;y:number}>;walks:Record<string,{id:string|null;gen:number;target:KernelTarget;path:Array<{x:number;y:number}>;pos:{x:number;y:number};length:number;traveled:number;speed:number;v:number}&Record<string,unknown>>}
/** Plain-data root locomotion for animated actors; no Planck dependency. */
export class LocomotionRuntime {constructor(document:SceneDocument);state:LocomotionState;reset():void;busy(actor:string):boolean;position(actor:string):{x:number;y:number};command(actor:string,command:{id?:string;target:KernelTarget;stopDistance?:number;speed?:number;timeout?:number},frame:Frame,time:number,gen:number,reduced:boolean):KernelEvent[];cancel(actor:string):KernelEvent[];tick(dt:number,time:number,frame:()=>Frame,reduced:boolean,disabled:Set<string>):KernelEvent[];apply(frame:Frame,disabled:Set<string>):Frame}
