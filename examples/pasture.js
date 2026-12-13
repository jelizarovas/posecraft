const pens={
  cow:{limit:2,days:4,water:'cow-water',feed:'cow-hay'},
  chicken:{limit:3,days:2,water:'chicken-bucket',feed:'chicken-grain'},
  sheep:{limit:3,days:3,water:'sheep-water',feed:'sheep-hay'}
};
const bounded=(value,max,fallback=0)=>Number.isSafeInteger(value)&&value>=0?Math.min(max,value):fallback;

export function createPasture(saved,stock,herd=2){
  const animals={};
  for(const [kind,{limit,days}] of Object.entries(pens)){
    const old=saved?.animals?.[kind];
    const count=Math.max(limit-1,bounded(old?.count,limit,kind==='cow'&&herd===1?1:limit));
    const young=count===limit&&old?.young===true;
    animals[kind]={count,young,
      water:bounded(old?.water,4,kind==='cow'?1:2),feed:bounded(old?.feed,4,kind==='chicken'?1:2),
      limit,days,growth:young?days-1:count<limit?bounded(old?.growth,days-1):0};
  }
  let eggs=bounded(saved?.eggs,12,3),stored=bounded(saved?.stored,24),portions=bounded(saved?.portions,2,1);
  let milkings=bounded(saved?.milkings,4),revision=bounded(saved?.revision,Number.MAX_SAFE_INTEGER);
  let cargo=null;
  if(saved?.cargo&&Object.hasOwn(pens,saved.cargo.kind)&&['bucket','seed','eggs'].includes(saved.cargo.type)){
    const {kind,type,amount}=saved.cargo;
    cargo={kind,type,amount:bounded(amount,12)};
  }
  const ready=kind=>animals[kind].feed>0&&animals[kind].water>0;
  const adults=kind=>animals[kind].count-Number(animals[kind].young);
  const surplus=()=>['sheep','chicken'].find(kind=>adults(kind)===pens[kind].limit);
  const canTakeCow=()=>adults('cow')>1;
  const canMilk=()=>ready('cow')&&milkings<4;
  function next(needMeat=false){
    const job=(kind,site,action,carrying=null)=>({kind,site,action,carrying,revision});
    if(cargo){
      const {kind,type}=cargo;
      if(type==='eggs')return job(kind,'town-granary','store-eggs',type);
      if(type==='bucket')return job(kind,pens[kind].water,'water-pasture',type);
      return job(kind,pens[kind].feed,'feed-pasture',type);
    }
    for(let level=0;level<=2;level++){
      for(const [kind,pen] of Object.entries(animals)){
        if(pen.water===level)return job(kind,kind==='chicken'?'town-washhouse':`${kind}-bucket`,'fetch-water');
        if(pen.feed===level&&(portions||stock.grain))return job(kind,'town-granary','fetch-feed');
      }
      if(level===1&&eggs&&stored<24)return job('chicken','chicken-coop','gather-eggs');
    }
    const kind=needMeat&&surplus();
    return kind?job(kind,pens[kind].feed,'butcher'):null;
  }
  function harvest(kind){
    if(!['sheep','chicken'].includes(kind)||adults(kind)!==pens[kind].limit)return 0;
    animals[kind].count--;animals[kind].growth=0;
    return kind==='sheep'?5:3;
  }
  function complete(job,needMeat=false){
    const expected=next(needMeat);
    if(!expected||Object.keys(expected).some(key=>expected[key]!==job?.[key]))return false;
    const {kind,action}=job,pen=animals[kind];
    if(action==='fetch-water')cargo={type:'bucket',kind,amount:4};
    if(action==='fetch-feed'){
      if(!portions){stock.grain--;portions=3;}
      portions--;cargo={type:'seed',kind,amount:4};
    }
    if(action==='gather-eggs'){
      const amount=Math.min(eggs,24-stored,6);
      eggs-=amount;cargo={type:'eggs',kind,amount};
    }
    if(action==='butcher')stock.meat+=harvest(kind);
    if(job.carrying){
      if(action==='store-eggs')stored+=cargo.amount;
      else pen[action==='water-pasture'?'water':'feed']=4;
      cargo=null;
    }
    revision=(revision+1)%Number.MAX_SAFE_INTEGER;
    return true;
  }
  function dawn(){
    milkings=0;
    for(const [kind,pen] of Object.entries(animals)){
      const {limit,days}=pens[kind];
      if(ready(kind)){
        if(kind==='chicken')eggs=Math.min(12,eggs+adults(kind));
        if(adults(kind)<limit){
          pen.growth++;
          if(pen.growth>=days-1)pen.count=limit;
          pen.young=pen.growth===days-1;
          if(pen.growth>=days)pen.growth=0;
        }
      }
      pen.water=Math.max(0,pen.water-1);pen.feed=Math.max(0,pen.feed-1);
    }
  }
  function snapshot(){
    const {cow,chicken,sheep}=animals;
    return {animals:{cow:{...cow},chicken:{...chicken},sheep:{...sheep}},eggs,stored,portions,milkings,revision,
      cargo:cargo&&{...cargo},water:cow.water+chicken.water+sheep.water,feed:cow.feed+chicken.feed+sheep.feed};
  }
  return {next,complete,dawn,snapshot,surplus,harvest,canMilk,get loaded(){return !!cargo;},
    milk(){if(!canMilk())return 0;milkings++;return adults('cow')*2;},
    eat(amount){const used=Math.min(stored,amount);stored-=used;return used;},
    available(kind,resource){return animals[kind][resource]>0;},
    canTakeCow,
    returnCow(){
      if(animals.cow.count>=pens.cow.limit)return false;
      animals.cow.count++;animals.cow.growth=0;revision++;return true;
    },
    takeCow(){if(!canTakeCow())return false;animals.cow.count--;animals.cow.growth=0;return true;},
    get herd(){return animals.cow.count;},get stored(){return stored;}};
}
