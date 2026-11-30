import {clamp,constrainPose,forwardKinematics,mixAngle,sampleClip,wrapAngle} from './index.js';
import {navigationObstacles,segmentClear} from './navigation.js';
import {nodeVisible} from './scene-graph.js';
import {resolveTarget,rootJoint} from './scene-targets.js';
const rad=Math.PI/180,dist=(a,b)=>Math.hypot(b.x-a.x,b.y-a.y),POSTURE_BLEND=.35,PROFILE=22;
// A spatial rig seen edge-on is a sliver: turning walkers show the nearest three-quarter view instead,
// so a turn through profile cuts across the band and a sideways walk reads in three-quarter view.
const offProfile=yaw=>{const w=wrapAngle(yaw),d=Math.abs(w)-90;return Math.abs(d)<PROFILE?Math.sign(w||1)*(d<0?90-PROFILE:90+PROFILE):w;};
/** Root locomotion for animated actors without Planck. Walks are plain data
 * (polyline, distance, speed and clip clock) so checkpoints and saves can copy them.
 * Routes are planned once per command: straight, a detour around the authored
 * avoid circle (planar) or a constant-side arc around it (arc). */
export class LocomotionRuntime {
 constructor(document){this.document=document;this.entries=new Map(document.locomotion.map(e=>[e.actor,e]));this.reset();}
 // `away` holds the eased posture weight and facing (absolute root yaw) of profiles with `posture` or `turn`.
 reset(){this.state={offsets:{},walks:{},away:{}};}
 busy(actor){return !!this.state.walks[actor];}
 // Placement space measures positions at the actor's ground point (groundY, else its root) and moves the frame placement.
 placed(actor){return this.entries.get(actor)?.space==='placement';}
 base(actor,ground=this.placed(actor)){const a=this.document.actors.find(a=>a.id===actor);return {x:a.transform.x,y:ground?a.groundY??a.transform.y:a.transform.y};}
 position(actor,ground){const b=this.base(actor,ground),o=this.state.offsets[actor];return {x:b.x+(o?.x||0),y:b.y+(o?.y||0)};}
 obstacles(e,frame){const shapes=navigationObstacles({...this.document,objects:frame.objects??this.document.objects});return e.avoid&&e.mode!=='arc'?[...shapes,{shape:'circle',...e.avoid}]:shapes;}
 clear(e,frame,a,b){const lift=e.mode==='ground-x'?1:0;return segmentClear(this.obstacles(e,frame),{x:a.x,y:a.y-lift},{x:b.x,y:b.y-lift},{clearance:e.clearance??(e.mode==='ground-x'?0:12)});}
 destination(actor,w,frame,from){const doc=this.document,t=w.target,e=this.entries.get(actor);let p;
  if(t.type==='home')p=this.base(actor);
  else if(t.type==='actor'){const other=doc.actors.find(a=>a.id===t.actor),f=frame.actors.find(f=>f.id===t.actor);if(!other||!f||f.sleeping||!nodeVisible(doc,other))return null;const q=this.position(t.actor,this.placed(actor)),side=t.side==='left'?-1:t.side==='right'?1:Math.sign(from.x-q.x)||1;p={x:q.x+side*(t.standOff??0),y:q.y};}
  // A profile's own spot for an anchor (where this walker stands to use it) replaces the anchor and its stop distance.
  else p=t.type==='anchor'&&e.spots?.[t.name]||resolveTarget(doc,frame,t);
  if(!p)return null;if(e.mode==='ground-x')p={x:p.x,y:from.y};const d=dist(from,p);if(w.stop&&d>0&&!(t.type==='anchor'&&e.spots?.[t.name])){const k=Math.max(0,d-w.stop)/d;p={x:from.x+(p.x-from.x)*k,y:from.y+(p.y-from.y)*k};}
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
  if(!f||f.physics||f.recovery||f.sleeping)w.reason='unavailable';else if(this.plan(actor,w,frame)){this.state.walks[actor]=w;
   // Facing starts from the yaw on screen, so a turn never snaps.
   // `rest` is the authored yaw the actor turns back to once home.
   if(e.turn){const away=this.state.away||={},s=away[actor]??={weight:0,yaw:null,rest:null},root=rootJoint(this.document.packs[this.document.actors.find(v=>v.id===actor).pack]);if(s.yaw===null||s.weight<=0)s.yaw=s.rest=f.pose[root+'.yaw']??0;}
   if(reduced){events.push(...this.advance(actor,w,0,true,()=>frame));this.ease(actor,0,true);}return events;}
  events.push({type:'actor.command.failed',actor,id:w.id,gen,reason:w.reason});return events;
 }
 cancel(actor){const w=this.state.walks[actor];delete this.state.walks[actor];return w?[{type:'actor.command.cancelled',actor,id:w.id,gen:w.gen}]:[];}
 advance(actor,w,dt,reduced,frame){const e=this.entries.get(actor),end=reason=>{if(e.turn&&w.heading!==undefined){const s=(this.state.away||={})[actor]??={weight:0,yaw:null,rest:null};if(reduced||s.yaw===null)s.yaw=w.heading;}delete this.state.walks[actor];return [{type:reason?'actor.command.failed':'actor.arrived',actor,id:w.id,gen:w.gen,...(reason?{reason}:{})}];};
  for(let pass=0;pass<4;pass++){const accel=w.speed*4,remaining=w.length-w.traveled;w.v=reduced?0:Math.min(w.speed,w.v+accel*dt,Math.sqrt(2*accel*remaining));w.clip+=dt;let travel=reduced?remaining:Math.min(remaining,Math.max(1,w.v)*dt);
   while(w.seg<w.path.length){const to=w.path[w.seg];if(this.document.objects?.length&&!reduced&&!this.clear(e,frame(),w.pos,to))return end('blocked');const d=dist(w.pos,to),step=Math.min(d,travel);if(d>1e-6)w.heading=Math.atan2(to.x-w.pos.x,to.y-w.pos.y)/rad;if(d)w.pos={x:w.pos.x+(to.x-w.pos.x)*step/d,y:w.pos.y+(to.y-w.pos.y)*step/d};w.traveled+=step;travel-=step;if(d-step<1e-6){w.pos={...to};w.seg++;}else break;}
   const b=this.base(actor);this.state.offsets[actor]={x:w.pos.x-b.x,y:w.pos.y-b.y};if(w.seg<w.path.length)return [];
   // Actor targets may have moved while walking: recheck at arrival, at most three times.
   if(w.target.type!=='actor'||w.retargets>=3)return end();const to=this.destination(actor,w,frame(),w.pos);if(!to)return end('lost-target');if(dist(to,w.pos)<=2)return end();w.retargets++;const keep={v:w.v,clip:w.clip};if(!this.plan(actor,w,frame()))return end(w.reason);Object.assign(w,keep);if(!reduced)return [];
  }
  return end();
 }
 tick(dt,time,frame,reduced,disabled){const events=[];for(const [actor,w] of Object.entries(this.state.walks)){if(disabled.has(actor))continue;if(w.timeout!==null&&time-w.start+1e-9>=w.timeout){delete this.state.walks[actor];events.push({type:'actor.command.failed',actor,id:w.id,gen:w.gen,reason:'timeout'});continue;}events.push(...this.advance(actor,w,dt,reduced,frame));}
  for(const actor of this.entries.keys())if(!disabled.has(actor))this.ease(actor,dt,reduced);return events;}
 // A cancelled activity leaves the actor at the yaw it showed; turning continues from there instead of snapping.
 hold(actor,pose){const s=this.state.away?.[actor],yaw=pose?.[rootJoint(this.document.packs[this.document.actors.find(a=>a.id===actor).pack])+'.yaw'];if(this.entries.get(actor)?.turn&&s&&Number.isFinite(yaw))s.yaw=wrapAngle(yaw);}
 /** Ease the posture weight in while the actor walks or stands away from home and out once it is back;
  * steer the facing toward the walking heading at `turn` degrees per second, and back home to the authored
  * yaw before the posture eases out, so the actor never spins faster than its turn rate. */
 ease(actor,dt,reduced){const e=this.entries.get(actor);if(!e.posture&&!e.turn)return;const state=this.state.away||={},w=this.state.walks[actor],o=this.state.offsets[actor],away=!!w||!!o&&Math.hypot(o.x,o.y)>1e-6;let s=state[actor];if(!s&&!away)return;s??=state[actor]={weight:0,yaw:null,rest:null};
  const step=reduced?360:(e.turn??0)*dt,steer=goal=>{const front=Math.abs(wrapAngle(s.yaw))<90,g=Math.abs(wrapAngle(goal))-90;let y=wrapAngle(s.yaw+clamp(wrapAngle(goal-s.yaw),-step,step));
   // Facing holds at the three-quarter edge of the profile band, and cuts across only once the goal lies beyond it
   // and the posture has fully eased in (a cut blended with the authored pose would read as a fast partial turn).
   if(Math.abs(Math.abs(y)-90)<PROFILE)y=Math.sign(y||1)*(front!==(Math.abs(g)>=PROFILE&&g<0!==front&&(reduced||s.weight>=1))?90-PROFILE:90+PROFILE);s.yaw=y;};
  // Standing away from home, the actor finishes turning toward its last walking heading.
  if(e.turn&&w?.heading!==undefined)s.goal=w.heading;if(e.turn&&away&&s.goal!==undefined){if(s.yaw===null)s.yaw=s.goal;steer(s.goal);}
  const turning=!away&&e.turn&&s.yaw!==null&&s.rest!==null&&Math.abs(wrapAngle(s.rest-s.yaw))>.5;if(turning)steer(s.rest);
  s.weight=reduced?away?1:0:clamp(s.weight+(away||turning?1:-1)*dt/POSTURE_BLEND,0,1);
  if(!away)delete s.goal;if(!away&&!turning&&s.weight<=0)delete state[actor];}
 // Posture and facing apply only while no scene activity poses the actor; an activity is a full override.
 apply(frame,disabled,performing=new Set()){const{offsets,walks}=this.state,away=this.state.away||{};if(!Object.keys(offsets).length&&!Object.keys(away).length)return frame;return {...frame,actors:frame.actors.map(f=>{const o=offsets[f.id],s=away[f.id];if(!o&&!s||disabled.has(f.id)||f.physics||f.recovery||f.sleeping)return f;
   const a=this.document.actors.find(a=>a.id===f.id),pack=this.document.packs[a.pack],e=this.entries.get(f.id),root=rootJoint(pack),t=f.placement||a.transform,w=walks[f.id],clip=w&&pack.clips[e.clip??'walk'],skip=key=>key===root+'.x'||key===root+'.y',mix=(pose,key,v,k)=>{pose[key]=/\.(rotation|yaw)$/.test(key)?mixAngle(pose[key]??v,v,k):key.endsWith('.z')?k<.5?pose[key]??v:v:(pose[key]??v)+(v-(pose[key]??v))*k;};let pose={...f.pose};
   if(s&&s.weight>0&&!performing.has(f.id)){if(e.posture&&pack.clips[e.posture])for(const [key,v] of Object.entries(sampleClip({...pack.clips[e.posture],loop:false},0)))if(!skip(key))mix(pose,key,v,s.weight);if(e.turn&&s.yaw!==null)pose[root+'.yaw']=mixAngle(pose[root+'.yaw']??0,s.yaw,s.weight);}
   if(clip){const sample=sampleClip({...clip,loop:true},w.clip),k=clamp(w.v/w.speed*1.5,0,1);for(const [key,v] of Object.entries(sample))if(!skip(key))mix(pose,key,v,k);}
   let placement=f.placement,groundY=f.groundY;
   if(o&&e.space==='placement'){placement={...t,x:t.x+o.x,y:t.y+o.y};const g=f.groundY??a.groundY;if(g!==undefined)groundY=g+o.y;}
   else if(o){const r=-t.rotation*rad,dx=o.x/t.scale,dy=o.y/t.scale;pose[root+'.x']=(pose[root+'.x']??0)+dx*Math.cos(r)-dy*Math.sin(r);pose[root+'.y']=(pose[root+'.y']??0)+dx*Math.sin(r)+dy*Math.cos(r);}
   if(e.turn&&pose[root+'.yaw']!==undefined)pose[root+'.yaw']=offProfile(pose[root+'.yaw']);
   pose=constrainPose(pack.joints,pose);return {...f,pose,world:forwardKinematics(pack.joints,pose),...(placement?{placement}:{}),...(groundY!==undefined?{groundY}:{}),...(w?{state:'walk'}:{})};})};}
}
