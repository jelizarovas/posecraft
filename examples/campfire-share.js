// Sharing a snack at the campfire, authored as data: clips baked from the scene layout, scene recipes, one
// graph-gated contact per camper, a shared snack object and states in the scene and camper graphs.
//
// Staging. Shares happen between the two campers on one side of the fire. The front-row camper always walks
// (moveTo the back-row camper with a stand-off, facing kept), so the walker keeps facing the flames both ways
// instead of turning its face toward the camera with the fire behind it. At the stand-off spot both campers
// cheat toward the camera with the fire in front of them: the back-row camper keeps facing the fire (turning
// outward would put its whole body on the unlit side of the point light) and only its head turns; the walker
// stands three-quarters inward. Their take hands meet at one authored point between them.
import {cookingPose,armPose,carryPose,prune,upgradeCampfireFire,fireOutActions,checkCampfireGraphLimits} from './campfire.js';
import {transitionBand} from '../src/profile-band.js';
const rad=Math.PI/180,ease=v=>{const t=Math.max(0,Math.min(1,v));return t*t*(3-2*t);},ramp=(t,a,b)=>ease((t-a)/(b-a)),mix=(a,b,t)=>({x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t});
const lerp=(a,b,t)=>a+(b-a)*t;
// Turns inside a clip use the band curve activity transitions use, so they never linger edge-on.
const turnYaw=(a,b,t)=>t<=0?a:t>=1?b:transitionBand.show(lerp(transitionBand.face(a),transitionBand.face(b),ease(t)));
export const SHARE_STAND=90;
export const SHARE_CLIPS=['share-give','share-offer','share-wait','share-take','share-bite','share-chew','share-release','share-toss'];
const shareRecipes={'share-give':{hold:true,blend:.3},'share-offer':{hold:true,blend:.3},'share-wait':{hold:true,blend:0},'share-take':{hold:true,blend:.3},'share-bite':{hold:true,blend:.12},'share-chew':{blend:0},'share-release':{blend:.15,interrupt:true},'share-toss':{blend:.15,interrupt:true}};
// The snack as a shared object, drawn with the camper marshmallow outline at scale 1 (the rows are 0.92 and 1.12).
const snackObject={id:'snack',name:'Shared marshmallow',shape:'circle',x:400,y:200,radius:6,path:'M-8 -10Q0 -14 8 -10L8 10Q0 14 -8 10Z',fill:'#e8c9a0',stroke:'#9c7b5c',mass:.05,restitution:.2,friction:.8,damping:.5,enabled:false};

/** Campers, pairs, stand-off spots and meeting points read from a campfire document (members, transforms,
 * ground lines and each pack's campfire yaw), so new scenes and converted older files bake the same clips. */
export function shareStaging(doc){
 const fire=doc.anchors?.fire&&doc.anchors.fire.type==='point'?doc.anchors.fire:{x:400,y:352};
 const info=doc.ensemble.members.map((id,i)=>{const a=doc.actors.find(v=>v.id===id),p=doc.packs[a.pack],yaw=p.clips.campfire.tracks['root.yaw'][0][1],stick=p.parts.find(v=>v.id==='roasting-stick');
  return {id,i,name:a.name||id,x:a.transform.x,rootY:a.transform.y,scale:a.transform.scale,ground:a.groundY??a.transform.y+58*a.transform.scale,yaw0:yaw,sign:p.joints.find(j=>j.id==='hold-upper').x>0?1:-1,length:+(/H(-?[\d.]+)/.exec(stick?.d||'')?.[1]||40),front:Math.cos(yaw*rad)<0,dir:a.transform.x<fire.x?-1:1};});
 for(const c of info)c.partner=info.find(o=>o!==c&&o.dir===c.dir&&o.front!==c.front)||null;
 for(const c of info){if(!c.partner)continue;const back=c.front?c.partner:c;c.stance=c.front?{x:back.x+back.dir*SHARE_STAND,y:back.ground-58*c.scale,yaw:-back.dir*55}:{x:c.x,y:c.rootY,yaw:c.yaw0};}
 const shoulder=c=>({x:c.stance.x+c.scale*(-c.sign*27)*Math.cos(c.stance.yaw*rad),y:c.stance.y});
 for(const c of info)if(c.partner){const a=shoulder(c),b=shoulder(c.partner);c.meet={x:(a.x+b.x)/2,y:(a.y+b.y)/2+22};}
 return {fire,campers:info};
}
// Every camp face layer, so a share clip never falls back to the original character face.
function face(add,t,{blink=false,worried=false,smile=true,oh=false,chew=null,disappointed=0,notice=0,cheeks=.12}={}){
 const chewing=chew!==null;
 for(const [id,v] of [['camp-original',0],['camp-point',0],['camp-eyes',blink?0:1],['camp-eye-shine',blink?0:1],['camp-blink',blink?1:0],['camp-brows',worried?0:1],['camp-worried',worried?1:0],['camp-smile',smile&&!oh&&!chewing?1:0],['camp-oh',oh?1:0],['camp-blow',0],['camp-chew-open',chewing?chew:0],['camp-chew-closed',chewing?1-chew:0],['camp-cheeks',chewing?.45:cheeks],['camp-cold',0],['camp-chatter',0],['camp-angry',0],['camp-startle',0],['camp-sweat',0],['camp-disappointed',disappointed],['camp-shout',0],['camp-notice',notice]])add(id+'.opacity',t,v,'step');
}
function bake(c,duration,spec){
 const tracks={},add=(k,t,v,e='linear')=>{(tracks[k]??=[]).push([time(t),Math.round(v*1e4)/1e4||0,e]);},n=Math.round(duration*24);
 for(let f=0;f<=n;f++){const t=f/24,s=spec(t),depth=Math.cos(s.yaw*rad)<0?-1:1;
  add('root.yaw',t,s.yaw);add('root.x',t,0);add('root.y',t,s.rootY||0);add('root.rotation',t,s.lean||0);add('root.pitch',t,0);
  for(const foot of ['leftFoot','rightFoot']){add(foot+'.y',t,0);add(foot+'.rotation',t,0);}
  for(const [name,side,hand,bend] of [['hold',c.sign,s.hold,-c.sign],['take',-c.sign,s.take,c.sign]]){const a=armPose({x:side*27,y:0},hand,bend);add(name+'-upper.rotation',t,a.upper);add(name+'-elbow.rotation',t,a.lower);add(name+'-hand.rotation',t,a.hand);add(name+'-upper.z',t,42*depth);}
  // A stick carried behind the back (`behind`) passes behind the head while the camper turns, never across its face.
  const k=s.stick,back=s.behind?-1:1;add('skewer.opacity',t,1);add('skewer.x',t,k.base.x);add('skewer.y',t,k.base.y);add('skewer.rotation',t,k.rotation);add('skewer.bend',t,k.bend||0);add('skewer.z',t,43*depth*back);
  const d=s.food;add('food.x',t,d.x);add('food.y',t,d.y);add('food.z',t,44*depth*back);add('food.rotation',t,d.rotation||0);add('food.bend',t,0);add('food.opacity',t,d.opacity??1,'step');add('toast.opacity',t,s.toast??.3);add('snack-flame.opacity',t,s.flame||0);add('snack-flame.rotation',t,s.flame?Math.sin(t*12)*12:0);
  add('head.rotation',t,s.roll||0);add('head.yaw',t,0);add('head.pitch',t,s.pitch||0);
  face(add,t,{blink:(t+c.i*1.1)%3.1<.12,...s.face});
 }
 return {duration:time(n/24),loop:false,tracks:compact(simplify(prune(tracks)))};
}
// Key times at 0.1 ms. A constant track keeps one key. An easing only matters on a key that starts a segment
// between different values, so it is dropped elsewhere (the last key, and keys followed by the same value).
const time=t=>Math.round(t*1e4)/1e4;
function compact(tracks){for(const [key,keys] of Object.entries(tracks)){const out=keys.every(k=>k[1]===keys[0][1])?[keys[0]]:keys;tracks[key]=out.map((k,i)=>{const next=out[i+1];return next&&next[1]!==k[1]?[k[0],k[1],k[2]]:[k[0],k[1]];});}return tracks;}
// Drops keys that linear interpolation of their neighbours reproduces within 0.01 (stepped keys are kept).
function simplify(tracks){for(const [key,keys] of Object.entries(tracks)){const out=[keys[0]];for(let i=1;i<keys.length-1;i++){const a=out.at(-1),b=keys[i],c=keys[i+1];if(a[2]!=='linear'||b[2]!=='linear'){out.push(b);continue;}const v=a[1]+(c[1]-a[1])*(b[0]-a[0])/(c[0]-a[0]);if(Math.abs(v-b[1])>.01)out.push(b);else{let ok=true;for(let j=out.length&&keys.indexOf(a)+1;j<=i;j++){const w=a[1]+(c[1]-a[1])*(keys[j][0]-a[0])/(c[0]-a[0]);if(Math.abs(w-keys[j][1])>.01){ok=false;break;}}if(!ok)out.push(b);}}if(keys.length>1)out.push(keys.at(-1));tracks[key]=out;}return tracks;}
const stickOf=p=>({base:p.base,rotation:p.stickRotation,bend:Math.max(0,1-p.projected/p.length)});
const carryStick=k=>({base:k.base,rotation:k.rotation,bend:0});
const blendStick=(a,b,t)=>({base:mix(a.base,b.base,t),rotation:lerp(a.rotation,b.rotation,t),bend:lerp(a.bend||0,b.bend||0,t)});

/** The seven share clips of one camper. Back-row campers act from their seat, front-row campers from the
 * stand-off spot beside their partner; every clip that meets the partner ends with the take hand exactly on
 * the pair's meeting point, so the graph-gated contact closes only numerical noise. */
export function shareClips(c,fire){
 const st=c.stance,cook=(t,yaw=c.yaw0)=>cookingPose(t,c.i,c.x,c.scale,c.ground,yaw),L=(p,yaw=st.yaw)=>({x:(p.x-st.x)/(c.scale*Math.cos(yaw*rad)),y:(p.y-st.y)/c.scale});
 const meet=L(c.meet),C={x:-c.sign*34,y:16},rest={x:-c.sign*39,y:30},mouth={x:-c.sign*4,y:-10},park=cook(16),parked={hold:park.holding,stick:stickOf(park)},carry=carryPose(c.sign,c.length);
 // What the hold arm does while the take hand shares: roasting at the seat, or the upright carry beside the partner.
 const holding=yaw=>{if(c.front)return {hold:carry.hold,stick:carryStick(carry),food:carry.food,rest:carry.take,behind:true};const r=cook(0,yaw);return {hold:r.holding,stick:stickOf(r),food:r.end,rest:r.hand};};
 const turnIn=(t,a,b)=>turnYaw(c.yaw0,st.yaw,ramp(t,a,b));
 // Withdraw, nod, take a fresh marshmallow from the bag onto the parked stick and go back to roasting (seat) or carrying (spot).
 const after=t=>{const yaw=c.front?turnYaw(st.yaw,c.yaw0,ramp(t,2.5,2.95)):turnYaw(st.yaw,c.yaw0,ramp(t,.6,1.3)),nod=-5*Math.sin(Math.PI*ramp(t,.4,1));
  if(t<1)return {yaw,...parked,take:mix(meet,rest,ramp(t,0,.6)),food:{...rest,opacity:0},pitch:nod,toast:0};
  if(t<2.4){const p=cook(20+1.5*Math.min(1,(t-1)/1.4));return {yaw,...parked,take:p.hand,food:{...p.food,opacity:20+1.5*Math.min(1,(t-1)/1.4)>=20.7?1:0},toast:0};}
  if(!c.front){const p=cook(21.5+1.5*Math.min(1,(t-2.4)/1),c.yaw0);return {yaw:c.yaw0,hold:p.holding,stick:stickOf(p),take:p.hand,food:p.end,toast:0};}
  const u=ramp(t,2.4,3);return {yaw,hold:mix(park.holding,carry.hold,u),stick:blendStick(parked.stick,carryStick(carry),u),take:mix(rest,carry.take,u),food:mix(park.end,carry.food,u),toast:0,behind:true};};
 const flame=fire.y-22,throwFrom={x:-c.sign*22,y:36};
 const clips={
  // Lower the stick, slide the marshmallow off into the take hand and hold it ready; at the last frame the
  // shared object takes over from the stick's food part (the graph attaches it on completion).
  'share-give':bake(c,2.4,t=>{const end=t>=2.4-1e-9;let p,take,food;
   if(t<1){p=cook(13.5+1.5*t);take=p.hand;food=p.food;}else if(t<1.9){p=cook(15.8+1.2*(t-1)/.9);take=p.hand;food=p.food;}else{p=cook(17);take=mix(p.food,C,ramp(t,1.9,2.4));food=take;}
   return {yaw:c.yaw0,hold:p.holding,stick:stickOf(p),take,food:{...food,opacity:end?0:1},toast:.35,roll:Math.sin(t*2)*1.5};}),
  // Turn to the partner and hold the snack out to the meeting point.
  'share-offer':bake(c,1,t=>{const u=ramp(t,.15,.95),p=mix(C,meet,u);p.y-=Math.sin(Math.PI*u)*5;return {yaw:turnIn(t,0,.5),...parked,take:p,food:{...p,opacity:0},pitch:-3*ease(t/.6),toast:0};}),
  // Keep offering while the partner has not taken it: a slow breath in the arm (under a unit, so a hand-off at any
  // moment closes cleanly), a questioning head tilt and a nudge of the head toward the partner, ending on the meeting point.
  'share-wait':bake(c,6,t=>{const nudge=Math.sin(Math.PI*ramp(t,3.6,4.6)),p={x:meet.x,y:meet.y-.8*Math.sin(t*1.7)*(1-ramp(t,5.4,6))};return {yaw:st.yaw,...parked,take:p,food:{...p,opacity:0},pitch:-3+3*nudge,roll:-6*Math.sin(Math.PI*ramp(t,1.6,2.8))*(c.dir)+4*nudge*c.dir,toast:0,face:{smile:t<1.4||t>4}};}),
  // Notice, turn and reach the open take hand to the meeting point; the hold arm keeps roasting or carrying.
  'share-take':bake(c,1,t=>{const yaw=turnIn(t,0,.45),h=holding(yaw),u=ramp(t,.25,1),p=mix(h.rest,meet,u);p.y-=Math.sin(Math.PI*u)*4;return {yaw,hold:h.hold,stick:h.stick,behind:h.behind,take:p,food:h.food,face:{notice:Math.sin(Math.PI*Math.min(1,t/.7)),smile:t>.35}};}),
  // Bring the snack to the mouth (the object follows the hand; the graph hides it as the bite lands).
  'share-bite':bake(c,.9,t=>{const h=holding(st.yaw),u=ramp(t,0,.9),p=mix(meet,mouth,u);p.x+=-c.sign*6*Math.sin(Math.PI*u);return {yaw:st.yaw,hold:h.hold,stick:h.stick,behind:h.behind,take:p,food:h.food,pitch:-4*u,face:{oh:u>.75}};}),
  // Chew, nod thanks to the partner and settle back (seat: roasting; spot: carrying, facing the fire again).
  'share-chew':bake(c,2.6,t=>{const yaw=c.front?turnYaw(st.yaw,c.yaw0,ramp(t,2,2.45)):turnYaw(st.yaw,c.yaw0,ramp(t,1.8,2.6)),h=holding(yaw),chew=t<1.7?(Math.sin(t*21)+1)/2:null;
   return {yaw,hold:h.hold,stick:h.stick,behind:h.behind,take:mix(mouth,h.rest,ramp(t,.3,1.2)),food:h.food,pitch:-6*Math.sin(Math.PI*ramp(t,1.6,2.2)),roll:Math.sin(t*3)*1.2,face:{chew,cheeks:.3}};}),
  'share-release':bake(c,3.4,t=>({...after(t),face:{smile:true}})),
  // Disappointment, then an underhand lob into the fire from the take side (below the chin), then reload.
  'share-toss':bake(c,5,t=>{
   if(t>=2.6)return {...after(t-1.6),face:{smile:t>3.4}};
   const yaw=c.front?st.yaw:turnYaw(st.yaw,c.yaw0,ramp(t,.9,1.3)),fs=Math.sign((fire.x-st.x)/Math.cos(yaw*rad))||1,release={x:fs*34,y:12},low={x:-c.sign*26,y:32};
   const take=t<1?mix(meet,low,ramp(t,.1,1)):t<1.35?mix(low,throwFrom,ramp(t,1,1.35)):t<1.55?mix(throwFrom,release,ramp(t,1.35,1.55)):mix(release,rest,ramp(t,1.55,2.3));
   const marks=ramp(t,.2,.5)*(1-ramp(t,2.3,2.6)),common={yaw,...parked,take,rootY:3*ramp(t,0,.6)*(1-ramp(t,1.9,2.4)),lean:-c.dir*3*ramp(t,.1,.7)*(1-ramp(t,1.1,1.4)),pitch:-14*ramp(t,.1,.7)*(1-ramp(t,1.2,1.5)),toast:.35,face:{worried:t<2.4,smile:false,disappointed:marks}};
   if(t<1.55)return {...common,food:take};
   // Flight in scene space from the release point to the flames, drawn by the food part and gone as it lands.
   const ry=c.front?st.yaw:c.yaw0,from={x:st.x+c.scale*Math.cos(ry*rad)*release.x,y:st.y+c.scale*release.y},u=Math.min(1,(t-1.55)/1),q={x:lerp(from.x,fire.x,u),y:lerp(from.y,flame,u)-72*Math.sin(Math.PI*u)},local=L(q,ry);
   return {...common,food:{...local,rotation:170*u,opacity:t<2.56?1:0},flame:.9*ramp(t,2.3,2.48)};})
 };
 return clips;
}
// `interrupt` lets the giver's thanks or toss cut the waiting clip it may still be playing.
const recipe=(actor,clip,{hold,blend,interrupt})=>({actor,...(hold?{hold:true}:{}),...(blend?{transition:{duration:blend,...(interrupt?{interrupt:true}:{})}}:{}),variants:[{id:'once',clip,weight:1,speed:{min:1,max:1}}],success:{base:1,modifiers:[]},onStart:[],onSuccess:[],onFailure:[]});
// The take arm's elbow side, so the contact keeps the authored bend.
function bendOf(c,clip){const r=clip.tracks['take-elbow.rotation'].at(-1)[1];return r>=0?1:-1;}
const set=(variable,value)=>({type:'set',variable,value}),social=value=>({type:'input',actor:'$actor',input:'social',value}),look=(target,extra={})=>({type:'lookAt',actor:'$actor',target,...extra}),flames={type:'anchor',name:'flames'};
const on=(id,from,to,event,extra={})=>({id,from,to,event,weight:1,...extra}),after=(id,from,to,delay=0)=>({id,from,to,after:{min:delay,max:delay},weight:1});
const object=command=>({type:'object',command:{object:'snack',...command}});
/** Camper side of a share: states in the camper's own graph (giver and receiver paths), two handlers that
 * decide whether it notices an offer, and the meteor glance while it shares. */
function shareCamper(scope,c){
 const g=scope.graph,front=c.front,P=c.partner.id,side=c.dir<0?'left':'right',head={type:'joint',actor:P,joint:'head'},
  // A back-row camper only half-turns its head to its partner, so its face stays toward the fire light.
  partnerLook=(extra={})=>look(head,{...(front?{}:{weight:.55}),...extra}),perform=(clip,id)=>({type:'perform',activity:clip+'-'+c.id,id});
 const walk={type:'moveTo',id:'share-walk',actor:'$actor',target:{type:'actor',actor:P,standOff:SHARE_STAND,side},face:'keep',timeout:8},home={type:'moveTo',id:'share-home',actor:'$actor',target:{type:'home'},face:'keep',timeout:8};
 const engage=[set('focus',5),set('distracted',true),{type:'cancelTimer',id:'wake'},social('none')],rest=[set('focus',0),set('distracted',false),set('sharing',0),social('none'),look(flames)];
 Object.assign(g.variables,{sharing:0,shareAttend:0});g.variableBounds={...g.variableBounds,focus:{min:0,max:5}};
 scope.sensors=[...(scope.sensors||[]).filter(b=>b.variable!=='shareAttend'),{variable:'shareAttend',source:'scene.shareAttend'}];
 const done=front?'share-homeward':'share-rest';
 Object.assign(g.states,{
  'share-giving':{actions:[...engage,set('sharing',1),partnerLook(),perform('share-give','give')]},
  ...(front?{'share-carrying':{actions:[set('heat',0),walk]}}:{}),
  'share-offering':{actions:[...(front?[]:[set('heat',0)]),perform('share-offer','offer')]},
  'share-holding':{actions:[perform('share-wait','wait')]},
  'share-noticing':{actions:[...engage,set('sharing',2),partnerLook({duration:.6,id:'share-notice'}),front?walk:perform('share-take','take')]},
  ...(front?{'share-taking':{actions:[perform('share-take','take')]}}:{}),
  // The open hand is at the snack: switch on this camper's contact, which the scene graph waits for.
  'share-reaching':{actions:[{type:'contact',contact:'share-reach-'+c.id,enabled:true}]},
  // A friend's call to a receiver who has not noticed the offer.
  'share-calling':{actions:[social('calling'),look({type:'joint',actor:'$role.receiver',joint:'head'},{duration:1.4}),{type:'timer',id:'calm',event:'calm',after:{min:1.2,max:1.2}}]},
  'share-biting':{actions:[{type:'contact',contact:'share-reach-'+c.id,enabled:false},perform('share-bite','bite')]},
  'share-chewing':{actions:[object({type:'enable',enabled:false}),perform('share-chew','chew')]},
  'share-releasing':{actions:[perform('share-release','release')]},
  'share-tossing':{actions:[object({type:'enable',enabled:false}),perform('share-toss','toss')]},
  [done]:{actions:[...rest,...(front?[home]:[])]},
  'share-quit':{actions:[{type:'cancelActivity',actor:'$actor'},{type:'contact',contact:'share-reach-'+c.id,enabled:false},...rest,...(front?[home]:[])]}});
 const completed=id=>({match:{id}});
 g.edges.push(
  on('share-give','*','share-giving','share-give'),on('gave','share-giving',front?'share-carrying':'share-offering','actor.action.completed',completed('give')),
  ...(front?[on('reached-partner','share-carrying','share-offering','actor.arrived',completed('share-walk')),on('joined-partner','share-noticing','share-taking','actor.arrived',completed('share-walk'))]:[]),
  // The scene graph only delivers an offer the receiver can notice (shareAttend 1 or 2): an attentive camper notices
  // it, and a forced or called-out offer (2) is noticed whatever it was doing.
  on('noticed','*','share-noticing','share-offered',{when:{variable:'focus',op:'eq',value:0}}),on('called-out','*','share-noticing','share-offered',{when:{variable:'shareAttend',op:'eq',value:2}}),
  on('reaching',front?'share-taking':'share-noticing','share-reaching','actor.action.completed',completed('take')),
  on('calling','*','share-calling','share-call',{when:{variable:'focus',op:'eq',value:0}}),after('called','share-calling','roasting'),
  on('holding-out','share-offering','share-holding','actor.action.completed',completed('offer')),
  on('thanks','*','share-biting','share-thanks'),on('bitten','share-biting','share-chewing','actor.action.completed',completed('bite')),on('chewed','share-chewing',done,'actor.action.completed',completed('chew')),
  on('given','*','share-releasing','share-given'),on('refused','*','share-tossing','share-refused'),
  on('released','share-releasing',done,'actor.action.completed',completed('release')),on('tossed','share-tossing',done,'actor.action.completed',completed('toss')),
  on('share-over','*','share-quit','share-over'),
  ...(front?[on('home-again','share-homeward','roasting','actor.arrived',completed('share-home')),on('home-blocked','share-homeward','roasting','actor.command.failed',completed('share-home')),on('quit-home','share-quit','roasting','actor.arrived',completed('share-home')),on('quit-blocked','share-quit','roasting','actor.command.failed',completed('share-home'))]:[after('seated','share-rest','roasting'),after('quit','share-quit','roasting')]));
 g.handlers.push(
  // A meteor during a share: both look up for a moment, then back at each other; the share goes on.
  {event:'meteor-glance',when:{variable:'focus',op:'eq',value:5},actions:[look({type:'joint',actor:'night',joint:'meteor-0'},{id:'glance-up',duration:1.5,weight:.7})]},
  {event:'actor.look.completed',match:{id:'glance-up'},when:{variable:'focus',op:'eq',value:5},actions:[partnerLook()]});
}
// The receiver is the giver's neighbour on the same side of the fire. When that neighbour is busy, the other
// pair gets one chance (a random free giver there, then its neighbour) before the share is given up.
// Two campers who partner each other share the receiver handlers: the giver is reserved under `share`, so the
// receiver reservation's busy check leaves only its partner in the pair's pool (one pick, as before), and role
// conditions that rule out an unheld role and every other member select the pair. Retries stay one per giver:
// a retry moves the giver role while the event's handlers run, and each later handler is judged against the new
// holder, so whether the new giver retries in turn depends on the per-giver handler order.
// With `pairs` false every giver keeps its own triple, the form scenes were saved with before.
function shareGiverHandlers(campers,members,pairs=true){
 const free=[{variable:'focus',op:'eq',value:0},{variable:'cooking',op:'eq',value:false},{variable:'busy',op:'eq',value:false}],sharing=campers.filter(c=>c.partner),groups=[];
 for(const c of sharing){if(groups.some(g=>g.includes(c)))continue;const pair=pairs&&c.partner.partner===c&&members.filter(id=>id!==c.id&&id!==c.partner.id).length<=3;groups.push(pair?sharing.filter(o=>o===c||o===c.partner):[c]);}
 const other=c=>sharing.filter(o=>o.dir!==c.dir).map(o=>o.id),one=c=>({role:'giver',op:'eq',value:c.id});
 const retry=c=>other(c).length?[{event:'share-retry',when:one(c),actions:[{type:'reserve',id:'share',roles:['giver'],pool:other(c),where:free,order:'random',onSuccess:'share-other',onFailure:'share-none'}]}]:[];
 const receive=group=>{const [c]=group,ids=group.map(o=>o.id),when=group.length>1?[null,...members.filter(id=>!ids.includes(id))].map(value=>({role:'giver',op:'neq',value})):one(c),receiver=onFailure=>({type:'reserve',id:'share-to',roles:['receiver'],pool:group.length>1?ids:[c.partner.id],where:[{variable:'cooking',op:'eq',value:false},{input:'busy',op:'eq',value:false}],onSuccess:'share-ready',onFailure});
  return [{event:'share-giver',when,actions:[receiver(other(c).length?'share-retry':'share-none')]},{event:'share-other',when,actions:[receiver('share-none')]}];};
 return pairs?[...groups.flatMap(receive),...sharing.flatMap(retry)]:sharing.flatMap(c=>[...receive([c]),...retry(c)]);
}
const giverEvents=['share-giver','share-other','share-retry'];
/** Scenes saved with one handler triple per giver get the per-pair receiver handlers. Only an unedited share
 * upgrades: the givers are exactly the ensemble members, `share-pick` still reserves one under `share` (the
 * pair handlers rule givers in by ruling the other members out) and the per-giver handlers are as generated. */
function upgradeShareHandlers(scene){const g=scene.behaviorGraph,{campers}=shareStaging(scene),members=scene.ensemble.members,at=g.handlers.findIndex(h=>giverEvents.includes(h.event));
 const givers=g.roles.giver?.candidates,pick=g.states['share-pick']?.actions.some(a=>a.type==='reserve'&&a.id==='share'&&JSON.stringify(a.roles)==='["giver"]');
 if(at<0||!pick||JSON.stringify(givers)!==JSON.stringify(members)||JSON.stringify(g.handlers.filter(h=>giverEvents.includes(h.event)))!==JSON.stringify(shareGiverHandlers(campers,members,false)))return scene;
 const rest=g.handlers.filter(h=>!giverEvents.includes(h.event));rest.splice(at,0,...shareGiverHandlers(campers,members));g.handlers=rest;return scene;}
/** Adds sharing to a campfire whose fire, cooking and social life already run on graphs. Clips, recipes,
 * contacts, the snack object and graph states are authored data; artwork is untouched. */
export function withCampfireSharing(scene){
 const {fire,campers}=shareStaging(scene),g=scene.behaviorGraph,members=scene.ensemble.members,role=r=>'$role.'+r;
 for(const c of campers){if(!c.partner)continue;const pack=scene.packs[scene.actors.find(a=>a.id===c.id).pack];Object.assign(pack.clips,shareClips(c,fire));if(!pack.inputs.social.options.includes('calling'))pack.inputs.social.options.push('calling');
  for(const clip of SHARE_CLIPS)g.activities[clip+'-'+c.id]=recipe(c.id,clip,shareRecipes[clip]);
  const scope=scene.actorBehaviors.find(s=>s.actor===c.id);if(scope)shareCamper(scope,c);}
 scene.objects=[...(scene.objects||[]).filter(o=>o.id!=='snack'),structuredClone(snackObject)];scene.objectPhysics={...scene.objectPhysics,actorCollisions:false};
 scene.contacts=[...(scene.contacts||[]).filter(v=>!v.id.startsWith('share-reach-')),...campers.filter(c=>c.partner).map(c=>({id:'share-reach-'+c.id,name:'Take the shared snack ('+c.name+')',enabled:false,actor:c.id,chain:{upper:'take-upper',lower:'take-elbow',end:'take-hand'},target:{type:'object',object:'snack'},bend:bendOf(c,scene.packs[scene.actors.find(a=>a.id===c.id).pack].clips['share-take']),weight:1,start:0,end:180,gate:'graph',threshold:3,timeout:1,fadeIn:.15,fadeOut:.2,onSatisfied:'share-reached'}))];
 Object.assign(g.roles,{giver:{candidates:[...members],initial:null},receiver:{candidates:[...members],initial:null},caller:{candidates:[...members],initial:null}});
 Object.assign(g.variables,{sharing:0,shareAttend:0,shareHelp:0});
 const idle={variable:'sharing',op:'eq',value:0},free=[{variable:'focus',op:'eq',value:0},{variable:'cooking',op:'eq',value:false},{variable:'busy',op:'eq',value:false}];
 const stop=['give-up','share-stuck','help-check','let-go'].map(id=>({type:'cancelTimer',id})),endShare=[...stop,object({type:'enable',enabled:false}),{type:'broadcast',event:'share-over',target:'all',where:{variable:'focus',op:'eq',value:5}},{type:'release',id:'share'},{type:'release',id:'share-to'},{type:'role',role:'caller',actor:null},set('sharing',0)];
 g.states.warm.actions.push({type:'timer',id:'share-clock',event:'share-beat',after:{min:30,max:50},keep:true});
 Object.assign(g.states,{
  'share-pick':{actions:[{type:'reserve',id:'share',roles:['giver'],pool:[...members],where:free,order:'random',onSuccess:'share-giver',onFailure:'share-none'}]},
  // A share starts: the next unprompted one comes 65-100 s later.
  'share-prep':{actions:[set('sharing',1),{type:'broadcast',event:'share-give',target:[role('giver')]},{type:'timer',id:'share-clock',event:'share-beat',after:{min:65,max:100}}]},
  // The giver holds its snack ready: from here the snack is the shared object in the giver's take hand.
  'share-carry':{actions:[object({type:'enable',enabled:true}),object({type:'attach',actor:role('giver'),joint:'take-hand',maxDistance:2000})]},
  'share-offer':{actions:[{type:'broadcast',event:'share-offered',target:[role('receiver')],where:{variable:'shareAttend',op:'gte',value:1},delay:{min:.7,max:1.4}},{type:'timer',id:'give-up',event:'share-ignored',after:{min:6,max:6}},{type:'timer',id:'help-check',event:'share-help-check',after:{min:2.4,max:2.4}}]},
  // Someone else calls out to the receiver, which wakes a dozer and makes the next offer impossible to miss.
  'share-call':{actions:[{type:'broadcast',id:'call',event:'share-call',target:'one',where:free,exclude:[role('giver'),role('receiver')],assignRole:'caller'},set('shareAttend',2),{type:'broadcast',event:'noise',target:[role('receiver')],delay:{min:.5,max:.5}},{type:'broadcast',event:'share-offered',target:[role('receiver')],delay:{min:1.1,max:1.1}}]},
  'share-wait':{actions:[]},
  'share-noticed':{actions:[{type:'cancelTimer',id:'give-up'},{type:'lookAt',actor:role('receiver'),target:{type:'joint',actor:role('giver'),joint:'head'},weight:.7},{type:'timer',id:'share-stuck',event:'share-ignored',after:{min:9,max:9}}]},
  'share-reach':{actions:[]},
  // Both hands on the snack for a beat before the giver lets go: a named timer, so a reduced-motion still holds it.
  'share-hold':{actions:[{type:'timer',id:'let-go',event:'share-let-go',after:{min:.35,max:.35}}]},
  // The receiver's contact is satisfied: the transfer rechecks the owner and distance and keeps ownership on failure.
  'share-pass':{actions:[{type:'cancelTimer',id:'share-stuck'},{...object({type:'transfer',from:role('giver'),actor:role('receiver'),joint:'take-hand',maxDistance:4}),id:'handoff'}]},
  'share-done':{actions:[{type:'broadcast',event:'share-thanks',target:[role('receiver')]},{type:'broadcast',event:'share-given',target:[role('giver')]}]},
  'share-fail':{actions:[...stop,{type:'broadcast',event:'share-refused',target:[role('giver')]},{type:'broadcast',event:'share-over',target:[role('receiver')]}]},
  'share-end':{actions:[...stop,{type:'release',id:'share'},{type:'release',id:'share-to'},{type:'role',role:'caller',actor:null},set('sharing',0)]},
  'share-abort':{actions:endShare}});
 // Losing the fire ends a share the same way: the `fire-out` handler shared by `cold` and `blocked` cleans up whatever share is running.
 fireOutActions(g).push(...endShare);
 const ids=['share-pick','share-prep','share-carry','share-offer','share-call','share-wait','share-noticed','share-reach','share-hold','share-pass','share-done','share-fail'],douse=g.edges.find(e=>e.id==='douse-warm');
 const completed=id=>({match:{id}});
 g.edges.push(
  ...['share-beat','share','share-missed','share-help'].map(event=>on('start-'+event,'warm','share-pick',event)),
  on('share-giver-none','share-pick','share-end','share-none'),on('share-ready','share-pick','share-prep','share-ready'),
  on('gift-ready','share-prep','share-carry','actor.action.completed',completed('give')),
  on('offered','share-carry','share-offer','actor.action.completed',completed('offer')),on('carry-blocked','share-carry','share-fail','actor.command.failed',completed('share-walk')),
  ...[['call-friend','share-call',1],['no-call','share-wait',0]].map(([id,to,v])=>on(id,'share-offer',to,'share-help-check',{when:{variable:'shareHelp',op:'eq',value:v}})),
  on('maybe-call','share-offer','share-call','share-help-check',{when:{variable:'shareHelp',op:'eq',value:2}}),on('maybe-wait','share-offer','share-wait','share-help-check',{when:{variable:'shareHelp',op:'eq',value:2}}),
  after('called','share-call','share-wait'),
  ...['share-offer','share-wait'].flatMap(from=>[on('noticed-'+from,from,'share-noticed','actor.look.completed',completed('share-notice')),on('ignored-'+from,from,'share-fail','share-ignored')]),
  on('reaching','share-noticed','share-reach','actor.action.completed',completed('take')),on('lost-'+'noticed','share-noticed','share-fail','share-ignored'),on('walk-failed-noticed','share-noticed','share-fail','actor.command.failed',completed('share-walk')),
  on('reached','share-reach','share-hold','share-reached'),on('let-go','share-hold','share-pass','share-let-go'),on('lost-reach','share-reach','share-fail','share-ignored'),
  on('handed','share-pass','share-done','actor.action.completed',completed('handoff')),on('dropped','share-pass','share-fail','actor.command.failed',completed('handoff')),
  on('share-thanked','share-done','share-end','actor.action.completed',completed('release')),on('share-tossed','share-fail','share-end','actor.command.failed',completed('toss')),on('share-tossed-done','share-fail','share-end','actor.action.completed',completed('toss')),
  after('share-ended','share-end','warm'),after('share-aborted','share-abort','warm'),
  ...ids.map(from=>on('abort-'+from,from,'share-abort','share-abort')),
  ...(douse?ids.map(from=>({...douse,id:'douse-'+from,from})):[]));
 g.handlers.push(
  // Host requests and the share clock choose how the offer is received: noticed only by an attentive receiver
  // (1), always (2), and whether a friend may (2), must (1) or never (0) call out. Ignored while a share runs.
  // A clock beat that does not start a share (the fire is out, a conversation holds the scene, nobody is free)
  // tries again in 8-14 s; a share that starts sets the long interval (share-prep), so offers stay rare: one to three in five minutes.
  ...[['share-beat',1,2],['share',2,0],['share-missed',0,0],['share-help',0,1]].map(([event,attend,help])=>({event,when:idle,actions:[set('shareAttend',attend),set('shareHelp',help),...(event==='share-beat'?[{type:'timer',id:'share-clock',event:'share-beat',after:{min:8,max:14}}]:[])]})),
  ...shareGiverHandlers(campers,members),
  {event:'actor.action.completed',match:{id:'chew'},actions:[{type:'release',id:'share-to'}]});
 g.handlers.find(h=>h.event==='meteor')?.actions.push({type:'broadcast',event:'meteor-glance',target:'all',where:{variable:'focus',op:'eq',value:5},delay:{min:1,max:1},stagger:{min:.15,max:.3}});
 scene.requiredFeatures=[...new Set([...(scene.requiredFeatures||[]),'scene-objects','contacts','contact-targets','graph-contacts','graph-commands','graph-roles','graph-broadcast','graph-timers','graph-conditions'])];return scene;
}
// Scene-graph states of an authored share, by the phase names the legacy ensemble reported.
const SHARE_PHASES={'share-pick':'prepare','share-prep':'prepare','share-carry':'carry','share-offer':'offer','share-call':'offer','share-wait':'offer','share-noticed':'notice','share-reach':'handoff','share-hold':'handoff','share-pass':'handoff','share-done':'eat','share-fail':'toss','share-end':'return','share-abort':'cancelled'};
/** One share view for hosts and galleries: the legacy ensemble's `frame.ensemble.share`, or for authored shares
 * the scene-graph state and roles, the snack object's owner and the receiver's reach contact. Null when no share runs. */
export function shareView(frame){const legacy=frame.ensemble?.share;if(legacy?.phase)return legacy;const roles=frame.behavior?.roles||{};if(!roles.giver||!roles.receiver)return null;
 const snack=frame.objects?.find(o=>o.id==='snack'),reach=frame.contacts?.find(c=>c.id==='share-reach-'+roles.receiver);
 return {phase:SHARE_PHASES[frame.behavior.state]||'return',giver:roles.giver,receiver:roles.receiver,owner:snack?.visible&&snack.owner?.actor||null,observer:roles.caller||null,giverHand:'take',receiverHand:'take',contact:reach?.active?reach.error:null};}
/** Explicit migration for campfires whose conversations, dozing and meteors already run on graphs: sharing
 * moves from the ensemble into clips, recipes, contacts, a snack object and graph states. */
export function convertCampfireSharing(document){
 if(document.ensemble?.type!=='campfire'||!document.behaviorGraph?.roles?.chatA||document.ensemble.members.some(id=>document.actorBehaviors?.find(s=>s.actor===id)?.graph.variables?.focus===undefined))throw Error('Convert the campfire conversations, dozing and meteors first.');
 // Already converted: only the fire-recovery and per-pair share-handler upgrades can apply. An unchanged file keeps its revision.
 if(document.behaviorGraph.roles.giver){const scene=checkCampfireGraphLimits(upgradeShareHandlers(upgradeCampfireFire(structuredClone(document))));if(JSON.stringify(scene)===JSON.stringify(document))return document;scene.revision++;return scene;}
 const scene=checkCampfireGraphLimits(withCampfireSharing(upgradeCampfireFire(structuredClone(document))));scene.revision++;return scene;
}
