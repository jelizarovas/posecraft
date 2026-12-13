import {roadRaids} from './road-raids.js';

export const sites=[
  {id:'village-house',name:'Hearth Hall',mark:'home',cost:{wood:5,stone:4}},
  {id:'cottage-west',name:'Trail Lodge',mark:'scouts',unit:'scouts',price:30,power:2,stock:3},
  {id:'east-stable',name:'Briar Stables',mark:'riders',unit:'riders',price:75,power:5,stock:2},
  {id:'town-workshop',name:'Pine Mill',mark:'wood',income:{wood:3},guard:'highwayman'},
  {id:'blocked-mine',name:'Slate Quarry',mark:'stone',income:{stone:2},guard:'brigands'},
  {id:'town-granary',name:'Grain Market',mark:'gold',income:{gold:35}},
  {id:'town-barn',name:'Westwatch',mark:'home',income:{gold:50},guard:'wolves',cost:{wood:4,stone:3}},
];
export const camps=[
  {id:'highwayman',name:'Mill Road highwayman',detail:'Since the flood, he’s been taking a toll on every cart leaving Pine Mill.',x:71.5,y:63.5,approach:{x:69.5,y:63.5},power:5,reward:{gold:40,wood:2}},
  {id:'wolves',name:'Greyback pack',x:58.5,y:63.5,approach:{x:57,y:62.5},power:12,reward:{gold:80,stone:3}},
  {id:'brigands',name:'Quarry Road brigands',detail:'They’ve seized the slate carts Millbrook needs to rebuild the river wall.',x:92.5,y:63.5,approach:{x:90.5,y:63.5},power:18,reward:{gold:110,stone:4}},
];
export const supplies=[
  ['gold',66,63,45],['wood',61,63,3],['stone',66,68,2],['wood',60,73,4],
  ['stone',76,64,3],['gold',81,62,60],['wood',85,62,4],['stone',53,74,3],
].map(([kind,x,y,amount])=>({id:`${kind}-${x}`,kind,x:x+.5,y:y+.5,reward:{[kind]:amount}}));
export const chest={id:'village-chest',reward:{gold:65}};
export const destinations=[...sites,...camps,...supplies,chest];
export function expedition(saved){
  const bag={gold:90,wood:0,stone:0},troops={scouts:2,riders:0},claimed=new Set(),hired=new Map();
  let day=1,savedRaids,gear=0;
  const lodges=sites.filter(site=>site.unit);
  const power=()=>lodges.reduce((total,site)=>total+troops[site.unit]*site.power,1+2*gear);
  const snapshot=()=>({day,gear,bag:{...bag},troops:{...troops},claimed:[...claimed].sort(),hired:Object.fromEntries(hired),raids:raids.snapshot()});
  const count=value=>Number.isSafeInteger(value)&&value>=0;
  if(saved&&count(saved.day)&&saved.day>0&&Array.isArray(saved.claimed)&&
    Object.keys(bag).every(key=>count(saved.bag?.[key]))&&Object.keys(troops).every(key=>count(saved.troops?.[key]))){
    day=saved.day;savedRaids=saved.raids;
    if(count(saved.gear)&&saved.gear<=3)gear=saved.gear;
    for(const key of Object.keys(bag))bag[key]=saved.bag[key];
    for(const key of Object.keys(troops))troops[key]=saved.troops[key];
    for(const place of destinations)if(!place.unit&&saved.claimed.includes(place.id))claimed.add(place.id);
    for(const place of lodges){const amount=saved.hired?.[place.id];if(count(amount)&&amount<=place.stock)hired.set(place.id,amount);}
  }
  const raids=roadRaids(camps,claimed,savedRaids);
  function add(amounts,factor=1){for(const [key,value] of Object.entries(amounts))bag[key]+=value*factor;}
  function income(){
    const result={gold:claimed.has('village-house')?55:20};
    for(const site of sites)if(site.income&&claimed.has(site.id)){
      for(const [key,value] of Object.entries(site.income))result[key]=(result[key]??0)+value;
    }
    return result;
  }
  function offer(place){
    if(claimed.has(place.id))return {detail:place.income?'Under your flag':'Hall restored',daily:place.income??{gold:55}};
    if(place.guard&&!claimed.has(place.guard)){
      const guard=camps.find(camp=>camp.id===place.guard);
      return {detail:`Guarded by ${guard.name}`,travel:guard,label:'Visit guards',required:guard.power};
    }
    if(place.unit){
      const left=place.stock-(hired.get(place.id)??0);
      return {detail:left?`${left} available today`:'More recruits arrive tomorrow',label:`Hire ${place.unit.slice(0,-1)}`,cost:{gold:place.price},disabled:!left||bag.gold<place.price};
    }
    if(place.reward)return {detail:place.detail,required:place.power,reward:place.reward,label:place.power?'Challenge':'Collect',disabled:power()<place.power};
    const upgrade=!place.income;
    return {daily:place.income??{gold:55},cost:place.cost,
      label:upgrade?'Restore hall':place.cost?'Establish base':'Raise flag',disabled:place.cost&&Object.entries(place.cost).some(([key,value])=>bag[key]<value)};
  }
  function act(place){
    if(place.encounter&&!raids.current(place))return null;
    const option=offer(place);
    if(!option.label||option.disabled||option.travel)return null;
    if(place.unit){
      hired.set(place.id,(hired.get(place.id)??0)+1);bag.gold-=place.price;troops[place.unit]++;
      return {text:'Recruited',gain:{[place.unit]:1,power:place.power}};
    }
    claimed.add(place.id);
    if(place.cost)add(place.cost,-1);
    if(place.reward){add(place.reward);return {text:place.power?'Camp cleared':'',gain:place.reward};}
    return {text:`${place.name} · Daily`,gain:place.income??{gold:55}};
  }
  function advance(){const daily=income();day++;hired.clear();add(daily);return {text:`Day ${day}`,gain:daily};}
  function deliver(gain){
    if(!Object.entries(gain).every(([kind,value])=>Object.hasOwn(bag,kind)&&count(value)&&count(bag[kind]+value)))throw TypeError('Invalid delivery');
    add(gain);return {text:gain.wood?'Mill delivery':'Harvest sold',gain};
  }
  function tradeGear(direction,settlement){
    if(direction==='buy'&&gear<3&&bag.gold>=24){
      if(settlement&&!settlement.trade('gear'))return false;
      bag.gold-=24;gear++;return true;
    }
    if(direction==='sell'&&gear>0){bag.gold+=12;gear--;return true;}
    return false;
  }
  return {act,offer,advance,deliver,claimed,bag,troops,power,income,snapshot,raids,tradeGear,get gear(){return gear;},get day(){return day;}};
}
