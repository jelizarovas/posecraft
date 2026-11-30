import type {Frame} from './scene.js';
import type {ActivityRecipe,ActionPose,ActionSummary} from './action-variations.js';
export type {ActivityRecipe,ActionVariant,ActionPose,ActionSummary} from './action-variations.js';
import type {SceneDocument} from './schema.js';
export type BehaviorPayload={object?:string;game?:string;prop?:string;actor?:string;x?:number;y?:number;id?:string;contact?:string;error?:number;reason?:string};
/** An actor ID, `$actor`, or `$role.<name>`. */
export type ActorRef=string;
export type KernelTarget={type:'point';x:number;y:number}|{type:'actor';actor:ActorRef;standOff?:number;side?:'left'|'right'|'near'}|{type:'joint';actor:ActorRef;joint:string;offsetX?:number;offsetY?:number}|{type:'prop';prop:string;offsetX?:number;offsetY?:number}|{type:'object';object:string;offsetX?:number;offsetY?:number}|{type:'anchor';name:string}|{type:'home'}|{type:'clear'};
export type BehaviorRange={min:number;max:number};
export type KernelAction={type:'role';role:string;actor:ActorRef|null}|{type:'reserve';id:string;roles:string[];pool?:string[];where?:ReserveCondition|ReserveCondition[];order?:'random'|'document'|'reverse';onSuccess?:string;onFailure?:string}|{type:'release';id?:string}|{type:'broadcast';id?:string;event:string;target:'all'|'others'|'one'|ActorRef[];exclude?:ActorRef[];delay?:BehaviorRange;stagger?:BehaviorRange;assignRole?:string;/** Recipients must meet every condition (actor-graph variable or numeric/boolean input). */where?:ReserveCondition|ReserveCondition[]}|{type:'lookAt';id?:string;actor:ActorRef;target:KernelTarget;duration?:number;weight?:number}|{type:'moveTo';id?:string;actor:ActorRef;target:KernelTarget;stopDistance?:number;speed?:number;timeout?:number;/** 'keep' walks without turning: the walker keeps the facing it shows (back away, sidestep). */face?:'heading'|'keep'}|{type:'cancelMotion';actor:ActorRef}|{type:'cancelActivity';actor:ActorRef}|{type:'contact';id?:string;contact:string;enabled:boolean;target?:KernelTarget}|{type:'say';id:string;actor:ActorRef;text:string;awaitAck?:boolean}|/** Sends `event` with payload `{id}` (and the owner in actor graphs) into this graph after a seeded delay; `keep` leaves a pending timer running. */{type:'timer';id:string;event:string;after:BehaviorRange;keep?:boolean}|{type:'cancelTimer';id:string};
export type BehaviorAction=KernelAction|{type:'object';id?:string;command:import('./scene-objects.js').ObjectCommand}|{type:'perform';id?:string;activity:string}|{type:'add';variable:string;value:number}|{type:'set';variable:string;value:boolean|number}|{type:'input';actor:string;input:string;value:boolean|number|string}|{type:'emitter';emitter:string;enabled:boolean}|{type:'ensemble'|'event';event:string;actor?:string};
export interface BehaviorCondition {variable:string;op:'eq'|'neq'|'gt'|'gte'|'lt'|'lte';value:boolean|number}
/** A reservation candidate's actor-graph variable or numeric/boolean character input; every listed condition must hold. */
export type ReserveCondition=BehaviorCondition|{input:string;op:'eq'|'neq'|'gt'|'gte'|'lt'|'lte';value:boolean|number};
export interface RoleCondition {role:string;op:'eq'|'neq';value:ActorRef|null}
export interface BehaviorMatch {actor?:ActorRef;id?:string;contact?:string}
export interface BehaviorEdge {id:string;from:string;to:string;event?:string;match?:BehaviorMatch;after?:{min:number;max:number};when?:BehaviorCondition|RoleCondition;weight:number}
export interface BehaviorGraph {roles?:Record<string,{candidates?:string[];initial?:string|null}>;activities?:Record<string,ActivityRecipe>;variableBounds?:Record<string,{min:number;max:number}>;seed:number;variables:Record<string,boolean|number>;initial:string;states:Record<string,{actions:BehaviorAction[]}>;edges:BehaviorEdge[];handlers?:BehaviorHandler[]}
/** A handler runs when its event matches and every condition holds (`graph-conditions`; role conditions only in the scene graph). */
export interface BehaviorHandler {event:string;match?:BehaviorMatch;when?:BehaviorCondition|RoleCondition|(BehaviorCondition|RoleCondition)[];actions:BehaviorAction[]}
export interface BehaviorSnapshot {actions:Record<string,ActionSummary>;state:string;roles?:Record<string,string|null>;variables:Record<string,boolean|number>;enteredAt:number;time:number;transitions:number;droppedEvents:number;pendingEvents:number}
export const BEHAVIOR_LIMITS:Readonly<{states:number;edges:number;variables:number;actions:number;queue:number;events:number;transitions:number}>;
export const behaviorEnsembleEvents:string[];
export function validBehaviorInput(document:SceneDocument,actor:string,input:string,value:unknown):boolean;
export function validateBehaviorEvent(document:SceneDocument,event:string,payload?:BehaviorPayload):BehaviorPayload;
export function validateBehaviorVariable(graph:BehaviorGraph|undefined,name:string,value:unknown):void;
export function validateBehaviorGraph(document:SceneDocument,check:(valid:boolean,path:string,message:string)=>void,context?:{roles?:BehaviorGraph['roles'];owner?:string}):void;
export class BehaviorRuntime {
 constructor(document:SceneDocument,options?:{apply?:(action:BehaviorAction,payload:BehaviorPayload)=>void;host?:Record<string,unknown>;owner?:string});
 roles?:Record<string,string|null>;
 state:string;time:number;variables:Record<string,boolean|number>;emitterOverrides:Record<string,{enabled:boolean}>;
 dispatch(event:string,payload?:BehaviorPayload):boolean;setVariable(name:string,value:boolean|number):void;
 bindFrame(frame:Frame,options?:{disabledActors?:Set<string>}):Frame;hasActivity(actorId:string):boolean;actionPose(actorId:string):ActionPose|null;cancelActivity(actorId:string):boolean;
 tick(dt:number):BehaviorSnapshot;reset():BehaviorSnapshot;snapshot():BehaviorSnapshot;
}
