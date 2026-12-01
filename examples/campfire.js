import ona from './characters/ona.json' with {type:'json'};
import {addSpatialRig} from './spatial-rigs.js';
import {withCampfireSharing} from './campfire-share.js';
export {convertCampfireSharing,shareView} from './campfire-share.js';
const joint=(id,parent,x=0,y=0)=>({id,parent,x,y,rotation:0,min:-180,max:180,length:0});
const path=(id,joint,d,fill,extra={})=>({id,joint,d,fill,...extra});
const ellipse=(x,y,rx,ry)=>`M${x-rx} ${y}a${rx} ${ry} 0 1 0 ${2*rx} 0a${rx} ${ry} 0 1 0 ${-2*rx} 0`;
const flame='M-28 0C-57 -27 -6 -43 -19 -80C4 -66 7 -45 13 -54C30 -36 42 -20 28 0Z';
const ease=value=>{const t=Math.max(0,Math.min(1,value));return t*t*(3-2*t);};
const snack='M-8 -10Q0 -14 8 -10L8 10Q0 14 -8 10Z';
const pack=name=>({name,spatial:true,joints:[joint('root',null)],parts:[],clips:{},inputs:{},states:{},initial:'loop'});
const actor=(id,pack,layer)=>({id,name:id,pack,transform:{x:0,y:0,scale:1,rotation:0},...(layer?{layer,unlit:true}:{}),behavior:{mode:'animated',autoFace:false}});
function loop(p,duration,tracks){p.clips.loop={duration,loop:true,tracks};p.states.loop={clip:'loop',transitions:[]};}
function sky(){
 const p=pack('Night sky and clouds');
 p.parts.push(path('sky','root','M0 0H800V450H0Z','#101d33'),path('moon','root',ellipse(654,65,24,24),'#ecddae'),path('moon-shade','root',ellipse(663,57,23,23),'#101d33'));
 for(let i=0;i<55;i++){const random=k=>{const n=Math.sin(k*12.9898+78.233)*43758.5453;return n-Math.floor(n);},x=18+random(i+17)*765,y=20+random(i+183)*170,r=i%7===0?1.8:.8;p.parts.push(path('star-'+i,'root',ellipse(x,y,r,r),i%3?'#a5b3cb':'#f2dba8'));}
 const tracks={};
 for(let i=0;i<3;i++){const id='cloud-'+i;p.joints.push(joint(id,'root',400,75+i*40));p.parts.push(path(id,id,'M-92 15C-110 -1 -79 -16 -61 -10C-64 -43 -13 -46 1 -19C19 -37 53 -24 53 -7C101 -14 119 25 83 28H-66Z',['#24324b','#29364d','#202f46'][i]));const wrap=60-i*20,start=-300+i*1400/3-400;tracks[id+'.x']=i===0?[[0,start],[60,1100-400,'linear']]:[[0,start],[wrap-.001,1100-400,'step'],[wrap,-300-400,'step'],[60,start,'linear']];}
 p.parts.push(path('mountains','root','M0 270L95 170L175 250L286 153L405 255L503 169L620 265L715 183L800 243V450H0Z','#172b3a'),path('near-hills','root','M0 286Q113 244 246 283T509 274T800 279V450H0Z','#203930'),path('clearing','root','M0 334Q400 277 800 333V450H0Z','#334239'),path('fire-ground','root',ellipse(400,359,170,48),'#4b4b37'));
 for(const x of [28,72,744,785]){p.parts.push(path('pine-'+x,'root',`M${x} 171l-33 85h17l-28 51h88l-28 -51h17Z`,'#132c2b'));}
 for(let i=0;i<2;i++){
  const id='meteor-'+i;p.joints.push(joint(id,'root'));p.parts.push(path(id+'-head',id,ellipse(0,0,2.4,2.4),'#fff7d9',{opacityChannel:id+'.opacity'}));
  const t=8+i*27,theta=Math.atan2(140,620)*180/Math.PI;
  tracks[id+'.x']=[[0,100],[t,100],[t+3,720],[60,720]];tracks[id+'.y']=[[0,20],[t,20],[t+3,160],[60,160]];tracks[id+'.rotation']=[[0,theta],[60,theta]];tracks[id+'.opacity']=[[0,0],[t,0],[t+.2,1],[t+2.4,1],[t+3,0],[60,0]];
  for(let n=0;n<16;n++){const tail=id+'-tail-'+n,a=-n*7,b=-(n+1)*7,width=2*(1-n/16);p.joints.push(joint(tail,id));p.parts.push(path(tail,tail,`M${a} -${width}L${b} -${width*.7}L${b} ${width*.7}L${a} ${width}Z`,'#f4dfae',{opacityChannel:tail+'.opacity'}));tracks[tail+'.opacity']=tracks[id+'.opacity'].map(([time,value])=>[time,value*(1-n/16)**1.7]);}
 }

 loop(p,60,tracks);return p;
}
function fire(){
 const p=pack('Campfire stones and logs');
 for(let i=0;i<11;i++){const a=i*Math.PI*2/11,x=400+Math.cos(a)*53,y=353+Math.sin(a)*16;p.parts.push(path('stone-'+i,'root',ellipse(x,y,13,8),i%2?'#798077':'#5d6a64'));}
 p.parts.push(path('log-a','root','M360 344L442 358L438 370L357 355Z','#745032'),path('log-b','root','M365 365L439 340L445 350L371 376Z','#956543'),path('log-grain','root','M368 352L431 365M377 368L438 347','none',{stroke:'#3d3528',strokeWidth:2}));
 loop(p,4,{});return p;
}
const uniqueId=(items,preferred)=>{let id=preferred,n=2;while(items.some(item=>item.id===id))id=preferred+'-'+n++;return id;};
function addCampfireEffects(doc){
 doc.groups||=[];doc.emitters||=[];
 const group=(id,name)=>{const existing=doc.groups.find(g=>g.id===id&&g.name===name);if(existing)return existing.id;const value=uniqueId(doc.groups,id);doc.groups.push({id:value,name,parent:null});return value;};
 const scenery=group('scenery','Scenery'),characters=group('characters','Characters'),campfire=group('campfire','Campfire'),fireActor=doc.actors.find(a=>a.id==='fire');
 for(const a of doc.actors)if(!a.group)a.group=a.id==='night'?scenery:a.id==='fire'?campfire:characters;
 const defaults={actor:fireActor.id,group:fireActor.group,layer:'characters',enabled:true,randomness:.8,opacity:1};
 const effects=[
  {id:'fire-flame',name:'Campfire flame',type:'flame',x:400,y:352,rate:2.5,lifetime:1,speed:0,spread:16,seed:6713,size:80,color:'#ee6f32',maxParticles:3},
  {id:'fire-smoke',name:'Campfire smoke',type:'smoke',x:400,y:283,rate:2.2,lifetime:4.5,speed:19,spread:15,seed:6714,size:14,color:'#9da392',opacity:.17,maxParticles:24},
  {id:'fire-embers',name:'Campfire embers',type:'embers',x:400,y:323,rate:5,lifetime:3.2,speed:37,spread:23,seed:6715,size:2,color:'#ffcd76',opacity:.9,maxParticles:32}
 ].map(effect=>({...defaults,...effect,id:uniqueId(doc.emitters,effect.id)}));
 doc.emitters.push(...effects);doc.lighting={...doc.lighting,emitter:effects[0].id};doc.requiredFeatures=[...new Set([...(doc.requiredFeatures||[]),'scene-groups','procedural-emitters'])];return doc;
}
// Explicit migration only: opening a saved draft must never rewrite authored work.
export function convertCampfireEffects(document){
 const doc=structuredClone(document),a=doc.actors?.find(a=>a.id==='fire'),p=doc.packs?.[a?.pack];
 if(doc.kind!=='scene'||doc.ensemble?.type!=='campfire'||!p)throw new Error('Choose a campfire scene to convert its fire effects.');
 const effects=new Set(p.joints.filter(j=>j.parent==='root'&&/^(flame|ember|smoke)-\d+$/.test(j.id)).map(j=>j.id));
 if(doc.emitters?.some(e=>e.actor===a.id&&e.type==='flame'&&e.id===doc.lighting?.emitter))return doc;
 p.parts=p.parts.filter(part=>!(effects.has(part.id)&&part.joint===part.id));
 // Keep a legacy joint if custom artwork or a custom child still depends on it.
 const retained=new Set(p.parts.map(part=>part.joint));for(const expression of Object.values(p.expressions||{}))for(const key of Object.keys(expression))retained.add(key.split('.')[0]);for(const j of p.joints)if(!effects.has(j.id)&&j.parent)retained.add(j.parent);
 const removed=new Set([...effects].filter(id=>!retained.has(id)));p.joints=p.joints.filter(j=>!removed.has(j.id));
 for(const clip of Object.values(p.clips))for(const key of Object.keys(clip.tracks))if(removed.has(key.split('.')[0]))delete clip.tracks[key];
 doc.revision++;return addCampfireEffects(doc);
}

export function campPhase(time,index=0){const t=(time+index*5)%24;return t<9?'roasting':t<12?'toasting':t<13.5?'burning':t<15?'lowering the stick':t<15.8?'blowing':t<16.4?'reaching':t<17?'sliding off':t<19?'eating':t<20?'swallowing':t<21.5?'replacing':t<23?'returning to fire':'fresh';}
const mix=(a,b,t)=>({x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t});
const ramp=(t,a,b)=>ease((t-a)/(b-a));
const angle=v=>Math.atan2(v.y,v.x)*180/Math.PI;
const wrap=v=>((v+540)%360)-180;
export function armPose(shoulder,hand,bend){
 const dx=hand.x-shoulder.x,dy=hand.y-shoulder.y,d=Math.max(.001,Math.hypot(dx,dy)),h=Math.sqrt(Math.max(0,26*26-d*d/4));
 const elbow={x:(shoulder.x+hand.x)/2-dy/d*h*bend,y:(shoulder.y+hand.y)/2+dx/d*h*bend},upper=angle({x:elbow.x-shoulder.x,y:elbow.y-shoulder.y}),lower=angle({x:hand.x-elbow.x,y:hand.y-elbow.y});
 return {upper,lower:wrap(lower-upper),hand:wrap(-lower)};
}
// All contacts are solved in the character plane before baking portable keys.
export function cookingPose(t,index,x,scale,groundY=365,yaw=0){
 const facing=Math.cos(yaw*Math.PI/180),sign=(400-x)/facing>0?1:-1,rootY=groundY-58*scale,tip={x:(400+[-32,-10,12,34][index]-x)/(scale*facing),y:([267,275,269,279][index]-rootY)/scale},hold={x:sign*39,y:31},dist=Math.hypot(tip.x-hold.x,tip.y-hold.y),unit={x:(tip.x-hold.x)/dist,y:(tip.y-hold.y)/dist},roastBase={x:hold.x-unit.x*18,y:hold.y-unit.y*18},parkBase={x:sign*38,y:56},parkTip={x:0,y:-4},park=ramp(t,13.5,15)*(1-ramp(t,21.5,23)),base=mix(roastBase,parkBase,park),end=mix(tip,parkTip,park),length=Math.max(dist+18,Math.hypot(parkTip.x-parkBase.x,parkTip.y-parkBase.y)),projected=Math.hypot(end.x-base.x,end.y-base.y),direction={x:(end.x-base.x)/projected,y:(end.y-base.y)/projected},holding={x:base.x+direction.x*18,y:base.y+direction.y*18};
 const rest={x:-sign*39,y:30},bag={x:-sign*25,y:29},off={x:end.x+direction.x*10,y:end.y+direction.y*10},mouth={x:0,y:-12};let hand=rest,food=end;
 if(t>=15.8&&t<16.4)hand=mix(rest,end,ramp(t,15.8,16.4));
 else if(t>=16.4&&t<17){hand=food=mix(end,off,ramp(t,16.4,17));}
 else if(t>=17&&t<17.8){hand=food=mix(off,mouth,ramp(t,17,17.8));}
 else if(t>=17.8&&t<19){hand=food={x:mouth.x+Math.sin(t*15)*.8,y:mouth.y+Math.sin(t*15)*.6};}
 else if(t>=19&&t<20){hand=mix(mouth,rest,ramp(t,19,20));food=hand;}
 else if(t>=20&&t<20.7){hand=mix(rest,bag,ramp(t,20,20.7));food=hand;}
 else if(t>=20.7&&t<21.5){hand=food=mix(bag,end,ramp(t,20.7,21.5));}
 else if(t>=21.5&&t<22.3)hand=mix(parkTip,rest,ramp(t,21.5,22.3));
 return {base,end,length,projected,holding,hand,food,sign,stickRotation:angle(direction),stickYaw:Math.acos(Math.min(1,projected/length))*180/Math.PI};
}
// Every camp face layer, so an activity clip never falls back to the original character face.
function faceKeys(add,time,{blink=false,burn=false,blow=false,chew=false,bite=0,jolt=0,sweat=0,smile=!burn&&!blow&&!chew}={}){
 for(const [id,value] of [['camp-original',0],['camp-point',0],['camp-eyes',blink?0:1],['camp-eye-shine',blink?0:1],['camp-blink',blink?1:0],['camp-brows',burn?0:1],['camp-worried',burn?1:0],['camp-smile',smile?1:0],['camp-oh',burn?1:0],['camp-blow',blow?1:0],['camp-chew-open',chew?bite:0],['camp-chew-closed',chew?1-bite:0],['camp-cheeks',chew?.45:burn?.3:.12],['camp-cold',0],['camp-chatter',0],['camp-angry',0],['camp-startle',jolt],['camp-sweat',sweat],['camp-disappointed',0],['camp-shout',0],['camp-notice',0]])add(id+'.opacity',time,value,'step');
}
export const prune=tracks=>{for(const [key,keys] of Object.entries(tracks))tracks[key]=keys.filter((v,i)=>i===0||i===keys.length-1||v[1]!==keys[i-1][1]||v[1]!==keys[i+1][1]);return tracks;};
// Errand posture: the roasting stick is carried upright in the holding hand beside the body, the snack on top,
// the free hand relaxed. Depth hints stay at zero so the turning body decides what is in front.
export function carryPose(sign,length){const hold={x:sign*31,y:27},dir={x:sign*Math.sin(14*Math.PI/180),y:-Math.cos(14*Math.PI/180)},base={x:hold.x-dir.x*18,y:hold.y-dir.y*18};return {hold,take:{x:-sign*29,y:31},base,rotation:angle(dir),food:{x:base.x+dir.x*(length-1),y:base.y+dir.y*(length-1)}};}
function carryKeys(add,time,sign,length,take){const c=carryPose(sign,length);
 for(const [name,side,hand,bend] of [['hold',sign,c.hold,-sign],['take',-sign,take||c.take,sign]]){const pose=armPose({x:side*27,y:0},hand,bend);add(name+'-upper.rotation',time,pose.upper);add(name+'-elbow.rotation',time,pose.lower);add(name+'-hand.rotation',time,pose.hand);add(name+'-upper.z',time,0);}
 add('skewer.opacity',time,1);add('skewer.x',time,c.base.x);add('skewer.y',time,c.base.y);add('skewer.rotation',time,c.rotation);add('skewer.bend',time,0);add('skewer.z',time,0);
 add('food.x',time,c.food.x);add('food.y',time,c.food.y);add('food.z',time,0);add('food.rotation',time,0);add('food.bend',time,0);add('food.opacity',time,1);add('snack-flame.opacity',time,0);return c;}
// Fallback stand-off for helpers without an authored hearth spot (ground plane, from the fire centre).
const hearthStandOff=88,fireGround={x:400,y:352};
// Each camper's own hearth spot (the `fire` anchor spot in its locomotion profile, feet on the ground plane).
// Back campers are within reach and only lean in a step; front campers kneel in front of the fire's near
// corner, low enough that their head stays below the back row's feet, so no seated camper is hidden.
const hearthSpots=[{x:325,y:305},{x:468,y:297},{x:348,y:418},{x:452,y:418}];
// Relight at the hearth: face so the fire is beside the free hand, kneel a little (feet stay planted), reach in,
// blow on the embers and straighten back into the carry posture the walk arrives and leaves in. The clip holds
// that facing: the activity transition turns into it from the arrival (sweeping profile quickly) and the walk
// home turns on from it, so the helper turns once each way instead of swinging through profile and back.
function relightClip(hearth,sign,length){
 const dx=fireGround.x-hearth.x,dy=fireGround.y-hearth.y,facing=Math.atan2(dx,dy)*180/Math.PI,side=yaw=>Math.sign(dx/Math.cos(yaw*Math.PI/180))||1;
 // Keep the fire clearly to one side of the body (at most 41 degrees from facing the camera or from facing away)
 // and on the free hand's side, so the reach stays short and never crosses the torso.
 const near=Math.min(41,Math.abs(facing)),far=Math.max(139,Math.abs(facing)),turned=Math.sign(facing||1)*[Math.abs(facing)>90?far:near,Math.abs(facing)>90?near:far].find(yaw=>side(Math.sign(facing||1)*yaw)===-sign)??near,toward=-sign;
 const tracks={},add=(key,t,value,easing='linear')=>{const n=Object.is(value,-0)?0:value;(tracks[key]??=[]).push([t,n,easing]);},duration=2.6,carry=carryPose(sign,length);
 for(let n=0;n<=duration*24;n++){const t=n/24,w=ramp(t,0,.55)*(1-ramp(t,1.95,2.6)),poke=t>.75&&t<1.8?Math.sin((t-.75)*14)*3:0,reach={x:toward*44+toward*poke,y:15};
  add('root.yaw',t,turned);add('root.x',t,0);add('root.rotation',t,toward*Math.cos(turned*Math.PI/180)*5*w);add('root.y',t,4*w);add('root.pitch',t,0);
  for(const foot of ['leftFoot','rightFoot']){add(foot+'.y',t,-4*w);add(foot+'.rotation',t,0);}
  carryKeys(add,t,sign,length,mix(carry.take,reach,w));
  add('head.rotation',t,Math.sin(t*2.1)*1.5);add('head.yaw',t,0);
  faceKeys(add,t,{blow:t>.85&&t<1.75});
 }
 return {duration,loop:false,tracks:prune(tracks)};
}
// A linear window of the cooking cycle, so a scene activity can play serving or burning
// without wrapping the 24 s campfire clip (each camper's baked phase is offset).
function phaseClip(index,x,scale,groundY,yaw,from,to,startle){
 const sign=(400-x)/Math.cos(yaw*Math.PI/180)>0?1:-1,depth=Math.cos(yaw*Math.PI/180)<0?-1:1,tracks={},add=(key,t,value,easing='linear')=>{const n=Object.is(value,-0)?0:value;(tracks[key]??=[]).push([t,n,easing]);},frames=Math.max(1,Math.round((to-from)*24));
 for(let n=0;n<=frames;n++){
  const time=n/24,t=from+(to-from)*(frames?n/frames:0),c=cookingPose(t,index,x,scale,groundY,yaw),burn=t>=12&&t<15,blow=t>=15&&t<16.4,chew=t>=17.8&&t<19,blink=[2.2,6.6,10.4,15.4,19.6,22.8].some(at=>Math.abs(t-at)<.09),bite=(Math.sin(t*22)+1)/2,jolt=startle&&time<1.5?Math.sin(Math.min(1,time/.85)*Math.PI):0;
  add('camp-original.opacity',time,0);add('camp-point.opacity',time,0);add('root.yaw',time,yaw);add('root.y',time,-jolt*7);add('root.x',time,0);add('root.rotation',time,0);
  for(const [name,side,hand,bend] of [['hold',sign,c.holding,-sign],['take',-sign,c.hand,sign]]){const pose=armPose({x:side*27,y:0},hand,bend);add(name+'-upper.rotation',time,pose.upper);add(name+'-elbow.rotation',time,pose.lower);add(name+'-hand.rotation',time,pose.hand);add(name+'-upper.z',time,42*depth);}
  add('skewer.opacity',time,1);add('skewer.x',time,c.base.x);add('skewer.y',time,c.base.y);add('skewer.rotation',time,c.stickRotation);add('skewer.bend',time,Math.max(0,1-c.projected/c.length));add('skewer.z',time,42*depth);
  add('food.x',time,c.food.x);add('food.y',time,c.food.y);add('food.z',time,42*depth);add('food.rotation',time,0);add('food.bend',time,t>=17.8&&t<19?ramp(t,17.8,18.9):0);add('food.opacity',time,t>=19&&t<20.7?0:1,'step');add('toast.opacity',time,t<9||t>=19?0:Math.min(.9,(t-9)/3));add('snack-flame.opacity',time,burn?.65+.3*Math.sin(t*14):0,'step');add('snack-flame.rotation',time,Math.sin(t*12)*12);
  add('head.rotation',time,burn?Math.sin(t*9)*3:chew?Math.sin(t*22)*.6:Math.sin(t*.7)*1.5);add('head.yaw',time,0);
  faceKeys(add,time,{blink,burn,blow,chew,bite,jolt,sweat:startle&&t<16?.7:0});
 }
 return {duration:frames/24,loop:false,tracks:prune(tracks)};
}
function camper(index,x,scale,colors,hair,groundY=365,yaw=0){
 const p=structuredClone(ona.packs.ona);addSpatialRig(p,'ona');p.name='Camper '+(index+1);const sign=(400-x)/Math.cos(yaw*Math.PI/180)>0?1:-1,rootY=groundY-58*scale,length=cookingPose(0,index,x,scale,groundY,yaw).length;
 p.joints.push(joint('camp-original','root'));
 const shell=p.parts.find(v=>v.id==='face-0');Object.assign(shell,{d:'M-32 -47Q0 -55 32 -47Q42 -43 40 -10Q38 9 0 9Q-38 9 -40 -10Q-42 -43 -32 -47Z',transform:'',stroke:'#383936',strokeWidth:2.2});
 p.parts.find(v=>v.id==='face-1').opacityChannel='camp-original.opacity';
 // One opaque cap follows the head in depth. No front/back opacity swap.
 for(const id of ['hair-front','hair-rear-cap']){const part=p.parts.find(v=>v.id===id);part.opacityChannel='camp-original.opacity';delete part.spatial.facingFade;delete part.spatial.hairShell;}
 p.parts.push({id:'camp-hair-shell',joint:'head',d:'M0 0',fill:'#65504a',channel:'hair',stroke:'#383936',strokeWidth:1.5,variantInput:'hair',variants:{none:{visible:false}},spatial:{order:96,hairShell:{width:43,height:33,depth:31,y:-22}}});
 const tail=p.parts.find(v=>v.id==='hair-back');tail.spatial={depth:-23,center:[45,-10],order:-10};tail.variants.bob={visible:false};
 for(const part of p.parts)if(['leftArm','rightArm','eyes','mouth'].includes(part.joint)||['brows','hurt-cheek'].includes(part.id))part.opacityChannel='camp-original.opacity';
 const addPart=(...args)=>{const v=path(...args);v.showWhen={input:'action',equals:'campfire'};p.parts.push(v);return v;};
 for(const [name,side] of [['hold',sign],['take',-sign]]){
  p.joints.push(joint(name+'-upper','root',side*27,0),joint(name+'-elbow',name+'-upper',26,0),joint(name+'-hand',name+'-elbow',26,0));
  addPart(name+'-palm',name+'-hand','M0 0','none');
  addPart(name+'-skin',name+'-upper','M0 -7Q26 -7 52 -4.5Q58 0 52 4.5Q26 7 0 7Q-7 0 0 -7Z','#fafbf8',{channel:'skin',stroke:'#383936',strokeWidth:1.5,spatial:{order:100,softLimb:{elbow:name+'-elbow',hand:name+'-hand',radius:7}}});
 }
 p.joints.push(joint('camp-point','take-hand')); // Kept for older editable clips; no extra finger artwork.
 p.joints.push(joint('skewer','root'),joint('food','root'),joint('toast','food'),joint('snack-flame','food'));
 addPart('roasting-stick','skewer',`M0 0H${length}`,'none',{stroke:'#b99567',strokeWidth:2,opacityChannel:'skewer.opacity',spatial:{order:80,morph:{channel:'skewer.bend',target:'M0 0H0'}}});
 addPart('marshmallow','food',snack,'#fff1d9',{stroke:'#b79876',strokeWidth:.6,opacityChannel:'food.opacity',spatial:{order:90,morph:{channel:'food.bend',target:'M-8 0Q0 6 8 0L8 10Q0 14 -8 10Z'}}});
 addPart('toast','toast',snack,'#563523',{opacityChannel:'toast.opacity',spatial:{order:91,morph:{channel:'food.bend',target:'M-8 0Q0 6 8 0L8 10Q0 14 -8 10Z'}}});
 addPart('snack-flame','snack-flame',flame,'#ffad46',{transform:'scale(.23 .3)',opacityChannel:'snack-flame.opacity',spatial:{order:92}});
 const face=(id,d,fill,extra={})=>{p.joints.push(joint(id,'head'));return addPart(id,id,d,fill,{opacityChannel:id+'.opacity',spatial:{depth:26,order:60,facing:'front',mask:'face-0',surface:{x:0,width:44,depth:29}},...extra});};
 face('camp-eyes',ellipse(-15,-10,4.2,6)+ellipse(17,-10,4.2,6),colors.eyes,{channel:'eyes'});
 face('camp-eye-shine',ellipse(-16,-12,1.2,1.5)+ellipse(16,-12,1.2,1.5),'#fffdf4');
 face('camp-blink','M-20 -9Q-15 -5 -10 -9M12 -9Q17 -5 22 -9','none',{stroke:'#383936',strokeWidth:1.8});
 face('camp-brows','M-21 -21L-10 -22M11 -22L22 -21','none',{stroke:'#65504a',strokeWidth:1.7});
 face('camp-worried','M-21 -20L-10 -24M11 -24L22 -20','none',{stroke:'#65504a',strokeWidth:1.7});
 face('camp-smile','M-7 4Q0 13 7 4','none',{stroke:'#383936',strokeWidth:1.7});
 face('camp-oh',ellipse(0,6,4,6),'#513d35');
 face('camp-blow',ellipse(2,5,2.5,3),'#513d35');
 face('camp-chew-open','M-5 3Q0 1 5 3Q4 10 0 10Q-4 10 -5 3Z','#513d35');
 face('camp-chew-closed','M-5 5Q0 8 5 5','none',{stroke:'#383936',strokeWidth:1.8});
 face('camp-cheeks',ellipse(-23,2,5,2.5)+ellipse(23,2,5,2.5),'#d98978');
 // Short directed reactions sit outside the silhouette; no extra fingers or props.
 const mark=(id,d,color,filled=false)=>{p.joints.push(joint(id,'head'));addPart(id,id,d,filled?color:'none',{stroke:filled?'#465568':color,strokeWidth:filled?1.3:2.8,opacityChannel:id+'.opacity',spatial:{depth:32,order:125}});};
 mark('camp-startle','M-48 -48L-59 -61M-34 -60L-37 -75M49 -68L49 -54M49 -47L49 -45','#ffe697');
 mark('camp-sweat','M48 -46C47 -41 42 -37 42 -33C42 -25 53 -24 55 -32C57 -37 51 -42 48 -46Z','#acdce5',true);
 mark('camp-disappointed','M29 -47V-33M36 -45V-29M43 -42V-27','#899bbd');
 mark('camp-shout','M47 -8L60 -14M49 1L65 1M47 10L60 16','#ffe697');
 mark('camp-cold','M-51 -8L-56 -2L-51 4L-56 10M51 -8L56 -2L51 4L56 10','#b6dce8');
 face('camp-chatter','M-8 4L-4 2L0 4L4 2L8 4V9L4 7L0 9L-4 7L-8 9Z','#ebf8fc',{stroke:'#536576',strokeWidth:1.1});
 face('camp-angry','M-23 -22L-10 -17M10 -17L23 -22M-7 5Q0 1 7 5V9H-7Z','#f7e9d4',{stroke:'#4e3432',strokeWidth:2});
 mark('camp-notice','M-48 -67L-44 -58L-35 -54L-44 -50L-48 -41L-52 -50L-61 -54L-52 -58Z','#fff0b5',true);
 face('camp-startle-eyes',ellipse(-15,-10,5.5,8)+ellipse(17,-10,5.5,8),colors.eyes,{channel:'eyes',opacityChannel:'camp-startle.opacity'});
 face('camp-startle-mouth',ellipse(0,6,4.8,8),'#513d35',{opacityChannel:'camp-startle.opacity'});

 // Separate curved placements keep the near eye visible as the far eye turns away.
 for(const [id,left,right,x1,x2] of [
  ['camp-eyes',ellipse(-15,-10,4.2,6),ellipse(17,-10,4.2,6),-15,17],
  ['camp-startle-eyes',ellipse(-15,-10,5.5,8),ellipse(17,-10,5.5,8),-15,17],
  ['camp-eye-shine',ellipse(-16,-12,1.2,1.5),ellipse(16,-12,1.2,1.5),-15,17],
  ['camp-blink','M-20 -9Q-15 -5 -10 -9','M12 -9Q17 -5 22 -9',-15,17],
  ['camp-brows','M-21 -21L-10 -22','M11 -22L22 -21',-15,17],
  ['camp-worried','M-21 -20L-10 -24','M11 -24L22 -20',-15,17],
  ['camp-cheeks',ellipse(-23,2,5,2.5),ellipse(23,2,5,2.5),-23,23]]){
  const part=p.parts.find(v=>v.id===id);part.d=left;part.spatial.surface.x=x1;const other=structuredClone(part);other.id=id+'-right';other.d=right;other.spatial.surface.x=x2;p.parts.push(other);
 }
 const tracks={},add=(key,t,value,easing='linear')=>(tracks[key]??=[]).push([t,value,easing]);
 // 24 fps sampling preserves visible hand/food contact, including scrubbed frames.
 for(let n=0;n<=576;n++){
  const time=n/24,t=(time+index*5)%24,c=cookingPose(t,index,x,scale,groundY,yaw),burn=t>=12&&t<15,blow=t>=15&&t<16.4,chew=t>=17.8&&t<19,blink=[2.2,6.6,10.4,15.4,19.6,22.8].some(at=>Math.abs(t-at)<.09),bite=(Math.sin(t*22)+1)/2;
  add('camp-original.opacity',time,0);add('camp-point.opacity',time,0);add('root.yaw',time,yaw);
  for(const [name,side,hand,bend] of [['hold',sign,c.holding,-sign],['take',-sign,c.hand,sign]]){const pose=armPose({x:side*27,y:0},hand,bend);add(name+'-upper.rotation',time,pose.upper);add(name+'-elbow.rotation',time,pose.lower);add(name+'-hand.rotation',time,pose.hand);add(name+'-upper.z',time,42);}
  add('skewer.opacity',time,1);add('skewer.x',time,c.base.x);add('skewer.y',time,c.base.y);add('skewer.rotation',time,c.stickRotation);add('skewer.bend',time,Math.max(0,1-c.projected/c.length));add('skewer.z',time,43);
  add('food.x',time,c.food.x);add('food.y',time,c.food.y);add('food.z',time,44);add('food.rotation',time,0);add('food.bend',time,t>=17.8&&t<19?ramp(t,17.8,18.9):0);add('food.opacity',time,t>=19&&t<20.7?0:1,'step');add('toast.opacity',time,t<9||t>=19?0:Math.min(.9,(t-9)/3));add('snack-flame.opacity',time,burn?.65+.3*Math.sin(t*14):0,'step');add('snack-flame.rotation',time,Math.sin(t*12)*12);
  add('head.rotation',time,burn?Math.sin(t*9)*3:chew?Math.sin(t*22)*.6:Math.sin(t*.7)*1.5);add('head.yaw',time,0);
  for(const [id,value] of [['camp-eyes',blink?0:1],['camp-eye-shine',blink?0:1],['camp-blink',blink?1:0],['camp-brows',burn?0:1],['camp-worried',burn?1:0],['camp-smile',!burn&&!blow&&!chew?1:0],['camp-oh',burn?1:0],['camp-blow',blow?1:0],['camp-chew-open',chew?bite:0],['camp-chew-closed',chew?1-bite:0],['camp-cheeks',chew?.45:burn?.3:.12]])add(id+'.opacity',time,value,'step');
 }
 for(const id of ['camp-cold','camp-chatter','camp-angry','camp-startle','camp-sweat','camp-disappointed','camp-shout','camp-notice','camp-startle-eyes','camp-startle-mouth'])tracks[id+'.opacity']=[[0,0],[24,0]];
 // Drop only redundant held samples; retain transition endpoints and contact samples.
 for(const [key,keys] of Object.entries(tracks))tracks[key]=keys.filter((v,i)=>i===0||i===keys.length-1||v[1]!==keys[i-1][1]||v[1]!==keys[i+1][1]);
 p.clips.campfire={duration:24,loop:true,tracks};p.clips.serve=phaseClip(index,x,scale,groundY,yaw,13.5,24,false);p.clips.burn=phaseClip(index,x,scale,groundY,yaw,12,24,true);{const carry={},key=(k,t,value)=>{const v=Object.is(value,-0)?0:value;(carry[k]??=[]).push([0,v],[.5,v]);};carryKeys(key,0,sign,length);p.clips.carry={duration:.5,loop:false,tracks:carry};}p.clips.relight=relightClip(hearthSpots[index],sign,length);p.clips.stroll={duration:.5,loop:true,tracks:{'leftFoot.rotation':[[0,-16],[.25,16],[.5,-16]],'rightFoot.rotation':[[0,16],[.25,-16],[.5,16]],'leftFoot.y':[[0,0],[.12,-5],[.25,0],[.5,0]],'rightFoot.y':[[0,0],[.25,0],[.37,-5],[.5,0]]}};p.states.campfire={clip:'campfire',transitions:[]};p.inputs.action.options.push('campfire');p.inputs.action.default='campfire';p.initial='campfire';Object.assign(p.inputs,{heating:{type:'boolean',default:true},distracted:{type:'boolean',default:false},busy:{type:'boolean',default:false}});
 for(const [name,state] of Object.entries(p.states))state.transitions=p.inputs.action.options.filter(to=>to!==name).map(to=>({to,duration:.25,when:{input:'action',equals:to}}));
 const a={...structuredClone(ona.actors[0]),id:'camper-'+index,name:['Maple','Juniper','Ember','Clover'][index],pack:'camper-'+index,transform:{x,y:rootY,scale,rotation:0},groundY,appearance:{...ona.actors[0].appearance,...colors},inputs:{...ona.actors[0].inputs,action:'campfire',hair,emotion:'neutral'},behavior:{mode:'animated',autoFace:false}};return {a,p};
}
function ensureCookingInputs(scene,actorId){
 const pack=scene.packs?.[scene.actors.find(a=>a.id===actorId)?.pack];if(!pack)return;
 pack.inputs??={};pack.inputs.heating??={type:'boolean',default:true};pack.inputs.distracted??={type:'boolean',default:false};pack.inputs.busy??={type:'boolean',default:false};
}
// Cooking graphs read the campfire signals and publish them as the camper's ordinary inputs. When the
// scene has serve/burn activities for the camper, the graph performs them and resets on their completion;
// otherwise (older scenes) the ensemble runs the serving cycle itself.
function withCampfireCooking(scene){
 scene.actorBehaviors??=[];const recipes=scene.behaviorGraph?.activities||{},commands=!!scene.requiredFeatures?.includes('graph-commands'),own=(name,actor)=>recipes[name]?.actor===actor;
 for(const [i,actor]of scene.ensemble.members.entries()){
  if(scene.actorBehaviors.some(s=>s.actor===actor))continue;
  ensureCookingInputs(scene,actor);
  const perform=commands&&own('serve-'+actor,actor)&&own('burn-'+actor,actor),relight=commands&&own('relight-'+actor,actor);
  const edge=(id,from,to,variable,op,value,delay=0)=>({id,from,to,after:{min:delay,max:delay},weight:1,...(variable?{when:{variable,op,value}}:{})}),on=(id,from,to,event,match)=>({id,from,to,event,weight:1,...(match?{match}:{})}),set=(variable,value)=>({type:'set',variable,value});
  const states={roasting:{actions:[set('cooking',false)]},available:{actions:[]},blocked:{actions:[]},temperature:{actions:[]},attention:{actions:[]},waiting:{actions:[]},ready:{actions:[set('cooking',true),{type:'ensemble',event:'food-ready',actor:'$actor'}]},burned:{actions:[set('cooking',true),{type:'ensemble',event:'burn',actor:'$actor'}]},holding:{actions:[set('cooking',true)]},
   ...(perform?{serving:{actions:[set('cooking',true),{type:'perform',activity:'serve-'+actor,id:'serve'}]},burning:{actions:[set('cooking',true),{type:'cancelActivity',actor:'$actor'},{type:'perform',activity:'burn-'+actor,id:'burn'}]}}:{})};
  const done=[set('heat',0),set('cooking',false)];
  const handlers=[{event:'cooking-reset',actions:done},{event:'cooking-burn',actions:[set('heat',1.04),set('cooking',true)]},
   ...(perform?['serve','burn'].map(id=>({event:'actor.action.completed',match:{id},actions:done})):[]),
   ...(relight?[{event:'start-relight',actions:[{type:'perform',activity:'relight-'+actor,id:'relight'}]}]:[])];
  const edges=[edge('ready-temperature','roasting','available','heat','gte',.72,.05),edge('warm-enough','available','temperature','heating','eq',true),edge('wait-for-heat','available','blocked','heating','eq',false),edge('check-again','blocked','available',null,null,null,.05),edge('burn-threshold','temperature','burned','heat','gte',1.03),edge('attention-check','temperature','attention','heat','lt',1.03),edge('notice-food','attention','ready','distracted','eq',false),edge('miss-food','attention','waiting','distracted','eq',true),edge('check-food','waiting','available',null,null,null,.05),edge('serve-hold','ready','holding',null,null,null,.05),edge('burn-hold','burned','holding',null,null,null,.05),
   on('start-serving','*',perform?'serving':'holding','cooking-busy'),on('forced-burn','*',perform?'burning':'holding','cooking-burn'),on('fresh-food','*','roasting','cooking-reset'),
   ...(perform?[on('served','serving','roasting','actor.action.completed',{id:'serve'}),on('serve-failed','serving','roasting','actor.command.failed',{id:'serve'}),on('burnt','burning','roasting','actor.action.completed',{id:'burn'}),on('burn-failed','burning','roasting','actor.command.failed',{id:'burn'})]:[])];
  scene.actorBehaviors.push({id:actor+'-cooking',actor,sensors:[{variable:'heating',source:'campfire.heating'},{variable:'distracted',source:'campfire.distracted'},{variable:'busy',source:'campfire.busy'}],outputs:[{variable:'heat',source:'campfire.heat'},{variable:'heating',source:'input.heating'},{variable:'distracted',source:'input.distracted'},{variable:'busy',source:'input.busy'}],rates:[{variable:'heat',perSecond:.048+i*.002,when:{variable:'heating',op:'eq',value:true}}],graph:{seed:20260917+i*7919,variables:{heat:[.45,.05,.3,.6][i],heating:true,distracted:false,busy:false,cooking:false,free:true},variableBounds:{heat:{min:0,max:2}},initial:'roasting',states,handlers,edges}});
 }
 scene.requiredFeatures=[...new Set([...(scene.requiredFeatures||[]),'actor-behaviors'])];return scene;
}
// Fire recovery is authored. The scene graph reserves the last free camper in document order (not cooking,
// not reacting), walks them to a hearth spot beside the fire on their own side, asks their graph to perform the
// relight, lights the fire and sends them back. Dousing again mid-errand cancels the walk and the reservation.
function campfireDirection(members){
 const activities={};
 for(const id of members)for(const kind of ['serve','burn','relight'])activities[kind+'-'+id]={actor:id,...(kind==='relight'?{transition:{duration:.45}}:{}),variants:[{id:'once',clip:kind,weight:1,speed:{min:1,max:1}}],success:{base:1,modifiers:[]},onStart:[],onFailure:[],onSuccess:[]};
 const helper='$role.helper',home=id=>({type:'moveTo',id,actor:helper,target:{type:'home'},timeout:8}),douse=from=>({id:'douse-'+from,from,to:['approach','relight','light'].includes(from)?'abort':'cold',event:'extinguish-fire',weight:1}),on=(id,from,to,event,match)=>({id,from,to,event,weight:1,...(match?{match}:{})});
 const handlers=[{event:'ignite-fire',actions:[{type:'ensemble',event:'fire-on'}]},{event:'food-throw',actions:[{type:'ensemble',event:'food-throw',actor:'$actor'}]},{event:'face-shoo',actions:[{type:'ensemble',event:'face-shoo',actor:'$actor'}]},
  {event:'fire-lit',actions:[home('go-home')]},{event:'fire-blocked',actions:[{type:'cancelActivity',actor:helper},home('go-home')]},{event:'actor.arrived',match:{id:'go-home',actor:helper},actions:[{type:'release',id:'relight'}]},
  {event:'helper-retired',actions:[{type:'release',id:'relight'},{type:'cancelActivity',actor:'$actor'},{type:'cancelMotion',actor:'$actor'},{type:'moveTo',id:'go-seat',actor:'$actor',target:{type:'home'},timeout:8}]},
  {event:'cooking-interrupted',actions:[{type:'cancelActivity',actor:'$actor'}]}];
 const states={warm:{actions:[{type:'set',variable:'fireEnabled',value:true},{type:'cancelTimer',id:'relight-clock'}]},cold:{actions:[{type:'set',variable:'fireEnabled',value:false},{type:'ensemble',event:'fire-off'},{type:'timer',id:'relight-clock',event:'relight-due',after:{min:8,max:14}}]},blocked:{actions:[{type:'set',variable:'fireEnabled',value:false},{type:'cancelTimer',id:'relight-clock'},{type:'ensemble',event:'fire-off'}]},
  pick:{actions:[{type:'reserve',id:'relight',roles:['helper'],pool:[...members],order:'reverse',where:[{input:'busy',op:'eq',value:false},{variable:'cooking',op:'eq',value:false}],onSuccess:'helper-chosen',onFailure:'helpers-busy'}]},
  approach:{actions:[{type:'moveTo',id:'go-fire',actor:helper,target:{type:'anchor',name:'fire'},stopDistance:hearthStandOff,timeout:8}]},
  relight:{actions:[{type:'broadcast',event:'start-relight',target:[helper]}]},
  light:{actions:[{type:'ensemble',event:'fire-on',actor:helper}]},
  abort:{actions:[{type:'cancelActivity',actor:helper},{type:'cancelMotion',actor:helper},{type:'moveTo',id:'go-seat',actor:helper,target:{type:'home'},timeout:8},{type:'release',id:'relight'},{type:'set',variable:'fireEnabled',value:false},{type:'ensemble',event:'fire-off'}]}};
 const edges=[...['warm','pick','approach','relight','light'].map(douse),{id:'aborted',from:'abort',to:'cold',after:{min:0,max:0},weight:1},{id:'recover',from:'cold',to:'pick',event:'relight-due',weight:1},{id:'retry-helper',from:'pick',to:'pick',after:{min:.05,max:.05},weight:1},
  on('chosen','pick','approach','helper-chosen'),on('reached-fire','approach','relight','actor.arrived',{id:'go-fire'}),on('walk-failed','approach','abort','actor.command.failed',{id:'go-fire'}),on('strike','relight','light','actor.action.completed',{id:'relight'}),on('strike-anyway','relight','light','actor.command.failed',{id:'relight'}),
  on('ignite','*','warm','fire-lit'),on('flame-unavailable','*','blocked','fire-blocked'),...['approach','relight','light'].map(from=>on('drop-'+from,from,'pick','helper-retired'))];
 return {anchors:{fire:{type:'point',...fireGround}},locomotion:members.map((id,i)=>({actor:id,mode:'arc',space:'placement',speed:70,clip:'stroll',posture:'carry',turn:300,clearance:4,avoid:{...fireGround,radius:56},timeout:8,...(hearthSpots[i]?{spots:{fire:hearthSpots[i]}}:{})})),behaviorGraph:{seed:20260917,variables:{fireEnabled:true},roles:{helper:{candidates:[...members],initial:null}},initial:'warm',states,activities,edges,handlers}};
}
// Social life is authored. The scene graph keeps two named clocks (a social beat and the meteor clock), picks
// participants with reservations and broadcasts, runs conversations turn by turn and steers the talkers' heads; each
// camper's own graph tracks what holds its attention (`focus`: 0 fire, 1 conversation, 2 doze, 3 meteor, 4 stars),
// dozes and wakes, follows a meteor and returns its eyes to the flames. The `social` input tells the campfire pose
// which face and head beat to show; the ensemble only draws the streak and narrates.
const SOCIAL=['none','talking','listening','dozing','roused','stars','pointing','watching'];
// Where each camper glances, huddles when the fire is out, and finds a star (scene units).
const glanceAt=[1,0,3,2],huddleWith=[2,3,0,1],starAt=[{x:300,y:40},{x:520,y:34},{x:250,y:60},{x:560,y:52}];
const flames={type:'anchor',name:'flames'};
function socialCamper(scope,i,members){
 const g=scope.graph,focus=v=>({variable:'focus',op:'eq',value:v}),set=(variable,value)=>({type:'set',variable,value}),social=value=>({type:'input',actor:'$actor',input:'social',value}),look=(target,extra={})=>({type:'lookAt',actor:'$actor',target,...extra}),attend=v=>[set('focus',v),set('distracted',v!==0)];
 const rest=[...attend(0),social('none'),look(flames)],rouse=[...attend(0),{type:'cancelTimer',id:'wake'},social('roused'),{type:'timer',id:'calm',event:'calm',after:{min:1.1,max:1.1}},look(flames)];
 g.variables.focus=0;g.variableBounds={...g.variableBounds,focus:{min:0,max:4}};
 // The ensemble no longer decides attention: the graph sets `distracted` itself.
 scope.sensors=(scope.sensors||[]).filter(b=>b.source!=='campfire.distracted');
 // Start: eyes on the flames and the glance clock running, then the cooking cycle.
 g.states.settle={actions:[look(flames),{type:'timer',id:'glance',event:'glance',after:{min:5,max:11}}]};
 g.edges.push({id:'settled',from:'settle',to:g.initial,after:{min:0,max:0},weight:1});g.initial='settle';
 const neighbor=members[glanceAt[i]]??null,huddle=members[huddleWith[i]]??null;
 g.handlers.push(
  {event:'chat-begin',when:focus(0),actions:attend(1)},
  {event:'chat-end',when:focus(1),actions:rest},
  {event:'drowsy',when:focus(0),actions:[...attend(2),social('dozing'),look({type:'clear'}),{type:'timer',id:'wake',event:'wake',after:{min:9,max:14}}]},
  {event:'wake',when:focus(2),actions:rest},
  ...['noise','face-shoo','food-throw','cooking-burn'].map(event=>({event,when:focus(2),actions:rouse})),
  {event:'calm',when:focus(0),actions:[social('none')]},
  {event:'stargaze',when:focus(0),actions:[...attend(4),social('stars'),look({type:'point',...(starAt[i]||starAt[0])},{}),{type:'timer',id:'stars-done',event:'stars-done',after:{min:6,max:11}}]},
  {event:'stars-done',when:focus(4),actions:rest},
  // The noticer points for a moment and keeps tracking the streak; followers turn when the news reaches them.
  // The watch is held by a named timer (not a timed look), so it stays on screen while reduced motion stops the clock.
  {event:'meteor-notice',when:{variable:'focus',op:'neq',value:2},actions:[...attend(3),social('pointing'),look({type:'joint',actor:'night',joint:'meteor-0'},{id:'meteor',weight:.7}),{type:'timer',id:'point-down',event:'point-down',after:{min:1.5,max:1.5}},{type:'timer',id:'meteor-done',event:'meteor-done',after:{min:3.4,max:3.4}}]},
  {event:'point-down',when:focus(3),actions:[social('watching')]},
  {event:'meteor-follow',when:{variable:'focus',op:'neq',value:2},actions:[...attend(3),social('watching'),look({type:'joint',actor:'night',joint:'meteor-0'},{id:'meteor',weight:.7}),{type:'timer',id:'meteor-done',event:'meteor-done',after:{min:2.6,max:2.6}}]},
  {event:'meteor-done',when:focus(3),actions:rest},
  {event:'actor.command.failed',match:{id:'meteor'},when:focus(3),actions:rest},
  {event:'glance',actions:[{type:'timer',id:'glance',event:'glance',after:{min:6,max:13}}]},
  ...(neighbor?[{event:'glance',when:focus(0),actions:[look({type:'joint',actor:neighbor,joint:'head'},{id:'glance',duration:1.6})]}]:[]),
  {event:'actor.look.completed',match:{id:'glance'},when:focus(0),actions:[look(flames)]},
  {event:'chill',actions:[...attend(0),{type:'cancelTimer',id:'wake'},social('none'),...(huddle?[look({type:'joint',actor:huddle,joint:'head'},{})]:[])]},
  {event:'warmth',when:focus(0),actions:[look(flames)]});
}
// Files authored before the relight clock held the cold fire with a `cold → pick` `after` edge. Reduced motion
// collapses `after` edges on the next input, so a click relit the fire inside the same settle and nothing
// visibly changed. A named timer waits instead; motion resumes it. Idempotent.
export function holdColdFireWithTimer(scene){
 const g=scene.behaviorGraph,edge=g?.edges?.find(e=>e.id==='recover'&&e.from==='cold'&&e.to==='pick'&&e.after);if(!edge||!g.states?.cold||!g.states?.warm)return scene;
 const after=edge.after;delete edge.after;edge.event='relight-due';
 insertAfter(g.states.cold.actions,fireOff,{type:'timer',id:'relight-clock',event:'relight-due',after:{min:after.min,max:after.max}});
 insertAfter(g.states.warm.actions,fireFlag,{type:'cancelTimer',id:'relight-clock'});
 scene.requiredFeatures=[...new Set([...(scene.requiredFeatures||[]),'graph-timers'])];return scene;
}
const insertAfter=(actions,test,action)=>{const i=actions.findIndex(test);actions.splice(i<0?actions.length:i+1,0,action);};
const fireOff=a=>a.type==='ensemble'&&a.event==='fire-off',fireOutEvent=a=>a.type==='event'&&a.event==='fire-out';
const fireFlag=a=>a.type==='set'&&a.variable==='fireEnabled',relightClock=a=>a.id==='relight-clock'&&(a.type==='timer'||a.type==='cancelTimer');
/** The scene-graph handler that ends everything a lost fire interrupts. `cold` and `blocked` each raise one
 * `fire-out` event instead of carrying the same cleanup, so `cold` keeps room for authored actions (16 per state).
 * Creates the handler, after `fire-blocked`, and the two `fire-out` events on first use. Returns its actions. */
export function fireOutActions(g){
 let handler=g.handlers?.find(h=>h.event==='fire-out'&&!h.match&&!h.when);
 if(!handler){g.handlers??=[];handler={event:'fire-out',actions:[]};const at=g.handlers.findIndex(h=>h.event==='fire-blocked');g.handlers.splice(at<0?g.handlers.length:at+1,0,handler);}
 for(const id of ['cold','blocked'])if(g.states[id]&&!g.states[id].actions.some(fireOutEvent))insertAfter(g.states[id].actions,fireOff,{type:'event',event:'fire-out'});
 return handler.actions;
}
// Earlier files (Fire-1 to Fire-3) repeat the conversation and share cleanup in both `cold` and `blocked`, leave
// the relight clock running in `blocked`, and send a click on the fire to `extinguish-fire`, which does nothing
// once the fire is out. Without a running clock (reduced motion) only a host button could relight it.
/** Idempotent fire-recovery upgrade: the relight timer, a shared `fire-out` cleanup handler, `blocked` cancelling
 * the relight clock, and a click on the fire (`tend-fire`) that puts a lit fire out and relights dark logs. */
export function upgradeCampfireFire(scene){
 holdColdFireWithTimer(scene);
 const g=scene.behaviorGraph,cold=g?.states?.cold,blocked=g?.states?.blocked;
 if(scene.ensemble?.type!=='campfire'||!cold||!blocked||!g.states.pick||!g.edges.some(e=>e.id==='recover'))return scene;
 const key=a=>JSON.stringify(a),core=a=>fireFlag(a)||fireOff(a)||fireOutEvent(a)||relightClock(a),inBlocked=new Set(blocked.actions.filter(a=>!core(a)).map(key)),shared=cold.actions.filter(a=>!core(a)&&inBlocked.has(key(a)));
 if(shared.length&&((g.handlers?.length??0)<32||g.handlers.some(h=>h.event==='fire-out'&&!h.match&&!h.when))){
  fireOutActions(g).push(...shared);
  for(const state of [cold,blocked]){const left=shared.map(key);state.actions=state.actions.filter(a=>{const i=left.indexOf(key(a));if(i<0)return true;left.splice(i,1);return false;});}
 }
 if(!blocked.actions.some(relightClock))insertAfter(blocked.actions,fireFlag,{type:'cancelTimer',id:'relight-clock'});
 const recover=g.edges.findIndex(e=>e.id==='recover'),tend=[{id:'tend-out',from:'*',to:'cold',event:'tend-fire',when:{variable:'fireEnabled',op:'eq',value:true},weight:1},{id:'tend-relight',from:'cold',to:'pick',event:'tend-fire',weight:1}].filter(e=>!g.edges.some(x=>x.id===e.id));
 g.edges.splice(recover+1,0,...tend);
 for(const i of scene.interactions||[])if(i.actor==='fire'&&i.response==='event'&&i.event==='extinguish-fire')i.event='tend-fire';
 const fire=scene.actors?.find(a=>a.id==='fire');if(fire&&!fire.role)fire.role='prop';
 scene.requiredFeatures=[...new Set([...(scene.requiredFeatures||[]),'graph-conditions'])];return scene;
}
/** Throws a clear message when a conversion leaves the graph past an engine limit. */
export function checkCampfireGraphLimits(scene){
 const g=scene.behaviorGraph;if(!g)return scene;
 for(const [id,state] of Object.entries(g.states))if(state.actions.length>16)throw Error(`Converting would give the "${id}" state ${state.actions.length} actions; a state holds at most 16. Move custom actions out of "${id}" (for example into an event handler) and convert again.`);
 for(const h of g.handlers||[])if(h.actions.length>16)throw Error(`Converting would give the "${h.event}" handler ${h.actions.length} actions; a handler holds at most 16. Move custom actions out of it and convert again.`);
 if((g.handlers?.length??0)>32)throw Error(`Converting would need ${g.handlers.length} scene event handlers; a graph holds at most 32. Remove a custom handler and convert again.`);
 if(g.edges.length>128)throw Error(`Converting would need ${g.edges.length} scene graph edges; a graph holds at most 128. Remove custom edges and convert again.`);
 return scene;
}
function withCampfireSocial(scene){
 upgradeCampfireFire(scene);
 const members=scene.ensemble.members,g=scene.behaviorGraph,role=r=>'$role.'+r,on=(id,from,to,event,extra={})=>({id,from,to,event,weight:1,...extra}),after=(id,from,to,min,max,extra={})=>({id,from,to,after:{min,max},weight:1,...extra}),input=(actor,value)=>({type:'input',actor,input:'social',value});
 for(const id of members){const pack=scene.packs[scene.actors.find(a=>a.id===id).pack];pack.inputs.social??={type:'string',default:'none',options:[...SOCIAL]};}
 for(const [i,id] of members.entries()){const scope=scene.actorBehaviors.find(s=>s.actor===id);if(scope&&!Object.hasOwn(scope.graph.variables,'focus'))socialCamper(scope,i,members);}
 scene.anchors={...scene.anchors,flames:{type:'point',x:400,y:318}};
 scene.gaze=[...(scene.gaze||[]).filter(e=>!members.includes(e.actor)),...members.map(actor=>({actor,joint:'head',maxYaw:24,maxPitch:9,omega:6}))];
 Object.assign(g.roles,{chatA:{candidates:[...members],initial:null},chatB:{candidates:[...members],initial:null},noticer:{candidates:[...members],initial:null}});
 g.variables.turns=0;g.variables.beats=0;g.variableBounds={...g.variableBounds,beats:{min:0,max:2}};
 const awake={variable:'focus',op:'neq',value:2},free=[{variable:'focus',op:'eq',value:0},{variable:'cooking',op:'eq',value:false},{variable:'busy',op:'eq',value:false}];
 const chatting=['chat-open','chat-a','chat-b'],follow=extra=>({type:'broadcast',id:'follow',event:'meteor-follow',target:'all',where:[awake,{variable:'busy',op:'eq',value:false}],delay:{min:1.05,max:1.2},stagger:{min:.08,max:.28},...extra});
 // Two clocks that keep running across states: a social beat every 7-16 s and a meteor every 22-48 s.
 g.states.warm.actions.push({type:'timer',id:'social',event:'social-beat',after:{min:3,max:6},keep:true},{type:'timer',id:'meteor-clock',event:'meteor',after:{min:8,max:20},keep:true});
 Object.assign(g.states,{
  chat:{actions:[{type:'reserve',id:'chat',roles:['chatA','chatB'],pool:[...members],where:free,order:'random',onSuccess:'chat-ready',onFailure:'chat-none'}]},
  // A turns to B and starts; B turns back. Turns alternate until one of them winds it down.
  'chat-open':{actions:[{type:'set',variable:'turns',value:0},{type:'broadcast',event:'chat-begin',target:[role('chatA'),role('chatB')]},{type:'lookAt',actor:role('chatA'),target:{type:'joint',actor:role('chatB'),joint:'head'}},input(role('chatA'),'talking'),input(role('chatB'),'listening')]},
  // Each turn is held by the named 'turn' timer, so a conversation stays readable while reduced motion stops the clock.
  'chat-a':{actions:[{type:'add',variable:'turns',value:1},{type:'timer',id:'turn',event:'turn',after:{min:2.4,max:4.2}},{type:'lookAt',actor:role('chatB'),target:{type:'joint',actor:role('chatA'),joint:'head'}},input(role('chatA'),'talking'),input(role('chatB'),'listening')]},
  'chat-b':{actions:[{type:'add',variable:'turns',value:1},{type:'timer',id:'turn',event:'turn',after:{min:2.2,max:4}},input(role('chatB'),'talking'),input(role('chatA'),'listening')]},
  // Each partner's own graph ends its part (face, attention and look) when the farewell reaches it.
  'chat-close':{actions:[{type:'cancelTimer',id:'turn'},input(role('chatA'),'listening'),{type:'broadcast',event:'chat-end',target:[role('chatA'),role('chatB')],delay:{min:.2,max:.6},stagger:{min:.2,max:.6}},{type:'release',id:'chat'}]},
  // A startled partner ends the talk; the other keeps looking at them for a beat before turning back to the fire.
  'chat-abort':{actions:[{type:'cancelTimer',id:'turn'},input(role('chatA'),'listening'),input(role('chatB'),'listening'),{type:'broadcast',event:'chat-end',target:[role('chatA'),role('chatB')],delay:{min:1.2,max:1.8}},{type:'release',id:'chat'}]},
  // A meteor hushes the talk; the meteor broadcasts turn both heads. A partner the news does not reach ends its
  // part when the late farewell arrives (partners who looked up have moved on and ignore it).
  'chat-hush':{actions:[{type:'cancelTimer',id:'turn'},input(role('chatA'),'listening'),input(role('chatB'),'listening'),{type:'broadcast',event:'chat-end',target:[role('chatA'),role('chatB')],delay:{min:4.2,max:4.8}},{type:'release',id:'chat'}]},
  drowse:{actions:[{type:'broadcast',id:'drowse',event:'drowsy',target:'one',where:free}]},
  stargaze:{actions:[{type:'broadcast',id:'stargaze',event:'stargaze',target:'one',where:free}]}});
 // Every way out of a conversation releases it: losing the fire (doused or blocked) ends the talk and everyone huddles.
 fireOutActions(g).push({type:'cancelTimer',id:'turn'},{type:'release',id:'chat'},{type:'broadcast',event:'chill',target:'all'});
 g.states.approach.actions.push({type:'lookAt',actor:'$role.helper',target:{type:'anchor',name:'fire'}});
 g.handlers.push(
  {event:'social-beat',actions:[{type:'add',variable:'beats',value:1},{type:'timer',id:'social',event:'social-beat',after:{min:7,max:16}}]},
  {event:'doze',actions:[{type:'broadcast',id:'drowse',event:'drowsy',target:'one',where:free}]},
  {event:'meteor',actions:[{type:'role',role:'noticer',actor:null},{type:'broadcast',id:'notice',event:'meteor-notice',target:'one',assignRole:'noticer',where:[awake,{variable:'cooking',op:'eq',value:false},{variable:'busy',op:'eq',value:false}],delay:{min:.45,max:.45}},follow({exclude:[role('noticer')]}),{type:'ensemble',event:'meteor'},{type:'timer',id:'meteor-clock',event:'meteor',after:{min:22,max:48}}]},
  // Nobody awake to notice first: everyone who can still looks up, a little later.
  {event:'actor.command.failed',match:{id:'notice'},actions:[follow()]},
  {event:'camper-startled',actions:[{type:'broadcast',event:'noise',target:'others',delay:{min:.15,max:.45},stagger:{min:.05,max:.25}}]});
 for(const h of g.handlers)if(['food-throw','face-shoo'].includes(h.event))h.actions.push({type:'event',event:'camper-startled'});
 g.handlers.find(h=>h.event==='fire-lit')?.actions.push({type:'broadcast',event:'warmth',target:'all'});
 for(const id of members){const burn=g.activities['burn-'+id];if(burn)burn.onStart=[...(burn.onStart||[]),{type:'event',event:'camper-startled'}];}
 const douse=g.edges.find(e=>e.id==='douse-warm');
 g.edges.push(
  // The evening opens with a conversation; later beats vary.
  on('beat-chat','warm','chat','social-beat',{weight:50}),...[['beat-doze','drowse',22],['beat-stars','stargaze',18],['beat-quiet','warm',10]].map(([id,to,weight])=>on(id,'warm',to,'social-beat',{weight,when:{variable:'beats',op:'gt',value:1}})),
  on('asked-chat','warm','chat','conversation'),on('chat-ready','chat','chat-open','chat-ready'),on('chat-none','chat','warm','chat-none'),
  after('first-turn','chat-open','chat-a',.5,.9),
  on('a-to-b','chat-a','chat-b','turn',{weight:4,when:{variable:'turns',op:'lt',value:6}}),on('a-winds-down','chat-a','chat-close','turn',{when:{variable:'turns',op:'gt',value:1}}),
  on('b-to-a','chat-b','chat-a','turn',{weight:4,when:{variable:'turns',op:'lt',value:6}}),on('b-winds-down','chat-b','chat-close','turn'),
  after('chat-closed','chat-close','warm',0,0),after('chat-aborted','chat-abort','warm',0,0),after('chat-hushed','chat-hush','warm',0,0),
  after('dozed','drowse','warm',0,0),after('stargazed','stargaze','warm',0,0),
  ...chatting.flatMap(from=>[on('meteor-'+from,from,'chat-hush','meteor'),...['chatA','chatB'].map(r=>on('startled-'+r+'-'+from,from,'chat-abort','camper-startled',{when:{role:r,op:'eq',value:'$actor'}})),...(douse?[{...douse,id:'douse-'+from,from}]:[])]),
  ...(douse?['chat','drowse','stargaze','chat-close','chat-abort','chat-hush'].map(from=>({...douse,id:'douse-'+from,from})):[]));
 scene.requiredFeatures=[...new Set([...(scene.requiredFeatures||[]),'graph-gaze','graph-timers','graph-conditions','graph-anchors','graph-roles','graph-broadcast'])];return scene;
}
/** Explicit migration for campfires whose fire and cooking already run on graphs (they have a `helper` role):
 * conversations, dozing and meteors move from the ensemble into those graphs. Artwork and clips stay as they are. */
export function convertCampfireSocial(document){if(document.ensemble?.type!=='campfire'||!document.behaviorGraph?.roles?.helper||document.ensemble.members.some(id=>!document.actorBehaviors?.some(s=>s.actor===id)))throw Error('Convert the campfire cooking and fire recovery first.');const scene=checkCampfireGraphLimits(withCampfireSocial(structuredClone(document)));scene.revision++;return scene;}
/** Explicit migration preserves existing actor graphs and character artwork. */
export function convertCampfireCooking(document){if(document.ensemble?.type!=='campfire')throw Error('Expected a campfire scene.');const scene=withCampfireCooking(structuredClone(document));scene.revision++;return scene;}
export function createCampfire(){
 const outfits=[{clothing:'#de9b69',hair:'#674538',eyes:'#477b78'},{clothing:'#a9bf8c',hair:'#b57840',eyes:'#72509b'},{clothing:'#a29acf',hair:'#372f3e',eyes:'#438e9a'},{clothing:'#78afb0',hair:'#ceb16d',eyes:'#729052'}],hair=['bob','curls','swept','ponytail'],campers=[[320,.92,302,24],[470,.92,295,-24],[235,1.12,407,135],[567,1.12,411,-135]].map(([x,scale,ground,yaw],i)=>camper(i,x,scale,outfits[i],hair[i],ground,yaw)),members=campers.map(c=>c.a.id),direction=campfireDirection(members);
 return withCampfireSharing(withCampfireSocial(withCampfireCooking(addCampfireEffects({schemaVersion:1,kind:'scene',id:'campfire-night',name:'Campfire night',revision:0,bounds:{width:800,height:450},presentation:'live',interactions:[{id:'fire-click',actor:'fire',gesture:'click',response:'event',event:'tend-fire',resistance:0},...campers.flatMap(({a})=>[{id:a.id+'-food',actor:a.id,joint:'food',gesture:'drag',response:'carry',event:'food-throw',resistance:0},{id:a.id+'-head',actor:a.id,joint:'head',gesture:'drag',response:'resist',event:'face-shoo',resistance:.8},...['hold-hand','take-hand'].map(joint=>({id:a.id+'-'+joint,actor:a.id,joint,gesture:'drag',response:'resist',event:'face-shoo',resistance:.65})),{id:a.id+'-hover',actor:a.id,gesture:'hover-fast',response:'event',event:'face-shoo',resistance:0,threshold:450}])],behaviorGraph:direction.behaviorGraph,anchors:direction.anchors,locomotion:direction.locomotion,requiredFeatures:['spatial-rig','scene-lighting','scenery-layers','campfire-ensemble','soft-limbs','hair-shell','behavior-graphs','pointer-interactions','action-variations','graph-roles','graph-locomotion','graph-anchors','graph-commands','graph-broadcast'],ensemble:{type:'campfire',seed:20260917,members,sky:'night'},packs:{night:sky(),fire:fire(),...Object.fromEntries(campers.map(({a,p})=>[a.pack,p]))},actors:[actor('night','night','background'),campers[0].a,campers[1].a,{...actor('fire','fire','characters'),role:'prop'},campers[2].a,campers[3].a],lighting:{enabled:true,shading:'cel',celThickness:.4,celIntensity:.72,type:'point',receiver:'floor',pointX:400,pointY:315,pointHeight:100,range:390,intensity:1.5,ambient:.48,color:'#ffd099',shadowColor:'#091420',floorY:365,wallY:280,floorShadow:.25,wallShadow:0,reflection:0,softness:0,gloss:.2,motion:'flicker',flicker:.35,motionSpeed:1}}))));
}
