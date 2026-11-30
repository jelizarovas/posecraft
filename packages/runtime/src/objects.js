import {SceneObjects,objectGrip,validateObjectCommand,objectEventPayload} from '../../../src/scene-objects.js';

/** Opt-in provider for shared scene objects (grips, collisions and object commands). */
export const objectFeatures=/* @__PURE__ */ Object.freeze({
  objectFactory:SceneObjects,
});
export {SceneObjects,objectGrip,validateObjectCommand,objectEventPayload};
