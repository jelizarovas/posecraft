import {cameraMatrix} from '../src/render-geometry.js';

const NS='http://www.w3.org/2000/svg';

/**
 * SVG guide layer over a Canvas scene, laid out like svg.js: a viewBox of the camera size and a
 * `[data-camera]` group carrying the camera transform. Guides draw in scene coordinates inside that
 * group, and `scenePoint` maps through it, so guides and handles match the artwork. The canvas bitmap
 * follows the host's size (ResizeObserver) the way the overlay reflows.
 */
export function mountGuideOverlay(art,document,renderer,frame,{onError}={}){
 if(!art.querySelector('canvas'))return null;
 const svg=art.ownerDocument.createElementNS(NS,'svg'),group=art.ownerDocument.createElementNS(NS,'g');
 // Positioned inline over the canvas (the host must be a positioned element), so it needs no stylesheet.
 svg.classList.add('guide-overlay');svg.setAttribute('aria-hidden','true');svg.style.cssText='position:absolute;inset:0;width:100%;height:100%;overflow:visible;pointer-events:none';group.dataset.camera='';svg.append(group);art.append(svg);
 const sync=f=>{
  if(!f)return;const camera=f.camera,b=document.bounds,box=`0 0 ${camera?.width||b.width} ${camera?.height||b.height}`,transform=camera?`matrix(${cameraMatrix(camera,b).join(' ')})`:'';
  if(svg.getAttribute('viewBox')!==box)svg.setAttribute('viewBox',box);
  if((group.getAttribute('transform')||'')!==transform){if(transform)group.setAttribute('transform',transform);else group.removeAttribute('transform');}
 };
 sync(frame);
 const resize=new ResizeObserver(()=>{const w=art.clientWidth,h=art.clientHeight;if(w>0&&h>0){try{renderer.resize?.(w,h);}catch(error){onError?.(error);}}});resize.observe(art);
 return {svg,sync,dispose(){resize.disconnect();svg.remove();}};
}

/** The layer guides draw into: the camera group of the scene SVG or of the Canvas guide overlay. */
export function guideLayer(art){const svg=art.querySelector('svg');return svg&&(svg.querySelector(':scope>[data-camera]')||svg);}

/** Client pixels to scene coordinates, through the camera when the frame has one. */
export function scenePoint(art,document,x,y){
 const layer=guideLayer(art);if(layer)return new DOMPoint(x,y).matrixTransform(layer.getScreenCTM().inverse());
 const rect=(art.querySelector('canvas')||art).getBoundingClientRect();return {x:(x-rect.left)/rect.width*document.bounds.width,y:(y-rect.top)/rect.height*document.bounds.height};
}
