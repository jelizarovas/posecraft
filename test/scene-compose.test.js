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
const overlay=name=>JSON.parse(exported.overlays[name]);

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
  globalThis.document={hidden:false,addEventListener(){},removeEventListener(){}};globalThis.addEventListener??=()=>{};globalThis.removeEventListener??=()=>{};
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
      assert.throws(()=>mountIllustrationWithRenderer({},scene,renderer,{...providers,controller}),/Invalid options\.controller/,'a controller mounts once');
      adopted.dispose();assert.equal(controller.playing,false,'the player disposes the adopted controller');assert.equal(controller.listeners.size,0);assert.equal(adoptedRenderer.disposed,true);
      assert.throws(()=>mountIllustrationWithRenderer({},scene,renderer,{...providers,controller}),/Invalid options\.controller/);
      fresh.dispose();
    },{reduced});
  }
});

test('mount rejects a prebuilt controller from another document, providers or step rate',async()=>{
  const scene=resolveScene(overlay("wwwzard"),libraries()),{mountPointers,...providers}=await illustrationProviders(scene);
  withFakeDom(({renderer})=>{
    assert.throws(()=>mountIllustrationWithRenderer({},structuredClone(scene),renderer,{...providers,controller:new IllustrationController(scene,providers)}),/Invalid options\.controller/);
    assert.throws(()=>mountIllustrationWithRenderer({},scene,renderer,{...providers,motionLayerSolver:frame=>frame,controller:new IllustrationController(scene,providers)}),/Invalid options\.controller/);
    assert.throws(()=>mountIllustrationWithRenderer({},scene,renderer,{...providers,stepRate:240,controller:new IllustrationController(scene,providers)}),/Invalid options\.controller/);
    assert.throws(()=>mountIllustrationWithRenderer({},scene,renderer,{...providers,controller:{document:scene}}),/Invalid options\.controller/);
    const ok=mountIllustrationWithRenderer({},scene,renderer,{...providers,stepRate:240,controller:new IllustrationController(scene,{...providers,stepRate:240})});ok.dispose();
  });
});

const wwwzard=async()=>{const scene=resolveScene(overlay('wwwzard'),libraries()),{mountPointers,...providers}=await illustrationProviders(scene);return {scene,providers,mountPointers};};
const INVALID=/Invalid options\.controller/;

test('a live player\'s controller cannot be mounted a second time',async()=>{
  const {scene,providers}=await wwwzard();
  withFakeDom(({renderer})=>{
    const first=mountIllustrationWithRenderer({},scene,renderer,{...providers,hostMotion:false});
    assert.equal(first.controller.source,null,'any mount clears source');
    assert.throws(()=>mountIllustrationWithRenderer({},scene,renderer,{...providers,controller:first.controller}),INVALID);
    assert.equal(first.controller.playing,true,'the rejected mount leaves the live controller alone');
    first.dispose();
  });
});

test('options.controller compares the effective step rate and rejects invalid step rates',async()=>{
  const {scene,providers}=await wwwzard();
  withFakeDom(({renderer})=>{
    assert.throws(()=>mountIllustrationWithRenderer({},scene,renderer,{...providers,controller:new IllustrationController(scene,{...providers,stepRate:240})}),INVALID,'240 vs the default 120');
    for(const stepRate of [0,null,'120',NaN,1000])assert.throws(()=>mountIllustrationWithRenderer({},scene,renderer,{...providers,stepRate,controller:new IllustrationController(scene,providers)}),INVALID,String(stepRate));
    mountIllustrationWithRenderer({},scene,renderer,{...providers,stepRate:120,controller:new IllustrationController(scene,providers)}).dispose();
    mountIllustrationWithRenderer({},scene,renderer,{...providers,controller:new IllustrationController(scene,{...providers,stepRate:120})}).dispose();
  });
});

test('options.controller providers must match in both directions; mount-only hooks are not providers',async()=>{
  const {scene,providers}=await wwwzard();
  const hooks={mountPointers:()=>()=>{},mountBottleControls:()=>({dispose(){}})};
  const built=new IllustrationController(scene,{...providers,...hooks});
  for(const key of Object.keys(hooks))assert.ok(!(key in built.providers),`${key} stays out of controller.providers`);
  withFakeDom(({renderer})=>{
    assert.throws(()=>mountIllustrationWithRenderer({},scene,renderer,{...providers,controller:new IllustrationController(scene,{...providers,motionLayerSolver:frame=>frame})}),INVALID,'an extra provider on the controller');
    assert.throws(()=>mountIllustrationWithRenderer({},scene,renderer,{...providers,gazeFactory:class{},controller:new IllustrationController(scene,providers)}),INVALID,'an extra provider on the mount');
    mountIllustrationWithRenderer({},scene,renderer,{...providers,...hooks,hostMotion:false,controller:built}).dispose();
  });
});

test('options.controller rejects a controller that has stepped or was paused',async()=>{
  const {scene,providers}=await wwwzard();
  withFakeDom(({renderer})=>{
    const stepped=new IllustrationController(scene,providers);stepped.step(.05);
    assert.throws(()=>mountIllustrationWithRenderer({},scene,renderer,{...providers,controller:stepped}),INVALID);
    const paused=new IllustrationController(scene,providers);paused.pause();
    assert.throws(()=>mountIllustrationWithRenderer({},scene,renderer,{...providers,controller:paused}),INVALID);
    const resumed=new IllustrationController(scene,providers);resumed.pause();resumed.play();
    mountIllustrationWithRenderer({},scene,renderer,{...providers,controller:resumed}).dispose();
  });
});

test('a mount that fails after adoption disposes the controller, which cannot be adopted again',async()=>{
  const {scene,providers}=await wwwzard();
  withFakeDom(({renderer})=>{
    const controller=new IllustrationController(scene,providers),failing=()=>{throw new Error('renderer failed');};
    assert.throws(()=>mountIllustrationWithRenderer({},scene,failing,{...providers,controller,onEvent(){}}),/renderer failed/);
    assert.equal(controller.source,null);assert.equal(controller.playing,false);assert.equal(controller.listeners.size,0);
    assert.throws(()=>mountIllustrationWithRenderer({},scene,renderer,{...providers,controller}),INVALID);
    const own=[];assert.throws(()=>mountIllustrationWithRenderer({},scene,renderer,{...providers,onEvent(){},mountPointers:(e,d,c)=>{own.push(c);throw new Error('pointers failed');}}),/pointers failed/);
    assert.equal(own[0].playing,false,'a controller the mount built is disposed too');assert.equal(renderer.last.disposed,true,'and so is its renderer');
  });
});

test('scroll bindings validate and bind against the controller document',async()=>{
  const {scene,providers}=await wwwzard(),actor=scene.actors[0],clip=Object.keys(scene.packs[actor.pack].clips)[0];
  withFakeDom(({renderer})=>{
    const controller=new IllustrationController(scene,providers),id=actor.id;
    actor.id='renamed-after-build';// a documented misuse: the mount must still use the document the controller runs
    try{
      const player=mountIllustrationWithRenderer({},scene,renderer,{...providers,hostMotion:false,controller,scroll:{mode:'authored',clips:[{actor:id,clip}]}});
      assert.equal(controller.playing,false,'authored scroll pauses the adopted controller');player.dispose();
    }finally{actor.id=id;}
    const prebuilt=new IllustrationController(scene,providers);
    assert.throws(()=>mountIllustrationWithRenderer({},scene,renderer,{...providers,controller:prebuilt,scroll:{mode:'authored',clips:[{actor:'missing',clip}]}}),/scroll\.clips\.0/);
    assert.equal(prebuilt.playing,true,'an invalid scroll config leaves the prebuilt controller untouched');assert.equal(prebuilt.source,scene);
    mountIllustrationWithRenderer({},scene,renderer,{...providers,controller:prebuilt}).dispose();
    assert.throws(()=>mountIllustrationWithRenderer({},scene,renderer,{...providers,scroll:{mode:'authored',clips:[{actor:id,clip}],source:'window'}}),/Scroll source must be a window or scrollable element/);
  });
});

test('an invalid scroll config or source leaves the host\'s existing children intact',async()=>{
  const {scene,providers}=await wwwzard(),actor=scene.actors[0],clip=Object.keys(scene.packs[actor.pack].clips)[0];
  withFakeDom(()=>{
    const host=()=>({children:['poster'],replaceChildren(...nodes){this.children=nodes;}});
    let rendered=0;const render=element=>{rendered++;element.replaceChildren('svg');return {update(){},dispose(){element.replaceChildren();}};};
    for(const scroll of [{mode:'authored',clips:[{actor:'missing',clip}]},{mode:'live'},{mode:'authored',clips:[{actor:actor.id,clip}],source:'window'},'yes'])
      for(const prebuilt of [false,true]){
        const element=host(),controller=prebuilt?new IllustrationController(scene,providers):undefined;
        assert.throws(()=>mountIllustrationWithRenderer(element,scene,render,{...providers,hostMotion:false,scroll,...(prebuilt?{controller}:{})}));
        assert.deepEqual(element.children,['poster'],`host children survive, prebuilt=${prebuilt}`);
        if(controller){assert.equal(controller.source,scene);assert.equal(controller.playing,true);}
      }
    assert.equal(rendered,0,'nothing renders before the scroll options validate');
    // The default scroll comes from the controller's document, not the caller's object.
    const controller=new IllustrationController(scene,providers),saved=scene.scroll;scene.scroll={mode:'live'};
    try{const element=host(),player=mountIllustrationWithRenderer(element,scene,render,{...providers,hostMotion:false,controller});assert.deepEqual(element.children,['svg']);player.dispose();}
    finally{if(saved===undefined)delete scene.scroll;else scene.scroll=saved;}
  });
});

test('invalid options.controller values throw the contract error',async()=>{
  const {scene,providers}=await wwwzard();
  withFakeDom(({renderer})=>{
    const fake={document:scene,providers,stepRate:120,time:0,accumulator:0,playing:true,source:scene,log:[],dispose(){}};
    for(const controller of [false,0,'',NaN,null,true,{},fake,Object.create(IllustrationController.prototype)])
      assert.throws(()=>mountIllustrationWithRenderer({},scene,renderer,{...providers,controller}),INVALID,String(controller));
    const sub=new IllustrationController(scene,providers);sub.step(sub.stepSize/2);assert.equal(sub.time,0);
    assert.throws(()=>mountIllustrationWithRenderer({},scene,renderer,{...providers,controller:sub}),INVALID,'a sub-stepped controller');
  });
});

test('a disposed controller stays disposed and cannot be adopted, even after play()',async()=>{
  const {scene,providers}=await wwwzard();
  withFakeDom(({renderer})=>{
    const controller=new IllustrationController(scene,providers);controller.dispose();controller.play();
    assert.equal(controller.playing,false);assert.equal(controller.source,null);
    assert.throws(()=>mountIllustrationWithRenderer({},scene,renderer,{...providers,controller}),INVALID);
  });
});

test('createIllustrationController ignores mount-only options, so the same options object works for both',async()=>{
  const {scene,providers}=await wwwzard();
  withFakeDom(({renderer})=>{
    const options={...providers,label:'Wwwzard',autoplay:false,hostMotion:false,onEvent(){},onError(){},scroll:undefined,host:{},reducedMotion:false};
    const controller=new IllustrationController(scene,options);
    for(const key of ['label','autoplay','hostMotion','onEvent','onError','scroll','host'])assert.ok(!(key in controller.providers),key);
    mountIllustrationWithRenderer({},scene,renderer,{...options,controller}).dispose();
  });
});

test('pre-mount calls match a fresh mount without reduced motion and are refused with it',async()=>{
  const {scene,providers}=await wwwzard(),wz=scene.actors.find(a=>scene.packs[a.pack].inputs?.night)||scene.actors[0];
  const [inputName,spec]=Object.entries(scene.packs[wz.pack].inputs).find(([,s])=>s.type==='number');
  const calls={
    setInput:c=>c.setInput(wz.id,inputName,spec.max),
    dispatch:c=>c.dispatch('visitor',{}),
    interact:c=>c.interact(scene.actors[0].id,'tap',1),
    setVariable:c=>c.setVariable('mood',2),
    'setInput, then dispatch, interact and setVariable':c=>{c.setInput(wz.id,inputName,spec.max);c.dispatch('visitor',{});c.interact(scene.actors[0].id,'pet',1);c.setVariable('mood',0);},
    'two inputs':c=>{c.setInput(wz.id,inputName,spec.max);c.setInput(wz.id,inputName,spec.min);},
  };
  for(const [name,call] of Object.entries(calls))for(const [built,reduced] of [[false,true],[false,false],[true,false],[true,true]])withFakeDom(({renderer})=>{
    const fresh=mountIllustrationWithRenderer({},scene,renderer,{...providers,hostMotion:false,reducedMotion:reduced});call(fresh);
    const controller=new IllustrationController(scene,{...providers,reducedMotion:built}),events=[];controller.subscribe(e=>events.push(e.type));call(controller);const seen=events.length,log=JSON.stringify(controller.log);
    const label=`${name}: built reduced=${built}, mount reduced=${reduced}`,mount=()=>mountIllustrationWithRenderer({},scene,renderer,{...providers,hostMotion:false,reducedMotion:reduced,controller});
    if(built||reduced){
      // Reduced motion settles pre-mount calls differently, so a controller with recorded calls is refused and left untouched.
      assert.throws(mount,INVALID,label);assert.equal(controller.source,scene,`${label}: still adoptable state`);assert.equal(JSON.stringify(controller.log),log,`${label}: log untouched`);assert.equal(events.length,seen);return;
    }
    mount();
    assert.deepEqual(strip(renderer.last.frames[0]),strip(fresh.controller.frame()),label);
    assert.equal(events.length,seen,`${label}: pre-mount listeners do not receive events twice`);
    assert.deepEqual(strip(controller.log),strip(fresh.controller.log),`${label}: the log matches the player's`);
  });
});

test('input set before mount settles under the mount\'s reduced-motion policy',async()=>{
  for(const name of PORTFOLIO_SCENES){
    const scene=resolveScene(overlay(name),libraries()),{mountPointers,...providers}=await illustrationProviders(scene),night=scene.actors.find(a=>scene.packs[a.pack].inputs?.night)?.id;
    if(!night)continue;
    for(const reduced of [true,false])withFakeDom(({renderer})=>{
      const fresh=mountIllustrationWithRenderer({},scene,renderer,{...providers,hostMotion:false});fresh.setInput(night,'night',1);const freshRenderer=renderer.last;
      const controller=new IllustrationController(scene,providers);controller.setInput(night,'night',1);
      if(reduced){assert.throws(()=>mountIllustrationWithRenderer({},scene,renderer,{...providers,hostMotion:false,controller}),INVALID,name);return;}
      mountIllustrationWithRenderer({},scene,renderer,{...providers,hostMotion:false,controller});
      assert.deepEqual(strip(renderer.last.frames[0]),strip(freshRenderer.frames.at(-1)),`${name} reduced=${reduced}`);
    },{reduced});
  }
});

const SCENE_ERROR=/^Scene overlay /;
const parsedOverlay=(name,mutate)=>{const text=JSON.stringify(overlay(name));const o=JSON.parse(text);mutate?.(o);return JSON.parse(JSON.stringify(o).replaceAll('"__PROTO__"','"__proto__"'));};
const prototypesIntact=value=>{if(!value||typeof value!=='object')return true;const proto=Object.getPrototypeOf(value);if(proto!==Object.prototype&&proto!==Array.prototype)return false;return Object.values(value).every(prototypesIntact);};

test('prototype keys are rejected with the path, and inherited members are never library values',()=>{
  const libs=libraries(),run=o=>()=>resolveScene(o,libs);
  for(const key of ['__PROTO__','constructor','prototype']){
    const shown=key==='__PROTO__'?'__proto__':key;
    assert.throws(run(parsedOverlay('wwwzard-stories',o=>{o.scene[key]={polluted:true};})),new RegExp(String.raw`Scene overlay scene: unsafe key "${shown}"`),'top-level scene');
    assert.throws(run(parsedOverlay('wwwzard-stories',o=>{o.scene.behaviorGraph[key]={polluted:true};})),new RegExp(String.raw`scene\.behaviorGraph: unsafe key "${shown}"`),'nested object');
    assert.throws(run(parsedOverlay('wwwzard-stories',o=>{o.scene.packs.wwzard[key]={polluted:true};})),new RegExp(String.raw`packs\.wwzard: unsafe key "${shown}"`),'derived pack');
    assert.throws(run(parsedOverlay('wwwzard-contact',o=>{o.scene.packs.wwzard.parts.find(p=>typeof p!=='string')[key]={polluted:true};})),new RegExp(String.raw`packs\.wwzard\.parts\[\d+\]: unsafe key "${shown}" in a patch`),'merge patch');
    assert.throws(run(parsedOverlay('wwwzard-contact',o=>{o.scene.packs.wwzard.parts.find(p=>typeof p!=='string').spatial={[key]:{polluted:true}};})),new RegExp(String.raw`unsafe key "${shown}" in a patch`),'nested merge patch');
    assert.throws(run(parsedOverlay('wwwzard-stories',o=>{o.scene.packs[key]=o.scene.packs.wwzard;})),new RegExp(String.raw`Scene overlay packs: unsafe key "${shown}"`),'pack id');
  }
  for(const key of ['toString','valueOf','hasOwnProperty','isPrototypeOf']){
    assert.throws(run(parsedOverlay('wwwzard-stories',o=>{o.scene.packs.wwzard[key]={$inherit:true};})),new RegExp(String.raw`packs\.wwzard\.${key}: \$inherit has no library value at this path`));
    assert.throws(run(parsedOverlay('wwwzard-stories',o=>{o.scene.packs.wwzard.clips={...o.scene.packs.wwzard.clips,[key]:{$inherit:true}};})),/\$inherit has no library value at this path/);
  }
  assert.equal({}.polluted,undefined);
});

test('reserved keys and $inherit inside arrays are checked, not ignored',()=>{
  const libs=libraries(),run=mutate=>()=>resolveScene(parsedOverlay('wwwzard-contact',mutate),libs);
  assert.throws(run(o=>{o.scene.behaviorGraph.nodes=[{$extra:1}];}),/scene\.behaviorGraph\.nodes\[0\]: reserved key "\$extra"/);
  assert.throws(run(o=>{o.scene.behaviorGraph.nodes=[[{$inherit:true}]];}),/scene\.behaviorGraph\.nodes\[0\]\[0\]: \$inherit has no library value at this path/);
  assert.throws(run(o=>{o.scene.packs.wwzard.parts.find(p=>typeof p!=='string').spatial={list:[{$inherit:true}]};}),/spatial\.list\[0\]: \$inherit has no library value/,'arrays inside a merge patch');
  assert.throws(run(o=>{o.scene.packs.wwzard.parts.find(p=>typeof p!=='string').spatial={list:[{$x:1}]};}),/spatial\.list\[0\]: reserved key "\$x"/);
});

test('malformed library items and very deep nesting fail with the path',()=>{
  const libs=libraries(),character=libs.find(l=>l.id==='wwwzard.character'),others=libs.filter(l=>l!==character);
  for(const bad of [null,7,'x',[],{},{id:7},{id:null,layer:1}]){
    const packs=structuredClone(character.packs);packs.wwzard.parts[2]=bad;
    const edited=createLibrary(character.id,packs),o=overlay('wwwzard-contact');o.libraries[edited.id]=edited.hash;
    assert.throws(()=>resolveScene(o,[edited,...others]),/Scene overlay packs\.wwzard\.parts library item \[2\]: expected an object with an id/);
  }
  let deep=1;for(let i=0;i<10000;i++)deep={a:deep};
  assert.throws(()=>{const o=overlay('wwwzard-stories');o.scene.deep=deep;return resolveScene(o,libs);},/Scene overlay scene\.deep(\.a)*: nesting deeper than 256 levels/);
  let array=1;for(let i=0;i<10000;i++)array=[array];
  assert.throws(()=>{const o=overlay('wwwzard-stories');o.scene.deep=array;return resolveScene(o,libs);},/nesting deeper than 256 levels/);
  let patch=1;for(let i=0;i<10000;i++)patch={a:patch};
  assert.throws(()=>{const o=overlay('wwwzard-contact');o.scene.packs.wwzard.parts.find(p=>typeof p!=='string').spatial=patch;return resolveScene(o,libs);},/nesting deeper than 256 levels/);
  let ok=1;for(let i=0;i<200;i++)ok={a:ok};
  assert.doesNotThrow(()=>resolveScene(parsedOverlay('wwwzard-stories',o=>{o.scene.deep=ok;}),libs),'200 levels resolve');
});

test('fuzz: hostile keys anywhere in an overlay produce path-named errors and never alter prototypes',()=>{
  const libs=libraries();let seed=0x2f6e2b1;
  const rand=()=>((seed=Math.imul(seed^seed>>>15,0x2c1b3c6d)+0x6d2b79f5|0)>>>0)/4294967296,pick=list=>list[Math.floor(rand()*list.length)];
  const KEYS=['__PROTO__','constructor','prototype','toString','valueOf','hasOwnProperty','$inherit','$x','$library','$pack','spatial','fill','id','a'];
  const value=depth=>{const r=rand();if(depth>3||r<.3)return pick([null,1,'s',true,{$inherit:true}]);if(r<.5)return Array.from({length:1+Math.floor(rand()*3)},()=>value(depth+1));return Object.fromEntries(Array.from({length:1+Math.floor(rand()*3)},()=>[pick(KEYS),value(depth+1)]));};
  const sites=[
    (o,v)=>{o.scene[pick(KEYS)]=v;},
    (o,v)=>{o.scene.behaviorGraph[pick(KEYS)]=v;},
    (o,v)=>{o.scene.packs.wwzard[pick(KEYS.filter(k=>k!=='$library'&&k!=='$pack'))]=v;},
    (o,v)=>{const part=o.scene.packs.wwzard.parts.find(p=>typeof p!=='string');part[pick(KEYS.filter(k=>k!=='$inherit'&&k!=='id'))]=v;},
    (o,v)=>{o.scene.packs.wwzard.clips={...o.scene.packs.wwzard.clips,[pick(KEYS)]:v};},
    (o,v)=>{o.scene.packs.wwzard.parts.push({id:'fuzz-'+rand(),[pick(KEYS)]:v});},
  ];
  let errors=0;
  for(let i=0;i<600;i++){
    const v=value(0),o=parsedOverlay('wwwzard-contact',o=>pick(sites)(o,v)),text=JSON.stringify(o);
    let scene;try{scene=resolveScene(o,libs);}catch(error){assert.match(error.message,SCENE_ERROR,`case ${i}: ${error.name} ${error.message}`);errors++;continue;}
    assert.ok(!/"(__proto__|constructor|prototype)":/.test(text),`case ${i} resolved although it has an unsafe key`);
    assert.ok(prototypesIntact(scene),`case ${i} changed a prototype`);
  }
  assert.ok(errors>100&&errors<600,`fuzz exercised both outcomes (${errors} errors)`);
  assert.equal({}.polluted,undefined);assert.equal(Object.prototype.a,undefined);
});

test('the exporter ships Stories and Projects as resolved full scenes and Home and Contact as overlays by default',()=>{
  assert.deepEqual(exported.modes,{wwwzard:'overlay','wwwzard-contact':'overlay','wwwzard-stories':'resolved','wwwzard-projects':'resolved'});
  assert.deepEqual(Object.keys(exported.files).sort(),['wwwzard-contact.overlay.json','wwwzard-projects.scene.json','wwwzard-stories.scene.json','wwwzard.character.library.json','wwwzard.desk.library.json','wwwzard.overlay.json']);
  for(const name of ['wwwzard-stories','wwwzard-projects'])assert.equal(exported.files[`${name}.scene.json`],JSON.stringify(scenes[name])+'\n',`${name} is the resolved overlay, byte for byte`);
  const stories=exported.visitorPaths['stories only'];
  assert.deepEqual(stories.files,['wwwzard-stories.scene.json']);assert.equal(stories.composeGzipBytes,0,'no compose.js for a resolved scene');
  assert.ok(exported.visitorPaths['Home+Contact'].files.includes('wwwzard.character.library.json'));
  const all=exportPortfolioOverlays(scenes,undefined,{resolved:[]});
  assert.equal(Object.keys(all.files).filter(f=>f.endsWith('.overlay.json')).length,4);
  const none=exportPortfolioOverlays(scenes,undefined,{resolved:PORTFOLIO_SCENES});
  assert.deepEqual(Object.keys(none.files).sort(),PORTFOLIO_SCENES.map(n=>`${n}.scene.json`).sort(),'no libraries when nothing is an overlay');
  assert.throws(()=>exportPortfolioOverlays(scenes,undefined,{resolved:['nope']}),/Unknown scene to resolve: nope/);
});

test('an edit to the shared Wwwzard artwork reaches the library and the resolved full scenes',()=>{
  const edited=structuredClone(scenes);
  // examples/wwzard-artwork.js is the one source: an edit there changes every scene that uses the part identically.
  const hat=scenes=>scenes.packs.wwzard.parts.find(p=>p.id==='hat-crown');
  for(const name of PORTFOLIO_SCENES)if(JSON.stringify(hat(scenes[name]))===JSON.stringify(hat(scenes.wwwzard)))hat(edited[name]).fill='#123456';
  const result=exportPortfolioOverlays(edited);
  assert.equal(hat(JSON.parse(result.files['wwwzard.character.library.json'])).fill,'#123456','the edit lands in the library');
  for(const name of ['wwwzard-stories','wwwzard-projects'])assert.equal(hat(JSON.parse(result.files[`${name}.scene.json`])).fill,'#123456',name);
  assert.ok(!JSON.parse(result.overlays['wwwzard-stories']).scene.packs.wwzard.parts.some(p=>typeof p!=='string'&&p.$inherit==='hat-crown'),'Stories inherits the hat from the library');
});
