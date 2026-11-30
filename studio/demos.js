import {siteNavHTML,siteURL} from './site-nav.js';
import {mountDemoFullscreen} from './demo-fullscreen.js';
import './demos.css';
import {demoCatalog,demoGroups,findDemo,loadDemo,loadedDemo} from '../examples/demo-catalog.js';
import thumbnails from '../examples/demo-thumbnails.json';
import {SoundEffects} from '../src/audio.js';
import {sceneCharacters} from '../src/scene-cast.js';
/**
 * The gallery shell loads only the catalog. A demo's data, its review helpers and
 * the player it needs load when it is selected; cards show baked thumbnails.
 */
const demoHelpers={
 'a-little-handoff':()=>import('../examples/handoff.js'),
 'game-of-catch':()=>import('../examples/catch.js'),
 'loveseat-stairs':()=>import('../examples/loveseat.js'),
 'campfire-night':()=>import('../examples/campfire-share.js'),
 'shake-and-settle':()=>import('../src/device-motion.js'),
 'light-and-shade':()=>Promise.all([import('../src/lighting.js'),import('../examples/light-and-shade.js')]).then(modules=>Object.assign({},...modules)),
 'gym-routine':()=>Promise.all([import('../examples/gym.js'),import('../examples/gym-preparation.js'),import('../examples/gym-idle-actions.js'),import('../examples/gym-asymmetry.js')]).then(([gym,{gymPreparationReviews},{gymIdleReviews},{gymAsymmetryReviews}])=>({...gym,gymActionReviews:[...gym.gymGripReviews,...gymPreparationReviews,...gym.gymSceneReviews,...gymIdleReviews,...gymAsymmetryReviews]})),
};
const scenePlayer=()=>Promise.all([import('@posecraft/runtime'),import('./illustration-features.js'),import('../src/render-mount.js'),import('../src/pointer-browser.js'),import('../src/bottle-browser.js')]).then(modules=>Object.assign({},...modules));
let helpers={},player={};
const helperCache=new Map();
const $=id=>document.getElementById(id),icon=name=>`<span class="material-symbols-outlined" aria-hidden="true">${name}</span>`;
const media=matchMedia('(prefers-reduced-motion: reduce)'),sound=new SoundEffects();
let ensembleSoundTime=-Infinity,ensembleSoundEvents=new Set();
let nativeGym,gameDemo,mountingPlayer=false,mapDemo,galleryFrame=0;
let pointers,bottleControls,reviewLive=false,bottleWide=false;
let playbackRate=1,reviewBeat=null,loopBeat=false;
let failed=false,scrubPending=null,selected,documentData,controller,worker,renderer,frame,renderedScene,token=0,ready=false,inFlight=false,pending=null,time=0,last=null,playing=!media.matches,offset={x:0,y:0},drag=null,debug=false,shakeStart=null,wander=false,nextWalk=0;
// Phone motion drives only Shake & settle; it is created with that demo's controls.
let phone;
const phoneStatus=({onStatus:message=>{if(selected?.id==='shake-and-settle'){$('demo-status').textContent=message;phoneButton();}}});
function phoneButton(){const b=$('phone-motion');if(b){b.innerHTML=icon('gesture')+(phone?.enabled?'Motion off':'Enable phone');b.setAttribute('aria-pressed',String(!!phone?.enabled));}}
function stopMotion(){phone?.disable();bottleControls?.disableMotion();shakeStart=null;phoneButton();if($('bottle-phone'))$('bottle-phone').textContent='Enable phone';if($('demo-stage'))$('demo-stage').style.transform='';}
document.body.className='demo-app';
$('app').innerHTML=`<header class="topbar">${siteNavHTML('demos')}<div class="toolbar-group end"><a href="${siteURL('studio')}" class="demo-nav">Character Studio</a></div></header><main class="demo-workspace"><aside class="demo-library"><div class="section-label">Explore Posecraft <span>${demoCatalog.length} demos</span></div><div id="demo-list"></div></aside><section class="demo-detail"><div class="demo-heading"><div><div id="demo-category" class="demo-eyebrow"></div><h1 id="demo-title"></h1></div><div class="demo-heading-actions"><a id="standalone-demo" class="demo-edit" href="./play.html" hidden>${icon('fullscreen')}Standalone demo</a><a id="edit-demo" class="demo-edit">${icon('edit')}Open in editor</a></div></div><p id="demo-description"></p><div id="demo-player"><div class="demo-theater"><div id="demo-stage"><div id="demo-art"></div></div><div id="demo-caption"></div></div><div class="demo-transport"><button id="demo-play" aria-label="Pause demo">${icon('pause')}</button><button id="demo-reset" aria-label="Restart demo">${icon('restart_alt')}</button><input id="demo-scrub" type="range" min="0" step=".04" aria-label="Demo timeline"><span id="demo-time"></span><button id="demo-sound" aria-label="Enable interaction sounds" title="Enable interaction sounds">${icon('play_arrow')+'Sound off'}</button><button id="demo-fullscreen" aria-label="Enter fullscreen" aria-pressed="false" title="Enter fullscreen">${icon('fullscreen')}</button></div><div id="demo-controls"></div></div><div class="demo-notes"><p id="demo-instruction"></p><div id="demo-features"></div></div><footer class="demo-footer"><span id="demo-status" role="status">Loading…</span><button id="download-demo">${icon('download')}Download project</button><button id="copy-demo">${icon('link')}Copy demo link</button></footer></section></main>`;
mountDemoFullscreen($('demo-player'),$('demo-fullscreen'));
const portfolioScenes=new Set(['wwwzard-stories','wwwzard-projects','wwwzard-contact']);
/** Scenes the published runtime can play run through it; physics scenes keep the worker. */
let onRuntime=false;
/** One more rep plays its 2D scene; the native 3D workout is an opt-in comparison (?native=1). */
const nativeGymRequested=()=>new URLSearchParams(location.search).get('native')==='1';
const usesIllustrationPackage=()=>onRuntime;
/**
 * The worker controller posts a frame after every command; the synchronous
 * runtime controller only produces one when asked. Queue one redraw per task
 * so scrubbing and buttons update the stage while playback is paused.
 */
function redrawAfterCommands(target,owner){
 let queued=false;const redraw=()=>{if(queued)return;queued=true;queueMicrotask(()=>{queued=false;if(owner===token&&controller===target)show(target.frame());});};
 for(const name of ['seek','reset','setInput','setVariable','setActorVariable','dispatch','dispatchActor','previewClip','clearPreview','objectCommand','fluidInput','pointer','triggerEnsemble','interact','setBehavior']){const method=target[name];if(typeof method==='function')target[name]=(...args)=>{const result=method.apply(target,args);redraw();return result;};}
 return target;
}
/** Baked first frames (npm run bake:thumbnails); the card's demo color fills the sized box until one decodes. */
function thumbnailHTML(d){
 if(d.kind==='map')return '<img src="./assets/map/thumbnail.webp" alt="" width="120" height="76" loading="lazy" decoding="async">';
 const t=thumbnails[d.id];return t?`<img class="demo-shot" src="./assets/demos/${d.id}.webp?v=${t.hash}" alt="" width="${t.width}" height="${t.height}" loading="lazy" decoding="async">`:'';
}
/** Pages that belong to a gallery section but run outside the gallery player. */
const sectionLinks={littlelands:[['play','Littlelands, full window','Town life, swimming, ledges and audio','fullscreen'],['map-editor','Map editor','Paint terrain, place props and play','palette'],['puppet','Sprite puppets','Painted parts with drawing tracks','gesture']]};
for(const group of demoGroups){const items=demoCatalog.filter(d=>d.group===group.id);const heading=document.createElement('div');heading.className='demo-group section-label';heading.textContent=group.label;heading.title=group.description;$('demo-list').append(heading);
 for(const [page,title,detail,glyph] of sectionLinks[group.id]||[]){const link=document.createElement('a');link.className='demo-card demo-link-card';link.href=siteURL(page);link.innerHTML=`<span class="demo-thumb demo-link-thumb">${icon(glyph)}</span><span class="demo-card-copy"><strong>${title}</strong><small>${detail}</small></span>`;$('demo-list').append(link);}
 for(const d of items){
  const button=document.createElement('button');button.className='demo-card';button.dataset.demo=d.id;button.style.setProperty('--demo-color',d.color);
  button.innerHTML=`<span class="demo-thumb">${thumbnailHTML(d)}</span><span class="demo-card-copy"><strong>${d.title}</strong><small>${d.category}</small></span>`;button.onclick=()=>select(d.id);$('demo-list').append(button);
 }
}
function cleanup(){cancelAnimationFrame(galleryFrame);galleryFrame=0;mapDemo?.dispose();mapDemo=null;gameDemo?.dispose();gameDemo=null;mountingPlayer=false;onRuntime=false;nativeGym?.dispose();nativeGym=null;bottleWide=false;$('demo-art').style.background='';bottleControls?.dispose();bottleControls=null;reviewLive=false;pointers?.dispose();pointers=null;playbackRate=1;reviewBeat=null;loopBeat=false;ensembleSoundTime=-Infinity;ensembleSoundEvents.clear();scrubPending=null;stopMotion();wander=false;nextWalk=0;token++;worker?.terminate();worker=null;controller?.dispose();controller=null;renderer?.dispose();renderer=null;renderedScene=null;ready=false;inFlight=false;pending=null;offset={x:0,y:0};drag=null;$('demo-stage').style.transform='';failed=false;
 // The next demo may load asynchronously: drop the previous demo's buttons, caption and test hook so nothing can reach the disposed controller.
 $('demo-controls').replaceChildren();$('demo-caption').textContent='';delete window.posecraftGallery;delete $('demo-player').dataset.state;}
const timedScenes=new Set(['campfire-night','ship-in-a-bottle','loveseat-stairs','gym-routine']);
const actionReview=()=>{if(nativeGym||selected?.id!=='gym-routine')return null;const review=helpers.gymActionReviews.find(r=>r.clip===documentData?.actors.find(a=>a.id==='atlas')?.inputs.action);return review?{...review,duration:documentData.packs.atlas.clips[review.clip].duration}:null;};
const sceneDuration=()=>selected?.id==='campfire-night'||documentData?.fluid?180:Math.min(180,Math.max(...documentData.actors.map(a=>{const p=documentData.packs[a.pack],state=p.states[a.inputs?.action]||p.states[p.initial];return p.clips[state.clip].duration;})));
function select(id,seed,mode){
 const routed=id==='game-of-catch'&&(mode==='obstacles'||mode!=='open-field'&&selected?.id===id&&!!documentData?.objectGames?.[0]?.navigation),previousSkill=selected?.id===id?documentData?.objectGames?.[0]?.participants[0]?.skill:undefined;
 cleanup();selected=findDemo(id)||demoCatalog[0];documentData=null;helpers={};$('download-demo').disabled=true;
 frame=null;time=0;last=null;debug=selected.id==='drop-lab';playing=!media.matches;const mine=token;
 const url=new URL(location.href);url.hash=selected.id;if(routed)url.searchParams.set('obstacles','1');else url.searchParams.delete('obstacles');history.replaceState(null,'',url);document.title=selected.title+' · Posecraft demos';
 document.querySelectorAll('[data-demo]').forEach(b=>{b.classList.toggle('active',b.dataset.demo===selected.id);b.setAttribute('aria-pressed',String(b.dataset.demo===selected.id));});
 $('demo-title').textContent=selected.title;$('demo-category').textContent=selected.category;$('demo-description').textContent=selected.description;$('demo-instruction').textContent=selected.instruction;$('demo-features').replaceChildren(...selected.features.map(v=>{const span=document.createElement('span');span.textContent=v;return span;}));
 const episode=selected.kind==='episode',isMap=selected.kind==='map',isWwzard=selected.id==='wwzard-desk',mapQuery=new URLSearchParams(location.search).get('renderer')==='webgl2'?'?renderer=webgl2':'';$('standalone-demo').hidden=!isMap&&!isWwzard;$('standalone-demo').href=isWwzard?'./wwwzard.html':'./play.html'+mapQuery;$('edit-demo').hidden=false;$('edit-demo').href=isMap?'./map-editor.html'+mapQuery:(import.meta.env.MODE==='demos'?(episode?'../studio/director.html':'../studio/'):(episode?'./director.html':'./'))+'?demo='+selected.id+(routed?'&obstacles=1':'');$('edit-demo').innerHTML=icon('edit')+(isMap?'Map editor':episode?'Edit in Director':'Edit in Studio');$('demo-scrub').hidden=true;$('demo-sound').hidden=episode;$('demo-sound').classList.toggle('active',sound.enabled);$('demo-sound').innerHTML=icon('play_arrow')+(sound.enabled?'Sound on':'Sound off');$('demo-stage').classList.toggle('draggable',selected.id==='zero-gravity');$('demo-status').textContent='Loading demo…';
 const native=selected.id==='gym-routine'&&nativeGymRequested(),needsPlayer=selected.kind==='scene'&&selected.id!=='corner-shop'&&!native;
 const documentFor=demoHelper=>native?{kind:'workout3d',presentation:'live'}:routed?demoHelper.createCatchNavigation():loadedDemo(selected.id);
 // Restarts and mode changes reuse loaded modules synchronously, exactly as before lazy loading.
 const cached=helperCache.get(selected.id);
 const ready=cached&&(!needsPlayer||player.createIllustrationController)&&(!episode||player.mountRenderer)&&documentFor(cached);
 if(ready){documentData=ready;helpers=cached;start(mine,seed,mode,previousSkill,routed);transport();return;}
 Promise.all([native||routed?null:loadDemo(selected.id),demoHelpers[selected.id]?.(),episode?import('../src/episode.js'):null,needsPlayer?scenePlayer():episode?import('../src/render-mount.js'):null]).then(([,demoHelper,episodeModule,playerModules])=>{
  if(mine!==token)return;
  helpers={...demoHelper,...episodeModule};helperCache.set(selected.id,helpers);player={...player,...playerModules};documentData=documentFor(helpers);
  start(mine,seed,mode,previousSkill,routed);
 }).catch(error=>{if(mine===token)fail(error.message);});
 transport();
}
/** The rest of select(), once the demo's document and modules have loaded. */
function start(mine,seed,mode,previousSkill,routed){
 const episode=documentData.kind==='episode';
 if(seed!==undefined&&documentData.ensemble)documentData.ensemble.seed=seed;if(seed!==undefined&&documentData.behaviorGraph)documentData.behaviorGraph.seed=seed;if(selected.id==='gym-routine'&&mode&&mode!=='workout'){documentData.presentation='sequence';if(mode==='review-workout')mode='workout';if(helpers.gymActionReviews.some(r=>r.clip===mode)){const p=documentData.packs.atlas;p.inputs.action.options.push(mode);p.states[mode]={clip:mode};}}if(mode)for(const a of documentData.actors||[]){const p=documentData.packs[a.pack];if(p.inputs.action?.options.includes(mode)){a.inputs={...a.inputs,action:mode};const state=Object.entries(p.states).find(([,s])=>s.clip===mode);if(state)p.initial=state[0];}}if(documentData.objectGames?.length){if(previousSkill!==undefined)for(const p of documentData.objectGames[0].participants)p.skill=previousSkill;if(seed!==undefined)documentData.objectGames[0].seed=seed;if(mode?.startsWith('skill:'))for(const p of documentData.objectGames[0].participants)p.skill=+mode.slice(6);}
 $('demo-scrub').hidden=documentData.presentation==='live'||!episode&&!timedScenes.has(selected.id);if(documentData.kind!=='workout3d'&&!episode&&timedScenes.has(selected.id))$('demo-scrub').max=sceneDuration();$('demo-status').textContent='Preparing demo…';
 if(selected.kind==='map'){mountingPlayer=true;const mapRenderer=new URLSearchParams(location.search).get('renderer');import('../examples/map-demo.js').then(({mountMapDemo})=>{if(mine!==token)return;mountingPlayer=false;mapDemo=mountMapDemo(documentData,{playing,sound:sound.enabled,...(['canvas2d','webgl2'].includes(mapRenderer)?{renderer:mapRenderer}:{}),onPlayingChange:value=>{playing=value;transport();},onError:error=>{if(mine===token)report(error.message);}});transport();}).catch(error=>{if(mine===token){mountingPlayer=false;fail(error.message);}});transport();return;}
 if(selected.id==='corner-shop'){
  mountingPlayer=true;
  import('../examples/game-demo.js').then(({mountGameDemo})=>{
   if(mine!==token)return;
   mountingPlayer=false;
   gameDemo=mountGameDemo(documentData,{playing,onPlayingChange:value=>{playing=value;transport();},onEvent:event=>sound.handle(event),onError:error=>{if(mine===token)report(error.message);}});
   transport();
  }).catch(error=>{if(mine===token){mountingPlayer=false;fail(error.message);}});
  transport();return;
 }
 if(documentData.kind==='workout3d'){
  mountingPlayer=true;
  import('./workout-demo.js').then(({mountWorkoutDemo})=>{if(mine!==token)return;mountingPlayer=false;nativeGym=mountWorkoutDemo({playing,onPlayingChange:value=>{playing=value;transport();},onError:error=>{if(mine===token)report(error.message);}});transport();}).catch(error=>{if(mine===token){mountingPlayer=false;fail(error.message);}});transport();return;
 }
 if(episode){
  $('demo-scrub').max=helpers.episodeDuration(documentData);$('demo-controls').innerHTML='<div id="demo-shots" class="demo-shots"></div>';let start=0;
  for(const s of documentData.shots){const t=start,b=document.createElement('button');b.textContent=s.name;b.dataset.shot=s.id;b.onclick=()=>{time=t;playing=false;requestFrame();transport();};$('demo-shots').append(b);start+=s.duration;}
  worker=new Worker(new URL('../src/episode-worker.js',import.meta.url),{type:'module'});worker.onmessage=({data:m})=>{if(mine!==token)return;if(m.type==='ready'){ready=true;requestFrame();}else if(m.type==='frame'){inFlight=false;show(m.frame);if(pending!==null)send();}else if(m.type==='error')report(m.message);};worker.onerror=e=>{if(mine===token)report(e.message);};worker.postMessage({type:'init',project:documentData});
 }else{
  const mountScene=features=>{
   if(mine!==token)return;
   onRuntime=!!features&&player.supportsIllustration(documentData,features);
   // Physics and kernel scenes run in the simulation worker; only they load its client.
   if(onRuntime)play(redrawAfterCommands(player.createIllustrationController(documentData,features),mine));
   else import('../src/worker.js').then(({WorkerSceneController})=>{if(mine===token)play(new WorkerSceneController(documentData,{onError:e=>{if(mine===token)report(e.message);}}));}).catch(error=>{if(mine===token)fail(error.message);});
  };
  const play=scene=>{
   drawControls();controller=scene;controller.onFrame=f=>{if(mine===token)show(f);};controller.subscribe(e=>{if(mine===token)sound.handle(e);});show(controller.frame());pointers=player.mountScenePointers($('demo-art'),documentData,controller,{onInteract:()=>{if(!playing)resume();}});bottleControls=player.mountBottleControls($('demo-art'),documentData,controller,{onInteract:()=>{if(!playing)resume();},onStatus:message=>{$('demo-status').textContent=message;if($('bottle-phone'))$('bottle-phone').textContent=bottleControls?.motionEnabled?'Motion off':'Enable phone';}});if(!playing)controller.pause();Promise.resolve(controller.ready).then(()=>{if(mine===token)$('demo-status').textContent=selected.id==='ship-in-a-bottle'?'Live · editable ship and scenery':selected.id==='loveseat-stairs'?'Live · 2 carriers · shared furniture':selected.id==='gym-routine'?(documentData.presentation==='live'?'Live · Atlas · stats drive each attempt':'Animation review · fixed outcome'):(n=>'Live · '+n+(n===1?' character':' characters'))(sceneCharacters(documentData).length);}).catch(()=>{});transport();
  };
  if(!player.canUseIllustrationPreview(documentData))mountScene(null);
  else{
   const readyFeatures=player.currentPreviewFeatures(documentData);
   if(readyFeatures)mountScene(readyFeatures);
   else player.loadPreviewFeatures(documentData).then(mountScene).catch(error=>{if(mine===token)fail(error.message);});
  }
 }
 transport();
}
/** An error from a mounted demo (map, game, worker): pause and say so; its controls stay usable. */
function report(message){playing=false;$('demo-status').textContent='Could not play this demo: '+message;transport();}
/** A demo that failed to load: stop it, explain, and offer a retry in place of its controls. */
function fail(message){
 playing=false;failed=true;const id=selected?.id;
 worker?.terminate();worker=null;controller?.dispose();controller=null;pointers?.dispose();pointers=null;
 $('demo-status').textContent='Could not play this demo: '+message;$('demo-caption').textContent='';$('demo-player').dataset.state='error';
 const note=document.createElement('p');note.className='demo-error';note.setAttribute('role','alert');note.textContent=navigator.onLine===false?'This demo could not load while offline.':'This demo could not load.';
 const retry=document.createElement('button');retry.id='demo-retry';retry.type='button';retry.textContent='Try again';retry.onclick=()=>select(id);
 $('demo-controls').replaceChildren(note,retry);transport();
}
function show(f){
 frame=f;window.posecraftGallery={demo:selected?.id,frame:f};if($('camp-fire'))$('camp-fire').textContent=f.ensemble?.fire?.lit===false?'Light fire':'Put fire out';if(scrubPending!==null&&Math.abs(f.time-scrubPending)<.03)scrubPending=null;const episode=documentData.kind==='episode',scene=episode?documentData.scenes[f.scene]:documentData;
 if(!renderer||renderedScene!==scene.id){renderer?.dispose();renderer=player.mountRenderer($('demo-art'),scene,f,{physicsDebug:debug,colliders:debug});renderedScene=scene.id;}else renderer.update(f);
 const svg=$('demo-art').querySelector('svg');if(svg&&f.ensemble){const share=helpers.shareView?helpers.shareView(f):f.ensemble.share;svg.dataset.sharePhase=share?.phase||'';svg.dataset.shareGiver=share?.giver||'';svg.dataset.shareReceiver=share?.receiver||'';svg.dataset.shareOwner=share?.owner||'';svg.dataset.shareContact=String(share?.contact??'');}
 if(svg&&f.behavior){svg.dataset.behaviorState=f.behavior.state;svg.dataset.behaviorVariables=JSON.stringify(f.behavior.variables);svg.dataset.action=JSON.stringify(f.behavior.actions?.atlas||{});}
 if(f.ensemble){const key=e=>JSON.stringify([e.type,e.time,e.actors]);if(playing&&f.time>=ensembleSoundTime)for(const event of f.ensemble.events)if(!ensembleSoundEvents.has(key(event)))sound.handle(event);ensembleSoundEvents=new Set(f.ensemble.events.map(key));ensembleSoundTime=f.time;}
 $('demo-caption').textContent=episode?documentData.shots[f.shotIndex].name:selected.group==='living'?`Wwwzard · ${(f.behavior?.state||f.actors.find(a=>a.id==='wwzard')?.state||'working').replaceAll('-',' ')}`: selected.id==='a-little-handoff'?(()=>{const owner=f.objects?.find(o=>o.id==='gift')?.owner?.actor;return `${owner==='recipient'?'Moss holds the gift':'Clover holds the gift'} · ${Math.floor(f.behavior?.variables.exchanges||0)} exchanges`;})():selected.id==='game-of-catch'?(()=>{const game=f.objectGames?.[0];return game?`${game.phase.replaceAll('-',' ')} · ${game.catches} catches · ${game.misses} misses · ${game.throws} throws`:'Preparing the next throw';})():selected.id==='ship-in-a-bottle'?f.fluid?`${f.fluid.grabbed===2?'Two grips · rotation held':f.fluid.grabbed===1?'One grip · hanging from your hand':'Floating · water and ship settle independently'} · wind ${Math.abs(f.fluid.wind).toFixed(1)}`:'Authored ship preview':selected.id==='loveseat-stairs'?(()=>{const b=helpers.loveseatBeat(f.time,f.actors.find(a=>a.id==='lower')?.inputs.action);return b.rests[0]>.2?'Lower mover rests one arm · partner takes the load':b.rests[1]>.2?'Upper mover rests one arm · partner takes the load':'Climbing together · hands stay on the loveseat';})():selected.id==='gym-routine'?(()=>{if(actionReview())return 'Atlas · '+actionReview().label;if(f.behavior){const a=f.behavior.actions?.atlas,v=f.behavior.variables;return `Atlas · ${(a?.activity||f.behavior.state).replaceAll('-',' ')} · fatigue ${Math.round(v.fatigue||0)} · dehydration ${Math.round(v.dehydration||0)}`;}const b=helpers.gymPhase(f.time,f.actors.find(a=>a.id==='atlas')?.inputs.action);return `Atlas · ${b.phase} · ${b.phase==='bench press'?b.benchReps+' / 3 presses':b.completed+' / 8 pull-ups'}`;})():selected.id==='campfire-night'?f.actors.filter(a=>a.activity).map(a=>documentData.actors.find(v=>v.id===a.id).name+': '+a.activity).join(' / '):selected.id==='light-and-shade'?'One connected corner / point lights react to position': selected.id==='turn-and-pose'?'Ona · Dummy / projected faces, depth order and authored shapes':selected.id==='shake-and-settle'?f.actors.map(a=>documentData.actors.find(v=>v.id===a.id).name+': '+(a.recovery?.phase||a.response).replaceAll('-',' ')).join(' · '):selected.id==='drop-lab'?'Loose · Protect head · Brace':selected.id==='zero-gravity'?'Drag to move the container':'One cast, four different performances';
 if(episode){document.querySelectorAll('[data-shot]').forEach(b=>b.classList.toggle('active',b.dataset.shot===f.shot));$('demo-status').textContent=scene.name+' · '+scene.actors.length+' characters';}transport();
}
function send(){if(!ready||inFlight||pending===null)return;inFlight=true;worker.postMessage({type:'frame',time:pending});pending=null;}
function requestFrame(){pending=Math.min(time,helpers.episodeDuration(documentData));send();}
function transport(){scheduleGalleryFrame();$('download-demo').disabled=!documentData||failed||mountingPlayer;const episode=documentData?.kind==='episode';$('demo-play').innerHTML=icon(playing?'pause':'play_arrow');$('demo-play').setAttribute('aria-label',playing?'Pause demo':'Play demo');if(failed){$('demo-time').textContent='Unavailable';}else if(!documentData){$('demo-time').textContent='Loading…';}else if(mapDemo||gameDemo||mountingPlayer||nativeGym||documentData.presentation==='live'&&!reviewLive){$('demo-time').textContent=playing?'Live illustration':'Paused';}else if(timedScenes.has(selected?.id)){const duration=sceneDuration(),t=scrubPending??(documentData.presentation==='live'||actionReview()?Math.min(duration,frame?.time||0):(frame?.time||0)%duration);$('demo-scrub').value=t;$('demo-time').textContent=(reviewLive?'Replay: ':'')+t.toFixed(1)+' / '+duration+' s';}else if(episode){$('demo-scrub').value=time;$('demo-time').textContent=time.toFixed(1)+' / '+helpers.episodeDuration(documentData).toFixed(0)+' s';}else $('demo-time').textContent=playing?'Live preview':'Paused';}
const targets=()=>sceneCharacters(documentData).filter(a=>$('demo-target')?.value==='all'||a.id===$('demo-target')?.value);
function resume(){playing=true;last=null;controller?.play();transport();}
function drawControls(){
 $('demo-controls').innerHTML=`<label>Cast<select id="demo-target"><option value="all">Everyone</option></select></label><div id="demo-actions" class="demo-actions"></div>`;
 for(const a of sceneCharacters(documentData)){const option=document.createElement('option');option.value=a.id;option.textContent=a.name;$('demo-target').append(option);}
 const action=(id,label,fn)=>{const b=document.createElement('button');b.id=id;b.textContent=label;b.onclick=()=>{resume();fn();};$('demo-actions').append(b);};
 if(selected.id==='wwzard-desk'){
  $('demo-target').parentElement.remove();
  const moodGroup=document.createElement('div');moodGroup.className='wwzard-moods';moodGroup.setAttribute('role','group');moodGroup.setAttribute('aria-label','How Wwwzard feels');
  for(const [name,value] of [['Disappointed',0],['Normal',1],['Angry',2]]){
   const button=document.createElement('button');button.type='button';button.textContent=name;button.id='wwzard-mood-'+name.toLowerCase();
   button.setAttribute('aria-pressed',String(documentData.behaviorGraph.variables.mood===value));
   button.onclick=()=>{controller.dispatch('mood-'+name.toLowerCase());documentData.behaviorGraph.variables.mood=value;moodGroup.querySelectorAll('button').forEach(choice=>choice.setAttribute('aria-pressed',String(choice===button)));$('demo-status').textContent=name+' selected; starts with his next movement.';};
   moodGroup.append(button);
  }
  $('demo-controls').insertBefore(moodGroup,$('demo-actions'));
  action('wwzard-visitor','Say hello',()=>controller.dispatch('visitor'));
  action('wwzard-close-laptop','Close laptop',()=>controller.dispatch('close-laptop'));
  action('wwzard-open-laptop','Open laptop',()=>controller.dispatch('open-laptop'));
  action('wwzard-quiet','Give him a moment',()=>controller.dispatch('quiet'));
  const link=document.createElement('a');link.className='demo-edit';link.href='./wwwzard.html';link.textContent='Open website preview';$('demo-actions').append(link);
 }else if(portfolioScenes.has(selected.id)){
  $('demo-target').parentElement.remove();
  const events=selected.id==='wwwzard-contact'?['ready','typing','almost-done','sending','sent','error','wake','visitor','compose']:selected.id==='wwwzard-stories'?['turn-page','visitor']:['inspect-project','visitor'];
  for(const event of events)action('portfolio-'+event,event==='visitor'?'Say hello':event[0].toUpperCase()+event.slice(1),()=>controller.dispatch(event));
  if(selected.id==='wwwzard-contact')for(const side of ['Left','Right']){
   const label=document.createElement('label');label.textContent=side+' key press ';const input=document.createElement('input');input.type='range';input.min='0';input.max='1';input.step='.05';input.value='0';input.setAttribute('aria-label',side+' key press');
   input.oninput=()=>{const value=+input.value;controller.dispatch('typing');controller.setVariable('key'+side+'Y',-value);controller.setVariable('key'+side+'NY',value);controller.setVariable('keySoloY',-value);controller.setVariable('keySoloNY',value);show(controller.frame());};label.append(input);$('demo-actions').append(label);
  }

 }else if(selected.id==='a-little-handoff'){
  $('demo-target').parentElement.remove();for(const beat of helpers.handoffReviews)action('handoff-'+beat.id,beat.label,()=>{playing=false;controller.pause();controller.seek(beat.time);transport();});action('handoff-live','Play exchange',()=>{select(selected.id);resume();});
 }else if(selected.id==='game-of-catch'){
  $('demo-target').parentElement.remove();
  action('catch-nudge','Surprise bounce',()=>{const ball=frame?.objects?.[0];if(ball?.owner)controller.objectCommand({type:'release',object:ball.id,vx:180,vy:-420});else controller.objectCommand({type:'impulse',object:documentData.objects[0].id,vx:120,vy:-320});});
  action('catch-obstacles',documentData.objectGames[0].navigation?'Open field':'Walk around obstacles',()=>select(selected.id,documentData.objectGames[0].seed,documentData.objectGames[0].navigation?'open-field':'obstacles'));
  action('catch-new','New game',()=>select(selected.id,crypto.getRandomValues(new Uint32Array(1))[0]));
  const skill=document.createElement('label');skill.innerHTML='Catch skill<select id="catch-skill"><option value="0.88">Friendly practice</option><option value="1">Reliable hands</option><option value="0.2">Butterfingers</option></select>';skill.querySelector('select').onchange=e=>{const value=+e.target.value;select(selected.id,documentData.objectGames[0].seed,'skill:'+value);};$('demo-actions').append(skill);$('catch-skill').value=String(documentData.objectGames[0].participants[0].skill);
 }else if(documentData.fluid){
  $('demo-target').parentElement.remove();const wind=value=>{documentData.fluid.wind=value;controller.fluidInput({type:'wind',value});const mode=Math.abs(value)<.2?'calm':Math.abs(value)<1?'breeze':'gust';documentData.actors.find(a=>a.id===documentData.fluid.contents).inputs.action=mode;controller.setInput(documentData.fluid.contents,'action',mode);$('bottle-wind').value=value;};
  const label=document.createElement('label');label.innerHTML='<span>Wind</span><input id="bottle-wind" type="range" min="-2" max="2" step=".05" aria-label="Wind strength and direction" value="'+documentData.fluid.wind+'">';$('demo-controls').prepend(label);$('bottle-wind').oninput=e=>{resume();wind(+e.target.value);};
  for(const [id,title,value]of [['calm','No wind',0],['breeze','Breeze',.6],['gust','Gust',1.5]])action('scene-'+id,title,()=>wind(value));
  action('bottle-nudge','Swirl water',()=>controller.fluidInput({type:'nudge',ax:1100,ay:-350}));
  const mobile=document.createElement('button');mobile.id='bottle-phone';mobile.textContent='Enable phone';mobile.onclick=async()=>{if(bottleControls.motionEnabled){bottleControls.disableMotion();mobile.textContent='Enable phone';$('demo-status').textContent='Phone motion off.';}else{resume();await bottleControls.enableMotion();mobile.textContent=bottleControls.motionEnabled?'Motion off':'Enable phone';}};$('demo-actions').append(mobile);
  const room=document.createElement('button');room.id='bottle-room';room.textContent='More room';room.onclick=()=>{bottleWide=!bottleWide;$('demo-art').querySelector('svg')?.setAttribute('viewBox',bottleWide?'-320 -35 1440 810':'0 0 800 450');$('demo-art').style.background=bottleWide?'#193039':'';room.textContent=bottleWide?'Closer view':'More room';room.setAttribute('aria-pressed',String(bottleWide));};$('demo-actions').append(room);
  const review=document.createElement('button');review.id='bottle-review';review.textContent='Review motion';review.onclick=()=>{reviewLive=!reviewLive;$('demo-scrub').hidden=!reviewLive;review.textContent=reviewLive?'Hide replay':'Review motion';transport();};$('demo-actions').append(review);
 }else if(['ship-in-a-bottle','loveseat-stairs','gym-routine'].includes(selected.id)){
  $('demo-target').parentElement.remove();const choices=selected.id==='ship-in-a-bottle'?[['calm','Calm'],['breeze','Breeze'],['gust','Gust']]:selected.id==='loveseat-stairs'?[['carry','Climb'],['rest-left','Rest lower arm'],['rest-right','Rest upper arm']]:[['workout','Live workout'],['review-workout','Recorded routine'],['full-set','Eight reps'],['fail-six','Fail after six'],['fail-seven','Fail after seven']];
  for(const [mode,label] of choices)action('scene-'+mode,label,()=>{select(selected.id,undefined,mode);resume();});
  if(selected.id==='gym-routine'){const native=document.createElement('a');native.id='native-gym-link';native.href='./demos.html?native=1#gym-routine';native.textContent='Native 3D version';native.className='demo-edit';$('demo-actions').append(native);const nativeStudio=document.createElement('a');nativeStudio.href=siteURL('native-studio');nativeStudio.textContent='Native 3D Studio';nativeStudio.className='demo-edit';$('demo-actions').append(nativeStudio);const comparison=document.createElement('a');comparison.id='atlas-3d-link';comparison.href='./atlas-3d.html';comparison.textContent='Compare 3D Atlas';comparison.className='demo-edit';$('demo-actions').append(comparison);const choices=document.createElement('select');choices.id='gym-grip-review';choices.setAttribute('aria-label','Action variations');choices.add(new Option('Choose variation…',''));for(const v of helpers.gymActionReviews)choices.add(new Option(v.label,v.clip));choices.value=actionReview()?.clip||'';choices.onchange=()=>{if(choices.value){select(selected.id,undefined,choices.value);resume();}};const label=document.createElement('label');label.textContent='Action variations';label.append(choices);$('demo-actions').append(label);}
  if(selected.id==='gym-routine'&&documentData.presentation==='live'){
   action('gym-tired','Tired',()=>controller.setVariable('fatigue',85));action('gym-thirsty','Thirsty',()=>controller.setVariable('dehydration',80));action('gym-fresh','Fresh',()=>{controller.setVariable('fatigue',0);controller.setVariable('dehydration',0);});
   action('gym-new','New workout',()=>select(selected.id,crypto.getRandomValues(new Uint32Array(1))[0]));
   const review=document.createElement('button');review.id='gym-review';review.textContent='Review events';review.onclick=()=>{reviewLive=!reviewLive;$('demo-scrub').hidden=!reviewLive;review.textContent=reviewLive?'Hide replay':'Review events';transport();};$('demo-actions').append(review);
  }else if(selected.id!=='ship-in-a-bottle'){
   const beats=actionReview()?[{id:'grip',label:actionReview().label,start:0,end:actionReview().duration}]:selected.id==='gym-routine'?helpers.gymBeats:documentData.actors.find(a=>a.id==='lower')?.inputs.action==='carry'?helpers.loveseatBeats:[{id:'rest',label:'Release, rest and regrip',start:0,end:6}],review=document.createElement('div');review.className='motion-review';review.innerHTML='<label>Review<select id="demo-beat" aria-label="Review action"><option value="">Whole scene</option>'+beats.map(b=>'<option value="'+b.id+'">'+b.label+'</option>').join('')+'</select></label><label>Speed<select id="demo-speed" aria-label="Playback speed"><option value="1">1×</option><option value="0.5">½×</option><option value="0.25">¼×</option></select></label><label><input id="demo-loop-beat" type="checkbox">Loop action</label><button id="demo-frame" aria-label="Advance one frame">'+icon('skip_previous')+'</button>';$('demo-controls').append(review);$('demo-speed').value=String(playbackRate);if(actionReview()){reviewBeat=beats[0];$('demo-beat').value='grip';}
   $('demo-speed').onchange=e=>playbackRate=+e.target.value;
   $('demo-beat').onchange=e=>{reviewBeat=beats.find(b=>b.id===e.target.value)||null;if(reviewBeat){playing=false;controller.pause();scrubPending=reviewBeat.start;controller.seek(reviewBeat.start);transport();}};
   $('demo-loop-beat').onchange=e=>loopBeat=e.target.checked;
   $('demo-frame').onclick=()=>{playing=false;controller.pause();scrubPending=Math.min(sceneDuration(),(scrubPending??frame?.time??0)+1/30);controller.seek(scrubPending);transport();};
  }
 }else if(selected.id==='campfire-night'){
  $('demo-target').parentElement.remove();
  for(const [id,label] of [['conversation','Conversation'],['doze','Daydream'],['meteor','Meteor'],['share','Share a treat']])action('camp-'+id,label,()=>controller.triggerEnsemble(id));
  action('camp-fire','Put fire out',()=>controller.dispatch(frame?.ensemble?.fire?.lit===false?'ignite-fire':'extinguish-fire'));
  const review=document.createElement('button');review.id='camp-review';review.textContent='Review events';review.onclick=()=>{reviewLive=!reviewLive;$('demo-scrub').hidden=!reviewLive;review.textContent=reviewLive?'Hide replay':'Review events';review.setAttribute('aria-pressed',String(reviewLive));transport();};$('demo-actions').append(review);
  action('camp-new','New evening',()=>select(selected.id,crypto.getRandomValues(new Uint32Array(1))[0]));
  const beat=document.createElement('select');beat.id='camp-reaction';beat.setAttribute('aria-label','Campfire reaction demo');
  for(const [value,label] of [['','More reactions…'],['share-missed','Missed offer'],['share-help','Friend calls out'],['burn','Burned treat']])beat.add(new Option(label,value));
  beat.onchange=()=>{const event=beat.value;if(event){resume();controller.triggerEnsemble(event);beat.value='';}};$('demo-actions').append(beat);
 }else if(selected.id==='light-and-shade'){
  // Material lighting relights the cast; receiver lighting keeps cast shadows and the floor reflection.
  documentData.lighting=helpers.lightingConfig(documentData);
  const cast=()=>documentData.materialLighting.actors,key=()=>documentData.materialLighting.lights[0];
  const redraw=()=>{document.querySelectorAll('[data-light-control]').forEach(input=>input.value=documentData.lighting[input.dataset.lightControl]);document.querySelectorAll('[data-material-control]').forEach(input=>input.value=input.dataset.materialControl==='ambient'?documentData.materialLighting.ambient:key()[input.dataset.materialControl]);renderer?.dispose();renderer=null;show(frame||controller.frame());};
  const relight=patch=>{Object.assign(documentData.lighting,patch);redraw();};
  const look=name=>{const preset=helpers.lightPresets[name];documentData.materialLighting=helpers.presetMaterial(name,cast());Object.assign(documentData.lighting,{enabled:true,...preset.receiver});controller.setInput('studio-light','light',1);if(!playing)controller.tick?.();$('demo-light-level').value=1;document.querySelectorAll('[data-look]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.look===name)));$('demo-status').textContent=preset.label+' · material lighting';redraw();};
  for(const [id,name,label] of [['light-warm','warm','Warm key'],['light-cool','moon','Moonlight'],['light-lamp','lamp','Desk lamp']]){action(id,label,()=>look(name));$(id).dataset.look=name;$(id).setAttribute('aria-pressed',String(name==='warm'));}
  action('light-flat','Unlit',()=>{controller.setInput('studio-light','light',0);if(!playing)controller.tick?.();$('demo-light-level').value=0;relight({enabled:false});$('demo-status').textContent='Unlit · authored colors';});
  action('light-jump','Jump',()=>{for(const a of targets()){controller.clearPreview(a.id);controller.setInput(a.id,'action','tuck-jump');}});
  action('light-turn','Turn',()=>{for(const a of targets()){controller.clearPreview(a.id);controller.setInput(a.id,'action','turnaround');}});
  const controls=document.createElement('div');controls.className='lighting-controls';
  controls.innerHTML=`<label>Light level<input id="demo-light-level" aria-label="Light level" type="range" min="0" max="1" step=".05" value="1"></label>`
   +[['angle','Key direction',-180,180,1],['intensity','Key intensity',0,2,.05],['ambient','Ambient',0,1,.05]].map(([id,label,min,max,step])=>`<label>${label}<input data-material-control="${id}" aria-label="${label}" type="range" min="${min}" max="${max}" step="${step}" value="${id==='ambient'?documentData.materialLighting.ambient:key()[id]}"></label>`).join('')
   +[['shadowLength','Shadow length',0,3,.05],['softness','Softness',0,16,1],['reflection','Reflection',0,.8,.05]].map(([id,label,min,max,step])=>`<label>${label}<input data-light-control="${id}" aria-label="${label}" type="range" min="${min}" max="${max}" step="${step}" value="${documentData.lighting[id]}"></label>`).join('');
  $('demo-controls').append(controls);
  // The light level is a scene input, so it eases through the same path a website uses.
  $('demo-light-level').oninput=e=>{controller.setInput('studio-light','light',+e.target.value);if(!playing){controller.tick?.();show(controller.frame());}};
  controls.querySelectorAll('[data-material-control]').forEach(input=>input.oninput=()=>{const field=input.dataset.materialControl;if(field==='ambient')documentData.materialLighting.ambient=+input.value;else{key()[field]=+input.value;if(field==='angle')documentData.lighting.angle=+input.value;}redraw();});
  controls.querySelectorAll('[data-light-control]').forEach(input=>input.oninput=()=>relight({enabled:true,[input.dataset.lightControl]:+input.value}));
 }else if(selected.id==='turn-and-pose'){
  const play=clip=>{for(const a of targets()){controller.clearPreview(a.id);controller.setInput(a.id,'action',clip);}for(const input of document.querySelectorAll('[data-spatial-control]')){input.value=0;input.nextElementSibling.value='0';}};
  action('study-turn','Turnaround',()=>play('turnaround'));action('study-glance','Look around',()=>play('glance'));action('study-reach','Reach & hide',()=>play('reach-depth'));action('study-jump','Tuck jump',()=>play('tuck-jump'));action('study-extremities','Hands & feet',()=>play('hands-feet'));
  const controls=document.createElement('div');controls.className='spatial-controls';controls.innerHTML=[['body','Body turn',-180,180],['head','Head turn',-90,90],['depth','Arm depth',-40,40],['shape','Shape / tuck',0,100]].map(([id,label,min,max])=>`<label>${label}<input data-spatial-control="${id}" aria-label="${label}" type="range" min="${min}" max="${max}" value="0"><output>0</output></label>`).join('');$('demo-controls').append(controls);
  const preview=()=>{playing=false;controller.pause();for(const a of targets()){const get=id=>+document.querySelector(`[data-spatial-control="${id}"]`).value,arm=a.pack==='ona'?'rightArm':'rightUpper',values={'root.yaw':get('body'),'head.yaw':get('head'),[arm+'.z']:get('depth')};if(a.pack==='ona')values['rightForearm.rotation']=-get('shape')*.7;else{values['rightThigh.yaw']=-get('shape');values['rightCalf.yaw']=get('shape')*1.3;}controller.previewClip(a.id,'idle',0,values);}transport();};
  controls.querySelectorAll('input').forEach(input=>input.oninput=()=>{input.nextElementSibling.value=input.value;preview();});$('demo-target').onchange=preview;
 }else if(selected.id==='shake-and-settle'){
  action('shake-scene','Shake scene',()=>{shakeStart=performance.now();for(const a of targets())controller.interact(a.id,'toss',.7);});
  phone??=new helpers.PhoneMotion(phoneStatus);
  const b=document.createElement('button');b.id='phone-motion';b.onclick=()=>{if(phone.enabled){stopMotion();controller.setAcceleration(0,0);$('demo-status').textContent='Phone motion off.';}else{resume();phone.enable().then(phoneButton);}};$('demo-actions').append(b);phoneButton();
  action('wander-cast','Walk around',()=>{wander=!wander;nextWalk=0;$('wander-cast').classList.toggle('active',wander);$('wander-cast').setAttribute('aria-pressed',String(wander));});
 }else if(selected.id==='drop-lab'){
  action('drop-cast','Drop',()=>{for(const a of targets()){controller.setBehavior(a.id,{mode:a.id==='loose'?'ragdoll':'protective',strategy:a.id==='brace'?'brace':'protect',resistance:.75,gravity:1,autoRecover:true});controller.interact(a.id,'drop');}});
  action('toss-cast','Toss',()=>{for(const a of targets()){controller.setBehavior(a.id,{mode:a.id==='loose'?'ragdoll':'protective',strategy:a.id==='brace'?'brace':'protect',resistance:.75,gravity:1,autoRecover:true});controller.interact(a.id,'toss');}});
  action('catch-cast','Catch',()=>{for(const a of targets())controller.interact(a.id,'catch');});
  action('collision-boxes','Collision boxes',()=>{debug=!debug;renderer?.dispose();renderer=null;show(controller.frame());});
 }else if(selected.id==='zero-gravity'){
  action('nudge-cast','Nudge cast',()=>{for(const a of targets())controller.interact(a.id,'toss',.5);});
  action('curl-cast','Curl up',()=>{for(const a of targets()){controller.setBehavior(a.id,{mode:'protective',strategy:'curl',gravity:0,resistance:.75});controller.interact(a.id,'startle');}});
  action('float-cast','Float freely',()=>{for(const a of targets())controller.setBehavior(a.id,{mode:'floating',gravity:0,resistance:.05});});
 }else{
  const label=document.createElement('label');label.textContent='Expression';const input=document.createElement('select');input.id='ensemble-emotion';for(const name of documentData.packs.ona.inputs.emotion.options){const o=document.createElement('option');o.value=name;o.textContent=name;input.append(o);}input.onchange=()=>{for(const a of targets())controller.setInput(a.id,'emotion',input.value);};label.append(input);$('demo-controls').insertBefore(label,$('demo-actions'));
  const act=map=>{for(const a of targets())controller.setInput(a.id,'action',map[a.pack]);};action('greet-cast','Greet',()=>act({ona:'wave',wwzard:'greet',dummy:'wave',rusty:'wag'}));action('dance-cast','Celebrate',()=>act({ona:'dance',wwzard:'celebrate',dummy:'dance',rusty:'bounce'}));action('rest-cast','Settle',()=>act({ona:'idle',wwzard:'feel',dummy:'idle',rusty:'sleep'}));action('pet-cast','Pet',()=>{for(const a of targets())controller.interact(a.id,'pet');});
 }
}
$('demo-play').onclick=()=>{playing=!playing;last=null;if(!playing)stopMotion();if(mapDemo)playing?mapDemo.play():mapDemo.pause();else if(gameDemo)playing?gameDemo.play():gameDemo.pause();else if(nativeGym)playing?nativeGym.play():nativeGym.pause();else if(controller)playing?controller.play():controller.pause();transport();};$('demo-reset').onclick=()=>!documentData?select(selected.id):mapDemo?mapDemo.reset():gameDemo?gameDemo.reset():nativeGym?nativeGym.reset():select(selected.id,documentData.ensemble?.seed??documentData.behaviorGraph?.seed??documentData.objectGames?.[0]?.seed,selected.id==='gym-routine'&&documentData.presentation==='sequence'&&documentData.actors.find(a=>a.id==='atlas').inputs.action==='workout'?'review-workout':documentData.actors?.find(a=>documentData.packs[a.pack].inputs.action)?.inputs.action);$('demo-scrub').oninput=e=>{if(!documentData)return;time=+e.target.value;playing=false;if(timedScenes.has(selected.id)){scrubPending=time;controller.pause();controller.seek(time);}else requestFrame();transport();};
$('demo-sound').onclick=async()=>{if(sound.enabled)sound.mute();else await sound.unlock();mapDemo?.setSound(sound.enabled);$('demo-sound').classList.toggle('active',sound.enabled);$('demo-sound').innerHTML=icon('play_arrow')+(sound.enabled?'Sound on':'Sound off');$('demo-sound').setAttribute('aria-label',sound.enabled?'Mute interaction sounds':'Enable interaction sounds');};
$('download-demo').onclick=()=>{if(!documentData)return;if(mapDemo){mapDemo.download();return;}if(nativeGym){nativeGym.download();return;}const url=URL.createObjectURL(new Blob([JSON.stringify(documentData,null,2)],{type:'application/json'})),a=document.createElement('a');a.href=url;a.download=selected.id+'.'+documentData.kind+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);};
$('copy-demo').onclick=async()=>{try{await navigator.clipboard.writeText(location.href);$('demo-status').textContent='Demo link copied.';}catch{$('demo-status').textContent='Copy this page address to share the demo.';}};
$('demo-stage').onpointerdown=e=>{if(!documentData)return;if(selected.id==='shake-and-settle'&&e.button===0){resume();const rect=$('demo-stage').getBoundingClientRect(),x=(e.clientX-rect.left)/rect.width*documentData.bounds.width;walkCast(x);return;}if(selected.id!=='zero-gravity'||e.button!==0)return;resume();drag={x:e.clientX-offset.x,y:e.clientY-offset.y};$('demo-stage').setPointerCapture(e.pointerId);};
$('demo-stage').onpointermove=e=>{if(!drag)return;offset={x:Math.max(-55,Math.min(55,e.clientX-drag.x)),y:Math.max(-35,Math.min(35,e.clientY-drag.y))};$('demo-stage').style.transform=`translate(${offset.x}px,${offset.y}px)`;};$('demo-stage').onpointerup=$('demo-stage').onpointercancel=()=>drag=null;
window.addEventListener('hashchange',()=>{if(location.hash.slice(1)!==selected.id)select(location.hash.slice(1));});document.addEventListener('visibilitychange',()=>{last=null;controller?.rebaseline();scheduleGalleryFrame();if(document.hidden){stopMotion();sound.mute();$('demo-sound').classList.remove('active');$('demo-sound').innerHTML=icon('play_arrow')+'Sound off';$('demo-sound').setAttribute('aria-label','Enable interaction sounds');}});window.addEventListener('pagehide',()=>{cleanup();sound.dispose();});
media.addEventListener('change',e=>{if(e.matches){stopMotion();playing=false;mapDemo?.pause();gameDemo?.pause();nativeGym?.pause();controller?.pause();transport();}last=null;scheduleGalleryFrame();});
select(location.hash.slice(1),undefined,new URLSearchParams(location.search).get('obstacles')==='1'?'obstacles':undefined);
function galleryCanPlay(){return !!documentData&&playing&&!document.hidden&&!mapDemo&&!gameDemo&&!mountingPlayer&&!nativeGym;}
function scheduleGalleryFrame(){
 if(galleryCanPlay()){if(!galleryFrame)galleryFrame=requestAnimationFrame(tick);}
 else if(galleryFrame){cancelAnimationFrame(galleryFrame);galleryFrame=0;}
}
function tick(now){
 galleryFrame=0;
 if(!galleryCanPlay())return;
 const dt=last===null?0:Math.min(.1,(now-last)/1000)*playbackRate;
 last=now;
 const review=actionReview();
 if(review&&!loopBeat&&(frame?.time||0)>=review.duration){playing=false;controller.pause();transport();return;}
 if(reviewBeat&&loopBeat&&scrubPending===null&&frame?.time>=reviewBeat.end){scrubPending=reviewBeat.start;controller.seek(reviewBeat.start);}
 if(documentData.kind==='episode'){
  time=(time+dt)%helpers.episodeDuration(documentData);requestFrame();
 }else{
  if(selected.id==='shake-and-settle'){
   const signal=phone?.signal.sample(now)||{ax:0,ay:0,turn:0},age=shakeStart===null?2:(now-shakeStart)/1000,pulse=age<.85?Math.sin(age*42)*1100*(1-age/.85):0;
   if(age>=.85)shakeStart=null;
   const ax=signal.ax+pulse,ay=signal.ay-pulse*.45;
   controller?.setAcceleration(ax,ay);
   $('demo-stage').style.transform=`translate(${Math.max(-12,Math.min(12,ax/100))}px,${Math.max(-8,Math.min(8,ay/120))}px) rotate(${signal.turn*.35}deg)`;
   if(wander&&now>nextWalk){walkCast(110+Math.random()*(documentData.bounds.width-220));nextWalk=now+4500;}
  }else controller?.sampleHost({...offset,time:now/1000});
  const nextFrame=controller?.step(dt);
  if(usesIllustrationPackage()&&nextFrame)show(nextFrame);
 }
 scheduleGalleryFrame();
}

function walkCast(x){let sent=0;for(const a of targets()){const f=frame?.actors.find(v=>v.id===a.id);if(f?.recovery&&['home','blocked','walking'].includes(f.recovery.phase)){controller.walkTo(a.id,Math.max(0,Math.min(documentData.bounds.width,x+(sent++-(targets().length-1)/2)*70)));}}if(!sent)$('demo-status').textContent='Let the cast stand up before walking.';}
