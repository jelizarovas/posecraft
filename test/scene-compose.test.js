import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {resolveScene,isSceneOverlay,createLibrary,libraryHash,contentHash} from '../src/scene-compose.js';
import {splitScenes} from '../src/scene-overlay-export.js';
import {exportPortfolioOverlays,readScenes,PORTFOLIO_SCENES} from '../tools/export-portfolio-overlays.mjs';
import {exportScenePoster} from '../src/scene-poster.js';
import {assertDocument} from '../src/schema.js';
import {IllustrationController,mountIllustrationWithRenderer} from '../src/illustration-core.js';
import {illustrationProviders} from '../src/illustration-entry.js';

const root=fileURLToPath(new URL('../',import.meta.url));
const scenes=await readScenes(path.join(root,'releases'));
const exported=exportPortfolioOverlays(scenes);
const parse=file=>JSON.parse(exported.files[file]);
const libraries=()=>exported.libraries.map(({id})=>parse(`${id}.library.json`));
const overlay=name=>parse(`${name}.overlay.json`);

test('every portfolio overlay resolves to its full scene byte for byte, part order included',()=>{
  for(const name of PORTFOLIO_SCENES){
    const resolved=resolveScene(overlay(name),libraries());
    assert.equal(JSON.stringify(resolved),JSON.stringify(scenes[name]));
    assertDocument(resolved);
  }
  // Stories keeps palm-behind-cover and grip ordering from its own parts list.
  const stories=resolveScene(overlay('wwwzard-stories'),libraries()).packs.wwzard.parts.map(p=>p.id);
  assert.ok(stories.indexOf('reading-left-palm')<stories.indexOf('reading-right-grip'));
  assert.deepEqual(stories,scenes['wwwzard-stories'].packs.wwzard.parts.map(p=>p.id));
});

test('the portfolio repository copies resolve too, when present',async t=>{
  const dir=process.env.PORTFOLIO_SCENES||'C:/apps/jelizarovas.com/apps/portfolio/src/characters';
  try{await fs.access(path.join(dir,'wwwzard.scene.json'));}catch{t.skip(`no scenes at ${dir}`);return;}
  const result=exportPortfolioOverlays(await readScenes(dir));
  assert.equal(Object.keys(result.files).length,6);
});

test('the character is defined once: a library edit reaches every scene that inherits the part',()=>{
  const libs=libraries(),character=libs.find(l=>l.id==='wwwzard.character');
  const hat=character.packs.wwzard.parts.find(p=>p.id==='hat-crown');hat.fill='#123456';
  const edited=createLibrary(character.id,character.packs);
  const others=libs.filter(l=>l!==character);
  for(const name of PORTFOLIO_SCENES){
    const o=overlay(name);o.libraries[edited.id]=edited.hash;
    assert.equal(resolveScene(o,[edited,...others]).packs.wwzard.parts.find(p=>p.id==='hat-crown').fill,'#123456',name);
  }
});

test('overlays only carry what differs from the library',()=>{
  const contact=overlay('wwwzard-contact').scene.packs.wwzard;
  assert.equal(contact.$library,'wwwzard.character');
  assert.deepEqual(contact.parts.filter(p=>typeof p!=='string').map(p=>p.$inherit),['right-sleeve','right-cuff','right-hand','right-thumb','left-sleeve','left-sleeve-shadow']);
  for(const part of contact.parts.filter(p=>typeof p!=='string'))assert.deepEqual(Object.keys(part),['$inherit','spatial'],'Contact overrides only spatial morph data');
  assert.deepEqual(overlay('wwwzard').scene.packs.keyboard,{$library:'wwwzard.desk',$pack:'keyboard'});
  assert.ok(!('wwwzard.desk' in overlay('wwwzard-stories').libraries),'Stories does not load the desk library');
});

test('library hashes are content hashes and mismatches are errors',()=>{
  const libs=libraries(),[character]=libs;
  assert.match(character.hash,/^h64-[0-9a-f]{16}$/);
  assert.equal(libraryHash(character),character.hash);
  assert.notEqual(contentHash('a'),contentHash('b'));
  const tampered=structuredClone(character);tampered.packs.wwzard.joints[0].x+=1;
  assert.throws(()=>resolveScene(overlay('wwwzard'),[tampered,libs[1]]),/library "wwwzard\.character" declares hash h64-\w+ but its content hashes to h64-\w+; it was edited after export/);
  const rehashed=createLibrary(character.id,tampered.packs);
  assert.throws(()=>resolveScene(overlay('wwwzard'),[rehashed,libs[1]]),/library "wwwzard\.character" is h64-\w+, but the overlay was exported against h64-\w+/);
  assert.throws(()=>resolveScene(overlay('wwwzard'),[character]),/library "wwwzard\.desk" \(h64-\w+\) was not supplied/);
  assert.doesNotThrow(()=>resolveScene(overlay('wwwzard-stories'),{character,unused:libs[1]}),'libraries may be an object and include extras');
});

test('malformed overlays fail with the path of the problem',()=>{
  const libs=libraries(),bad=mutate=>{const o=overlay('wwwzard-stories');mutate(o);return ()=>resolveScene(o,libs);};
  assert.throws(()=>resolveScene(scenes.wwwzard,libs),/Scene overlay root: expected \{format:"posecraft-scene-overlay",version:1\}/);
  assert.throws(bad(o=>{o.version=2;}),/Scene overlay root/);
  assert.throws(bad(o=>{delete o.libraries;}),/Scene overlay libraries: must map library ids to hashes/);
  assert.throws(bad(o=>{o.scene.packs.wwzard.$library='nope';}),/packs\.wwzard: references library "nope", which the overlay does not declare/);
  assert.throws(bad(o=>{o.scene.packs.wwzard.$pack='nope';}),/packs\.wwzard: library "wwwzard\.character" has no pack "nope"/);
  assert.throws(bad(o=>{o.scene.packs.wwzard.parts[0]='missing-part';}),/packs\.wwzard\.parts\[0\]: library has no item "missing-part"/);
  assert.throws(bad(o=>{o.scene.packs.wwzard.joints.push('root');}),/packs\.wwzard\.joints\[\d+\]: duplicate id "root"/);
  assert.throws(bad(o=>{o.scene.packs.wwzard.joints[0]={$inherit:'root',id:'other'};}),/cannot change its id/);
  assert.throws(bad(o=>{o.scene.packs.wwzard.joints[0]={x:1};}),/packs\.wwzard\.joints\[0\]: expected a library id/);
  assert.throws(bad(o=>{o.scene.packs.wwzard.clips.reading={$inherit:true};}),/packs\.wwzard\.clips\.reading: \$inherit has no library value at this path/);
  assert.throws(bad(o=>{o.scene.behaviorGraph.$extra=1;}),/scene\.behaviorGraph: reserved key "\$extra"/);
  assert.throws(bad(o=>{o.scene.packs.wwzard.joints[1]={$inherit:'torso',$x:1};}),/reserved key "\$x" in a patch/);
});

test('the resolved scene shares no objects with the overlay or libraries',()=>{
  const libs=libraries(),o=overlay('wwwzard-contact'),before=JSON.stringify([o,libs]);
  const scene=resolveScene(o,libs);
  scene.packs.wwzard.parts[0].fill='red';scene.packs.keyboard.parts[0].fill='red';scene.packs.wwzard.joints[0].x=999;scene.behaviorGraph.nodes=[];
  assert.equal(JSON.stringify([o,libs]),before);
  assert.equal(isSceneOverlay(o),true);assert.equal(isSceneOverlay(scenes.wwwzard),false);
});

test('splitScenes refuses a plan whose base lacks the pack',()=>{
  assert.throws(()=>splitScenes(scenes,{character:{id:'x',pack:'wwzard',base:'nope'}}),/Base scene nope has no pack wwzard/);
});

test('posters of resolved scenes are byte-identical to posters of the full scenes',async()=>{
  for(const name of PORTFOLIO_SCENES){
    const full=await exportScenePoster(scenes[name]),resolved=await exportScenePoster(resolveScene(overlay(name),libraries()));
    assert.equal(resolved.mode,full.mode,name);assert.equal(resolved.idPrefix,full.idPrefix);
    assert.equal(resolved.svg,full.svg,name);
    assert.deepEqual(resolved.variants,full.variants,name);
  }
});

// A minimal browser environment for mountIllustrationWithRenderer.
function withFakeDom(run,{reduced=false}={}){
  const saved={},frames=[];
  for(const key of ['matchMedia','requestAnimationFrame','cancelAnimationFrame','document','IntersectionObserver','ResizeObserver'])saved[key]=globalThis[key];
  globalThis.matchMedia=()=>({matches:reduced,addEventListener(){},removeEventListener(){}});
  globalThis.requestAnimationFrame=fn=>{frames.push(fn);return frames.length;};globalThis.cancelAnimationFrame=()=>{};
  globalThis.document={hidden:false,addEventListener(){},removeEventListener(){}};
  delete globalThis.IntersectionObserver;delete globalThis.ResizeObserver;
  const renderer=(element,document,frame)=>{const r={frames:[frame],update(frame){r.frames.push(frame);},dispose(){r.disposed=true;}};renderer.last=r;return r;};
  try{return run({frames,renderer});}finally{for(const [key,value] of Object.entries(saved))if(value===undefined)delete globalThis[key];else globalThis[key]=value;}
}
const strip=frame=>JSON.parse(JSON.stringify(frame));

test('mount adopts a prebuilt controller: same frames, reduced motion, ownership and disposal',async()=>{
  for(const name of PORTFOLIO_SCENES){
    const scene=resolveScene(overlay(name),libraries()),{mountPointers,...providers}=await illustrationProviders(scene),night=scene.actors.find(a=>scene.packs[a.pack].inputs?.night)?.id;
    for(const reduced of [false,true])withFakeDom(({frames,renderer})=>{
      const fresh=mountIllustrationWithRenderer({},scene,renderer,{...providers,hostMotion:false}),freshRenderer=renderer.last;
      const controller=new IllustrationController(scene,providers);
      const adopted=mountIllustrationWithRenderer({},scene,renderer,{...providers,hostMotion:false,controller}),adoptedRenderer=renderer.last;
      assert.equal(adopted.controller,controller);assert.equal(controller.reducedMotion,reduced,`${name}: the mount applies its reduced-motion policy`);
      assert.deepEqual(strip(adoptedRenderer.frames[0]),strip(freshRenderer.frames[0]),`${name} first frame, reduced=${reduced}`);
      if(night){fresh.setInput(night,'night',1);adopted.setInput(night,'night',1);}
      for(let i=0;i<20&&frames.length;i++)frames.shift()(i*16);
      assert.deepEqual(strip(controller.frame()),strip(fresh.controller.frame()),`${name} after steps, reduced=${reduced}`);
      assert.throws(()=>mountIllustrationWithRenderer({},scene,renderer,{...providers,controller}),/options.controller: use a new controller of this document, providers and stepRate/,'a controller mounts once');
      adopted.dispose();assert.equal(controller.playing,false,'the player disposes the adopted controller');assert.equal(controller.listeners.size,0);assert.equal(adoptedRenderer.disposed,true);
      assert.throws(()=>mountIllustrationWithRenderer({},scene,renderer,{...providers,controller}),/options.controller: use a new controller of this document, providers and stepRate/);
      fresh.dispose();
    },{reduced});
  }
});

test('mount rejects a prebuilt controller from another document, providers or step rate',async()=>{
  const scene=resolveScene(overlay("wwwzard"),libraries()),{mountPointers,...providers}=await illustrationProviders(scene);
  withFakeDom(({renderer})=>{
    assert.throws(()=>mountIllustrationWithRenderer({},structuredClone(scene),renderer,{...providers,controller:new IllustrationController(scene,providers)}),/options.controller: use a new controller of this document, providers and stepRate/);
    assert.throws(()=>mountIllustrationWithRenderer({},scene,renderer,{...providers,motionLayerSolver:frame=>frame,controller:new IllustrationController(scene,providers)}),/options.controller: use a new controller of this document, providers and stepRate/);
    assert.throws(()=>mountIllustrationWithRenderer({},scene,renderer,{...providers,stepRate:240,controller:new IllustrationController(scene,providers)}),/options.controller: use a new controller of this document, providers and stepRate/);
    assert.throws(()=>mountIllustrationWithRenderer({},scene,renderer,{...providers,controller:{document:scene}}),/options.controller: use a new controller of this document, providers and stepRate/);
    const ok=mountIllustrationWithRenderer({},scene,renderer,{...providers,stepRate:240,controller:new IllustrationController(scene,{...providers,stepRate:240})});ok.dispose();
  });
});
