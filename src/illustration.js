import {mountRenderer} from './render-mount.js';
import {IllustrationController as IllustrationCore,mountIllustrationWithRenderer} from './illustration-core.js';
import {BehaviorKernel} from './behavior-kernel.js';
import {GazeRuntime} from './gaze.js';
import {LocomotionRuntime} from './locomotion.js';
import {kernelNeeded} from './kernel-refs.js';

// The repository controller supplies the kernel when a scene asks for it. Package
// builds keep the core free of that import and pass the factories themselves.
export class IllustrationController extends IllustrationCore {
 constructor(document,options={}){super(document,kernelNeeded(document)&&document.ensemble&&!options.kernelFactory?{kernelFactory:BehaviorKernel,gazeFactory:GazeRuntime,locomotionFactory:LocomotionRuntime,...options}:options);}
}

export function mountIllustration(element,document,options={}){
  return mountIllustrationWithRenderer(element,document,options.mountRenderer||mountRenderer,options);
}
