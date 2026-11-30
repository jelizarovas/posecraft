import {clamp,constrainPose,forwardKinematics,wrapAngle} from './index.js';
import {spatialKinematics,spatialChannels} from './spatial.js';
import {resolveTarget,localPoint} from './scene-targets.js';
const deg=180/Math.PI,channels=['rotation','yaw','pitch'];
/** Bounded look-at offsets as plain replayable data. A critically damped spring
 * advances only on controller steps; frames read the spring without changing it. */
export class GazeRuntime {
 constructor(document){this.document=document;this.entries=new Map(document.gaze.map(e=>[e.actor,e]));this.reset();}
 reset(){this.state={};}
 busy(actor){return !!this.state[actor];}
 command(actor,{target,id,duration,weight=1},time,gen){const old=this.state[actor],replaced=old?.target&&old.id?{id:old.id,gen:old.gen}:null,s=this.state[actor]=old||{x:[0,0,0],v:[0,0,0]};Object.assign(s,{target:target.type==='clear'?null:target,id:id??null,gen,until:duration?time+duration:null,weight});return replaced;}
 // Desired offsets (degrees) from an evaluated frame that has no gaze applied. A positive yaw turns the face
 // toward screen right while it faces the camera (forward z > 0) and toward screen left while it faces away;
 // a positive pitch raises the face.
 goal(actor,frame,target,weight){const e=this.entries.get(actor),a=this.document.actors.find(a=>a.id===actor),pack=this.document.packs[a.pack],f=frame.actors.find(f=>f.id===actor),p=resolveTarget(this.document,frame,target);if(!p||!f)return null;
  const j=(pack.spatial?spatialKinematics(pack,f.pose):forwardKinematics(pack.joints,f.pose))[e.joint],q=localPoint(p,f.placement||a.transform),dx=q.x-j.x,dy=q.y-j.y,d=Math.hypot(dx,dy)||1,rotation=j.rotation??Math.atan2(j.m[3],j.m[0])*deg,turn=e.maxAngle??(e.maxYaw===undefined&&e.maxPitch===undefined?30:0);
  return [turn?clamp(wrapAngle(Math.atan2(dy,dx)*deg-rotation-(e.forward||0)),-turn,turn):0,e.maxYaw?clamp(Math.asin(dx/d)*deg*(j.m?.[8]<0?-1:1),-e.maxYaw,e.maxYaw):0,e.maxPitch?clamp(-Math.asin(dy/d)*deg,-e.maxPitch,e.maxPitch):0].map(v=>v*weight);}
 tick(dt,time,frame,reduced,disabled){const events=[];
  for(const [actor,s] of Object.entries(this.state)){if(disabled.has(actor))continue;
   if(s.target&&s.until!==null&&(reduced||time+1e-9>=s.until)){events.push({type:'actor.look.completed',actor,id:s.id,gen:s.gen});
    // Reduced motion collapses every duration except named timers: a timed look completes at once (so nothing
    // awaiting it stalls) and its pose holds until the next command. Graphs hold a beat on screen with a timer.
    if(reduced)s.until=null;else s.target=null;}
   let goal=[0,0,0];if(s.target){const g=this.goal(actor,frame(),s.target,s.weight);if(g)goal=g;else{events.push({type:'actor.command.failed',actor,id:s.id,gen:s.gen,reason:'lost-target'});s.target=null;}}
   const omega=this.entries.get(actor).omega??8,decay=Math.exp(-omega*dt);
   for(let i=0;i<3;i++){if(reduced){s.x[i]=goal[i];s.v[i]=0;continue;}const e=s.x[i]-goal[i],tmp=(s.v[i]+omega*e)*dt;s.v[i]=(s.v[i]-omega*tmp)*decay;s.x[i]=goal[i]+(e+tmp)*decay;}
   if(!s.target&&s.x.every((v,i)=>Math.abs(v)<1e-3&&Math.abs(s.v[i])<1e-2))delete this.state[actor];
  }
  return events;
 }
 apply(frame,disabled){if(!Object.keys(this.state).length)return frame;return {...frame,actors:frame.actors.map(f=>{const s=this.state[f.id];if(!s||disabled.has(f.id)||f.physics||f.sleeping)return f;const e=this.entries.get(f.id),a=this.document.actors.find(a=>a.id===f.id),pack=this.document.packs[a.pack];let pose={...f.pose};
   channels.forEach((c,i)=>{const key=e.joint+'.'+c;if(s.x[i]&&(c==='rotation'||pack.spatial))pose[key]=c==='rotation'?(pose[key]??0)+s.x[i]:clamp((pose[key]??0)+s.x[i],spatialChannels[c].min,spatialChannels[c].max);});
   pose=constrainPose(pack.joints,pose);return {...f,pose,world:forwardKinematics(pack.joints,pose)};})};}
}
