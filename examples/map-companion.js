import {continuousSegmentClear} from '../src/map-collision.js';

export function startCompanion(view,{saved,change,notify,host=document}){
 const {controller}=view,{map,index}=controller,id='hero-horse';
 const position=()=>controller.actorPosition(id),hero=()=>controller.actorPosition('hero');
 const grounded=actor=>!actor.jumping&&!actor.rolling&&!actor.swimDepth&&!actor.traversalAction;
 const pose=action=>view.setActorPresentation(id,{action,riderless:true});
 let mounted=saved?.mounted!==false,calling=false,disposed=false,origin,attempt=0,step=0,timer,command;
 function stop(){clearTimeout(timer);const current=command;command=null;current?.abort();}
 function schedule(delay){
  clearTimeout(timer);
  if(!host.hidden&&!mounted&&!disposed)timer=setTimeout(tick,delay);
 }
 function mount(){
  stop();controller.setActorIndoors(id,true);mounted=true;calling=false;change(mounted,calling);
 }
 function dismount(ladder=false){
  if((!ladder&&!grounded(hero()))||!controller.emergeNear(id,'hero')){
   notify('Find clear, dry ground to dismount');return false;
  }
  const {x,y}=position();origin={x,y};mounted=false;pose('idle');change(false,false);schedule(1200);return true;
 }
 function pasture(){
  const horse=position();
  for(let sample=0;sample<12;sample++){
   const angle=++step*2.4+.25,radius=2+step%4;
   const target={x:origin.x+radius*Math.cos(angle),y:origin.y+radius*Math.sin(angle)};
   if(map.terrain[Math.floor(target.y)*map.width+Math.floor(target.x)]===0&&Math.hypot(horse.x-target.x,horse.y-target.y)>1.5&&continuousSegmentClear(index,horse,target,map.navigation.radius))return target;
  }
 }
 async function tick(){
  if(disposed||mounted||host.hidden)return;
  const player=hero(),horse=position();
  if(calling&&grounded(player)&&Math.hypot(player.x-horse.x,player.y-horse.y)<=1.4&&continuousSegmentClear(index,horse,player,map.navigation.radius))return mount();
  if(calling&&(!grounded(player)||attempt++>=4)){
   origin={x:horse.x,y:horse.y};calling=false;change(false,false);notify('Return to reachable ground and call again');
  }
  const target=calling?{x:player.x,y:player.y}:pasture();
  if(target){
   const current=command=new AbortController();pose('idle');
   try{await view.moveTo(id,target,{signal:current.signal,gait:calling?'run':'walk',stopDistance:calling?1.1:0,allowVault:false,allowWater:false});}
   catch(error){if(error.name!=='AbortError'&&current===command&&calling)attempt=Math.max(2,attempt);}
   if(current!==command)return;
   command=null;
  }
  if(calling)schedule(150);
  else{pose('graze');schedule(4800+step%3*700);}
 }
 function toggle(){
  if(mounted)return dismount();
  stop();calling=!calling;attempt=0;
  if(!calling){const {x,y}=position();origin={x,y};}
  change(false,calling);schedule(calling?0:1200);
 }
 function visibility(){if(host.hidden)stop();else schedule(200);}
 host.addEventListener('visibilitychange',visibility);
 if(!mounted){
  const {x,y}=position();origin={x,y};
  if(controller.setActorIndoors(id,false)){pose('idle');schedule(900);}
  else if(!dismount())mount();
 }
 return{toggle,dismount,dispose(){disposed=true;stop();host.removeEventListener('visibilitychange',visibility);}};
}
