const roads={
  highwayman:{cargo:'wood',first:12,rest:38,speed:1.65,turns:[[72.5,63.5],[72.5,55.5],[80.5,55.5],[80.5,54.5]]},
  brigands:{cargo:'grain',first:26,rest:51,speed:1.4,turns:[[83.5,63.5],[83.5,55.5],[82.5,55.5],[82.5,52.5]]}
};

const pasture=[[81.5,63.5],[81.5,76.5]];
const bounded=(value,max,fallback=0)=>Number.isSafeInteger(value)&&value>=0?Math.min(value,max):fallback;
function roadFor(camp,kind){
  const points=[{x:camp.x,y:camp.y,at:0}];
  for(const [x,y] of kind==='cow'?pasture:roads[camp.id].turns){
    const last=points.at(-1);
    points.push({x,y,at:last.at+Math.hypot(x-last.x,y-last.y)});
  }
  return points;
}

function route(raid,kind){
  raid.kind=kind;
  raid.points=roadFor(raid.camp,kind);
  raid.length=raid.points.at(-1).at;
  raid.cart=kind==='meat';
  raid.capacity=raid.strength*2+(raid.cart?18:0);
}

function amount(raid){
  if(raid.kind==='cow'||raid.kind==='wood')return 1;
  return Math.min(6-raid.food,raid.cart?3:2,Math.floor(raid.capacity/(raid.cart?10:8)));
}

function choose(raid,available){
  if(!raid.trips)return roads[raid.camp.id].cargo;
  if(raid.camp.id==='highwayman'&&!raid.timber&&raid.food>1&&available('wood'))return 'wood';
  if(raid.food>=5)return null;
  if(raid.forage)return 'forage';
  if(!raid.food&&available('cow'))return 'cow';
  if(available('meat',3))return 'meat';
  if(raid.food<=1&&!rations(raid.loot)&&available('cow'))return 'cow';
  if(available('grain'))return 'grain';
  return null;
}

function sense(guard,raid){
  if(guard.indoors)return false;
  const dx=raid.x-guard.x,dy=raid.y-guard.y,range=Math.hypot(dx,dy);
  if(range<(raid.cart?4:raid.kind==='cow'?1.5:2.8))return 'heard';
  return range<5&&dx*Math.cos(guard.facing)+dy*Math.sin(guard.facing)>range*.6?'seen':false;
}

function locate(raid,target=raid,distance=raid.distance){
  const {points,phase}=raid;
  const index=points.findIndex((point,index)=>index>0&&point.at>=distance);
  const start=points[index-1],end=points[index],progress=(distance-start.at)/(end.at-start.at);
  target.x=start.x+(end.x-start.x)*progress;
  target.y=start.y+(end.y-start.y)*progress;
  target.facing=Math.atan2(end.y-start.y,end.x-start.x)+(phase==='return'?Math.PI:0);
  target.right=phase!=='rest'&&((end.x-start.x>end.y-start.y)!==(phase==='return'));
}

export function locateFreight(raid,target){
  locate(raid,target,raid.phase==='return'?Math.min(raid.length,raid.distance+1.5):Math.max(0,raid.distance-1.5));
}

function valid(state,length,rest){
  if(!state||!Number.isFinite(state.distance)||state.distance<0||state.distance>length||
    !Number.isFinite(state.wait)||state.wait<0)return false;
  if(state.phase==='rest')return state.distance===0&&state.wait<=rest;
  if(state.phase==='threat')return state.distance===length&&state.wait<=6;
  return ['outbound','return'].includes(state.phase)&&state.wait===0;
}

const rations=loot=>loot.grain+loot.meat+6*loot.cow;
function eat(raid,days){
  raid.food=Math.max(0,raid.food-days);
  const {loot}=raid;
  let needed=Math.max(0,rations(loot)-raid.food);
  const grain=Math.min(needed,loot.grain);
  loot.grain-=grain;needed-=grain;
  if(needed>loot.meat&&loot.cow){loot.cow--;loot.meat+=6;}
  loot.meat-=needed;
}

export function roadRaids(camps,claimed,saved){
  const active=new Map(),depots=new Map();
  let encounter;
  for(const camp of camps){
    if(!Object.hasOwn(roads,camp.id))continue;
    const savedLoot=saved?.depots?.[camp.id];
    const loot={wood:bounded(savedLoot?.wood,1),grain:bounded(savedLoot?.grain,6),meat:bounded(savedLoot?.meat,6),cow:bounded(savedLoot?.cow,1)};
    depots.set(camp.id,loot);
    if(claimed.has(camp.id))continue;
    const road=roads[camp.id];
    const raid={camp,loot,phase:'rest',distance:0,wait:road.first,strength:camp.id==='highwayman'?9:7,
      food:camp.id==='highwayman'?3:1,forage:1,trips:0,load:0,crimes:0,timber:0,day:1,due:1,reason:''};
    const state=saved?.[camp.id];
    route(raid,['cow','meat','grain','forage',road.cargo].includes(state?.kind)?state.kind:road.cargo);
    if(valid(state,raid.length,road.rest)){
      raid.phase=state.phase;raid.distance=state.distance;raid.wait=state.wait;
      for(const [key,max] of Object.entries({day:1e8,due:1e8,trips:1e6,food:6,forage:1,crimes:99,timber:1}))raid[key]=bounded(state[key],max,raid[key]);
      if(raid.phase==='return')raid.load=bounded(state.load,amount(raid));
    }else route(raid,road.cargo);
    if(!savedLoot)loot.wood=raid.timber;
    eat(raid,0);
    locate(raid);active.set(camp.id,raid);
  }
  function deposit(raid){
    if(raid.load&&raid.kind!=='forage')raid.loot[raid.kind]+=raid.load;
    raid.load=0;
  }
  function guarded(id){
    const raid=active.get(id);
    return !claimed.has(id)&&!!raid&&raid.distance<2.5;
  }
  function stash(id){
    const raid=active.get(id);
    if(raid&&claimed.has(id))deposit(raid);
    return Object.fromEntries(Object.entries(depots.get(id)??{}).filter(([,count])=>count));
  }
  function reclaim(id,receive){
    const result={};
    if(guarded(id))return result;
    const raid=active.get(id),loot=depots.get(id);
    for(const [kind,count] of Object.entries(stash(id))){
      for(let unit=0;unit<count&&receive(kind);unit++){
        loot[kind]--;result[kind]=(result[kind]??0)+1;
        if(!raid||claimed.has(id))continue;
        if(kind==='wood')raid.timber=0;
        else raid.food=Math.max(0,raid.food-(kind==='cow'?6:1));
        raid.due=Math.min(raid.due,raid.day+Math.max(0,raid.food-1));
      }
    }
    return result;
  }
  function intercept(place){
    const raid=active.get(place.id);
    if(!raid)return place;
    encounter={raid,remaining:60,arrived:false,idle:0};
    return {...place,x:raid.x,y:raid.y,approach:raid.phase==='rest'?place.approach:undefined,encounter};
  }
  function tick(seconds,stocks,watch,hero,notify,raidStores,day,respond){
    const delta=Math.min(.15,seconds);
    function stores(kind,quantity=1,take=false){
      if(raidStores)return raidStores(kind,take,quantity);
      if(!(stocks[kind]>=quantity))return false;
      if(take)stocks[kind]-=quantity;
      return true;
    }
    for(const [id,raid] of active){
      if(claimed.has(id)){deposit(raid);active.delete(id);if(encounter?.raid===raid)encounter=null;continue;}
      if(day>raid.day){eat(raid,day-raid.day);raid.day=day;}
      if(encounter?.raid===raid){
        const near=Math.hypot(hero.x-raid.x,hero.y-raid.y)<2.6;
        encounter.remaining-=delta;
        encounter.idle=hero.walking||hero.running||hero.traversalAction?0:encounter.idle+delta;
        if(near)encounter.arrived=true;
        else if(encounter.arrived||encounter.remaining<=0||encounter.idle>3)encounter=null;
        if(encounter)continue;
      }
      const {rest,speed}=roads[id];
      if(raid.phase==='rest'){
        raid.wait=Math.max(0,raid.wait-delta);
        if(raid.wait||day<raid.due)continue;
        const kind=choose(raid,stores);
        if(!kind){raid.wait=rest;continue;}
        route(raid,kind);raid.reason='';
        raid.phase='outbound';
      }else if(raid.phase!=='return'&&raid.kind!=='forage'&&watch.some(guard=>sense(guard,raid))){
        raid.reason=watch.some(guard=>sense(guard,raid)==='seen')?'Seen by watch':'Heard by watch';
        respond?.(raid);
        raid.phase='return';raid.wait=0;
        notify(`The watch drove off the ${raid.camp.name}.`);
      }else if(raid.phase==='threat'){
        raid.wait=Math.max(0,raid.wait-delta);
        if(raid.wait)continue;
        raid.phase='return';
        let quantity=amount(raid);
        if(raid.kind==='grain'&&!stores('grain',quantity))quantity=1;
        if(quantity&&stores(raid.kind,quantity,true)){
          raid.load=quantity;raid.crimes=Math.min(99,raid.crimes+1);raid.reason='Theft reported';
          notify(`${raid.camp.name} took ${quantity} ${raid.kind}.`,raid.kind);
          respond?.(raid);
        }
      }else if(raid.phase==='outbound'){
        raid.distance=Math.min(raid.length,raid.distance+speed*delta*(raid.cart?.75:1));
        if(raid.kind==='forage'&&raid.distance>=5){
          raid.forage=0;raid.load=1;raid.phase='return';raid.reason='Gathered wild berries';
        }else if(raid.distance===raid.length){
          raid.phase='threat';raid.wait=6;
          if(stores(raid.kind))notify(`${raid.camp.name} at ${raid.kind==='cow'?'the pasture':'High Bank Stores'}! Protect the ${raid.kind}.`);
        }
      }else{
        raid.distance=Math.max(0,raid.distance-speed*(raid.cart||raid.kind==='cow'?1:1.6)*delta);
        if(!raid.distance){
          if(raid.kind==='wood')raid.timber=raid.load;
          else raid.food=Math.min(6,raid.food+raid.load*(raid.kind==='cow'?6:1));
          deposit(raid);raid.trips++;raid.phase='rest';raid.wait=rest;
          raid.due=raid.day+Math.max(0,raid.food-1);
          if(raid.kind==='wood'&&raid.timber)raid.wait=Math.max(0,rest-10);
        }
      }
      locate(raid);
    }
  }
  function snapshot(){
    const result={};
    for(const id of depots.keys()){
      const loot=stash(id);
      if(Object.keys(loot).length)(result.depots??={})[id]=loot;
    }
    for(const [id,{phase,distance,wait,kind,day,due,trips,food,forage,crimes,timber,load}] of active)
      if(!claimed.has(id))result[id]={phase,distance,wait,kind,day,due,trips,food,forage,crimes,timber,load};
    return result;
  }
  return {active,tick,intercept,guarded,stash,reclaim,stocked:id=>{const loot=depots.get(id);return !!(loot&&(loot.wood||rations(loot)));},engaged:raid=>encounter?.raid===raid,current:place=>place.encounter===encounter,snapshot,
    release(place){if(place?.encounter===encounter)encounter=null;}};
}
