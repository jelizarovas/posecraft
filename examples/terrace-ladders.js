import {artPropSelection,groundHeight,mapImageBounds} from '../src/map-art-layout.js';

export function addTerraceLadders(map){
 const ridge=map.props.find(prop=>prop.id==='showcase-ridge');
 const sightlines=[];
 for(const [index,terrace] of map.terraces.entries()){
  const wall=terrace.y+terrace.height,drop=terrace.heightOffset-(map.terraces[index+1]?.heightOffset??0);
  const prop=index===2?ridge:{id:`ladder-${terrace.id}`,kind:'decoration',x:terrace.x+(index===0?5:7),y:wall-1,width:3,height:3};
  const center={x:prop.x+1.5,y:wall+.5},base={x:center.x,y:wall};
  const art=`timber-ladder-${drop}`,height=drop*32+48;
  map.art.images[art]={src:`./assets/map/terrain/${art}.webp`,width:64,height,anchorX:.25,
   anchorY:(height-8-32*(groundHeight(map,center)-groundHeight(map,base)))/height};
  Object.assign(prop,{art,collision:{shape:'rect',x:1,y:.96,width:1,height:.08},
   traversal:{kind:'climb',activation:'click',style:'rock',height:Math.min(4,drop),endpoints:[{x:1.65,y:1.3},{x:1.35,y:.7}]}});
  if(prop!==ridge)map.props.push(prop);
  sightlines.push(mapImageBounds(map,center,map.art.images[art]));
 }
 map.props=map.props.filter(prop=>{
  if(prop.kind!=='tree'||!prop.id.startsWith('scenery-'))return true;
  const center={x:prop.x+prop.width/2,y:prop.y+prop.height/2};
  const tree=mapImageBounds(map,center,artPropSelection(map,prop).image);
  return !sightlines.some(box=>tree.x<box.x+box.width&&tree.x+tree.width>box.x&&tree.y<box.y+box.height&&tree.y+tree.height>box.y);
 });
}
