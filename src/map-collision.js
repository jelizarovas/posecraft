import {fenceCollisionParts} from './map-fence.js';
import {segmentCrossesCliff} from './map-cliffs.js';

/** Continuous collision queries use authored ground shapes, never sprite extents. */
export function segmentHitsRect(a,b,left,top,right,bottom){
 let low=0,high=1;
 for(const [start,delta,min,max]of [[a.x,b.x-a.x,left,right],[a.y,b.y-a.y,top,bottom]]){
  if(Math.abs(delta)<1e-10){if(start<min||start>max)return false;}
  else{let t0=(min-start)/delta,t1=(max-start)/delta;if(t0>t1)[t0,t1]=[t1,t0];low=Math.max(low,t0);high=Math.min(high,t1);if(low>high)return false;}
 }return true;
}
export function segmentPointDistance(a,b,p){const dx=b.x-a.x,dy=b.y-a.y,d=dx*dx+dy*dy,t=d?Math.max(0,Math.min(1,((p.x-a.x)*dx+(p.y-a.y)*dy)/d)):0;return Math.hypot(p.x-a.x-dx*t,p.y-a.y-dy*t);}

export function propBlocksMovement(prop){return prop.fence?prop.collision?.shape!=='none':prop.collision?.shape!=='none'&&(prop.kind!=='decoration'||prop.collision!==undefined);}

/** Normalized world-space parts. An omitted collision keeps the legacy full-footprint rectangle. */
export function propCollisionParts(prop){
 if(prop.fence&&prop.collision===undefined)return fenceCollisionParts(prop);
 if(!propBlocksMovement(prop))return [];
 const collision=prop.collision;
 if(!collision)return[{shape:'rect',x:prop.x,y:prop.y,width:prop.width,height:prop.height}];
 const world=part=>part.shape==='circle'
  ?{shape:'circle',x:prop.x+(part.x??prop.width/2),y:prop.y+(part.y??prop.height/2),radius:part.radius}
  :{shape:'rect',x:prop.x+part.x,y:prop.y+part.y,width:part.width,height:part.height};
 if(collision.shape==='compound')return collision.parts.map(world);
 return[world(collision)];
}

export function propHitsSegment(prop,a,b,radius=0){
 for(const part of propCollisionParts(prop)){
  if(part.shape==='circle'){
   if(segmentPointDistance(a,b,part)<part.radius+radius)return true;
  }else if(segmentHitsRect(a,b,part.x-radius,part.y-radius,part.x+part.width+radius,part.y+part.height+radius))return true;
 }
 return false;
}

/** True when the center of a coarse pathfinding cell lies in an authored shape. */
export function propBlocksCell(prop,x,y){return propHitsSegment(prop,{x:x+.5,y:y+.5},{x:x+.5,y:y+.5});}
/**
 * How far a point lies inside open water, from 0 on the shore to 1 once it is
 * 0.45 tiles from any land. Swimmers sink and slow with this depth.
 */
export function mapWaterDepth(map,x,y){
 const tx=Math.floor(x),ty=Math.floor(y),w=map.width;
 if(tx<0||ty<0||tx>=w||ty>=map.height||map.terrain[ty*w+tx]!==2)return 0;
 let distance=1;
 for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++){
  const nx=tx+dx,ny=ty+dy;if((!dx&&!dy)||nx<0||ny<0||nx>=w||ny>=map.height||map.terrain[ny*w+nx]===2)continue;
  distance=Math.min(distance,Math.hypot(x-Math.max(nx,Math.min(nx+1,x)),y-Math.max(ny,Math.min(ny+1,y))));
 }
 return Math.min(1,distance/.45);
}
export function trafficIndex(index,traffic){
 return traffic?.length?Object.assign(Object.create(index),{traffic}):index;
}

export function trafficClear(traffic,from,to){
 if(!traffic)return true;
 const left=Math.min(from.x,to.x),right=Math.max(from.x,to.x),top=Math.min(from.y,to.y),bottom=Math.max(from.y,to.y);
 for(const obstacle of traffic){
  const {x,y,radius}=obstacle;
  if(x+radius<=left||x-radius>=right||y+radius<=top||y-radius>=bottom)continue;
  if(segmentPointDistance(from,to,obstacle)>=radius)continue;
  if((from.x!==to.x||from.y!==to.y)&&(from.x-x)*(to.x-from.x)+(from.y-y)*(to.y-from.y)>=0)continue;
  return false;
 }
 return true;
}

export function continuousSegmentClear(index,a,b,radius=.12,{allowVault=false,ignoreProp=null,ignoreCliffs=false,allowWater=false,ignoreTraffic=false}={}){
 if(!ignoreTraffic&&!trafficClear(index.traffic,a,b))return false;
 const map=index.map;
 if([a,b].some(p=>!Number.isFinite(p.x)||!Number.isFinite(p.y)||p.x<radius||p.y<radius||p.x>map.width-radius||p.y>map.height-radius))return false;
 if(!ignoreCliffs&&segmentCrossesCliff(map,a,b,radius))return false;
 // Linear traversal with neighboring cells, followed by exact segment tests.
 // A long diagonal never scans the area of its bounding rectangle.
 const steps=Math.max(1,Math.ceil(Math.max(Math.abs(b.x-a.x),Math.abs(b.y-a.y))*2)),cells=new Set(),props=new Set();
 for(let i=0;i<=steps;i++){
  const x=Math.floor(a.x+(b.x-a.x)*i/steps),y=Math.floor(a.y+(b.y-a.y)*i/steps);
  for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++){
   const cx=x+dx,cy=y+dy;if(cx<0||cy<0||cx>=map.width||cy>=map.height)continue;
   const id=cy*map.width+cx;if(cells.has(id))continue;cells.add(id);
   if(!allowWater&&map.terrain[id]===2&&segmentHitsRect(a,b,cx-radius,cy-radius,cx+1+radius,cy+1+radius))return false;
   for(const prop of index.propsAt(cx,cy)){
    if(props.has(prop.id))continue;props.add(prop.id);
    if(prop.id===ignoreProp||(allowVault&&prop.traversal?.kind==='vault'&&(prop.traversal.activation??'auto')==='auto'))continue;
    if(propHitsSegment(prop,a,b,radius))return false;
   }
  }
 }return true;
}
