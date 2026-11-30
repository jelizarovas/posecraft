import {mountRenderer} from './render-mount.js';
import {IllustrationController,mountIllustrationWithRenderer} from './illustration-core.js';

// Optional features (kernel, locomotion, ensemble, ...) arrive as providers, so a plain
// illustration export never bundles them.
export {IllustrationController};

export function mountIllustration(element,document,options={}){
  return mountIllustrationWithRenderer(element,document,options.mountRenderer||mountRenderer,options);
}
