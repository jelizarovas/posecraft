import {walkScene,gazeScene,reservationScene} from './helpers/kernel-scenes.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {demoCatalog,createDemo} from '../examples/showcase.js';
import {createRuntimeEmbed,sceneHostInputs,inspectSceneFeatures} from '../src/scene-export.js';
import {supportsIllustration} from '../packages/runtime/src/index.js';
import {illustrationFeatures} from '../packages/runtime/src/features.js';
import {objectFeatures} from '../packages/runtime/src/objects.js';
import {propGameFeatures} from '../packages/runtime/src/prop-games.js';
import {fluidFeatures} from '../packages/runtime/src/fluid.js';
import {kernelFeatures} from '../packages/runtime/src/kernel.js';
import {locomotionFeatures} from '../packages/runtime/src/locomotion.js';
import {kernelNeeded} from '../src/kernel-refs.js';

const entryProviders={
 '@posecraft/runtime/features':illustrationFeatures,
 '@posecraft/runtime/objects':objectFeatures,
 '@posecraft/runtime/prop-games':propGameFeatures,
 '@posecraft/runtime/fluid':fluidFeatures,
 '@posecraft/runtime/kernel':kernelFeatures,
 '@posecraft/runtime/locomotion':locomotionFeatures,
};
const allFeatures={...illustrationFeatures,...objectFeatures,...propGameFeatures,...fluidFeatures,...kernelFeatures,...locomotionFeatures};

test('the npm embed agrees with the package about every demo scene',()=>{
 for(const {id} of demoCatalog.filter(d=>d.kind==='scene')){
  const scene=createDemo(id),embed=createRuntimeEmbed(scene);
  assert.equal(embed.supported,supportsIllustration(scene,allFeatures),id);
  assert.equal(embed.supported,embed.reasons.length===0,id);
  if(embed.supported){
   const matched=Object.assign({},...embed.packageEntries.map(entry=>entryProviders[entry]||{}));
   assert.equal(supportsIllustration(scene,matched),true,id);
   for(const entry of embed.packageEntries.filter(name=>entryProviders[name])){
    const without=Object.assign({},...embed.packageEntries.filter(name=>name!==entry).map(name=>entryProviders[name]||{}));
    assert.equal(supportsIllustration(scene,without),false,`${id} should need ${entry}`);
   }
   const needsFeatures=['contacts','motionLayers','actorBehaviors'].some(key=>key==='actorBehaviors'?scene.presentation!=='sequence'&&scene[key]?.length:scene[key]?.length);
   const needsPropGames=!!scene.objectGames?.length;
   const needsObjects=!!scene.objects?.length&&!needsPropGames;
   const needsFluid=!!scene.fluid;
   const needsKernel=kernelNeeded(scene);
   const needsLocomotion=!!scene.locomotion?.length;
   assert.equal(embed.packageEntries.includes('@posecraft/runtime/features'),needsFeatures,id);
   assert.equal(embed.code.includes('...illustrationFeatures'),needsFeatures,id);
   assert.equal(embed.packageEntries.includes('@posecraft/runtime/objects'),needsObjects,id);
   assert.equal(embed.code.includes('...objectFeatures'),needsObjects,id);
   assert.equal(embed.packageEntries.includes('@posecraft/runtime/prop-games'),needsPropGames,id);
   assert.equal(embed.code.includes('...propGameFeatures'),needsPropGames,id);
   assert.equal(embed.packageEntries.includes('@posecraft/runtime/fluid'),needsFluid,id);
   assert.equal(embed.code.includes('...fluidFeatures'),needsFluid,id);
   assert.equal(embed.packageEntries.includes('@posecraft/runtime/kernel'),needsKernel,id);
   assert.equal(embed.code.includes('...kernelFeatures'),needsKernel,id);
   assert.equal(embed.packageEntries.includes('@posecraft/runtime/locomotion'),needsLocomotion,id);
   assert.equal(embed.code.includes('...locomotionFeatures'),needsLocomotion,id);
  }
 }
});

test('objects, prop-games and fluid showcase scenes generate opt-in runtime embeds while physics, game and ensemble stay unsupported',()=>{
 const handoff=createRuntimeEmbed(createDemo('a-little-handoff'));
 assert.equal(handoff.supported,true);
 assert.deepEqual(handoff.packageEntries,['@posecraft/runtime','@posecraft/runtime/features','@posecraft/runtime/objects']);
 assert.match(handoff.code,/import \{ objectFeatures \} from '@posecraft\/runtime\/objects';/);
 assert.match(handoff.code,/\.\.\.objectFeatures/);

 const catchEmbed=createRuntimeEmbed(createDemo('game-of-catch'));
 assert.equal(catchEmbed.supported,true);
 assert.deepEqual(catchEmbed.packageEntries,['@posecraft/runtime','@posecraft/runtime/prop-games']);
 assert.match(catchEmbed.code,/import \{ propGameFeatures \} from '@posecraft\/runtime\/prop-games';/);
 assert.match(catchEmbed.code,/\.\.\.propGameFeatures/);

 const bottle=createRuntimeEmbed(createDemo('ship-in-a-bottle'));
 assert.equal(bottle.supported,true);
 assert.deepEqual(bottle.packageEntries,['@posecraft/runtime','@posecraft/runtime/fluid']);
 assert.match(bottle.code,/import \{ fluidFeatures \} from '@posecraft\/runtime\/fluid';/);
 assert.match(bottle.code,/\.\.\.fluidFeatures/);

 const shop=createRuntimeEmbed(createDemo('corner-shop'));
 assert.equal(shop.supported,true);
 assert.deepEqual(shop.packageEntries,['@posecraft/runtime','@posecraft/runtime/objects','@posecraft/runtime/kernel','@posecraft/runtime/locomotion']);
 assert.match(shop.code,/import \{ objectFeatures \} from '@posecraft\/runtime\/objects';/);
 assert.match(shop.code,/import \{ kernelFeatures, assertKernelDocument \} from '@posecraft\/runtime\/kernel';/);
 assert.match(shop.code,/import \{ locomotionFeatures \} from '@posecraft\/runtime\/locomotion';/);
 assert.match(shop.code,/assertKernelDocument\(scene\);/);

 for(const id of ['campfire-night','shake-and-settle','drop-lab','zero-gravity']){
  const unsupported=createRuntimeEmbed(createDemo(id));
  assert.equal(unsupported.supported,false,id);
  assert.ok(unsupported.reasons.length>0,id);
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

test('kernel scenes import the kernel entry and validate it; locomotion scenes add the locomotion entry',()=>{
 const look=createRuntimeEmbed(gazeScene());
 assert.equal(look.supported,true);assert.deepEqual(look.packageEntries,['@posecraft/runtime','@posecraft/runtime/kernel']);
 assert.match(look.code,/import \{ kernelFeatures, assertKernelDocument \} from '@posecraft\/runtime\/kernel';/);assert.match(look.code,/assertKernelDocument\(scene\);/);assert.match(look.code,/\.\.\.kernelFeatures/);
 const walk=createRuntimeEmbed(walkScene());assert.deepEqual(walk.packageEntries,['@posecraft/runtime','@posecraft/runtime/kernel','@posecraft/runtime/locomotion']);assert.match(walk.code,/\.\.\.locomotionFeatures/);
 const roles=createRuntimeEmbed(reservationScene());assert.deepEqual(roles.packageEntries,['@posecraft/runtime','@posecraft/runtime/features','@posecraft/runtime/kernel']);
 const plain=createRuntimeEmbed(createDemo('wwzard-desk'));assert.ok(!plain.packageEntries.includes('@posecraft/runtime/kernel'));assert.doesNotMatch(plain.code,/assertKernelDocument/);
 assert.ok(inspectSceneFeatures(walkScene()).features.includes('graph-locomotion'));assert.ok(inspectSceneFeatures(gazeScene()).features.includes('graph-kernel'));
});
