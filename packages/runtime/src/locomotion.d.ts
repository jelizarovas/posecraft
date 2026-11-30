import type {IllustrationProviders} from './index.js';
export const locomotionFeatures:Readonly<Required<Pick<IllustrationProviders,'locomotionFactory'>>>;
export {LocomotionRuntime} from './types/locomotion.js';
export type {LocomotionProfile,LocomotionState} from './types/locomotion.js';
export {validateLocomotion,assertLocomotion} from './types/locomotion-validation.js';
