import test from 'node:test';
import assert from 'node:assert/strict';
import {removeSceneEntity} from '../src/scene-graph.js';
import {validateDocument} from '../src/schema.js';
import {loadDemo} from '../examples/demo-catalog.js';
import {createCampfire} from '../examples/campfire.js';
import {SceneController} from '../src/scene.js';

const errors=d=>validateDocument(d).errors?.map(e=>e.path+': '+e.message).join('; ');
// One removal: a valid document, or a clean refusal that leaves the input untouched. Never invalid, never a crash.
function remove(doc,id,label){
 const before=JSON.stringify(doc);let next;
 try{next=removeSceneEntity(doc,'actor',id);}catch(e){assert.match(e.message,/^Cannot remove: /,label+': '+e.stack);assert.equal(JSON.stringify(doc),before,label+' leaves the input untouched');return null;}
 assert.equal(validateDocument(next).valid,true,label+': '+errors(next));assert.ok(!next.actors.some(a=>a.id===id));return next;
}

for(const demo of ['campfire-night','gym-routine','a-little-handoff','wwwzard-contact','wwzard-desk'])test(`${demo}: removing actors one at a time, all forward and all in reverse stays valid or refuses`,async()=>{
 const base=await loadDemo(demo),ids=base.actors.map(a=>a.id);assert.equal(validateDocument(base).valid,true);
 for(const id of ids)remove(base,id,demo+' single '+id);
 // A refused removal keeps its actor; the sweep goes on with the next one.
 for(const order of [ids,[...ids].reverse()]){let doc=base;for(const id of order)doc=remove(doc,id,demo+' sweep '+id)??doc;}
});

test('a removal refuses instead of rewriting the looks of the remaining actors',async()=>{
 const desk=await loadDemo('wwzard-desk'),weight=desk.materialLighting?.weight?.actor;
 assert.ok(weight);assert.throws(()=>removeSceneEntity(desk,'actor',weight),/Cannot remove: .*material lighting weight/);
 const d=createCampfire();d.behaviorGraph.activities[Object.keys(d.behaviorGraph.activities).find(k=>d.behaviorGraph.activities[k].actor==='camper-0')].transition={duration:.2,match:{actor:'camper-1',channel:'root.yaw'}};
 assert.equal(validateDocument(d).valid,true,errors(d));assert.throws(()=>removeSceneEntity(d,'actor','camper-1'),/Cannot remove: .*times its transition from "camper-1"/);
});

// Each remaining handler maps to its own original handler, in the original order, with a subset of its conditions.
function assertSubsequence(before,after,label){
 let at=-1;
 for(const h of after){
  const conds=c=>[].concat(c??[]).map(x=>JSON.stringify(x));
  const i=before.findIndex((o,k)=>k>at&&o.event===h.event&&JSON.stringify(o.match??null)===JSON.stringify(h.match??null)&&conds(h.when).every(c=>conds(o.when).includes(c))&&h.actions.length<=o.actions.length);
  assert.ok(i>at,label+': handler "'+h.event+'" is not an original handler in order');at=i;
 }
}
// The campfire without its ensemble director: the actor graphs stay (an ensemble's removal would take them).
function detachedCampfire(){
 const d=createCampfire();delete d.ensemble;const strip=list=>list&&list.filter(a=>a.type!=='ensemble');
 for(const a of d.actorBehaviors)for(const k of ['sensors','outputs'])if(a[k])a[k]=a[k].filter(b=>!b.source.startsWith('campfire.'));
 for(const g of [d.behaviorGraph,...d.actorBehaviors.map(a=>a.graph)]){for(const st of Object.values(g.states))st.actions=strip(st.actions);for(const h of g.handlers||[])h.actions=strip(h.actions);for(const r of Object.values(g.activities||{}))for(const k of ['onStart','onSuccess','onFailure'])if(r[k])r[k]=strip(r[k]);}
 assert.equal(validateDocument(d).valid,true,errors(d));return d;
}
test('remaining actors keep their handlers: none is merged, reordered or given actions from another',()=>{
 const d=detachedCampfire();
 for(const id of ['camper-3','camper-0']){
  const next=removeSceneEntity(d,'actor',id);
  assertSubsequence(d.behaviorGraph.handlers,next.behaviorGraph.handlers,id+' scene');
  assert.equal(next.actorBehaviors.length,3,'the remaining actor graphs are checked');
  for(const s of next.actorBehaviors)assertSubsequence(d.actorBehaviors.find(o=>o.actor===s.actor).graph.handlers,s.graph.handlers,id+' '+s.actor);
  // Every action that survives is the original action, or that action with the removed entry filtered out of its lists.
  const all=g=>[...Object.values(g.states).flatMap(s=>s.actions),...g.handlers.flatMap(h=>h.actions)];
  const originals=all(d.behaviorGraph).map(a=>JSON.stringify(a));
  for(const a of all(next.behaviorGraph))if(!originals.includes(JSON.stringify(a)))assert.ok(['broadcast','reserve'].includes(a.type),'only list entries are filtered: '+JSON.stringify(a));
 }
});

test('a broadcast keeps its remaining recipients; only one with nobody left goes',()=>{
 const d=createCampfire();
 d.behaviorGraph.handlers.push({event:'call-all',actions:[
  {type:'broadcast',event:'hello',target:['camper-3','camper-1']},
  {type:'broadcast',event:'hello',target:['camper-3']},
  {type:'broadcast',event:'hello',target:'all',exclude:['camper-3']},
  {type:'broadcast',event:'hello',target:'all',exclude:['camper-3','camper-2']}]});
 assert.equal(validateDocument(d).valid,true,errors(d));
 const next=removeSceneEntity(d,'actor','camper-3'),h=next.behaviorGraph.handlers.find(h=>h.event==='call-all');
 assert.deepEqual(h.actions,[{type:'broadcast',event:'hello',target:['camper-1']},{type:'broadcast',event:'hello',target:'all'},{type:'broadcast',event:'hello',target:'all',exclude:['camper-2']}]);
});

// A role only camper-3 can hold is deleted with it. Where that role still decides something at runtime, the
// removal is refused, so the scene keeps behaving as authored.
function soloScene(action,extra=d=>d){
 const d=detachedCampfire();Object.assign(d.behaviorGraph.roles,{solo:{candidates:['camper-3'],initial:null},other:{candidates:['camper-1'],initial:null}});
 d.behaviorGraph.handlers.push({event:'probe',actions:[action]});extra(d);assert.equal(validateDocument(d).valid,true,errors(d));return d;
}
function trace(d){const c=new SceneController(d),log=[];try{for(let i=0;i<40;i++){if(i%10===2)c.dispatch('probe');c.step(1/20);const g=c.graph||c.behaviors;log.push(JSON.stringify([g.state,g.roles,g.reservations,g.variables,g.deliveries]));}}finally{c.dispose();}return log;}
for(const [name,scene,pattern] of [
 ['a "one" broadcast that assigns the deleted role (it delivers to nobody while that role cannot be held)',()=>soloScene({type:'broadcast',event:'ping',target:'one',assignRole:'solo'}),/"ping" broadcast/],
 ['an atomic reserve that includes the deleted role (it can never succeed)',()=>soloScene({type:'reserve',id:'pair',roles:['solo','other'],onSuccess:'paired',onFailure:'unpaired'}),/"pair" reservation/],
 ['a condition comparing the deleted role with $actor (which can be null at runtime)',()=>soloScene({type:'set',variable:'fireEnabled',value:true},d=>{d.behaviorGraph.handlers.at(-1).when={role:'solo',op:'eq',value:'$actor'};}),/comparing it with "\$actor"/],
 ['a condition comparing the deleted role with another role',()=>soloScene({type:'set',variable:'fireEnabled',value:true},d=>{d.behaviorGraph.handlers.at(-1).when={role:'solo',op:'neq',value:'$role.other'};}),/comparing it with "\$role.other"/],
 ['a broadcast addressed to the deleted role (an unbound role delivers to nobody)',()=>soloScene({type:'broadcast',event:'ping',target:['$role.solo','camper-1']}),/"ping" broadcast/],
 ['a broadcast excluding the deleted role',()=>soloScene({type:'broadcast',event:'ping',target:'all',exclude:['$role.solo']}),/"ping" broadcast/],
])test('removal refuses '+name,()=>{
 const d=scene(),json=JSON.stringify(d),before=trace(d);
 assert.throws(()=>removeSceneEntity(d,'actor','camper-3'),pattern);
 assert.equal(JSON.stringify(d),json,'the document is unchanged');assert.deepEqual(trace(d),before,'and plays exactly as before');
});

test('removal validates: an already invalid scene is refused with its own errors; a valid one is never made invalid',()=>{
 const d=createCampfire();d.behaviorGraph.handlers.push({event:'broken',actions:[{type:'release',id:'no-such-reservation'}]});
 assert.equal(validateDocument(d).valid,false);
 assert.throws(()=>removeSceneEntity(d,'actor','camper-3'),/Cannot remove: the scene is already invalid \(.*release/);
 // Removing an actor graph's owner shifts later actorBehaviors indexes; that alone is not a refusal.
 const g=detachedCampfire(),next=removeSceneEntity(g,'actor','camper-0');assert.equal(validateDocument(next).valid,true);
});
