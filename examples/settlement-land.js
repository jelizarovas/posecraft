import {farmPropBrushes} from './farm-assets.js';
import {animalCareBrushes} from './animal-care-assets.js';
import {approachTiles,terrainHeightOffset} from '../src/map.js';

const lots=[
 [52,41,'orchard-home'],[59,42,'croft'],[68,41,'cottage'],[76,41,'croft'],
 [30,77,'croft'],[37,78,'cottage'],[46,77,'orchard-home'],[53,78,'croft'],
 [100,66,'cottage'],[98,73,'orchard-home'],[46,85,'croft'],[54,84,'cottage']
];

const brushes=new Map([...farmPropBrushes,...animalCareBrushes].map(({id,prop})=>[id,prop]));

export function prepareSettlement(map){
 if(map.width!==128||map.height!==128)throw new RangeError('Settlement requires the stock 128 × 128 town.');
 const homes=['cottage-south','cottage-orchard','cottage-north','cottage-east'];
 for(const [index,[x,y,art]] of lots.entries()){
  const id=`homestead-${index+5}`;
  homes.push(id);
  map.props.push({id,kind:'house',art,x,y,width:4,height:3});
 }

 const lane=(x,y,width,height=1)=>{
  for(let row=y;row<y+height;row++)map.terrain.fill(1,row*map.width+x,row*map.width+x+width);
 };
 lane(63,40,2,11);
 lane(51,44,7);lane(57,45,14);lane(69,44,17);
 lane(33,41,19);lane(51,41,1,9);
 lane(42,68,2,14);lane(43,81,1,8);
 lane(31,80,6);lane(36,81,12);lane(47,80,5);lane(51,81,9);
 lane(59,74,1,14);
 for(const [offset,[left,length]] of [[34,4],[32,7],[31,9],[31,10],[32,9],[34,6],[35,3]].entries()){
  const start=(83+offset)*map.width+left;
  map.terrain.fill(2,start,start+length);
 }
 lane(99,64,1,8);lane(100,69,4);
 lane(97,72,1,5);lane(98,76,4);
 lane(43,88,11);lane(53,87,7);
 lane(95,63,1,9);lane(91,71,8);

 const farm=(id,brush,x,y)=>map.props.push({...structuredClone(brushes.get(brush)),id,x,y});
 farm('stone-mine','farm-mine',83,41);
 farm('quarry-tools','farm-tools',86,45);
 farm('hunting-lodge','farm-shack',30,40);
 farm('doctor-hut','farm-shack',51,64);
 Object.assign(map.props.find(prop=>prop.id==='oak-lawn-west'),{x:57,y:64});
 farm('lumberyard-tools','farm-tools',76,48);
 map.props.push({...structuredClone(map.props.find(prop=>prop.id==='town-wagon')),id:'lumberyard-cart',x:75,y:46});
 farm('dairy-bucket','farm-water-bucket',79,76);
 farm('stable-rack','farm-hay-rack',74,75);
 for(const [index,x] of [53,56,59].entries()){
  map.props.push({id:`orchard-tree-${index}`,kind:'tree',art:index===1?'birch':'oak',x,y:47,width:1,height:1,collision:{shape:'circle',radius:.3}});
 }
 const bush=(id,x,y)=>map.props.push({id,kind:'decoration',art:'editor-bush',x,y,width:1,height:1,collision:{shape:'circle',radius:.18}});
 for(const [index,x] of [67,69,71,73].entries())bush(`berries-${index}`,x,47);
 for(let row=0;row<3;row++){
  for(let column=0;column<3;column++){
   farm(`hemp-${row}-${column}`,'farm-corn',91+column,65+row);
   farm(`cotton-${row}-${column}`,'farm-vegetables',91+column,68+row);
  }
  for(const column of [96,98])bush(`grapes-${row}-${column}`,column,65+row*2);
 }
 farm('wine-press','farm-tools',98,70);
 const barrier=(id,x,width)=>map.props.push({id,kind:'decoration',x,y:40,width,height:1,
  fence:{nodes:[{x:0,y:.5},{x:width,y:.5}],links:[[0,1]]}});
 barrier('north-palisade-west',52,11);barrier('north-palisade-east',66,14);

 return {homes,sites:{
  wood:'town-storehouse',stone:'stone-mine',iron:'blocked-mine',berries:'berries-0',
  hemp:'hemp-0-0',cotton:'cotton-0-0',grapes:'grapes-0-96',milk:'cow-hay',
  meat:'chicken-coop',game:'hunting-lodge',grain:'town-granary',beer:'town-brewery',
  wine:'wine-press',cheese:'town-barn',cloth:'town-washhouse',gear:'town-workshop',defence:'north-palisade-west'
 }};
}

export function planHomes(map,index,homes,sites,trades,settled=[]){
 const levels=Float32Array.from(map.terrain,(_,tile)=>terrainHeightOffset(map,{x:tile%map.width+.5,y:Math.floor(tile/map.width)+.5}));
 const cell=point=>Math.floor(point.y)*map.width+Math.floor(point.x);
 const doors=id=>approachTiles(map,index,index.prop(id)).map(cell);
 const candidates=new Map(homes.map(id=>{
  const prop=index.prop(id);
  let yard=0;
  for(let row=prop.y-2;row<prop.y+prop.height+2;row++)for(let column=prop.x-2;column<prop.x+prop.width+2;column++){
   if(map.terrain[row*map.width+column]===0&&!index.propsAt(column,row).length)yard++;
  }
  return [id,{id,yard,doors:doors(id)}];
 }));
 function distances(destination){
  const distance=new Uint16Array(map.terrain.length).fill(65535),queue=doors(destination);
  for(const start of queue)distance[start]=0;
  for(let head=0;head<queue.length;head++){
   const tile=queue[head];
   for(const next of [tile-1,tile+1,tile-map.width,tile+map.width]){
    if(distance[next]!==65535||index.blocked[next]||levels[next]!==levels[tile]||Math.abs(next%map.width-tile%map.width)>1)continue;
    distance[next]=distance[tile]+1;queue.push(next);
   }
  }
  return lot=>Math.min(...lot.doors.map(door=>distance[door]));
 }
 const market=distances('town-granary'),hut=distances(homes[0]);
 return trades.map((trade,number)=>{
  const commute=distances(sites[trade]??'town-workshop');
  const score=lot=>commute(lot)*4+market(lot)+hut(lot)-lot.yard;
  const chosen=candidates.get(number?settled[number]:homes[0])??[...candidates.values()].sort((first,second)=>score(first)-score(second))[0];
  candidates.delete(chosen.id);
  return {home:chosen.id,yard:chosen.yard,commute:commute(chosen),market:market(chosen),hut:hut(chosen)};
 });
}
