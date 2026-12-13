import test from 'node:test';
import assert from 'node:assert/strict';
import {MapOcclusionIndex,createCliffTopProps,mapActorArtBounds,mapPropOccludesActor} from '../src/map-depth.js';
import {cliffDrawProps} from '../src/map-cliff-renderer.js';

test('signed climb lift keeps the full body visible through only its own wall and lip',()=>{
 const ladder={id:'ladder',kind:'decoration',x:4,y:5,width:3,height:3,traversal:{kind:'climb',endpoints:[{x:1.65,y:1.3},{x:1.35,y:.7}]}};
 const map={width:12,height:12,tileSize:{width:64,height:32},terraces:[{x:5,y:5,width:2,height:1,heightOffset:7}],props:[ladder]};
 const edges=cliffDrawProps(map).filter(prop=>prop.cliffFace.edge==='south'),tops=createCliffTopProps(map);
 for(const traversalAction of ['climb-up','climb-down']){
  const actor={x:5.48,y:5.96,lift:-3.2,vaultId:ladder.id,traversalAction};
  const bounds=mapActorArtBounds(map,actor),standing=mapActorArtBounds(map,{...actor,lift:0});
  assert.ok(bounds.y+bounds.height>=standing.y+standing.height+3.2*32-.001);
  assert.equal(mapPropOccludesActor(ladder,actor,map),false);
  for(const prop of [...edges,...tops]){
   assert.equal(mapPropOccludesActor(prop,actor,map),prop.x!==5,prop.id);
   assert.equal(mapPropOccludesActor(prop,{...actor,vaultId:null},map),true,prop.id);
  }
 }
});

test('long props do not hide actors beyond either camera-facing ground edge',()=>{
 const boat={id:'wreck',kind:'decoration',x:4,y:4,width:6,height:2,collision:{shape:'rect',x:0,y:0,width:6,height:2}};
 // This point sorts behind the center despite being in front of the near side.
 assert.equal(mapPropOccludesActor(boat,{x:4.5,y:6.2}),false);
 assert.equal(mapPropOccludesActor(boat,{x:10.2,y:4.3}),false);
 assert.equal(mapPropOccludesActor(boat,{x:6,y:3.5}),true);
 assert.equal(mapPropOccludesActor(boat,{x:4.5,y:6}),false);
});

test('split wreck uses the real pieces rather than the enclosing rectangle',()=>{
 const boat={id:'wreck',kind:'decoration',x:4,y:4,width:6,height:2,collision:{shape:'compound',parts:[
  {shape:'rect',x:.15,y:.12,width:2.1,height:1.76},
  {shape:'rect',x:3.65,y:.12,width:2.2,height:1.76}
 ]}};
 assert.equal(mapPropOccludesActor(boat,{x:4.5,y:6.1}),false);
 assert.equal(mapPropOccludesActor(boat,{x:6.7,y:5.5}),false,'a far piece cannot occlude across the near end of the gap');
 assert.equal(mapPropOccludesActor(boat,{x:8,y:3.8}),true);
 assert.equal(mapPropOccludesActor(boat,{x:8,y:3.8,lift:1,vaultId:'wreck'}),false);
});

test('houses retain rear silhouettes and tree canopies retain center depth',()=>{
 const house={id:'inn',kind:'house',x:4,y:4,width:3,height:2};
 for(const [point,hidden]of [[{x:5.5,y:6.5},false],[{x:7.5,y:4.5},false],[{x:5.5,y:3.5},true],[{x:3.5,y:5.5},true],[{x:3.5,y:6.5},false]])assert.equal(mapPropOccludesActor(house,point),hidden);
 const tree={id:'tree',kind:'tree',x:4,y:4,width:1,height:1,collision:{shape:'circle',radius:.24}};
 assert.equal(mapPropOccludesActor(tree,{x:4,y:4}),true);
 assert.equal(mapPropOccludesActor(tree,{x:5,y:5}),false);
});

test('low foliage covers a walker inside its planted footprint regardless of center depth',()=>{
 const wheat={id:'wheat',kind:'decoration',x:4,y:4,width:2,height:2,occlusion:{mode:'low-foliage'}};
 assert.equal(mapPropOccludesActor(wheat,{x:4.1,y:4.1}),true);
 assert.equal(mapPropOccludesActor(wheat,{x:5.9,y:5.9}),true);
 assert.equal(mapPropOccludesActor(wheat,{x:3.99,y:5}),false);
 assert.equal(mapPropOccludesActor(wheat,{x:5,y:6.01}),false);
});

test('crop cover stays behind the whole ox rig without suppressing solid foreground',()=>{
 const wheat={id:'wheat',kind:'decoration',x:4,y:4,width:2,height:2,occlusion:{mode:'low-foliage',lowerBodyFraction:.5}};
 const tree={id:'tree',kind:'tree',x:5,y:5,width:1,height:1};
 const team={id:'team',npc:{species:'ox'}},walker={id:'walker'};
 const map={width:12,height:12,tileSize:{width:64,height:32},actors:[team,walker],props:[wheat,tree]};
 const bounds={x:-100,y:60,width:200,height:200},index=new MapOcclusionIndex(map,map.props,bounds);
 const position={x:4.9,y:4.9};
 assert.equal(mapPropOccludesActor(wheat,{...team,...position}),false);
 const foreground=index.foreground({id:team.id,...position},bounds);
 assert.deepEqual(foreground.props,[tree]);
 assert.deepEqual(foreground.silhouetteProps,[tree]);
 assert.deepEqual(index.foreground({id:walker.id,...position},bounds).props,[wheat,tree]);
});

test('ground props always stay below walkers',()=>{
 const soil={id:'soil',kind:'decoration',x:4,y:4,width:1,height:1,occlusion:{mode:'ground'}};
 assert.equal(mapPropOccludesActor(soil,{x:4.1,y:4.1}),false);
 assert.equal(mapPropOccludesActor(soil,{x:3,y:3}),false);
});

test('raised terrace tops mask lower actors behind them but not actors in front or on top',()=>{
 const map={format:'posecraft-map',version:1,id:'terrace-depth',name:'Terrace depth',width:12,height:12,seed:1,tileSize:{width:72,height:36},terrain:Array(144).fill(0),terraces:[{id:'upper',x:5,y:5,width:2,height:2,heightOffset:3}],props:[],actors:[]},viewport={x:-500,y:-500,width:1000,height:1000};
 const tops=createCliffTopProps(map);assert.equal(tops.length,4);assert.equal(createCliffTopProps(map),tops,'derived masks are cached');
 const index=new MapOcclusionIndex(map,[],viewport),behind={id:'behind',x:2.5,y:2.5,speed:3},front={id:'front',x:8.5,y:8.5,speed:3},upper={id:'upper',x:5.5,y:5.5,speed:3};
 const hidden=index.foreground(behind,mapActorArtBounds(map,behind));assert.ok(hidden.props.some(prop=>prop.cliffTop));assert.ok(hidden.silhouetteProps.some(prop=>prop.cliffTop));
 assert.equal(index.foreground(front,mapActorArtBounds(map,front)).props.some(prop=>prop.cliffTop),false);
 assert.equal(index.foreground(upper,mapActorArtBounds(map,upper)).props.some(prop=>prop.cliffTop),false);
 const edges=cliffDrawProps(map),solid=new MapOcclusionIndex(map,edges,viewport);
 assert.equal(edges.filter(prop=>prop.cliffRim).length,4);
 const crossing={x:3.3,y:3.3},cover=solid.foreground(crossing,mapActorArtBounds(map,crossing)).props;
 assert.equal(cover.filter(prop=>prop.cliffTop).length,4);
 assert.ok(!cover.some(prop=>prop.cliffRim));
 const below={x:4,y:4},walls=solid.foreground(below,mapActorArtBounds(map,below)).props;
 assert.ok(walls.some(prop=>prop.cliffFace?.edge==='east'));
 assert.ok(walls.some(prop=>prop.cliffFace?.edge==='south'));
 assert.ok(!solid.foreground(front,mapActorArtBounds(map,front)).props.length);
});
