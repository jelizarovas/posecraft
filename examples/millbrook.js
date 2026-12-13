import {createPasture} from './pasture.js';

const accounts={
  brook:'The water took our bridge before breakfast. Tomas tipped the grain out of his cart and floated the bed like a boat.',
  meadow:'We tied every sheet in the washhouse end to end. Ivo swam the first knot across with the cord between his teeth.',
  mill:'Nobody could see the bank in that rain. Nell rang the mill bell until the last cart came in.',
  wood:'Rowan carved four notches in the flood stone. One for each family that held the line.'
};

export const districts=[
  {id:'town-memorial',name:'The flood stone',hint:'Four families'},
  {id:'town-inn',name:'The Ferryman’s Rest',hint:'Pub & inn',story:'The long table is the old grain cart, turned upside down. At dusk the families gather here. Nobody sits at the head.'},
  {id:'town-brewery',name:'Bell Yard Brewery',hint:'Ale',story:'Bram and Tomas take turns brewing the dark ale served next door. The first barrel of each season goes to the bridge crew.'},
  {id:'town-storehouse',name:'High Bank Stores',hint:'Deliveries',story:'The old stores stood below the flood mark. Up here the grain stays dry and the mill keeps timber ready for repairs.'},
  {id:'town-washhouse',name:'The washing pool',hint:'Laundry',story:'The current is gentle here. On wash days the children are sent to count the pegs. They usually come back with a ball.'}
];

export function millbrook(saved){
  const level=value=>Number.isInteger(value)?Math.max(0,Math.min(3,value)):0;
  const stocks={wood:level(saved?.wood),grain:level(saved?.grain),beer:level(saved?.beer),laundry:0};
  let meat=Number.isInteger(saved?.meat)?Math.max(0,Math.min(5,saved.meat)):0,annex=saved?.annex===true;
  const pasture=createPasture(saved?.pasture,{get grain(){return stocks.grain;},set grain(value){stocks.grain=value;},
    get meat(){return meat;},set meat(value){meat=value;}},saved?.herd);
  const shortage=()=>meat===0&&stocks.grain+pasture.stored<2;
  if(annex)stocks.grain=Math.min(6,Math.max(0,Number.isInteger(saved.grain)?saved.grain:0));
  function restore(kind){
    if(kind==='cow')return pasture.returnCow();
    if(kind==='meat'&&meat<5){meat++;return true;}
    if(kind==='wood'&&stocks.wood<3||kind==='grain'&&stocks.grain<(annex?6:3)){stocks[kind]++;return true;}
    return false;
  }
  function raidStores(kind,take=false,amount=1){
    if(!Number.isSafeInteger(amount)||amount<=0)return false;
    if(kind==='cow'){
      if(amount!==1||!pasture.canTakeCow())return false;
      if(take)pasture.takeCow();
    }else if(kind==='meat'){
      if(meat<amount)return false;
      if(take)meat-=amount;
    }else{
      if(!['wood','grain'].includes(kind)||stocks[kind]<amount)return false;
      if(take)stocks[kind]-=amount;
    }
    return true;
  }
  const heard=new Set(Object.keys(accounts).filter(id=>saved?.heard?.includes?.(id)));
  let day=saved?.day??1,brewed=saved?.brewed??0;
  function sync(status){
    const used=Math.max(0,status.day-day);
    stocks.wood=level(stocks.wood-used);
    for(let elapsed=0;elapsed<Math.min(used,36);elapsed++){
      pasture.dawn();
      if(!pasture.eat(1)){
        if(stocks.grain)stocks.grain--;else if(meat)meat--;
      }
    }
    stocks.beer=level(Math.max(0,stocks.beer-used)+Math.max(0,status.brewingOutput-brewed));
    stocks.laundry=level(status.hungLaundry);
    brewed=status.brewingOutput;day=status.day;
  }
  function deliver(gain){
    if(gain.wood)stocks.wood=level(stocks.wood+1);
    if(!annex&&stocks.grain>=2&&stocks.wood>=2){stocks.wood-=2;annex=true;}
    if(gain.gold)stocks.grain=Math.min(annex?6:3,stocks.grain+1);
  }
  function listen(id){
    if(!Object.hasOwn(accounts,id))return;
    heard.add(id);return accounts[id];
  }
  function memorial(){
    const lines=Object.entries(accounts).filter(([id])=>heard.has(id)).map(([,story])=>story);
    return [`${lines.length} of 4 accounts`,...lines,lines.length===4?
      'The inscription makes sense now: “Brook, Meadow, Mill and Wood. Four hands on one rope. Not one life lost.”':
      'Four notches, almost worn away. Say hello to the families or visit their homes to learn what they mean.'];
  }
  return {stocks,deliver,sync,listen,memorial,raidStores,restore,pasture,shortage,get herd(){return pasture.herd;},get granary(){return annex?6:3;},
    snapshot:()=>({...stocks,day,brewed,herd:pasture.herd,pasture:pasture.snapshot(),meat,annex,heard:[...heard]})};
}
