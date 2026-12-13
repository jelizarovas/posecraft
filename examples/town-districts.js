const landmarks=[
 {id:'town-inn',label:'Pub and inn',art:'taproom',lot:[-11,-14,5,4],sprite:[322,340/446,.73]},
 {id:'town-brewery',label:'Brewery',art:'brewhouse',lot:[-18,-14,5,4],sprite:[306,322/400,.76]},
 {id:'town-storehouse',label:'Timber storehouse',art:'lumber-yard',lot:[9,-14,6,4],sprite:[341,300/406,.75]},
 {id:'town-memorial',label:'Flood memorial',art:'flood-stone',lot:[-5,-2,1,1],sprite:[65,184/142,.83],collision:{shape:'circle',radius:.4}},
 {id:'town-washhouse',label:'Shared wash pool',art:'wash-pool',lot:[19,4,3,2],sprite:[161,164/244,.67],collision:{shape:'rect',x:.1,y:.2,width:2.8,height:1.6}},
 {id:'cottage-north',label:'Family croft',art:'croft',lot:[-5,-15,4,3],sprite:[254,256/332,.76]},
 {id:'cottage-orchard',label:'Orchard cottage',art:'orchard-home',lot:[3,-15,4,3],sprite:[250,213/253,.76]}
];

export const districtImages=Object.fromEntries(landmarks.map(({art,sprite:[width,aspect,anchorY]})=>[
 art,{src:'./assets/map/town/'+art+'.webp',width,height:width*aspect,anchorX:.5,anchorY}
]));

export const districtBrushes=landmarks.map(({id,label,art,lot:[,,width,height],collision})=>({
 id,label,prop:{art,width,height,...(collision?{kind:'decoration',collision}:{kind:'house'})}
}));

export function addTownDistricts(map,cx,cy,paint){
 for(const [index,{id,lot:[left,top]}] of landmarks.entries()){
  map.props.push({...structuredClone(districtBrushes[index].prop),id,x:cx+left,y:cy+top});
 }
 const lane=(left,top,width,height)=>paint(cx+left,cy+top,width,height);
 lane(-3,-3,7,7);
 lane(-18,-3,37,3);
 lane(-2,-3,3,14);
 lane(-17,-3,3,14);
 lane(-15,8,29,3);
 lane(-24,4,10,2);
 lane(-24,-10,2,16);
 lane(-23,-8,7,1);
 lane(-17,-9,18,1);
 lane(-17,-10,3,2);
 lane(-10,-10,3,2);
 lane(-11,-9,2,7);
 lane(-4,-12,2,4);
 lane(-4,-9,1,7);
 lane(-1,-14,2,12);
 lane(0,-12,6,1);
 lane(0,-8,16,1);
 lane(11,-10,2,3);
 lane(8,-8,2,6);
 lane(17,-8,2,18);
 lane(15,-8,3,1);
 lane(13,9,6,1);
 lane(18,6,4,1);
 lane(3,9,2,4);
 lane(16,9,2,4);
 const paving=map.groundPaint??={};
 const pave=(left,top,width,height,material='setts')=>{
  for(let row=top;row<top+height;row++)for(let column=left;column<left+width;column++){
   const index=row*map.width+column;
   if(map.terrain[index]===1)paving[index]=material;
  }
 };
 pave(cx-14,cy-3,30,3);
 pave(cx-3,cy-3,7,7);
 pave(cx-2,cy+4,3,5);
 pave(cx-10,cy-9,2,6);
 pave(cx-10,cy-9,10,1);
 pave(cx-1,cy-9,2,6);
 pave(cx+8,cy-8,2,5);
 pave(cx-5,cy+8,12,2);
 pave(Math.floor((cx+2)/4)*4-2,Math.floor((cy+2)/4)*4-2,4,4,'roundel');
}
