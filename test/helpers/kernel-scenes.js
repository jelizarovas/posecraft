// Shared fixtures for the graph-kernel tests.
import assert from 'node:assert/strict';
import {SceneController} from '../../src/scene.js';
import {IllustrationController} from '../../src/illustration.js';
import {BehaviorRuntime} from '../../src/behaviors.js';
import {ActorBehaviorRuntime} from '../../src/actor-behaviors.js';
import {ScenePointerInteraction} from '../../src/pointer-interactions.js';
import {applyContacts} from '../../src/contacts.js';
import {BehaviorKernel} from '../../src/behavior-kernel.js';
import {GazeRuntime} from '../../src/gaze.js';
import {LocomotionRuntime} from '../../src/locomotion.js';
import {captureGameState,restoreGameState,validateGameState} from '../../src/game-state.js';
import {captureIllustrationState,restoreIllustrationState} from '../../src/illustration-checkpoint.js';
import {validateDocument} from '../../src/schema.js';
import {validateKernelDocument} from '../../src/kernel-validation.js';
import * as lite from '../../src/kernel-checks-lite.js';
import {createRuntimeEmbed,inspectSceneFeatures} from '../../src/scene-export.js';
import {supportsIllustration} from '../../packages/runtime/src/index.js';

const providers={behaviorFactory:BehaviorRuntime,actorBehaviorFactory:ActorBehaviorRuntime,pointerFactory:ScenePointerInteraction,contactSolver:applyContacts,kernelFactory:BehaviorKernel,gazeFactory:GazeRuntime,locomotionFactory:LocomotionRuntime,gameState:{capture:captureGameState,restore:restoreGameState}};
const joint=(id,parent,x,y,min=-180,max=180)=>({id,parent,x,y,rotation:0,min,max,length:20});
const rig=()=>({joints:[joint('root',null,0,0),joint('upper','root',0,-20),joint('lower','upper',20,0),joint('end','lower',20,0),joint('head','root',0,-40,-60,60)],parts:[{id:'body',joint:'root',d:'M0 0L0 -40',fill:'none',stroke:'#000000'}],inputs:{},clips:{idle:{duration:2,loop:true,tracks:{}},walk:{duration:1,loop:true,tracks:{'upper.rotation':[[0,-10],[.5,10],[1,-10]]}}},initial:'idle',states:{idle:{clip:'idle',transitions:[]}}});
const graph=(extra={})=>({seed:7,variables:{},initial:'idle',states:{idle:{actions:[]}},edges:[],handlers:[],...extra});
const actorGraphs=(ids=['a','b','c'])=>ids.map((actor,i)=>({id:'g-'+actor,actor,graph:{seed:5+i,variables:{ready:actor!=='b',heard:0},initial:'idle',states:{idle:{actions:[]}},edges:[],handlers:[{event:'call',actions:[{type:'add',variable:'heard',value:1}]}]}}));
function scene(extra={}){return {schemaVersion:1,kind:'scene',id:'kernel-test',name:'Kernel',revision:0,bounds:{width:600,height:400},packs:{rig:rig()},actors:['a','b','c'].map((id,i)=>({id,name:id.toUpperCase(),pack:'rig',transform:{x:100+i*150,y:300,rotation:0,scale:1},appearance:{}})),...extra,requiredFeatures:['behavior-graphs',...(extra.requiredFeatures||[])]};}
const errors=d=>validateDocument(d).errors.map(e=>e.path+': '+e.message).join('\n');
const listen=c=>{const list=[];c.subscribe(e=>list.push(e));return list;};
const step=(c,seconds,dt=1/60)=>{for(let t=0;t<seconds-1e-9;t+=dt)c.step(dt);return c.frame();};
const both=(d,options={})=>[new SceneController(d,options),new IllustrationController(d,{...providers,...options})];
const pose=(c,actor)=>c.frame().actors.find(a=>a.id===actor).pose;
const near=(a,b,e=1e-6)=>assert.ok(Math.abs(a-b)<=e,`${a} differs from ${b}`);

const reservationScene=()=>scene({requiredFeatures:['graph-roles','graph-commands','graph-broadcast','actor-behaviors'],actorBehaviors:actorGraphs().map(s=>({...s,sensors:[{variable:'leading',source:'role.leader'}],graph:{...s.graph,variables:{...s.graph.variables,leading:false}}})),behaviorGraph:graph({roles:{leader:{candidates:['a','b','c']},helper:{},extra:{}},
 states:{idle:{actions:[]},picked:{actions:[]},failed:{actions:[]},aLeads:{actions:[]}},
 handlers:[{event:'pick',actions:[{type:'reserve',id:'duo',roles:['leader','helper'],where:{variable:'ready',op:'eq',value:true}}]},{event:'free',actions:[{type:'release',id:'duo'}]},{event:'speak',actions:[{type:'say',id:'line',actor:'$role.leader',text:'Over here.'}]},{event:'shout',actions:[{type:'broadcast',event:'call',target:'others',delay:{min:.1,max:.3},stagger:{min:.05,max:.05}}]},{event:'shout-all',actions:[{type:'broadcast',event:'call',target:'all',delay:{min:5,max:5}}]},{event:'one',actions:[{type:'broadcast',event:'call',target:'one',assignRole:'helper'}]}],
 edges:[{id:'ok',from:'idle',to:'picked',event:'reservation.succeeded',weight:1},{id:'no',from:'*',to:'failed',event:'reservation.failed',weight:1},{id:'lead',from:'picked',to:'aLeads',event:'check',when:{role:'leader',op:'eq',value:'a'},weight:1},{id:'reset',from:'*',to:'idle',event:'reset',weight:1}]})});

const gazeScene=(extra={})=>scene({requiredFeatures:['graph-gaze','graph-commands'],gaze:[{actor:'a',joint:'head',maxAngle:30,omega:10}],behaviorGraph:graph({states:{idle:{actions:[]},seen:{actions:[]}},handlers:[{event:'look',actions:[{type:'lookAt',id:'up',actor:'a',target:{type:'point',x:200,y:160},duration:1}]},{event:'hold',actions:[{type:'lookAt',actor:'a',target:{type:'actor',actor:'c'}}]},{event:'clear',actions:[{type:'lookAt',actor:'a',target:{type:'clear'}}]}],edges:[{id:'seen',from:'idle',to:'seen',event:'actor.look.completed',match:{actor:'a',id:'up'},weight:1}]}),...extra});

const walkScene=()=>scene({requiredFeatures:['graph-locomotion','graph-commands','graph-anchors'],anchors:{stage:{type:'point',x:520,y:300}},
 locomotion:[{actor:'a',mode:'planar',speed:200,clip:'walk',avoid:{x:250,y:300,radius:30},clearance:5},{actor:'b',mode:'ground-x',speed:100,avoid:{x:400,y:300,radius:20}},{actor:'c',mode:'arc',speed:150,avoid:{x:400,y:250,radius:60}}],
 behaviorGraph:graph({states:{idle:{actions:[]},there:{actions:[]}},handlers:[
  {event:'walk-a',actions:[{type:'moveTo',id:'cross',actor:'a',target:{type:'point',x:400,y:300}}]},
  {event:'walk-b',actions:[{type:'moveTo',id:'blocked',actor:'b',target:{type:'point',x:500,y:300}}]},
  {event:'late-b',actions:[{type:'moveTo',id:'late',actor:'b',target:{type:'point',x:300,y:300},timeout:.1}]},
  {event:'arc-c',actions:[{type:'moveTo',id:'arc',actor:'c',target:{type:'point',x:472,y:250}}]},
  {event:'follow',actions:[{type:'moveTo',id:'follow',actor:'a',target:{type:'actor',actor:'b',standOff:40,side:'left'}},{type:'moveTo',actor:'b',target:{type:'point',x:200,y:300}}]},
  {event:'stage',actions:[{type:'moveTo',id:'stage',actor:'a',target:{type:'anchor',name:'stage'}}]},
  {event:'stop',actions:[{type:'cancelMotion',actor:'a'}]},{event:'home',actions:[{type:'moveTo',id:'home',actor:'a',target:{type:'home'}}]}],
  edges:[{id:'arrived',from:'idle',to:'there',event:'actor.arrived',match:{id:'cross'},weight:1}]})});

const contactScene=()=>scene({requiredFeatures:['graph-contacts','graph-commands','graph-roles','contact-targets'],contacts:[{id:'reach',name:'Reach',enabled:false,actor:'$role.leader',chain:{upper:'upper',lower:'lower',end:'end'},target:{type:'point',x:130,y:270},bend:1,weight:1,start:0,end:180,gate:'graph',threshold:3,fadeIn:.2,fadeOut:.2,timeout:1}],
 behaviorGraph:graph({roles:{leader:{candidates:['a','b'],initial:'a'}},states:{idle:{actions:[]},held:{actions:[]}},handlers:[{event:'reach',actions:[{type:'contact',id:'r1',contact:'reach',enabled:true}]},{event:'far',actions:[{type:'contact',id:'r2',contact:'reach',enabled:true,target:{type:'point',x:300,y:60}}]},{event:'let-go',actions:[{type:'contact',contact:'reach',enabled:false}]}],
  edges:[{id:'held',from:'idle',to:'held',event:'contact.satisfied',match:{contact:'reach',id:'r1'},weight:1}]})});

export {providers,joint,rig,graph,actorGraphs,scene,errors,listen,step,both,pose,near,reservationScene,gazeScene,walkScene,contactScene};
