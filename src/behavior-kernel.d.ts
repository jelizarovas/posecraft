import type {Frame} from './scene.js';
import type {GazeRuntime} from './gaze.js';
import type {LocomotionRuntime} from './locomotion.js';
export interface ContactActivation {enabled:boolean;at:number;release:number|null;/** Contact weight when released, so the fade-out starts from it. */from?:number;target:unknown;status:'pending'|'done'|'failed'|'off';id:string|null;gen:number}
/** Controller-side command state shared by SceneController and IllustrationController. */
export class BehaviorKernel {
 constructor(controller:any,providers?:{gazeFactory?:typeof GazeRuntime;locomotionFactory?:typeof LocomotionRuntime});
 gaze:GazeRuntime|null;locomotion:LocomotionRuntime|null;contacts:Record<string,ContactActivation>;speech:Record<string,{id:string;text:string}>;
 reset():void;busy(actor:string):boolean;/** Under reduced motion, settles one input forward through every scope it reaches; `round` runs one zero-time pass. */settle(round:()=>void):void;action(action:unknown):void;continued(id:string):void;tick(dt:number):void;apply(frame:Frame):Frame;capture():unknown;restore(state:unknown):void;
}
