// Core schema hooks for kernel constructs. Package and website builds alias this
// module to kernel-checks-lite.js; their kernel provider runs the full validator.
export {kernelGraphCheck,kernelActionError,validateKernelScene} from './kernel-validation.js';
