const routes={
 'npc-warden':[[-6,-2],[-15,-2],[-16,3],[-16,9],[-9,9],[-2,9],[-2,4],[-2,-2]],
 'npc-sentinel':[[10,-1],[16,-1],[21,-1],[17,5],[17,9],[10,9],[5,9],[5,3],[5,-1]]
};

function post(map,id,index){
 const [dx,dy]=routes[id][index];
 return {x:Math.floor(map.width/2)+dx+.5,y:Math.floor(map.height/2)+dy+.5};
}

export function addWatch(map,sharedClips){
 for(const [design,name,palette,skin,scale,speed] of [
  ['warden','Alda','#234e79','#915737',1.06,2.05],
  ['sentinel','Finch','#23645f','#dca47a',.98,2.48]
 ]){
  const id=`npc-${design}`,start=post(map,id,0);
  map.actors.push({id,name,...start,speed,stride:2.4,npc:{species:'human',role:'patrol',home:{x:start.x-1,y:start.y-1,width:2,height:2}},appearance:{kind:'villager',design,palette,skin,scale,hat:'cap'}});
  map.art.actors[id]=sharedClips;
 }
}

export function startWatch(view,map,{townLife,onError=()=>{},document:host=globalThis.document,setTimer=setTimeout,clearTimer=clearTimeout}={}){
 const guards=map.actors.filter(actor=>actor.npc?.role==='patrol'&&Object.hasOwn(routes,actor.id)).map(({id})=>({id,actor:view.controller.actor(id),next:1}));
 let disposed=false;
 function schedule(guard,delay){
  if(!disposed&&!host?.hidden)guard.timer=setTimer(()=>travel(guard),delay);
 }
 async function travel(guard){
  if(disposed||host?.hidden)return;
  if(townLife?.paused){schedule(guard,1500);return;}
  const {id,actor,next,duty}=guard,target=duty?.target??post(map,id,next),trip=new AbortController();
  guard.trip=trip;
  try{
   townLife?.economy?.activity?.(id,duty?'investigate':'patrol');
   view.setActorPresentation(id,{action:'patrol',target});
   await actor.moveTo(target,{signal:trip.signal,gait:duty?'run':'walk',stopDistance:duty?1.4:0,allowVault:false,allowClimb:false,allowWater:false});
   trip.signal.throwIfAborted();
   if(duty){
    guard.duty=null;view.setActorPresentation(id,{action:'look',target});
    if(--duty.remaining===0)duty.arrive();
    schedule(guard,3000);return;
   }
   guard.next=(next+1)%routes[id].length;
   const hero=view.controller.actorPosition('hero'),near=Math.hypot(hero.x-target.x,hero.y-target.y)<4;
   if(near||next%2===0){
    await actor.faceTo(near?hero:{x:target.x,y:target.y+(next===0?-1:1)},{signal:trip.signal});
    trip.signal.throwIfAborted();
    view.setActorPresentation(id,{action:near?'social':'look'});
   }
   schedule(guard,near?1750:next%2===0?2200:250);
  }catch(error){
   if(trip.signal.aborted)return;
   if(duty&&++guard.attempts>=3)guard.duty=null;
   if(error.name==='OccupiedError')guard.next=(next+1)%routes[id].length;
   view.setActorPresentation(id,{action:'idle'});
   schedule(guard,2500);
   if(error.name!=='AbortError'&&error.name!=='OccupiedError')onError(error);
  }
 }
 function visibility(){
  guards.forEach((guard,index)=>{
   clearTimer(guard.timer);guard.trip?.abort();schedule(guard,600+index*950);
  });
 }
 host?.addEventListener('visibilitychange',visibility);visibility();
 return {respond(target,count,arrive){
  const distance=guard=>{const point=view.controller.actorPosition(guard.id);return Math.hypot(point.x-target.x,point.y-target.y);};
  const team=guards.filter(guard=>!guard.duty||guard.duty.count<count).sort((first,second)=>distance(first)-distance(second)).slice(0,count);
  if(disposed||team.length<count)return;
  const duty={target,count,remaining:count,arrive};
  for(const guard of team){
   clearTimer(guard.timer);guard.trip?.abort();guard.duty=duty;guard.attempts=0;schedule(guard,50);
  }
 },dispose(){
  if(disposed)return;
  disposed=true;host?.removeEventListener('visibilitychange',visibility);visibility();
  for(const {id} of guards)view.setActorPresentation(id,null);
 }};
}
