import {BottleFluid,polygonArea,clipWaterPolygon,waterSurface} from '../../../src/bottle-fluid.js';
import {mountBottleControls,BottleMotionSignal} from '../../../src/bottle-browser.js';

/** Opt-in providers for contained bottle fluid simulation and pointer/motion controls. */
export const fluidFeatures=/* @__PURE__ */ Object.freeze({
  fluidFactory:BottleFluid,
  mountBottleControls,
});
export {BottleFluid,mountBottleControls,BottleMotionSignal,polygonArea,clipWaterPolygon,waterSurface};
