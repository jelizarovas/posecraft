import test from 'node:test';
import assert from 'node:assert/strict';
import {SceneController} from '../src/scene.js';
import {IllustrationController} from '../src/illustration.js';
import {SceneObjects} from '../src/scene-objects.js';
import {validateDocument} from '../src/schema.js';
import {contactPacks} from '../src/kernel-refs.js';
import {providers,graph,actorGraphs,scene,errors,listen,step,both,pose,near,reservationScene,gazeScene,contactScene} from './helpers/kernel-scenes.js';

const withObjects={...providers,objectFactory:SceneObjects};
const ball=(x=120,y=300)=>({id:'ball',name:'Ball',shape:'circle',x,y,radius:4,mass:1,fill:'#abcdef',damping:0});
const objectsBoth=(d,o={})=>[new SceneController(d,o),new IllustrationController(d,{...withObjects,...o})];
const heard=c=>Object.fromEntries(c.frame().actorBehaviors.map(s=>[s.actor,s.variables.heard]));

test('broadcast deliveries are enqueued and bounded per tick: self-ping cycles and bursts cannot recurse',()=>{
 const scopes=actorGraphs().map(s=>s.actor==='a'?{...s,graph:{...s.graph,handlers:[...s.graph.handlers,{event:'ping',actions:[{type:'add',variable:'heard',value:1},{type:'broadcast',event:'ping',target:['$actor']}]}]}}:s);
 const d=scene({requiredFeatures:['graph-broadcast','actor-behaviors'],actorBehaviors:scopes,behaviorGraph:graph({handlers:[{event:'start',actions:[{type:'broadcast',event:'ping',target:['a']}]},{event:'burst',actions:[{type:'broadcast',event:'call',target:'all'}]}]})});
 for(const c of both(d)){try{
  c.dispatch('start');for(let i=0;i<5;i++)c.step(1/120);const pings=heard(c).a;assert.ok(pings>=3&&pings<=6,`one self-ping per tick, not a recursion (${pings})`);
  const g=c.graph||c.behaviors;for(let i=0;i<20;i++)g.broadcast({type:'broadcast',event:'call',target:'all'},{});assert.equal(heard(c).b,0,'deliveries wait for the next tick');c.step(1/120);assert.equal(heard(c).b,16,'an actor graph handles at most 16 events per tick');c.step(1/120);assert.equal(heard(c).b,20);
 }finally{c.dispose();}}
});

test('a nested object event handler does not make the outer derived object command enter the replay log',()=>{
 const d=scene({requiredFeatures:['actor-behaviors','scene-objects'],objects:[ball(),{...ball(400,300),id:'coin',name:'Coin'}],objectPhysics:{gravity:0},
  actorBehaviors:[{id:'g-a',actor:'a',graph:{seed:1,variables:{},initial:'idle',states:{idle:{actions:[]}},edges:[],handlers:[{event:'object-attached',actions:[{type:'object',command:{type:'enable',object:'coin',enabled:false}}]}]}}],
  behaviorGraph:graph({handlers:[{event:'grab',actions:[{type:'object',command:{type:'attach',object:'ball',actor:'a',joint:'end',maxDistance:2000}}]}]})});
 for(const c of objectsBoth(d)){try{c.dispatch('grab');step(c,.2);const live={owner:c.objects.bodies[0].owner?.actor,coin:c.objects.bodies[1].enabled,objectLog:c.log.filter(e=>e.type==='object').length};
  assert.deepEqual(live,{owner:'a',coin:false,objectLog:0});c.seek(.2);assert.deepEqual({owner:c.objects.bodies[0].owner?.actor,coin:c.objects.bodies[1].enabled,objectLog:c.log.filter(e=>e.type==='object').length},live);
 }finally{c.dispose();}}
});

test('$actor and $role object commands resolve; a failed transfer keeps ownership and reports the command',()=>{
 const d=scene({requiredFeatures:['graph-roles','graph-commands','scene-objects'],objects:[ball()],objectPhysics:{gravity:0},behaviorGraph:graph({roles:{holder:{initial:'a'}},handlers:[
  {event:'grab',actions:[{type:'object',id:'grab',command:{type:'attach',object:'ball',actor:'$role.holder',joint:'end',maxDistance:2000}}]},
  {event:'pass',actions:[{type:'object',id:'pass',command:{type:'transfer',object:'ball',from:'$role.holder',actor:'$actor',joint:'end',maxDistance:2000}}]},
  {event:'steal',actions:[{type:'object',id:'steal',command:{type:'transfer',object:'ball',from:'c',actor:'$actor',joint:'end',maxDistance:2000}}]}]})});
 assert.equal(errors(d),'');
 for(const c of objectsBoth(d)){try{const events=listen(c);c.dispatch('grab');assert.equal(c.objects.bodies[0].owner.actor,'a');assert.ok(events.some(e=>e.type==='actor.action.completed'&&e.id==='grab'));
  c.dispatch('steal',{actor:'b'});assert.equal(c.objects.bodies[0].owner.actor,'a','the named owner was wrong: ownership is kept');assert.ok(events.some(e=>e.type==='actor.command.failed'&&e.id==='steal'&&e.reason==='object-command'));
  c.dispatch('pass',{actor:'b'});assert.equal(c.objects.bodies[0].owner.actor,'b');
 }finally{c.dispose();}}
});

test('perform with an id reports completion, and a refused start takes the failure branch',()=>{
 const recipe={actor:'a',variants:[{id:'normal',clip:'walk',weight:1,speed:{min:1,max:1}}],success:{base:1,modifiers:[]},onStart:[],onSuccess:[],onFailure:[]};
 const d=scene({requiredFeatures:['graph-commands','action-variations'],behaviorGraph:graph({activities:{work:recipe},handlers:[{event:'go',actions:[{type:'perform',id:'job',activity:'work'}]}]})});
 for(const c of both(d)){try{const events=listen(c);c.dispatch('go');c.dispatch('go');assert.ok(events.some(e=>e.type==='actor.command.failed'&&e.id==='job'&&e.reason==='unavailable'),'a second start of the active activity is refused');step(c,1.2);assert.ok(events.some(e=>e.type==='actor.action.completed'&&e.actor==='a'&&e.id==='job'));}finally{c.dispose();}}
});

test('initial-state reservations, broadcasts and looks run once every runtime exists, also after seek',()=>{
 const d=reservationScene();d.requiredFeatures.push('graph-gaze');d.gaze=[{actor:'a',joint:'head',maxAngle:30}];
 d.behaviorGraph.states.idle.actions=[{type:'reserve',id:'start',roles:['leader'],where:{variable:'ready',op:'eq',value:true},order:'document'},{type:'broadcast',event:'call',target:'all'},{type:'lookAt',actor:'a',target:{type:'point',x:200,y:160}}];
 for(const c of both(d)){try{assert.equal(c.frame().behavior.roles.leader,'a','the reservation saw actor graphs at startup');step(c,1);assert.deepEqual(heard(c),{a:1,b:1,c:1});near(pose(c,'a')['head.rotation'],-30,.5);
  const live={roles:c.frame().behavior.roles,heard:heard(c)};c.seek(1);assert.deepEqual({roles:c.frame().behavior.roles,heard:heard(c)},live);}finally{c.dispose();}}
});

test('graph contacts may switch to a shared-object target at run time',()=>{
 const d=contactScene();d.requiredFeatures.push('scene-objects');d.objects=[ball(128,272)];d.objectPhysics={gravity:0};
 d.behaviorGraph.handlers.push({event:'touch',actions:[{type:'contact',id:'t',contact:'reach',enabled:true,target:{type:'object',object:'ball'}}]});
 for(const c of objectsBoth(d)){try{const events=listen(c);c.dispatch('touch');step(c,.5);assert.ok(events.some(e=>e.type==='contact.satisfied'&&e.id==='t'),'not lost-target');assert.ok(!events.some(e=>e.reason==='lost-target'));}finally{c.dispose();}}
});

test('commands for actors without the needed rig, role-limited one-recipient broadcasts and sleeping recipients',()=>{
 const d=gazeScene();d.behaviorGraph.handlers.push({event:'aim',actions:[{type:'lookAt',id:'aim',actor:'$actor',target:{type:'point',x:0,y:0}}]});
 for(const c of both(d)){try{const events=listen(c);assert.doesNotThrow(()=>c.dispatch('aim',{actor:'b'}));assert.ok(events.some(e=>e.type==='actor.command.failed'&&e.actor==='b'&&e.reason==='unsupported-actor'));}finally{c.dispose();}}
 const r=reservationScene();r.behaviorGraph.roles.helper={candidates:['c']};
 for(const c of both(r)){try{for(let i=0;i<8;i++){c.dispatch('one');c.step(1/60);assert.equal(c.frame().behavior.roles.helper,'c');}assert.doesNotThrow(()=>c.snapshot?.call(c));}finally{c.dispose();}}
 const s=new SceneController(reservationScene());try{s.setActorSleeping('b',true);s.dispatch('shout',{actor:'a'});step(s,.6);s.setActorSleeping('b',false);step(s,.1);assert.deepEqual(heard(s),{a:0,b:0,c:1},'a sleeping recipient does not run broadcast handlers');}finally{s.dispose();}
});

test('a role assigned with a one-recipient broadcast is visible to that recipient when it handles the delivery',()=>{
 const d=reservationScene(),scope=d.actorBehaviors.find(s=>s.actor==='c');d.behaviorGraph.roles.helper={candidates:['c']};
 for(const s of d.actorBehaviors){s.sensors=[...(s.sensors||[]),{variable:'helping',source:'role.helper'}];s.graph.variables.helping=false;s.graph.states.helping={actions:[]};s.graph.edges=[{id:'help',from:'idle',to:'helping',event:'call',when:{variable:'helping',op:'eq',value:true},weight:1}];}
 for(const c of both(d)){try{c.dispatch('one');step(c,1/30);assert.equal(c.frame().actorBehaviors.find(s=>s.actor==='c').state,'helping');}finally{c.dispose();}}
 assert.ok(scope);
});

test('cancelMotion supersedes the walk generation and released contacts fade from their current weight',()=>{
 const c=new SceneController(contactScene());try{c.dispatch('reach');c.step(.05);const kernel=c.kernel,mid=c.frame().contacts[0].weight;assert.ok(mid>0&&mid<.5);c.dispatch('let-go');c.step(1/120);assert.ok(c.frame().contacts[0].weight<=mid+1e-9,'no jump up after an early release');}finally{c.dispose();}
 const w=new SceneController(scene({requiredFeatures:['graph-locomotion'],locomotion:[{actor:'a',mode:'planar',speed:50}],behaviorGraph:graph({handlers:[{event:'go',actions:[{type:'moveTo',id:'go',actor:'a',target:{type:'point',x:300,y:300}}]},{event:'stop',actions:[{type:'cancelMotion',actor:'a'}]}]})}));
 try{w.dispatch('go');const gen=w.kernel.latest['move:a'];w.dispatch('stop');assert.ok(w.kernel.latest['move:a']>gen);}finally{w.dispose();}
});

test('state saves, providers and validation edges are explicit',()=>{
 const plain=new IllustrationController(scene(),{});assert.throws(()=>plain.snapshot(),/Missing illustration provider: state \(@posecraft\/runtime\/state\)\./);assert.throws(()=>plain.restore({}),/Missing illustration provider: state/);plain.dispose();
 const d=scene({behaviorGraph:graph()}),full=new SceneController(d);try{full.setActorSleeping('b',true);const saved=full.snapshot(),lite=new IllustrationController(d,providers);assert.throws(()=>lite.restore(saved),/cannot restore sleeping actors/);lite.dispose();}finally{full.dispose();}
 const talk=scene({requiredFeatures:['graph-commands'],behaviorGraph:graph({handlers:[{event:'say',actions:[{type:'say',id:'s',actor:'a',text:'Hi',awaitAck:true}]}]})}),s=new SceneController(talk);try{s.dispatch('say');const saved=s.snapshot();saved.kernel.speech.a.text='<script>';assert.throws(()=>s.restore(saved),/pending speech/);}finally{s.dispose();}
 const anyone={...scene({behaviorGraph:graph({roles:{who:{}}})})};assert.equal(contactPacks(anyone,'$role.who').length,3,'a role without candidates may be any actor');
 const prop={id:'lamp',name:'Lamp',x:10,y:10,width:10,height:10,rotation:0,fill:'#000000',collider:{enabled:false,x:0,y:0,width:10,height:10,bounce:0,friction:.5}};
 assert.equal(validateDocument(scene({requiredFeatures:['pointer-interactions','target-interactions'],props:[prop],interactions:[{id:'lamp',prop:'lamp',gesture:'click',response:'event'}]})).valid,false,'a binding needs an event name');
});

test('a save taken after a graph contact is released restores in both controllers',()=>{
 for(const c of both(contactScene())){try{
  c.dispatch('reach');c.step(.05);c.dispatch('let-go');c.step(1/120);
  const saved=c.snapshot();assert.equal(saved.kernel.contacts.reach.status,'off');assert.ok(saved.kernel.contacts.reach.from>0&&saved.kernel.contacts.reach.from<1,'the release weight is saved');
  const before=c.frame().contacts[0].weight;c.restore(saved);assert.ok(Math.abs(c.frame().contacts[0].weight-before)<1e-9);
  assert.equal(c.kernel.starting,false,'restore clears the start latch');
 }finally{c.dispose();}}
});

test('queued deliveries read fresh sensors on a frozen clock (reduced motion)',()=>{
 const d=reservationScene();d.behaviorGraph.roles.helper={candidates:['c']};
 for(const s of d.actorBehaviors){s.sensors=[...(s.sensors||[]),{variable:'helping',source:'role.helper'}];s.graph.variables.helping=false;s.graph.states.helping={actions:[]};s.graph.edges=[{id:'help',from:'idle',to:'helping',event:'call',when:{variable:'helping',op:'eq',value:true},weight:1}];}
 for(const c of both(d,{reducedMotion:true})){try{c.dispatch('one');step(c,1/30);assert.equal(c.frame().actorBehaviors.find(s=>s.actor==='c').state,'helping');}finally{c.dispose();}}
});

test('click bindings reject a non-numeric cooldown',async()=>{
 const {validateInteractions}=await import('../src/pointer-interactions.js');
 const d=contactScene(),problems=[];d.interactions=[{id:'tap',actor:d.actors[0].id,gesture:'click',response:'event',event:'tap',cooldown:'bad'}];
 validateInteractions(d,(ok,path,message)=>{if(!ok)problems.push(path+': '+message);});
 assert.ok(problems.some(p=>p.includes('cooldown')||p.includes('interactions')),problems.join('; ')||'no problem reported');
});

test('removing a scene item keeps live role references and prunes kernel records that name it',async()=>{
 const {removeSceneEntity}=await import('../src/scene-graph.js');
 const {assertDocument}=await import('../src/schema.js');
 const d=gazeScene();d.requiredFeatures=[...new Set([...d.requiredFeatures,'graph-roles','graph-anchors'])];
 d.behaviorGraph.roles={watcher:{candidates:['a','b']},solo:{candidates:['c'],initial:'c'}};
 d.gaze=[{actor:'a',joint:'head',maxAngle:30},{actor:'b',joint:'head',maxAngle:30},{actor:'c',joint:'head',maxAngle:30}];
 d.anchors={spot:{type:'point',x:10,y:20},byC:{type:'joint',actor:'c',joint:'head'}};
 d.behaviorGraph.handlers.push({event:'glance',actions:[{type:'lookAt',actor:'$role.watcher',target:{type:'point',x:1,y:2}}]});
 assertDocument(d);
 // Deleting b keeps the $role.watcher action (the role still has a), narrows the role and keeps the other gaze rigs.
 const withoutB=assertDocument(removeSceneEntity(d,'actor','b'));
 assert.deepEqual(withoutB.behaviorGraph.handlers.find(h=>h.event==='glance').actions.map(x=>x.actor),['$role.watcher']);
 assert.deepEqual(withoutB.behaviorGraph.roles.watcher.candidates,['a']);assert.deepEqual(withoutB.gaze.map(e=>e.actor),['a','c']);
 // Deleting c removes its gaze rig, its joint anchor, the role it solely held and the look aimed at it.
 const withoutC=assertDocument(removeSceneEntity(d,'actor','c'));
 assert.deepEqual(withoutC.gaze.map(e=>e.actor),['a','b']);assert.deepEqual(Object.keys(withoutC.anchors),['spot']);assert.equal(withoutC.behaviorGraph.roles.solo,undefined);
 assert.deepEqual(withoutC.behaviorGraph.handlers.find(h=>h.event==='hold').actions,[]);
 assert.deepEqual(withoutC.behaviorGraph.handlers.find(h=>h.event==='glance').actions.map(x=>x.actor),['$role.watcher']);
});
