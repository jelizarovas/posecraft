// Kernel primitives the authored campfire errand relies on: ordered and conditional reservations,
// sensing before the scene graph, actor-graph performs of scene recipes, reduced-motion settling and
// placement-space locomotion with an eased posture and facing. Both controllers must agree.
import test from 'node:test';
import assert from 'node:assert/strict';
import {SceneController} from '../src/scene.js';
import {IllustrationController} from '../src/illustration.js';
import {captureIllustrationState,restoreIllustrationState} from '../src/illustration-checkpoint.js';
import {captureGameState,restoreGameState,validateGameState} from '../src/game-state.js';
import {removeSceneEntity} from '../src/scene-graph.js';
import * as lite from '../src/kernel-checks-lite.js';
import {providers,rig,graph,scene,errors,listen,step,both,near} from './helpers/kernel-scenes.js';

const inputRig=()=>{const p=rig();p.inputs={busy:{type:'boolean',default:false},level:{type:'number',default:0,min:0,max:5}};p.clips.carry={duration:.5,loop:false,tracks:{'upper.rotation':[[0,70],[.5,70]]}};p.clips.wave={duration:1,loop:false,tracks:{'lower.rotation':[[0,0],[1,40]]}};return p;};
const scopes=(ids,extra=()=>({}))=>ids.map((actor,i)=>({id:'g-'+actor,actor,sensors:[{variable:'busy',source:'input.busy'}],graph:{seed:3+i,variables:{busy:false,cooking:actor==='b',done:0},initial:'idle',states:{idle:{actions:[]}},edges:[],handlers:[{event:'actor.action.completed',match:{id:'greet'},actions:[{type:'add',variable:'done',value:1}]}],...extra(actor)}}));
function errandScene(extra={}){const d=scene({requiredFeatures:['graph-roles','graph-commands','graph-broadcast','actor-behaviors',...(extra.requiredFeatures||[])],...extra});d.packs.rig=inputRig();return d;}
const pick=(where,order)=>errandScene({actorBehaviors:scopes(['a','b','c']),behaviorGraph:graph({roles:{helper:{candidates:['a','b','c']}},states:{idle:{actions:[]}},handlers:[{event:'pick',actions:[{type:'reserve',id:'job',roles:['helper'],pool:['c','a','b'],...(order?{order}:{}),...(where?{where}:{})}]},{event:'free',actions:[{type:'release',id:'job'}]}]})});
const helper=c=>(c.graph||c.behaviors).roles.helper;

test('reserve honours pool order for first and last picks and filters on inputs and actor-graph variables',()=>{
 for(const [order,expected] of [['document','c'],['reverse','b']]){for(const c of both(pick(undefined,order))){c.dispatch('pick');assert.equal(helper(c),expected,order);c.dispose();}}
 // `cooking` is true for b; c is busy through its input. Only a remains, in either order.
 for(const order of ['document','reverse'])for(const c of both(pick([{variable:'cooking',op:'eq',value:false},{input:'busy',op:'eq',value:false}],order))){c.setInput('c','busy',true);c.dispatch('pick');assert.equal(helper(c),'a',order);c.dispose();}
 // A single object condition still works; a numeric input compares numerically.
 for(const c of both(pick({input:'level',op:'gte',value:2},'reverse'))){c.setInput('a','level',3);c.dispatch('pick');assert.equal(helper(c),'a');c.dispose();}
});

test('actors without the condition signal never match a reservation',()=>{
 const d=pick({variable:'cooking',op:'eq',value:false},'reverse');d.actorBehaviors=d.actorBehaviors.filter(s=>s.actor!=='a');
 for(const c of both(d)){const events=listen(c);c.dispatch('pick');assert.equal(helper(c),'c','a has no actor graph, b is cooking');c.dispatch('free');c.setInput('c','busy',true);c.dispose();}
 const e=pick({input:'missing',op:'eq',value:true});assert.equal(errors(e),'','an undeclared input is valid and never matches');for(const c of both(e)){c.dispatch('pick');assert.equal(helper(c),null);c.dispose();}const f=pick([1,2,3,4,5].map(()=>({input:'busy',op:'eq',value:true})));assert.match(errors(f),/Invalid reserve action/);
 const g=pick({input:'level',op:'eq',value:true});assert.match(errors(g),/Invalid reserve action/,'type mismatch');const h=pick(undefined,'sideways');assert.match(errors(h),/Invalid reserve action/);
 assert.equal(errors(pick([{input:'busy',op:'eq',value:false}],'reverse')),'');
});

test('actor signals are current before the scene graph reserves, on ticks and on dispatch',()=>{
 // The scene graph reserves the moment an actor graph would see `busy`; a stale sensor would still pick c.
 const d=pick({variable:'busy',op:'eq',value:false},'document');
 for(const c of both(d)){c.step(.1);c.setInput('c','busy',true);c.dispatch('pick');assert.equal(helper(c),'a','dispatch-time ticks read the new input');c.dispose();}
 const t=pick({variable:'busy',op:'eq',value:false},'document');t.behaviorGraph.states={idle:{actions:[]},go:{actions:[{type:'reserve',id:'job',roles:['helper'],pool:['c','a','b'],order:'document',where:{variable:'busy',op:'eq',value:false}}]}};t.behaviorGraph.edges=[{id:'later',from:'idle',to:'go',after:{min:.5,max:.5},weight:1}];
 for(const c of both(t)){c.step(.25);c.setInput('c','busy',true);step(c,.5);assert.equal(helper(c),'a','ordinary ticks read the new input');c.dispose();}
});

const performScene=()=>{const d=errandScene({actorBehaviors:scopes(['a','b'],actor=>({states:{idle:{actions:[]},greeting:{actions:[{type:'perform',activity:'greet-'+actor,id:'greet'}]}},edges:[{id:'go',from:'idle',to:'greeting',event:'greet',weight:1},{id:'back',from:'greeting',to:'idle',event:'actor.action.completed',match:{id:'greet'},weight:1}]})),behaviorGraph:graph({activities:Object.fromEntries(['a','b'].map(a=>['greet-'+a,{actor:a,variants:[{id:'once',clip:'wave',weight:1,speed:{min:1,max:1}}],success:{base:1,modifiers:[]},onStart:[],onSuccess:[],onFailure:[]}])),states:{idle:{actions:[]},seen:{actions:[]}},edges:[{id:'seen',from:'idle',to:'seen',event:'actor.action.completed',match:{actor:'b',id:'greet'},weight:1}]})});return d;};

test('actor graphs perform scene recipes of their own actor; completions return to that graph and the scene',()=>{
 const d=performScene();assert.equal(errors(d),'');
 for(const c of both(d)){const events=listen(c);c.dispatchActor('b','greet');c.step(.05);let f=c.frame();assert.equal(f.actors.find(a=>a.id==='b').activity,'greet-b');assert.equal(f.actorBehaviors[1].state,'greeting');
  step(c,1.2);f=c.frame();assert.equal(f.actors.find(a=>a.id==='b').activity,undefined,'a finished perform releases its actor');assert.equal(f.actorBehaviors[1].state,'idle');assert.equal(f.actorBehaviors[1].variables.done,1);assert.equal(f.actorBehaviors[0].variables.done,0,'only the owner hears its completion');assert.equal(f.behavior.state,'seen');assert.ok(events.some(e=>e.type==='actor.action.completed'&&e.actor==='b'&&e.id==='greet'));c.dispose();}
 // Another actor's recipe, a missing recipe or a scene without graph-commands are rejected.
 const foreign=performScene();foreign.actorBehaviors[0].graph.states.greeting.actions[0].activity='greet-b';assert.match(errors(foreign),/scene activity of their own actor/);
 const missing=performScene();missing.actorBehaviors[0].graph.states.greeting.actions[0].activity='nope';assert.match(errors(missing),/scene activity of their own actor/);
 const old=performScene();old.requiredFeatures=old.requiredFeatures.filter(f=>f!=='graph-commands');assert.ok(errors(old).length);
 // Removing the recipe's actor removes the actor-graph perform too, and the result still validates.
 const removed=removeSceneEntity(performScene(),'actor','b');assert.equal(errors(removed),'');assert.ok(removed.actorBehaviors[0].graph.states.greeting.actions.some(a=>a.type==='perform'),'other actors keep their performs');
});

test('reduced motion settles a busy retry edge once per tick instead of spinning through eight transitions',()=>{
 const d=pick({input:'busy',op:'eq',value:false},'reverse');Object.assign(d.behaviorGraph,{states:{idle:{actions:[]},pick:{actions:[{type:'reserve',id:'job',roles:['helper'],where:{input:'busy',op:'eq',value:false}}]}},edges:[{id:'start',from:'idle',to:'pick',event:'go',weight:1},{id:'retry',from:'pick',to:'pick',after:{min:.05,max:.05},weight:1}],handlers:[]});
 for(const c of both(d,{reducedMotion:true})){for(const id of ['a','b','c'])c.setInput(id,'busy',true);const before=c.frame().behavior.transitions;c.dispatch('go');const after=c.frame().behavior.transitions;assert.ok(after-before<=2,`dispatch took ${after-before} transitions`);c.tick();c.tick();assert.equal(c.frame().behavior.transitions,after,'an idle reduced-motion tick does not churn');c.setInput('a','busy',false);c.dispatch('go');assert.equal(helper(c),'a');c.dispose();}
});

const placedScene=(space='placement')=>{const d=scene({requiredFeatures:['graph-locomotion','graph-commands'],locomotion:[{actor:'a',mode:'planar',space,speed:100,clip:'walk',posture:'carry'}],behaviorGraph:graph({handlers:[{event:'go',actions:[{type:'moveTo',id:'go',actor:'a',target:{type:'point',x:300,y:340}}]},{event:'home',actions:[{type:'moveTo',id:'home',actor:'a',target:{type:'home'}}]}]})});d.packs.rig=inputRig();d.actors[0].groundY=340;return d;};

test('placement-space walks move the frame placement and ground line, ease a posture in and out and checkpoint',()=>{
 const d=placedScene();assert.equal(errors(d),'');
 for(const c of both(d)){c.dispatch('go');step(c,.1);let a=c.frame().actors[0];assert.ok(a.placement.x>100&&a.placement.x<300,'the placement moves');near(a.world.root.x,0);assert.ok(Math.abs(a.pose['upper.rotation'])>1,'the posture eases in');
  step(c,3);a=c.frame().actors[0];near(a.placement.x,300,1e-6);near(a.placement.y,300,1e-6,'the ground point (340) arrived at 340, so the root sits 40 above');near(a.groundY,340,1e-6);near(a.pose['upper.rotation'],70,1e-6);
  const saved=captureIllustrationState(c);c.dispatch('home');step(c,.2);const mid=JSON.stringify(c.frame().actors[0]);restoreIllustrationState(c,saved);c.dispatch('home');step(c,.2);assert.equal(JSON.stringify(c.frame().actors[0]),mid,'checkpoint restores walk, offset and posture');
  step(c,4);a=c.frame().actors[0];near(a.placement?.x??100,100,1e-6);assert.ok(Math.abs(a.pose['upper.rotation']??0)<1e-6,'the posture eases out at home');assert.deepEqual(c.kernel.locomotion.state.away,{});c.dispose();}
 // The default (pose space) keeps the root offset contract.
 for(const c of both(placedScene('pose'))){c.dispatch('go');step(c,4);const a=c.frame().actors[0];near(a.world.root.x,200,1e-6);assert.equal(a.placement,undefined);c.dispose();}
});

test('placement and posture skip previewed actors; semantic saves carry the eased posture',()=>{
 const d=placedScene();for(const c of both(d)){c.dispatch('go');step(c,.5);c.previewClip('a','idle',0);const a=c.frame().actors[0];assert.equal(a.placement,undefined,'a preview shows the authored pose at home');assert.ok(Math.abs(a.pose['upper.rotation']??0)<1e-6);c.clearPreview('a');c.dispose();}
 const s=new SceneController(d);s.dispatch('go');step(s,.2);const save=captureGameState(s);assert.ok(save.kernel.locomotion.away.a.weight>0);validateGameState(d,save);const bad=structuredClone(save);bad.kernel.locomotion.away.a.weight=3;assert.throws(()=>validateGameState(d,bad),/locomotion/);
 const t=new SceneController(d);restoreGameState(t,save);step(s,.5);step(t,.5);assert.deepEqual(t.frame().actors[0].placement,s.frame().actors[0].placement);s.dispose();t.dispose();
 const old=structuredClone(save);delete old.kernel.locomotion.away;validateGameState(d,old);
});

test('lite schema checks still route new kernel fields to declared capabilities',()=>{
 const d=pick([{input:'busy',op:'eq',value:false}],'reverse'),problems=[];lite.kernelGraphCheck(d,d.behaviorGraph,(ok,p,m)=>{if(!ok)problems.push(m);});assert.deepEqual(problems,[]);
 assert.equal(lite.kernelActionError(d,{type:'reserve',id:'x',roles:['helper'],order:'reverse'}),'');assert.equal(lite.kernelActionError({...d,requiredFeatures:['behavior-graphs']},{type:'perform',activity:'x',id:'y'}),'Unknown behavior action or undeclared graph-commands.');
});

test('removing an actor prunes it from reserve pools in states, handlers and recipe callbacks',()=>{
 const d=pick(null,'reverse'),reserve={type:'reserve',id:'job',roles:['helper'],pool:['c','a','b']};
 d.requiredFeatures.push('action-variations');d.behaviorGraph.states.idle.actions.push(structuredClone(reserve));
 d.behaviorGraph.activities={greet:{actor:'a',variants:[{id:'once',clip:'wave',weight:1,speed:{min:1,max:1},onSuccess:[structuredClone(reserve)]}],success:{base:1,modifiers:[]},onStart:[structuredClone(reserve)],onSuccess:[structuredClone(reserve)],onFailure:[structuredClone(reserve)]}};
 assert.equal(errors(d),'');
 const removed=removeSceneEntity(d,'actor','c'),g=removed.behaviorGraph,r=g.activities.greet,pools=[g.states.idle.actions[0],g.handlers.find(h=>h.event==='pick').actions[0],r.onStart[0],r.onSuccess[0],r.onFailure[0],r.variants[0].onSuccess[0]].map(a=>a.pool);
 assert.deepEqual(pools,Array(6).fill(['a','b']));assert.equal(errors(removed),'');assert.deepEqual(d.behaviorGraph.handlers[0].actions[0].pool,['c','a','b'],'the source document is untouched');
});

test('a held recipe keeps its last pose after completion until the next perform or cancelActivity, in both controllers',()=>{
 const recipe={actor:'a',hold:true,variants:[{id:'once',clip:'wave',weight:1,speed:{min:1,max:1}}],success:{base:1,modifiers:[]},onStart:[],onSuccess:[],onFailure:[]};
 const d=scene({requiredFeatures:['graph-commands'],behaviorGraph:graph({activities:{wave:recipe},handlers:[{event:'w',actions:[{type:'perform',activity:'wave',id:'w'}]},{event:'x',actions:[{type:'cancelActivity',actor:'a'}]}]})});d.packs.rig=inputRig();assert.equal(errors(d),'');
 const bad=structuredClone(d);bad.behaviorGraph.activities.wave.hold=1;assert.match(errors(bad),/hold/);
 for(const c of both(d)){const seen=listen(c);c.dispatch('w');step(c,1.5);assert.ok(seen.some(e=>e.type==='actor.action.completed'&&e.id==='w'),'completion is routed');let a=c.frame().actors[0];assert.equal(a.activity,'wave','held after completion');near(a.pose['lower.rotation'],40,1e-6);
  step(c,2);near(c.frame().actors[0].pose['lower.rotation'],40,1e-6);c.dispatch('x');step(c,.1);a=c.frame().actors[0];assert.equal(a.activity,undefined,'cancelActivity releases it');c.dispose();}
 // Without hold a finished perform releases its actor in kernel scenes.
 const free=structuredClone(d);delete free.behaviorGraph.activities.wave.hold;for(const c of both(free)){c.dispatch('w');step(c,1.5);assert.equal(c.frame().actors[0].activity,undefined);c.dispose();}
});

test('moveTo with face keep is plain walk data in checkpoints and semantic saves',()=>{
 const d=placedScene();d.behaviorGraph.handlers[0].actions[0].face='keep';assert.equal(errors(d),'');const bad=structuredClone(d);bad.behaviorGraph.handlers[0].actions[0].face='turn';assert.notEqual(errors(bad),'');
 const s=new SceneController(d);s.dispatch('go');step(s,.2);const save=captureGameState(s);assert.equal(save.kernel.locomotion.walks.a.keep,1);validateGameState(d,save);const wrong=structuredClone(save);wrong.kernel.locomotion.walks.a.keep=2;assert.throws(()=>validateGameState(d,wrong),/locomotion/);
 const t=new SceneController(d);restoreGameState(t,save);assert.equal(t.kernel.locomotion.state.walks.a.keep,1);step(s,.5);step(t,.5);assert.deepEqual(t.frame().actors[0].placement,s.frame().actors[0].placement);s.dispose();t.dispose();
});

test('graph contacts settle under reduced motion: an activation is faded in at once and an unreachable one fails at once',async()=>{
 const {contactScene}=await import('./helpers/kernel-scenes.js'),d=contactScene();
 const live=new SceneController(d),a=listen(live);live.dispatch('reach');assert.ok(!a.some(e=>e.type==='contact.satisfied'),'with a clock the activation fades in first');step(live,.5);assert.ok(a.some(e=>e.type==='contact.satisfied'&&e.id==='r1'));live.dispose();
 const still=new SceneController(d,{reducedMotion:true}),b=listen(still);still.dispatch('reach');assert.ok(b.some(e=>e.type==='contact.satisfied'&&e.id==='r1'),'satisfied when the input arrives');
 still.dispatch('far');assert.ok(b.some(e=>e.type==='actor.command.failed'&&e.id==='r2'&&e.reason==='unreachable'),'an unreachable target fails without waiting for a timeout');still.dispose();
});

const holdScene=(features=['graph-commands'])=>{const recipe={actor:'a',hold:true,variants:[{id:'once',clip:'wave',weight:1,speed:{min:1,max:1}}],success:{base:1,modifiers:[]},onStart:[],onSuccess:[],onFailure:[]};
 const d=scene({requiredFeatures:['action-variations',...features],behaviorGraph:graph({activities:{wave:recipe},handlers:[{event:'w',actions:[{type:'perform',activity:'wave'}]},{event:'x',actions:[{type:'cancelActivity',actor:'a'}]}]})});d.packs.rig=inputRig();return d;};

test('a held recipe needs graph-commands in the full and lite validators (it would otherwise hold forever on the plain runtime)',()=>{
 assert.equal(errors(holdScene()),'');
 const plain=holdScene([]);assert.match(errors(plain),/hold|graph-commands/);
 const problems=[];lite.kernelGraphCheck(plain,plain.behaviorGraph,(ok,p,m)=>{if(!ok)problems.push(m);});assert.ok(problems.some(m=>/graph-commands/.test(m)),'lite: '+problems.join('; '));
 const off=holdScene([]);off.behaviorGraph.activities.wave.hold=false;assert.match(errors(off),/graph-commands/,'hold:false is a kernel field too');
});

test('cancelActivity cancels a running perform but only releases a held pose whose perform already completed',()=>{
 const d=holdScene();d.behaviorGraph.handlers[0].actions[0].id='w';
 for(const c of both(d)){const seen=listen(c),cancelled=()=>seen.filter(e=>e.type==='actor.command.cancelled');
  c.dispatch('w');step(c,.3);c.dispatch('x');assert.equal(cancelled().length,1,'a running perform is cancelled');assert.equal(cancelled()[0].id,'w');
  c.dispatch('w');step(c,1.5);assert.equal(c.frame().actors[0].activity,'wave','held');c.dispatch('x');step(c,.05);
  assert.equal(cancelled().length,1,'releasing a completed hold cancels nothing');assert.equal(c.frame().actors[0].activity,undefined,'the entry is removed');c.dispose();}
});

test('semantic saves keep a completed held pose and restore it until the next cancelActivity',()=>{
 const d=holdScene(),s=new SceneController(d);s.dispatch('w');step(s,1.5);const save=captureGameState(s);assert.deepEqual(save.behavior.held,{a:{activity:'wave',variant:'once',success:true}});
 const json=JSON.parse(JSON.stringify(save));validateGameState(d,json);const wrong=structuredClone(json);wrong.behavior.held.a.variant='nope';assert.throws(()=>validateGameState(d,wrong),/held/);
 const t=new SceneController(d);restoreGameState(t,json);assert.equal(t.frame().actors[0].activity,'wave');near(t.frame().actors[0].pose['lower.rotation'],40,1e-6);step(t,1);near(t.frame().actors[0].pose['lower.rotation'],40,1e-6);
 t.dispatch('x');step(t,.05);assert.equal(t.frame().actors[0].activity,undefined);
 // Running performs are still not resumable: a save mid-perform restores no activity.
 s.dispatch('x');s.dispatch('w');step(s,.3);assert.equal(captureGameState(s).behavior.held,undefined);s.dispose();t.dispose();
});

test('reduced-motion settling runs until quiescent and reports a graph that keeps feeding itself',()=>{
 const d=errandScene({actorBehaviors:scopes(['a','b']).map(s=>({...s,graph:{...s.graph,handlers:[...s.graph.handlers,{event:'ping',actions:[{type:'event',event:'pong'}]}]}})),behaviorGraph:graph({handlers:[{event:'go',actions:[{type:'broadcast',event:'ping',target:['a']}]},{event:'loop',actions:[{type:'broadcast',event:'loop-back',target:['a']}]}]})});
 // A loop: the actor graph answers every delivery with a new scene event, which broadcasts again.
 d.actorBehaviors[0].graph.handlers.push({event:'loop-back',actions:[{type:'broadcast',event:'loop-back',target:['a']}]});
 assert.equal(errors(d),'');
 for(const c of both(d,{reducedMotion:true})){const seen=listen(c);c.dispatch('go');assert.ok(!seen.some(e=>e.type==='behavior.settle-limit'),'a finite cascade settles');assert.ok(seen.some(e=>e.type==='pong'),'the delivery was handled without a tick');
  c.dispatch('loop');const limit=seen.find(e=>e.type==='behavior.settle-limit');assert.ok(limit&&limit.rounds===32&&limit.waiting>0,'diagnostic: '+JSON.stringify(limit));c.dispose();}
});
