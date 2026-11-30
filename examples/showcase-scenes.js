import {addStudioLighting} from './light-and-shade.js';
import {addSpatialRig,addOnaArmJoints} from '../src/character-rigs.js';
import {standingTarget} from '../src/recovery.js';
import ona from './characters/ona.json' with {type:'json'};
import rusty from './characters/rusty.json' with {type:'json'};
import dummy from './characters/dummy.json' with {type:'json'};
import {createWwzardCastPack,wwzardCastActor,wwzardCastFeatures} from './wwzard-cast.js';
const library=structuredClone({ona,rusty,dummy});
for(const id of ['ona','dummy']){addSpatialRig(library[id].packs[id],id,{studies:false});if(id==='ona')addOnaArmJoints(library[id].packs[id]);}
const rect=(id,x,y,width,height,fill,solid=false,rotation=0)=>({id,name:id.replaceAll('-',' '),x,y,width,height,rotation,fill,collider:{enabled:solid,width,height,x:0,y:0,friction:.65,bounce:.15}});
function actor(type,id,x,y,scale,appearance={}){const source=library[type].actors[0];return {...structuredClone(source),id,name:id===type?type[0].toUpperCase()+type.slice(1):id.replaceAll('-',' '),transform:{x,y,scale,rotation:0},appearance:{...source.appearance,...appearance},inputs:{...source.inputs,emotion:'neutral'}};}
// The seated Wwwzard brings his desk unit and its depth-sorted artwork.
const pack=type=>type==='wwzard'?createWwzardCastPack():structuredClone(library[type].packs[type]);
function scene(id,name,actors,props){const seated=actors.some(a=>a.pack==='wwzard');return {schemaVersion:1,kind:'scene',id,name,revision:0,bounds:{width:800,height:450},requiredFeatures:[...new Set(['spatial-rig','scene-groups','scene-lighting',...(seated?wwzardCastFeatures:[])])],groups:[{id:'scenery',name:'Scenery',parent:null},{id:'cast',name:'Characters',parent:null}],packs:Object.fromEntries([...new Set(actors.map(a=>a.pack))].map(type=>[type,pack(type)])),actors:actors.map(a=>Object.assign(a,{group:'cast'})),props:props.map(p=>({...p,group:'scenery'})),lighting:{enabled:true,shading:'cel',type:'directional',receiver:'floor',angle:-130,elevation:40,intensity:.55,ambient:.8,color:'#fff3df',shadowColor:'#343448',floorY:410,wallY:360,floorShadow:id==='zero-gravity'?0:.12,wallShadow:0,reflection:0,softness:2,gloss:.16,celThickness:.28,celIntensity:.32}};}
// Wwwzard stays first so his depth-sorted desk parts keep the rear slots.
const cast=(floorY=400)=>[wwzardCastActor({x:160,floorY,width:200}),actor('ona','ona',360,330,1.15),actor('dummy','dummy',525,295,1.05),actor('rusty','rusty',690,350,1.7)];
const trio=()=>[actor('ona','ona',200,330,1.2),actor('dummy','dummy',410,295,1.1),actor('rusty','rusty',625,350,1.8)];
const camera=(x=400,y=225,zoom=1)=>({x:[[0,x]],y:[[0,y]],zoom:[[0,zoom]],rotation:[[0,0]]});
const cue=(clip,emotion='neutral',extra={})=>({clip,offset:0,speed:1,emotion,...extra});
const shot=(id,name,set,actors,duration=4,view=camera())=>({id,name,scene:set,duration,camera:view,actors});
const episode=(id,name,scenes,shots)=>({schemaVersion:1,kind:'episode',id,name,revision:0,fps:24,size:{width:1280,height:720},scenes,shots});
const parkProps=()=>[rect('sky',400,200,800,500,'#d8e9e5'),rect('grass',400,425,800,110,'#a8c38c'),rect('path',400,415,800,32,'#ded1ac'),rect('tree-trunk',110,230,26,280,'#9b795f'),rect('tree-crown',100,104,165,155,'#89ae83',false,8),rect('tree-leaves',137,114,112,108,'#a1be90',false,30),rect('bench-seat',605,331,225,15,'#ac8c68'),rect('bench-back',605,287,225,60,'#bf9e76'),rect('bench-leg-a',520,368,14,60,'#897662'),rect('bench-leg-b',690,368,14,60,'#897662')];
/** Studies, labs and episodes assembled from the shared character library. */
export function createLibraryDemo(id){
 if(id==='light-and-shade'){
  const doc=createLibraryDemo('turn-and-pose');doc.id=id;doc.name='Light & shade';doc.props=[rect('wall',400,150,800,300,'#d8d0c9'),rect('floor',400,375,800,150,'#beb4aa')];
  for(const a of doc.actors){a.transform.y=365-standingTarget(doc,a,doc.packs[a.pack],a.transform.x).box.bottom;a.inputs.action='glance';}
  return addStudioLighting(doc,'warm');
 }
 if(id==='turn-and-pose'){
  const doc=scene(id,'Turn & pose',[actor('ona','ona',250,285,1.8),actor('dummy','dummy',565,235,1.6)],[rect('backdrop',400,225,800,450,'#f1ece3'),rect('ground',400,395,800,110,'#dfd6c7')]);
  for(const a of doc.actors){doc.packs[a.pack]=structuredClone((a.pack==='ona'?ona:dummy).packs[a.pack]);addSpatialRig(doc.packs[a.pack],a.pack);if(a.pack==='ona')addOnaArmJoints(doc.packs[a.pack]);a.inputs={...a.inputs,action:'turnaround'};a.behavior={mode:'animated',autoFace:false};}doc.requiredFeatures=['spatial-rig'];return doc;
 }

 if(id==='shake-and-settle'){
  // Dummy keeps its original mark; walk and wall checks depend on that route.
  const actors=[actor('ona','ona',175,340,1.4),actor('rusty','rusty',410,350,1.9),actor('dummy','dummy',635,320,1.15)];
  const doc=scene(id,'Shake & settle',actors,[rect('wall',400,225,800,450,'#e3e9e4'),rect('window-a',210,110,190,120,'#abc6c9'),rect('window-b',590,110,190,120,'#abc6c9'),rect('floor',400,430,800,40,'#acb6a5',true),...actors.map((a,i)=>rect('mark-'+i,a.transform.x,406,90,5,'#867598'))]);
  doc.requiredFeatures=['assisted-recovery'];
  for(const a of actors){a.transform.y=standingTarget(doc,a,doc.packs[a.pack],a.transform.x).y;a.behavior={mode:'protective',autoRecover:true,strategy:'auto',resistance:.85,gravity:1,bounce:.2};}return doc;
 }
 if(id==='www-after-hours'){
  // Wwwzard works at his own desk unit; the room keeps its shelf and window.
  const office=scene('www-office','WWW studio',[wwzardCastActor({x:200,floorY:418,width:250}),actor('ona','ona',450,335,1.15),actor('rusty','rusty',650,355,1.8)],[rect('wall',400,200,800,500,'#d4dce5'),rect('floor',400,432,800,90,'#b5a8a6'),rect('window-frame',620,140,240,175,'#7c8aa2'),rect('night-sky',620,140,219,154,'#38415f'),rect('moon',675,103,32,32,'#eddfa4',false,15),rect('window-cross',620,140,8,154,'#7c8aa2'),rect('shelf',190,88,210,15,'#997e76'),rect('book-a',130,55,20,51,'#b891aa'),rect('book-b',158,61,23,40,'#c4b278'),rect('book-c',188,50,22,62,'#88a7a1')]);
  return episode(id,'WWW after hours',{office},[shot('late-night','A late night','office',{wwzard:cue('feel-focused','focused'),ona:cue('think','curious'),rusty:cue('sniff')},4),shot('an-idea','Ona has an idea','office',{wwzard:cue('greet','happy',{offset:.1}),ona:cue('celebrate','excited',{expressions:[[0,'curious'],[.7,'excited'],[3,'happy']]}),rusty:cue('tilt','curious')},4,camera(400,262,1.25)),shot('goodnight','Rusty gets the last word','office',{wwzard:cue('feel-relieved','relieved',{expressions:[[0,'surprised'],[1.1,'relieved']]}),ona:cue('wave','happy'),rusty:cue('bark','happy',{expressions:[[0,'surprised'],[1.2,'happy'],[3,'sleepy']]})},4,{...camera(590,290,1.5),zoom:[[0,1.5],[4,1,'smooth']],x:[[0,590],[4,400,'smooth']],y:[[0,290],[4,225,'smooth']]})]);
 }
 if(id==='neon-rehearsal'){
  const stage=scene('neon-stage','Neon stage',cast(),[rect('backdrop',400,200,800,500,'#27283f'),rect('platform',400,425,800,95,'#49405d'),rect('light-left',52,215,18,350,'#d5a5ed'),rect('light-right',748,215,18,350,'#97d8d1'),rect('light-top',400,49,650,10,'#b6a4e4'),rect('riser',400,377,700,12,'#b188c1'),...Array.from({length:5},(_,i)=>rect('equalizer-'+i,270+i*65,160-(i%3)*15,30,65+(i%3)*30,['#8276b5','#ca8bc9','#8cbabf'][i%3]))]);
  const backstage=scene('backstage','After the show',cast(),[rect('wall',400,200,800,500,'#d9c9cb'),rect('floor',400,428,800,95,'#ada0ae'),rect('mirror',400,160,260,170,'#e7e5df'),rect('rail',140,140,190,10,'#897c91'),rect('coat',100,217,55,130,'#856d9c'),rect('coat-two',181,205,50,105,'#9d7f81')]);
  const moves={wwzard:cue('celebrate','happy',{offset:.2}),ona:cue('dance','excited'),dummy:cue('dance','happy',{offset:.5}),rusty:cue('bounce','happy',{offset:.2})};
  return episode(id,'Neon rehearsal',{stage,backstage},[shot('ensemble','Find the rhythm','stage',moves,4),shot('spotlight','Into the spotlight','stage',{...moves,ona:cue('celebrate','excited',{placement:{x:[[0,360],[2,440],[4,360]],y:[[0,330],[1,300],[2,330],[3,300],[4,330]]}})},4,{...camera(),zoom:[[0,1],[2,1.15],[4,1]],rotation:[[0,-2],[2,2],[4,0]]}),shot('curtain-call','Backstage bow','backstage',{wwzard:cue('feel-wink','happy'),ona:cue('bow','happy'),dummy:cue('nod','happy'),rusty:cue('wag','happy')},4)]);
 }
 if(id==='rusty-in-the-park'){
  const park=scene('park','Afternoon park',[actor('ona','ona',310,330,1.25),actor('rusty','rusty',500,350,2)],parkProps());
  return episode(id,'Rusty in the park',{park},[shot('hello','A familiar face','park',{ona:cue('wave','happy'),rusty:cue('tilt','curious')},3),shot('a-paw','One paw, please','park',{ona:cue('reach','happy'),rusty:cue('paw','happy',{expressions:[[0,'curious'],[1.2,'happy']]})},4,camera(415,290,1.5)),shot('settle','Time to rest','park',{ona:cue('nod','relieved'),rusty:cue('sleep','sleepy')},4,{...camera(440,275,1.3),zoom:[[0,1.3],[4,1]]})]);
 }
 if(id==='drop-lab'){
  const actors=[actor('dummy','loose',160,175,.8,{shell:'#b7c5df'}),actor('dummy','protect',400,175,.8,{shell:'#d9ac9c'}),actor('dummy','brace',640,175,.8,{shell:'#b7caa0'})];
  // The lab's physical behavior is part of the scene, so exports and Studio load the physics runtime too.
  for(const a of actors)a.behavior={mode:a.id==='loose'?'ragdoll':'protective',strategy:a.id==='brace'?'brace':'protect',resistance:.75,gravity:1,autoRecover:true};
  return scene(id,'The drop lab',actors,[rect('backdrop',400,225,800,450,'#f1e8da'),rect('platform-a',160,370,180,26,'#c5b7a2',true),rect('platform-b',400,353,180,26,'#c5b7a2',true,-8),rect('platform-c',640,370,180,26,'#c5b7a2',true,8),rect('floor',400,443,800,14,'#a19a92',true)]);
 }
 if(id==='zero-gravity'){
  const actors=trio();for(const a of actors){a.transform.y-=75;a.behavior={mode:'floating',resistance:.12,gravity:0,bounce:.65};}
  return scene(id,'Zero gravity',actors,[rect('space',400,225,800,450,'#283c59'),rect('window-a',170,140,180,140,'#536f8c'),rect('window-b',405,140,180,140,'#536f8c'),rect('window-c',640,140,180,140,'#536f8c'),...Array.from({length:9},(_,i)=>rect('star-'+i,95+i*77,80+(i%3)*44,5,5,'#f3e7bf',false,45)),rect('deck',400,430,800,40,'#758496')]);
 }
 if(id==='expression-ensemble')return scene(id,'The expression lineup',cast(),[rect('wall',400,225,800,450,'#ede4db'),rect('band',400,200,800,120,'#dfd1c5'),rect('floor',400,425,800,75,'#b7c1ba'),...Array.from({length:4},(_,i)=>rect('mark-'+i,155+i*175,400,95,6,'#f5eedf'))]);
 throw new Error('Unknown demo.');
}
