import type {SceneDocument} from './schema.js';
/** Validates `scene.locomotion` profiles (the locomotion entry runs it before playback). */
export function validateLocomotion(document:SceneDocument,check:(valid:boolean,path:string,message:string)=>void):void;
export function assertLocomotion<T extends SceneDocument>(document:T):T;
