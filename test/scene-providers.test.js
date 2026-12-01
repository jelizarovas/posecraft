import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createDemo} from '../examples/showcase.js';
import {SceneController as CoreSceneController} from '../src/scene-controller.js';
import {SceneController,sceneProviders} from '../src/scene.js';
import {currentSceneProviders,loadSceneProviders} from '../src/scene-providers.js';

test('the core controller does not statically import ensemble or fluid code', () => {
  const source=readFileSync(new URL('../src/scene-controller.js',import.meta.url),'utf8');
  for(const module of ['ensemble.js','ensemble-legacy.js','bottle-fluid.js'])assert.ok(!source.includes(`/${module}'`),module);
  const worker=readFileSync(new URL('../src/worker-controller.js',import.meta.url),'utf8');
  assert.ok(!worker.includes("from './scene.js'"),'core worker client must use the core controller');
  const studio=readFileSync(new URL('../studio/main.js',import.meta.url),'utf8');
  for(const module of ['scene.js','worker.js','bottle-browser.js'])assert.ok(!new RegExp(`^import[^;]*from '\.\./src/${module.replace('.','\.')}'`,'m').test(studio),`Studio must not statically import ${module}`);
});

test('a plain scene needs no providers; ensemble and fluid scenes load theirs lazily', async () => {
  const starter=createDemo('light-and-shade');
  assert.deepEqual(currentSceneProviders(starter),{});
  assert.deepEqual(await loadSceneProviders(starter),{});
  new CoreSceneController(starter).step(1/60);
  const campfire=createDemo('campfire-night'),bottle=createDemo('ship-in-a-bottle');
  assert.throws(()=>new CoreSceneController(campfire),/ensemble provider/);
  assert.throws(()=>new CoreSceneController(bottle),/fluid provider/);
  const ensemble=await loadSceneProviders(campfire),fluid=await loadSceneProviders(bottle);
  assert.deepEqual(Object.keys(ensemble),['ensembleFactory']);assert.deepEqual(Object.keys(fluid),['fluidFactory']);
  assert.equal(ensemble.ensembleFactory,sceneProviders.ensembleFactory);assert.equal(fluid.fluidFactory,sceneProviders.fluidFactory);
  assert.deepEqual(currentSceneProviders(campfire),ensemble);
  for(const [doc,providers] of [[campfire,ensemble],[bottle,fluid]]){
    const lazy=new CoreSceneController(doc,providers),full=new SceneController(doc);
    for(let i=0;i<90;i++){lazy.step(1/60);full.step(1/60);}
    assert.deepEqual(lazy.frame(),full.frame());
  }
});
