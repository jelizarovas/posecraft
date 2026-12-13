import {hauling} from '../src/map-hauling.js';
import {districtPlan,villageHouseholds,washers} from './village-households.js';

const hourMs=15000;
const prices={food:4,material:7};
const stat=value=>Math.max(0,Math.min(100,value));
const count=(value,fallback=0)=>Number.isSafeInteger(value)&&value>=0?value:fallback;
const meter=(value,fallback)=>Number.isFinite(value)?stat(value):fallback;
const price=(base,bond)=>Math.max(1,Math.round(base*(1-bond*.003)));

export function createVillageEconomy(map,{savedEconomy,now=Date.now,paused=false}={}){
 const saved=savedEconomy?.version===1?savedEconomy:null;
 const marketId=map.props?.find(prop=>prop.id==='town-granary'||prop.kind==='market')?.id;
 const villagers=new Map(),sites=new Set(map.props?.map(prop=>prop.id)),external=new Set();
 let brewingOutput=count(saved?.brewingOutput);
 let day=count(saved?.day)||1,hour=Number.isFinite(saved?.hour)&&saved.hour>=0&&saved.hour<24?saved.hour:7;
 let last=now(),disposed=false;
 for(const actor of map.actors){
  const {id,name,npc}=actor;
  if(!['human','child'].includes(npc?.species))continue;
  if(['forestry','patrol'].includes(npc.role))external.add(id);
  const prior=saved?.villagers?.[id],child=npc.species==='child';
  const purchase=prior?.lastPurchase;
  const lastPurchase=purchase&&Object.hasOwn(prices,purchase.kind)&&count(purchase.cost)?{kind:purchase.kind,cost:purchase.cost}:null;
  const log=Array.isArray(prior?.log)?prior.log.slice(-10).filter(line=>typeof line==='string'&&line.length<=96):[];
  const startingHunger=child?12+villagers.size%4*4:20+villagers.size%7*4;
  villagers.set(id,{id,name:name||id,...hauling(actor),child,log,lastPurchase,wallet:count(prior?.wallet,12),hunger:meter(prior?.hunger,startingHunger),
   washed:prior?.washed===true,hung:prior?.hung===true,brewed:prior?.brewed===true,visited:prior?.visited===true,
   energy:meter(prior?.energy,95),relationship:meter(prior?.relationship,0),marketBond:meter(prior?.marketBond,0),
   supplied:prior?.supplied===true,greeted:prior?.greeted===true,shifts:count(prior?.shifts),activity:'idle'});
 }
 const households=villageHouseholds(villagers,map.props??[]);
 for(const person of villagers.values()){
  const prior=saved?.villagers?.[person.id]?.friends;
  person.friends=Object.fromEntries(Object.entries(prior??{}).filter(([id,value])=>id!==person.id&&person.child&&villagers.get(id)?.child&&meter(value,0)>0).map(([id,value])=>[id,stat(value)]));
 }
 const night=()=>hour>=21||hour<6;
 function clock(){
  const minutes=Math.floor(hour*60+1e-8);
  return [Math.floor(minutes/60),minutes%60].map(value=>String(value).padStart(2,'0')).join(':');
 }
 function record(person,text){
  const entry=`Day ${day} · ${clock()}   ${text}`;
  if(person.log.at(-1)===entry)return;
  person.log.push(entry);if(person.log.length>10)person.log.shift();
 }
 function advance(hours,skip=false){
  while(hours>0){
   const boundary=hour<6?6:hour<21?21:24,elapsed=Math.min(hours,boundary-hour);
   for(const person of villagers.values()){
    const sleeping=night()&&(skip||person.activity==='sleep');
    person.energy=stat(person.energy+elapsed*(sleeping?12:-4));
    person.hunger=stat(person.hunger+elapsed*(sleeping?1:5));
   }
   hour+=elapsed;hours-=elapsed;
   if(boundary-hour<1e-9)hour=boundary;
   if(hours<1e-9)hours=0;
   if(hour===24)hour=0;
   else if(hour===6&&boundary===6){
    day++;
    for(const person of villagers.values()){
     person.shifts=0;person.supplied=false;person.greeted=false;person.activity='idle';
     person.washed=person.hung=person.brewed=person.visited=false;
     if(person.lastPurchase)person.marketBond=Math.max(45,person.marketBond);
     if(person.child)person.wallet=Math.max(person.wallet,12);
    }
   }
  }
 }
 function sync(){
  if(paused||disposed)return;
  const time=now();
  if(time>last){advance(Math.min(24,(time-last)/hourMs));last=time;}
 }
 function want(person){
  if(night())return 'sleep';
  const plan=!person.child&&!external.has(person.id)&&districtPlan(person,sites,hour,day);
  if(plan==='hang-laundry')return plan;
  if(person.hunger>=55&&(!plan||marketId&&person.wallet>=price(prices.food,person.marketBond)))return 'food';
  if(plan)return plan;
  if(!person.child&&!person.supplied&&hour>=12&&person.wallet>=prices.material+prices.food)return 'material';
  return person.child?'play':'work';
 }
 function intent(id){
  sync();const person=villagers.get(id);if(!person)return null;
  const need=want(person);
  if(marketId&&Object.hasOwn(prices,need)&&person.wallet>=price(prices[need],person.marketBond))return 'shop';
  return Object.hasOwn(prices,need)?person.child?'play':'work':need;
 }
 function pay(person){
  if(person.shifts<3){person.wallet+=6;person.shifts++;record(person,'Earned 6 gold');}
 }
 function completeVisit(id,action,startedDay,peerId){
  sync();const person=villagers.get(id);
  if(disposed||!person||!action||startedDay!==day||night()||person.child||external.has(id)||districtPlan(person,sites,hour,day)!==action)return false;
  if(action==='wash'){person.washed=true;record(person,'Washed the family clothes');}
  else if(action==='hang-laundry'){person.hung=true;record(person,'Hung the clothes to dry');pay(person);}
  else if(action==='brew'){person.brewed=true;brewingOutput++;record(person,'Brewed a batch at the brewery');pay(person);}
  else{
   person.visited=true;person.energy=stat(person.energy+8);
   const peer=villagers.get(peerId);
   record(person,peer?`Chatted with ${peer.name} at the ${action}`:`Visited the ${action}`);
  }
  return true;
 }
 function arrive(id,action){
  sync();const person=villagers.get(id);if(!person||disposed)return false;
  if(action==='shop'&&intent(id)==='shop'){
   const kind=want(person),cost=price(prices[kind],person.marketBond);
   person.wallet-=cost;person.marketBond=stat(person.marketBond+25);person.lastPurchase={kind,cost};
   record(person,`Bought ${kind} for ${cost} gold`);
   if(kind==='food')person.hunger=stat(person.hunger-55);else person.supplied=true;
  }else if(action==='work'&&!person.child&&!night()){
   pay(person);
  }else if(action!=='sleep'||!night())return false;
  else if(person.activity!=='sleep')record(person,'Went to bed');
  person.activity=action;return true;
 }
 function activity(id,action,targetActor){
  const person=villagers.get(id);
  if(person&&!disposed){
   sync();
   const event={ 'play-ball':'Kicked the ball','throw-ball':'Threw the ball','catch-ball':'Caught the ball',hide:'Hid',seek:'Looked for friends',chop:'Cut timber',harvest:'Harvested crops',till:'Tilled soil',sow:'Sowed seeds',sleep:'Went to bed'}[action];
   const peer=villagers.get(targetActor);
   if(action!==person.activity&&person.child&&peer?.child&&person!==peer&&['play-ball','throw-ball','react'].includes(action)){
    const bond=stat(meter(person.friends[peer.id],0)+2);
    person.friends[peer.id]=peer.friends[id]=bond;
    record(person,action==='react'?`Found by ${peer.name}`:`${event} to ${peer.name}`);
    if(action==='react')record(peer,`Found ${person.name} playing hide-and-seek`);
   }else if(event&&action!==person.activity)record(person,event);
   person.activity=action;
  }
 }
 function greet(id){
  sync();const person=villagers.get(id);
  if(person&&!disposed&&!person.greeted){person.relationship=stat(person.relationship+15);person.greeted=true;record(person,'Met you');}
 }
 function quote(id,kind,base=prices[kind]){
  const person=villagers.get(id);
  if(!person||!Object.hasOwn(prices,kind)||!count(base))return null;
  return price(base,person.relationship);
 }
 function trade(id,kind,base,quantity=1){
  const person=villagers.get(id),unit=quote(id,kind,base),total=unit*quantity;
  if(disposed||!unit||!count(quantity)||!count(total)||!count(person.wallet+total))return null;
  sync();record(person,`Sold you ${kind} for ${total} gold`);
  person.wallet+=total;person.relationship=stat(person.relationship+5);return total;
 }
 function districtStatus(){
  return{households:structuredClone(households),brewingOutput,hungLaundry:washers.filter(id=>villagers.get(id)?.hung).length};
 }
 function snapshot(){
  sync();return{version:1,day,hour,...districtStatus(),villagers:structuredClone(Object.fromEntries(villagers))};
 }
 function status(){
  sync();
  return{day,hour,time:clock(),night:night(),...districtStatus(),villagers:Array.from(villagers.values(),person=>({...person,friends:{...person.friends},log:person.log.slice(),lastPurchase:person.lastPurchase&&{...person.lastPurchase},hunger:Math.round(person.hunger),energy:Math.round(person.energy),
   marketFoodPrice:price(prices.food,person.marketBond),marketMaterialPrice:price(prices.material,person.marketBond),
   want:want(person),foodPrice:quote(person.id,'food'),materialPrice:quote(person.id,'material')}))};
 }
 function advanceDay(){sync();if(!disposed)advance((hour<6?6:30)-hour,true);return status();}
 function setPaused(next){sync();paused=next;last=now();}
 return{marketId,intent,arrive,activity,greet,quote,trade,snapshot,status,advanceDay,setPaused,completeVisit,homeId:id=>villagers.get(id)?.homeId,get day(){sync();return day;},dispose(){sync();disposed=true;}};
}
