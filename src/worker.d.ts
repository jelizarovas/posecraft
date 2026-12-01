import type {GameCommand} from './game-performance.js';
import type {GameSceneSnapshot} from './game-state.js';
import type {ObjectCommand,SceneObject,ObjectOwner} from './scene-objects.js';
import type {FluidCommand} from './bottle-fluid.js';
import type {PointerCommand} from './schema.js';
import type {BehaviorPayload,BehaviorSnapshot} from './behaviors.js';
import type {SceneDocument,BehaviorSettings} from './schema.js';
import type {Frame,SceneEvent,Interaction,SceneProviders} from './scene.js';
export interface PathRequest {start:{x:number;y:number};end:{x:number;y:number};cellSize?:number;clearance?:number;area?:{x:number;y:number;width:number;height:number}}
export interface PathResult {path:{x:number;y:number}[]|null;expanded:number;cellSize:number}
export interface WorkerStats {execution:string;computeMs:number;roundTripMs:number;droppedSeconds:number;pendingBatches:number}
export class WorkerSceneController {
 constructor(document:SceneDocument,options?:{reducedMotion?:boolean;onError?:(error:Error)=>void}&SceneProviders);
 readonly ready:Promise<WorkerSceneController>;readonly stats:WorkerStats;readonly time:number;document:SceneDocument;playing:boolean;animationPlaying:boolean;reducedMotion:boolean;motion:{ax:number;ay:number};size?:{width:number;height:number};
 onFrame?:(frame:Frame)=>void;
 frame():Frame;step(dt:number):Frame;reset():Frame;seek(time:number):Frame;
 gameCommand(command:GameCommand):boolean;
 objectCommand(command:ObjectCommand):boolean|void;
 objectCommandAck(command:ObjectCommand):Promise<boolean|void>;
 snapshot():Promise<GameSceneSnapshot>;restore(snapshot:unknown):Promise<Frame>;
 setActorSleeping(actor:string,sleeping:boolean):Promise<boolean>;
 fluidInput(command:FluidCommand):void;
 pointer(command:PointerCommand):void;
 dispatch(event:string,payload?:BehaviorPayload):boolean;setVariable(name:string,value:boolean|number):void;
 triggerEnsemble(type:'conversation'|'doze'|'meteor'|'share'|'share-missed'|'share-help'|'burn'|'fire-off'|'fire-relight'|'fire-on'|'food-throw'|'face-shoo',payload?:BehaviorPayload):void;
 /** Host look/walk preview (lookAt, moveTo, cancelMotion), logged for seek and replay. Needs a graph-kernel scene. */
 kernelAction(action:Extract<import('./behaviors.js').KernelAction,{type:'lookAt'|'moveTo'|'cancelMotion'}>):boolean;
 /** Live gaze and locomotion state, or null without a graph kernel (or before the first worker frame). */
 kernelState():{gaze:Record<string,unknown>|null;locomotion:Record<string,unknown>|null}|null;
 walkTo(actor:string,x:number):void;
 setInput(actor:string,name:string,value:string|number|boolean):void;setBehavior(actor:string,settings:BehaviorSettings):void;interact(actor:string,type:Interaction,strength?:number):void;
 previewClip(actor:string,clip:string,time:number,overrides?:Record<string,number>):Frame;clearPreview(actor:string):void;
 setAcceleration(ax:number,ay:number):void;sampleHost(sample:{x:number;y:number;time:number;teleport?:boolean}):void;
 findPath(request:PathRequest,options?:{signal?:AbortSignal}):Promise<PathResult>;
 subscribe(fn:(event:SceneEvent)=>void):()=>void;rebaseline():void;play():void;pause():void;dispose():void;
}
