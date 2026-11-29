import test from 'node:test';
import assert from 'node:assert/strict';
import {demoCatalog,createDemo} from '../examples/showcase.js';
import {createRuntimeEmbed,sceneHostInputs} from '../src/scene-export.js';
import {supportsIllustration} from '../packages/runtime/src/index.js';
import {illustrationFeatures} from '../packages/runtime/src/features.js';

test('the npm embed agrees with the package about every demo scene',()=>{
 for(const {id} of demoCatalog.filter(d=>d.kind==='scene')){
  const scene=createDemo(id),embed=createRuntimeEmbed(scene);
  assert.equal(embed.supported,supportsIllustration(scene,illustrationFeatures),id);
  assert.equal(embed.supported,embed.reasons.length===0,id);
  if(embed.supported){
   const needsFeatures=['contacts','motionLayers','actorBehaviors'].some(key=>scene[key]?.length);
   assert.equal(embed.packageEntries.includes('@posecraft/runtime/features'),needsFeatures,id);
   assert.equal(embed.code.includes('...illustrationFeatures'),needsFeatures,id);
  }
 }
});

test('host inputs exclude events the graph only raises internally',()=>{
 const desk=sceneHostInputs(createDemo('wwzard-desk'));
 for(const event of ['visitor','open-laptop','close-laptop','quiet'])assert.ok(desk.events.includes(event),event);
 for(const event of ['work-done','choose-laptop'])assert.ok(!desk.events.includes(event),event);
 assert.equal(typeof desk.variables.mood,'number');
 const stories=sceneHostInputs(createDemo('wwwzard-stories'));
 assert.deepEqual(stories.events.sort(),['turn-page','visitor']);
});

test('canvas scenes import the canvas entry and the embed sizes its host from bounds',()=>{
 const scene={...createDemo('light-and-shade'),renderer:'canvas'},embed=createRuntimeEmbed(scene,{elementId:'hero'});
 assert.ok(embed.packageEntries.includes('@posecraft/runtime/canvas'));
 assert.match(embed.code,/mountRenderer/);
 assert.match(embed.css,/#hero \{ width: 100%; aspect-ratio: 800 \/ 450; \}/);
});
