import {hauling} from './map-hauling.js';
import {drawMapPropShadow,mapPropShadowReady} from './map-ground-shadow.js';
import {createTreeStages,drawTreePose,treePoseWidth} from './map-tree-stages.js';
import {createMapTerrainChunks} from './map-terrain-chunks.js';
import {createMapSceneryChunks} from './map-scenery-chunks.js';
import {assertMap, projectMap, unprojectMap} from './map.js';
import {MapController} from './map-runtime.js';
import {drawMapRoute} from './map-route-overlay.js';
import {drawMapActor} from './map-character.js';
import {MapOcclusionIndex, mapActorArtBounds as baseActorBounds, paintPlayerOutline} from './map-depth.js';
import {createVillageBall,drawMapNpc,npcActorBounds} from './map-npc-renderer.js';
import {mapPropArtBounds,rectanglesOverlap} from './map-depth.js';
import {artPropSelection, mapImageBounds} from './map-art-layout.js';
import {loadMapArt, drawMapTerrainTexture} from './map-art.js';
import {drawMapFence,isMapFence,fenceWorldNodes,fenceWorldPosts,mapFenceBounds} from './map-fence.js';
import {createMapFields} from './map-fields.js';
import {traceMapCropCover} from './map-crop-cover.js';
import {continuousSegmentClear} from './map-collision.js';
import {cliffDrawProps,drawCliffFace,drawCliffWater,drawRiverWater,cliffSceneryMasks,clipCliffScenery} from './map-cliff-renderer.js';
import {createMapBirdLife,drawMapBirds,mapBirdWakeDelay} from './map-birds.js';
import {terrainTileCorners} from './map-cliffs.js';
import {traversalEndpoints} from './map-traversal.js';
import {createMapGpu} from './map-gpu.js';
import {drawGpuRoute,drawGpuRiver} from './map-gpu-effects.js';
import {createMapGpuTerrain} from './map-gpu-terrain.js';

function validatePreferences(options){
    if(!['auto','walk','run'].includes(options.movementMode))throw TypeError('Movement mode must be auto, walk or run.');
    if(!Number.isFinite(options.maxPixelRatio)||options.maxPixelRatio<.5||options.maxPixelRatio>2)throw TypeError('Pixel ratio must be between 0.5 and 2.');
    for(const key of ['followOnMove','shadows','showRoute'])if(typeof options[key]!=='boolean')throw TypeError(`${key} must be boolean.`);
    if(options.keyboard!==undefined&&options.keyboard!=='canvas'&&options.keyboard!=='document')throw TypeError('Keyboard input must be canvas or document.');
    if(typeof options.reducedMotion!=='boolean'&&options.reducedMotion!=='system')throw TypeError('Reduced motion must be boolean or system.');
}
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const shade=(x,y)=>((Math.imul(x+17,73856093)^Math.imul(y+31,19349663))>>>0)%5;
function polygon(ctx,points,fill,stroke){ctx.beginPath();points.forEach(([x,y],i)=>i?ctx.lineTo(x,y):ctx.moveTo(x,y));ctx.closePath();if(fill){ctx.fillStyle=fill;ctx.fill();}if(stroke){ctx.strokeStyle=stroke;ctx.stroke();}}
function ellipse(ctx,x,y,rx,ry,fill){ctx.beginPath();ctx.ellipse(x,y,rx,ry,0,0,Math.PI*2);ctx.fillStyle=fill;ctx.fill();}
function line(ctx,points,color,width=2){ctx.beginPath();points.forEach(([x,y],i)=>i?ctx.lineTo(x,y):ctx.moveTo(x,y));ctx.strokeStyle=color;ctx.lineWidth=width;ctx.lineCap='round';ctx.lineJoin='round';ctx.stroke();}
const grass=['#719769','#769b6d','#7b9e70','#73986a','#789c6e'];
function tile(ctx,map,tile,art){if(drawMapTerrainTexture(ctx,map,tile,art))return;const p=projectMap(map,{x:tile.x+.5,y:tile.y+.5}),w=map.tileSize.width/2,h=map.tileSize.height/2,n=shade(tile.x,tile.y);polygon(ctx,terrainTileCorners(map,tile.x,tile.y).map(p=>{const q=projectMap(map,p);return[q.x,q.y];}),tile.terrain===2?['#527f91','#548294','#598698','#568496','#517e90'][n]:tile.terrain===1?['#c6b994','#cabc98','#c3b58f','#c9bc97','#ccbf9b'][n]:tile.terrain===3?'#d6c793':grass[n]);if(tile.terrain===2){line(ctx,[[p.x-w*.22,p.y],[p.x+w*.2,p.y]],'#719dab',1);}else if(tile.terrain===0&&n===0){line(ctx,[[p.x-3,p.y+2],[p.x-4,p.y-1],[p.x-2,p.y+1],[p.x,p.y-2]],'#608357',1);}}
function propCenter(p){return{x:p.x+p.width/2,y:p.y+p.height/2};}
/** Whether a prop's reduced artwork for `scale` is decoded, so drawing it cannot stall. */
function propArtReady(map,p,state,art,scale,shadow){
  if(state?.treePose===0)return true;
  if(state?.treePose===1||state?.treePose===2)scale*=treePoseWidth(state.treePose);
  if(shadow&&!mapPropShadowReady(map,p,art))return false;
  if(p.cliffFace||p.cliffTop||isMapFence(p)||!art?.scaled)return true;
  const selected=artPropSelection(map,p,state);if(!selected||!art.image(selected.id))return true;
  return art.scaled(selected.id,mapImageBounds(map,propCenter(p),selected.image).width*scale,{exact:true}).ready;
}
function drawProp(ctx,map,p,state,{shadow=true,art,fencePart,terrainClipped=false,exactArt=false}={}){
  if(p.cliffTop){polygon(ctx,p.cliffPoints.map(p=>[p.x,p.y]),'#000');return;}
  if(!terrainClipped&&!p.cliffFace&&map.terraces?.length){const masks=cliffSceneryMasks(map,p);if(masks.length){ctx.save();clipCliffScenery(ctx,masks);drawProp(ctx,map,p,state,{shadow,art,fencePart,terrainClipped:true,exactArt});ctx.restore();return;}}
  if(p.kind==='tree'&&state?.treePose!==undefined){
    const selected=state.treePose>=4&&artPropSelection(map,p),image=selected&&art?.image(selected.id);
    if(image){
      const bounds=mapImageBounds(map,propCenter(p),selected.image),transform=ctx.getTransform();
      const source=art.scaled?.(selected.id,bounds.width*Math.hypot(transform.a,transform.b),{exact:exactArt}).image??image;
      return drawTreePose(ctx,map,p,state.treePose,false,()=>ctx.drawImage(source,bounds.x,bounds.y,bounds.width,bounds.height));
    }
    return drawTreePose(ctx,map,p,state.treePose,false,()=>drawProp(ctx,map,p,undefined,{shadow:false,art,terrainClipped:true,exactArt}));
  }
  if(art?.fields?.draw(ctx,p))return;
if(p.cliffFace){drawCliffFace(ctx,map,p,art);return;}if(isMapFence(p)){drawMapFence(ctx,map,p,art,fencePart);return;}const selected=artPropSelection(map,p,state),image=selected&&art?.image(selected.id);if(image){const bounds=mapImageBounds(map,propCenter(p),selected.image),t=ctx.getTransform(),drawn=art.scaled?art.scaled(selected.id,bounds.width*Math.hypot(t.a,t.b),{exact:exactArt}).image:image;ctx.drawImage(drawn,bounds.x,bounds.y,bounds.width,bounds.height);return;}const q=projectMap(map,propCenter(p)),s=map.tileSize.width/64;ctx.save();ctx.translate(q.x,q.y);ctx.scale(s,s);if(shadow)ellipse(ctx,5,2,p.kind==='house'?38:18,p.kind==='house'?12:6,'#344e4433');
  if(p.kind==='tree'){
    polygon(ctx,[[-4,0],[-5,-35],[4,-36],[6,0]],'#745640');line(ctx,[[0,-10],[0,-34],[13,-43]],'#a07b50',2);
    polygon(ctx,[[-26,-34],[-18,-49],[-15,-59],[-5,-69],[6,-66],[16,-54],[22,-40],[17,-28],[2,-25],[-15,-27]],'#355c49','#2e5342');
    polygon(ctx,[[-23,-38],[-17,-51],[-11,-60],[-4,-67],[6,-63],[8,-50],[18,-40],[7,-32],[-9,-34]],'#4f7c56');
    polygon(ctx,[[-17,-47],[-11,-59],[-4,-65],[3,-61],[2,-48],[-7,-43]],'#6a925f');
  }else if(p.kind==='rock'){
    polygon(ctx,[[-18,-2],[-15,-15],[-4,-22],[12,-17],[20,-3],[7,4]],'#737e77','#596a62');polygon(ctx,[[-15,-15],[-4,-22],[12,-17],[3,-9]],'#a5afa0');polygon(ctx,[[3,-9],[12,-17],[20,-3],[7,4]],'#65746e');
  }else if(p.kind==='chest'){
    polygon(ctx,[[-13,-14],[0,-19],[14,-12],[14,0],[0,6],[-13,-1]],'#96602e','#533e2d');polygon(ctx,[[0,-12],[14,-17],[14,0],[0,6]],'#704b2c');
    polygon(ctx,state?.opened?[[-13,-18],[-13,-30],[0,-35],[14,-28],[14,-17],[0,-12]]:[[-13,-14],[-12,-21],[0,-26],[13,-19],[14,-12],[0,-7]],state?.opened?'#be9451':'#c08e43','#63472e');
    line(ctx,[[-8,-19],[-8,-2]],'#e7c97b',3);line(ctx,[[7,-17],[7,2]],'#d5b267',3);polygon(ctx,[[-2,-12],[2,-11],[2,-6],[-2,-7]],'#f3d58a');
    if(state?.opened){ellipse(ctx,-1,-15,8,3,'#f9da77');}
  }else if(p.kind==='house'){
    const w=map.tileSize.width/2/s,h=map.tileSize.height/2/s,wx=p.width*w/2,wy=p.height*w/2,hx=p.width*h/2,hy=p.height*h/2;
    const a=[-wx+wy,-hx-hy],b=[wx+wy,hx-hy],c=[wx-wy,hx+hy],d=[-wx-wy,-hx+hy],up=36;
    polygon(ctx,[[d[0],d[1]-up],[c[0],c[1]-up],c,d],'#ddc9a0','#796f55');polygon(ctx,[[c[0],c[1]-up],[b[0],b[1]-up],b,c],'#b5a483','#796f55');
    const apexL=[a[0],a[1]-up-19],apexR=[b[0],b[1]-up-19];
    polygon(ctx,[[d[0]-4,d[1]-up],apexL,apexR,[c[0]+3,c[1]-up]],'#a95b48','#654a3c');polygon(ctx,[apexR,[b[0]+4,b[1]-up],[c[0]+3,c[1]-up]],'#774b40','#654a3c');
    for(let i=1;i<4;i++){const t=i/4;line(ctx,[[d[0]+(apexL[0]-d[0])*t,d[1]-up+(apexL[1]-d[1]+up)*t],[c[0]+(apexR[0]-c[0])*t,c[1]-up+(apexR[1]-c[1]+up)*t]],'#bc7058',1);}
    const doorX=(d[0]+c[0])*.5,doorY=(d[1]+c[1])*.5;polygon(ctx,[[doorX-6,doorY-24],[doorX+6,doorY-18],[doorX+6,doorY+3],[doorX-6,doorY-3]],state?.opened?'#3a4c43':'#725740','#584b38');ellipse(ctx,doorX+3,doorY-8,1,1,'#dec888');
    polygon(ctx,[[b[0]-17,b[1]-27],[b[0]-6,b[1]-32],[b[0]-6,b[1]-20],[b[0]-17,b[1]-15]],'#8ac1bf','#675e4b');
  }
  ctx.restore();
}
/** Mount a viewport-sized map. Offscreen tiles and props never enter the draw list. */
export function mountMap(element,map,{loadCharacters,onEvent,onError,onActorInteract,onActorInspect,worldItems=[],execution='worker',autoplay=true,reducedMotion='system',followOnMove=false,onCameraChange,renderer='canvas2d',movementMode='auto',maxPixelRatio=2,shadows=true,showRoute=true,keyboard='canvas'}={}){
  if(!element?.appendChild)throw new TypeError('mountMap needs a DOM element.');
  assertMap(map);
  validatePreferences({movementMode,followOnMove,maxPixelRatio,shadows,showRoute,reducedMotion,keyboard});
  if(execution!=='worker'&&execution!=='main')throw TypeError('Map execution must be main or worker.');
  if(!['canvas2d','webgl2','auto'].includes(renderer))throw TypeError('Map renderer must be canvas2d, webgl2 or auto.');
  const doc=element.ownerDocument,win=doc.defaultView||globalThis,canvas=doc.createElement('canvas'),status=doc.createElement('div');
  canvas.tabIndex=0;canvas.setAttribute('role','application');canvas.setAttribute('aria-label',`${map.name||'Adventure map'}. Click to move or interact. W A S D to walk, Shift to run, Space to jump or grab a ledge, E to interact, Shift or E to let go of a ledge. Double-tap or Shift-click to run. Hold or Alt-click to face a point. Drag to pan, scroll to zoom, arrow keys to pan, Enter to return to your character.`);
  canvas.style.cssText='display:block;width:100%;height:100%;touch-action:none;outline-offset:-3px;';status.style.cssText='position:absolute;left:12px;bottom:10px;padding:5px 8px;border-radius:6px;color:#eaf0df;background:#263b3bcc;font:11px/1.4 system-ui;pointer-events:none;';status.setAttribute('role','status');status.className='map-stats';
  const originalPosition=element.style.position;if(win.getComputedStyle(element).position==='static')element.style.position='relative';element.append(canvas,status);
  const ctx=canvas.getContext('2d',{alpha:renderer!=='canvas2d'});if(!ctx){canvas.remove();status.remove();element.style.position=originalPosition;throw Error('Canvas 2D is unavailable.');}
  const gpuCanvas=doc.createElement('canvas');gpuCanvas.style.cssText='position:absolute;inset:0;width:100%;height:100%;pointer-events:none;';gpuCanvas.setAttribute('aria-hidden','true');
  let gpu=null,rendererFallback=null;
  if(renderer!=='canvas2d')try{gpu=createMapGpu(gpuCanvas,{onLost:()=>useCanvasFallback('WebGL context lost')});if(!gpu)rendererFallback='WebGL2 unavailable';}catch(error){rendererFallback=error.message;}
  if(gpu){element.insertBefore(gpuCanvas,canvas);canvas.style.position='relative';}
  const media=win.matchMedia?.('(prefers-reduced-motion: reduce)'),reduced=()=>reducedMotion==='system'?!!media?.matches:!!reducedMotion;
  const pixelRatio=()=>Math.min(win.devicePixelRatio||1,maxPixelRatio,Math.sqrt(4*1024*1024/(width*height)));
  let disposed=false,playing=autoplay,visible=true,dirty=true,raf=0,last=null,width=1,height=1,zoom=1,drawnFrames=0,lastStats={};
  let camera=projectMap(map,map.actors[0]?{x:map.actors[0].x,y:map.actors[0].y}:{x:map.width/2,y:map.height/2});
  let trackedActor=null,following=false;
  const cameraTracking=()=>({actor:trackedActor,following});
  const report=error=>{if(error?.name!=='AbortError')onError?.(error);};
  const controller=new MapController(map,{execution,onError:report,onEvent:event=>{if(followOnMove&&event.actor===map.actors[0]?.id&&(event.type==='map.move.started'||event.type==='map.turn.started'))followActor(event.actor);dirty=true;schedule();onEvent?.(event);}});
  map=controller.map;
  const treeStages=createTreeStages(map);
  let renderedObjects=Object.create(null);
  function setTreeStages(stages){
    if(disposed)return;
    if(treeStages.set(stages,win.performance.now(),drawnFrames>0&&playing&&visible&&!doc.hidden&&!reduced()))invalidate();
  }
  const definitions=new Map(map.actors.map(a=>[a.id,a]));
  let parkedWagon=null;
  function setParkedWagon(state){
    if(disposed)return;
    const id='npc-wagon';
    if(!state){parkedWagon=null;presentations.delete(id);invalidate();return;}
    const team=map.actors.find(actor=>actor.npc?.species==='ox');
    if(!team||controller.actors.has(id)||![state.x,state.y,state.cartFacing].every(Number.isFinite))throw TypeError('Invalid parked wagon');
    definitions.set(id,{...team,id,appearance:{...team.appearance,image:'wagon'}});
    parkedWagon={id,npc:team.npc,x:state.x,y:state.y,facing:state.cartFacing,phase:0,walking:false,lift:0};
    setActorPresentation(id,{...state,action:'idle',cartOnly:true});
  }
  const cliffs=cliffDrawProps(map),birds=createMapBirdLife(map);
  const presentations=new Map();let animationTime=0,visibleNpcAnimation=false,birdWakeTimer=0;
  let villageBall=null,ballOwner=null;
  function actorBounds(actor){
    if(definitions.get(actor.id)?.npc?.species==='ox'){
      const point=projectMap(map,actor),pad=map.tileSize.width*1.55;
      return {x:point.x-pad,y:point.y-pad,width:2*pad,height:2*pad};
    }
    const state=presentations.get(actor.id);
    const bounds=npcActorBounds(map,actor,definitions.get(actor.id),state)||baseActorBounds(map,actor);
    if(!state?.mounted&&!state?.riderless)return bounds;
    const pad=map.tileSize.width*.5;
    return {x:bounds.x-pad,y:bounds.y-pad,width:bounds.width+2*pad,height:bounds.height+2*pad};
  }
  let characterLayer=null,characterStatus={mode:loadCharacters?'loading':'sprites',active:0};
  const visibleBounds=new Map();
  function drawActor(context,actor,{shadow=shadows,still=reduced()}={}){
    if(actor.worldItem){actor.worldItem.draw(context,actor.bounds,art,actor.worldItem.pose&&characterLayer?.frame(actor.id),shadow);return;}
    const definition=definitions.get(actor.id),state=presentations.get(actor.id);
    const presentation=state?{...state,time:animationTime,age:Math.max(0,animationTime-state.since)}:undefined;
    const liveFrame=characterLayer?.frame(actor.id);
    if(!drawMapNpc(context,map,actor,definition,still,{shadow,art,presentation,drawBase:drawMapActor,liveFrame}))drawMapActor(context,map,actor,definition,still,{shadow,art,time:animationTime,liveFrame});
  }
  function setActorPresentation(id,state){
    if(!definitions.has(id))throw Error(`Unknown map actor: ${id}`);
    if(state?.carrying==='logs'&&definitions.get(id).npc?.species!=='ox'&&!hauling(definitions.get(id)).canLog)state={...state,carrying:null};
    if(state===null)presentations.delete(id);
    else{if(!state||typeof state.action!=='string'||state.action.length>64)throw TypeError('Actor presentation requires an action');presentations.set(id,{...structuredClone(state),since:win.performance.now()/1000});}
    if(state?.ball?.from&&state.ball.ownerId===id){villageBall??=createVillageBall(map);ballOwner=id;}
    else if(ballOwner===id)ballOwner=null;
    invalidate();
  }
  const index=controller.index;
  let artRevision=0,terrain,scenery;
  const terrainArtIds=new Set([...Object.values(map.art?.terrain??{}),...Object.values(map.groundPaint??{})]);
  const sceneryArtIds=new Set([...Object.values(map.art?.props??{}).flat(),...map.props.flatMap(p=>p.art?[p.art]:[]),'cliff-rock','farm-fence-timber']);
  for(const id of [...sceneryArtIds]){const opened=map.art?.images[id]?.opened;if(opened)sceneryArtIds.add(opened);}
  const art=loadMapArt(map,{document:doc,onUpdate:id=>{artRevision++;if(terrainArtIds.has(id))terrain?.clear();if(sceneryArtIds.has(id))scenery?.clear();invalidate();},onError:report});
  const fields=art.fields=createMapFields(map,doc,art);
  const shortCrop=prop=>prop.occlusion?.mode==='low-foliage'&&fields.cover(prop)<.3;
  let hiddenProps=new Set(),sceneKey,sceneObjects;
  function setHiddenProps(ids){
    hiddenProps=new Set(ids);sceneKey=undefined;invalidate();
  }
  function setCropStages(values){if(!disposed&&fields.setStages(values)){sceneKey=undefined;invalidate();}}
  function sceneryObjects(objects){
    const key=JSON.stringify(objects);
    if(key!==sceneKey){
      sceneKey=key;sceneObjects=fields.objects({...objects});
      for(const id of hiddenProps)sceneObjects[id]={hidden:true};
      Object.freeze(sceneObjects);
    }
    return sceneObjects;
  }
  function createLayers(){
    terrain=gpu?createMapGpuTerrain(map,doc,art,{onUpdate:()=>invalidate()}):createMapTerrainChunks(map,doc,art,(ctx,t)=>tile(ctx,map,t,art),{onUpdate:()=>invalidate(),externalWork:true});
    scenery=createMapSceneryChunks(map,doc,{fixedScale:gpu?2:undefined,extraProps:cliffs,drawShadow(ctx,prop){
      if(!shadows||hiddenProps.has(prop.id))return;
      const pose=renderedObjects[prop.id]?.treePose;
      if(pose===undefined)drawMapPropShadow(ctx,map,prop,art);
      else drawTreePose(ctx,map,prop,pose,true,()=>drawMapPropShadow(ctx,map,prop,art));
    },drawProp:(ctx,p,state,fencePart)=>!state?.hidden&&drawProp(ctx,map,p,state,{art,shadow:false,fencePart,exactArt:true}),prepare:(p,state,scale,shadow)=>state?.hidden||propArtReady(map,p,state,art,scale,shadow&&shadows)});
  }
  createLayers();
  function useCanvasFallback(reason){
    if(!gpu)return;rendererFallback=reason;cancelBgWork();gpu.dispose();gpu=null;gpuCanvas.remove();terrain.dispose();scenery.dispose();createLayers();invalidate();
  }
  const drawList=scenery.drawList,cachedOcclusion=new MapOcclusionIndex(map,[...map.props.map(fields.occluder),...cliffs],scenery.worldBounds);
  const terraceOffsets=map.terraces?.length?(()=>{const offsets=new Uint8Array(map.width*map.height);for(const t of map.terraces)for(let y=t.y;y<t.y+t.height;y++)for(let x=t.x;x<t.x+t.width;x++){const i=y*map.width+x;if(t.heightOffset>offsets[i])offsets[i]=t.heightOffset;}return offsets;})():null;
  let cachedView=null,cachedViewRect=null,cachedRectArea=0,latestRect=null,viewQueries=0,pickActors=[],cachedCounts=null,cachedCountsFrame=-1;
  let prevCamera=null,prevCameraAt=0,cameraVelocity={x:0,y:0},lodFrozen=false,zoomThawTimer=0,ambientTimer=0,ambientFrame=0,ambientActive=false,lastRenderStart=-Infinity;
  let bgScheduled=false,bgVisualPending=false,lastBgPaintAt=0,bgTimer=0;
  // Ambient-only redraws target ~30 Hz. The wake precedes the next vsync, so a
  // full 33.3 ms delay would round up to every third 60 Hz frame (20 Hz).
  const AMBIENT_INTERVAL_MS=29,ZOOM_THAW_MS=150,BG_COALESCE_MS=120;
  const bgChannel=typeof win.MessageChannel==='function'?new win.MessageChannel():null;
  function cancelBgWork(){bgScheduled=false;if(bgTimer){win.clearTimeout(bgTimer);bgTimer=0;}}
  function cancelAmbient(){if(ambientTimer){win.clearTimeout(ambientTimer);ambientTimer=0;}if(ambientFrame){win.cancelAnimationFrame(ambientFrame);ambientFrame=0;}}
  function scheduleAmbient(){
    if(disposed||!visible||doc.hidden||!playing||!ambientActive||raf||ambientTimer||ambientFrame||bgScheduled)return;
    if(!lodFrozen&&(terrain.needsBackgroundWork?.()||scenery.needsBackgroundWork?.()))return;
    // Timers are coarse (~15.6 ms on Windows), so sleep until shortly before the
    // next ambient frame and finish on vsync. A due check draws in that same
    // callback instead of requesting one more frame.
    const wait=AMBIENT_INTERVAL_MS-(performance.now()-lastRenderStart);
    if(wait>24)ambientTimer=win.setTimeout(()=>{ambientTimer=0;ambientFrame=win.requestAnimationFrame(ambientDue);},wait-20);
    else ambientFrame=win.requestAnimationFrame(ambientDue);
  }
  function ambientDue(now){
    ambientFrame=0;
    if(disposed||!visible||doc.hidden||!playing||!ambientActive||raf)return;
    if(performance.now()-lastRenderStart<AMBIENT_INTERVAL_MS){ambientFrame=win.requestAnimationFrame(ambientDue);return;}
    dirty=true;tick(now);
  }
  function markZoomGesture(){
    if(drawnFrames===0)return;
    lodFrozen=true;cancelBgWork();
    win.clearTimeout(zoomThawTimer);
    zoomThawTimer=win.setTimeout(()=>{zoomThawTimer=0;lodFrozen=false;if(!disposed)invalidate();},ZOOM_THAW_MS);
  }
  function runBgSlice(){
    bgScheduled=false;
    if(disposed||!visible||doc.hidden||lodFrozen)return;
    const terrainNeeds=!!terrain.needsBackgroundWork?.(),sceneryNeeds=!!scenery.needsBackgroundWork?.();
    if(!terrainNeeds&&!sceneryNeeds)return;
    const cameraMoving=Math.hypot(cameraVelocity.x,cameraVelocity.y)*zoom>.05&&performance.now()-lastRenderStart<100,sliceBudgetMs=following||pointers.size||cameraMoving?3:10,started=performance.now();
    let visual=false;
    if(terrainNeeds){const res=terrain.work(sceneryNeeds?sliceBudgetMs*.65:sliceBudgetMs);if(res?.visualProgress)visual=true;}
    let waiting=false;
    if(sceneryNeeds){const res=scenery.work(Math.max(.5,sliceBudgetMs-(performance.now()-started)));if(res?.visualProgress)visual=true;waiting=!!res?.waiting&&!terrainNeeds;}
    const stillPending=!!terrain.needsBackgroundWork?.()||!!scenery.needsBackgroundWork?.();
    if(visual)bgVisualPending=true;
    const now=performance.now();
    if(!stillPending){bgVisualPending=false;lastBgPaintAt=now;invalidate();return;}
    if(bgVisualPending&&now-lastBgPaintAt>=BG_COALESCE_MS){bgVisualPending=false;lastBgPaintAt=now;invalidate();}
    // Scenery waiting on artwork decoding checks back without spinning.
    if(waiting){bgScheduled=true;bgTimer=win.setTimeout(()=>{bgTimer=0;runBgSlice();},16);return;}
    scheduleBgWork();
  }
  if(bgChannel)bgChannel.port1.onmessage=()=>{if(!bgScheduled)return;runBgSlice();};
  function scheduleBgWork(){
    if(disposed||!visible||doc.hidden||lodFrozen||bgScheduled)return;
    if(!terrain.needsBackgroundWork?.()&&!scenery.needsBackgroundWork?.())return;
    bgScheduled=true;
    if(bgChannel)bgChannel.port2.postMessage(null);
    else bgTimer=win.setTimeout(()=>{bgTimer=0;runBgSlice();},0);
  }
  function countVisible(rect,view){
    const rx0=rect.x,ry0=rect.y,rx1=rect.x+rect.width,ry1=rect.y+rect.height;
    const tw=map.tileSize.width,th=map.tileSize.height,halfW=tw/2,halfH=th/2;
    const elev=map.elevations,stride=map.width+1,w=map.width,tiles=view.tiles;
    let visibleTiles=0;
    if(elev||terraceOffsets){
      for(let i=0;i<tiles.length;i++){
        const t=tiles[i],x=t.x,y=t.y,left=(x-y-1)*halfW,right=(x-y+1)*halfW;
        if(right<rx0||left>rx1)continue;
        const off=terraceOffsets?terraceOffsets[y*w+x]:0,base=(x+y)*halfH;
        let a=base-off*th,b=a+halfH,c=a+th,d=b;
        if(elev){const idx=y*stride+x;a-=elev[idx]*th;b-=elev[idx+1]*th;c-=elev[idx+stride+1]*th;d-=elev[idx+stride]*th;}
        if(Math.max(a,b,c,d)>=ry0&&Math.min(a,b,c,d)<=ry1)visibleTiles++;
      }
    }else{
      for(let i=0;i<tiles.length;i++){
        const t=tiles[i],px=(t.x-t.y)*halfW,py=(t.x+t.y+1)*halfH;
        if(px+halfW>=rx0&&px-halfW<=rx1&&py+halfH>=ry0&&py-halfH<=ry1)visibleTiles++;
      }
    }
    let visibleProps=0;const props=view.props,artBounds=index.artBounds;
    for(let i=0;i<props.length;i++){
      const b=artBounds.get(props[i].id);
      if(b&&b.x+b.width>=rx0&&b.y+b.height>=ry0&&b.x<=rx1&&b.y<=ry1)visibleProps++;
    }
    return{visibleTiles,visibleProps};
  }
  const scratch=Array.from({length:4},()=>{const canvas=doc.createElement('canvas');canvas.width=canvas.height=1;return{canvas,ctx:canvas.getContext('2d')};});
  const [body,mask,silhouette,reveal]=scratch;
  let playerOutline=true;
  function setPlayerOutline(enabled){
    if(typeof enabled!=='boolean')throw TypeError('Player outline must be a boolean.');
    if(playerOutline===enabled)return;
    playerOutline=enabled;invalidate();
  }
  const bodyOnly=[body,mask],withSilhouette=[body,mask,silhouette];
  const bodyMask=[mask],bothMasks=[mask,reveal];
  const fenceMasks=new WeakMap(),actorForeground=new WeakMap();
  function fenceMask(prop,bounds){
    let pieces=fenceMasks.get(prop);
    if(!pieces){
      const nodes=fenceWorldNodes(prop);
      const extent=points=>mapFenceBounds(map,{x:0,y:0,fence:{nodes:points}});
      const links=prop.fence.links.map(link=>({link,bounds:extent(link.map(index=>nodes[index]))}));
      const posts=[...fenceWorldPosts(prop,map)].sort((first,second)=>first.x+first.y-second.x-second.y).map(post=>({post,bounds:extent([post])}));
      pieces={nodes,links,posts};fenceMasks.set(prop,pieces);
    }
    const links=[],posts=[];
    for(const piece of pieces.links)if(rectanglesOverlap(piece.bounds,bounds))links.push(piece.link);
    for(const piece of pieces.posts)if(rectanglesOverlap(piece.bounds,bounds))posts.push(piece.post);
    return {nodes:pieces.nodes,links,posts};
  }
  function foregroundFor(actor,bounds){
    const key=actor.worldItem??definitions.get(actor.id);
    if(!key)return cachedOcclusion.foreground(actor,bounds);
    const cached=actorForeground.get(key);
    if(cached&&cached.x===actor.x&&cached.y===actor.y&&cached.z===actor.z&&cached.lift===actor.lift&&cached.vaultId===actor.vaultId&&cached.traversalAction===actor.traversalAction&&cached.bounds.x===bounds.x&&cached.bounds.y===bounds.y&&cached.bounds.width===bounds.width&&cached.bounds.height===bounds.height)return cached.foreground;
    const foreground=cachedOcclusion.foreground(actor,bounds);
    actorForeground.set(key,{x:actor.x,y:actor.y,z:actor.z,lift:actor.lift,vaultId:actor.vaultId,traversalAction:actor.traversalAction,bounds:{...bounds},foreground});
    return foreground;
  }
  function maskSlot(actor,foreground,bounds,dpr){
    const left=Math.max(0,Math.floor(((bounds.x-camera.x)*zoom+width/2)*dpr)),top=Math.max(0,Math.floor(((bounds.y-camera.y)*zoom+height/2)*dpr));
    const right=Math.min(canvas.width,Math.ceil(((bounds.x+bounds.width-camera.x)*zoom+width/2)*dpr)),bottom=Math.min(canvas.height,Math.ceil(((bounds.y+bounds.height-camera.y)*zoom+height/2)*dpr));
    // Short plants cover the body without revealing the silhouette. A separate
    // reveal mask is only needed when they overlap cover that does reveal it.
    const hasCrops=foreground.props.length>foreground.silhouetteProps.length;
    const hasShortPlants=hasCrops&&foreground.props.some(shortCrop);
    const showSilhouette=playerOutline&&!actor.worldItem&&actor.id===map.actors[0]?.id&&presentations.get(actor.id)?.action!=='hide'&&(!hasShortPlants||foreground.silhouetteProps.length>0||!foreground.props.every(shortCrop));
    const splitMask=hasShortPlants&&showSilhouette;
    const buffers=splitMask?scratch:showSilhouette?withSilhouette:bodyOnly;
    const w=right-left,h=bottom-top;
    return{actor,foreground,bounds,left,top,w,h,buffers,hasCrops,splitMask,showSilhouette};
  }
  function paintSlot(slot,dpr,objects,still){
    const {actor,foreground,bounds,left,top,w,h,buffers,hasCrops,splitMask,showSilhouette,start}=slot;
    const scale=dpr*zoom,offsetX=dpr*(width/2-camera.x*zoom)-left+start,offsetY=dpr*(height/2-camera.y*zoom)-top;
    for(const buffer of buffers){
      buffer.ctx.save();buffer.ctx.beginPath();buffer.ctx.rect(start,0,w,h);buffer.ctx.clip();
      buffer.ctx.setTransform(scale,0,0,scale,offsetX,offsetY);
    }
    drawActor(body.ctx,actor,{still});
    if(showSilhouette)drawActor(silhouette.ctx,actor,{shadow:false,still});
    let terrainMask;
    for(const prop of foreground.silhouetteProps){
      if(hiddenProps.has(prop.id))continue;
      if(isMapFence(prop)){
        const part=fenceMask(prop,{x:(start-offsetX)/scale,y:-offsetY/scale,width:w/scale,height:h/scale});
        if(part.links.length||part.posts.length)drawProp(mask.ctx,map,prop,objects?.[prop.id],{shadow:false,art,fencePart:part});
        continue;
      }
      if(!prop.cliffTop&&!prop.cliffFace){drawProp(mask.ctx,map,prop,objects?.[prop.id],{shadow:false,art});continue;}
      terrainMask??=new Path2D();
      const points=prop.cliffPoints;
      terrainMask.moveTo(points[0].x,points[0].y);
      for(let index=1;index<4;index++){
        const point=points[prop.cliffTop?index:4-index];
        terrainMask.lineTo(point.x,point.y);
      }
      terrainMask.closePath();
    }
    if(terrainMask){
      mask.ctx.fillStyle='#000';mask.ctx.fill(terrainMask);
    }
    for(const buffer of buffers)buffer.ctx.setTransform(1,0,0,1,0,0);
    if(splitMask)reveal.ctx.drawImage(mask.canvas,start,0,w,h,start,0,w,h);
    if(hasCrops){
      const definition=definitions.get(actor.id);
      const base=projectMap(map,actor).y-(actor.lift||0)*map.tileSize.height;
      const standingHeight=art.standingHeight(actor.id,definition)*(definition?.appearance?.scale??1);
      for(const prop of foreground.props){
        if(hiddenProps.has(prop.id))continue;
        if(prop.occlusion?.mode!=='low-foliage')continue;
        const fraction=fields.cover(prop);if(!fraction)continue;
        const cut=base-standingHeight*fraction*map.tileSize.width/64;
        for(const buffer of splitMask&&!shortCrop(prop)?bothMasks:bodyMask){
          buffer.ctx.save();
          buffer.ctx.setTransform(scale,0,0,scale,offsetX,offsetY);
          traceMapCropCover(buffer.ctx,bounds,cut,map.tileSize.width/64);
          buffer.ctx.clip();
          drawProp(buffer.ctx,map,prop,objects?.[prop.id],{shadow:false,art});
          buffer.ctx.restore();
        }
      }
    }
    for(const buffer of buffers)buffer.ctx.restore();
  }
  function drawMaskBatch(slots,w,h,dpr,objects,still){
    const splitMask=slots[0].splitMask,playerSlot=slots.find(slot=>slot.showSilhouette);
    const buffers=playerSlot?scratch:bodyOnly;
    for(const buffer of buffers){
      if(buffer.canvas.width<w||buffer.canvas.width>Math.max(w*2,1024))buffer.canvas.width=Math.min(canvas.width,Math.ceil(w/128)*128);
      if(buffer.canvas.height<h||buffer.canvas.height>Math.max(h*2,256))buffer.canvas.height=Math.min(canvas.height,Math.ceil(h/128)*128);
      buffer.ctx.globalCompositeOperation='source-over';buffer.ctx.clearRect(0,0,w,h);
    }
    for(const slot of slots)paintSlot(slot,dpr,objects,still);
    body.ctx.globalCompositeOperation='destination-out';body.ctx.drawImage(mask.canvas,0,0,w,h,0,0,w,h);
    const outline=splitMask?mask:reveal;
    if(playerSlot)paintPlayerOutline(outline.ctx,silhouette.canvas,splitMask?reveal.canvas:mask.canvas,playerSlot,dpr);
    ctx.save();ctx.setTransform(1,0,0,1,0,0);
    for(const {start,left,top,w,h,showSilhouette,after} of slots){
      ctx.drawImage(body.canvas,start,0,w,h,left,top,w,h);
      if(showSilhouette){ctx.globalAlpha=.66;ctx.drawImage(outline.canvas,start,0,w,h,left,top,w,h);ctx.globalAlpha=1;}
      if(after){
        ctx.restore();
        for(const actor of after)drawActor(ctx,actor,{still});
        ctx.save();ctx.setTransform(1,0,0,1,0,0);
      }
    }
    ctx.restore();
    return scratch.reduce((pixels,buffer)=>pixels+buffer.canvas.width*buffer.canvas.height,0);
  }
  function toWorld(x,y){return{x:(x-width/2)/zoom+camera.x,y:(y-height/2)/zoom+camera.y};}
  function screenToMap(x,y){return unprojectMap(map,toWorld(x,y));}
  function mapToScreen(point){const p=projectMap(map,point);return{x:(p.x-camera.x)*zoom+width/2,y:(p.y-camera.y)*zoom+height/2};}
  function render(now=0){const paintStart=performance.now(),rect={x:camera.x-width/(2*zoom),y:camera.y-height/(2*zoom),width:width/zoom,height:height/zoom},dpr=pixelRatio();latestRect=rect;lastRenderStart=paintStart;lastBgPaintAt=paintStart;
    const rectArea=rect.width*rect.height;
    const contains=cachedViewRect&&rect.x>=cachedViewRect.x&&rect.y>=cachedViewRect.y&&rect.x+rect.width<=cachedViewRect.x+cachedViewRect.width&&rect.y+rect.height<=cachedViewRect.y+cachedViewRect.height&&(rectArea>=cachedViewRect.width*cachedViewRect.height*.15||rectArea>=cachedRectArea*.5);
    if(!contains){const padX=Math.max(48/zoom,rect.width*.35),padY=Math.max(48/zoom,rect.height*.35);cachedViewRect={x:rect.x-padX,y:rect.y-padY,width:rect.width+padX*2,height:rect.height+padY*2};cachedRectArea=rectArea;cachedView=index.visible(cachedViewRect,0);viewQueries++;}
    // Prefetch around the view, centred ahead of camera motion.
    if(prevCamera&&paintStart>prevCameraAt){const dt=Math.min(100,paintStart-prevCameraAt),k=Math.min(1,dt/80);cameraVelocity={x:cameraVelocity.x+((camera.x-prevCamera.x)/dt-cameraVelocity.x)*k,y:cameraVelocity.y+((camera.y-prevCamera.y)/dt-cameraVelocity.y)*k};}
    prevCamera={...camera};prevCameraAt=paintStart;
    const leadX=clamp(cameraVelocity.x*500,-rect.width,rect.width),leadY=clamp(cameraVelocity.y*500,-rect.height,rect.height);
    // Chunks nearest the view (shifted toward travel) are prepared first; the
    // ring covers every side so a change of direction stays seamless.
    const prefetch={x:rect.x-rect.width*.5+Math.min(0,leadX),y:rect.y-rect.height*.5+Math.min(0,leadY),width:rect.width*2+Math.abs(leadX),height:rect.height*2+Math.abs(leadY),focus:{x:rect.x+leadX/2,y:rect.y+leadY/2,width:rect.width,height:rect.height}};
    const view=cachedView,frame=controller.visibleFrame(rect,view.props,{routeActor:map.actors[0]?.id??null});
    const still=reduced(),fallingTrees=treeStages.paint(frame.objects,now,playing&&!still);
    renderedObjects=frame.objects;
    ctx.setTransform(1,0,0,1,0,0);if(gpu)ctx.clearRect(0,0,canvas.width,canvas.height);else{ctx.fillStyle='#dae4d4';ctx.fillRect(0,0,canvas.width,canvas.height);}ctx.setTransform(dpr*zoom,0,0,dpr*zoom,dpr*(width/2-camera.x*zoom),dpr*(height/2-camera.y*zoom));
    const prepDeadline=performance.now()+(fallingTrees?4:1),prepBudget={hasTime:()=>performance.now()<prepDeadline};
    let animatedRiver;
    if(gpu)try{
      gpu.begin({width,height,dpr,camera,zoom});
      terrain.draw(gpu,view.tiles,{scale:dpr*zoom,viewportPixels:canvas.width*canvas.height,view:rect});
      animatedRiver=drawGpuRiver(gpu,map,view.tiles,rect,now/1000,{reduced:still});if(showRoute)drawGpuRoute(gpu,map,frame,rect,{zoom,time:now,reduced:still});
      scenery.draw(gpu,rect,sceneryObjects(frame.objects),{scale:dpr*zoom,viewportPixels:canvas.width*canvas.height,budget:prepBudget,freezeLod:false,prefetch});gpu.end();
    }catch(error){useCanvasFallback(error.message);return render(now);}
    else{
      terrain.draw(ctx,view.tiles,{scale:dpr*zoom,viewportPixels:canvas.width*canvas.height,view:rect,prefetch,budget:prepBudget,freezeLod:lodFrozen});
      animatedRiver=drawRiverWater(ctx,map,view.tiles,rect,now/1000,{reduced:still});if(showRoute)drawMapRoute(ctx,map,frame,rect,{zoom,time:now,reduced:still});
      scenery.draw(ctx,rect,sceneryObjects(frame.objects),{scale:dpr*zoom,viewportPixels:canvas.width*canvas.height,budget:prepBudget,freezeLod:lodFrozen,prefetch});
    }
    animationTime=now/1000;
    visibleBounds.clear();
    const actors=(parkedWagon?[...frame.actors,parkedWagon]:frame.actors).filter(actor=>{
      const bounds=actorBounds(actor);
      if(bounds.x>=rect.x+rect.width||bounds.x+bounds.width<=rect.x||bounds.y>=rect.y+rect.height||bounds.y+bounds.height<=rect.y)return false;
      visibleBounds.set(actor.id,bounds);return true;
    });
    // Swimmers bob and ripple even while treading water.
    visibleNpcAnimation=!still&&actors.some(a=>{const action=presentations.get(a.id)?.action;return a.swimDepth>0||action&&action!=='idle'&&definitions.get(a.id)?.appearance;});
    const animatedFalls=drawCliffWater(ctx,map,cliffs,rect,now/1000,{reduced:still,art});
    let occlusionCandidates=0,maskedActors=0,scratchPixels=0;
    const actorCount=actors.length;
    for(const item of worldItems){
      const bounds=item.bounds;
      if(item.hidden||bounds.x>=rect.x+rect.width||bounds.x+bounds.width<=rect.x||bounds.y>=rect.y+rect.height||bounds.y+bounds.height<=rect.y)continue;
      visibleBounds.set(item.id,bounds);
      const rig=characterLayer&&item.pose?.(animationTime);
      actors.push({...rig,rig,id:item.id,x:item.x,y:item.y,worldItem:item,bounds});
      if(!still&&rig?.action==='alert'&&animationTime-rig.since<.8)visibleNpcAnimation=true;
    }
    const blending=characterLayer?.prepare(actors,still,zoom,now,presentations);
    if(ballOwner!==null){
      const state=presentations.get(ballOwner);
      villageBall.update(state.ball,animationTime-state.since,still);
      const bounds=villageBall.bounds;
      if(bounds.x<rect.x+rect.width&&bounds.x+bounds.width>rect.x&&bounds.y<rect.y+rect.height&&bounds.y+bounds.height>rect.y){
        visibleBounds.set(villageBall.id,bounds);actors.push(villageBall);
        if(state.ball.to&&!still)visibleNpcAnimation=true;
      }
    }
    actors.sort((a,b)=>Number(!!a.worldItem?.overlay)-Number(!!b.worldItem?.overlay)||a.x+a.y-b.x-b.y);
    pickActors=actors;
    const slots=[];let batchWidth=0,batchHeight=0;
    function flushMasks(){
      if(!slots.length)return;
      scratchPixels=Math.max(scratchPixels,drawMaskBatch(slots,batchWidth,batchHeight,dpr,frame.objects,still));
      slots.length=0;batchWidth=batchHeight=0;
    }
    for(const actor of actors){
      if(actor.worldItem?.overlay)continue;
      const bounds=visibleBounds.get(actor.id),foreground=foregroundFor(actor,bounds);
      occlusionCandidates+=foreground.candidates;
      if(!foreground.props.length){
        if(slots.length)(slots.at(-1).after??=[]).push(actor);
        else drawActor(ctx,actor,{still});
        continue;
      }
      const slot=maskSlot(actor,foreground,bounds,dpr);
      if(slot.w<=0||slot.h<=0)continue;
      if(slots.length&&(slots[0].splitMask!==slot.splitMask||batchWidth+slot.w>Math.min(1024,canvas.width)||Math.max(batchHeight,slot.h)>256))flushMasks();
      slot.start=batchWidth;batchWidth+=slot.w;batchHeight=Math.max(batchHeight,slot.h);slots.push(slot);maskedActors++;
    }
    flushMasks();
    for(const actor of actors)if(actor.worldItem?.overlay)drawActor(ctx,actor);
    if(keyboardUsed){const target=interactionTarget();interactionHint=target;if(target)drawInteractionHint(target);}
    const animatedBirds=drawMapBirds(ctx,map,birds,now/1000,rect,{reduced:still});
    win.clearTimeout(birdWakeTimer);birdWakeTimer=0;
    if(playing&&!animatedBirds){const delay=mapBirdWakeDelay(map,birds,now/1000,rect,{reduced:still});if(delay>0)birdWakeTimer=win.setTimeout(()=>{birdWakeTimer=0;invalidate();},delay);}
    visibleNpcAnimation ||= !still&&(animatedFalls>0||animatedRiver>0||animatedBirds);
    const terrainCache=terrain.stats(),sceneryCache=scenery.stats();drawnFrames++;lastStats={characters:characterLayer?.stats()??characterStatus,renderer:gpu?'webgl2':'canvas2d',rendererFallback,gpu:gpu?.stats()??null,visibleTiles:view.tiles.length,visibleProps:view.props.length,visibleActors:actorCount,candidateActors:frame.candidateActors,candidateRouteSegments:frame.candidateRouteSegments,occlusionCandidates,maskedActors,scratchPixels,art:art.stats(),totalTiles:map.width*map.height,totalProps:map.props.length,drawnFrames,terrainBuilds:terrainCache.builds,sceneryBuilds:sceneryCache.builds,viewQueries,terrainCache,sceneryCache,paintMs:performance.now()-paintStart,backingWidth:canvas.width,backingHeight:canvas.height,camera:{...camera,zoom,tracking:cameraTracking()},...view.stats};
    if(!contains)status.textContent=`${view.tiles.length.toLocaleString()} / ${(map.width*map.height).toLocaleString()} tiles · ${view.props.length} / ${map.props.length} props in view`;
    // Chunk preparation runs in shared background slices with coalesced repaints,
    // and ambient-only animation is paced to ~30 Hz outside active interaction.
    ambientActive=playing&&visibleNpcAnimation&&!still;
    dirty=false;
    if(fallingTrees||playing&&blending===true)invalidate();
    if(!lodFrozen)scheduleBgWork();
  }
  function schedule(){if(!disposed&&!raf&&visible&&!doc.hidden&&dirty){cancelAmbient();raf=win.requestAnimationFrame(tick);}}
  function tick(now){raf=0;if(disposed||!visible||doc.hidden){last=null;cancelAmbient();cancelBgWork();return;}const dt=last===null?0:Math.min((now-last)/1000,.05);last=now;if(playing&&controller.isMoving){controller.advance(dt);dirty=true;}const cameraMoving=updateCamera(dt||1/60);if(cameraMoving)dirty=true;if(dirty)render(now);if(playing&&controller.isMoving||cameraMoving){dirty=true;schedule();}else if(ambientActive&&!dirty)scheduleAmbient();if(!raf)last=null;}
  function invalidate(){cancelAmbient();dirty=true;schedule();}
  function resize(){const r=element.getBoundingClientRect();width=Math.max(1,r.width);height=Math.max(1,r.height);const dpr=pixelRatio();const nextWidth=Math.round(width*dpr),nextHeight=Math.round(height*dpr);if(canvas.width!==nextWidth)canvas.width=nextWidth;if(canvas.height!==nextHeight)canvas.height=nextHeight;cachedViewRect=null;invalidate();}
  const resizeObserver=new ResizeObserver(resize);resizeObserver.observe(element);const intersection=new IntersectionObserver(entries=>{visible=entries[0].isIntersecting;last=null;if(!visible){win.cancelAnimationFrame(raf);raf=0;cancelAmbient();cancelBgWork();win.clearTimeout(birdWakeTimer);birdWakeTimer=0;}else invalidate();});intersection.observe(element);
  const visibility=()=>{last=null;if(doc.hidden){releaseKeys();win.cancelAnimationFrame(raf);raf=0;cancelAmbient();cancelBgWork();win.clearTimeout(birdWakeTimer);birdWakeTimer=0;}else invalidate();};doc.addEventListener('visibilitychange',visibility);media?.addEventListener('change',invalidate);
  function moveTo(actorId,target,options){if(disposed)return Promise.reject(Error('Map view is disposed.'));dirty=true;schedule();try{return Promise.resolve(controller.moveTo(actorId,target,options)).finally(invalidate);}catch(error){return Promise.reject(error);}}
  const pointers=new Map();let gesture=null,lastTap=null;
  const local=e=>{const r=canvas.getBoundingClientRect();return{x:e.clientX-r.left,y:e.clientY-r.top};};
  function pointerDown(e){
    if(e.button!==0&&e.pointerType!=='touch')return;
    canvas.focus({preventScroll:true});
    const p=local(e);
    pointers.set(e.pointerId,p);
    canvas.setPointerCapture(e.pointerId);
    // Input timestamps preserve the press duration when rendering delays a handler.
    gesture={time:e.timeStamp,point:p,start:p,camera:{...camera},moved:pointers.size>1};
    if(pointers.size===2){
      lastTap=null;
      const [a,b]=[...pointers.values()];
      gesture.pinch={distance:Math.hypot(a.x-b.x,a.y-b.y),zoom,world:toWorld((a.x+b.x)/2,(a.y+b.y)/2)};
    }
  }
  function pointerMove(e){if(!pointers.has(e.pointerId)||!gesture)return;const p=local(e);pointers.set(e.pointerId,p);if(pointers.size===2&&gesture.pinch){const[a,b]=[...pointers.values()],pinch=gesture.pinch;const nextZoom=clamp(pinch.zoom*Math.hypot(a.x-b.x,a.y-b.y)/Math.max(1,pinch.distance),.45,5);if(nextZoom!==zoom){zoom=nextZoom;markZoomGesture();}camera={x:pinch.world.x-((a.x+b.x)/2-width/2)/zoom,y:pinch.world.y-((a.y+b.y)/2-height/2)/zoom};gesture.moved=true;lastTap=null;stopFollowing();}else{const dx=p.x-gesture.start.x,dy=p.y-gesture.start.y;if(Math.hypot(dx,dy)>4){gesture.moved=true;lastTap=null;stopFollowing();}if(!gesture.moved)return;camera={x:gesture.camera.x-dx/zoom,y:gesture.camera.y-dy/zoom};}invalidate();}
  const hitCanvas=doc.createElement('canvas');hitCanvas.width=hitCanvas.height=1;const hitContext=hitCanvas.getContext('2d',{willReadFrequently:true});
  function hitsDrawing(world,draw){
    if(!hitContext)return false;
    hitContext.setTransform(1,0,0,1,0,0);hitContext.clearRect(0,0,1,1);
    hitContext.save();hitContext.setTransform(zoom,0,0,zoom,.5-world.x*zoom,.5-world.y*zoom);
    draw(hitContext);hitContext.restore();return hitContext.getImageData(0,0,1,1).data[3]>=24;
  }
  function interactiveActor(id){
    if(id===parkedWagon?.id)return false;
    const definition=definitions.get(id);
    return id!==map.actors[0]?.id&&presentations.get(id)?.action!=='sleep'&&(definition?.appearance?.kind==='livestock'||(onActorInteract||onActorInspect)&&definition?.npc);
  }
  function hitResident(point,exact=false){
    const world=toWorld(point.x,point.y);
    for(let i=pickActors.length-1;i>=0;i--){
      const actor=pickActors[i];if(actor===villageBall)continue;if(actor.worldItem?!actor.worldItem.select||actor.worldItem.hidden:!interactiveActor(actor.id))continue;
      const bounds=actor.bounds??actorBounds(actor);
      if(world.x<bounds.x||world.x>=bounds.x+bounds.width||world.y<bounds.y||world.y>=bounds.y+bounds.height)continue;
      if(hitsDrawing(world,context=>{
        drawActor(context,actor,{shadow:false});if(actor.worldItem?.overlay)return;
        context.globalCompositeOperation='destination-out';
        for(const prop of cachedOcclusion.foreground(actor,bounds).props){
          if(hiddenProps.has(prop.id))continue;
          const crop=prop.occlusion?.mode==='low-foliage';
          if(crop){
            const fraction=fields.cover(prop);if(!fraction)continue;
            const definition=definitions.get(actor.id),base=projectMap(map,actor).y-(actor.lift||0)*map.tileSize.height;
            const height=art.standingHeight(actor.id,definition)*(definition?.appearance?.scale??1);
            context.save();traceMapCropCover(context,bounds,base-height*fraction*map.tileSize.width/64,map.tileSize.width/64);context.clip();
          }
          drawProp(context,map,prop,renderedObjects[prop.id]??controller.objects[prop.id],{shadow:false,art});
          if(crop)context.restore();
        }
      }))return actor;
    }
    if(!exact&&onActorInspect){
      const nearby=[];
      for(const actor of pickActors){
        const species=definitions.get(actor.id)?.npc?.species;
        if(species!=='human'&&species!=='child')continue;
        const center=mapToScreen(actor);center.y-=(species==='child'?11:16)*zoom;
        const distance=Math.hypot(center.x-point.x,center.y-point.y);
        if(distance<=16)nearby.push({center,distance,id:actor.id});
      }
      for(const candidate of nearby.sort((left,right)=>left.distance-right.distance)){
        const hit=hitResident(candidate.center,true);if(hit?.id===candidate.id)return hit;
      }
    }
    return null;
  }
  function animalApproach(animal,player){
    const radius=map.navigation?.radius??.12,heading=Math.atan2(player.y-animal.y,player.x-animal.x);
    const distance=controller.actorRadius?1.1:definitions.get(animal.id)?.appearance?.kind==='villager'?1.1:definitions.get(animal.id)?.npc?.species==='chicken'?.4:.7;
    const candidates=Array.from({length:16},(_,i)=>{const angle=heading+Math.ceil(i/2)*(i%2?1:-1)*Math.PI/8;return{x:animal.x+Math.cos(angle)*distance,y:animal.y+Math.sin(angle)*distance};});
    // Stay on the animal's side of a rail, even when the player is outside its pen.
    return candidates.find(p=>continuousSegmentClear(index,animal,p,radius))??{x:animal.x,y:animal.y};
  }
  async function visitResident(player,resident,gait){
    const near=()=>{
      const here=controller.actorPosition(player.id),there=controller.actorPosition(resident.id);
      return Math.hypot(here.x-there.x,here.y-there.y)<=1.9&&continuousSegmentClear(index,here,there,map.navigation?.radius??.12);
    };
    if(!onActorInteract||!near())await moveTo(player.id,animalApproach(resident,player),{gait});
    if(disposed||onActorInteract&&!near())return;
    const target=controller.actorPosition(resident.id);
    const turn=controller.faceTo(player.id,{x:target.x,y:target.y});
    onActorInteract?.(resident.id,controller.actorPosition(player.id));
    await turn;
  }
  // Scenery overhang must not steal ground destinations behind it. Its
  // footprint still blocks navigation; only interactive props capture clicks.
  const clickable=item=>!hiddenProps.has(item.id)&&!item.cliffFace&&!(!item.traversal?.endpoints&&item.traversal?.activation!=='click'&&(item.kind==='tree'||item.kind==='rock'||item.traversal||item.kind==='decoration'&&(!item.collision||item.collision.shape==='none')));
  function hitProp(point){const world=toWorld(point.x,point.y),visited=new Set();for(let i=drawList.length-1;i>=0;i--){const entry=drawList[i];
    if(entry.item.cliffFace)continue;
    if(visited.has(entry.item.id))continue;visited.add(entry.item.id);
    if(!clickable(entry.item))continue;
    const selected=artPropSelection(map,entry.item,controller.objects[entry.item.id]),image=selected&&art.image(selected.id);
    const bounds=image?mapImageBounds(map,propCenter(entry.item),selected.image):mapPropArtBounds(map,entry.item);
    if(world.x<bounds.x||world.x>=bounds.x+bounds.width||world.y<bounds.y||world.y>=bounds.y+bounds.height)continue;
    // Connected fences have no source image. Their rectangular bounds contain
    // grass and animals, so sample the actual rails/posts before capturing a tap.
    if(isMapFence(entry.item)){
      if(hitsDrawing(world,context=>drawMapFence(context,map,entry.item,art)))return entry.item;
      continue;
    }
    if(image&&hitContext){
      const x=Math.floor((world.x-bounds.x)/bounds.width*image.naturalWidth),y=Math.floor((world.y-bounds.y)/bounds.height*image.naturalHeight);
      hitContext.clearRect(0,0,1,1);hitContext.drawImage(image,x,y,1,1,0,0,1,1);
      if(hitContext.getImageData(0,0,1,1).data[3]<24){
        // Small gaps between fence rails should not make a phone tap miss the
        // crossing. Keep ordinary scenery's exact alpha picking unchanged.
        let nearby=false;
        if(entry.item.traversal?.endpoints){
          const rx=9/zoom/bounds.width*image.naturalWidth,ry=9/zoom/bounds.height*image.naturalHeight;
          for(const [dx,dy]of [[-1,0],[1,0],[0,-1],[0,1],[-.7,-.7],[.7,.7],[-.7,.7],[.7,-.7]]){
            hitContext.clearRect(0,0,1,1);hitContext.drawImage(image,x+dx*rx,y+dy*ry,1,1,0,0,1,1);
            if(hitContext.getImageData(0,0,1,1).data[3]>=24){nearby=true;break;}
          }
        }
        if(!nearby)continue;
      }
    }
    return entry.item;
  }return null;}
  const climbs=map.props.filter(prop=>prop.traversal?.kind==='climb'&&prop.traversal.endpoints);
  function wallClimb(point,target){
    if(!climbs.length||!map.terraces?.length)return null;
    const ground=mapToScreen(target);
    if(Math.hypot(point.x-ground.x,point.y-ground.y)<1)return null;
    return climbs.find(prop=>{
      const [start,end]=traversalEndpoints(prop),dx=end.x-start.x,dy=end.y-start.y;
      const along=clamp(((target.x-start.x)*dx+(target.y-start.y)*dy)/(dx*dx+dy*dy),0,1);
      return Math.hypot(target.x-start.x-along*dx,target.y-start.y-along*dy)<.6;
    });
  }
  function pointerUp(e){
    if(!pointers.has(e.pointerId))return;
    if(e.type==='pointercancel'||e.type==='lostpointercapture')lastTap=null;
    const click=gesture&&!gesture.moved&&pointers.size===1&&e.type==='pointerup',p=local(e);
    pointers.delete(e.pointerId);
    if(click&&map.actors[0]){
      const actor=controller.actorPosition(map.actors[0].id);
      const doubleTap=lastTap&&e.timeStamp-lastTap.time<340&&Math.hypot(p.x-lastTap.x,p.y-lastTap.y)<28;
      const run=movementMode==='run'||movementMode==='auto'&&(e.shiftKey||doubleTap||actor.gait==='run');
      const animal=hitResident(p),target=animal?.worldItem?{x:animal.x,y:animal.y}:animal?animalApproach(animal,actor):screenToMap(p.x,p.y),prop=animal?null:hitProp(p)??wallClimb(p,target);
      const destination=doubleTap&&movementMode==='auto'?lastTap.target:prop?.id||(map.navigation?.mode==='continuous'?target:{x:Math.floor(target.x),y:Math.floor(target.y)});
      lastTap=run?null:{...p,time:e.timeStamp,target:destination};
      const turn=e.altKey||e.timeStamp-gesture.time>=400||(!prop&&!run&&map.navigation?.mode==='continuous'&&Math.hypot(target.x-actor.x,target.y-actor.y)<.3);
      if(animal?.worldItem&&!e.altKey&&e.timeStamp-gesture.time<400)animal.worldItem.select(run?'run':'walk');
      else if(animal&&!e.altKey&&e.timeStamp-gesture.time<400&&onActorInspect?.(animal.id))lastTap=null;
      else if(animal&&onActorInteract&&!e.altKey&&e.timeStamp-gesture.time<400)visitResident(actor,animal,run?'run':'walk').catch(report);
      else (turn?controller.faceTo(actor.id,target):moveTo(actor.id,destination,{gait:run?'run':'walk',allowClimb:!animal})).catch(report);
    }
    if(pointers.size){const point=[...pointers.values()][0];gesture={point,start:point,camera:{...camera},moved:true};}else gesture=null;
  }
  function wheel(e){e.preventDefault();const p=following?{x:width/2,y:height/2}:local(e),before=toWorld(p.x,p.y);const nextZoom=clamp(zoom*Math.exp(-e.deltaY*.001),.45,5);if(nextZoom!==zoom){zoom=nextZoom;markZoomGesture();}camera={x:before.x-(p.x-width/2)/zoom,y:before.y-(p.y-height/2)/zoom};invalidate();}
  function notifyCamera(){try{onCameraChange?.(cameraTracking());}catch(error){report(error);}}
  function followActor(id){controller.actorPosition(id);trackedActor=id;following=true;notifyCamera();invalidate();}
  function stopFollowing(){if(!following)return;following=false;notifyCamera();invalidate();}
  function updateCamera(dt){
    if(!following||!trackedActor||pointers.size)return false;
    const actor=controller.actorPosition(trackedActor),target=projectMap(map,actor);
    target.y-=18*map.tileSize.width/64;
    const dx=target.x-camera.x,dy=target.y-camera.y,distance=Math.hypot(dx,dy)*zoom;
    if(distance<.01)return false;
    const amount=reduced()||distance<.25?1:1-Math.exp(-10*dt);
    camera={x:camera.x+dx*amount,y:camera.y+dy*amount};return true;
  }
  function focusActor(id){const actor=controller.actorPosition(id);if(!actor)throw Error(`Unknown map actor: ${id}`);stopFollowing();camera=projectMap(map,{x:actor.x,y:actor.y});invalidate();}
  // Direct control: W A S D walk relative to the screen, Shift runs, Space
  // hops and E uses the nearest thing within reach. Routed clicks still work.
  const STEER={KeyW:[0,-1],KeyS:[0,1],KeyA:[-1,0],KeyD:[1,0]},held=new Set();let steering=false,shiftHeld=false,keyboardUsed=false,interactionHint=null;
  const editable=target=>!!target?.closest?.('input,select,textarea,button,dialog,[contenteditable]:not([contenteditable="false"])');
  function steerDirection(){
    let sx=0,sy=0;for(const code of held){const d=STEER[code];if(d){sx+=d[0];sy+=d[1];}}
    if(!sx&&!sy)return null;const length=Math.hypot(sx,sy),wx=sx/length,wy=sy/length,hw=map.tileSize.width/2,hh=map.tileSize.height/2;
    return{x:(wx/hw+wy/hh)/2,y:(wy/hh-wx/hw)/2};
  }
  function updateSteering(){
    const player=map.actors[0];if(!player||disposed)return;
    const direction=steerDirection();if(!direction&&!steering)return;
    if(direction&&!steering){keyboardUsed=true;followActor(player.id);}
    steering=!!direction;
    const gait=movementMode==='run'||movementMode==='auto'&&shiftHeld?'run':'walk';
    try{controller.steer(player.id,direction,{gait}).catch(report);}catch(error){report(error);}
    invalidate();
  }
  function releaseKeys(){if(!held.size&&!steering)return;held.clear();shiftHeld=false;updateSteering();}
  /** Nearest usable prop or animal within reach, favouring what the player faces. */
  function interactionTarget(){
    const player=map.actors[0];if(!player)return null;
    const actor=controller.actorPosition(player.id),reach=1.5;let best=null;
    const offer=(score,value)=>{if(!best||score<best.score)best={score,...value};};
    const facing={x:Math.cos(actor.facing),y:Math.sin(actor.facing)};
    const score=(dx,dy,distance)=>distance-.45*(distance>1e-6?(dx*facing.x+dy*facing.y)/distance:1);
    const seen=new Set();
    for(let y=Math.floor(actor.y-reach-2);y<=Math.floor(actor.y+reach+2);y++)for(let x=Math.floor(actor.x-reach-2);x<=Math.floor(actor.x+reach+2);x++){
      if(x<0||y<0||x>=map.width||y>=map.height)continue;
      for(const prop of index.propsAt(x,y)){
        if(seen.has(prop.id))continue;seen.add(prop.id);
        if(!clickable(prop)||!(prop.kind==='chest'&&!controller.objects[prop.id]?.opened||prop.kind==='house'||prop.traversal?.endpoints||prop.traversal?.activation==='click'))continue;
        const cx=clamp(actor.x,prop.x,prop.x+prop.width),cy=clamp(actor.y,prop.y,prop.y+prop.height),dx=cx-actor.x,dy=cy-actor.y,distance=Math.hypot(dx,dy);
        if(distance<=reach)offer(score(dx,dy,distance),{prop});
      }
    }
    for(const item of worldItems){
      if(item.hidden||item.overlay)continue;
      const dx=item.x-actor.x,dy=item.y-actor.y,distance=Math.hypot(dx,dy);
      if(distance<=reach)offer(score(dx,dy,distance),{item});
    }
    for(const other of controller.actors.values()){
      if(!interactiveActor(other.id))continue;
      const dx=other.x-actor.x,dy=other.y-actor.y,distance=Math.hypot(dx,dy);
      if(distance<=reach+.4)offer(score(dx,dy,distance),{animal:other});
    }
    return best;
  }
  /** A small key cap over whatever E would use, shown once keys are in use. */
  function drawInteractionHint(target){
    const bounds=target.item?.bounds??(target.prop?mapPropArtBounds(map,target.prop):actorBounds(controller.actorPosition(target.animal.id)));
    const size=15/zoom,x=bounds.x+bounds.width/2,y=Math.max(bounds.y,bounds.y+bounds.height*.18)-size*.9;
    ctx.save();ctx.globalAlpha=.92;ctx.beginPath();ctx.roundRect(x-size/2,y-size/2,size,size,size*.22);ctx.fillStyle='#17251de6';ctx.fill();ctx.lineWidth=1.2/zoom;ctx.strokeStyle='#e8f1d6';ctx.stroke();
    ctx.fillStyle='#f3f5ec';ctx.font=`600 ${10/zoom}px system-ui,sans-serif`;ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText('E',x,y+.5/zoom);ctx.restore();
  }
  function interact(){
    const player=map.actors[0],target=interactionTarget();if(!player||!target)return false;
    keyboardUsed=true;
    if(target.item)target.item.select('walk');
    else if(target.prop)moveTo(player.id,target.prop.id,{gait:'walk'}).catch(report);
    else visitResident(controller.actorPosition(player.id),target.animal,'walk').catch(report);
    return true;
  }
  function movementKey(e){
    if(e.ctrlKey||e.metaKey||e.altKey)return false;
    const player=map.actors[0];
    if(STEER[e.code]){if(!e.repeat){held.add(e.code);shiftHeld=e.shiftKey;updateSteering();}return true;}
    if(e.code==='Space'){if(!e.repeat&&player){keyboardUsed=true;followActor(player.id);try{controller.jump(player.id);}catch(error){report(error);}invalidate();}return true;}
    // E or Shift lets go of a ledge; otherwise E uses things and Shift runs.
    const letGo=()=>{try{return !!player&&controller.release(player.id);}catch(error){report(error);return false;}};
    if(e.code==='KeyE'){if(!e.repeat&&!letGo())interact();invalidate();return true;}
    if(e.key==='Shift'){if(!e.repeat&&letGo()){invalidate();return true;}if(held.size){shiftHeld=true;updateSteering();return true;}return false;}
    return false;
  }
  function keyup(e){
    if(STEER[e.code]){held.delete(e.code);updateSteering();}
    else if(e.key==='Shift'&&shiftHeld){shiftHeld=false;updateSteering();}
  }
  function keydown(e){
    if(keyboard==='document'&&(e.defaultPrevented||e.target!==canvas&&editable(e.target)))return;
    if(movementKey(e)){e.preventDefault();return;}
    if(e.key.startsWith('Arrow'))stopFollowing();const amount=(e.shiftKey?120:40)/zoom;if(e.key==='ArrowLeft')camera.x-=amount;else if(e.key==='ArrowRight')camera.x+=amount;else if(e.key==='ArrowUp')camera.y-=amount;else if(e.key==='ArrowDown')camera.y+=amount;else if(e.key==='Enter'&&map.actors[0])followActor(trackedActor||map.actors[0].id);else if(e.key==='+'||e.key==='='){const nextZoom=clamp(zoom*1.15,.45,5);if(nextZoom!==zoom){zoom=nextZoom;markZoomGesture();}}else if(e.key==='-'){const nextZoom=clamp(zoom/1.15,.45,5);if(nextZoom!==zoom){zoom=nextZoom;markZoomGesture();}}else return;e.preventDefault();invalidate();}
  function preferences(){return{movementMode,followOnMove,maxPixelRatio,shadows,showRoute,reducedMotion};}
  function setPreferences(options){
    if(disposed)throw Error('Map view is disposed.');
    const next={...preferences(),...options};
    validatePreferences(next);
    const clearShadows=shadows!==next.shadows;
    ({movementMode,followOnMove,maxPixelRatio,shadows,showRoute,reducedMotion}=next);
    if(!followOnMove)stopFollowing();
    if(clearShadows)scenery.clear();
    resize();return preferences();
  }
  const listeners={pointerdown:pointerDown,pointermove:pointerMove,pointerup:pointerUp,pointercancel:pointerUp,lostpointercapture:pointerUp};for(const [name,listener]of Object.entries(listeners))canvas.addEventListener(name,listener);
  const keyTarget=keyboard==='document'?doc:canvas;keyTarget.addEventListener('keydown',keydown);keyTarget.addEventListener('keyup',keyup);
  win.addEventListener('blur',releaseKeys);if(keyboard==='canvas')canvas.addEventListener('blur',releaseKeys);canvas.addEventListener('wheel',wheel,{passive:false});setPreferences({});
  if(loadCharacters)art.ready.then(async()=>{
    if(disposed)return;
    try{
      const layer=await loadCharacters(map,invalidate);
      if(disposed){layer.dispose();return;}
      characterLayer=layer;
    }catch(error){characterStatus={mode:'sprites',active:0,reason:String(error)};}
    if(!disposed)invalidate();
  },()=>{});
  return{setHiddenProps,setPlayerOutline,visitActor:id=>visitResident(controller.actorPosition(map.actors[0].id),controller.actorPosition(id),'walk'),invalidate,setParkedWagon,setTreeStages,setCropStages,frameTiming:()=>({drawnFrames,paintMs:lastStats?.paintMs,characters:characterLayer?.stats()??characterStatus}),controller,preferences,setPreferences,ready:art.ready,setActorPresentation,moveTo,screenToMap,mapToScreen,panTo(x,y){if(!Number.isFinite(x)||!Number.isFinite(y))throw TypeError('Map coordinates must be finite.');stopFollowing();camera=projectMap(map,{x,y});invalidate();},zoomTo(value){if(!Number.isFinite(value))throw TypeError('Map zoom must be finite.');const nextZoom=clamp(value,.45,5);if(nextZoom!==zoom){zoom=nextZoom;markZoomGesture();}invalidate();},focusActor,followActor,stopFollowing,cameraTracking,snapshot:()=>({format:'posecraft-map-view-state',version:1,camera:{...camera,zoom,tracking:cameraTracking()},scene:controller.snapshot()}),async restore(state){if(state?.format!=='posecraft-map-view-state'||state.version!==1||!state.camera||!Number.isFinite(state.camera.x)||!Number.isFinite(state.camera.y)||!Number.isFinite(state.camera.zoom)||state.camera.zoom<.45||state.camera.zoom>5)throw TypeError('Invalid map view snapshot.');const tracking=state.camera.tracking;if(tracking!==undefined&&(!tracking||typeof tracking.following!=='boolean'||tracking.actor!==null&&!definitions.has(tracking.actor)||tracking.following&&tracking.actor===null))throw TypeError('Invalid camera tracking state.');await controller.restore(state.scene);trackedActor=tracking?.actor??null;following=tracking?.following??false;notifyCamera();camera={x:state.camera.x,y:state.camera.y};zoom=state.camera.zoom;win.clearTimeout(zoomThawTimer);zoomThawTimer=0;lodFrozen=false;cancelBgWork();cachedViewRect=null;scenery.clear();invalidate();},play(){playing=true;last=null;invalidate();},pause(){playing=false;last=null;cancelAmbient();win.clearTimeout(birdWakeTimer);birdWakeTimer=0;win.cancelAnimationFrame(raf);raf=0;if(dirty)schedule();},stats(options){const exact=options?.exact===true;if(exact&&latestRect){const actual=index.visible(latestRect,0);if(!Object.hasOwn(lastStats,'scratchPixels'))return{scratchPixels:0,backingWidth:canvas.width,backingHeight:canvas.height,art:art.stats(),terrainCache:terrain.stats(),sceneryCache:scenery.stats(),...actual.stats};const tc=terrain.stats(),sc=scenery.stats();return{...lastStats,art:art.stats(),gpu:gpu?.stats()??null,terrainBuilds:tc.builds,sceneryBuilds:sc.builds,terrainCache:tc,sceneryCache:sc,cachedTiles:lastStats.visibleTiles,cachedProps:lastStats.visibleProps,visibleTiles:actual.tiles.length,visibleProps:actual.props.length,...actual.stats};}if(!Object.hasOwn(lastStats,'scratchPixels'))return{scratchPixels:0,backingWidth:canvas.width,backingHeight:canvas.height,art:art.stats(),terrainCache:terrain.stats(),sceneryCache:scenery.stats()};if(cachedCountsFrame!==drawnFrames&&latestRect&&cachedView){cachedCounts=countVisible(latestRect,cachedView);cachedCountsFrame=drawnFrames;}const tc=terrain.stats(),sc=scenery.stats();return{...lastStats,art:art.stats(),gpu:gpu?.stats()??null,terrainBuilds:tc.builds,sceneryBuilds:sc.builds,terrainCache:tc,sceneryCache:sc,cachedTiles:lastStats.visibleTiles,cachedProps:lastStats.visibleProps,visibleTiles:cachedCounts?cachedCounts.visibleTiles:lastStats.visibleTiles,visibleProps:cachedCounts?cachedCounts.visibleProps:lastStats.visibleProps};},dispose(){if(disposed)return;disposed=true;characterLayer?.dispose();characterLayer=null;win.cancelAnimationFrame(raf);raf=0;cancelAmbient();cancelBgWork();bgChannel?.port1.close();bgChannel?.port2.close();win.clearTimeout(zoomThawTimer);zoomThawTimer=0;resizeObserver.disconnect();intersection.disconnect();doc.removeEventListener('visibilitychange',visibility);media?.removeEventListener('change',invalidate);for(const[name,listener]of Object.entries(listeners))canvas.removeEventListener(name,listener);keyTarget.removeEventListener('keydown',keydown);keyTarget.removeEventListener('keyup',keyup);win.removeEventListener('blur',releaseKeys);canvas.removeEventListener('blur',releaseKeys);canvas.removeEventListener('wheel',wheel);win.clearTimeout(birdWakeTimer);gpu?.dispose();gpuCanvas.remove();controller.dispose();birds.dispose();fields.dispose();art.dispose();terrain.dispose();scenery.dispose();for(const buffer of scratch)buffer.canvas.width=buffer.canvas.height=1;canvas.width=canvas.height=1;canvas.remove();status.remove();element.style.position=originalPosition;}};
}
