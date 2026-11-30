import {spatialParts} from './spatial.js';
import {nodeVisible} from './scene-graph.js';

const partMaps=new WeakMap();
const partById=(pack,id)=>{if(!pack)return null;let map=partMaps.get(pack);if(!map||map.size!==pack.parts.length){map=new Map(pack.parts.map(p=>[p.id,p]));partMaps.set(pack,map);}return map.get(id)||null;};
export const fragmentList=(pack,spatial)=>spatial?.fragmentOrder?spatial.fragmentOrder.map(id=>({id,view:spatial.fragments.get(id),part:pack.parts[spatial.fragments.get(id).index]})):(spatial?.order||pack.parts.map(p=>p.id)).map(id=>({id,view:spatial?.parts.get(id),part:partById(pack,id)}));
/** Opacity channels are additive (clips, expressions, layers); clamp each read to 0..1 so a negative sum hides rather than inverting a product. */
export function channelOpacity(pose,channel){if(!channel)return 1;const v=pose?.[channel]??1;return Number.isFinite(v)?Math.max(0,Math.min(1,v)):1;}
export function appearance(part,actor,evaluated,pack,spatial){
 const variant=part.variants?.[evaluated.inputs?.[part.variantInput]]||{},host=part.spatial?.surfaceOf&&partById(pack,part.spatial.surfaceOf),hostPaint=host?appearance(host,actor,evaluated):null,hostView=host&&spatial?.parts.get(host.id);
 const override=part.channel&&actor.appearance?.[part.channel];
 return {d:variant.d||part.d,fill:override||part.fill,gradient:override?undefined:part.gradient,transform:`${variant.transform||''} ${part.transform||''}`.trim(),visible:variant.visible!==false&&(!part.showWhen||evaluated.inputs?.[part.showWhen.input]===part.showWhen.equals)&&(!host||hostPaint.visible&&hostView?.visible!==false),opacity:host?(host.opacityChannel&&host.opacityChannel!==part.opacityChannel?channelOpacity(evaluated.pose,host.opacityChannel):1)*(hostView?.opacity??1):1};
}
/** The same evaluated geometry/material stage feeds SVG and Canvas. */
export function evaluateActorDrawing(pack,actor,evaluated){if(!evaluated)throw Error('Missing evaluated actor '+actor.id);const spatial=spatialParts(pack,evaluated);return {spatial,fragments:fragmentList(pack,spatial)};}
export function evaluatedObjects(document,frame){const states=new Map((frame.objects||[]).map(object=>[object.id,object]));return (document.objects||[]).map(source=>{const object={...source,...states.get(source.id)};return {...object,rotation:object.rotation||0,depth:object.depth??document.objectPhysics?.floorY??(document.bounds.height-10),visible:object.enabled!==false&&object.visible!==false&&nodeVisible(document,source)};});}
