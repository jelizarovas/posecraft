import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import http from 'node:http';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {execFileSync} from 'node:child_process';
import {gzipSync} from 'node:zlib';
import {chromium} from '@playwright/test';
import {createElement} from 'react';
import {renderToString} from 'react-dom/server';
import {buildRuntimePackage} from '../../../tools/build-runtime-package.mjs';
import {createWwzardIllustration} from '../../../examples/wwzard-illustration.js';
import {walkScene,gazeScene} from '../../../test/helpers/kernel-scenes.js';
import {createDemo} from '../../../examples/showcase.js';
import {exportPortfolioOverlays,readScenes,PORTFOLIO_SCENES} from '../../../tools/export-portfolio-overlays.mjs';

const root=fileURLToPath(new URL('../../../',import.meta.url));
// Pack into the test folder: packing into releases/ overwrote published archives that share this version.
const release=path.join(root,'releases'),consumer=path.join(root,'test-results/runtime-consumer'),packDir=path.join(consumer,'pack');
const npm=path.join(path.dirname(process.execPath),'node_modules/npm/bin/npm-cli.js');
const runNpm=(args,cwd=root)=>execFileSync(process.execPath,[npm,...args],{cwd,encoding:'utf8',stdio:['ignore','pipe','pipe']});
const manifest=await buildRuntimePackage();
await fs.mkdir(packDir,{recursive:true});
const parsedPack=JSON.parse(runNpm(['pack','./packages/runtime','--pack-destination',packDir,'--json']));
const packed=Array.isArray(parsedPack)?parsedPack[0]:Object.values(parsedPack)[0];
const archive=path.join(packDir,packed.filename);
assert.equal(packed.name,'@posecraft/runtime');
assert(packed.size<160*1024,`Package archive exceeds 160 KiB: ${packed.size}`);
assert(!packed.files.some(({path:p})=>/^(src|examples|public|studio|tools)\//.test(p)));
// Chunk content hashes are random letters; judge module names only.
assert(!packed.files.some(({path:p})=>/(?:physics|3d|map|three|planck).*\.js$/.test(p.replace(/-[\w-]{8}\.js$/,'.js'))));
await fs.writeFile(path.join(consumer,'package.json'),JSON.stringify({name:'posecraft-isolated-consumer',private:true,type:'module'}));
runNpm(['install','--offline','--ignore-scripts','--no-audit','--no-fund','--package-lock=false',archive],consumer);
const installed=path.join(consumer,'node_modules/@posecraft/runtime');
const installedPackage=JSON.parse(await fs.readFile(path.join(installed,'package.json'),'utf8'));
assert.equal(Object.keys(installedPackage.dependencies||{}).length,0);

const runtime=await import(pathToFileURL(path.join(installed,'dist/index.js')));
const animation=await import(pathToFileURL(path.join(installed,'dist/animation.js')));
const reactAdapter=await import(pathToFileURL(path.join(installed,'dist/react.js')));
const {illustrationFeatures}=await import(pathToFileURL(path.join(installed,'dist/features.js')));
const canvasAdapter=await import(pathToFileURL(path.join(installed,'dist/canvas.js')));
const objectsAdapter=await import(pathToFileURL(path.join(installed,'dist/objects.js')));
const propGamesAdapter=await import(pathToFileURL(path.join(installed,'dist/prop-games.js')));
const fluidAdapter=await import(pathToFileURL(path.join(installed,'dist/fluid.js')));
const kernelAdapter=await import(pathToFileURL(path.join(installed,'dist/kernel.js')));
const locomotionAdapter=await import(pathToFileURL(path.join(installed,'dist/locomotion.js')));
const stateAdapter=await import(pathToFileURL(path.join(installed,'dist/state.js')));
const spritePuppetAdapter=await import(pathToFileURL(path.join(installed,'dist/sprite-puppet.js')));
const composeAdapter=await import(pathToFileURL(path.join(installed,'dist/compose.js')));
const webPuppet=JSON.parse(await fs.readFile(path.join(root,'examples/characters/porch-zombie.web.puppet.json'),'utf8'));

// Graph kernel, locomotion and semantic-save entries: frozen providers, full validation, mount, walk and save.
for(const [features,keys] of [[kernelAdapter.kernelFeatures,['kernelFactory','gazeFactory']],[locomotionAdapter.locomotionFeatures,['locomotionFactory']],[stateAdapter.stateFeatures,['gameState']]]){assert.equal(Object.isFrozen(features),true);assert.deepEqual(Object.keys(features).sort(),keys.sort());}
{
  const walk=walkScene(),gaze=gazeScene(),kernel={...kernelAdapter.kernelFeatures,...locomotionAdapter.locomotionFeatures,...stateAdapter.stateFeatures};
  assert.equal(runtime.supportsIllustration(walk),false);assert.equal(runtime.supportsIllustration(walk,kernelAdapter.kernelFeatures),false);assert.equal(runtime.supportsIllustration(walk,kernel),true);
  assert.throws(()=>runtime.createIllustrationController(walk),/Missing illustration provider: behavior kernel/);
  assert.throws(()=>runtime.createIllustrationController(walk,kernelAdapter.kernelFeatures),/Missing illustration provider: locomotion/);
  const c=runtime.createIllustrationController(walk,kernel),events=[];c.subscribe(e=>events.push(e.type+':'+(e.id||'')));c.dispatch('walk-a');for(let i=0;i<30;i++)c.step(1/10);
  assert(events.includes('actor.arrived:cross'),events.join());const saved=JSON.parse(JSON.stringify(c.snapshot())),copy=runtime.createIllustrationController(walk,kernel);copy.restore(saved);
  assert.deepEqual(copy.kernel.locomotion.state.offsets,c.kernel.locomotion.state.offsets);c.dispose();copy.dispose();
  const bare=runtime.createIllustrationController(gaze,kernelAdapter.kernelFeatures);assert.throws(()=>bare.snapshot(),/Missing illustration provider: state \(@posecraft\/runtime\/state\)\./);bare.dispose();
  // The root entry's lite checks only require declared capabilities; the kernel entry validates contents.
  const invalid=structuredClone(gaze);invalid.behaviorGraph.handlers[0].actions[0].duration=1000;
  assert.equal(runtime.validateDocument(invalid).valid,true);assert.throws(()=>kernelAdapter.assertKernelDocument(invalid),/Invalid lookAt action/);
  assert.throws(()=>runtime.createIllustrationController(invalid,kernelAdapter.kernelFeatures),/Invalid lookAt action/);
  assert.deepEqual(stateAdapter.validateGameState(walk,saved).kernel.locomotion.offsets,saved.kernel.locomotion.offsets);
}

// Opt-in compose entry: overlays and shared libraries resolve to the full website scenes before validation.
const portfolioScenes=await readScenes(release),portfolioShared=exportPortfolioOverlays(portfolioScenes);
const sharedLibraries=portfolioShared.libraries.map(({id})=>JSON.parse(portfolioShared.files[`${id}.library.json`]));
for(const name of PORTFOLIO_SCENES){
  const overlay=JSON.parse(portfolioShared.overlays[name]);
  assert.equal(composeAdapter.isSceneOverlay(overlay),true);
  const resolved=composeAdapter.resolveScene(overlay,sharedLibraries);
  assert.equal(JSON.stringify(resolved),JSON.stringify(portfolioScenes[name]),name);
  assert.equal(runtime.validateDocument(resolved).valid,true);
  const prebuilt=runtime.createIllustrationController(resolved,illustrationFeatures),full=runtime.createIllustrationController(portfolioScenes[name],illustrationFeatures);
  assert.deepEqual(JSON.parse(JSON.stringify(prebuilt.frame())),JSON.parse(JSON.stringify(full.frame())));
  prebuilt.dispose();full.dispose();
}
assert.throws(()=>composeAdapter.resolveScene(JSON.parse(portfolioShared.overlays.wwwzard),sharedLibraries.slice(0,1)),/was not supplied/);

assert.equal(typeof animation.AnimationController,'function');
assert.equal(typeof canvasAdapter.mountCanvas,'function');
assert.equal(typeof canvasAdapter.mountRenderer,'function');
assert.equal(typeof canvasAdapter.evaluateDrawing,'function');

assert.equal(Object.isFrozen(objectsAdapter.objectFeatures),true);
assert.equal(objectsAdapter.objectFeatures.objectFactory,objectsAdapter.SceneObjects);
assert.equal(typeof objectsAdapter.objectGrip,'function');
assert.equal(typeof objectsAdapter.validateObjectCommand,'function');
assert.equal(typeof objectsAdapter.objectEventPayload,'function');

assert.equal(Object.isFrozen(propGamesAdapter.propGameFeatures),true);
assert.equal(propGamesAdapter.propGameFeatures.objectFactory,objectsAdapter.SceneObjects);
assert.equal(propGamesAdapter.propGameFeatures.gameFactory,propGamesAdapter.PropGameRuntime);
assert.equal(typeof propGamesAdapter.predictIntercept,'function');

assert.equal(Object.isFrozen(fluidAdapter.fluidFeatures),true);
assert.equal(fluidAdapter.fluidFeatures.fluidFactory,fluidAdapter.BottleFluid);
assert.equal(fluidAdapter.fluidFeatures.mountBottleControls,fluidAdapter.mountBottleControls);
assert.equal(typeof fluidAdapter.BottleMotionSignal,'function');
assert.equal(typeof fluidAdapter.waterSurface,'function');

const scene=createWwzardIllustration();
const handoffScene=createDemo('a-little-handoff');
const catchScene=createDemo('game-of-catch');
const bottleScene=createDemo('ship-in-a-bottle');

assert(renderToString(createElement(reactAdapter.PosecraftIllustration,{scene})).includes('data-posecraft'));
assert.equal(runtime.supportsIllustration(scene),true);
assert.equal(runtime.validateDocument(scene).valid,true);
const controller=runtime.createIllustrationController(scene);
assert(runtime.renderSVG(scene,controller.frame()).includes('<svg'));
assert.throws(()=>runtime.mountRenderer(null,{...scene,renderer:'canvas'},controller.frame()),/@posecraft\/runtime\/canvas/);
controller.dispatch('close-laptop');assert.equal(controller.frame().behavior.state,'closingLaptop');
controller.step(.1);controller.dispatch('open-laptop');
assert.equal(controller.frame().behavior.state,'openingLaptop');
assert.throws(()=>runtime.createIllustrationController({...scene,game:{}}),/game bindings/);
assert.equal(runtime.supportsIllustration({...scene,ensemble:{}}),false);
const motionScene=structuredClone(scene),motionActor=motionScene.actors.find(actor=>actor.id==='wwzard');
motionScene.requiredFeatures=[...(motionScene.requiredFeatures||[]),'motion-layers'];
motionScene.motionLayers=[{id:'test-drift',actor:motionActor.id,joint:motionScene.packs[motionActor.pack].joints[0].id,channel:'x',type:'sine',amplitude:1,frequency:1,phase:.5,seed:1}];
assert.equal(runtime.supportsIllustration(motionScene),false);
assert.equal(runtime.supportsIllustration(motionScene,illustrationFeatures),true);
assert.throws(()=>runtime.createIllustrationController(motionScene),/Missing illustration provider: motion layers/);
const moving=runtime.createIllustrationController(motionScene,illustrationFeatures);
assert.equal(moving.frame().actors.length,scene.actors.length);moving.step(.1);moving.dispose();
assert.throws(()=>runtime.createIllustrationController({...scene,ensemble:{}}));
controller.dispose();

assert.equal(runtime.supportsIllustration(handoffScene,illustrationFeatures),false);
assert.equal(runtime.supportsIllustration(handoffScene,{...illustrationFeatures,...objectsAdapter.objectFeatures}),true);
assert.throws(()=>runtime.createIllustrationController(handoffScene,illustrationFeatures),/Missing illustration provider: scene objects/);
const handoffController=runtime.createIllustrationController(handoffScene,{...illustrationFeatures,...objectsAdapter.objectFeatures});
assert(runtime.renderSVG(handoffScene,handoffController.frame()).includes('<svg'));
handoffController.objectCommand({type:'release',object:'gift',vx:50,vy:-80});
handoffController.step(.1);
assert.equal(handoffController.frame().objects.find(o=>o.id==='gift').owner,null);
handoffController.dispose();

assert.equal(runtime.supportsIllustration(catchScene,objectsAdapter.objectFeatures),false);
assert.equal(runtime.supportsIllustration(catchScene,propGamesAdapter.propGameFeatures),true);
assert.throws(()=>runtime.createIllustrationController(catchScene,objectsAdapter.objectFeatures),/Missing illustration provider: prop games/);
const catchController=runtime.createIllustrationController(catchScene,propGamesAdapter.propGameFeatures);
for(let i=0;i<20;i++)catchController.step(.1);
assert(catchController.frame().objectGames[0].throws>=1,'Expected game-of-catch to throw the ball');
catchController.dispose();

assert.equal(runtime.supportsIllustration(bottleScene),false);
assert.equal(runtime.supportsIllustration(bottleScene,fluidAdapter.fluidFeatures),true);
assert.throws(()=>runtime.createIllustrationController(bottleScene),/Missing illustration provider: bottle fluid/);
const bottleController=runtime.createIllustrationController(bottleScene,fluidAdapter.fluidFeatures);
bottleController.fluidInput({type:'nudge',ax:600,ay:0});
bottleController.step(.1);
assert(bottleController.frame().fluid.slosh>0,'Expected ship-in-a-bottle fluid slosh after nudge');
bottleController.dispose();

assert.equal(typeof spritePuppetAdapter.mountSpritePuppet,'function');
assert.equal(typeof spritePuppetAdapter.spriteAtlasCacheStats,'function');
assert.equal(typeof spritePuppetAdapter.createSpritePuppetEmbed,'function');
const validatedPuppet=spritePuppetAdapter.validateSpritePuppet(webPuppet);
const puppetAtlasStats=spritePuppetAdapter.spriteAtlasDimensions(validatedPuppet.atlas);
assert(puppetAtlasStats.decodedBytes<=8*1024*1024,`Website puppet decoded RGBA exceeds 8 MiB: ${puppetAtlasStats.decodedBytes}`);
const puppetRig=spritePuppetAdapter.compileSpritePuppet(validatedPuppet);
assert.equal(spritePuppetAdapter.sampleSpritePuppet(puppetRig,1.3).length,validatedPuppet.parts.length);
const puppetSnippet=spritePuppetAdapter.createSpritePuppetEmbed(validatedPuppet,{puppetURL:'/puppets/porch-zombie.web.puppet.json'});
assert.deepEqual(puppetSnippet.packageEntries,['@posecraft/runtime/sprite-puppet']);
assert(puppetSnippet.code.includes("'@posecraft/runtime/sprite-puppet'"));

await fs.writeFile(path.join(consumer,'types.ts'),`import {mountIllustration,createIllustrationController,assertDocument,renderSVG,supportsIllustration,type SceneDocument,type ActivityRecipe,type Frame} from '@posecraft/runtime';
import {AnimationController,sampleClip} from '@posecraft/runtime/animation';
import {PosecraftIllustration,type PosecraftIllustrationHandle} from '@posecraft/runtime/react';
import {illustrationFeatures} from '@posecraft/runtime/features';
import {mountRenderer as mountCanvasRenderer,evaluateDrawing} from '@posecraft/runtime/canvas';
import {objectFeatures,SceneObjects,objectGrip,type SceneObject,type ObjectCommand} from '@posecraft/runtime/objects';
import {propGameFeatures,PropGameRuntime,predictIntercept,type PropGame} from '@posecraft/runtime/prop-games';
import {fluidFeatures,BottleFluid,mountBottleControls,waterSurface,type FluidCommand} from '@posecraft/runtime/fluid';
import {kernelFeatures,assertKernelDocument,validateKernelDocument,BehaviorKernel,GazeRuntime,type GazeRig,type GazeState,type KernelEvent,type ContactActivation,type KernelTarget,type KernelAction} from '@posecraft/runtime/kernel';
import {locomotionFeatures,LocomotionRuntime,type LocomotionProfile,type LocomotionState} from '@posecraft/runtime/locomotion';
import {stateFeatures,captureGameState,restoreGameState,type GameSceneSnapshot} from '@posecraft/runtime/state';
import {mountSpritePuppet,validateSpritePuppet,compileSpritePuppet,sampleSpritePuppet,spriteAtlasDimensions,spriteAtlasCacheStats,createSpritePuppetEmbed,type SpritePuppet,type SpritePuppetPlayer,type SpritePuppetMountOptions} from '@posecraft/runtime/sprite-puppet';
import {resolveScene,isSceneOverlay,type SceneOverlay,type SceneLibrary} from '@posecraft/runtime/compose';
const scene:SceneDocument=assertDocument(JSON.parse('{}'));
{const overlay:unknown=JSON.parse('{}'),libraries:SceneLibrary[]=[];if(isSceneOverlay(overlay)){const typed:SceneOverlay=overlay;const resolved:SceneDocument=resolveScene(typed,libraries);
const controller=createIllustrationController(resolved,illustrationFeatures);mountIllustration(document.createElement('div'),resolved,{...illustrationFeatures,controller}).dispose();const same={...illustrationFeatures,label:'Wwwzard',autoplay:false,hostMotion:false,reducedMotion:'system' as const,onError(error:Error){void error;}};mountIllustration(document.createElement('div'),resolved,{...same,controller:createIllustrationController(resolved,same)}).dispose();}}
supportsIllustration(scene,{...illustrationFeatures,...objectFeatures,...propGameFeatures,...fluidFeatures});
const player=mountIllustration(document.createElement('div'),scene,{...illustrationFeatures,...objectFeatures,...propGameFeatures,...fluidFeatures,reducedMotion:'system',mountRenderer:mountCanvasRenderer,onEvent:event=>console.log(event.type)});
player.dispatch('open-laptop');player.setVariable('mood',2);player.objectCommand({type:'release',object:'gift',vx:20,vy:-40});player.fluidInput({type:'wind',value:.5});player.dispose();
const frame:Frame=createIllustrationController(scene,{...objectFeatures,...propGameFeatures,...fluidFeatures}).frame();renderSVG(scene,frame);evaluateDrawing(scene,frame);
const kernelScene=assertKernelDocument(scene);const kernelController=createIllustrationController(kernelScene,{...kernelFeatures,...locomotionFeatures,...stateFeatures});
kernelController.dispatch('speech.continued',{id:'greeting'});const speech:Frame['speech']=kernelController.frame().speech;const saved:GameSceneSnapshot=kernelController.snapshot();kernelController.restore(saved);
const kernelPlayer=mountIllustration(document.createElement('div'),kernelScene,{...kernelFeatures,...locomotionFeatures});kernelPlayer.dispatch('speech.continued',{id:'greeting'});kernelPlayer.dispose();
const rig:GazeRig={actor:'a',joint:'head',maxAngle:30};const profile:LocomotionProfile={actor:'a',mode:'planar',speed:100};const target:KernelTarget={type:'anchor',name:'stage'};const look:KernelAction={type:'lookAt',actor:'$role.leader',target};
const kernelTypes:[GazeState|null,KernelEvent|null,ContactActivation|null,LocomotionState|null]=[null,null,null,null];validateKernelDocument(kernelScene,()=>{});
void [speech,rig,profile,look,kernelTypes,BehaviorKernel,GazeRuntime,LocomotionRuntime,captureGameState,restoreGameState];
const transition:ActivityRecipe['transition']={duration:.25,interrupt:true,match:{actor:'screen',channel:'hinge.bend'}};
const reactHandle:PosecraftIllustrationHandle|null=null;
const reactFeatures:import('@posecraft/runtime/react').PosecraftIllustrationProps={scene,features:{...illustrationFeatures,...objectFeatures,...propGameFeatures,...fluidFeatures,mountRenderer:mountCanvasRenderer}};
const sampleObject:SceneObject|null=null;
const sampleCommand:ObjectCommand={type:'enable',object:'gift',enabled:true};
const sampleGame:PropGame|null=null;
const sampleFluidCommand:FluidCommand={type:'nudge',ax:100,ay:0};
const puppetDoc:SpritePuppet=validateSpritePuppet(JSON.parse('{}'));
const puppetDims=spriteAtlasDimensions(puppetDoc.atlas);
const puppetOpts:SpritePuppetMountOptions={autoplay:true,reducedMotion:'system',label:'Zombie'};
const puppetPlayer:SpritePuppetPlayer=mountSpritePuppet(document.createElement('div'),puppetDoc,puppetOpts);
puppetPlayer.play();puppetPlayer.pause();puppetPlayer.seek(.5);puppetPlayer.setOverrides({mouth:3},null);puppetPlayer.dispose();
const puppetEmbed=createSpritePuppetEmbed(puppetDoc);
void [transition,AnimationController,sampleClip,PosecraftIllustration,reactHandle,illustrationFeatures,reactFeatures,SceneObjects,objectGrip,PropGameRuntime,predictIntercept,BottleFluid,mountBottleControls,waterSurface,sampleObject,sampleCommand,sampleGame,sampleFluidCommand,puppetDims,puppetEmbed,compileSpritePuppet,sampleSpritePuppet,spriteAtlasCacheStats];
`);
execFileSync(process.execPath,[path.join(root,'node_modules/typescript/bin/tsc'),'--noEmit','--strict','--module','nodenext','--target','es2022',path.join(consumer,'types.ts')],{cwd:consumer,encoding:'utf8'});

await fs.writeFile(path.join(consumer,'scene.json'),JSON.stringify(scene));
await fs.writeFile(path.join(consumer,'handoff.json'),JSON.stringify(handoffScene));
await fs.writeFile(path.join(consumer,'catch.json'),JSON.stringify(catchScene));
await fs.writeFile(path.join(consumer,'bottle.json'),JSON.stringify(bottleScene));
await fs.writeFile(path.join(consumer,'walk.json'),JSON.stringify(walkScene()));
await fs.writeFile(path.join(consumer,'puppet.json'),JSON.stringify(webPuppet));
for(const [file,text] of Object.entries(portfolioShared.files))await fs.writeFile(path.join(consumer,file),text);
await fs.writeFile(path.join(consumer,'compose.html'),`<!doctype html><html><head><style>body{margin:0}.stage{width:340px;height:340px}svg{width:100%;height:100%}</style></head><body><div id="a" class="stage"></div><div id="b" class="stage"></div><div id="c" class="stage"></div><script type="module">
import {mountIllustration,createIllustrationController} from './node_modules/@posecraft/runtime/dist/index.js';
import {illustrationFeatures} from './node_modules/@posecraft/runtime/dist/features.js';
import {resolveScene} from './node_modules/@posecraft/runtime/dist/compose.js';
const json=url=>fetch(url).then(r=>r.json());
const [character,desk,overlay]=await Promise.all(['wwwzard.character.library.json','wwwzard.desk.library.json','wwwzard-contact.overlay.json'].map(json));
const ms=fn=>{const t=performance.now(),value=fn();return [value,performance.now()-t];};
const [scene,resolveMs]=ms(()=>resolveScene(overlay,[character,desk]));
const options={...illustrationFeatures,reducedMotion:false};
const [fresh,freshMountMs]=ms(()=>mountIllustration(document.querySelector('#a'),scene,options));
const [controller,buildMs]=ms(()=>createIllustrationController(scene,illustrationFeatures));
const [prebuilt,prebuiltMountMs]=ms(()=>mountIllustration(document.querySelector('#b'),scene,{...options,controller}));
const markup=id=>document.querySelector(id).innerHTML.replace(/pc-view-\\d+/g,'pc-view');const sameFirstFrame=markup('#a')===markup('#b');
const reducedController=createIllustrationController(scene,illustrationFeatures);
const reduced=mountIllustration(document.querySelector('#c'),scene,{...illustrationFeatures,reducedMotion:true,controller:reducedController});
const next=()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
await next();await next();
// Initial IntersectionObserver/ResizeObserver callbacks reset the clock, so wait (bounded) for playback to start.
for(const start=performance.now();prebuilt.controller.time===0&&performance.now()-start<5000;)await next();
const advanced=prebuilt.controller.time>0,reducedStill=reducedController.reducedMotion===true&&reducedController.time===0;
let remountRejected=false;try{mountIllustration(document.querySelector('#c'),scene,{...options,controller});}catch{remountRejected=true;}
fresh.dispose();prebuilt.dispose();reduced.dispose();
window.result={resolveMs,freshMountMs,buildMs,prebuiltMountMs,sameFirstFrame,advanced,reducedStill,remountRejected,disposed:controller.playing===false&&controller.listeners.size===0,remaining:document.querySelectorAll('svg').length};
</script></body></html>`);
await fs.writeFile(path.join(consumer,'index.html'),`<!doctype html><html><head><style>body{margin:0}.stage{width:340px;height:340px}.puppet-stage{width:220px;height:250px}svg,canvas{width:100%;height:100%}</style></head><body><div id="host" class="stage"></div><div id="second" class="stage"></div><div id="handoff" class="stage"></div><div id="catch" class="stage"></div><div id="bottle" class="stage"></div><div id="walk" class="stage"></div><div id="puppet-a" class="puppet-stage"></div><div id="puppet-b" class="puppet-stage"></div><div id="puppet-reduced" class="puppet-stage"></div><script type="module">
import {mountIllustration} from './node_modules/@posecraft/runtime/dist/index.js';
import {illustrationFeatures} from './node_modules/@posecraft/runtime/dist/features.js';
import {objectFeatures} from './node_modules/@posecraft/runtime/dist/objects.js';
import {propGameFeatures} from './node_modules/@posecraft/runtime/dist/prop-games.js';
import {fluidFeatures} from './node_modules/@posecraft/runtime/dist/fluid.js';
import {kernelFeatures,assertKernelDocument} from './node_modules/@posecraft/runtime/dist/kernel.js';
import {locomotionFeatures} from './node_modules/@posecraft/runtime/dist/locomotion.js';
import {mountSpritePuppet,spriteAtlasCacheStats} from './node_modules/@posecraft/runtime/dist/sprite-puppet.js';
const [scene,handoff,catchScene,bottle,walk,puppet]=await Promise.all(['./scene.json','./handoff.json','./catch.json','./bottle.json','./walk.json','./puppet.json'].map(url=>fetch(url).then(r=>r.json())));
window.player=mountIllustration(document.querySelector('#host'),scene,{reducedMotion:false});
window.second=mountIllustration(document.querySelector('#second'),scene,{reducedMotion:true});
window.handoff=mountIllustration(document.querySelector('#handoff'),handoff,{...illustrationFeatures,...objectFeatures,reducedMotion:false,autoplay:false});
window.catchPlayer=mountIllustration(document.querySelector('#catch'),catchScene,{...propGameFeatures,reducedMotion:false,autoplay:false});
window.bottle=mountIllustration(document.querySelector('#bottle'),bottle,{...fluidFeatures,reducedMotion:false,autoplay:false});
window.walker=mountIllustration(document.querySelector('#walk'),assertKernelDocument(walk),{...kernelFeatures,...locomotionFeatures,reducedMotion:false,autoplay:false});
window.spriteAtlasCacheStats=spriteAtlasCacheStats;
window.puppetA=mountSpritePuppet(document.querySelector('#puppet-a'),puppet,{reducedMotion:false,label:'Zombie A'});
window.puppetB=mountSpritePuppet(document.querySelector('#puppet-b'),puppet,{reducedMotion:false,autoplay:false,label:'Zombie B'});
window.puppetReduced=mountSpritePuppet(document.querySelector('#puppet-reduced'),puppet,{reducedMotion:true,label:'Zombie Reduced'});
await Promise.all([window.puppetA.ready,window.puppetB.ready,window.puppetReduced.ready]);
window.ready=true;
</script></body></html>`);
const server=http.createServer(async(req,res)=>{
  try{const requested=decodeURIComponent(new URL(req.url,'http://localhost').pathname),file=path.resolve(consumer,'.'+(requested==='/'?'/index.html':requested));
    if(!file.startsWith(consumer+path.sep))throw Error('Invalid path');
    res.setHeader('Content-Type',file.endsWith('.js')?'text/javascript':file.endsWith('.json')?'application/json':'text/html');res.end(await fs.readFile(file));
  }catch{res.statusCode=404;res.end('Not found');}
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const browser=await chromium.launch({channel:'msedge',headless:true});
try{
  const page=await browser.newPage({viewport:{width:800,height:850}}),errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  await page.goto(`http://127.0.0.1:${server.address().port}`);await page.waitForFunction(()=>window.ready);
  for(const id of ['#host','#second','#handoff','#catch','#bottle','#walk'])assert.equal(await page.locator(`${id} svg`).count(),1,id);
  for(const id of ['#puppet-a','#puppet-b','#puppet-reduced'])assert.equal(await page.locator(`${id} canvas`).count(),1,id);
  const result=await page.evaluate(async()=>{
    const next=()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
    player.dispatch('close-laptop');const closing=player.controller.frame().behavior.state;
    await next();player.dispatch('open-laptop');const opening=player.controller.frame().behavior.state;
    player.pause();const paused=player.controller.time;await next();const stayedPaused=player.controller.time===paused;
    const reducedStart=second.controller.time;await next();const reducedStill=second.controller.time===reducedStart;
    second.dispatch('close-laptop');const reducedResponds=second.controller.frame().behavior.state==='closingLaptop';
    player.play();await next();const resumed=player.controller.time>=paused;
    document.querySelector('#host').style.marginTop='2000px';
    await new Promise(resolve=>setTimeout(resolve,100));
    const offscreenTime=player.controller.time;
    await new Promise(resolve=>setTimeout(resolve,100));
    const offscreenPaused=player.controller.time===offscreenTime;
    document.querySelector('#host').style.marginTop='0';
    await new Promise(resolve=>setTimeout(resolve,100));
    const offscreenResumed=player.controller.time>offscreenTime;

    const giftBefore=handoff.controller.frame().objects.find(o=>o.id==='gift');
    handoff.objectCommand({type:'release',object:'gift',vx:80,vy:-120});
    handoff.play();handoff.controller.step(.1);handoff.pause();
    const giftAfter=handoff.controller.frame().objects.find(o=>o.id==='gift');
    const handoffMoved=giftAfter.owner===null&&(giftAfter.x!==giftBefore.x||giftAfter.y!==giftBefore.y);

    const ballBefore=catchPlayer.controller.frame().objects.find(o=>o.id==='ball');
    catchPlayer.play();for(let i=0;i<20;i++)catchPlayer.controller.step(.1);catchPlayer.pause();
    const catchFrame=catchPlayer.controller.frame();
    const ballAfter=catchFrame.objects.find(o=>o.id==='ball');
    const catchThrew=catchFrame.objectGames[0].throws>=1&&(ballAfter.x!==ballBefore.x||ballAfter.y!==ballBefore.y);

    const bottleHost=document.querySelector('#bottle');
    const bottleControlsMounted=bottleHost.style.touchAction==='none';
    bottle.fluidInput({type:'nudge',ax:600,ay:0});
    bottle.play();bottle.controller.step(.1);bottle.pause();
    const bottleFrame=bottle.controller.frame();
    const bottleSloshed=bottleFrame.fluid.slosh>0&&bottleFrame.fluid.waterPath.length>0;
    bottle.disableMotion();

    const walkEvents=[];walker.controller.subscribe(e=>walkEvents.push(e.type));walker.dispatch('walk-a');walker.play();for(let i=0;i<40;i++)walker.controller.step(.1);walker.pause();const walkerArrived=walkEvents.includes('actor.arrived')&&walker.controller.kernel.locomotion.position('a').x===400;

    // Sprite puppet: shared decoded atlas across multiple embeds, playback, pause/seek, reduced motion, offscreen suspension and disposal.
    const puppetHostA=document.querySelector('#puppet-a');
    puppetHostA.scrollIntoView();
    await new Promise(resolve=>setTimeout(resolve,80));
    const puppetSharedImage=puppetA.atlas instanceof HTMLImageElement&&puppetA.atlas===puppetB.atlas&&puppetA.atlas===puppetReduced.atlas;
    const cacheWhileMounted=spriteAtlasCacheStats();
    const puppetCacheThreeRefs=cacheWhileMounted.entries===1&&cacheWhileMounted.totalRefs===3&&cacheWhileMounted.decodedBytes<=8*1024*1024;
    const puppetTime0=puppetA.time;
    await new Promise(resolve=>setTimeout(resolve,120));
    const puppetPlayed=puppetA.time>puppetTime0;
    puppetA.pause();
    const puppetPausedAt=puppetA.time;
    await next();
    const puppetStayedPaused=puppetA.time===puppetPausedAt;
    const beforeSeekPng=puppetB.canvas.toDataURL();
    puppetB.seek(3.2);
    const puppetSeekChanged=puppetB.time===3.2&&puppetB.canvas.toDataURL()!==beforeSeekPng;
    const reducedPuppetStart=puppetReduced.time;
    await next();
    const puppetReducedStill=puppetReduced.time===reducedPuppetStart&&puppetReduced.playing===false;
    puppetA.play();
    await next();
    puppetHostA.style.marginTop='2400px';
    await new Promise(resolve=>setTimeout(resolve,100));
    const puppetOffscreenAt=puppetA.time;
    await new Promise(resolve=>setTimeout(resolve,100));
    const puppetOffscreenPaused=puppetA.time===puppetOffscreenAt;
    puppetHostA.style.marginTop='0';
    puppetHostA.scrollIntoView();
    await new Promise(resolve=>setTimeout(resolve,120));
    const puppetOffscreenResumed=puppetA.time>puppetOffscreenAt;

    puppetA.dispose();
    const cacheAfterOneDispose=spriteAtlasCacheStats();
    const puppetCacheKeptForPeers=cacheAfterOneDispose.entries===1&&cacheAfterOneDispose.totalRefs===2&&puppetB.atlas instanceof HTMLImageElement;
    puppetB.dispose();puppetReduced.dispose();
    const cacheAfterAllDispose=spriteAtlasCacheStats();
    const puppetCacheCleared=cacheAfterAllDispose.entries===0&&cacheAfterAllDispose.totalRefs===0&&cacheAfterAllDispose.decodedBytes===0;

    player.dispose();second.dispose();handoff.dispose();catchPlayer.dispose();bottle.dispose();walker.dispose();await next();
    const bottleControlsCleaned=bottleHost.style.touchAction==='';
    return {closing,opening,stayedPaused,reducedStill,reducedResponds,resumed,offscreenPaused,offscreenResumed,handoffMoved,catchThrew,bottleControlsMounted,bottleSloshed,bottleControlsCleaned,walkerArrived,puppetSharedImage,puppetCacheThreeRefs,puppetPlayed,puppetStayedPaused,puppetSeekChanged,puppetReducedStill,puppetOffscreenPaused,puppetOffscreenResumed,puppetCacheKeptForPeers,puppetCacheCleared,remaining:document.querySelectorAll('svg,canvas').length};
  });
  assert.deepEqual(result,{closing:'closingLaptop',opening:'openingLaptop',stayedPaused:true,reducedStill:true,reducedResponds:true,resumed:true,offscreenPaused:true,offscreenResumed:true,handoffMoved:true,catchThrew:true,bottleControlsMounted:true,bottleSloshed:true,bottleControlsCleaned:true,walkerArrived:true,puppetSharedImage:true,puppetCacheThreeRefs:true,puppetPlayed:true,puppetStayedPaused:true,puppetSeekChanged:true,puppetReducedStill:true,puppetOffscreenPaused:true,puppetOffscreenResumed:true,puppetCacheKeptForPeers:true,puppetCacheCleared:true,remaining:0});
  assert.deepEqual(errors,[]);
  await page.goto(`http://127.0.0.1:${server.address().port}/compose.html`);await page.waitForFunction(()=>window.result);
  const composed=await page.evaluate(()=>window.result);
  assert.deepEqual({...composed,resolveMs:0,freshMountMs:0,buildMs:0,prebuiltMountMs:0},{resolveMs:0,freshMountMs:0,buildMs:0,prebuiltMountMs:0,sameFirstFrame:true,advanced:true,reducedStill:true,remountRejected:true,disposed:true,remaining:0});
  assert.deepEqual(errors,[]);
  globalThis.composeTimings=composed;
}finally{await browser.close();await new Promise(resolve=>server.close(resolve));}

const fileByName=new Map(manifest.files.map(item=>[item.file,item]));
const fileBuffers=new Map(),fileGzip=new Map();
for(const item of manifest.files){
  assert(Array.isArray(item.dynamicImports),`Manifest entry ${item.file} must record dynamicImports`);
  const buf=await fs.readFile(path.join(root,'packages/runtime/dist',item.file));
  fileBuffers.set(item.file,buf);fileGzip.set(item.file,gzipSync(buf).length);
}
function select(file,target=new Set()){
  if(target.has(file)||!fileByName.has(file))return target;
  target.add(file);
  const item=fileByName.get(file);
  for(const imported of [...(item.imports||[]),...(item.dynamicImports||[])])select(imported,target);
  return target;
}
const stripHash=name=>name.replace(/-[\w-]{8}\.js$/,'.js');
const forbiddenIndexName=/(?:compose|objects|prop-games|fluid|kernel|locomotion|state|canvas|navigation|planck|sprite-puppet|sprite-skin|sprite-projection|sprite-collision)/;
const selected=select('index.js');
for(const forbiddenEntry of ['compose.js','canvas.js','objects.js','prop-games.js','fluid.js','kernel.js','locomotion.js','state.js','sprite-puppet.js'])assert(!selected.has(forbiddenEntry),`Root runtime entry must not pull in ${forbiddenEntry}`);
for(const file of selected){
  const item=fileByName.get(file),mods=item.modules||[];
  assert(!forbiddenIndexName.test(stripHash(file)),`Root runtime entry must not import chunk ${file}`);
  for(const ref of [...(item.imports||[]),...(item.dynamicImports||[])])assert(!forbiddenIndexName.test(stripHash(ref)),`Root runtime chunk ${file} must not import ${ref}`);
  assert(!mods.some(m=>/src\/(?:behavior-kernel|graph-extensions|gaze|locomotion|kernel-validation|kernel-targets|kernel-checks|scene-targets|game-state|canvas|canvas-depth|render-evaluation|render-mount|sprite-puppet|sprite-puppet-browser|sprite-skin|sprite-projection|sprite-collision)\.js/.test(m)),`Root runtime entry must not bundle kernel, locomotion, canvas, sprite-puppet or save modules in ${file}`);
  assert(!mods.some(m=>/scene-compose|scene-overlay-export/.test(m)),`Root runtime entry must not bundle overlay resolution in ${file}`);
  assert(!mods.some(m=>/planck|bottle-fluid|bottle-browser|liquid-waves|device-motion|navigation|\?runtime-provider|packages\/runtime\/src\/(?:objects|prop-games|fluid|canvas|kernel|locomotion|state|sprite-puppet)\.js/.test(m)),`Root runtime entry must not bundle optional provider module in ${file}: ${mods.join(', ')}`);
  const code=fileBuffers.get(file).toString('utf8');
  for(const marker of ['Incompatible object checkpoint.','Incompatible prop game checkpoint.','Missing bottle fluid configuration.','planck'])assert(!code.includes(marker),`Root runtime chunk ${file} unexpectedly contains ${marker}`);
}
const withFeatures=select('features.js',select('index.js'));
const sumGzip=files=>[...files].reduce((sum,file)=>sum+fileGzip.get(file),0);
const runtimeGzip=sumGzip(selected),runtimeWithFeaturesGzip=sumGzip(withFeatures);
const sceneGzip=gzipSync(JSON.stringify(scene)).length;
assert(runtimeWithFeaturesGzip+sceneGzip<=100*1024,`Wwwzard website transfer (including features) exceeds 100 KiB: ${runtimeWithFeaturesGzip+sceneGzip}`);

const entryIncrementalGzipLimits={
  'index.js':82850,
  'features.js':250,
  'canvas.js':9150,
  'objects.js':4050,
  'prop-games.js':11500,
  'fluid.js':9950,
  'kernel.js':11350,
  // Fire-1: placement space, eased posture, turn-to-face with the profile band, anchor spots and the activity
  // yaw hand-off grew the walker from 5.85 KB to about 6.2 KB gzip; about 10% headroom above that.
  // Fire-2 review: locomotion-profile validation moved here from the kernel entry (src/locomotion-validation.js),
  // so only walking scenes pay for it; about 7.0 KB gzip with the same ~10% headroom.
  'locomotion.js':7700,
  // Fire-3 review: semantic saves keep completed held activity poses (game-state `held`), about 5.8 KB gzip.
  'state.js':6000,
  'react.js':650,
  'animation.js':250,
  'sprite-puppet.js':12000,
  // Overlay resolution with content-hash, prototype-key, array and depth checks, about 1.85 KB gzip; only sites that load shared libraries import it.
  'compose.js':1900,
};
const entryNames=Object.keys(entryIncrementalGzipLimits);
const entriesGzip=Object.fromEntries(entryNames.map(entry=>{
  const transitive=select(entry);
  const incremental=new Set([...transitive].filter(file=>!selected.has(file)));
  const incrementalBytes=entry==='index.js'?runtimeGzip:sumGzip(incremental);
  const limitBytes=entryIncrementalGzipLimits[entry];
  assert(incrementalBytes<=limitBytes,`Entry ${entry} incremental gzip (${incrementalBytes} B) exceeds limit (${limitBytes} B)`);
  return [entry,{ownGzipBytes:fileGzip.get(entry),transitiveGzipBytes:sumGzip(transitive),incrementalOverIndexGzipBytes:incrementalBytes,incrementalLimitGzipBytes:limitBytes,files:[...transitive].map(file=>({file,gzipBytes:fileGzip.get(file)}))}];
}));
const chunksGzip=manifest.files.filter(item=>item.file.startsWith('chunks/')).map(item=>({file:item.file,bytes:item.bytes,gzipBytes:fileGzip.get(item.file),imports:item.imports,dynamicImports:item.dynamicImports}));

const entryTable=[
  'Entry             Own gz   Transitive gz   Incremental gz   Limit gz   Headroom',
  '-------------------------------------------------------------------------------',
  ...entryNames.map(entry=>{
    const e=entriesGzip[entry];
    const headroom=e.incrementalLimitGzipBytes-e.incrementalOverIndexGzipBytes;
    return `${entry.padEnd(16)} ${String(e.ownGzipBytes).padStart(7)} ${String(e.transitiveGzipBytes).padStart(15)} ${String(e.incrementalOverIndexGzipBytes).padStart(16)} ${String(e.incrementalLimitGzipBytes).padStart(10)} ${('+'+headroom+' B').padStart(10)}`;
  }),
].join('\n');

const report={composeTimings:globalThis.composeTimings,archive,archiveBytes:packed.size,unpackedBytes:packed.unpackedSize,files:packed.files.length,runtimeGzipBytes:runtimeGzip,runtimeWithFeaturesGzipBytes:runtimeWithFeaturesGzip,sceneGzipBytes:sceneGzip,websiteGzipBytes:runtimeWithFeaturesGzip+sceneGzip,entriesGzip,chunksGzip,checks:['archive boundaries','zero runtime dependencies','installed package imports','canvas split entry','objects opt-in entry and a-little-handoff mount/step','prop-games opt-in entry and game-of-catch mount/step','fluid opt-in entry and ship-in-a-bottle mount/step','sprite-puppet opt-in entry, shared decoded atlas across multiple embeds, playback, pause/seek, reduced motion, offscreen suspension and disposal','index.js isolation including dynamicImports (no objects/prop-games/fluid/kernel/locomotion/state/canvas/sprite-puppet/navigation/planck)','per-entry incremental gzip limits','shared scene playback','immediate interruption','unsupported feature rejection','opt-in motion provider playback','strict TypeScript consumer including React, Canvas, objects, prop-games, fluid and sprite-puppet','React server rendering','browser SVG mount','two embeds','pause/resume','offscreen suspension and resume','reduced motion response','disposal','100 KiB website transfer budget (index + features + scene)','compose opt-in entry: four portfolio overlays resolve byte-identically, index.js isolation, prebuilt controller mount, reduced motion, remount rejection and disposal']};
await fs.writeFile(path.join(root,'test-results/runtime-consumer-report.json'),JSON.stringify(report,null,2)+'\n');
console.log(entryTable+'\n');
console.log(JSON.stringify(report,null,2));
