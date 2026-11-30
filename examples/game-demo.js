import {mountIllustration} from '@posecraft/runtime';
import {kernelFeatures,assertKernelDocument} from '@posecraft/runtime/kernel';
import {locomotionFeatures} from '@posecraft/runtime/locomotion';
import {objectFeatures} from '@posecraft/runtime/objects';
import {stateFeatures} from '@posecraft/runtime/state';

const SAVE_KEY='posecraft.corner-shop.game-state.v2';
const LEGACY_SAVE_KEY='posecraft.corner-shop.game-state.v1';
const LEGACY_MESSAGE='Legacy corner-shop v1 saves (scene.game format) cannot be restored into the behavior-graph scene. Save a new game to replace it.';

/** Thin host page for "The corner shop": renders dialogue/subtitles from
 * `actor.speech.requested`, sends `speech.continued`, offers accessible buttons
 * for the same authored graph events and persists progress via `snapshot()`/`restore()`. */
export function mountGameDemo(scene,{playing=true,onPlayingChange=()=>{},onEvent=()=>{},onError=()=>{}}={}){
 const $=id=>document.getElementById(id),art=$('demo-art');
 const media=matchMedia('(prefers-reduced-motion: reduce)');
 let player,disposed=false,pendingSpeechId=null;

 art.classList.add('corner-game');
 art.innerHTML='<div id="corner-scene"></div><button id="sign" class="corner-sign" aria-label="Repair the shop sign">CORNER SH—P</button><button id="shop-lamp" class="corner-lamp" aria-label="Switch the shop light" aria-pressed="false" title="Switch the light"></button><button id="pet-rusty" class="corner-rusty" aria-label="Play with Rusty" title="Play with Rusty"></button><div id="quest" class="corner-quest" role="status">The shop sign needs a little help.</div>';
 $('demo-controls').innerHTML='<div class="demo-actions corner-actions"><button id="repair">Fix the sign</button><button id="encourage">Say hello</button><button id="explore">Explore the yard</button><button id="play-rusty">Play with Rusty</button><button id="lights">Switch light</button><button id="cancel" disabled>Stop</button><button id="save-game">Save game</button><button id="restore-game">Restore game</button></div><div class="corner-dialogue" aria-live="polite"><span id="speech">Choose an interaction, or tap something in the scene.</span><button id="continue" hidden>Continue</button></div>';
 $('demo-scrub').hidden=true;
 $('demo-caption').textContent='Fix the sign · tap Rusty · switch the light';
 $('demo-status').textContent='Ready · choose an interaction';

 function questText(vars,light){
  if(vars.lightTouched)return light?(vars.opened?'The shop is open.':'The light works. The sign still needs fixing.'):'The light is off. Tap the lamp to bring it back.';
  return vars.opened?'The shop is open.':vars.repaired?'Sign repaired. Let’s show Ona.':'The shop sign needs a little help.';
 }

 function syncUI(){
  if(disposed||!player)return;
  const frame=player.controller.frame(),vars=frame.behavior?.variables||{};
  const light=!!frame.objects?.find(o=>o.id==='shop-light')?.enabled;
  const speech=frame.speech?.[0]||null;
  pendingSpeechId=speech?.id||null;
  $('sign').textContent=vars.repaired?'CORNER SHOP':'CORNER SH—P';
  $('shop-lamp').classList.toggle('lit',light);
  $('shop-lamp').setAttribute('aria-pressed',String(light));
  $('quest').textContent=questText(vars,light);
  $('cancel').disabled=!vars.busy;
  $('continue').hidden=!pendingSpeechId;
 }

 function syncReducedMotion(){
  if(disposed||!player)return;
  const value=media.matches;
  if(player.controller.frame().behavior?.variables?.reducedMotion!==value)player.setVariable('reducedMotion',value);
 }

 function handleEvent(e){
  if(disposed)return;
  onEvent(e);
  if(e.type==='actor.arrived')$('demo-caption').textContent='Ona reached her destination';
  else if(e.type==='actor.command.cancelled')$('demo-caption').textContent='Changing plans…';
  else if(e.type==='actor.speech.requested'){
   $('speech').textContent=e.awaitAck?`${e.actor==='friend'?'Rusty':'Ona'}: ${e.text}`:e.text;
   if(e.id==='repair-open')$('demo-status').textContent='Quest complete · both characters responded.';
   else if(e.id==='stopped-msg')$('demo-status').textContent='Sequence cancelled.';
   else if(!e.awaitAck)$('demo-status').textContent=e.text;
  }
  syncUI();
 }

 function dispatch(event){
  if(disposed||!player)return;
  if(!playing&&event!=='cancel'){playing=true;player.play();onPlayingChange(true);}
  syncReducedMotion();
  player.dispatch(event);
  syncUI();
 }

 function save(){
  try{
   const state=player.controller.snapshot();
   localStorage.setItem(SAVE_KEY,JSON.stringify({format:'posecraft-corner-save',version:2,scene:state}));
   $('demo-status').textContent='Game saved · reload and choose Restore game.';
   $('speech').textContent='Saved character positions, shop light and quest progress.';
  }catch(error){
   $('demo-status').textContent=error.message;
   onError(error);
  }
 }

 function restore(){
  try{
   const saved=JSON.parse(localStorage.getItem(SAVE_KEY)||'null');
   if(!saved){
    const legacy=JSON.parse(localStorage.getItem(LEGACY_SAVE_KEY)||'null');
    if(legacy?.format==='posecraft-corner-save'&&legacy.version===1)throw new Error(LEGACY_MESSAGE);
    throw new Error('No compatible corner-shop save is available.');
   }
   if(saved.format==='posecraft-corner-save'&&saved.version===1)throw new Error(LEGACY_MESSAGE);
   if(saved.format!=='posecraft-corner-save'||saved.version!==2||!saved.scene)throw new Error('No compatible corner-shop save is available.');
   player.controller.restore(saved.scene);
   if(playing)player.play();
   else player.setVariable('reducedMotion',media.matches);
   syncReducedMotion();
   syncUI();
   $('speech').textContent='Game restored. Interrupted dialogue stays cancelled.';
   $('demo-status').textContent='Game restored · quest progress restored from scene snapshot.';
  }catch(error){
   $('demo-status').textContent=error.message;
   onError(error);
  }
 }

 $('continue').onclick=()=>{
  if(!pendingSpeechId)return;
  const id=pendingSpeechId;
  pendingSpeechId=null;
  $('continue').hidden=true;
  syncReducedMotion();
  player.dispatch('speech.continued',{id});
  syncUI();
 };
 $('repair').onclick=$('sign').onclick=()=>dispatch('repair');
 $('encourage').onclick=()=>dispatch('greet');
 $('explore').onclick=()=>dispatch('explore');
 $('play-rusty').onclick=$('pet-rusty').onclick=()=>dispatch('pet-rusty');
 $('lights').onclick=$('shop-lamp').onclick=()=>dispatch('toggle-light');
 $('cancel').onclick=()=>dispatch('cancel');
 $('save-game').onclick=save;
 $('restore-game').onclick=restore;

 const validated=assertKernelDocument(scene);
 player=mountIllustration($('corner-scene'),validated,{
  ...objectFeatures,
  ...kernelFeatures,
  ...locomotionFeatures,
  ...stateFeatures,
  autoplay:playing,
  onEvent:handleEvent,
  onError,
 });
 const onMediaChange=()=>syncReducedMotion();
 media.addEventListener('change',onMediaChange);
 syncReducedMotion();
 syncUI();
 window.gameDemo={player,scene:validated};
 if(playing)dispatch('greet');

 return {
  play(){playing=true;player.play();},
  pause(){playing=false;player.pause();},
  reset(){
   player.reset();
   syncReducedMotion();
   syncUI();
   $('speech').textContent='Choose an interaction, or tap something in the scene.';
   $('demo-status').textContent='Ready · choose an interaction';
   $('demo-caption').textContent='Fix the sign · tap Rusty · switch the light';
  },
  dispose(){
   if(disposed)return;
   disposed=true;
   media.removeEventListener('change',onMediaChange);
   player.dispose();
   art.classList.remove('corner-game');
   delete window.gameDemo;
  },
 };
}
