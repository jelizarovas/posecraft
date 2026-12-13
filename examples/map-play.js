import {mountSiteNav} from '../studio/site-nav.js';
mountSiteNav(document.body,'play',{floating:true});
import {upgradeWoodlandArt} from './woodland-map.js';
import {createTownMap,townNpcRoutes} from './town-map.js';
import {startTownLife} from './map-town-life.js';
import {startVillageLife} from './map-village-life.js';
import {startForestry} from './map-forestry.js';
import {startWatch} from './map-watch.js';
import {mountMap} from '../src/map-browser.js';
import {characterLoader} from '../src/map-character-loader.js';
import {camps} from './map-adventure.js';
import {assertMap} from '../src/map.js';
import {upgradeStockBranches} from './map-editor-catalog.js';
import {readPlaySettings,mountPlaySettings,rendererResumeKey} from './map-play-settings.js';
import {mountMapAudio} from '../src/map-audio.js';
import {applyAuthenticCast} from './village-cast.js';
import {mountAdventure} from './adventure-view.js';
import {prepareFounding,startSettlement} from './settlement-life.js';
import {startInn} from './inn-life.js';
import './adventure.css';

const draftKey='posecraft-map-editor-draft-v1';
const query=new URLSearchParams(location.search);
/** Add new visual-only wheat behavior to the bundled town artwork in old drafts. */
function upgradeStockWheatOcclusion(map){
 if(map?.art?.images?.wheat?.src!=='./assets/map/town/wheat.webp')return map;
 let changed=false;
 const props=map.props.map(prop=>{
  if(prop.art!=='wheat'||prop.occlusion!==undefined)return prop;
  changed=true;return {...prop,occlusion:{mode:'low-foliage',lowerBodyFraction:.5}};
 });
 return changed?{...map,props}:map;
}
function editorDraft(){
  if(!query.has('draft'))return null;
  try{const value=upgradeStockWheatOcclusion(upgradeStockBranches(upgradeWoodlandArt(JSON.parse(localStorage.getItem(draftKey)||''))));assertMap(value);if(!value.actors.length)throw Error('The draft has no player actor.');return value;}
  catch(error){console.warn('Map editor draft is unavailable. Opening the generated map instead.',error);return null;}
}
const map = editorDraft() || createTownMap();
if(query.get('cast')==='prototype'&&!query.has('draft'))applyAuthenticCast(map);
const settings=readPlaySettings();
const requestedRenderer=query.get('renderer');
if(['canvas2d','webgl2'].includes(requestedRenderer))settings.renderer=requestedRenderer;
const worldItems=[];
let adventure,resumedAdventure,townLife,forestry,watch,settlement,inn;
const stock=!query.has('draft')&&query.get('cast')!=='prototype'&&query.get('view')!=='cliffs';
if(stock&&query.has('founding'))try{resumedAdventure=JSON.parse(localStorage.getItem('posecraft.founding.v1'));}catch{}
const layout=stock&&query.has('founding')?prepareFounding(map,resumedAdventure?.settlement):null;
const canRide=stock&&query.get('characters')!=='sprites';
const enemies=stock?camps.map(({id})=>({id,npc:{species:id==='wolves'?'wolf':'adult',design:id}})):[];
if(canRide)map.actors.push({...map.actors[0],id:'hero-horse',name:'Sorrel',speed:4.8,stride:3.2});
const view = mountMap(document.querySelector('#game'), map, {
  ...settings,
  worldItems,onEvent:event=>adventure?.onEvent(event),
  loadCharacters:query.get('cast')==='prototype'||query.get('characters')==='sprites'?undefined:characterLoader(map,!query.has('draft'),false,enemies),
  // The full-window game takes W A S D, Space and E wherever focus is.
  keyboard:'document',
  onActorInteract:(id,player)=>townLife?.greet?.(id,player),
  onActorInspect:id=>adventure?.inspect(id),
  onError(error) { if (error.name !== 'AbortError') console.error(error); },
});
if(canRide)view.controller.setActorIndoors('hero-horse',true);
const audio=mountMapAudio(view,map,{volume:settings.volume,muted:!settings.sound});
const settingsMenu=mountPlaySettings(view,settings,{extraSnapshot:()=>adventure?{
  ...adventure.snapshot(),farm:townLife?.farmSnapshot?.(),economy:townLife?.economy?.snapshot(),forestry:forestry?.snapshot(),settlement:settlement?.snapshot()
}:undefined,onAudio(next){audio.setVolume(next.volume);audio.setMuted(!next.sound);}});
const loading=showLoading(view);
view.zoomTo(stock?(window.innerWidth<600?1.25:1.85):2.5);
view.focusActor(map.actors[0].id);
// A local review link opens directly at the waterfall valley, with no extra UI.
if(query.get('view')==='cliffs'&&map.terraces?.length){
 const ledge=map.terraces.find(t=>t.id==='middle-falls')??map.terraces[0];
 view.zoomTo(window.innerWidth<600?.85:1.5);view.panTo(ledge.x+ledge.width/2,ledge.y+ledge.height*.6);
}
try{
 const resume=JSON.parse(sessionStorage.getItem(rendererResumeKey)||'null');sessionStorage.removeItem(rendererResumeKey);
 if(resume?.renderer===settings.renderer&&resume.path===location.pathname&&resume.draft===query.has('draft')){
   await view.restore(resume.snapshot);resumedAdventure=resume.extra;
 }else if(layout&&resumedAdventure?.leadActors){
   const state=view.controller.snapshot(),target=resumedAdventure.lead?.id;
   const animal=view.controller.actors.get(target);
   if(['cow','sheep','chicken'].includes(animal?.npc?.species)){
     state.actors=state.actors.map(actor=>actor.id==='hero'||actor.id===target?
       resumedAdventure.leadActors.find(saved=>saved.id===actor.id):actor);
     view.controller.restore(state);
     view.focusActor('hero');view.invalidate();
   }
 }
}catch(error){console.warn('Could not restore saved positions.',error);}
if(stock){
  try{
    if(layout){
      settlement=startSettlement(view,map,layout,resumedAdventure?.settlement);
      if(!resumedAdventure){view.focusActor(layout.workers[0].id);view.followActor(layout.workers[0].id);}
    }
    adventure=await mountAdventure(view,map,worldItems,canRide,resumedAdventure,settlement);
    inn=startInn(view,map,worldItems,settlement);
  }
  catch(error){console.error('Could not load expedition artwork',error);}
}
const routes=townNpcRoutes(map);
const reportRoutine=error=>console.warn('Village routine:',error.message);
townLife=layout?startVillageLife(view,{seed:map.seed,animalsOnly:true,pasture:settlement?.pasture,onError:reportRoutine}):map.actors.some(actor=>actor.npc)?startVillageLife(view,{
  pasture:adventure?.pasture,shortage:adventure?.shortage,
  seed:map.seed,onError:reportRoutine,onEvent:event=>adventure?.onEvent(event),economy:!!adventure,savedFarm:resumedAdventure?.farm,
  savedEconomy:resumedAdventure?.economy??{version:1,day:adventure?.game.day},onHarvest:gold=>adventure?.deliver({gold})
}):map.id.startsWith('town-')&&Object.keys(routes).every(id=>map.actors.some(a=>a.id===id))
  ?startTownLife(view,{routes,onError:error=>console.warn('Town resident:',error.message)}):null;
if(adventure&&!layout){
  adventure.connectVillage(townLife?.economy);
  watch=startWatch(view,map,{townLife,onError:reportRoutine});
  forestry=startForestry(view,map,{saved:resumedAdventure?.forestry,townLife,onDelivery:adventure.deliver,onError:reportRoutine});
}
adventure?.bandits.connect(townLife,watch);
adventure?.connectPasture(townLife);

/**
 * Cover the map until its artwork has decoded and the first view is drawn
 * complete, so the village never assembles itself piece by piece on screen.
 */
function showLoading(view,{timeoutMs=20000}={}){
  const screen=document.querySelector('#loading');if(!screen)return{dispose(){}};
  const bar=screen.querySelector('.bar'),status=screen.querySelector('.status'),started=performance.now();let shown=0,finished=false;
  const finish=()=>{if(finished)return;finished=true;clearInterval(timer);bar.style.transform='scaleX(1)';screen.setAttribute('aria-valuenow','100');screen.classList.add('done');screen.setAttribute('aria-hidden','true');};
  const timer=setInterval(()=>{
    // A replaced or disposed view has nothing left to wait for.
    let stats;try{stats=view.stats();}catch{finish();return;}
    const art=stats.art||{requested:0,loaded:0,failed:0},settled=art.loaded+art.failed;
    // Maps without artwork (or a disposed view) only wait for a drawn frame.
    const artDone=settled===art.requested,drawn=(stats.drawnFrames||0)>0&&!stats.terrainCache?.pending&&!stats.sceneryCache?.pending;
    // Artwork is most of the wait; the last part is the first complete frame.
    const target=art.requested?.85*settled/art.requested+(artDone&&drawn?.15:0):0;
    shown=Math.max(shown,Math.min(1,target));bar.style.transform=`scaleX(${Math.max(.04,shown)})`;screen.setAttribute('aria-valuenow',String(Math.round(shown*100)));
    status.textContent=artDone?'Drawing the map':`Loading artwork ${settled} of ${art.requested||'…'}`;
    if(artDone&&drawn||performance.now()-started>timeoutMs)finish();
  },100);
  return{dispose(){clearInterval(timer);finish();}};
}

// Count real map draws, without keeping an otherwise idle render loop awake.
const fps=document.querySelector('#fps');
let fpsTime=performance.now(),fpsFrames=view.frameTiming().drawnFrames;
function resetFPS(){fpsTime=performance.now();fpsFrames=view.frameTiming().drawnFrames;}
const fpsTimer=setInterval(()=>{
  if(document.hidden)return;
  const now=performance.now(),frames=view.frameTiming().drawnFrames,draws=frames-fpsFrames;
  fps.textContent=draws?`${Math.round(draws*1000/(now-fpsTime))} FPS`:'0 FPS · idle';
  fpsTime=now;fpsFrames=frames;
},500);
document.addEventListener('visibilitychange',resetFPS);

// Console access for local scene inspection without adding controls to the game.
function saveFounding(){
  if(!settlement||!adventure)return;
  try{
    const target=adventure.lead.id;
    const leadActors=target?view.controller.snapshot().actors.filter(actor=>actor.id==='hero'||actor.id===target):undefined;
    localStorage.setItem('posecraft.founding.v1',JSON.stringify({...adventure.snapshot(),leadActors,settlement:settlement.snapshot()}));
  }
  catch(error){console.warn('Could not save founding progress',error);}
}
if(layout)window.addEventListener('pagehide',saveFounding);
window.mapPlay = {map,view,townLife,audio,adventure,forestry,settlement,inn};
if (import.meta.hot) import.meta.hot.dispose(() => {
  saveFounding();window.removeEventListener('pagehide',saveFounding);settlement?.dispose();inn?.dispose();
  clearInterval(fpsTimer);loading.dispose();
  watch?.dispose();forestry?.dispose();adventure?.dispose();settingsMenu.dispose();
  audio.dispose();
  document.removeEventListener('visibilitychange',resetFPS);
  townLife?.dispose();view.dispose();
  delete window.mapPlay;
});
