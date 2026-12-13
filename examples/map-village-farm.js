const crops=new Set(['wheat','farm-pumpkin','farm-vegetables','farm-corn','farm-soil']);
const validStage=value=>Number.isInteger(value)&&value>=0&&value<=3;
const loadGold=8,cartGold=4;

export function createVillageFarm(view,{savedFarm,openPoint,center,onHarvest,report,disposed,move,face,setState,emit,safeHomePoint,retryMs}){
 const props=view.controller.map.props??[],granary=props.find(prop=>prop.id==='town-granary');
 const byProp=new Map(),claims=new Map(),loads=new Set(),origins=new Map();
 for(const actor of view.controller.map.actors){
  if(['farmer','carrier'].includes(actor.npc?.role)&&Array.isArray(savedFarm?.loads)&&savedFarm.loads.includes(actor.id))loads.add(actor.id);
 }
 let surplus=savedFarm?.surplus===cartGold?cartGold:0;
 for(const prop of props){
  if(!crops.has(prop.art)||!prop.id)continue;
  if(!origins.has(prop.art))origins.set(prop.art,{x:prop.x,y:prop.y,order:origins.size,blocks:new Map()});
  const origin=origins.get(prop.art),row=prop.y-origin.y,block=`${Math.floor(row/3)}:${Math.floor((prop.x-origin.x)/5)}`;
  if(!origin.blocks.has(block))origin.blocks.set(block,[3,1,2,0][origin.blocks.size%4]);
  const soil=prop.art==='farm-soil',initial=soil?0:origin.blocks.get(block);
  const saved=savedFarm?.stages?.[prop.id],target=center(prop),stance={x:target.x-.4,y:target.y};
  const point=openPoint(target)?openPoint(stance)?stance:target:null;
  byProp.set(prop.id,{id:prop.id,stage:validStage(saved)?saved:initial,owner:null,soil,point,
   field:origin.order,row,column:row%2?-prop.x:prop.x});
 }
 const queue=[...byProp.values()].filter(plot=>plot.point).sort((left,right)=>
  left.field-right.field||left.row-right.row||left.column-right.column);
 const stages=()=>new Map(Array.from(byProp,([id,plot])=>[id,plot.stage]));
 function publish(){if(byProp.size)view.setCropStages?.(stages());}
 publish();
 function snapshot(){return{stages:Object.fromEntries(stages()),loads:[...loads],surplus};}
 function plow(id){
  const plot=byProp.get(id);
  if(disposed()||!plot?.soil||plot.owner||plot.stage!==0)return false;
  plot.stage=1;publish();return true;
 }
 function collectHarvest(){if(disposed())return 0;const cargo=surplus;surplus=0;return cargo;}
 function release(id){const plot=claims.get(id);if(plot){plot.owner=null;claims.delete(id);}}
 function claim(record){
  const available=plot=>!plot.owner&&(!plot.soil||plot.stage!==0)&&(plot.stage!==3||granary);
  const harvest=record.npc.role==='carrier';
  let index=queue.findIndex(plot=>available(plot)&&(plot.stage===3)===harvest);
  if(index<0)index=queue.findIndex(available);
  if(index<0)return null;
  const [plot]=queue.splice(index,1);queue.push(plot);
  plot.owner=record.id;claims.set(record.id,plot);
  return plot.point;
 }
 async function routine(record){
  const {id}=record;
  const cancelled=()=>disposed()||record.signal?.signal.aborted;
  async function deliver(){
   const target=center(granary??record.npc.home);
   await move(record,granary?.id??target,'carry',{carrying:'wheelbarrow',target});
   if(cancelled())return;
   if(granary&&loads.delete(id))try{onHarvest(loadGold);}catch(error){report(error);}
   setState(record,'harvest',target,{carrying:null,ball:null});record.dwellOverride=1500;
  }
  try{
   if(record.continuation){const next=record.continuation;record.continuation=null;return await next();}
   if(loads.has(id)&&granary)return await deliver();
   const point=claim(record);
   if(!point&&byProp.size){record.dwellOverride=retryMs;return;}
   const authored=record.npc.work;
   const work=point??(Number.isFinite(authored?.x)&&Number.isFinite(authored.y)&&openPoint(authored)?authored:safeHomePoint(record));
   await move(record,work,'till');
   if(cancelled()){release(id);return;}
   await face(record,{x:work.x+1,y:work.y},'till');
   if(cancelled()){release(id);return;}
   record.dwellOverride=2000;
   record.continuation=()=>{
    const plot=claims.get(id);
    if(plot){
     release(id);
     const task=['sow','tend','tend','harvest'][plot.stage];
     plot.stage=(plot.stage+1)%4;
     if(plot.stage===0){loads.add(id);surplus=cartGold;}
     publish();emit('village.farm.work',record,{propId:plot.id,stage:plot.stage,task});
     if(plot.stage!==0){record.dwellOverride=0;return;}
    }else if(record.npc.role!=='carrier'&&record.cycle++%2===0){record.dwellOverride=0;return;}
    setState(record,'harvest',work,{carrying:'harvest',ball:null});record.dwellOverride=1000;record.continuation=deliver;
   };
  }catch(error){
   release(id);
   if(!/blocked|unreachable|no route|occupied|traffic/i.test(error.message))throw error;
   setState(record,'idle',null,{carrying:null});record.dwellOverride=retryMs;
  }
 }
 return{routine,release,snapshot,plow,collectHarvest};
}
