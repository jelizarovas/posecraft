import {continuousSegmentClear,trafficClear} from '../src/map-collision.js';

const distance=(first,second)=>Math.hypot(first.x-second.x,first.y-second.y);
const offset=(point,dx,dy)=>({x:point.x+dx,y:point.y+dy});
const games=['kick','kick','throw','throw','hide','seek','home'];

export function createGroupPlay({children,props,controller,actorPoint,openPoint,center,move,face,setState,emit,choose,now,eligible,capacity,adjust,park,release}){
 const lawn=center(children[0].npc.home);
 const covers=props.filter(prop=>prop.kind==='tree'||/bush|haystack|barrel/.test(prop.art??''))
  .map(prop=>({id:prop.id,point:center(prop)})).filter(cover=>distance(cover.point,lawn)<14)
  .sort((first,second)=>distance(first.point,lawn)-distance(second.point,lawn)).slice(0,12);
 let beat=0,owner=null,seeker=null,hidden=[],round=null,first=0;
 function slots(child){
  if(round||!eligible(child)||['throw','seek'].includes(games[beat]))return 1;
  return Math.min(3,children.filter(eligible).length);
 }
 function interrupt(child,player){
  if(!round?.players.includes(child)||child.greeting)return false;
  const {leader,command}=round;
  child.greeting={x:player.x,y:player.y};
  command.abort();leader.afterDwell=null;
  if(!leader.busy){leader.release();release(leader);}
  return true;
 }
 function lanes(players,origin,chase=false){
  const targets=[],angle=choose()*Math.PI*2;
  const traffic=controller.trafficFor?.(lawn,7);
  for(let index=0;index<24&&targets.length<players.length;index++){
   const following=chase&&targets.length>0;
   const heading=angle+index*2.4,radius=following?1.4+index%3*.35:2.1+index%3;
   const target=offset(following?targets[0]:lawn,Math.cos(heading)*radius,Math.sin(heading)*radius);
   if(distance(origin,target)<2||targets.some(other=>distance(other,target)<1.2)||!openPoint(target)||!trafficClear(traffic,target,target))continue;
   if(!targets.length&&controller.index?.map&&!continuousSegmentClear(controller.index,origin,target,.12,{ignoreTraffic:true}))continue;
   targets.push(target);
  }
  return targets;
 }
 async function run(leader){
  if(round)return;
  const players=children.filter(child=>child===leader||!child.busy&&!child.reserved&&child.action!=='sleep'&&eligible(child));
  if(players.length<2){leader.dwellOverride=350;return;}
  const command=new AbortController(),signal=command.signal;
  const width=Math.min(capacity(),slots(leader)),extra=width-1;
  adjust(extra);
  leader.signal.signal.addEventListener('abort',()=>command.abort(),{once:true});
  round={players,leader,command};
  for(const child of players)if(child!==leader)child.reserved=true;
  let completed=false;
  leader.release=()=>{
   leader.release=null;
   if(!completed){beat=0;hidden=[];owner=null;park(null);}
   for(const child of players)if(child!==leader)release(child);
   round=null;
  };
  const finish=(delay,nextOwner=null,ball=null)=>{
   leader.dwellOverride=delay;
   leader.afterDwell=()=>{
    completed=true;beat=(beat+1)%games.length;owner=nextOwner;
    if(beat===0)first++;
    park(owner,ball);
    for(const child of players)if(child!==owner)child.ball=null;
   };
  };
  const sprint=async jobs=>{
   const queue=jobs.filter(job=>job.target),count=Math.min(width,queue.length);
   const runner=async()=>{
    while(queue.length){
     signal.throwIfAborted();
     const {child,target,peer,cover,optional}=queue.shift();
     try{await move(child,target,'run',{gait:'run',signal,targetActor:peer?.id,carrying:null});}
     catch(error){if(!optional||error.name!=='OccupiedError')throw error;}
     signal.throwIfAborted();setState(child,cover?'hide':'idle',cover?.point??target);
    }
   };
   await Promise.all(Array.from({length:count},runner));
  };
  const holder=players.includes(owner)?owner:players[first%players.length];
  const others=players.filter(child=>child!==holder);
  const receiver=players[(players.indexOf(holder)+1)%players.length];
  const origin=actorPoint(holder),parked=holder.ball?.from;
  for(const child of players){
   if(games[beat]==='seek'&&child.action==='hide')continue;
   setState(child,'idle',null,{ball:null,carrying:null});
  }
  park(null);
  let game=games[beat];
  if(game==='hide'){
   seeker=holder;hidden=[];
   for(const cover of covers){
    const target=offset(cover.point,-.43,-.43);
    if(!openPoint(target)||hidden.some(place=>distance(place.target,target)<.85))continue;
    hidden.push({child:others[hidden.length],target,cover});
    if(hidden.length===others.length)break;
   }
   if(!hidden.length){beat=6;game='home';}
  }
  if(game==='seek'&&(!players.includes(seeker)||!hidden.some(place=>players.includes(place.child)))){beat=6;game='home';}
  emit('village.game',leader,{game,players:players.map(child=>child.id),covers:hidden.map(place=>place.cover.id)});
  try{
   if(game==='hide'){
    await face(seeker,offset(origin,2,2),'idle',signal);
    await sprint(hidden);finish(550);return;
   }
   if(game==='seek'){
    const places=hidden.filter(place=>players.includes(place.child));
    const found=places[Math.floor(choose()*places.length)];
    const target=offset(found.cover.point,.55,.55);
    await sprint([{child:seeker,target:openPoint(target)?target:offset(found.target,1,0),peer:found.child}]);
    await face(seeker,actorPoint(found.child),'seek',signal);
    signal.throwIfAborted();setState(found.child,'react',actorPoint(seeker),{targetActor:seeker.id});
    finish(450);return;
   }
   if(game==='home'){
    hidden=[];const targets=lanes(players,lawn);
    await sprint(players.map((child,index)=>({child,target:targets[index]})));
    finish(300);return;
   }
   const runners=[receiver,...others.filter(child=>child!==receiver)],thrown=game==='throw';
   const targets=thrown?[]:lanes(runners,origin,true),target=thrown?actorPoint(receiver):targets[0];
   if(!target){finish(300);return;}
   const side=Math.sign(target.x-target.y-origin.x+origin.y)||1;
   const from=parked??offset(origin,.12+side*.14,.12-side*.14),to=offset(target,.12-side*.14,.12+side*.14);
   await face(holder,target,'idle',signal);
   if(thrown)await face(receiver,origin,'idle',signal);
   signal.throwIfAborted();
   const duration=Math.min(1.6,.62+distance(from,to)*.13),start=now();
   setState(holder,thrown?'throw-ball':'play-ball',target,{targetActor:receiver.id,ball:{from,to,duration,ownerId:holder.id,arc:thrown}});
   if(thrown)setState(receiver,'catch-ball',origin,{targetActor:holder.id});
   else await sprint(runners.map((child,index)=>({child,target:targets[index],peer:holder,optional:index>0})));
   finish(Math.max(160,duration*1000-(now()-start)),receiver,{ownerId:receiver.id,from:to});
  }catch(error){command.abort();throw error;}
  finally{adjust(-extra);}
 }
 return{run,interrupt,slots,moving:child=>round?.players.includes(child)?child.action==='run':child.busy};
}
