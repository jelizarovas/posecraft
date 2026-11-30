import type {HostTransitionSample} from './host-transition.js';
import type {ActorBehaviorRuntime} from './actor-behaviors.js';
import type {CheckpointOptions,CheckpointStats} from './replay-checkpoints.js';
import type {ObjectCommand,SceneObjects} from './scene-objects.js';
import type {PropGameRuntime} from './prop-games.js';
import type {ScrollOptions} from './scroll-bindings.js';
import type {BottleFluid,FluidCommand} from './bottle-fluid.js';
import type {mountBottleControls} from './bottle-browser.js';
import type {SceneDocument,BehaviorSettings,PointerCommand} from './schema.js';
import type {Frame,SceneEvent,Interaction} from './scene.js';
export interface IllustrationProviders {
 motionLayerSolver?:(document:SceneDocument,frame:Frame,options?:{disabledActors?:Set<string>})=>Frame;
 actorBehaviorFactory?:typeof ActorBehaviorRuntime;
 objectFactory?:typeof SceneObjects;
 gameFactory?:typeof PropGameRuntime;
 fluidFactory?:typeof BottleFluid;
 mountBottleControls?:typeof mountBottleControls;
 ensembleFactory?:new(document:SceneDocument)=>{advance(time:number,excluded:Set<string>):void;trigger(event:string,payload?:unknown):void;apply(frame:Frame,excluded:Set<string>):Frame;setEmitterEnabled?(id:string,enabled:boolean):void;drainEvents?():Array<{event:string;actor?:string}>};
 contactSolver?:(document:SceneDocument,frame:Frame,options?:{activations?:Record<string,unknown>;roles?:Record<string,string|null>})=>Frame;
 kernelFactory?:typeof import('./behavior-kernel.js').BehaviorKernel;
 gazeFactory?:typeof import('./gaze.js').GazeRuntime;
 locomotionFactory?:typeof import('./locomotion.js').LocomotionRuntime;
 gameState?:{capture(controller:any):import('./game-state.js').GameSceneSnapshot;restore(controller:any,state:unknown):Frame};
 behaviorFactory?:new(document:SceneDocument,options:{apply:(action:any,payload:any)=>void;host?:any})=>any;
 pointerFactory?:new(document:SceneDocument,options:{dispatch:(event:string,payload?:any)=>void})=>any;
 mountPointers?:(element:HTMLElement,document:SceneDocument,controller:IllustrationController,options:any)=>(()=>void)|{dispose():void};
}
export class IllustrationController {
 constructor(document:SceneDocument,options?:IllustrationProviders&{stepRate?:number;reducedMotion?:boolean;checkpoints?:CheckpointOptions|false});
 invalidateCheckpoints():void;snapshot():import('./game-state.js').GameSceneSnapshot;restore(snapshot:unknown):Frame;checkpointStats():CheckpointStats;objectCommand(command:ObjectCommand):Frame;
 document:SceneDocument;time:number;playing:boolean;animationPlaying:boolean;reducedMotion:boolean;
 setInput(actor:string,name:string,value:string|number|boolean):void;
 setBehavior(actor:string,settings:BehaviorSettings):void;
 interact(actor:string,type:Interaction,strength?:number):void;
 dispatch(event:string,payload?:import('./behaviors.js').BehaviorPayload):boolean;
 setActorVariable(actor:string,name:string,value:boolean|number):void;dispatchActor(actor:string,event:string,payload?:import('./behaviors.js').BehaviorPayload):boolean;
 setVariable(name:string,value:number|boolean):void;
 fluidInput(command:FluidCommand):Frame;
 pointer(command:{binding:string;phase:'start'|'move'|'end'|'cancel'|'click'|'hover';x:number;y:number}):Frame;
 triggerEnsemble(event:string,payload?:{actor?:string;x?:number;y?:number}):void;
 previewClip(actor:string,clip:string,time:number,overrides?:Record<string,number>):Frame;
 clearPreview(actor:string):void;
 setHostTransition(sample:HostTransitionSample):Frame;clearHostTransition():Frame;
 setAcceleration(ax:number,ay:number):void;
 sampleHost(sample:{x:number;y:number;time:number;teleport?:boolean}):void;
 step(dt:number):Frame;frame():Frame;seek(time:number):Frame;reset():Frame;play():void;pause():void;rebaseline():void;dispose():void;
 subscribe(listener:(event:SceneEvent)=>void):()=>void;
}
export interface IllustrationPlayer {setHostTransition(sample:HostTransitionSample):void;clearHostTransition():void;previewClip(actor:string,clip:string,time:number,overrides?:Record<string,number>):void;clearPreview(actor:string):void;objectCommand(command:ObjectCommand):void;refreshScroll():void;fluidInput(command:FluidCommand):void;enableMotion():Promise<boolean>;disableMotion():void;setVariable(name:string,value:boolean|number):void;pointer(command:PointerCommand):void;controller:IllustrationController;setInput(actor:string,name:string,value:string|number|boolean):void;dispatch(event:string,payload?:import('./behaviors.js').BehaviorPayload):void;interact(actor:string,type:Interaction,strength?:number):void;play():void;pause():void;reset():void;seek(time:number):void;dispose():void}
export function mountIllustration(element:HTMLElement,document:SceneDocument,options?:IllustrationProviders&{stepRate?:number;host?:HTMLElement;hostMotion?:boolean;scroll?:ScrollOptions|false;checkpoints?:CheckpointOptions|false;reducedMotion?:boolean|'system';onEvent?:(event:SceneEvent)=>void;onError?:(error:Error)=>void;label?:string;autoplay?:boolean;
 /** A prebuilt controller from this same document object, providers and stepRate, not mounted or disposed. The player owns and disposes it. */
 controller?:IllustrationController}):IllustrationPlayer;
