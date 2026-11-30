import ona from './characters/ona.json' with {type:'json'};
import rusty from './characters/rusty.json' with {type:'json'};
import {standingTarget} from '../src/recovery.js';

const timed=(id,from,to,seconds)=>[
 {id,from,to,after:{min:seconds,max:seconds},when:{variable:'reducedMotion',op:'eq',value:false},weight:1},
 {id:`${id}-instant`,from,to,after:{min:0,max:0},when:{variable:'reducedMotion',op:'eq',value:true},weight:1},
];

/** Authored living-illustration scene for "The corner shop": quest, dialogue,
 * locomotion, gaze, direct target clicks and saveable progress live in the scene. */
export function createGameExample(){
 const scene=structuredClone(ona);
 scene.id='corner-shop';
 scene.name='The corner shop';
 scene.bounds={width:900,height:500};
 scene.presentation='live';
 scene.requiredFeatures=[...new Set([
  ...(scene.requiredFeatures||[]).filter(f=>f!=='rigid-body-physics'&&f!=='game-bindings'),
  'behavior-graphs',
  'scene-objects',
  'pointer-interactions',
  'target-interactions',
  'graph-anchors',
  'graph-gaze',
  'graph-locomotion',
  'graph-commands',
 ])];
 scene.packs.rusty=structuredClone(Object.values(rusty.packs)[0]);
 scene.actors=[
  {...scene.actors[0],id:'shopkeeper',name:'Ona',transform:{x:175,y:290,scale:1.35,rotation:0},inputs:{action:'idle',emotion:'neutral'}},
  {id:'friend',name:'Rusty',pack:'rusty',transform:{x:325,y:404,scale:1.15,rotation:0},inputs:{action:'idle',emotion:'neutral'}},
 ];
 const prop=(id,name,x,y,width,height,fill,solid=false)=>({
  id,name,x,y,width,height,rotation:0,fill,layer:'background',
  collider:{enabled:solid,width,height,x:0,y:0,friction:.5,bounce:0},
 });
 scene.props=[
  prop('ground','ground',450,470,900,60,'#b3c8a8',true),
  prop('shop','shop',660,275,270,330,'#f1d9ac'),
  prop('roof','roof',660,102,302,27,'#bc6751'),
  prop('shop-sign','Shop sign',660,155,240,50,'#fff0cc'),
  prop('door','door',700,355,64,170,'#6c7971'),
  prop('shop-lamp','Shop lamp',700,244,26,26,'#8a7e64'),
  prop('window','window',587,282,83,92,'#9fbbbb'),
  prop('window-ledge','window-ledge',587,335,104,12,'#ba9b74'),
 ];
 const actor=scene.actors[0];
 actor.transform.y=standingTarget(scene,actor,scene.packs[actor.pack],actor.transform.x).y;
 scene.objects=[
  {id:'shop-light',name:'Shop light',shape:'circle',x:700,y:244,radius:12,fill:'#ffe8a0',mass:0,enabled:false},
 ];
 scene.anchors={
  shop_front:{type:'prop',prop:'shop',offsetX:-185,offsetY:160},
  shop_sign:{type:'prop',prop:'shop-sign'},
  home:{type:'point',x:175,y:440},
  friend:{type:'joint',actor:'friend',joint:'root'},
 };
 scene.gaze=[
  {actor:'shopkeeper',joint:'head',maxAngle:20,omega:8},
 ];
 scene.locomotion=[
  {actor:'shopkeeper',mode:'ground-x',speed:82,clip:'walk'},
 ];
 scene.interactions=[
  {id:'click-sign',prop:'shop-sign',gesture:'click',response:'event',event:'repair',cooldown:0},
  {id:'click-lamp',prop:'shop-lamp',gesture:'click',response:'event',event:'toggle-light',cooldown:0},
  {id:'click-light',object:'shop-light',gesture:'click',response:'event',event:'toggle-light',cooldown:0},
  {id:'click-rusty',actor:'friend',gesture:'click',response:'event',event:'pet-rusty',resistance:0,cooldown:0},
 ];
 scene.behaviorGraph={
  seed:20261130,
  initial:'idle',
  variables:{
   repaired:false,
   opened:false,
   lightOn:false,
   lightTouched:false,
   busy:false,
   reducedMotion:false,
  },
  states:{
   idle:{actions:[]},
   stopped:{actions:[
    {type:'set',variable:'busy',value:false},
    {type:'cancelMotion',actor:'shopkeeper'},
    {type:'lookAt',actor:'shopkeeper',target:{type:'clear'}},
    {type:'input',actor:'shopkeeper',input:'action',value:'idle'},
    {type:'input',actor:'shopkeeper',input:'emotion',value:'neutral'},
    {type:'input',actor:'friend',input:'action',value:'idle'},
    {type:'input',actor:'friend',input:'emotion',value:'neutral'},
    {type:'say',id:'stopped-msg',actor:'shopkeeper',text:'Stopped. Choose another interaction.',awaitAck:false},
   ]},
   greet_both:{actions:[
    {type:'set',variable:'busy',value:true},
    {type:'cancelMotion',actor:'shopkeeper'},
    {type:'lookAt',actor:'shopkeeper',target:{type:'clear'}},
    {type:'input',actor:'shopkeeper',input:'action',value:'wave'},
    {type:'input',actor:'shopkeeper',input:'emotion',value:'happy'},
    {type:'input',actor:'friend',input:'action',value:'wag'},
    {type:'input',actor:'friend',input:'emotion',value:'happy'},
    {type:'say',id:'greet-msg',actor:'shopkeeper',text:'Ona and Rusty say hello.',awaitAck:false},
   ]},
   greet_ona:{actions:[
    {type:'event',event:'actor.action.completed',actor:'friend'},
    {type:'input',actor:'friend',input:'action',value:'idle'},
   ]},
   greet_done:{actions:[
    {type:'event',event:'actor.action.completed',actor:'shopkeeper'},
    {type:'input',actor:'shopkeeper',input:'action',value:'idle'},
    {type:'set',variable:'busy',value:false},
   ]},
   repair_walk:{actions:[
    {type:'set',variable:'busy',value:true},
    {type:'set',variable:'repaired',value:true},
    {type:'set',variable:'lightTouched',value:false},
    {type:'input',actor:'shopkeeper',input:'action',value:'idle'},
    {type:'input',actor:'shopkeeper',input:'emotion',value:'neutral'},
    {type:'input',actor:'friend',input:'action',value:'idle'},
    {type:'input',actor:'friend',input:'emotion',value:'neutral'},
    {type:'say',id:'repair-start',actor:'shopkeeper',text:'Ona is coming to inspect your repair.',awaitAck:false},
    {type:'moveTo',id:'repair-walk',actor:'shopkeeper',target:{type:'anchor',name:'shop_front'}},
    {type:'lookAt',id:'repair-look',actor:'shopkeeper',target:{type:'anchor',name:'shop_sign'},duration:.4},
   ]},
   repair_inspect:{actions:[
    {type:'input',actor:'shopkeeper',input:'action',value:'think'},
    {type:'lookAt',actor:'shopkeeper',target:{type:'anchor',name:'shop_sign'}},
   ]},
   repair_celebrate:{actions:[
    {type:'event',event:'actor.action.completed',actor:'shopkeeper'},
    {type:'input',actor:'shopkeeper',input:'action',value:'celebrate'},
    {type:'input',actor:'shopkeeper',input:'emotion',value:'happy'},
    {type:'lookAt',actor:'shopkeeper',target:{type:'clear'}},
   ]},
   repair_dialogue:{actions:[
    {type:'event',event:'actor.action.completed',actor:'shopkeeper'},
    {type:'input',actor:'shopkeeper',input:'action',value:'idle'},
    {type:'say',id:'repair-ask',actor:'shopkeeper',text:'You fixed it! Shall we open the shop?',awaitAck:true},
   ]},
   repair_open_react:{actions:[
    {type:'object',command:{type:'enable',object:'shop-light',enabled:true}},
    {type:'set',variable:'lightOn',value:true},
    {type:'input',actor:'friend',input:'action',value:'wag'},
    {type:'input',actor:'friend',input:'emotion',value:'happy'},
   ]},
   repair_open_done:{actions:[
    {type:'event',event:'actor.action.completed',actor:'friend'},
    {type:'set',variable:'opened',value:true},
    {type:'set',variable:'busy',value:false},
    {type:'input',actor:'friend',input:'action',value:'idle'},
    {type:'say',id:'repair-open',actor:'shopkeeper',text:'Shop open! Try the light, explore, or play with Rusty.',awaitAck:false},
   ]},
   explore_home:{actions:[
    {type:'set',variable:'busy',value:true},
    {type:'input',actor:'shopkeeper',input:'action',value:'idle'},
    {type:'input',actor:'shopkeeper',input:'emotion',value:'neutral'},
    {type:'input',actor:'friend',input:'action',value:'idle'},
    {type:'lookAt',actor:'shopkeeper',target:{type:'clear'}},
    {type:'say',id:'explore-start',actor:'shopkeeper',text:'Ona explores the yard, then returns to the shop.',awaitAck:false},
    {type:'moveTo',id:'explore-home',actor:'shopkeeper',target:{type:'home'}},
   ]},
   explore_wave:{actions:[
    {type:'lookAt',id:'explore-look',actor:'shopkeeper',target:{type:'actor',actor:'friend'},duration:1.2},
    {type:'input',actor:'shopkeeper',input:'action',value:'wave'},
    {type:'input',actor:'shopkeeper',input:'emotion',value:'happy'},
   ]},
   explore_shop:{actions:[
    {type:'event',event:'actor.action.completed',actor:'shopkeeper'},
    {type:'input',actor:'shopkeeper',input:'action',value:'idle'},
    {type:'input',actor:'shopkeeper',input:'emotion',value:'neutral'},
    {type:'lookAt',actor:'shopkeeper',target:{type:'clear'}},
    {type:'moveTo',id:'explore-shop',actor:'shopkeeper',target:{type:'anchor',name:'shop_front'}},
   ]},
   explore_bow:{actions:[
    {type:'input',actor:'shopkeeper',input:'action',value:'bow'},
   ]},
   explore_done:{actions:[
    {type:'event',event:'actor.action.completed',actor:'shopkeeper'},
    {type:'input',actor:'shopkeeper',input:'action',value:'idle'},
    {type:'set',variable:'busy',value:false},
   ]},
   pet_paw:{actions:[
    {type:'set',variable:'busy',value:true},
    {type:'cancelMotion',actor:'shopkeeper'},
    {type:'input',actor:'shopkeeper',input:'action',value:'idle'},
    {type:'input',actor:'shopkeeper',input:'emotion',value:'happy'},
    {type:'lookAt',id:'pet-look',actor:'shopkeeper',target:{type:'actor',actor:'friend'}},
    {type:'input',actor:'friend',input:'action',value:'paw'},
    {type:'input',actor:'friend',input:'emotion',value:'curious'},
    {type:'say',id:'pet-start',actor:'shopkeeper',text:'Rusty has something to show you.',awaitAck:false},
   ]},
   pet_bounce:{actions:[
    {type:'event',event:'actor.action.completed',actor:'friend'},
    {type:'input',actor:'friend',input:'action',value:'bounce'},
    {type:'input',actor:'friend',input:'emotion',value:'happy'},
   ]},
   pet_wag:{actions:[
    {type:'event',event:'actor.action.completed',actor:'friend'},
    {type:'input',actor:'friend',input:'action',value:'wag'},
    {type:'input',actor:'friend',input:'emotion',value:'happy'},
   ]},
   pet_done:{actions:[
    {type:'event',event:'actor.action.completed',actor:'friend'},
    {type:'input',actor:'friend',input:'action',value:'idle'},
    {type:'lookAt',actor:'shopkeeper',target:{type:'clear'}},
    {type:'set',variable:'busy',value:false},
   ]},
   light_on_react:{actions:[
    {type:'set',variable:'busy',value:true},
    {type:'set',variable:'lightOn',value:true},
    {type:'set',variable:'lightTouched',value:true},
    {type:'cancelMotion',actor:'shopkeeper'},
    {type:'lookAt',actor:'shopkeeper',target:{type:'clear'}},
    {type:'object',command:{type:'enable',object:'shop-light',enabled:true}},
    {type:'say',id:'light-on-msg',actor:'shopkeeper',text:'The shop light is back on.',awaitAck:false},
    {type:'input',actor:'shopkeeper',input:'action',value:'celebrate'},
    {type:'input',actor:'shopkeeper',input:'emotion',value:'happy'},
    {type:'input',actor:'friend',input:'action',value:'wag'},
    {type:'input',actor:'friend',input:'emotion',value:'happy'},
   ]},
   light_on_ona:{actions:[
    {type:'event',event:'actor.action.completed',actor:'friend'},
    {type:'input',actor:'friend',input:'action',value:'idle'},
   ]},
   light_off_react:{actions:[
    {type:'set',variable:'busy',value:true},
    {type:'set',variable:'lightOn',value:false},
    {type:'set',variable:'lightTouched',value:true},
    {type:'cancelMotion',actor:'shopkeeper'},
    {type:'lookAt',actor:'shopkeeper',target:{type:'clear'}},
    {type:'object',command:{type:'enable',object:'shop-light',enabled:false}},
    {type:'say',id:'light-off-msg',actor:'shopkeeper',text:'Who turned out the light?',awaitAck:false},
    {type:'input',actor:'shopkeeper',input:'action',value:'nod'},
    {type:'input',actor:'shopkeeper',input:'emotion',value:'surprised'},
    {type:'input',actor:'friend',input:'action',value:'bark'},
    {type:'input',actor:'friend',input:'emotion',value:'surprised'},
   ]},
   light_off_ona:{actions:[
    {type:'event',event:'actor.action.completed',actor:'friend'},
    {type:'input',actor:'friend',input:'action',value:'idle'},
   ]},
   light_done:{actions:[
    {type:'event',event:'actor.action.completed',actor:'shopkeeper'},
    {type:'input',actor:'shopkeeper',input:'action',value:'idle'},
    {type:'set',variable:'busy',value:false},
   ]},
  },
  edges:[
   {id:'start-cancel',from:'*',to:'stopped',event:'cancel',weight:1},
   {id:'start-greet',from:'*',to:'greet_both',event:'greet',weight:1},
   {id:'start-repair',from:'*',to:'repair_walk',event:'repair',weight:1},
   {id:'start-explore',from:'*',to:'explore_home',event:'explore',weight:1},
   {id:'start-pet',from:'*',to:'pet_paw',event:'pet-rusty',weight:1},
   {id:'start-light-on',from:'*',to:'light_on_react',event:'toggle-light',when:{variable:'lightOn',op:'eq',value:false},weight:1},
   {id:'start-light-off',from:'*',to:'light_off_react',event:'toggle-light',when:{variable:'lightOn',op:'eq',value:true},weight:1},

   ...timed('greet-friend-done','greet_both','greet_ona',.6),
   ...timed('greet-ona-done','greet_ona','greet_done',.6),

   {id:'repair-arrived',from:'repair_walk',to:'repair_inspect',event:'actor.arrived',match:{actor:'shopkeeper',id:'repair-walk'},weight:1},
   ...timed('repair-inspect-done','repair_inspect','repair_celebrate',3),
   ...timed('repair-celebrate-done','repair_celebrate','repair_dialogue',1.4),
   {id:'repair-acknowledged',from:'repair_dialogue',to:'repair_open_react',event:'speech.continued',match:{id:'repair-ask'},weight:1},
   ...timed('repair-friend-done','repair_open_react','repair_open_done',.6),

   {id:'explore-at-home',from:'explore_home',to:'explore_wave',event:'actor.arrived',match:{actor:'shopkeeper',id:'explore-home'},weight:1},
   ...timed('explore-wave-done','explore_wave','explore_shop',1.2),
   {id:'explore-at-shop',from:'explore_shop',to:'explore_bow',event:'actor.arrived',match:{actor:'shopkeeper',id:'explore-shop'},weight:1},
   ...timed('explore-bow-done','explore_bow','explore_done',2.5),

   ...timed('pet-paw-done','pet_paw','pet_bounce',1.8),
   ...timed('pet-bounce-done','pet_bounce','pet_wag',1.1),
   ...timed('pet-wag-done','pet_wag','pet_done',.6),

   ...timed('light-on-friend-done','light_on_react','light_on_ona',.6),
   ...timed('light-on-ona-done','light_on_ona','light_done',.8),
   ...timed('light-off-friend-done','light_off_react','light_off_ona',1.1),
   ...timed('light-off-ona-done','light_off_ona','light_done',.2),
  ],
 };
 return scene;
}
