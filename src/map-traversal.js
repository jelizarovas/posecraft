import {continuousSegmentClear,propCollisionParts} from './map-collision.js';
import {groundHeight} from './map-art-layout.js';
import {terrainHeightOffset} from './map-cliffs.js';

export const traversalActivation=prop=>prop.traversal?.activation??'auto';
export const traversalEndpoints=prop=>prop.traversal?.endpoints?.map(p=>({x:prop.x+p.x,y:prop.y+p.y}))??null;
export const ladderTravel=progress=>Math.max(0,Math.min(1,(progress-.1)/.76));
function supportPoint(index,prop){const parts=propCollisionParts(prop);let left=Infinity,right=-Infinity,top=Infinity,bottom=-Infinity;for(const p of parts)if(p.shape==='circle'){left=Math.min(left,p.x-p.radius);right=Math.max(right,p.x+p.radius);top=Math.min(top,p.y-p.radius);bottom=Math.max(bottom,p.y+p.radius);}else{left=Math.min(left,p.x);right=Math.max(right,p.x+p.width);top=Math.min(top,p.y);bottom=Math.max(bottom,p.y+p.height);}const point={x:(left+right)/2,y:(top+bottom)/2};return{x:point.x,y:point.y,z:groundHeight(index.map,point)+prop.traversal.height};}

/** Resolve the authored entry and exit from the actor's current side. */
export function manualTraversalPlan(index,prop,actor){
 const endpoints=traversalEndpoints(prop);if(!endpoints)return null;
 const [a,b]=endpoints,level=terrainHeightOffset(index.map,actor),onA=terrainHeightOffset(index.map,a)===level,onB=terrainHeightOffset(index.map,b)===level;
 const useA=onA!==onB?onA:Math.hypot(actor.x-a.x,actor.y-a.y)<=Math.hypot(actor.x-b.x,actor.y-b.y);
 const entry=useA?a:b,exit=useA?b:a,radius=index.map.navigation?.radius??0;
 if(!continuousSegmentClear(index,entry,entry,radius)||!continuousSegmentClear(index,exit,exit,radius)||!continuousSegmentClear(index,entry,exit,radius,{ignoreProp:prop.id,ignoreCliffs:prop.traversal.kind==='climb'}))return null;
 const startZ=groundHeight(index.map,entry),endZ=groundHeight(index.map,exit),kind=prop.traversal.kind;
 if(kind==='climb'&&Math.abs(endZ-startZ)<=.02)return null;
 const action=kind==='climb'?(endZ>startZ?'climb-up':'climb-down'):'vault';
 const span=Math.hypot(exit.x-entry.x,exit.y-entry.y),rise=Math.abs(endZ-startZ);
 const duration=kind==='climb'?Math.min(4,Math.max(.65,Math.min(1.8,.55+span*.45),.55+rise*.42)):Math.max(.5,Math.min(1.1,.35+span*.3));
 const heading=action==='climb-down'?Math.atan2(entry.y-exit.y,entry.x-exit.x):Math.atan2(exit.y-entry.y,exit.x-entry.x);
 return{object:prop.id,entry,landing:exit,start:{...entry},elapsed:0,duration,height:prop.traversal.height,heading,startZ,endZ,action,style:prop.traversal.style??(prop.kind==='rock'?'rock':'branch'),supportPoint:supportPoint(index,prop),manual:true};
}

export function terrainClimbPlan(index,actor,target){
 const {map}=index,from=terrainHeightOffset(map,actor),to=terrainHeightOffset(map,target);
 if(from===to)return null;
 let best=null,cost=Infinity;
 for(const prop of map.props){
  if(prop.traversal?.kind!=='climb'||!prop.traversal.endpoints)continue;
  const plan=manualTraversalPlan(index,prop,actor);
  if(!plan||terrainHeightOffset(map,plan.entry)!==from||terrainHeightOffset(map,plan.landing)!==to)continue;
  const distance=Math.hypot(actor.x-plan.entry.x,actor.y-plan.entry.y)+Math.hypot(target.x-plan.landing.x,target.y-plan.landing.y);
  if(distance<cost){cost=distance;best=plan;}
 }
 return best;
}
