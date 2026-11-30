import {sampleClip,forwardKinematics,clamp} from './index.js';
import {poseDefaults} from './spatial.js';
const rad=Math.PI/180,lerp=(a,b,t)=>a+(b-a)*t,ease=t=>{t=clamp(t,0,1);return t*t*(3-2*t);},blend=(a,b,t)=>({x:lerp(a.x,b.x,t),y:lerp(a.y,b.y,t)});
export const ensembleEvents=['conversation','doze','meteor','share','share-missed','share-help','burn','fire-off','fire-relight','fire-on','food-throw','face-shoo','food-ready'];
/** Campfires saved before sharing moved into authored graphs (no `giver` role) keep the legacy director
 * (ensemble-legacy.js), as do sequence presentations, where graphs do not run. */
export const legacyCampfire=d=>d.presentation==='sequence'||!d.behaviorGraph?.roles?.giver;
function solve(shoulder,hand,bend){const dx=hand.x-shoulder.x,dy=hand.y-shoulder.y,d=Math.max(.001,Math.hypot(dx,dy)),reach=Math.min(d,51.8),target={x:shoulder.x+dx/d*reach,y:shoulder.y+dy/d*reach},h=Math.sqrt(Math.max(0,676-reach*reach/4)),elbow={x:(shoulder.x+target.x)/2-dy/d*h*bend,y:(shoulder.y+target.y)/2+dx/d*h*bend},upper=Math.atan2(elbow.y-shoulder.y,elbow.x-shoulder.x)/rad,lower=Math.atan2(target.y-elbow.y,target.x-elbow.x)/rad;return {upper,lower:((lower-upper+540)%360)-180,hand:((540-lower)%360)-180,target};}
// Captions for the authored share clips.
const shareModes={'share-give':'preparing gift','share-offer':'offering marshmallow','share-wait':'offering marshmallow','share-take':'reaching for gift','share-bite':'eating shared marshmallow','share-chew':'eating shared marshmallow','share-release':'smiling at friend','share-toss':'tossing missed gift'};
const socialModes={talking:'conversation',listening:'conversation',dozing:'dozing',stars:'stars',pointing:'pointing at meteor',watching:'watching meteor',roused:'fire',calling:'calling to friend'};
/** Draws the campfire for scenes whose fire recovery, cooking decisions, social life and sharing run in
 * authored graphs. It poses cooking from heat and the serve/burn activities it reads, cold and reaction
 * beats, faces and head beats from each camper's `social` input and the meteor streak; it reports fire
 * availability, heat signals and what it sees to the graphs and captions. It decides nothing on its own. */
export class CampfireEnsemble {
 constructor(document){this.document=document;this.config=document.ensemble;this.reset();}
 reset(){const d=this.document,graphs=d.actorBehaviors||[],recipes=Object.values(d.behaviorGraph?.activities||{});
  this.actorEvents=[];this.authoredCooking=new Set(graphs.filter(s=>s.outputs?.some(b=>b.source==='campfire.heat'||b.source==='input.heat')).map(s=>s.actor));
  this.performed=Object.fromEntries(['serve','burn'].map(clip=>[clip,recipes.filter(r=>r.variants?.some(v=>v.clip===clip)).map(r=>r.actor)]));
  this.emitterStates=new Map();this.scene={};this.graphFire=true;this.graphSocial=true;this.chatNoted=null;this.shareNoted=null;const lit=this.sourceAvailable();this.graphEvents=lit?[]:[{event:'fire-blocked'}];this.fire={lit,phase:lit?'lit':'cold',at:0,changedAt:lit?-1:0,actor:null,recoveryRequested:false,blocked:false};this.cancelNoted=null;this.tickIndex=0;this.time=0;this.meteors=[];this.recent=[];
  this.members=this.config.members.map((id,i)=>({id,index:i,heat:[.45,.05,.3,.6][i]??.3,stage:null,own:false,burned:false,errand:false,errandAt:-Infinity,retired:false,social:'none',socialFrom:'none',socialAt:-99,clip:'',holds:false,shareCut:false}));
  if(!lit)this.blockRestart();}
 random(){this.rng=(Math.imul(this.rng??this.config.seed>>>0,1664525)+1013904223)>>>0;return this.rng/4294967296;}
 event(type,actors,detail=''){this.recent.push({type,actors,time:this.time,detail});if(this.recent.length>32)this.recent.shift();}
 drainEvents(){const events=this.graphEvents;this.graphEvents=[];return events;}
 // Host requests for social beats and shares become scene-graph events; the graph's own `meteor` action draws the streak.
 trigger(type,payload={},fromGraph=false){if(!ensembleEvents.includes(type))throw new Error('Unknown ensemble event.');
  if(['conversation','doze','meteor','share','share-missed','share-help'].includes(type)){if(type==='meteor'&&fromGraph)this.meteor();else if(!fromGraph)this.graphEvent({event:type,...(payload.actor?{actor:payload.actor}:{})});return;}
  if(type==='fire-off')this.extinguish();else if(type==='fire-on')this.ignite(payload.actor);else if(type==='food-throw'||type==='face-shoo')this.react(type,payload);else if(type==='food-ready'){const a=this.members.find(a=>a.id===payload.actor);if(a&&this.actorSignal(a.id,'heating'))this.ready(a);}else if(type==='burn'){const a=this.members.find(a=>(!payload.actor||a.id===payload.actor)&&!a.retired&&!this.sharing(a));if(a)this.burn(a,'demo');}}
 meteor(){const reverse=this.random()<.35,start={x:reverse?720:70,y:25+this.random()*35},end={x:reverse?110:720,y:135+this.random()*30},noticer=this.members.find(a=>this.scene[a.id]?.roles?.includes('noticer'))?.id;this.meteors=[{start,end,at:this.time,duration:3.8,noticer},...this.meteors].slice(0,2);this.event('meteor',noticer?[noticer]:[]);}
 // A giver or receiver of an authored share; it keeps its own pose and does not cook meanwhile.
 sharing(a){const r=this.scene[a.id]?.roles;return !!r&&(r.includes('giver')||r.includes('receiver'));}
 // `busy` also covers any reaction, so chores skip a camper who is reacting; heating pauses only for a stolen snack.
 actorSignal(id,source){const a=this.members.find(v=>v.id===id);if(!a)return undefined;const occupied=a.retired||a.stage!==null||this.onErrand(a)||this.sharing(a)||a.reaction?.type==='food-throw';if(source==='heat')return a.heat;if(source==='busy')return !!(occupied||a.reaction);if(source==='heating')return this.fire.lit&&!occupied;if(source==='distracted')return a.social!=='none';}
 setActorHeat(id,value){const a=this.members.find(v=>v.id===id);if(a)a.heat=clamp(value,0,2);}
 drainActorEvents(){const events=this.actorEvents;this.actorEvents=[];return events;}
 cookingEvent(a,event){if(this.authoredCooking.has(a.id)&&this.actorEvents.length<64)this.actorEvents.push({actor:a.id,event});}
 // An authored scene activity plays serve/burn when the document has one for this camper; otherwise the
 // drawing runs the rest of the cooking cycle on its own clock (`own`).
 performs(a,clip){return this.performed[clip].includes(a.id);}
 ready(a){a.burned=false;if(!this.performs(a,'serve')){a.stage=13.5;a.own=true;}this.event('ready',[a.id],a.social);this.cookingEvent(a,'cooking-busy');}
 burn(a,reason){if(!this.fire.lit)return;a.burned=true;a.startleAt=this.time;a.heat=1.04;if(!this.performs(a,'burn')){a.stage=12;a.own=true;}this.event('burn',[a.id],reason);this.event('burn-startle',[a.id]);this.cookingEvent(a,'cooking-burn');}
 // A stolen snack takes a camper's cycle over: the scene graph stops that camper's activity.
 takeOver(a,stage){if(a.stage!==null&&!a.own)this.graphEvent({event:'cooking-interrupted',actor:a.id});a.stage=stage;a.own=true;}
 graphEvent(e){this.graphEvents.push(e);if(this.graphEvents.length>32)this.graphEvents.shift();}
 sourceAvailable(){const flames=(this.document.emitters||[]).filter(e=>e.actor==='fire'&&e.type==='flame');if(flames.length)return flames.some(e=>(this.emitterStates?.get(e.id)??e.enabled)&&e.rate>0&&e.opacity>0);const fireActor=this.document.actors.find(a=>a.id==='fire');return !!this.document.packs[fireActor?.pack]?.parts.some(p=>/^flame-\d+$/.test(p.id));}
 setEmitterEnabled(id,enabled){if(typeof enabled!=='boolean')throw Error('Emitter enabled must be boolean.');const emitter=this.document.emitters?.find(e=>e.id===id);if(!emitter||emitter.actor!=='fire')return;const before=this.sourceAvailable();this.emitterStates.set(id,enabled);const after=this.sourceAvailable();if(before&&!after){this.extinguish();this.blockRestart();}else if(!before&&after)this.ignite();}
 // Authored recovery hears `fire-blocked`, so a helper goes back to the seat instead of waiting at a dead hearth.
 blockRestart(){const f=this.fire;if(!f.blocked){this.event('fire-restart-blocked',f.actor?[f.actor]:[],'no enabled flame with positive rate and opacity');this.graphEvent({event:'fire-blocked'});}f.blocked=true;f.recoveryRequested=false;return false;}
 // The fire helper, or a camper walking or standing away from the seat, is on an errand (a reservation alone is not).
 onErrand(a){const o=this.scene[a.id];return !!(o&&(o.moving||o.away||o.roles?.includes('helper')));}
 inFire(a){return this.onErrand(a);}
 // Social and cold poses stay with the ensemble even while a cooking activity plays; errands never do.
 claims(a){if(this.onErrand(a))return false;if(!this.fire.lit||a.reaction)return true;return a.social==='pointing';}
 extinguish(){const fire=this.fire;if(!fire.lit)return;fire.lit=false;fire.changedAt=this.time;fire.recoveryRequested=false;for(const a of this.members)a.burned=false;this.event('fire-off',[], 'the fire is cold');}
 ignite(by){const fire=this.fire,actor=by??fire.actor;if(!this.sourceAvailable()){if(fire.lit)this.extinguish();return this.blockRestart();}if(fire.lit)return true;fire.blocked=false;fire.lit=true;fire.changedAt=this.time;this.event('fire-lit',actor?[actor]:[]);this.graphEvent({event:'fire-lit',...(actor?{actor}:{})});}
 react(type,payload){const a=this.members.find(a=>a.id===payload.actor&&!a.retired)||(!payload.actor?this.members.find(a=>!a.retired&&!this.inFire(a)):null);if(!a||this.inFire(a))return;
  // A startled giver or receiver ends the share; the scene graph cleans it up.
  if(this.sharing(a))this.graphEvent({event:'share-abort',actor:a.id});
  const actor=this.document.actors.find(v=>v.id===a.id),x=Number.isFinite(payload.x)?payload.x:actor.transform.x,y=Number.isFinite(payload.y)?payload.y:actor.transform.y-20;a.reaction={type,at:this.time,until:this.time+(type==='food-throw'?3:1.6),x,y};
  if(type==='food-throw'){const floor=(actor.groundY??actor.transform.y+58*actor.transform.scale)-6,from={x,y:Math.min(y,floor)},vx=clamp(Number.isFinite(payload.vx)?payload.vx:(x-actor.transform.x)*1.6,-300,300),vy=clamp(Number.isFinite(payload.vy)?payload.vy:-100,-260,80),duration=clamp((-vy+Math.sqrt(vy*vy+600*Math.max(0,floor-from.y)))/300,.25,2.5);a.thrown={at:this.time,from,vx,vy,duration,toast:clamp(a.heat*.85,0,.92)};this.takeOver(a,19);a.burned=false;this.event('food-throw',[a.id]);this.event('angry',[a.id],'food taken away');}else this.event('shoo',[a.id],'too close to the face');
 }
 // Authored recovery: the scene graph reserves, walks and relights. The ensemble only reports what it sees
 // (the helper role holder and whether it walks) and tells the graph when that helper leaves the ensemble.
 narrateFire(){const f=this.fire,helper=this.members.find(a=>this.scene[a.id]?.roles?.includes('helper')),o=helper&&this.scene[helper.id];
  if(helper?.retired){if(this.cancelNoted!==helper.id){this.cancelNoted=helper.id;this.graphEvent({event:'helper-retired',actor:helper.id});this.event('fire-recovery-cancelled',[helper.id]);}}else this.cancelNoted=null;
  const phase=!helper||helper.retired?f.lit?'lit':'cold':!f.lit?o.moving?'approach':'relight':'return',actor=phase==='lit'||phase==='cold'?null:helper.id;
  if(phase!==f.phase||actor!==f.actor){if(phase==='approach'&&actor)this.event('fire-approach',[actor]);else if(phase==='relight'&&actor)this.event('fire-restart',[actor]);else if(f.phase==='return'&&f.actor&&!actor)this.event('fire-returned',[f.actor]);f.phase=phase;f.actor=actor;f.at=this.time;}}
 tickFire(){const f=this.fire;if(f.lit&&!this.sourceAvailable()){this.extinguish();this.blockRestart();}this.narrateFire();}
 firePose(a,f,time){const fire=this.fire,errand=a.errand?ease((time-a.errandAt)/.6):1-ease((time-a.errandAt)/.6),cold=(fire.lit?1-ease((time-fire.changedAt)/.9):ease((time-fire.changedAt)/1.2))*(1-errand),pack=this.document.packs[this.document.actors.find(v=>v.id===a.id).pack],pose=f.pose;
  if(cold<=0)return null;
  for(const name of ['hold','take']){const shoulder=pack.joints.find(j=>j.id===name+'-upper'),old=forwardKinematics(pack.joints,pose)[name+'-hand'],solved=solve(shoulder,blend(old,{x:-Math.sign(shoulder.x)*12,y:12},cold),shoulder.x>0?-1:1);pose[name+'-upper.rotation']=solved.upper;pose[name+'-elbow.rotation']=solved.lower;pose[name+'-hand.rotation']=solved.hand;pose[name+'-upper.yaw']=pose[name+'-elbow.yaw']=pose[name+'-hand.yaw']=0;}
  pose['root.x']=Math.sin(time*25+a.index)*.7*cold;pose['root.rotation']=Math.sin(time*21+a.index)*.7*cold;
  pose['food.opacity']*=1-cold;pose['toast.opacity']*=1-cold;pose['skewer.opacity']*=1-cold;pose['snack-flame.opacity']=0;pose['camp-cold.opacity']=cold*(.65+.25*Math.sin(time*17+a.index));pose['camp-chatter.opacity']=cold;pose['camp-smile.opacity']*=1-cold;pose['camp-chew-open.opacity']*=1-cold;pose['camp-chew-closed.opacity']*=1-cold;return 'shivering by the cold fire';
 }
 reactionPose(a,f,time){const reaction=a.reaction;if(!reaction)return null;const age=time-reaction.at,pack=this.document.packs[this.document.actors.find(v=>v.id===a.id).pack],pose=f.pose,envelope=ease(age/.18)*(1-ease((age-(reaction.type==='food-throw'?2.4:1.1))/.5));
  pose['camp-smile.opacity']*=1-envelope;pose['camp-brows.opacity']*=1-envelope;pose['camp-angry.opacity']=envelope;pose['camp-chew-open.opacity']*=1-envelope;pose['camp-chew-closed.opacity']*=1-envelope;
  if(reaction.type==='face-shoo'){const shoulder=pack.joints.find(j=>j.id==='take-upper'),side=shoulder.x>0?1:-1,old=forwardKinematics(pack.joints,pose)['take-hand'],hand={x:side*(36+Math.sin(age*15)*8),y:-21+Math.sin(age*12)*4},solved=solve(shoulder,blend(old,hand,envelope),-side);pose['take-upper.rotation']=solved.upper;pose['take-elbow.rotation']=solved.lower;pose['take-hand.rotation']=solved.hand;pose['take-upper.z']=48;}
  if(a.thrown){const throwAge=Math.max(0,time-a.thrown.at),q=clamp(throwAge/a.thrown.duration,0,1),p={x:a.thrown.from.x+a.thrown.vx*throwAge,y:a.thrown.from.y+a.thrown.vy*throwAge+150*throwAge*throwAge},cos=Math.cos(pose['root.yaw']*rad),safe=Math.abs(cos)<.2?Math.sign(cos||1)*.2:cos;pose['food.x']=(p.x-f.placement.x)/(f.placement.scale*safe);pose['food.y']=(p.y-f.placement.y)/f.placement.scale;pose['food.opacity']=1-ease((q-.84)/.16);pose['toast.opacity']=a.thrown.toast*pose['food.opacity'];pose['food.rotation']=throwAge*160;pose['food.bend']=0;pose['food.z']=70;pose['snack-flame.opacity']=0;}
  return reaction.type==='face-shoo'?'shooing an intrusive hand':'angry about the stolen marshmallow';
 }
 /** What the scene currently asks of each camper, as plain data: an active scene activity (clip and clip time), the
  * reservation and roles it holds, whether it walks or stands away from home, its `social` input and the shared
  * object it holds. */
 occupancy(c){const g=c.graph||c.behaviors,loco=c.kernel?.locomotion?.state,out={},at=id=>out[id]??={};
  for(const [actor,a] of g?.activities?.actions||[])if(a.active||a.recipe?.hold)Object.assign(at(actor),{activity:a.activity,clip:a.variant.clip,clipTime:a.start+a.elapsed});
  for(const r of g?.reservations||[])for(const actor of r.actors)at(actor).reserved=r.id;
  for(const [name,actor] of Object.entries(g?.roles||{}))if(actor)(at(actor).roles??=[]).push(name);
  for(const actor of Object.keys(loco?.walks||{}))at(actor).moving=true;
  for(const [actor,o] of Object.entries(loco?.offsets||{}))if(Math.hypot(o.x,o.y)>1e-6)at(actor).away=true;
  for(const a of c.actors)if(typeof a.runtime.inputs.social==='string')at(a.actor.id).social=a.runtime.inputs.social;
  for(const b of c.objects?.bodies||[])if(b.enabled&&b.owner)at(b.owner.actor).holds=b.id;
  return out;}
 /** Advance to the controller clock, then queue what the ensemble reports for the scene graph. */
 sync(c,cast){this.advance(c.time,cast,this.occupancy(c));this.drain(c);}
 drain(c){const g=c.graph||c.behaviors;for(const {event,...payload} of this.drainEvents())g?.dispatch(event,payload);}
 /** Tick-time only. `scene` is the controller's occupancy snapshot (occupancy): activities, reservations,
  * roles and walks. Frames never advance the ensemble. */
 advance(time,disabled,scene={}){this.members.forEach(a=>a.retired=disabled.has(a.id));this.scene=scene;const goal=Math.floor((time+1e-8)*20);while(this.tickIndex<goal){this.time=++this.tickIndex/20;this.tick();}}
 // Graph-driven social changes, read at tick time and narrated for captions, traces and the gallery.
 observeSocial(){const holder=role=>this.members.find(a=>!a.retired&&this.scene[a.id]?.roles?.includes(role))?.id,pair=[holder('chatA'),holder('chatB')],key=pair.every(Boolean)?pair.join('/'):null;
  for(const a of this.members){const next=a.retired?'none':this.scene[a.id]?.social||'none';if(next===a.social)continue;a.socialFrom=a.social;a.social=next;a.socialAt=this.time;
   if(next==='dozing'||next==='stars')this.event(next==='dozing'?'doze':'stars',[a.id]);else if(next==='pointing')this.event('point',[a.id]);else if(next==='calling')this.event('help',[a.id,holder('receiver')].filter(Boolean));
   else if(next==='watching'){const m=this.meteors[0];if(m&&!m.followed){m.followed=true;this.event('follow-gaze',this.members.filter(v=>v.id!==m.noticer&&!v.retired&&v.social!=='dozing').map(v=>v.id));}}
   else if(a.socialFrom==='dozing')this.event('wake',[a.id]);}
  if(key&&key!==this.chatNoted&&pair.some(id=>['talking','listening'].includes(this.scene[id]?.social)))this.event('conversation',pair);this.chatNoted=key&&(this.chatNoted===key||pair.some(id=>['talking','listening'].includes(this.scene[id]?.social)))?key:null;}
 // The authored share, narrated from what the graphs do: roles, share clips and who holds the snack. A giver or
 // receiver that leaves the ensemble ends the share (`share-abort`).
 observeShare(){const holder=r=>this.members.find(a=>this.scene[a.id]?.roles?.includes(r)),g=holder('giver'),r=holder('receiver'),key=g&&r?g.id+'/'+r.id:null;
  if(key&&key!==this.shareNoted){this.event('share',[g.id,r.id]);this.shareSeen=false;}this.shareNoted=key;
  // The receiver noticed once it sets off toward the giver or reaches for the snack.
  if(r&&!this.shareSeen&&(this.scene[r.id]?.moving||this.scene[r.id]?.clip==='share-take')){this.shareSeen=true;r.noticeAt=this.time;this.event('notice',[r.id,g.id]);}
  for(const a of this.members){const o=this.scene[a.id],clip=o?.clip||'',holds=!!o?.holds;
   if(this.sharing(a)&&a.retired){if(!a.shareCut){a.shareCut=true;this.graphEvent({event:'share-abort',actor:a.id});this.event('share-cancelled',[a.id]);}}else a.shareCut=false;
   if(clip!==a.clip){if(clip==='share-offer')this.event('offer',[a.id,r?.id].filter(Boolean));else if(clip==='share-toss')this.event('toss',[a.id],'into the fire');a.clip=clip;}
   if(holds!==a.holds){if(holds&&a.id===r?.id&&g)this.event('handoff',[g.id,a.id]);a.holds=holds;}}}
 observe(){this.observeSocial();this.observeShare();for(const a of this.members){const o=this.scene[a.id],errand=this.onErrand(a);if(errand!==a.errand){a.errand=errand;a.errandAt=this.time;}a.prevStage=a.stage;if(a.own)continue;const stage=o?.clip==='serve'?13.5+o.clipTime:o?.clip==='burn'?12+o.clipTime:null;if(a.stage!==null&&stage===null)a.burned=false;a.stage=stage;}}
 tick(){
  this.observe();this.tickFire();this.meteors=this.meteors.filter(m=>this.time-m.at<5);
  for(const a of this.members){if(a.retired){a.reaction=null;a.thrown=null;continue;}if(a.reaction&&this.time>=a.reaction.until){a.reaction=null;a.thrown=null;}if(a.reaction?.type==='food-throw'){if(a.thrown&&this.time-a.thrown.at>a.thrown.duration)a.thrown=null;continue;}
   if(a.own&&a.stage!==null){a.stage+=.05;if(a.stage>=24){a.stage=null;a.own=false;a.heat=0;a.burned=false;this.cookingEvent(a,'cooking-reset');}}}
 }
 /** Meteor age on the drawing clock. Reduced motion freezes effects time, so the streak holds where the
  * noticer first sees it (0.45 s in), which is where its arm points and the watchers' gaze follows. */
 meteorAge(m,time,settled){return settled?.45:time-m.at;}
 /** Pure: poses the frame from the state of the last tick. A camper whose pose an activity supplies keeps that
  * pose (only the head follows the look) unless a cold or meteor beat claims a cooking activity. Any other
  * activity (an errand, a share or an authored recipe such as a greeting) owns the whole pose. */
 apply(frame,disabled=new Set()){
  // Reduced motion freezes effects time: social beats show their held pose (arm up, head drooped), not their first frame.
  const time=frame.time,settled=frame.effectsTime===0&&time>0,byId=new Map(frame.actors.map(a=>[a.id,a]));
  for(const a of this.members){const f=byId.get(a.id),actor=this.document.actors.find(v=>v.id===a.id);if(!f)continue;f.heat=a.heat;f.placement??={...actor.transform};if(disabled.has(a.id)||f.inputs.action!=='campfire')continue;
   if(f.activity&&f.clip&&f.clip!=='serve'&&f.clip!=='burn'){if(shareModes[f.clip])f.activity=shareModes[f.clip];else if(this.inFire(a))f.activity=this.errandCaption(a);continue;}
   if(f.activity&&!this.claims(a)){const pack=this.document.packs[actor.pack];f.world=forwardKinematics(pack.joints,f.pose);f.activity=this.inFire(a)?this.errandCaption(a):a.burned&&a.stage<15?'burning':a.stage===null?f.activity:a.stage<17?'preparing':a.stage<19?'eating':'replacing';continue;}
   const pack=this.document.packs[actor.pack],stage=a.stage??Math.min(11.9,a.heat*12),pose={...poseDefaults(pack),...sampleClip({...pack.clips.campfire,loop:false},(stage-a.index*5+24)%24)},yaw=pose['root.yaw'],cos=Math.cos(yaw*rad);
   f.pose=pose;f.placement={...actor.transform};pose['snack-flame.opacity']=a.burned&&stage<15?.7+.25*Math.sin(time*14):0;pose['toast.opacity']=clamp(a.heat*.85,0,.92);if(stage>=19)pose['toast.opacity']=0;
   const setHand=(name,target)=>{const shoulder=pack.joints.find(j=>j.id===name+'-upper'),solved=solve(shoulder,target,shoulder.x>0?-1:1);pose[name+'-upper.rotation']=solved.upper;pose[name+'-elbow.rotation']=solved.lower;pose[name+'-hand.rotation']=solved.hand;return solved.target;};
   const local=point=>({x:(point.x-f.placement.x)/(actor.transform.scale*cos),y:(point.y-f.placement.y)/actor.transform.scale});
   let mode=this.onErrand(a)?this.errandCaption(a):a.stage===null?socialModes[a.social]||'fire':a.burned&&stage<15?'burning':stage<17?'preparing':stage<19?'eating':'replacing';
   const meteor=a.social==='pointing'&&a.stage===null?this.meteors[0]:null;if(meteor&&!this.inFire(a)){const age=settled?.9:time-a.socialAt+.45,sighted=settled?.45:a.socialAt-meteor.at+.45;
    // Indicate the first sighting once, then lower the arm while the eyes keep tracking. The pointing (take) arm
    // stays on its own side of the face: a sighting across the body points up past the cheek instead of over the chin.
    const target=blend(meteor.start,meteor.end,clamp(sighted/meteor.duration,0,1)),shoulder=pack.joints.find(j=>j.id==='take-upper'),world=forwardKinematics(pack.joints,pose),side=Math.sign(shoulder.x-world.head.x)||1,t0=local(target),d0=Math.hypot(t0.x-shoulder.x,t0.y-shoulder.y)||1,least=clamp((66-side*(shoulder.x-world.head.x))/49,-1,1),u=side*(t0.x-shoulder.x)/d0>=least?{x:(t0.x-shoulder.x)/d0,y:(t0.y-shoulder.y)/d0}:{x:side*least,y:-Math.sqrt(1-least*least)},point={x:shoulder.x+u.x*49,y:shoulder.y+u.y*49},t={x:point.x+u.x*100,y:point.y+u.y*100},rest=world['take-hand'],gesture=ease((age-.45)/.45)*(1-ease((age-1.15)/.75)),wrist=pose['take-hand.rotation'];setHand('take',blend(rest,point,gesture));pose['take-upper.z']=lerp(pose['take-upper.z'],48,gesture);const dir=Math.atan2(t.y-point.y,t.x-point.x)/rad,desired=((dir-pose['take-upper.rotation']-pose['take-elbow.rotation']+540)%360)-180;pose['take-hand.rotation']=wrist+(((desired-wrist+540)%360)-180)*gesture;
   }
   const since=time-a.socialAt,blink=(time+a.index*1.37)%4.7<.16,doze=mode==='dozing'&&since>.3,talk=a.social==='talking'&&a.stage===null&&Math.floor((time+a.index*1.4)*1.4)%3!==0,burn=mode==='burning',chew=mode==='eating';
   for(const id of ['camp-eyes','camp-eye-shine'])pose[id+'.opacity']=blink||doze?0:1;pose['camp-blink.opacity']=blink||doze?1:0;pose['camp-worried.opacity']=burn?1:0;pose['camp-brows.opacity']=burn?0:1;pose['camp-oh.opacity']=burn?1:0;pose['camp-smile.opacity']=burn||talk||chew?0:1;pose['camp-chew-open.opacity']=talk||chew?(Math.sin(time*21)+1)/2:0;pose['camp-chew-closed.opacity']=talk||chew?1-pose['camp-chew-open.opacity']:0;
   if(!a.burned)pose['camp-blow.opacity']=0;
   // Back-facing campers keep hands and food on the face side of the torso.
   if(cos<0)for(const id of ['hold-upper','take-upper','skewer','food'])pose[id+'.z']=id==='take-upper'&&mode==='pointing at meteor'?48:-42;
   const roused=a.social==='roused'&&a.stage===null,startleAt=roused?a.socialAt:a.startleAt,startled=startleAt!==undefined?clamp((time-startleAt)/.85,0,1):1;pose['camp-startle.opacity']=Math.sin(startled*Math.PI);pose['camp-sweat.opacity']=a.burned&&stage<16?.7:0;
   if(startled<1){pose['root.y']=-Math.sin(startled*Math.PI)*7;pose['camp-smile.opacity']=0;pose['camp-oh.opacity']=1;mode=roused?'woken with a start':'startled by burning food';}
   // A friend calling out to a share's receiver.
   if(a.social==='calling'&&a.stage===null){const call=settled?.6:Math.sin(clamp(since/1.1,0,1)*Math.PI);pose['camp-shout.opacity']=call;pose['camp-smile.opacity']=0;pose['camp-chew-open.opacity']=call>0?.7+.3*Math.sin(time*18):0;pose['camp-chew-closed.opacity']=0;}
   // A receiver who sets off toward an offer shows the notice sparkle (seated receivers' take clip carries its own).
   if(a.noticeAt!==undefined&&time-a.noticeAt<.8)pose['camp-notice.opacity']=Math.max(pose['camp-notice.opacity']||0,Math.sin(clamp((time-a.noticeAt)/.8,0,1)*Math.PI));
   this.socialHead(a,pose,time,settled);
   if(startled<1)pose['head.pitch']-=Math.sin(startled*Math.PI)*10;
   mode=this.firePose(a,f,time)||mode;mode=this.reactionPose(a,f,time)||mode;
   f.world=forwardKinematics(pack.joints,pose);f.activity=mode;f.heat=a.heat;
  }
  for(const a of this.document.actors.filter(a=>a.unlit)){const f=byId.get(a.id),p=this.document.packs[a.pack];if(f&&!disabled.has(a.id)&&p.clips.loop)f.pose={...poseDefaults(p),...sampleClip(p.clips.loop,time)};}
  const sky=byId.get(this.config.sky);if(sky&&!disabled.has(this.config.sky))for(let i=0;i<2;i++){const m=this.meteors[i],id='meteor-'+i,age=m?this.meteorAge(m,time,settled):0,t=m?clamp(age/m.duration,0,1):0,fade=m?ease(age/.18)*(1-ease((age-2.7)/1.1)):0;sky.pose[id+'.opacity']=fade;if(m){const point=blend(m.start,m.end,t);sky.pose[id+'.x']=point.x;sky.pose[id+'.y']=point.y;sky.pose[id+'.rotation']=Math.atan2(m.end.y-m.start.y,m.end.x-m.start.x)/rad;}for(let n=0;n<16;n++)sky.pose[id+'-tail-'+n+'.opacity']=fade*(1-n/16)**1.7;}for(const a of this.document.actors.filter(a=>a.unlit)){const f=byId.get(a.id);if(f)f.world=forwardKinematics(this.document.packs[a.pack].joints,f.pose);}
  const fireEmitters=this.document.emitters?.filter(e=>e.actor==='fire')||[];frame.emitterOverrides={...frame.emitterOverrides,...Object.fromEntries(fireEmitters.map(e=>[e.id,{enabled:this.fire.lit&&(this.emitterStates.get(e.id)??e.enabled)}]))};
  const giver=this.members.find(a=>this.scene[a.id]?.roles?.includes('giver'))?.id,receiver=this.members.find(a=>this.scene[a.id]?.roles?.includes('receiver'))?.id;
  frame.ensemble={fire:{lit:this.fire.lit,available:this.sourceAvailable(),blocked:this.fire.blocked,phase:this.fire.phase,actor:this.fire.actor,since:this.fire.at,heat:this.fire.lit?1:0},events:this.recent.map(e=>({...e})),sharing:!!(giver||receiver),...(giver||receiver?{share:{giver:giver??null,receiver:receiver??null}}:{})};return frame;
 }
 /** Head beats the graph asks for through the `social` input (the kernel's lookAt adds the look on top): a doze
  * sinks in two stages with one caught nod and breathes; waking lifts the head in half a second; a listener
  * nods now and then; a talker's head bobs with the words. */
 socialHead(a,pose,time,settled){const since=settled?60:time-a.socialAt,i=a.index,from=a.socialFrom==='dozing'&&a.social!=='dozing'?1-ease(since/.5):0;
  let droop=a.social==='dozing'?clamp(ease(since/1.3)*.62-Math.sin(clamp((since-1.3)/.7,0,1)*Math.PI)*.3+ease((since-2.1)/1.8)*.38,0,1):from;
  const breathe=Math.sin(time*1.3+i)*droop;pose['head.pitch']=(pose['head.pitch']||0)-17*droop+breathe*1.5;pose['head.rotation']=(pose['head.rotation']||0)+(9*droop+breathe*3)*(i%2?-1:1);pose['root.y']=(pose['root.y']||0)+2*droop;
  if(a.social==='listening'&&a.stage===null){const n=(time*.8+i*.37)%2.6;pose['head.pitch']-=n<.6?Math.sin(n/.6*Math.PI)*5*ease(since/.6):0;}
  if(a.social==='talking'&&a.stage===null)pose['head.rotation']=(pose['head.rotation']||0)+Math.sin(time*5.2+i)*1.6*ease(since/.4);}
 errandCaption(a){const f=this.fire;if(this.sharing(a))return this.scene[a.id]?.holds?'carrying a gift':'walking over to share';return f.actor!==a.id?'walking back to the seat':f.phase==='approach'?'walking to restart fire':f.phase==='relight'?'relighting the fire':'returning to the warm seat';}
}
