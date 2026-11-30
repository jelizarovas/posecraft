import test from 'node:test';
import assert from 'node:assert/strict';
import {SceneController} from '../src/scene.js';
import {IllustrationController} from '../src/illustration.js';
import {BehaviorRuntime} from '../src/behaviors.js';
import {ActorBehaviorRuntime} from '../src/actor-behaviors.js';
import {BehaviorKernel} from '../src/behavior-kernel.js';
import {GazeRuntime} from '../src/gaze.js';
import {captureGameState,restoreGameState,validateGameState} from '../src/game-state.js';
import {captureIllustrationState,restoreIllustrationState} from '../src/illustration-checkpoint.js';
import {validateDocument} from '../src/schema.js';
import {validateKernelDocument} from '../src/kernel-validation.js';
import * as lite from '../src/kernel-checks-lite.js';
import {requiredKernelFeatures} from '../studio/kernel-features.js';
import {createCampfire} from '../examples/campfire.js';

const providers={behaviorFactory:BehaviorRuntime,actorBehaviorFactory:ActorBehaviorRuntime,kernelFactory:BehaviorKernel,gazeFactory:GazeRuntime,gameState:{capture:captureGameState,restore:restoreGameState}};
const joint=(id,parent,x,y,min=-180,max=180)=>({id,parent,x,y,rotation:0,min,max,length:20});
const rig=()=>({joints:[joint('root',null,0,0),joint('head','root',0,-40,-60,60)],parts:[{id:'body',joint:'root',d:'M0 0L0 -40',fill:'none',stroke:'#000000'}],inputs:{mood:{type:'number',default:0,min:0,max:10}},clips:{idle:{duration:2,loop:true,tracks:{}}},initial:'idle',states:{idle:{clip:'idle',transitions:[]}}});
const scene=(extra={})=>({schemaVersion:1,kind:'scene',id:'timers',name:'Timers',revision:0,bounds:{width:600,height:400},packs:{rig:rig()},actors:['a','b','c'].map((id,i)=>({id,name:id,pack:'rig',transform:{x:100+i*150,y:300,rotation:0,scale:1},appearance:{}})),...extra,requiredFeatures:['behavior-graphs',...(extra.requiredFeatures||[])]});
const graph=(extra={})=>({seed:7,variables:{n:0},initial:'idle',states:{idle:{actions:[]}},edges:[],handlers:[],...extra});
const errors=d=>validateDocument(d).errors.map(e=>e.path+': '+e.message).join('\n');
const step=(c,seconds,dt=1/60)=>{for(let t=0;t<seconds-1e-9;t+=dt)c.step(dt);return c.frame();};
const both=(d,options={})=>[new SceneController(d,options),new IllustrationController(d,{...providers,...options})];

const timerScene=()=>scene({requiredFeatures:['graph-timers'],behaviorGraph:graph({handlers:[
 {event:'arm',actions:[{type:'timer',id:'tick',event:'ring',after:{min:1,max:1}}]},
 {event:'keep',actions:[{type:'timer',id:'tick',event:'ring',after:{min:5,max:5},keep:true}]},
 {event:'stop',actions:[{type:'cancelTimer',id:'tick'}]},
 {event:'ring',actions:[{type:'add',variable:'n',value:1}]}]})});

test('timers and handler conditions are validated with declared capabilities',()=>{
 assert.equal(errors(timerScene()),'');
 const cases=[
  [scene({behaviorGraph:graph({handlers:[{event:'go',actions:[{type:'timer',id:'t',event:'x',after:{min:1,max:1}}]}]})}),/graph-timers/],
  [scene({requiredFeatures:['graph-timers'],behaviorGraph:graph({handlers:[{event:'go',actions:[{type:'timer',id:'t',event:'x',after:{min:2,max:1}}]}]})}),/Invalid timer action/],
  [scene({requiredFeatures:['graph-timers'],behaviorGraph:graph({handlers:[{event:'go',actions:[{type:'timer',id:'9t',event:'x',after:{min:1,max:1}}]}]})}),/Invalid timer action/],
  [scene({requiredFeatures:['graph-timers'],behaviorGraph:graph({handlers:[{event:'go',actions:[{type:'cancelTimer',id:'never-started'}]}]})}),/Invalid cancelTimer action/],
  [scene({behaviorGraph:graph({handlers:[{event:'go',when:{variable:'n',op:'eq',value:0},actions:[]}]})}),/graph-conditions/],
  [scene({requiredFeatures:['graph-conditions'],behaviorGraph:graph({handlers:[{event:'go',when:{variable:'missing',op:'eq',value:0},actions:[]}]})}),/Handler conditions/],
  [scene({requiredFeatures:['graph-conditions'],behaviorGraph:graph({handlers:[{event:'go',when:{variable:'n',op:'gt',value:true},actions:[]}]})}),/Handler conditions/],
  [scene({requiredFeatures:['graph-conditions'],behaviorGraph:graph({handlers:[{event:'go',when:Array.from({length:5},()=>({variable:'n',op:'eq',value:0})),actions:[]}]})}),/Handler conditions/],
  // Role conditions belong to the scene graph.
  [scene({requiredFeatures:['graph-conditions','graph-roles','actor-behaviors'],behaviorGraph:graph({roles:{lead:{}}}),actorBehaviors:[{id:'ga',actor:'a',graph:graph({handlers:[{event:'go',when:{role:'lead',op:'eq',value:'$actor'},actions:[]}]})}]}),/Handler conditions/],
  [scene({requiredFeatures:['graph-broadcast','actor-behaviors'],behaviorGraph:graph({handlers:[{event:'go',actions:[{type:'broadcast',event:'x',target:'all',where:{variable:'n',op:'gt',value:true}}]}]}),actorBehaviors:[{id:'ga',actor:'a',graph:graph()}]}),/Invalid broadcast action/]];
 for(const [d,pattern] of cases)assert.match(errors(d),pattern);
 // Two handlers on one event are distinct when their conditions differ.
 const split=scene({requiredFeatures:['graph-conditions'],behaviorGraph:graph({handlers:[{event:'go',when:{variable:'n',op:'eq',value:0},actions:[]},{event:'go',when:{variable:'n',op:'neq',value:0},actions:[]}]})});assert.equal(errors(split),'');
 // Lite package checks flag the capability; Studio derives it.
 const flagged=[];lite.kernelGraphCheck({requiredFeatures:[]},split.behaviorGraph,(ok,path,message)=>{if(!ok)flagged.push(message);});assert.match(flagged.join(),/graph-conditions/);
 assert.match(lite.kernelActionError({requiredFeatures:[]},{type:'timer'}),/graph-timers/);
 assert.deepEqual([...requiredKernelFeatures(timerScene())].sort(),['graph-timers']);assert.deepEqual([...requiredKernelFeatures(split)],['graph-conditions']);
 const roundTrip=JSON.parse(JSON.stringify(timerScene()));assert.equal(errors(roundTrip),'');const errs=[];validateKernelDocument(roundTrip,(ok,p,m)=>{if(!ok)errs.push(m);});assert.deepEqual(errs,[]);
});

test('a named timer fires once after its seeded delay, restarts, keeps or cancels, and is identical on both controllers',()=>{
 for(const c of both(timerScene())){try{
  const n=()=>(c.graph||c.behaviors).variables.n;
  c.dispatch('arm');step(c,.9);assert.equal(n(),0);step(c,.2);assert.equal(n(),1,'fires after one second');step(c,2);assert.equal(n(),1,'fires once');
  c.dispatch('arm');step(c,.6);c.dispatch('arm');step(c,.6);assert.equal(n(),1,'setting it again restarts the delay');step(c,.5);assert.equal(n(),2);
  c.dispatch('arm');step(c,.5);c.dispatch('keep');step(c,.6);assert.equal(n(),3,'keep leaves the pending timer running');
  c.dispatch('arm');step(c,.5);c.dispatch('stop');step(c,1);assert.equal(n(),3,'cancelled');
  c.dispatch('keep');step(c,4.9);assert.equal(n(),3);step(c,.2);assert.equal(n(),4,'keep starts a timer that is not pending');
 }finally{c.dispose();}}
});

test('timers wait while reduced motion stops the clock, survive checkpoints and semantic saves, and are bounded',()=>{
 const reduced=new SceneController(timerScene(),{reducedMotion:true});try{reduced.dispatch('arm');step(reduced,3);assert.equal(reduced.graph.variables.n,0,'no running clock');reduced.reducedMotion=false;step(reduced,1.1);assert.equal(reduced.graph.variables.n,1,'resumes with motion');}finally{reduced.dispose();}
 const a=new SceneController(timerScene());try{a.dispatch('arm');step(a,.4);
  const saved=captureGameState(a);assert.equal(saved.behavior.timers.length,1);assert.ok(Math.abs(saved.behavior.timers[0].remaining-.6)<.02);validateGameState(a.document,saved);
  const bad=structuredClone(saved);bad.behavior.timers.push({...bad.behavior.timers[0]});assert.throws(()=>validateGameState(a.document,bad),/timers/);
  const b=new SceneController(timerScene());restoreGameState(b,saved);step(b,.5);assert.equal(b.graph.variables.n,0);step(b,.2);assert.equal(b.graph.variables.n,1,'a restored timer keeps its remaining time');b.dispose();
  const checkpoint=captureIllustrationState(a),c=new SceneController(timerScene());restoreIllustrationState(c,checkpoint);step(a,.7);step(c,.7);assert.deepEqual(c.graph.timers,a.graph.timers);assert.equal(c.graph.variables.n,a.graph.variables.n);c.dispose();
 }finally{a.dispose();}
 const many=scene({requiredFeatures:['graph-timers'],behaviorGraph:graph({handlers:[{event:'go',actions:Array.from({length:16},(_,i)=>({type:'timer',id:'t'+i,event:'x',after:{min:9,max:9}}))},{event:'more',actions:[{type:'timer',id:'extra',event:'x',after:{min:9,max:9}}]}]})});
 const c=new SceneController(many),seen=[];c.subscribe(e=>seen.push(e));try{c.dispatch('go');c.dispatch('more');assert.equal(c.graph.timers.length,16);assert.ok(seen.some(e=>e.type==='actor.command.failed'&&e.reason==='queue-full'));}finally{c.dispose();}
});

test('actor-graph timers carry the owner, handler conditions filter, and broadcast recipients meet where conditions',()=>{
 const d=scene({requiredFeatures:['graph-timers','graph-conditions','graph-broadcast','actor-behaviors'],behaviorGraph:graph({handlers:[{event:'call',actions:[{type:'broadcast',event:'hey',target:'all',where:{variable:'ready',op:'eq',value:true},delay:{min:.5,max:.5},stagger:{min:.25,max:.25}}]}]}),
  actorBehaviors:['a','b','c'].map((actor,i)=>({id:'g-'+actor,actor,graph:{seed:3+i,variables:{ready:actor!=='b',heard:0,rang:0},initial:'idle',states:{idle:{actions:[]}},edges:[],handlers:[
   {event:'hey',when:{variable:'heard',op:'lt',value:1},actions:[{type:'add',variable:'heard',value:1},{type:'timer',id:'later',event:'ring',after:{min:1,max:1}}]},
   {event:'ring',actions:[{type:'add',variable:'rang',value:1}]}]}}))});
 assert.equal(errors(d),'');
 for(const c of both(d)){try{
  const v=(actor,name)=>c.actorBehaviors.scopes.find(s=>s.spec.actor===actor).runtime.variables[name];
  c.dispatch('call');step(c,.55);assert.deepEqual(['a','b','c'].map(id=>v(id,'heard')),[1,0,0],'the first ready recipient hears after the delay; b is never addressed');
  step(c,.3);assert.deepEqual(['a','b','c'].map(id=>v(id,'heard')),[1,0,1],'the next ready recipient after one stagger');
  c.dispatch('call');step(c,1);assert.deepEqual(['a','b','c'].map(id=>v(id,'heard')),[1,0,1],'the handler condition filters repeats');
  step(c,.5);assert.deepEqual(['a','b','c'].map(id=>v(id,'rang')),[1,0,1],'each actor timer fires into its own graph');
 }finally{c.dispose();}}
 // Reduced motion has no running clock: a staggered cascade arrives at once.
 const r=new SceneController(d,{reducedMotion:true});try{r.dispatch('call');assert.deepEqual(['a','b','c'].map(id=>r.actorBehaviors.scopes.find(s=>s.spec.actor===id).runtime.variables.heard),[1,0,1]);}finally{r.dispose();}
});

test('spatial gaze turns the face toward the target whether the body faces the camera or away, and raises it toward targets above',()=>{
 const d=createCampfire(),c=new SceneController(d);
 try{
  const forward=(id,x,y)=>c.kernel.gaze.goal(id,c.kernel.probe(),{type:'point',x,y},1);step(c,.1);
  for(const id of ['camper-0','camper-2']){const a=d.actors.find(v=>v.id===id),yaw=d.packs[a.pack].clips.campfire.tracks['root.yaw'][0][1],facing=Math.cos(yaw*Math.PI/180)>0?1:-1;
   const right=forward(id,a.transform.x+300,a.transform.y-40);assert.ok(right[1]*facing>5,`${id}: a target to the right turns the face right (yaw ${right[1].toFixed(1)}, facing ${facing})`);
   const up=forward(id,a.transform.x,a.transform.y-400);assert.ok(up[2]>5,`${id}: a target above raises the face (pitch ${up[2].toFixed(1)})`);}
 }finally{c.dispose();}
});

test('restored timers and deliveries keep (due, serial) order, and a frozen clock flushes an actor graph\'s pending deliveries',()=>{
 const d=scene({requiredFeatures:['graph-timers'],behaviorGraph:graph({handlers:[{event:'go',actions:[{type:'timer',id:'late',event:'x',after:{min:2,max:2}},{type:'timer',id:'early',event:'x',after:{min:1,max:1}}]}]})});
 const a=new SceneController(d);try{a.dispatch('go');const saved=captureGameState(a);assert.deepEqual(saved.behavior.timers.map(t=>t.id),['early','late']);saved.behavior.timers.reverse();
  const b=new SceneController(d);try{restoreGameState(b,saved);assert.deepEqual(b.graph.timers.map(t=>t.id),['early','late'],'restore sorts by due time');}finally{b.dispose();}}finally{a.dispose();}
 // An actor graph's own broadcast is pending when the clock freezes (reduced motion after a checkpoint restore).
 const s=scene({requiredFeatures:['graph-broadcast','actor-behaviors'],behaviorGraph:graph(),actorBehaviors:['a','b'].map((actor,i)=>({id:'g-'+actor,actor,graph:{seed:5+i,variables:{heard:0},initial:'idle',states:{idle:{actions:[]}},edges:[],handlers:[
  {event:'shout',actions:[{type:'broadcast',event:'hey',target:'others',delay:{min:.5,max:.5}}]},{event:'hey',actions:[{type:'add',variable:'heard',value:1}]}]}}))});
 assert.equal(errors(s),'');
 const live=new SceneController(s);try{live.dispatch('shout',{actor:'a'});const scope=live.actorBehaviors.scopes.find(v=>v.spec.actor==='a');assert.equal(scope.runtime.deliveries.length,1);const checkpoint=captureIllustrationState(live);
  const frozen=new SceneController(s,{reducedMotion:true});try{restoreIllustrationState(frozen,checkpoint);frozen.step(.05);assert.equal(frozen.actorBehaviors.scopes.find(v=>v.spec.actor==='b').runtime.variables.heard,1,'delivered with no running clock');}finally{frozen.dispose();}
 }finally{live.dispose();}
});
