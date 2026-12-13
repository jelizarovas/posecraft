import {hauling} from '../src/map-hauling.js';
const forester='npc-forester',ox='npc-ox';
const grove=['oak-stable','oak-workshop','oak-lawn-east','oak-lawn-south','oak-lawn-west','oak-farm'];
const center=prop=>({x:prop.x+prop.width/2,y:prop.y+prop.height/2});
const shift=(point,dx,dy)=>({x:point.x+dx,y:point.y+dy});
const stageMs=30000,chopMs=18000;
const axleOffset=1.06,handleOffset=1.64,logsPerTree=5;

export function startForestry(view,map,{saved,onDelivery=()=>{},townLife,onError=()=>{},document:host=globalThis.document,now=()=>Date.now(),setTimer=setTimeout,clearTimer=clearTimeout}={}){
 const props=new Map(map.props.map(prop=>[prop.id,prop])),mill=props.get('town-workshop'),granary=props.get('town-granary');
 const trees=grove.map(id=>props.get(id)).filter(prop=>prop?.kind==='tree');
 const crew=[forester,ox].map(id=>map.actors.find(actor=>actor.id===id));
 if(!mill||!trees.length||crew.some(actor=>!actor)||!hauling(crew[0]).canLog)return {snapshot:()=>null,dispose(){}};
 const rows=[0,1].map(row=>map.props.filter(prop=>prop.id.startsWith(`fallow-${row}-`)).sort((first,last)=>first.x-last.x)).filter(row=>row.length);
 const worker=view.controller.actor(forester),team=view.controller.actor(ox),economy=townLife?.economy;
 const home=economy?.homeId?.(forester)??'east-stable';
 const ages=new Map(),stages=new Map();
 for(const tree of trees){
  const age=saved?.ages?.[tree.id];
  if(Number.isFinite(age)&&age>=0&&age<3*stageMs)ages.set(tree.id,age);
 }
 let cursor=Number.isSafeInteger(saved?.cursor)&&saved.cursor>=0&&saved.cursor<=trees.length?saved.cursor:0;
 let cargo=saved?.cargo==='logs'?'logs':granary&&Number.isSafeInteger(saved?.cargo)&&saved.cargo>0?saved.cargo:null;
 let felled=trees.find(tree=>tree.id===saved?.felled&&!cargo),farm=!!saved?.farm,sleeping=!!saved?.sleeping;
 const fieldReady=rows.length&&granary&&townLife?.plow;
 let parkedTree=trees.find(tree=>tree.id===saved?.parkedTree&&!cargo&&(!felled||tree===felled));
 let fieldParked=!!(fieldReady&&farm&&saved?.fieldParked&&!parkedTree&&!felled&&cargo!=='logs');
 let logCount=felled&&parkedTree===felled&&Number.isInteger(saved?.logCount)?Math.max(0,Math.min(logsPerTree,saved.logCount)):0;
 let inHand=!!saved?.inHand&&(!!cargo||!!felled&&!!parkedTree&&logCount<logsPerTree);
 let plowed=fieldParked&&Number.isInteger(saved?.plowed)?Math.max(0,Math.min(fieldRow().length,saved.plowed)):0;
 let pulling=fieldParked&&saved?.pulling===true&&plowed<fieldRow().length;
 let chopped=parkedTree&&!felled&&Number.isFinite(saved?.chopped)?Math.max(0,Math.min(chopMs,saved.chopped)):0,chopStart=null;
 let approachTree,stance=0;
 function chopProgress(){return Math.min(chopMs,chopped+(chopStart===null?0:Math.max(0,now()-chopStart)));}
 let disposed=false,paused=!!host?.hidden,last=now(),timer,growthTimer,signal,phase='idle';
 function growth(){
  clearTimer(growthTimer);
  const time=now(),elapsed=paused?0:Math.max(0,time-last);last=time;
  let next=Infinity,changed=false;
  for(const tree of trees){
   const age=ages.has(tree.id)?ages.get(tree.id)+elapsed:3*stageMs,stage=Math.min(3,Math.floor(age/stageMs));
   if(stage<3){ages.set(tree.id,age);next=Math.min(next,(stage+1)*stageMs-age);}else ages.delete(tree.id);
   if(stages.get(tree.id)!==stage){stages.set(tree.id,stage);changed=true;}
  }
  if(changed)view.setTreeStages?.(new Map(stages));
  if(!disposed&&!paused&&Number.isFinite(next))growthTimer=setTimer(growth,next);
 }
 function fieldRow(){return rows[(cursor-1+rows.length)%rows.length];}
 function fieldStop(){return shift(center(fieldRow().at(-1)),1,1.2);}
 function parkedAt(){return parkedTree?treeStops(parkedTree)[1]:fieldParked?fieldStop():null;}
 function present(action='idle',hitch=cargo?'haul':'idle',target=null,aligned=false){
  const stop=parkedAt(),goods=cargo==='logs'?'logs':cargo?'harvest':null;
  economy?.activity?.(forester,action);
  view.setActorPresentation(forester,{action,target,carrying:inHand?(goods??'logs'):null});
  view.setActorPresentation(ox,{action:stop&&hitch!=='plow'?'idle':hitch,cartDetached:!!stop,carrying:stop||inHand?null:goods,...(aligned?{cartFacing:0}:{})});
  view.setParkedWagon?.(stop?{...shift(stop,-axleOffset,0),cartFacing:0,carrying:logCount?'logs':inHand?null:goods,logCount}:null);
 }
 function schedule(delay){if(!disposed&&!paused)timer=setTimer(run,delay);}
 function visibility(){
  if(paused===!!host.hidden)return;
  chopped=chopProgress();chopStart=null;
  growth();paused=!!host.hidden;clearTimer(timer);clearTimer(growthTimer);
  if(paused)signal?.abort();else{growth();schedule(0);}
 }
 function treeStops(tree){const trunk=center(tree);return [stance?shift(trunk,0,.8):shift(trunk,.8,0),shift(trunk,3,-1)];}
 function dock(building){const door=shift(center(building),0,building.height/2+1.5);return [shift(door,-1.5,0),shift(door,1.5,0)];}
 async function run(){
  if(disposed||paused)return;
  const trip=new AbortController();signal=trip;
  const options={signal:trip.signal,allowVault:false,gait:'walk'};
  const check=()=>trip.signal.throwIfAborted();
  async function travel(stops,hitch='haul'){
   present('idle',hitch);
   await Promise.all([worker.moveTo(stops[0],options),team.moveTo(stops[1],options)]);check();
  }
  async function dwell(action,ms,target,aligned=false){
   present(action,'haul',target,aligned);
   await new Promise(resolve=>{
    const done=()=>{trip.signal.removeEventListener('abort',done);resolve();};
    timer=setTimer(done,ms);trip.signal.addEventListener('abort',done,{once:true});
   });check();
  }
  async function align(stop){
   await team.faceTo(shift(stop,1,0),options);check();
  }
  async function unhitch(stops){
   const axle=shift(stops[1],-axleOffset,0);
   await travel(stops);await Promise.all([align(stops[1]),worker.faceTo(axle,options)]);check();
   phase='unhitch';await dwell('load',750,axle,true);
  }
  async function hitch(){
   const stop=parkedAt();phase='hitch';present();
   const axle=shift(stop,-axleOffset,0);
   await travel([shift(axle,-.85,0),stop],'idle');
   await Promise.all([align(stop),worker.faceTo(axle,options)]);check();
   await dwell('load',800,axle);
   if(parkedTree){cargo='logs';cursor=trees.indexOf(parkedTree)+1;parkedTree=felled=null;logCount=0;}
   else{farm=fieldParked=false;plowed=0;}
   present('idle','haul',null,true);
  }
  async function transfer(point,target,action,ms){
   const aligned=!!cargo&&!fieldParked;
   phase=action;present('idle','haul',null,aligned);await worker.moveTo(point,options);check();
   await worker.faceTo(target,options);check();await dwell('load',ms,target,aligned);
  }
  try{
   const intent=economy?.intent(forester)??'work';
   if(sleeping&&intent!=='sleep'){
    if(view.controller.setActorIndoors?.(forester,false)===false){schedule(350);return;}
    sleeping=false;present();
   }
   if(cargo&&!fieldParked){
    const destination=cargo==='logs'?mill:granary;
    const stops=dock(destination),axle=shift(stops[1],-axleOffset,0);
    if(!inHand){
     phase='deliver';await travel(stops);await align(stops[1]);
     await transfer(shift(axle,-.85,0),axle,'unload',800);inHand=true;
    }
    await transfer(stops[0],center(destination),'handoff',700);inHand=false;
    const goods=cargo==='logs'?{wood:2}:{gold:cargo};
    farm=cargo==='logs';cargo=null;present();
    onDelivery(goods);economy?.arrive(forester,'work');
   }else if(!fieldParked&&!felled&&intent==='sleep'){
    phase='sleep';
    if(!sleeping){
     const destination=props.has(home)?home:crew[0];
     if(parkedTree){present();await worker.moveTo(destination,options);check();}
     else await travel([destination,crew[1]]);
    }
    if(economy.intent(forester)!=='sleep'){schedule(0);return;}
    sleeping=true;economy.arrive(forester,'sleep');
    if(props.has(home))view.controller.setActorIndoors?.(forester,true);
    present('sleep','idle');
   }else if(!parkedAt()&&!felled&&intent==='shop'&&props.has(economy.marketId)){
    phase='shop';await worker.moveTo(economy.marketId,options);check();economy.arrive(forester,'shop');present();
   }else if(farm&&fieldReady&&!parkedTree&&!felled){
    const row=fieldRow(),stop=fieldStop(),axle=shift(stop,-axleOffset,0),side=shift(axle,-.85,0);
    if(!fieldParked){phase='field';await unhitch([side,stop]);fieldParked=true;present();}
    if(plowed<row.length){
     const start=shift(center(row[Math.max(0,plowed-1)]),axleOffset,0);
     if(pulling){
      const position=view.controller.actorPosition(ox),limit=center(row[plowed]).x+axleOffset;
      start.x=Math.max(start.x,Math.min(limit,position.x));
     }
     phase='fit-plow';await travel([shift(start,-handleOffset,0),start],'idle');
     await Promise.all([worker.faceTo(start,options),team.faceTo(shift(start,1,0),options)]);check();
     phase='plow';pulling=true;present('plow','plow');
     while(plowed<row.length){
      const end=shift(center(row[plowed]),axleOffset,0);
      await Promise.all([team.moveTo(end,options),worker.moveTo(shift(end,-handleOffset,0),{...options,followActor:ox})]);check();
      townLife.plow(row[plowed].id);plowed++;
     }
     pulling=false;
    }
    if(!cargo){
     const end=center(row.at(-1));await transfer(shift(end,-.58,0),end,'pickup',850);
     cargo=townLife.collectHarvest?.()||null;inHand=!!cargo;
    }
    if(inHand){await transfer(side,axle,'load',950);inHand=false;present();}
    await hitch();
    if(!cargo)economy?.arrive(forester,'work');
   }else{
    farm=false;
    const selected=parkedTree??felled??[...trees.slice(cursor),...trees.slice(0,cursor)].find(tree=>!ages.has(tree.id));
    if(!selected){phase='rest';present('idle','idle');schedule(3000);return;}
    const [pickup,stop]=treeStops(selected),axle=shift(stop,-axleOffset,0),side=shift(axle,-.85,0);
    if(!parkedTree){phase='approach';approachTree=selected;await unhitch([side,stop]);parkedTree=selected;present();}
    if(logCount<logsPerTree){
     phase='clear-cart';
     try{await team.moveTo(shift(stop,1,0),options);}catch(error){if(error.name!=='OccupiedError')throw error;}
     check();
    }
    if(!felled){
     phase='stance';
     await worker.moveTo(pickup,options);check();
     await worker.faceTo(center(selected),options);check();
     if(economy?.intent(forester)==='sleep'){schedule(0);return;}
     phase='chop';chopStart=now();
     await dwell('chop',chopMs-chopped,center(selected));check();
     chopped=0;chopStart=null;
     felled=selected;growth();ages.set(selected.id,0);growth();
    }
    while(logCount<logsPerTree){
     if(!inHand){await transfer(pickup,center(selected),'pickup',600);inHand=true;}
     await transfer(side,axle,'load',700);inHand=false;logCount++;present();
    }
    await hitch();stance=0;
   }
   if(!sleeping)phase='idle';
   schedule(cargo?150:1500);
  }catch(error){
   if(trip.signal.aborted)return;
   if(error.name==='OccupiedError'){
    if(phase==='approach')cursor=trees.indexOf(approachTree)+1;
    if(phase==='stance'||phase==='pickup'&&parkedTree)stance=1-stance;
   }
   trip.abort();phase='retry';present();schedule(2500);if(error.name!=='AbortError'&&error.name!=='OccupiedError')onError(error);
  }
 }
 host?.addEventListener('visibilitychange',visibility);
 growth();present();schedule(350);
 return {
  snapshot(){
   const elapsed=paused||disposed?0:Math.max(0,now()-last);
   return {phase,cursor,cargo,felled:felled?.id??null,farm,sleeping,parkedTree:parkedTree?.id??null,chopped:chopProgress(),fieldParked,logCount,inHand,plowed,pulling,ages:Object.fromEntries([...ages].map(([id,age])=>[id,age+elapsed]))};
  },
  dispose(){if(disposed)return;disposed=true;signal?.abort();clearTimer(timer);clearTimer(growthTimer);host?.removeEventListener('visibilitychange',visibility);view.setParkedWagon?.(null);for(const actor of crew)view.setActorPresentation(actor.id,null);}
 };
}
