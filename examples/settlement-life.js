import {hauling} from '../src/map-hauling.js';
import {MapIndex,approachTiles} from '../src/map.js';
import {prepareSettlement,planHomes} from './settlement-land.js';
import {createSettlementEconomy,familyTrades} from './settlement-economy.js';

const names=['Rowan','Nell','Bram','Ivo','Tomas','Alda','Mara','Elin','Ash','Hazel','Fern','Reed','Flint','Rose','Barley','Finch'];
const designs=['forester','garden','forester','mill','field','warden','mantle','shepherd','field','garden','mantle','mill','courier','garden','mill','sentinel'];

const milestones=Object.entries({
  'village-house':3,'town-storehouse':3,'lumberyard-tools':3,'lumberyard-cart':3,
  'east-stable':4,'stable-rack':4,'town-memorial':4,'town-granary':5,'hunting-lodge':5,
  'cottage-west':6,'town-barn':6,'town-inn':8,'town-washhouse':5,'town-workshop':10,
  'wine-press':14,'town-brewery':15,'doctor-hut':2
});

export function prepareFounding(map,saved){
  const {homes:lots,sites}=prepareSettlement(map),index=new MapIndex(map);
  const plots=planHomes(map,index,lots,sites,familyTrades,saved?.homes??lots.slice(0,saved?.families??0));
  const homes=plots.map(plot=>plot.home);
  const workers=homes.map((home,number)=>{
    const source=map.actors.find(actor=>actor.appearance?.design===designs[number]);
    const id=`settler-${number+1}`,point=approachTiles(map,index,index.prop(home)).at(-1);
    map.art.actors[id]=map.art.actors[source.id];
    return {...structuredClone(source),...point,id,name:names[number],speed:3,
      npc:{species:'human',home:{x:Math.floor(point.x),y:Math.floor(point.y),width:1,height:1}}};
  });
  map.actors=[...map.actors.filter(actor=>!actor.npc||['cow','sheep','chicken'].includes(actor.npc.species)),...workers];
  return {homes,sites,workers,plots};
}

export function startSettlement(view,map,{homes,sites,workers,plots},saved,{manual=false}={}){
  const haulers=workers.map(hauling);
  const economy=createSettlementEconomy(saved,haulers),controller=view.controller,index=new MapIndex(map);
  sites.storage='town-granary';
  const trees=['oak-stable','oak-workshop','oak-farm','oak-lawn-west','oak-lawn-south','orchard-tree-0','orchard-tree-1','orchard-tree-2'].filter(id=>index.prop(id));
  const growth=new Map(trees.filter(id=>saved?.growth?.[id]>0).map(id=>[id,Math.min(450,saved.growth[id])]));
  const crew=workers.map(({id,name},number)=>({id,name,family:number+1,wait:0,attempt:0}));
  const bounded=(value,max,fallback=0)=>Number.isSafeInteger(value)?Math.max(0,Math.min(max,value)):fallback;
  const fee=4;
  const health=crew.map(({id})=>{
    const record=saved?.health?.[id];
    return {wallet:bounded(record?.wallet,100,6),sick:bounded(record?.sick,3),
      deaths:bounded(record?.deaths,9999),vacant:record?.vacant===true,visits:bounded(record?.visits,9999)};
  });
  const record=worker=>health[worker.family-1];
  const resident=worker=>record(worker).deaths?`${worker.name} ${record(worker).deaths+1}`:worker.name;
  let patient,doctor;
  const stop=new AbortController(),reserved=new Set();
  let ticks=saved?.ticks??0,cursor=0,treeIndex=0,stageKey,hidden;
  function buildings(){
    const {families,defence}=economy.status(),key=`${families}:${Math.min(2,defence)}`;
    if(key===stageKey)return;
    stageKey=key;
    hidden=new Set([...homes.slice(families),...['north-palisade-west','north-palisade-east'].slice(defence)]);
    for(const [id,minimum] of milestones)if(families<minimum)hidden.add(id);
    view.setHiddenProps([...hidden]);
    for(const worker of crew)if(worker.family>families||record(worker).vacant)controller.setActorIndoors(worker.id,true);
  }
  function paintTrees(){view.setTreeStages(new Map([...growth].map(([id,left])=>[id,left>300?0:left>150?1:2])));}
  function release(worker){
    reserved.delete(worker.reservation);worker.reservation=null;worker.site=null;worker.job=null;worker.work=0;worker.wait=4;
    view.setActorPresentation(worker.id,null);
  }
  function interrupt(worker){
    controller.actor(worker.id).cancel();release(worker);worker.resting=false;
  }
  function triage(){
    const active=crew.slice(0,economy.status().families).filter(worker=>!record(worker).vacant);
    patient=active.filter(worker=>record(worker).sick&&record(worker).wallet>=fee)
      .sort((first,second)=>record(second).sick-record(first).sick)[0];
    doctor=patient&&active.findLast(worker=>!record(worker).sick);
    if(!doctor){patient=null;return;}
    interrupt(patient);interrupt(doctor);
  }
  function send(worker){
    if(record(worker).vacant)return false;
    const clinic=worker===patient||worker===doctor;
    const job=clinic?{site:'clinic',action:worker===doctor?'Treating':'Seeking care'}:record(worker).sick?null:economy.nextJob(worker.family);
    if(!job&&worker.resting)return false;
    let site=clinic?'doctor-hut':job?job.site==='home'?homes[job.targetFamily-1]:sites[job.site]:homes[worker.family-1];
    if(job?.pasture)site=job.site;
    if(job?.site==='meat'&&job.kind==='sheep')site='sheep-hay';
    if(job?.site==='wood'){
      site=null;
      for(let count=0;count<trees.length;count++){
        const tree=trees[treeIndex++%trees.length];
        if(!growth.has(tree)&&!reserved.has(tree)){site=tree;break;}
      }
    }
    const reservation=clinic?job.action:site;
    if(!site||reserved.has(reservation)||!controller.setActorIndoors(worker.id,false))return false;
    const prop=index.prop(site),points=approachTiles(map,index,prop),at=controller.actorPosition(worker.id);
    if(clinic){
      const side=points.filter(point=>point.y>prop.y+prop.height);
      points.splice(0,points.length,worker===doctor?side[0]:side.at(-1));
    }
    points.sort((first,second)=>Math.hypot(first.x-at.x,first.y-at.y)-Math.hypot(second.x-at.x,second.y-at.y));
    const goal=points[worker.attempt++%points.length];
    worker.resting=false;worker.job=job;worker.site=site;worker.reservation=reservation;reserved.add(reservation);
    if(job?.carrying)view.setActorPresentation(worker.id,{action:'walk',carrying:job.carrying});
    controller.actor(worker.id).moveTo(goal,{signal:stop.signal,gait:'walk',allowWater:false,allowVault:false}).then(()=>{
      if(stop.signal.aborted||worker.site!==site)return;
      if(!job){controller.setActorIndoors(worker.id,true);worker.resting=true;release(worker);return;}
      worker.work=job.action==='build'?20:12;
      const target=clinic?{x:prop.x+prop.width/2,y:goal.y}:{x:prop.x+prop.width/2,y:prop.y+prop.height/2};
      if(worker===patient)return;
      const action=job.pasture?job.action:job.action==='chop'?'chop':job.action==='harvest'?'hoe':'work';
      view.setActorPresentation(worker.id,{action,carrying:job.carrying,target});
    },error=>{if(!stop.signal.aborted&&worker.site===site){release(worker);worker.wait=10;if(error instanceof TypeError)console.warn(error);}});
    return true;
  }
  function advanceDay(){
    ticks=0;
    const state=economy.advanceDay();
    if(doctor){interrupt(doctor);interrupt(patient);}
    for(const worker of crew.slice(0,state.families)){
      const person=record(worker);
      if(person.vacant){person.vacant=false;person.wallet=6;continue;}
      const hungry=(worker.family+state.day)%state.families<state.hungry;
      if(person.sick){
        if(!hungry&&person.sick>=2){person.sick=0;continue;}
        if(++person.sick>3){
          interrupt(worker);controller.setActorIndoors(worker.id,true);
          person.deaths++;person.vacant=true;person.sick=0;person.wallet=0;
        }
      }else if(hungry||(state.day+worker.family*3)%11===0){
        person.sick=1;interrupt(worker);
      }
    }
    buildings();triage();return state;
  }
  function tick(){
    if(stop.signal.aborted||globalThis.document?.hidden)return;
    if(++ticks>=1800)advanceDay();
    let repaint=false;
    for(const [id,left] of growth){
      if(left<=1)growth.delete(id);else growth.set(id,left-1);
      if(left===301||left===151||left===1)repaint=true;
    }
    const {families}=economy.status();
    for(const worker of crew){
      if(worker.wait>0)worker.wait--;
      if(worker===patient)continue;
      if(worker===doctor){
        if(!patient.work||!doctor.work||--doctor.work)continue;
        const person=record(patient);
        person.wallet-=fee;person.sick=0;person.visits++;
        record(doctor).wallet=Math.min(100,record(doctor).wallet+1);
        release(patient);release(doctor);triage();continue;
      }
      if(!worker.work||--worker.work)continue;
      if(economy.complete(worker.job)){
        record(worker).wallet=Math.min(100,record(worker).wallet+1);
        if(worker.job.site==='wood'){growth.set(worker.site,450);repaint=true;}
        buildings();
      }
      release(worker);
    }
    if(repaint)paintTrees();
    for(let count=0;count<families;count++){
      const worker=crew[cursor++%families];
      if(!worker.site&&!worker.wait&&send(worker))break;
    }
  }
  buildings();paintTrees();triage();
  const timer=manual?null:setInterval(tick,200);
  return {tick,advanceDay,pasture:economy.pasture,trade:economy.trade,raidStores:economy.raidStores,restore:economy.restore,get herd(){return economy.herd;},isBuilt:id=>!hidden.has(id),status(){
    const state=economy.status();
    return {...state,fee,doctor:doctor?resident(doctor):null,workers:crew.slice(0,state.families).map(worker=>{
      const {id,job,work,site,family}=worker,person=record(worker);
      return {id,name:resident(worker),site,...haulers[family-1],...plots[family-1],...person,activity:person.vacant?'Awaiting heir':job?`${work?'':'Walking · '}${job.action}`:'Resting'};
    })};
  },snapshot:()=>({...economy.snapshot(),homes:homes.slice(0,economy.status().families),
    health:Object.fromEntries(crew.map(worker=>[worker.id,{...record(worker)}])),growth:Object.fromEntries(growth),ticks}),dispose(){clearInterval(timer);stop.abort();}};
}
