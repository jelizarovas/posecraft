import type {SceneDocument} from './schema.js';
import type {Frame} from './scene.js';
import type {KernelTarget} from './behaviors.js';
export interface GazeRig {actor:string;joint:string;maxAngle?:number;maxYaw?:number;maxPitch?:number;omega?:number;forward?:number}
export interface GazeState {target:KernelTarget|null;id:string|null;gen:number;until:number|null;weight:number;x:[number,number,number];v:[number,number,number]}
export interface KernelEvent {type:string;actor?:string;id?:string|null;gen?:number;reason?:string}
/** Critically damped look-at offsets advanced on controller steps. */
export class GazeRuntime {constructor(document:SceneDocument);state:Record<string,GazeState>;reset():void;busy(actor:string):boolean;command(actor:string,command:{target:KernelTarget;id?:string;duration?:number;weight?:number},time:number,gen:number):{id:string;gen:number}|null;tick(dt:number,time:number,frame:()=>Frame,reduced:boolean,disabled:Set<string>):KernelEvent[];apply(frame:Frame,disabled:Set<string>):Frame}
