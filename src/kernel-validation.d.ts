import type {SceneDocument} from './schema.js';
import type {BehaviorGraph} from './behaviors.js';
export const roleRef:RegExp;
export const kernelActions:string[];
export function actorChoices(document:SceneDocument,ref:string,context?:{roles?:BehaviorGraph['roles'];owner?:string}):string[]|null;
export function validTarget(document:SceneDocument,target:unknown,context:{roles?:BehaviorGraph['roles'];owner?:string},allowed:string[]):boolean;
export function kernelActionError(document:SceneDocument,action:unknown,context:{roles?:BehaviorGraph['roles'];owner?:string;reserves?:Set<string>}):string;
export function validateKernelScene(document:SceneDocument,check:(valid:boolean,path:string,message:string)=>void):void;
export function kernelNeeded(document:SceneDocument):boolean;
