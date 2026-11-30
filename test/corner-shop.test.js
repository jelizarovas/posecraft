import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {createGameExample} from '../examples/game-scene.js';
import {assertDocument} from '../src/schema.js';
import {SceneController} from '../src/scene.js';
import {IllustrationController,supportsIllustration} from '../packages/runtime/src/index.js';
import {kernelFeatures,assertKernelDocument} from '../packages/runtime/src/kernel.js';
import {locomotionFeatures} from '../packages/runtime/src/locomotion.js';
import {objectFeatures} from '../packages/runtime/src/objects.js';
import {stateFeatures} from '../packages/runtime/src/state.js';
import {createRuntimeEmbed,inspectSceneFeatures} from '../src/scene-export.js';
import {captureIllustrationState} from '../src/illustration-checkpoint.js';
import {compileScene} from '../tools/compile-scene.mjs';

const providers={...objectFeatures,...kernelFeatures,...locomotionFeatures,...stateFeatures};
const step=(c,seconds,dt=1/60)=>{for(let i=0;i<Math.round(seconds/dt);i++)c.step(dt);return c.frame();};
const keeperX=c=>c.frame().actors.find(a=>a.id==='shopkeeper').pose['root.x']||0;
const lightOn=c=>!!c.frame().objects.find(o=>o.id==='shop-light')?.enabled;
const comparable=f=>({time:+f.time.toFixed(6),actors:f.actors.map(a=>({id:a.id,state:a.state,clip:a.clip,emotion:a.inputs.emotion,pose:Object.fromEntries(Object.entries(a.pose).map(([k,v])=>[k,+v.toFixed(5)]))})),behavior:f.behavior,objects:f.objects.map(o=>({id:o.id,enabled:o.enabled})),speech:f.speech});

test('corner-shop scene is authored without scene.game and supported by @posecraft/runtime',()=>{
 const doc=assertKernelDocument(assertDocument(createGameExample()));
 assert.equal(doc.game,undefined);
 assert.ok(!doc.requiredFeatures.includes('game-bindings'));
 assert.equal(supportsIllustration(doc,providers),true);
 const inspection=inspectSceneFeatures(doc);
 assert.equal(inspection.runtime,'illustration');
 const embed=createRuntimeEmbed(doc);
 assert.equal(embed.supported,true);
 assert.deepEqual(embed.packageEntries,['@posecraft/runtime','@posecraft/runtime/objects','@posecraft/runtime/kernel','@posecraft/runtime/locomotion']);
});

test('corner-shop repair quest executes in authored graph order on both controllers',()=>{
 const doc=createGameExample();
 for(const c of [new SceneController(doc),new IllustrationController(doc,providers)]){
  try{
   const events=[];
   c.subscribe(e=>events.push(e));
   const homeX=keeperX(c);
   c.dispatch('repair');
   step(c,10);
   assert.equal(c.frame().behavior.state,'repair_dialogue');
   assert.equal(lightOn(c),false,'light stays off until dialogue is acknowledged');
   assert.ok(Math.abs(keeperX(c)-homeX)>50,'Ona walked to the shop front');
   assert.equal(c.frame().actors.find(a=>a.id==='shopkeeper').state,'idle','Ona stands still while speaking');
   assert.equal(c.frame().speech?.length,1);
   assert.equal(c.frame().speech[0].id,'repair-ask');
   assert.match(c.frame().speech[0].text,/You fixed it/);
   const arrived=events.findIndex(e=>e.type==='actor.arrived'&&e.actor==='shopkeeper');
   const inspected=events.findIndex((e,i)=>i>arrived&&e.type==='actor.action.completed'&&e.actor==='shopkeeper');
   const dialogue=events.findIndex(e=>e.type==='actor.speech.requested'&&e.awaitAck);
   assert.ok(arrived>=0&&inspected>arrived&&dialogue>inspected,'arrive -> inspect -> dialogue order');

   // Dialogue stays pending until speech.continued is dispatched.
   step(c,2);
   assert.equal(c.frame().behavior.state,'repair_dialogue');
   assert.equal(lightOn(c),false);

   c.dispatch('speech.continued',{id:'repair-ask'});
   assert.equal(c.frame().speech,undefined);
   assert.equal(lightOn(c),true,'light turns on right after acknowledgement');
   step(c,1);
   assert.equal(c.frame().behavior.state,'repair_open_done');
   assert.equal(c.frame().behavior.variables.opened,true);
   assert.equal(c.frame().behavior.variables.busy,false);
   assert.ok(events.some(e=>e.type==='actor.action.completed'&&e.actor==='friend'));
  }finally{c.dispose();}
 }
});

test('corner-shop greet, explore, pet, light toggle, cancel and reduced motion work in the behavior graph',()=>{
 const doc=createGameExample();
 const c=new IllustrationController(doc,providers);
 try{
  const events=[];c.subscribe(e=>events.push(e));
  // Greet finishes cleanly and clears busy.
  c.dispatch('greet');assert.equal(c.frame().behavior.variables.busy,true);
  step(c,1.5);assert.equal(c.frame().behavior.state,'greet_done');assert.equal(c.frame().behavior.variables.busy,false);

  // Explore walks to shop front and bows; cancel mid-walk stops without arrival.
  c.dispatch('repair');step(c,9);c.dispatch('speech.continued',{id:'repair-ask'});step(c,1);
  c.dispatch('explore');step(c,.8);
  assert.equal(c.frame().actors.find(a=>a.id==='shopkeeper').state,'walk');
  const beforeCancel=events.length;
  c.dispatch('cancel');
  assert.equal(c.frame().behavior.state,'stopped');
  assert.equal(c.frame().behavior.variables.busy,false);
  const stopX=keeperX(c);
  step(c,2);
  assert.ok(Math.abs(keeperX(c)-stopX)<1e-6,'cancelled walk does not drift');
  assert.ok(!events.slice(beforeCancel).some(e=>e.type==='actor.arrived'),'cancelled walk never reports arrival');
  assert.ok(events.slice(beforeCancel).some(e=>e.type==='actor.command.cancelled'));

  // Pet Rusty plays paw -> bounce -> wag and clears gaze.
  c.dispatch('pet-rusty');
  assert.equal(c.frame().behavior.state,'pet_paw');
  step(c,4);
  assert.equal(c.frame().behavior.state,'pet_done');
  assert.equal(c.frame().behavior.variables.busy,false);

  // Light toggles off then back on via authored object commands.
  assert.equal(lightOn(c),true);
  c.dispatch('toggle-light');assert.equal(lightOn(c),false);step(c,1.6);assert.equal(c.frame().behavior.state,'light_done');
  c.dispatch('toggle-light');assert.equal(lightOn(c),true);step(c,1.6);assert.equal(c.frame().behavior.state,'light_done');

  // Direct pointer clicks via prop/object/actor bindings dispatch the matching events.
  c.pointer({binding:'click-light',phase:'click',x:700,y:244});assert.equal(lightOn(c),false);
  c.pointer({binding:'click-lamp',phase:'click',x:700,y:244});assert.equal(lightOn(c),true);
  c.pointer({binding:'click-rusty',phase:'click',x:325,y:404});assert.equal(c.frame().behavior.state,'pet_paw');
  c.pointer({binding:'click-sign',phase:'click',x:660,y:155});assert.equal(c.frame().behavior.state,'repair_walk');
 }finally{c.dispose();}

 // Reduced motion reaches repair dialogue synchronously via reducedMotion variable + immediate locomotion.
 const rm=new IllustrationController(doc,{...providers,reducedMotion:true});
 try{
  rm.setVariable('reducedMotion',true);
  rm.dispatch('repair');
  assert.equal(rm.frame().behavior.state,'repair_dialogue');
  assert.equal(rm.frame().speech?.[0]?.id,'repair-ask');
  assert.ok(keeperX(rm)>200);
  assert.equal(lightOn(rm),false);
  rm.dispatch('speech.continued',{id:'repair-ask'});
  assert.equal(rm.frame().behavior.state,'repair_open_done');
  assert.equal(rm.frame().behavior.variables.opened,true);
  assert.equal(lightOn(rm),true);
 }finally{rm.dispose();}
});

test('corner-shop is deterministic across controllers, cadences, cold/cached seek and semantic save/restore',()=>{
 const doc=createGameExample();
 const a=new SceneController(doc),b=new IllustrationController(doc,providers),slow=new IllustrationController(doc,providers),cold=new IllustrationController(doc,{...providers,checkpoints:false}),cached=new IllustrationController(doc,{...providers,checkpoints:{interval:.5}});
 try{
  for(const c of [a,b,slow,cold,cached])c.dispatch('repair');
  for(let i=0;i<600;i++){a.step(1/60);b.step(1/60);}
  for(let i=0;i<250;i++)slow.step(1/25);
  assert.deepEqual(comparable(b.frame()),comparable(a.frame()),'IllustrationController matches SceneController');
  assert.deepEqual(comparable(slow.frame()),comparable(b.frame()),'25 Hz matches 60 Hz');
  assert.deepEqual(comparable(cold.seek(10)),comparable(b.frame()),'cold seek matches stepped playback');
  for(const t of [4,2,10])cached.seek(t);
  assert.deepEqual(comparable(cached.frame()),comparable(b.frame()),'cached seek matches stepped playback');
  assert.ok(cached.checkpointStats().hits>=1);

  // frame() never mutates choreography state.
  const before=captureIllustrationState(b);
  for(let i=0;i<5;i++)b.frame();
  assert.deepEqual(captureIllustrationState(b),before);

  // Semantic snapshot/restore round trip on IllustrationController.
  b.dispatch('speech.continued',{id:'repair-ask'});
  step(b,1);
  const saved=JSON.parse(JSON.stringify(b.snapshot()));
  const restored=new IllustrationController(doc,providers);
  try{
   restored.dispatch('repair');
   restored.restore(saved);
   const norm=f=>{const c=comparable(f);delete c.behavior.transitions;return c;};
   assert.deepEqual(norm(restored.frame()),norm(b.frame()));
   assert.equal(restored.frame().behavior.variables.opened,true);
   assert.equal(lightOn(restored),true);
   assert.ok(Math.abs(keeperX(restored)-keeperX(b))<1e-6);
  }finally{restored.dispose();}
 }finally{for(const c of [a,b,slow,cold,cached])c.dispose();}
});

test('corner-shop compiles to a self-contained illustration website without Planck or Canvas',async()=>{
 await fs.mkdir(path.resolve('test-results'),{recursive:true});
 const out=await fs.mkdtemp(path.resolve('test-results/shop-compile-'));
 const manifest=await compileScene(createGameExample(),out);
 assert.equal(manifest.runtime,'illustration');
 const modules=manifest.files.flatMap(f=>f.modules);
 assert.ok(!modules.some(id=>/planck|\/physics\.js|\/recovery\.js|\/scene\.js|\/canvas\.js/.test(id)),`Unexpected modules: ${modules.join(', ')}`);
 assert.ok(modules.some(id=>id.endsWith('/behavior-kernel.js')));
 assert.ok(modules.some(id=>id.endsWith('/locomotion.js')));
 assert.ok(modules.some(id=>id.endsWith('/gaze.js')));
 assert.ok((await fs.readFile(path.join(out,'index.html'),'utf8')).includes('./runtime/illustration.js'));
});
