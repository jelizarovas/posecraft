import {objectGrip} from './scene-objects.js';
import {evaluatedProps} from './scene-attachments.js';
import {nodeVisible} from './scene-graph.js';
export const rootJoint=pack=>pack.physics?.root??pack.joints.find(j=>!j.parent).id;
/** Scene coordinates of a resolved kernel target in an evaluated frame, or null when unavailable.
 * An actor target means its gaze joint when it has one, otherwise its root joint. */
export function resolveTarget(document,frame,t){
 if(!t)return null;if(t.type==='point')return {x:t.x,y:t.y};if(t.type==='anchor')return resolveTarget(document,frame,document.anchors?.[t.name]);
 if(t.type==='joint'||t.type==='actor'){const actor=document.actors.find(a=>a.id===t.actor);if(!actor)return null;const p=objectGrip(document,frame,t.type==='joint'?t:{actor:t.actor,joint:document.gaze?.find(g=>g.actor===t.actor)?.joint??rootJoint(document.packs[actor.pack])});return p&&{x:p.x,y:p.y};}
 const node=t.type==='prop'?evaluatedProps(document,frame).find(p=>p.id===t.prop):frame.objects?.find(o=>o.id===t.object);
 if(!node||node.enabled===false||node.visible===false||!nodeVisible(document,node))return null;
 const a=(node.rotation||0)*Math.PI/180,x=t.offsetX||0,y=t.offsetY||0;return {x:node.x+x*Math.cos(a)-y*Math.sin(a),y:node.y+x*Math.sin(a)+y*Math.cos(a)};
}
/** Scene point to actor-local rig coordinates. */
export function localPoint(p,t){const r=t.rotation*Math.PI/180,c=Math.cos(r),s=Math.sin(r),x=(p.x-t.x)/t.scale,y=(p.y-t.y)/t.scale;return {x:x*c+y*s,y:-x*s+y*c};}
