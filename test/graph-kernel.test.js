import test from 'node:test';
import assert from 'node:assert/strict';
import {SceneController} from '../src/scene.js';
import {IllustrationController} from '../src/illustration.js';
import {BehaviorRuntime} from '../src/behaviors.js';
import {ActorBehaviorRuntime} from '../src/actor-behaviors.js';
import {ScenePointerInteraction} from '../src/pointer-interactions.js';
import {applyContacts} from '../src/contacts.js';
import {BehaviorKernel} from '../src/behavior-kernel.js';
import {GazeRuntime} from '../src/gaze.js';
import {LocomotionRuntime} from '../src/locomotion.js';
import {captureGameState,restoreGameState,validateGameState} from '../src/game-state.js';
import {captureIllustrationState,restoreIllustrationState} from '../src/illustration-checkpoint.js';
import {validateDocument} from '../src/schema.js';
import {validateKernelDocument} from '../src/kernel-validation.js';
import * as lite from '../src/kernel-checks-lite.js';
import {createRuntimeEmbed,inspectSceneFeatures} from '../src/scene-export.js';
import {supportsIllustration} from '../packages/runtime/src/index.js';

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

test('kernel constructs are validated with bounded parameters, references and declared capabilities',()=>{
 const roles={leader:{candidates:['a','c']},helper:{}};
 const cases=[
  [{behaviorGraph:graph({roles})},'Declare graph-roles'],
  [{requiredFeatures:['graph-roles'],behaviorGraph:graph({roles:{leader:{candidates:['zed']}}})},'behaviorGraph.roles.leader'],
  [{requiredFeatures:['graph-roles'],behaviorGraph:graph({roles,handlers:[{event:'go',actions:[{type:'reserve',id:'r',roles:['leader','leader']}]}]})},'Invalid reserve action'],
  [{requiredFeatures:['graph-roles'],behaviorGraph:graph({roles,handlers:[{event:'go',actions:[{type:'role',role:'leader',actor:'b'}]}]})},'Invalid role action'],
  [{requiredFeatures:['graph-roles'],behaviorGraph:graph({roles,handlers:[{event:'go',actions:[{type:'release',id:'nope'}]}]})},'Invalid release action'],
  [{requiredFeatures:['graph-broadcast','actor-behaviors'],actorBehaviors:actorGraphs(),behaviorGraph:graph({handlers:[{event:'go',actions:[{type:'broadcast',event:'call',target:'all',delay:{min:0,max:61}}]}]})},'Invalid broadcast action'],
  [{requiredFeatures:['graph-broadcast','graph-roles','actor-behaviors'],actorBehaviors:actorGraphs(),behaviorGraph:graph({roles,handlers:[{event:'go',actions:[{type:'broadcast',event:'call',target:'all',assignRole:'leader'}]}]})},'Invalid broadcast action'],
  [{requiredFeatures:['graph-gaze'],gaze:[{actor:'a',joint:'head'}],behaviorGraph:graph({handlers:[{event:'go',actions:[{type:'lookAt',actor:'b',target:{type:'point',x:0,y:0}}]}]})},'Invalid lookAt action'],
  [{requiredFeatures:['graph-gaze'],gaze:[{actor:'a',joint:'head',maxYaw:20}]},'yaw and pitch need a spatial rig'],
  [{requiredFeatures:['graph-gaze'],gaze:[{actor:'a',joint:'head',omega:100}]},'bounded limits'],
  [{requiredFeatures:['graph-locomotion'],locomotion:[{actor:'a',mode:'arc',speed:100}]},'arc mode needs an avoid circle'],
  [{requiredFeatures:['graph-locomotion'],locomotion:[{actor:'a',mode:'planar',speed:100}],behaviorGraph:graph({handlers:[{event:'go',actions:[{type:'moveTo',actor:'a',target:{type:'point',x:1,y:1},speed:5000}]}]})},'Invalid moveTo action'],
  [{requiredFeatures:['graph-commands'],behaviorGraph:graph({handlers:[{event:'go',actions:[{type:'say',id:'s',actor:'a',text:'<b>hi</b>'}]}]})},'Invalid say action'],
  [{requiredFeatures:['graph-commands'],behaviorGraph:graph({handlers:[{event:'go',actions:[{type:'say',id:'s',actor:'a',text:'x'.repeat(281)}]}]})},'Invalid say action'],
  [{requiredFeatures:['graph-commands'],behaviorGraph:graph({handlers:[{event:'go',match:{contact:'missing'},actions:[]}]})},'Invalid handler match'],
  [{requiredFeatures:['graph-contacts'],contacts:[{id:'reach',name:'Reach',enabled:true,actor:'a',chain:{upper:'upper',lower:'lower',end:'end'},target:{type:'point',x:0,y:0},bend:1,weight:1,start:0,end:180,threshold:-1}]},'bounded threshold'],
  [{requiredFeatures:['graph-contacts'],contacts:[{id:'reach',name:'Reach',enabled:true,actor:'a',chain:{upper:'upper',lower:'lower',end:'end'},target:{type:'point',x:0,y:0},bend:1,weight:1,start:0,end:180}],behaviorGraph:graph({handlers:[{event:'go',actions:[{type:'contact',contact:'reach',enabled:true}]}]})},'Invalid contact action'],
  [{requiredFeatures:['pointer-interactions','target-interactions'],props:[{id:'lamp',name:'Lamp',x:10,y:10,width:10,height:10,rotation:0,fill:'#000000',collider:{enabled:false,x:0,y:0,width:10,height:10,bounce:0,friction:.5}}],interactions:[{id:'lamp',prop:'lamp',gesture:'drag',response:'event',event:'lamp'}]},'Bind one existing prop or object'],
  [{requiredFeatures:['pointer-interactions'],props:[{id:'lamp',name:'Lamp',x:10,y:10,width:10,height:10,rotation:0,fill:'#000000',collider:{enabled:false,x:0,y:0,width:10,height:10,bounce:0,friction:.5}}],interactions:[{id:'lamp',prop:'lamp',gesture:'click',response:'event',event:'lamp'}]},'Declare target-interactions'],
  [{requiredFeatures:['graph-anchors'],anchors:{door:{type:'joint',actor:'$actor',joint:'head'}}},'anchors.door'],
 ];
 for(const [extra,message] of cases)assert.match(errors(scene(extra)),new RegExp(message.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')),JSON.stringify(extra).slice(0,120));
 // Lite package checks only require a declared kernel feature; the kernel validates before playback.
 const d=scene({requiredFeatures:['graph-commands'],behaviorGraph:graph({handlers:[{event:'go',actions:[{type:'say',id:'s',actor:'a',text:'<b>'}]}]})}),liteErrors=[];
 assert.equal(lite.kernelActionError(d,d.behaviorGraph.handlers[0].actions[0]),'');assert.match(lite.kernelActionError(scene(),{type:'say'}),/graph-commands/);
 // Lite checks are per capability and tolerate malformed graphs, which the full schema reports.
 const masked=[];lite.validateKernelScene({...scene({requiredFeatures:['graph-anchors']}),anchors:{},gaze:[]},(ok,path,message)=>{if(!ok)masked.push(message);});assert.deepEqual(masked,['Unknown behavior action or undeclared graph-gaze.']);
 assert.doesNotThrow(()=>lite.kernelGraphCheck(scene(),{edges:123,handlers:'x'},()=>{}));assert.match(lite.kernelActionError(scene({requiredFeatures:['graph-commands']}),{type:'lookAt'}),/graph-gaze/);
 validateKernelDocument(d,(ok,path,message)=>{if(!ok)liteErrors.push(message);});assert.deepEqual(liteErrors,['Invalid say action.']);
 assert.throws(()=>new IllustrationController(scene({requiredFeatures:['graph-commands'],behaviorGraph:graph()}),{behaviorFactory:BehaviorRuntime}),/behavior kernel/);
});

const reservationScene=()=>scene({requiredFeatures:['graph-roles','graph-commands','graph-broadcast','actor-behaviors'],actorBehaviors:actorGraphs().map(s=>({...s,sensors:[{variable:'leading',source:'role.leader'}],graph:{...s.graph,variables:{...s.graph.variables,leading:false}}})),behaviorGraph:graph({roles:{leader:{candidates:['a','b','c']},helper:{},extra:{}},
 states:{idle:{actions:[]},picked:{actions:[]},failed:{actions:[]},aLeads:{actions:[]}},
 handlers:[{event:'pick',actions:[{type:'reserve',id:'duo',roles:['leader','helper'],where:{variable:'ready',op:'eq',value:true}}]},{event:'free',actions:[{type:'release',id:'duo'}]},{event:'speak',actions:[{type:'say',id:'line',actor:'$role.leader',text:'Over here.'}]},{event:'shout',actions:[{type:'broadcast',event:'call',target:'others',delay:{min:.1,max:.3},stagger:{min:.05,max:.05}}]},{event:'shout-all',actions:[{type:'broadcast',event:'call',target:'all',delay:{min:5,max:5}}]},{event:'one',actions:[{type:'broadcast',event:'call',target:'one',assignRole:'helper'}]}],
 edges:[{id:'ok',from:'idle',to:'picked',event:'reservation.succeeded',weight:1},{id:'no',from:'*',to:'failed',event:'reservation.failed',weight:1},{id:'lead',from:'picked',to:'aLeads',event:'check',when:{role:'leader',op:'eq',value:'a'},weight:1},{id:'reset',from:'*',to:'idle',event:'reset',weight:1}]})});

test('reservations pick distinct eligible actors atomically, release them and fail without partial assignment',()=>{
 for(const c of both(reservationScene())){try{
  const events=listen(c);c.dispatch('speak');assert.ok(events.some(e=>e.type==='actor.command.failed'&&e.reason==='unbound-role'),'unbound mandatory role takes the failure branch');
  c.dispatch('pick');c.step(1/60);const roles=c.frame().behavior.roles;assert.deepEqual(new Set([roles.leader,roles.helper]),new Set(['a','c']),'b is not ready');assert.equal(c.frame().behavior.state,'picked');
  assert.equal(c.frame().actorBehaviors.find(s=>s.actor===roles.leader).variables.leading,true);assert.equal(c.frame().actorBehaviors.find(s=>s.actor===roles.helper).variables.leading,false);
  c.dispatch('check');c.step(1/60);assert.equal(c.frame().behavior.state,roles.leader==='a'?'aLeads':'picked');
  // A second reservation cannot reuse reserved actors: b is not ready, so nothing is assigned.
  c.dispatch('reset');c.step(1/60);const before={...c.frame().behavior.roles};const g=c.graph||c.behaviors;g.reserve({id:'other',roles:['extra'],where:{variable:'ready',op:'eq',value:true}});c.step(1/60);
  assert.deepEqual(c.frame().behavior.roles,before);assert.equal(c.frame().behavior.state,'failed');
  // A failed re-reserve of the same id keeps the existing reservation (atomic), and `neq` never matches graphless actors.
  g.reserve({id:'duo',roles:['leader','helper','extra'],where:{variable:'ready',op:'eq',value:true}});assert.deepEqual(c.frame().behavior.roles,before);assert.equal(g.reservations.length,1);
  g.reserve({id:'third',roles:['extra'],pool:['b'],where:{variable:'ready',op:'neq',value:false}});assert.equal(c.frame().behavior.roles.extra,null);
  // Reserving a role held by a different reservation fails (reason role-held) and leaves that reservation intact.
  const sent=[],dispatch=g.dispatch.bind(g);g.dispatch=(event,payload,...rest)=>{sent.push({event,...payload});return dispatch(event,payload,...rest);};g.reserve({id:'takeover',roles:['leader'],order:'document',where:{variable:'ready',op:'eq',value:true}});g.dispatch=dispatch;
  assert.deepEqual(sent,[{event:'reservation.failed',id:'takeover',reason:'role-held'}]);assert.deepEqual(c.frame().behavior.roles,before);assert.deepEqual(g.reservations.map(r=>r.id),['duo']);
  c.dispatch('free');c.step(1/60);assert.deepEqual(c.frame().behavior.roles,{leader:null,helper:null,extra:null});
  c.previewClip('a','idle',0);c.dispatch('pick');c.step(1/60);assert.equal(c.frame().behavior.state,'failed','previewed actors are not eligible');
 }finally{c.dispose();}}
});

test('broadcasts snapshot recipients, sample delays once, deliver in due order and reject queue overflow',()=>{
 for(const c of both(reservationScene())){try{
  const events=listen(c),heard=()=>Object.fromEntries(c.frame().actorBehaviors.map(s=>[s.actor,s.variables.heard]));
  c.dispatch('shout',{actor:'a'});c.step(.05);assert.deepEqual(heard(),{a:0,b:0,c:0},'nothing before the minimum delay');
  step(c,.5);assert.deepEqual(heard(),{a:0,b:1,c:1},'others excludes the sender');
  for(let i=0;i<22;i++)c.dispatch('shout-all');assert.equal(events.filter(e=>e.reason==='queue-full').length,1,'the 22nd broadcast would exceed 64 pending deliveries');
  assert.equal((c.graph||c.behaviors).deliveries.length,63);const due=(c.graph||c.behaviors).deliveries.map(d=>[d.due,d.serial]);assert.deepEqual(due,[...due].sort((x,y)=>x[0]-y[0]||x[1]-y[1]));
  c.dispatch('one');c.step(1/60);const helper=c.frame().behavior.roles.helper;assert.ok(['a','b','c'].includes(helper));
 }finally{c.dispose();}}
});

const gazeScene=(extra={})=>scene({requiredFeatures:['graph-gaze','graph-commands'],gaze:[{actor:'a',joint:'head',maxAngle:30,omega:10}],behaviorGraph:graph({states:{idle:{actions:[]},seen:{actions:[]}},handlers:[{event:'look',actions:[{type:'lookAt',id:'up',actor:'a',target:{type:'point',x:200,y:160},duration:1}]},{event:'hold',actions:[{type:'lookAt',actor:'a',target:{type:'actor',actor:'c'}}]},{event:'clear',actions:[{type:'lookAt',actor:'a',target:{type:'clear'}}]}],edges:[{id:'seen',from:'idle',to:'seen',event:'actor.look.completed',match:{actor:'a',id:'up'},weight:1}]}),...extra});

test('gaze springs toward bounded targets, completes timed looks and returns to neutral',()=>{
 for(const c of both(gazeScene())){try{
  const events=listen(c);c.dispatch('look');step(c,.9);near(pose(c,'a')['head.rotation'],-30,.05);assert.equal(c.frame().behavior.state,'idle');
  step(c,.2);assert.ok(events.some(e=>e.type==='actor.look.completed'&&e.id==='up'));step(c,1/60);assert.equal(c.frame().behavior.state,'seen');
  step(c,1.5);near(pose(c,'a')['head.rotation'],0,.05);
  c.dispatch('hold');step(c,1);const toC=pose(c,'a')['head.rotation'];assert.ok(Math.abs(toC)<=30&&toC>0,'actor c is right and slightly below the head');
  c.dispatch('clear');step(c,1.5);near(pose(c,'a')['head.rotation'],0,.05);
 }finally{c.dispose();}}
 for(const c of both(gazeScene(),{reducedMotion:true})){try{c.dispatch('look');near(pose(c,'a')['head.rotation'],-30,1e-9);}finally{c.dispose();}}
});

test('gaze eases to neutral and reports a lost target when a shared object disappears',()=>{
 const d=gazeScene({objects:[{id:'ball',name:'Ball',shape:'circle',x:300,y:100,radius:6,mass:1,fill:'#abcdef',damping:0}],objectPhysics:{gravity:0},requiredFeatures:['graph-gaze','graph-commands','scene-objects']});
 d.behaviorGraph.handlers.push({event:'watch',actions:[{type:'lookAt',id:'ball',actor:'a',target:{type:'object',object:'ball'}}]},{event:'hide',actions:[{type:'object',command:{type:'enable',object:'ball',enabled:false}}]});
 const c=new SceneController(d);try{const events=listen(c);c.dispatch('watch');step(c,1);assert.ok(pose(c,'a')['head.rotation']<-20);c.dispatch('hide');step(c,1.5);assert.ok(events.some(e=>e.type==='actor.command.failed'&&e.id==='ball'&&e.reason==='lost-target'));near(pose(c,'a')['head.rotation'],0,.1);}finally{c.dispose();}
});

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

test('locomotion walks around avoid circles, arcs at a safe radius and arrives with routed completions',()=>{
 for(const c of both(walkScene())){try{
  const events=listen(c),kernel=c.kernel;c.dispatch('walk-a');const walk=kernel.locomotion.state.walks.a;assert.equal(walk.path.length,3,'planar detour');
  let closest=Infinity;for(let i=0;i<180&&kernel.locomotion.busy('a');i++){c.step(1/60);const p=kernel.locomotion.position('a');closest=Math.min(closest,Math.hypot(p.x-250,p.y-300));if(i===30)assert.equal(c.frame().actors[0].state,'walk');}
  assert.ok(closest>=35-1e-6,`walk entered the avoid circle (${closest})`);assert.deepEqual(kernel.locomotion.position('a'),{x:400,y:300});assert.ok(events.some(e=>e.type==='actor.arrived'&&e.id==='cross'));
  step(c,1/60);assert.equal(c.frame().behavior.state,'there');near(c.frame().actors[0].world.root.x,300,1e-6);
  c.dispatch('arc-c');const arc=kernel.locomotion.state.walks.c.path;assert.ok(arc.slice(1).every(p=>Math.hypot(p.x-400,p.y-250)>=72-1e-6));step(c,2);assert.ok(events.some(e=>e.type==='actor.arrived'&&e.id==='arc'));
  c.dispatch('walk-b');assert.ok(events.some(e=>e.type==='actor.command.failed'&&e.id==='blocked'&&e.reason==='blocked'));
  c.dispatch('late-b');step(c,.2);assert.ok(events.some(e=>e.id==='late'&&e.reason==='timeout'));
  c.dispatch('home');step(c,.2);c.dispatch('stop');assert.ok(events.some(e=>e.type==='actor.command.cancelled'&&e.id==='home'));assert.equal(kernel.locomotion.busy('a'),false);
  c.dispatch('stage');step(c,3);assert.deepEqual(kernel.locomotion.position('a'),{x:520,y:300});
 }finally{c.dispose();}}
});

test('actor targets are rechecked at arrival, lost targets fail and reduced motion arrives immediately',()=>{
 for(const c of both(walkScene())){try{const events=listen(c),kernel=c.kernel;c.dispatch('follow');step(c,4);const a=kernel.locomotion.position('a'),b=kernel.locomotion.position('b');assert.ok(events.some(e=>e.type==='actor.arrived'&&e.id==='follow'));near(a.x,b.x-40,2.01);assert.ok(kernel.locomotion.state.walks.a===undefined);}finally{c.dispose();}}
 const s=new SceneController(walkScene());try{const events=listen(s);s.setActorSleeping('b',true);s.dispatch('follow');assert.ok(events.some(e=>e.id==='follow'&&e.reason==='lost-target'));}finally{s.dispose();}
 for(const c of both(walkScene(),{reducedMotion:true})){try{const events=listen(c);c.dispatch('walk-a');assert.deepEqual(c.kernel.locomotion.position('a'),{x:400,y:300});assert.ok(events.some(e=>e.type==='actor.arrived'&&e.id==='cross'));}finally{c.dispose();}}
 const busy=new SceneController(walkScene());try{busy.dispatch('walk-a');assert.throws(()=>busy.setActorSleeping('a',true),/sleep/);}finally{busy.dispose();}
});

const contactScene=()=>scene({requiredFeatures:['graph-contacts','graph-commands','graph-roles','contact-targets'],contacts:[{id:'reach',name:'Reach',enabled:false,actor:'$role.leader',chain:{upper:'upper',lower:'lower',end:'end'},target:{type:'point',x:130,y:270},bend:1,weight:1,start:0,end:180,gate:'graph',threshold:3,fadeIn:.2,fadeOut:.2,timeout:1}],
 behaviorGraph:graph({roles:{leader:{candidates:['a','b'],initial:'a'}},states:{idle:{actions:[]},held:{actions:[]}},handlers:[{event:'reach',actions:[{type:'contact',id:'r1',contact:'reach',enabled:true}]},{event:'far',actions:[{type:'contact',id:'r2',contact:'reach',enabled:true,target:{type:'point',x:300,y:60}}]},{event:'let-go',actions:[{type:'contact',contact:'reach',enabled:false}]}],
  edges:[{id:'held',from:'idle',to:'held',event:'contact.satisfied',match:{contact:'reach',id:'r1'},weight:1}]})});

test('graph-gated contacts switch on, fade relative to activation, report satisfaction once and fail when unreachable',()=>{
 for(const c of both(contactScene())){try{
  const events=listen(c),result=()=>c.frame().contacts.find(r=>r.id==='reach');assert.equal(result().reason,'disabled');
  c.dispatch('reach');c.step(.1);assert.ok(result().weight>0&&result().weight<1,'fade in is relative to activation');step(c,.3);
  const satisfied=events.filter(e=>e.type==='contact.satisfied');assert.equal(satisfied.length,1);assert.equal(satisfied[0].actor,'a');assert.ok(satisfied[0].error<=3);step(c,.5);assert.equal(events.filter(e=>e.type==='contact.satisfied').length,1);assert.equal(c.frame().behavior.state,'held');
  c.dispatch('let-go');c.step(.1);assert.ok(result().weight>0&&result().weight<1,'release fades out');step(c,.2);assert.equal(result().reason,'disabled');
  c.dispatch('far');step(c,1.4);assert.ok(events.some(e=>e.type==='actor.command.failed'&&e.contact==='reach'&&e.id==='r2'&&e.reason==='unreachable'));
 }finally{c.dispose();}}
});

test('speech requests reach the host, await a logged acknowledgement and replay deterministically',()=>{
 const d=scene({requiredFeatures:['graph-commands'],behaviorGraph:graph({states:{idle:{actions:[]},talked:{actions:[]}},handlers:[{event:'greet',actions:[{type:'say',id:'hello',actor:'a',text:'Hello there.',awaitAck:true}]}],edges:[{id:'go-on',from:'idle',to:'talked',event:'speech.continued',match:{id:'hello'},weight:1}]})});
 for(const c of both(d)){try{const events=listen(c);c.dispatch('greet');assert.deepEqual(events.find(e=>e.type==='actor.speech.requested'),{type:'actor.speech.requested',actor:'a',id:'hello',text:'Hello there.',awaitAck:true,time:0});
  assert.deepEqual(c.frame().speech,[{actor:'a',id:'hello',text:'Hello there.'}]);step(c,.5);c.dispatch('speech.continued',{id:'hello'});assert.equal(c.frame().speech,undefined);assert.equal(c.frame().behavior.state,'talked');
  step(c,.5);c.seek(.25);assert.deepEqual(c.frame().speech,[{actor:'a',id:'hello',text:'Hello there.'}]);c.seek(1);assert.equal(c.frame().behavior.state,'talked');}finally{c.dispose();}}
});

test('prop and object click bindings dispatch the target and scene coordinates',()=>{
 const prop={id:'lamp',name:'Lamp',x:40,y:40,width:20,height:20,rotation:0,fill:'#000000',collider:{enabled:false,x:0,y:0,width:20,height:20,bounce:0,friction:.5}};
 const d=scene({requiredFeatures:['pointer-interactions','target-interactions'],props:[prop],interactions:[{id:'lamp-click',prop:'lamp',gesture:'click',response:'event',event:'lamp-clicked',cooldown:0}],behaviorGraph:graph({states:{idle:{actions:[]},lit:{actions:[]}},edges:[{id:'lit',from:'idle',to:'lit',event:'lamp-clicked',weight:1}]})});
 assert.equal(errors(d),'');for(const c of both(d)){try{const seen=[],dispatch=c.dispatch.bind(c);c.dispatch=(event,payload)=>{seen.push([event,payload]);return dispatch(event,payload);};c.pointer({binding:'lamp-click',phase:'click',x:41,y:39});assert.equal(c.frame().behavior.state,'lit');assert.deepEqual(seen,[['lamp-clicked',{prop:'lamp',x:41,y:39}]]);assert.equal(c.log.at(-1).type,'pointer');c.seek(0);c.seek(.1);assert.equal(c.frame().behavior.state,'lit','the logged pointer click replays');}finally{c.dispose();}}
});

// A scene exercising every primitive from timed edges so that decisions happen on simulation ticks.
function timelineScene(){const d=reservationScene(),walk=walkScene(),look=gazeScene(),touch=contactScene();
 Object.assign(d,{anchors:walk.anchors,locomotion:walk.locomotion,gaze:look.gaze,contacts:touch.contacts});d.requiredFeatures=[...new Set([...d.requiredFeatures,...walk.requiredFeatures,...look.requiredFeatures,...touch.requiredFeatures])];
 d.behaviorGraph.roles.leader.initial='a';
 Object.assign(d.behaviorGraph.states,{s1:{actions:[{type:'reserve',id:'duo',roles:['leader','helper'],order:'random'},{type:'broadcast',event:'call',target:'others',delay:{min:.1,max:.6},stagger:{min:0,max:.2}}]},s2:{actions:[{type:'moveTo',id:'go',actor:'$role.leader',target:{type:'anchor',name:'stage'}},{type:'lookAt',id:'eye',actor:'a',target:{type:'actor',actor:'$role.helper'},duration:1.2},{type:'contact',id:'touch',contact:'reach',enabled:true},{type:'say',id:'hey',actor:'$role.leader',text:'Ready?',awaitAck:true}]},s3:{actions:[{type:'moveTo',actor:'c',target:{type:'point',x:472,y:250}},{type:'release',id:'duo'},{type:'contact',contact:'reach',enabled:false}]}});
 d.behaviorGraph.edges.push({id:'t1',from:'idle',to:'s1',after:{min:.2,max:.5},weight:1},{id:'t1b',from:'s1',to:'picked',event:'reservation.succeeded',weight:1},{id:'t2',from:'picked',to:'s2',after:{min:.1,max:.4},weight:1},{id:'t3',from:'s2',to:'s3',after:{min:1.5,max:2},weight:1});return d;}
const comparable=f=>({time:f.time,actors:f.actors.map(a=>({id:a.id,pose:a.pose,state:a.state})),behavior:f.behavior,actorBehaviors:f.actorBehaviors,speech:f.speech,contacts:f.contacts});

test('stepped, cold-seek and cached-seek playback agree at different cadences with checkpoints of every primitive',()=>{
 const d=timelineScene();assert.equal(errors(d),'');
 for(const make of [o=>new SceneController(d,o),o=>new IllustrationController(d,{...providers,...o})]){
  const fast=make(),slow=make(),cold=make({checkpoints:false}),cached=make({checkpoints:{interval:.5}});
  try{for(let i=0;i<4*60;i++)fast.step(1/60);for(let i=0;i<4*25;i++)slow.step(1/25);assert.equal(fast.time.toFixed(9),slow.time.toFixed(9));
   const expected=comparable(fast.frame());assert.deepEqual(comparable(slow.frame()),expected);assert.deepEqual(comparable(cold.seek(fast.time)),expected);
   for(const t of [3,1,fast.time])cached.seek(t);assert.deepEqual(comparable(cached.frame()),expected);assert.ok(cached.checkpointStats().hits>=1);
   assert.ok(expected.behavior.state==='s3'||expected.behavior.state==='s2',expected.behavior.state);
   // A checkpoint restored into a fresh controller continues identically, and frame() never advances choreography.
   const state=captureIllustrationState(fast),copy=make();restoreIllustrationState(copy,structuredClone(state));for(let i=0;i<10;i++)fast.frame();assert.deepEqual(captureIllustrationState(fast),state);
   for(let i=0;i<90;i++){fast.step(1/60);copy.step(1/60);}assert.deepEqual(comparable(copy.frame()),comparable(fast.frame()));copy.dispose();
  }finally{for(const c of [fast,slow,cold,cached])c.dispose();}
 }
 const scene=new SceneController(d),lite=new IllustrationController(d,providers);try{for(let i=0;i<300;i++){scene.step(1/60);lite.step(1/60);}const a=comparable(scene.frame()),b=comparable(lite.frame());assert.deepEqual(b.behavior,a.behavior);assert.deepEqual(b.actorBehaviors,a.actorBehaviors);assert.deepEqual(b.speech,a.speech);for(const [i,actor] of a.actors.entries())for(const [k,v] of Object.entries(actor.pose))near(b.actors[i].pose[k],v,1e-9);}finally{scene.dispose();lite.dispose();}
});

test('semantic saves round-trip kernel state on both controllers and reject invalid memory',()=>{
 const d=timelineScene();for(const c of both(d)){try{step(c,2.2);const saved=JSON.parse(JSON.stringify(c.snapshot()));assert.ok(saved.kernel&&saved.behavior.roles);
  const other=c instanceof SceneController?new SceneController(d):new IllustrationController(d,providers);try{other.restore(saved);assert.deepEqual(other.frame().behavior.roles,c.frame().behavior.roles);assert.deepEqual(other.kernel.locomotion.state,c.kernel.locomotion.state);assert.deepEqual(other.frame().speech,c.frame().speech);
   for(let i=0;i<60;i++){c.step(1/60);other.step(1/60);}for(const [i,a] of c.frame().actors.entries())for(const [k,v] of Object.entries(a.pose))near(other.frame().actors[i].pose[k],v,1e-6);}finally{other.dispose();}
  const bad=structuredClone(saved);bad.behavior.roles.leader='zed';assert.throws(()=>validateGameState(d,bad),/role holders/);const walk=structuredClone(saved);walk.kernel.locomotion.offsets.a={x:'far',y:0};assert.throws(()=>validateGameState(d,walk),/locomotion/);
 }finally{c.dispose();}}
 const plain=new IllustrationController(scene(),{});assert.throws(()=>plain.snapshot());plain.dispose();
});

test('exports and the package recognise scenes that need the kernel and locomotion entries',()=>{
 const d=timelineScene(),embed=createRuntimeEmbed(d);assert.ok(embed.packageEntries.includes('@posecraft/runtime/locomotion'));assert.ok(embed.packageEntries.includes('@posecraft/runtime/kernel'));assert.match(embed.code,/kernelFeatures/);assert.match(embed.code,/locomotionFeatures/);
 assert.ok(inspectSceneFeatures(d).features.includes('graph-locomotion'));
 const features={behaviorFactory:BehaviorRuntime,actorBehaviorFactory:ActorBehaviorRuntime,contactSolver:applyContacts};assert.equal(supportsIllustration(d,features),false);assert.equal(supportsIllustration(d,{...features,kernelFactory:BehaviorKernel,gazeFactory:GazeRuntime}),false);assert.equal(supportsIllustration(d,{...features,kernelFactory:BehaviorKernel,gazeFactory:GazeRuntime,locomotionFactory:LocomotionRuntime}),true);
});

test('completions reach both graphs whatever reacts first; completions of replaced commands are dropped at routing',()=>{
 const d=gazeScene({requiredFeatures:['graph-gaze','graph-commands','actor-behaviors'],actorBehaviors:[{id:'g-a',actor:'a',graph:{seed:1,variables:{},initial:'idle',states:{idle:{actions:[]}},edges:[],handlers:[{event:'actor.look.completed',actions:[{type:'lookAt',actor:'$actor',target:{type:'point',x:500,y:300}}]}]}}]});
 for(const c of both(d)){try{c.dispatch('look');step(c,1.2);assert.equal(c.frame().behavior.state,'seen','the actor graph re-aiming first does not make the scene graph drop the completion');
  const kernel=c.kernel,graph=c.graph||c.behaviors,before=graph.queue.length;kernel.route([{type:'actor.look.completed',actor:'a',id:'old',gen:1}],'look');assert.equal(graph.queue.length,before,'an older generation is not routed');
 }finally{c.dispose();}}
});

test('paused animation freezes kernel timers and saves of kernel-free scenes keep their previous shape',()=>{
 for(const c of both(gazeScene())){try{const events=listen(c);c.dispatch('look');c.animationPlaying=false;step(c,2);assert.ok(!events.some(e=>e.type==='actor.look.completed'),'timed looks wait while animation is paused');c.animationPlaying=true;step(c,1.1);assert.ok(events.some(e=>e.type==='actor.look.completed'));}finally{c.dispose();}}
 const old=new SceneController(scene({behaviorGraph:graph({variables:{n:0}})}));try{const saved=old.snapshot();assert.deepEqual(Object.keys(saved.behavior).sort(),['age','deadlines','emitters','payload','rng','state','variables']);assert.equal(saved.kernel,undefined);}finally{old.dispose();}
});
