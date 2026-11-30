import {clamp,constrainPose,forwardKinematics,mixAngle,sampleClip,wrapAngle} from './index.js';
import {navigationObstacles,segmentClear} from './navigation.js';
import {nodeVisible} from './scene-graph.js';
import {resolveTarget,rootJoint} from './scene-targets.js';
const rad=Math.PI/180,dist=(a,b)=>Math.hypot(b.x-a.x,b.y-a.y);
/** Root locomotion for animated actors without Planck. Walks are plain data
 * (polyline, distance, speed and clip clock) so checkpoints and saves can copy them.
 * Routes are planned once per command: straight, a detour around the authored
 * avoid circle (planar) or a constant-side arc around it (arc). */
export class LocomotionRuntime {
 constructor(document){this.document=document;this.entries=new Map(document.locomotion.map(e=>[e.actor,e]));this.reset();}
 reset(){this.state={offsets:{},walks:{}};}
 busy(actor){return !!this.state.walks[actor];}
 position(actor){const a=this.document.actors.find(a=>a.id===actor),o=this.state.offsets[actor];return {x:a.transform.x+(o?.x||0),y:a.transform.y+(o?.y||0)};}
 obstacles(e,frame){const shapes=navigationObstacles({...this.document,objects:frame.objects??this.document.objects});return e.avoid&&e.mode!=='arc'?[...shapes,{shape:'circle',...e.avoid}]:shapes;}
 clear(e,frame,a,b){const lift=e.mode==='ground-x'?1:0;return segmentClear(this.obstacles(e,frame),{x:a.x,y:a.y-lift},{x:b.x,y:b.y-lift},{clearance:e.clearance??(e.mode==='ground-x'?0:12)});}
 destination(actor,w,frame,from){const doc=this.document,t=w.target,e=this.entries.get(actor);let p;
  if(t.type==='home'){const a=doc.actors.find(a=>a.id===actor);p={x:a.transform.x,y:a.transform.y};}
  else if(t.type==='actor'){const other=doc.actors.find(a=>a.id===t.actor),f=frame.actors.find(f=>f.id===t.actor);if(!other||!f||f.sleeping||!nodeVisible(doc,other))return null;const q=this.position(t.actor),side=t.side==='left'?-1:t.side==='right'?1:Math.sign(from.x-q.x)||1;p={x:q.x+side*(t.standOff??0),y:q.y};}
  else p=resolveTarget(doc,frame,t);
  if(!p)return null;if(e.mode==='ground-x')p={x:p.x,y:from.y};const d=dist(from,p);if(w.stop&&d>0){const k=Math.max(0,d-w.stop)/d;p={x:from.x+(p.x-from.x)*k,y:from.y+(p.y-from.y)*k};}
  return {x:clamp(p.x,0,doc.bounds.width),y:clamp(p.y,0,doc.bounds.height)};
 }
 route(e,frame,from,to){
  if(e.mode==='arc'){const c=e.avoid,R=c.radius+(e.clearance??12),a0=Math.atan2(from.y-c.y,from.x-c.x),turn=wrapAngle((Math.atan2(to.y-c.y,to.x-c.x)-a0)/rad)*rad,r0=Math.max(R,dist(from,c)),r1=Math.max(R,dist(to,c)),path=[from];for(let i=1;i<16;i++){const a=a0+turn*i/16,r=r0+(r1-r0)*i/16;path.push({x:c.x+Math.cos(a)*r,y:c.y+Math.sin(a)*r});}path.push(to);return path.every((p,i)=>!i||this.clear(e,frame,path[i-1],p))?path:null;}
  if(this.clear(e,frame,from,to))return [from,to];
  if(e.mode!=='planar'||!e.avoid)return null;
  // One corner beside the avoid circle: the path's side first, then wider and opposite corners (bounded tries).
  const c=e.avoid,dx=to.x-from.x,dy=to.y-from.y,len=Math.hypot(dx,dy)||1,n={x:-dy/len,y:dx/len},side=((from.x+to.x)/2-c.x)*n.x+((from.y+to.y)/2-c.y)*n.y<0?-1:1,R=c.radius+(e.clearance??12);
  for(const k of [1.42,2,3])for(const s of [side,-side]){const via={x:c.x+n.x*s*R*k,y:c.y+n.y*s*R*k};if(this.clear(e,frame,from,via)&&this.clear(e,frame,via,to))return [from,via,to];}
  return null;
 }
 plan(actor,w,frame){const from=this.position(actor),to=this.destination(actor,w,frame,from);if(!to){w.reason='lost-target';return false;}const path=this.route(this.entries.get(actor),frame,from,to);if(!path){w.reason='blocked';return false;}Object.assign(w,{path,seg:1,pos:from,length:path.slice(1).reduce((n,p,i)=>n+dist(path[i],p),0),traveled:0});return true;}
 command(actor,a,frame,time,gen,reduced){const events=[],old=this.state.walks[actor];delete this.state.walks[actor];if(old?.id)events.push({type:'actor.command.cancelled',actor,id:old.id,gen:old.gen});
  const e=this.entries.get(actor),f=frame.actors.find(f=>f.id===actor),w={id:a.id??null,gen,target:a.target,stop:a.stopDistance??0,speed:a.speed??e.speed,timeout:a.timeout??e.timeout??null,start:time,v:0,clip:0,retargets:0};
  if(!f||f.physics||f.recovery||f.sleeping)w.reason='unavailable';else if(this.plan(actor,w,frame)){this.state.walks[actor]=w;if(reduced)events.push(...this.advance(actor,w,0,true,()=>frame));return events;}
  events.push({type:'actor.command.failed',actor,id:w.id,gen,reason:w.reason});return events;
 }
 cancel(actor){const w=this.state.walks[actor];delete this.state.walks[actor];return w?[{type:'actor.command.cancelled',actor,id:w.id,gen:w.gen}]:[];}
 advance(actor,w,dt,reduced,frame){const a=this.document.actors.find(a=>a.id===actor),e=this.entries.get(actor),end=reason=>{delete this.state.walks[actor];return [{type:reason?'actor.command.failed':'actor.arrived',actor,id:w.id,gen:w.gen,...(reason?{reason}:{})}];};
  for(let pass=0;pass<4;pass++){const accel=w.speed*4,remaining=w.length-w.traveled;w.v=reduced?0:Math.min(w.speed,w.v+accel*dt,Math.sqrt(2*accel*remaining));w.clip+=dt;let travel=reduced?remaining:Math.min(remaining,Math.max(1,w.v)*dt);
   while(w.seg<w.path.length){const to=w.path[w.seg];if(this.document.objects?.length&&!reduced&&!this.clear(e,frame(),w.pos,to))return end('blocked');const d=dist(w.pos,to),step=Math.min(d,travel);if(d)w.pos={x:w.pos.x+(to.x-w.pos.x)*step/d,y:w.pos.y+(to.y-w.pos.y)*step/d};w.traveled+=step;travel-=step;if(d-step<1e-6){w.pos={...to};w.seg++;}else break;}
   this.state.offsets[actor]={x:w.pos.x-a.transform.x,y:w.pos.y-a.transform.y};if(w.seg<w.path.length)return [];
   // Actor targets may have moved while walking: recheck at arrival, at most three times.
   if(w.target.type!=='actor'||w.retargets>=3)return end();const to=this.destination(actor,w,frame(),w.pos);if(!to)return end('lost-target');if(dist(to,w.pos)<=2)return end();w.retargets++;const keep={v:w.v,clip:w.clip};if(!this.plan(actor,w,frame()))return end(w.reason);Object.assign(w,keep);if(!reduced)return [];
  }
  return end();
 }
 tick(dt,time,frame,reduced,disabled){const events=[];for(const [actor,w] of Object.entries(this.state.walks)){if(disabled.has(actor))continue;if(w.timeout!==null&&time-w.start+1e-9>=w.timeout){delete this.state.walks[actor];events.push({type:'actor.command.failed',actor,id:w.id,gen:w.gen,reason:'timeout'});continue;}events.push(...this.advance(actor,w,dt,reduced,frame));}return events;}
 apply(frame,disabled){const{offsets,walks}=this.state;if(!Object.keys(offsets).length)return frame;return {...frame,actors:frame.actors.map(f=>{const o=offsets[f.id];if(!o||disabled.has(f.id)||f.physics||f.recovery||f.sleeping)return f;
   const a=this.document.actors.find(a=>a.id===f.id),pack=this.document.packs[a.pack],e=this.entries.get(f.id),root=rootJoint(pack),t=f.placement||a.transform,w=walks[f.id],clip=w&&pack.clips[e.clip??'walk'];let pose={...f.pose};
   if(clip){const s=sampleClip({...clip,loop:true},w.clip),k=clamp(w.v/w.speed*1.5,0,1);for(const [key,v] of Object.entries(s))if(key!==root+'.x'&&key!==root+'.y')pose[key]=/\.(rotation|yaw)$/.test(key)?mixAngle(pose[key]??v,v,k):(pose[key]??v)+(v-(pose[key]??v))*k;}
   const r=-t.rotation*rad,dx=o.x/t.scale,dy=o.y/t.scale;pose[root+'.x']=(pose[root+'.x']??0)+dx*Math.cos(r)-dy*Math.sin(r);pose[root+'.y']=(pose[root+'.y']??0)+dx*Math.sin(r)+dy*Math.cos(r);
   pose=constrainPose(pack.joints,pose);return {...f,pose,world:forwardKinematics(pack.joints,pose),...(w?{state:'walk'}:{})};})};}
}
