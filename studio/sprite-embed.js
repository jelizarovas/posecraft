// Standalone offline wrapper around `@posecraft/runtime/sprite-puppet`.
// Studio's single-file HTML export bundles this into an inline IIFE so the
// downloaded file opens offline over `file://` and inside `iframe.srcdoc`
// without a bundler or server; websites installing `@posecraft/runtime` import
// `mountSpritePuppet` from `@posecraft/runtime/sprite-puppet` directly.
import {mountSpritePuppet} from '../packages/runtime/src/sprite-puppet.js';

const canvas=document.querySelector('canvas');
const player=mountSpritePuppet(canvas,JSON.parse(document.getElementById('puppet').textContent));
window.posecraftPuppet=player;
window.addEventListener('pagehide',()=>player.dispose(),{once:true});
