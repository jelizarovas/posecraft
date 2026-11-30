import {createWoodlandMap} from './woodland-map.js';
import {createGameExample} from './game-scene.js';
import {createHandoff} from './handoff.js';
import {addStudioLighting} from './light-and-shade.js';
import {createCatch} from './catch.js';
import {createBottle} from './bottle.js';
import {createLoveseat} from './loveseat.js';
import {createGym} from './gym.js';
import {createCampfire} from './campfire.js';
import {createWwwzardHomeScene as createWwzardIllustration} from './wwwzard-home.js';
import {createWwwzardStoriesScene} from './wwwzard-stories.js';
import {createWwwzardProjectsScene} from './wwwzard-projects.js';
import {createWwwzardContactScene} from './wwwzard-contact.js';
import {addSpatialRig,addOnaArmJoints} from '../src/character-rigs.js';
import {standingTarget} from '../src/recovery.js';
import ona from './characters/ona.json' with {type:'json'};
import rusty from './characters/rusty.json' with {type:'json'};
import dummy from './characters/dummy.json' with {type:'json'};
import {createWwzardCastPack,wwzardCastActor,wwzardCastFeatures} from './wwzard-cast.js';
const library=structuredClone({ona,rusty,dummy});
for(const id of ['ona','dummy']){addSpatialRig(library[id].packs[id],id,{studies:false});if(id==='ona')addOnaArmJoints(library[id].packs[id]);}
/** Gallery sections, in display order. Every catalog entry names one. */
export const demoGroups=[
 {id:'living',label:'Living illustrations',description:'Website-sized scenes played by @posecraft/runtime.'},
 {id:'littlelands',label:'Littlelands',description:'The explorable map, its editor and sprite puppets.'},
 {id:'interactive',label:'Interactive scenes',description:'Characters that share props, react and recover.'},
 {id:'studies',label:'Character studies',description:'Lighting, turns, depth and expression.'},
 {id:'physics',label:'Physics labs',description:'Simulated falls, floating and recovery.'},
 {id:'episodes',label:'Director episodes',description:'Shot-based sequences edited in Director.'},
];
export const demoCatalog=[
 {id:'wwwzard-stories',group:'living',title:'Wwwzard reads',category:'Portfolio stories',description:'A quiet reader follows the page, thinks, then turns to the next one.',features:['Page deformation','Reading and thought','Visitor response'],instruction:'Say hello, or watch him read. Open Studio to edit the book, poses, timing and behavior.',color:'#eee8f5',kind:'scene'},
 {id:'wwwzard-projects',group:'living',title:'Wwwzard at the workbench',category:'Portfolio projects',description:'Wwwzard drafts a plan and checks it against a small model.',features:['Pencil contact','Inspection','Quiet intervals'],instruction:'Say hello, or let him work. Open Studio to edit the model, drawing and character motion.',color:'#eee8f5',kind:'scene'},
 {id:'wwwzard-contact',group:'living',title:'A message for Wwwzard',category:'Portfolio contact',description:'Wwwzard waits, types with you and responds to the result of a message.',features:['Form activity','Immediate transitions','Submission reactions'],instruction:'Try the form activity buttons. They simulate signals without sending a message. Open Studio to edit each response.',color:'#eee8f5',kind:'scene'},
 {id:'wwzard-desk',group:'living',title:'Wwwzard at work',category:'Living website illustration',description:'A quiet wizard works at his computer, notices a visitor, responds and returns to the desk. His hat, posture and hands carry the acting.',features:['Authored acting clips','Editable behavior','Website export'],instruction:'Watch the quiet work and return. Use the visitor control to interrupt him, then return later to see how his response changes. Open in Studio to edit the rig, clips and behavior.',color:'#ddd1e5',kind:'scene'},
 {id:'littlelands-map',group:'littlelands',title:'Woodland map',category:'Map SDK: a seeded world',description:'Explore a generated woodland with painted terrain, varied trees and rocks. Walk to the chest and inn while only visible scenery is drawn.',features:['Viewport culling','Click to move','Painted assets'],instruction:'Tap a destination or object to walk; double-tap or Shift-click to run. After clicking the map, W A S D walk and Shift runs. Tap nearby for a short step or turn. Hold or Alt-click to face a point. Drag to explore; Recenter resumes following. Scroll or pinch to zoom. Save preserves the map and your progress. Open the standalone demo for the full-window town, or use Map editor to paint terrain and place props.',color:'#9baa74',kind:'map'},
 {id:'corner-shop',group:'interactive',title:'The corner shop',category:'Play a little scene',description:'Help Ona open the shop, greet Rusty, explore the yard and switch the light. Your choices interrupt and change the characters’ next actions.',features:['Playable quest','Character reactions','Cancellable sequences'],instruction:'Click the broken sign to fix it, the lamp to change the light, or Rusty to play. Continue Ona’s dialogue to finish opening the shop.',color:'#f1d9ac',kind:'scene'},
 {id:'a-little-handoff',group:'interactive',title:'A little handoff',category:'Reach, hold and pass',description:'Clover offers a small gift. Moss reaches for it, takes a closer look, then passes it back.',features:['Moving grip targets','Attached prop artwork','Contact fades'],instruction:'Watch the shared parcel change hands, or pause at an acting beat. Edit the gift attachments, grip windows and hand poses in Studio.',color:'#eee8dc',kind:'scene'},
 {id:'game-of-catch',group:'interactive',title:'A game of catch',category:'Catch, miss and retrieve',description:'Two friends throw a shared ball, anticipate its flight and recover missed catches.',features:['Shared prop ownership','Procedural interception','Autonomous retrieval'],instruction:'An endless passing game. Open Studio → Scene → Objects to change throw variation, reaction time and skill, or edit the ball and its grips.',color:'#dbe9df',kind:'scene'},
 {id:'ship-in-a-bottle',group:'interactive',title:'Ship in a bottle',category:'Water, buoyancy and wind',description:'Pick up a glass bottle. Water sloshes, the ship floats and rolls, and its sails respond to the wind.',features:['Contained water','Floating ship','Touch and phone motion'],instruction:'One finger lets the bottle hang and rotate; two fingers hold its angle. Shift-drag does the same with a mouse. Try Swirl water, change the wind, or enable phone motion and tilt or swing your phone.',color:'#b3cfc9',kind:'scene'},
 {id:'loveseat-stairs',group:'interactive',title:'One more flight',category:'Two movers, one loveseat',description:'Two dummies haul a loveseat up an endless staircase. When one arm needs a break, the other hands carry the load.',features:['Shared hand contacts','Planted steps','Strain & rest'],instruction:'Review a step, weight transfer or arm rest at quarter speed. Open in Studio to edit the supporting grips and synchronized clips.',color:'#e6d9ca',kind:'scene'},
 {id:'gym-routine',group:'interactive',title:'One more rep',category:'Effort, failure and recovery',description:'Every attempt changes Atlas’s fatigue and thirst. He varies his pace, struggles, rests and takes water breaks between stations.',features:['Action variations','Stat-driven outcomes','Water breaks'],instruction:'Try Tired or Thirsty to affect later attempts. Live workout keeps going; recorded routines let you review fixed animation beats. Edit the actions and stats in Studio.',color:'#d4dad8',kind:'scene'},
 {id:'campfire-night',group:'interactive',title:'Campfire night',category:'Four friends after dark',description:'Four friends gather around the fire, chat, drift off and notice shooting stars. Distractions can burn dinner; sometimes a friend shares a treat.',features:['Editable emitters','Shared reactions','Seeded live events'],instruction:'An endless live illustration. Click the fire to put it out, drag a treat, or tug a head or hand. Open Studio to edit states, branches and pointer responses.',color:'#172b3a',kind:'scene'},
 {id:'light-and-shade',group:'studies',title:'Light & shade',category:'Lighting study',description:'Material lighting relights each character’s own colors: a warm key, moonlight or a desk lamp, with cast shadows and a polished floor.',features:['Material lighting','Cast shadows','Floor reflections'],instruction:'Choose a look, turn the key light, or dim it to daylight colors. Jump to see the contact shadow soften. Open in Studio to edit the lights under Lighting → Authored material lighting.',color:'#e2d3c4',kind:'scene'},
 {id:'turn-and-pose',group:'studies',title:'Turn & pose',category:'2.5D character study',description:'Turn the head and body, reach in front or behind, and bring a knee toward the camera.',features:['Depth & overlap','Shape morphs','Keyable turns'],instruction:'Play an acting study, or pause with the sliders. Open in Studio to key Yaw, Pitch, Depth and Shape on a selected joint.',color:'#e5ddd2',kind:'scene'},
 {id:'shake-and-settle',group:'physics',title:'Shake & settle',category:'Phone motion & recovery',description:'Shake or turn your phone to tumble the cast. They get up and walk back to their marks.',features:['Phone sensors','Assisted get-up','Walk & return'],instruction:'Enable phone motion, or use Shake scene. Stop moving to let the cast recover. Select a character and tap the stage to walk somewhere.',color:'#d4e4df',kind:'scene'},
 {id:'www-after-hours',group:'episodes',title:'WWW after hours',category:'Short cartoon',description:'A late night at the studio. Wwwzard works late, Ona has an idea, and Rusty wants attention.',features:['3 characters','3 camera shots','Expression timing'],instruction:'Play the scene, or scrub through the camera cuts. Open it in Director to change the performance.',color:'#dce6ee',kind:'episode'},
 {id:'neon-rehearsal',group:'episodes',title:'Neon rehearsal',category:'Choreography',description:'Four performers, staggered actions and a moving camera on a neon stage.',features:['4 characters','2 sets','Staggered actions'],instruction:'A silent staging demo for a future music video. Try the different shots, then edit the timing in Director.',color:'#dfd0ed',kind:'episode'},
 {id:'rusty-in-the-park',group:'episodes',title:'Rusty in the park',category:'Character acting',description:'Ona waves hello. Rusty offers a paw, gets excited, then settles down in the park.',features:['2 characters','Reaction shots','Reusable actions'],instruction:'Watch the exchange through three shots. Every pose, expression and camera move can be edited.',color:'#d6e5cc',kind:'episode'},
 {id:'drop-lab',group:'physics',title:'The drop lab',category:'Interactive physics',description:'Compare a loose dummy with two protective rigs over real collision platforms.',features:['3 dummies','Joint limits','Prop contacts'],instruction:'Drop the dummies, toss them, or catch them. Left is loose; middle protects its head; right braces. Each rig has independent physics.',color:'#eedbc6',kind:'scene'},
 {id:'zero-gravity',group:'physics',title:'Zero gravity',category:'Interactive motion',description:'The whole cast floats in a shared frame. Move the stage and watch them react.',features:['3 characters','Floating rigs','Container motion'],instruction:'Drag the stage, or press Nudge cast. Each character reacts independently; avatars do not collide with each other.',color:'#d5deef',kind:'scene'},
 {id:'expression-ensemble',group:'studies',title:'The expression lineup',category:'Actions & expressions',description:'One direction, four different performances. Try the same expression across the cast.',features:['4 characters','14 expressions','Independent inputs'],instruction:'Choose everyone or one performer, then change expressions and actions. Try the optional interaction sounds.',color:'#f0e0d5',kind:'scene'}
];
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
export function createDemo(id){
 if(id==='wwwzard-stories')return createWwwzardStoriesScene();
 if(id==='wwwzard-projects')return createWwwzardProjectsScene();
 if(id==='wwwzard-contact')return createWwwzardContactScene();
 if(id==='wwzard-desk')return createWwzardIllustration();
 if(id==='littlelands-map')return createWoodlandMap({width:128,height:128,seed:2026});
 if(id==='corner-shop')return createGameExample();
 if(id==='a-little-handoff')return createHandoff();
 if(id==='game-of-catch')return createCatch();
 if(id==='ship-in-a-bottle')return createBottle();
 if(id==='loveseat-stairs')return createLoveseat();
 if(id==='gym-routine')return createGym();
 if(id==='campfire-night')return createCampfire();
 if(id==='light-and-shade'){
  const doc=createDemo('turn-and-pose');doc.id=id;doc.name='Light & shade';doc.props=[rect('wall',400,150,800,300,'#d8d0c9'),rect('floor',400,375,800,150,'#beb4aa')];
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
  return episode(id,'Neon rehearsal',{stage,backstage},[shot('ensemble','Find the rhythm','stage',moves,4),shot('spotlight','Into the spotlight','stage',{...moves,ona:cue('celebrate','excited',{placement:{x:[[0,360],[2,440],[4,360]],y:[[0,330],[1,300],[2,330],[3,300],[4,330]]}})},4,{...camera(),zoom:[[0,1],[2,1.15],[4,1]],rotation:[[0,-2],[2,2],[4,0]]}),shot('curtain-call','Backstage bow','backstage',{wwzard:cue('feel-wink','relieved'),ona:cue('bow','happy'),dummy:cue('nod','happy'),rusty:cue('wag','happy')},4)]);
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
export function findDemo(id){return demoCatalog.find(d=>d.id===id);}
