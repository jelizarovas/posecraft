import test from 'node:test';
import assert from 'node:assert/strict';
import {removeSceneEntity} from '../src/scene-graph.js';
import {validateDocument} from '../src/schema.js';
import {loadDemo} from '../examples/demo-catalog.js';
import {createCampfire} from '../examples/campfire.js';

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
test('remaining actors keep their handlers: none is merged, reordered or given actions from another',()=>{
 const d=createCampfire();
 for(const id of ['camper-3','camper-0']){
  const next=removeSceneEntity(d,'actor',id);
  assertSubsequence(d.behaviorGraph.handlers,next.behaviorGraph.handlers,id+' scene');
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
