import {mountRenderer} from './render-mount.js';
import {IllustrationController,mountIllustrationWithRenderer} from './illustration-core.js';

export {IllustrationController};

export function mountIllustration(element,document,options={}){
  return mountIllustrationWithRenderer(element,document,options.mountRenderer||mountRenderer,options);
}
