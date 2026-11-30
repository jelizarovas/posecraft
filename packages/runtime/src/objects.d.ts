import type {IllustrationProviders} from './index.js';
export const objectFeatures:Readonly<Required<Pick<IllustrationProviders,'objectFactory'>>>;
export {SceneObjects,objectGrip,validateObjectCommand,objectEventPayload,type SceneObject,type ObjectOwner,type ObjectPhysics,type ObjectCommand} from './types/scene-objects.js';
