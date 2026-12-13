import {createVillageEconomy} from './village-economy.js';
import {venues,washers} from './village-households.js';
import {createVillageFarm} from './map-village-farm.js';
import {createGroupPlay} from './map-village-play.js';

const animalSpecies=new Set(['sheep','cow','chicken']);
const supportedSpecies=new Set([...animalSpecies,'human','child']);
const abortError=error=>error?.name==='AbortError';
const finitePoint=value=>value&&Number.isFinite(value.x)&&Number.isFinite(value.y);
const copyPoint=value=>value&&({x:value.x,y:value.y});
const center=value=>({x:value.x+(value.width??0)/2,y:value.y+(value.height??0)/2});
const clamp=(value,low,high)=>Math.max(low,Math.min(high,value));

function seeded(seed){
 let value=typeof seed==='number'?seed>>>0:[...String(seed)].reduce((sum,char)=>Math.imul(sum^char.charCodeAt(0),16777619)>>>0,2166136261);
 return()=>{value+=0x6d2b79f5;let next=value;next=Math.imul(next^next>>>15,next|1);next^=next+Math.imul(next^next>>>7,next|61);return((next^next>>>14)>>>0)/4294967296;};
}
function duration(value,random){return Array.isArray(value)?value[0]+(value[1]-value[0])*random():value;}
function validDuration(value){return Number.isFinite(value)&&value>=0||Array.isArray(value)&&value.length===2&&value.every(Number.isFinite)&&value[0]>=0&&value[1]>=value[0];}
function homePoint(home,random,margin=.4){const ix=Math.min(margin,home.width/2),iy=Math.min(margin,home.height/2);return{x:home.x+ix+Math.max(0,home.width-ix*2)*random(),y:home.y+iy+Math.max(0,home.height-iy*2)*random()};}
function gateFor(props,home){
 const gates=props.filter(prop=>{const p=center(prop);return p.x>=home.x-2&&p.x<=home.x+home.width+2&&p.y>=home.y-2&&p.y<=home.y+home.height+2&&/gate/i.test(String(prop.id??''))&&/broken|open/i.test(`${prop.id??''} ${prop.kind??''} ${prop.type??''} ${prop.asset??''} ${prop.art??''}`);});if(!gates.length)return null;const origin=center(home);
 return gates.reduce((best,item)=>Math.hypot(center(item).x-origin.x,center(item).y-origin.y)<Math.hypot(center(best).x-origin.x,center(best).y-origin.y)?item:best);
}
function throughGate(gate,home,distance=1.3){const at=center(gate),origin=center(home),dx=at.x-origin.x,dy=at.y-origin.y,length=Math.hypot(dx,dy)||1;return{x:at.x+dx/length*distance,y:at.y+dy/length*distance};}
function neighboringHomes(a,b){
 const ar=a.x+a.width,ab=a.y+a.height,br=b.x+b.width,bb=b.y+b.height,xGap=Math.max(0,b.x-ar,a.x-br),yGap=Math.max(0,b.y-ab,a.y-bb),y0=Math.max(a.y,b.y),y1=Math.min(ab,bb),x0=Math.max(a.x,b.x),x1=Math.min(ar,br);
 if(xGap<=1.5&&y1>y0){const left=center(a).x<center(b).x?a:b,right=left===a?b:a,y=(y0+y1)/2;return{a:left===a?{x:ar-.35,y}:{x:a.x+.35,y},b:left===b?{x:br-.35,y}:{x:b.x+.35,y}};}
 if(yGap<=1.5&&x1>x0){const top=center(a).y<center(b).y?a:b,bottom=top===a?b:a,x=(x0+x1)/2;return{a:top===a?{x,y:ab-.35}:{x,y:a.y+.35},b:top===b?{x,y:bb-.35}:{x,y:b.y+.35}};}
 return null;
}

/** Run metadata-driven village routines through the map controller. */
export function startVillageLife(view,{seed=1,animalsOnly=false,pasture,shortage,onHarvest=()=>{},savedFarm,economy=false,savedEconomy,random,intervalMs=[900,1800],dwellMs=[700,1300],initialDelay=0,retryMs=2000,maxConcurrent=6,escapeChance=.006,onEvent=()=>{},onError=()=>{},document:hostDocument=globalThis.document,now=()=>Date.now(),setTimer=globalThis.setTimeout,clearTimer=globalThis.clearTimeout}={}){
 const controller=view?.controller,map=controller?.map;
 if(!map||!Array.isArray(map.actors)||typeof controller.actor!=='function')throw TypeError('Village life needs a map view whose controller exposes map actors.');
 if(random!==undefined&&typeof random!=='function')throw TypeError('Village random must be a function.');
 if(!validDuration(intervalMs)||!validDuration(dwellMs)||!Number.isFinite(initialDelay)||initialDelay<0||!Number.isFinite(retryMs)||retryMs<0)throw TypeError('Village delays must be nonnegative durations.');
 if(!Number.isInteger(maxConcurrent)||maxConcurrent<1)throw TypeError('Village maxConcurrent must be a positive integer.');
 if(!Number.isFinite(escapeChance)||escapeChance<0||escapeChance>1)throw TypeError('Village escapeChance must be between zero and one.');
 const choose=random??seeded(seed),props=map.props??[],records=new Map();
 for(const spec of map.actors){const npc=spec.npc;if(!npc||(animalsOnly&&!animalSpecies.has(npc.species))||npc.role==='forestry'||npc.role==='patrol')continue;if(!supportedSpecies.has(npc.species))throw TypeError(`Unsupported village species for ${spec.id}.`);if(!finitePoint(npc.home)||!Number.isFinite(npc.home.width)||!Number.isFinite(npc.home.height)||npc.home.width<0||npc.home.height<0)throw TypeError(`Village actor ${spec.id} needs a finite npc.home rectangle.`);records.set(spec.id,{id:spec.id,npc,actor:controller.actor(spec.id),action:'idle',target:null,targetActor:null,carrying:null,ball:null,due:null,busy:false,reserved:false,signal:null,phase:'routine',continuation:null,afterDwell:null,dwellOverride:null,release:null,cycle:0,escaped:false});}
 const animals=[...records.values()].filter(record=>animalSpecies.has(record.npc.species)),humans=[...records.values()].filter(record=>record.npc.species==='human'),children=[...records.values()].filter(record=>record.npc.species==='child');
 let disposed=false,manualPaused=false,visibilityPaused=!!hostDocument?.hidden,paused=visibilityPaused,timer=null,active=0,ballOwner=children[0]?.id??null;
 const economyState=economy===true?createVillageEconomy(map,{savedEconomy,now,paused}):null;
 const emit=(type,record,extra={})=>{try{onEvent({type,actor:record.id,action:record.action,target:copyPoint(record.target),targetActor:record.targetActor,...extra});}catch{}};
 const present=record=>{try{view.setActorPresentation?.(record.id,{action:record.action,carrying:record.carrying,target:copyPoint(record.target),targetActor:record.targetActor,ball:record.ball&&{...record.ball,from:copyPoint(record.ball.from),to:copyPoint(record.ball.to)},escaped:record.escaped,young:!!record.young});}catch{}};
 const setState=(record,action,target=null,{carrying=record.carrying,targetActor=null,ball=record.ball}={})=>{economyState?.activity(record.id,action,targetActor);record.action=action;record.target=copyPoint(target);record.targetActor=targetActor;record.carrying=carrying;record.ball=ball;present(record);emit('village.action',record);};
 const report=error=>{if(!abortError(error)&&error.name!=='OccupiedError'&&!disposed)try{onError(error);}catch{}};
 const actorPoint=record=>{try{return copyPoint(controller.actorPosition(record.id));}catch{return center(record.npc.home);}};
 const openPoint=target=>!controller.index?.isPointBlocked?.(target.x,target.y,map.navigation?.radius??0);
 const safePoint=(record,target)=>{if(openPoint(target))return target;for(const offset of [[.5,0],[-.5,0],[0,.5],[0,-.5],[.5,.5],[-.5,.5],[.5,-.5],[-.5,-.5]]){const candidate={x:target.x+offset[0],y:target.y+offset[1]};if(openPoint(candidate))return candidate;}return actorPoint(record);};
 const safeHomePoint=record=>{for(let attempt=0;attempt<12;attempt++){const candidate=homePoint(record.npc.home,choose);if(openPoint(candidate))return candidate;}return actorPoint(record);};
 const farm=createVillageFarm(view,{savedFarm,openPoint,center,onHarvest,report,disposed:()=>disposed,move,face,setState,emit(type,record,extra){if(type==='village.farm.work')economyState?.arrive(record.id,'work');emit(type,record,extra);},safeHomePoint,retryMs});
 function clearSchedule(){if(timer!==null){clearTimer(timer);timer=null;}}
 function schedule(record,delay){record.busy=false;record.due=paused?delay:now()+delay;arrange();}
 function releaseReservation(record){const release=record.release;record.release=null;try{release?.();}catch{}}
 function finishDwell(record){
  if(record.action==='sleep'&&economyState?.intent(record.id)==='sleep'){schedule(record,1000);return;}
  if(record.action==='sleep'&&controller.setActorIndoors?.(record.id,false)===false){schedule(record,350);return;}
  record.greeting=null;record.afterDwell?.();record.afterDwell=null;record.phase='routine';
  if(record.continuation){schedule(record,0);return;}
  settle(record);releaseReservation(record);
  if(record.npc.role==='herder'&&pasture?.loaded)schedule(record,0);
  else if(economyState||record.npc.role!=='herder')schedule(record,duration(intervalMs,choose));
 }
 let arranging=false;
 function arrange(){
  if(arranging||disposed||paused)return;
  clearSchedule();arranging=true;
  try{
   while(!paused&&!disposed){
    let next=null,urgent=null;
    for(const record of records.values()){
     if(record.led||record.busy||record.reserved||record.due===null||record.removed)continue;
     if(active>=maxConcurrent&&record.phase!=='dwell'&&!record.greeting)continue;
     if((record.phase==='dwell'||record.greeting)&&(!urgent||record.due<urgent.due))urgent=record;
     if(!next||record.due<next.due||record.due===next.due&&record.id.localeCompare(next.id)<0)next=record;
    }
    if(!next)return;
    if(group&&next.due<=now()&&next.npc.species==='child'&&!next.greeting&&next.phase==='routine'&&active+Math.min(maxConcurrent,group.slots(next))>maxConcurrent){
     if(!urgent)return;
     next=urgent;
    }
    const delay=next.due-now();
    if(delay>0){timer=setTimer(arrange,delay);return;}
    next.due=null;
    if(next.phase==='dwell')finishDwell(next);else run(next);
   }
  }finally{arranging=false;}
 }
 async function move(record,destination,action,{carrying=record.carrying,target=destination,targetActor=null,gait='walk',signal=record.signal?.signal}={}){
  setState(record,action,target,{carrying,targetActor});
  const following=action==='catch'&&targetActor&&record.npc.role==='herder';
  await record.actor.moveTo(destination,{gait,signal,...(following&&controller.actorRadius?{stopDistance:controller.actorRadius*2+.15}:{})});
 }
 async function face(record,target,action=record.action,signal=record.signal?.signal){setState(record,action,record.target,{carrying:record.carrying,targetActor:record.targetActor});if(typeof record.actor.faceTo==='function')await record.actor.faceTo(copyPoint(target),{signal});}
 function careChoice(species){
  const ids=species==='sheep'?['sheep-hay','sheep-water']:species==='cow'?['cow-hay','cow-water']:['chicken-grain','chicken-bucket'];
  const drink=choose()>=.5,id=ids[Number(drink)],prop=sites.get(id);
  if(pasture&&!pasture.available(species,drink?'water':'feed'))return null;
  return prop&&{id,point:center(prop),action:drink?'drink':'hay'};
 }
 async function escapeRoutine(record,gate,herder){
  herder.reserved=true;const signal=record.signal.signal,at=center(gate),outside=throughGate(gate,record.npc.home),inside=safeHomePoint(record);record.release=()=>{herder.reserved=false;setState(herder,'idle',null,{carrying:null});};
  await move(record,at,'graze');await move(record,outside,'graze');record.escaped=true;present(record);emit('village.escape',record,{gate:gate.id});
  await move(herder,at,'catch',{signal});await move(herder,outside,'catch',{target:actorPoint(record),targetActor:record.id,signal});await face(herder,actorPoint(record),'catch',signal);
  await move(record,at,'catch',{targetActor:herder.id});await move(herder,at,'catch',{target:actorPoint(record),targetActor:record.id,signal});await move(record,inside,'catch',{targetActor:herder.id});await move(herder,inside,'catch',{target:actorPoint(record),targetActor:record.id,signal});record.escaped=false;present(record);emit('village.caught',record,{herder:herder.id});
 }
 async function socialRoutine(record,peer,border){
  peer.reserved=true;record.release=()=>{peer.reserved=false;peer.phase='routine';setState(peer,'idle',null,{carrying:null,ball:null});schedule(peer,duration(intervalMs,choose));};
  const same=record.npc.species===peer.npc.species,here=actorPoint(record),there=actorPoint(peer),dx=there.x-here.x,dy=there.y-here.y,length=Math.hypot(dx,dy)||1,mid={x:(here.x+there.x)/2,y:(here.y+there.y)/2};
  const first=same?{x:mid.x-dx/length*.8,y:mid.y-dy/length*.8}:border.a,second=same?{x:mid.x+dx/length*.8,y:mid.y+dy/length*.8}:border.b,action=!same&&record.npc.species==='cow'?'intimidate':'social',peerAction=action==='intimidate'?'react':'social',signal=record.signal.signal;
  await move(record,safePoint(record,first),action,{targetActor:peer.id});await move(peer,safePoint(peer,second),peerAction,{targetActor:record.id,signal});await face(record,actorPoint(peer),action);await face(peer,actorPoint(record),peerAction,signal);
 }
 async function animalRoutine(record){
  const gate=gateFor(props,record.npc.home),herder=humans.find(item=>item.npc.role==='herder'&&!item.afterDwell&&!pasture?.loaded&&item.action!=='sleep'&&item.action!=='shop'&&!item.visitSite&&economyState?.intent(item.id)!=='sleep'&&!item.reserved&&!item.greeting&&!item.busy);if(gate&&herder&&choose()<escapeChance)return escapeRoutine(record,gate,herder);const roll=choose(),care=careChoice(record.npc.species);if(roll<.3&&care){await move(record,care.id,care.action,{target:care.point});await face(record,care.point,care.action);return;}
  const available=animals.filter(item=>item!==record&&!item.led&&!item.escaped&&!item.greeting&&!item.busy&&!item.reserved),same=available.filter(item=>item.npc.species===record.npc.species),cross=available.map(item=>({item,border:neighboringHomes(record.npc.home,item.npc.home)})).filter(candidate=>candidate.border),useSame=same.length&&choose()<.65;
  if(roll<.55&&(useSame||cross.length)){const peer=useSame?same[Math.floor(choose()*same.length)]:cross[Math.floor(choose()*cross.length)].item,border=useSame?null:neighboringHomes(record.npc.home,peer.npc.home);return socialRoutine(record,peer,border);}
  await move(record,safeHomePoint(record),'graze');
 }
 const farmerRoutine=farm.routine;
 function settle(record){
  const ball=record.id===ballOwner?record.ball:null;
  setState(record,'idle',null,{carrying:ball?'ball':null,ball});
 }
 function toe(record,mate){
  const here=actorPoint(record),there=actorPoint(mate);
  const side=Math.sign((there.x-there.y)-(here.x-here.y))||1;
  return{x:here.x+.12+side*.14,y:here.y+.12-side*.14};
 }
 const group=children.length>=4?createGroupPlay({children,props,controller,actorPoint,openPoint,center,move,face,setState,emit,choose,now,
  eligible:child=>!child.awayFromPlay&&!child.greeting&&(!economyState||economyState.intent(child.id)==='play'),
  capacity:()=>maxConcurrent-active+1,adjust:count=>{if(!disposed)active+=count;},
  park(child,ball){ballOwner=child?.id??null;if(child)child.ball=ball;},
  release(child){child.reserved=false;child.phase='routine';settle(child);schedule(child,child.greeting?0:250);}
 }):null;
 async function childRoutine(record){
  if(group)return group.run(record);
  if(children.length===1){await move(record,safeHomePoint(record),'run',{gait:'run'});return;}
  const owner=records.get(ballOwner);
  const mate=record===owner?children.find(item=>item!==owner&&!item.greeting&&!item.busy&&!item.reserved):owner;
  if(!mate||mate.busy||mate.reserved||mate.greeting||mate.release||mate.awayFromPlay||economyState&&economyState.intent(mate.id)!=='play')return;
  const recipient=record===owner?mate:record,signal=record.signal.signal;
  mate.reserved=true;
  record.release=()=>{mate.reserved=false;mate.phase='routine';settle(mate);schedule(mate,duration(intervalMs,choose));};
  await face(owner,actorPoint(recipient),'idle',signal);
  await face(recipient,actorPoint(owner),'idle',signal);
  if(disposed||signal.aborted)return;
  const dwell=duration(dwellMs,choose),from=toe(owner,recipient),to=toe(recipient,owner);
  record.dwellOverride=dwell;
  setState(owner,'play-ball',actorPoint(recipient),{targetActor:recipient.id,carrying:null,ball:{from,to,duration:dwell/1000,ownerId:owner.id}});
  setState(recipient,'idle',actorPoint(owner),{targetActor:owner.id,carrying:null,ball:null});
  record.afterDwell=()=>{ballOwner=recipient.id;owner.ball=null;recipient.ball={ownerId:recipient.id,from:to};};
 }
 async function routine(record){if(animalSpecies.has(record.npc.species))return animalRoutine(record);if(record.npc.species==='child')return childRoutine(record);if(record.npc.role==='farmer'||record.npc.role==='carrier')return farmerRoutine(record);await move(record,safeHomePoint(record),'social');}
 const sites=new Map(props.map(prop=>[prop.id,prop]));
 async function visit(record,intent,signal){
  const site=sites.get(venues[intent]),day=economyState.day;
  const social=intent==='inn'||intent==='brewery',action=social?'social':intent==='brew'?'work':intent;
  const index=humans.indexOf(record),width=site.width??1;
  const slot=intent==='hang-laundry'?washers.indexOf(record.id):intent==='wash'?1:index%width;
  const row=social?Math.floor(index/width):intent==='wash'?1:0;
  const point={x:site.x+slot+.5,y:site.y+(site.height??1)+.65+row},target=center(site);
  await move(record,openPoint(point)?point:site.id,'idle',{target});
  if(disposed||signal.aborted||day!==economyState.day||economyState.intent(record.id)!==intent)return;
  const peer=social&&humans.find(other=>other.visitSite===site.id&&other.action==='social');
  const focus=peer?actorPoint(peer):target;
  await face(record,focus,'idle');
  if(disposed||signal.aborted||day!==economyState.day||economyState.intent(record.id)!==intent)return;
  record.visitSite=site.id;
  setState(record,action,focus,{targetActor:peer?.id??null});
  if(peer&&peer.visitSite===site.id)setState(peer,'social',actorPoint(record),{targetActor:record.id});
  record.dwellOverride=social?11000:intent==='brew'?6500:intent==='wash'?4200:3000;
  record.afterDwell=()=>{
   record.visitSite=null;
   if(economyState.completeVisit(record.id,intent,day,record.targetActor))emit('village.visit',record,{propId:site.id,visit:intent});
  };
 }
 async function dailyRoutine(record){
  if(record.continuation||animalSpecies.has(record.npc.species))return routine(record);
  const intent=economyState.intent(record.id),signal=record.signal.signal;
  if(record.npc.role==='herder'&&pasture&&(intent==='work'||pasture.loaded)){
   const job=pasture.next(shortage?.());
   if(job&&sites.has(job.site)){
    const target=center(sites.get(job.site));
    await move(record,job.site,'walk',{target,carrying:job.carrying});
    if(disposed||signal.aborted)return;
    await face(record,target,job.action);
    if(disposed||signal.aborted)return;
    record.dwellOverride=2600;
    record.afterDwell=()=>{
     if(!pasture.complete(job,shortage?.()))return;
     economyState.arrive(record.id,'work');
     emit('village.pasture',record,{propId:job.site,task:job.action});
     view.invalidate?.();
    };
    return;
   }
  }
  if(Object.hasOwn(venues,intent))return visit(record,intent,signal);
  if(intent==='play'&&record.awayFromPlay){
   await move(record,safeHomePoint(record),'run',{gait:'run'});
   if(disposed||signal.aborted)return;
   record.awayFromPlay=false;
   if(!group&&record.id===ballOwner&&children.length>1)record.ball={ownerId:record.id,from:toe(record,children.find(item=>item!==record))};
   return;
  }
  if(intent==='play'||intent==='work'&&['farmer','carrier'].includes(record.npc.role))return routine(record);
  if(record.npc.species==='child'){
   record.awayFromPlay=true;record.ball=null;record.carrying=null;
  }
  const site=intent==='sleep'?sites.get(economyState.homeId(record.id)):
   props.find(prop=>prop.id===(intent==='shop'?economyState.marketId:record.npc.role==='herder'?'town-barn':'town-workshop'));
  const target=site?center(site):safeHomePoint(record);
  await move(record,site?.id??target,intent==='sleep'?'return-home':intent,{target});
  if(disposed||signal.aborted||!economyState.arrive(record.id,intent))return;
  if(intent==='sleep'&&site)controller.setActorIndoors?.(record.id,true);
  setState(record,intent,target);
  record.dwellOverride=intent==='work'?8000:1000;
 }
 function greet(id,player){
  const record=records.get(id);
  if(!disposed&&!paused&&finitePoint(player)&&group?.interrupt(record,player))return true;
  if(disposed||paused||!record||record.led||record.removed||record.action==='sleep'||!finitePoint(player)||record.greeting||record.reserved||record.release||record.escaped||record.carrying||record.action==='harvest')return false;
  if(record.npc.role==='herder'&&record.afterDwell)return false;
  record.greeting=copyPoint(player);
  if(record.visitSite){record.visitSite=null;record.afterDwell=null;record.dwellOverride=null;}
  if(record.action==='till')record.carrying='hoe';
  if(record.phase==='dwell'&&record.action==='till'){
   const work=record.target,next=record.continuation,remaining=Math.max(0,record.due-now());
   record.continuation=async()=>{
    await face(record,{x:work.x+1,y:work.y},'idle');
    setState(record,'till',work,{carrying:null});record.continuation=next;record.dwellOverride=remaining;
   };
  }
  record.phase='routine';
  if(record.busy)record.signal.abort();else schedule(record,0);
  return true;
 }
 async function greeting(record){
  const target=record.greeting;
  await face(record,target,'idle');
  if(disposed||record.signal?.signal.aborted)return;
  const animal=animalSpecies.has(record.npc.species);
  setState(record,animal?'react':'social',target);
  record.dwellOverride=animal?1400:1850;
  economyState?.greet(record.id);
  emit('village.greeting',record);
 }
 function run(record){
  if(disposed||paused||record.busy||record.reserved)return;
  const routineSlot=!record.greeting,command=new AbortController();
  record.busy=true;if(routineSlot)active++;record.signal=command;let task;
  // Enter the routine synchronously so paired actors and herders are reserved
  // before arrange() can release another actor in the same timer turn.
  try{task=record.greeting?greeting(record):economyState?dailyRoutine(record):routine(record);}catch(error){task=Promise.reject(error);}
  Promise.resolve(task).then(()=>{
   if(disposed||command.signal.aborted)return;
   record.phase='dwell';const dwell=record.dwellOverride??duration(dwellMs,choose);
   record.dwellOverride=null;schedule(record,dwell);
  }).catch(error=>{
   if(command.signal.aborted&&(record.greeting||record.led||record.signal!==command))return;
   farm.release(record.id);releaseReservation(record);
   if(record.greeting&&abortError(error)&&group&&record.npc.species==='child'){
    settle(record);record.phase='routine';schedule(record,0);return;
   }
   if(!abortError(error)){report(error);emit('village.error',record,{error});}
   if(disposed)return;
   settle(record);record.phase='routine';
   record.greeting=null;record.continuation=null;record.afterDwell=null;record.dwellOverride=null;
   if(economyState||record.npc.role!=='herder')schedule(record,retryMs);
  }).finally(()=>{
   if(routineSlot)active=Math.max(0,active-1);
   if(record.signal===command){
    record.signal=null;
    if(command.signal.aborted){record.busy=false;if(record.greeting&&!disposed)schedule(record,0);}
   }
   arrange();
  });
 }
 function setPaused(next){if(disposed||paused===next)return;economyState?.setPaused(next);paused=next;const time=now();if(paused){clearSchedule();for(const record of records.values())if(record.due!==null)record.due=Math.max(0,record.due-time);}else{for(const record of records.values())if(record.due!==null)record.due=time+record.due;arrange();}}
 function pause(){manualPaused=true;setPaused(true);}function resume(){manualPaused=false;setPaused(visibilityPaused);}function visibility(){visibilityPaused=!!hostDocument.hidden;setPaused(manualPaused||visibilityPaused);}
 if(children.length>1&&!group){children[0].carrying='ball';children[0].ball={ownerId:ballOwner,from:toe(children[0],children[1])};}
 hostDocument?.addEventListener?.('visibilitychange',visibility);for(const record of records.values())present(record);
 const pending=[...records.values()].filter(item=>economyState||item.npc.role!=='herder').sort((a,b)=>a.id.localeCompare(b.id)),startup=[];
 const take=predicate=>{const index=pending.findIndex(predicate);if(index>=0)startup.push(...pending.splice(index,1));};
 if(group)take(item=>item.npc.species==='child');
 take(item=>item.npc.role==='farmer');take(item=>item.npc.role==='carrier');take(item=>item.npc.species==='sheep');take(item=>item.npc.species==='cow');take(item=>item.npc.species==='chicken');take(item=>item.npc.species==='child');take(item=>item.npc.species==='child');
 let offset=0;for(const record of [...startup,...pending])schedule(record,initialDelay+offset++*25);
 return{economy:economyState,farmSnapshot:farm.snapshot,plow:farm.plow,collectHarvest:farm.collectHarvest,
  setLed(id,led){
   const record=records.get(id);
   if(disposed||!record||record.removed||!animalSpecies.has(record.npc.species))return false;
   if(!!record.led===led)return true;
   if(!led){record.led=false;schedule(record,0);return true;}
   const owner=record.reserved&&animals.find(peer=>peer.release&&peer.targetActor===id);
   if(record.reserved&&!owner)return false;
   record.led=true;
   if(owner){owner.signal?.abort();releaseReservation(owner);}
   record.signal?.abort();record.actor.cancel();releaseReservation(record);
   record.greeting=null;record.escaped=false;record.phase='routine';record.due=null;
   settle(record);arrange();return true;
  },
  syncAnimals(animalsByKind){
   for(const [kind,limit] of [['cow',2],['sheep',3],['chicken',3]]){
    const id=`${kind}-${limit}`,record=records.get(id);
    if(!record||disposed)continue;
    const young=!!animalsByKind[kind].young;
    if(!!record.young!==young){record.young=young;present(record);}
    if(animalsByKind[kind].count<limit)this.removeAnimal(id);
    else if(record.removed&&!record.busy&&controller.setActorIndoors(id,false)!==false){
     record.removed=false;record.phase='routine';record.escaped=false;animals.push(record);
     settle(record);schedule(record,0);
    }
   }
  },
  removeAnimal(id){
   const record=records.get(id);
   if(!record||record.removed||!animalSpecies.has(record.npc.species))return;
   record.led=false;record.removed=true;record.signal?.abort();record.actor.cancel();releaseReservation(record);
   animals.splice(animals.indexOf(record),1);controller.setActorIndoors(id,true);arrange();
  },
  pause,resume,greet,get paused(){return paused;},get moving(){return active>0;},state(){return{paused,moving:active>0,active,actors:Object.fromEntries([...records].map(([id,record])=>[id,{action:record.action,target:copyPoint(record.target),targetActor:record.targetActor,carrying:record.carrying,ball:record.ball&&{...record.ball,from:copyPoint(record.ball.from),to:copyPoint(record.ball.to)},escaped:record.escaped,moving:group?.moving(record)??record.busy}]))};},dispose(){if(disposed)return;disposed=true;economyState?.dispose();clearSchedule();hostDocument?.removeEventListener?.('visibilitychange',visibility);for(const record of records.values()){record.signal?.abort();record.signal=null;record.due=null;record.busy=false;record.reserved=false;record.release=null;record.continuation=null;record.afterDwell=null;setState(record,'idle',null,{carrying:null,ball:null});}active=0;}};
}

export const villageSpecies=Object.freeze([...supportedSpecies]);
