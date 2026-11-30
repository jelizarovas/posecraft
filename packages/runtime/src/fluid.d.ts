import type {IllustrationProviders} from './index.js';
export const fluidFeatures:Readonly<Required<Pick<IllustrationProviders,'fluidFactory'|'mountBottleControls'>>>;
export {BottleFluid,polygonArea,clipWaterPolygon,waterSurface,type FluidPoint,type BottleFluidConfig,type FluidCommand,type BottleFluidFrame} from './types/bottle-fluid.js';
export {mountBottleControls,BottleMotionSignal,type BottleControls} from './types/bottle-browser.js';
