import {assertDocument} from './schema.js';
import {kernelNeeded} from './kernel-refs.js';

/** Inspect executable scene features, rather than unused rig capabilities. */
export function inspectSceneFeatures(document) {
  const scene=assertDocument(document),packs=scene.actors.map(actor=>scene.packs[actor.pack]);
  const physical=scene.actors.filter(actor=>(actor.behavior?.mode||'animated')!=='animated');
  const features=['clips',scene.renderer||'svg'];
  if(scene.game)features.push('game-bindings');
  if(scene.props?.some(p=>p.attachment))features.push('prop-attachments');
  if(scene.contacts?.some(c=>['prop','object'].includes(c.target.type)||c.fadeIn!==undefined||c.fadeOut!==undefined))features.push('contact-targets');
  if(scene.canvasDepth)features.push('actor-depth');
  if(scene.objectGames?.some(g=>g.navigation))features.push('navigation');
  if(scene.actorBehaviors?.length)features.push('actor-behaviors');
  // Detect kernel data as well as declarations, so an undeclared rig still selects its provider.
  for(const name of new Set([...(scene.requiredFeatures||[]).filter(name=>name.startsWith('graph-')||name==='target-interactions'),...(scene.gaze?.length?['graph-gaze']:[]),...(scene.locomotion?.length?['graph-locomotion']:[])]))features.push(name);
  if(kernelNeeded(scene))features.push('graph-kernel');
  if(scene.motionLayers?.length)features.push('motion-layers');
  if(scene.scroll)features.push('scroll-bindings');
  if(scene.hostTransition)features.push('host-transition');
  if(scene.materialLighting)features.push('material-lighting');
  if(scene.objects?.length)features.push('scene-objects');
  if(scene.objectGames?.length)features.push('prop-games');
  if(packs.some(pack=>pack.spatial))features.push('spatial');
  if(packs.some(pack=>pack.parts.some(part=>part.gradient)))features.push('part-gradients');
  if(scene.actors.some(actor=>actor.depth)||(scene.props||[]).some(prop=>prop.depth)||packs.some(pack=>pack.parts.some(part=>part.spatial?.sceneDepth||part.spatial?.depthSplit)))features.push('scene-depth');
  if(packs.some(pack=>pack.parts.some(part=>part.spatial?.surfaceOf)))features.push('surface-decals');
  if(packs.some(pack=>pack.parts.some(part=>part.spatial?.mesh)))features.push('skinned-mesh');
  if(packs.some(pack=>pack.reaction))features.push('spring-reactions');
  if(scene.lighting?.enabled)features.push('lighting');
  if(scene.emitters?.length)features.push('emitters');
  if(scene.contacts?.length)features.push('contacts');
  if(scene.ensemble)features.push('ensemble');
  if(scene.fluid)features.push('bottle-fluid');
  if(scene.behaviorGraph&&scene.presentation!=='sequence')features.push('behaviors');
  if(scene.presentation!=='sequence'&&Object.keys(scene.behaviorGraph?.activities||{}).length)features.push('action-variations');
  if(scene.presentation!=='sequence'&&scene.poseBindings?.length)features.push('pose-bindings');
  if(scene.interactions?.length)features.push('pointer-interactions');
  if(physical.length)features.push('physics');
  // `physics` is the existing full-player bundle name. Semantic game commands
  // need its controller/facade even when every actor is animated without physics.
  return {runtime:physical.length||scene.game?'physics':'illustration',features,reasons:[...physical.map(actor=>`${actor.name||actor.id} uses ${actor.behavior.mode} motion.`),...(scene.game?['Game commands require the full player.']:[])]};
}
const escapeHTML=value=>String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const safeJSON=value=>JSON.stringify(value).replace(/</g,'\\u003c').replace(/\u2028/g,'\\u2028').replace(/\u2029/g,'\\u2029');
function runtimeBaseURL(value,local){
  if(local){if(value!==undefined)throw new Error('A local export uses its bundled runtime directory.');return './runtime/';}
  let url;try{url=new URL(value);}catch{throw new Error('Runtime URL must be an absolute HTTP(S) directory URL.');}
  if(!['http:','https:'].includes(url.protocol)||url.username||url.password||url.search||url.hash)throw new Error('Runtime URL must be an HTTP(S) directory without credentials, query or fragment.');
  if(!url.pathname.endsWith('/'))url.pathname+='/';
  return url.href;
}
/** Build a reviewable HTML illustration. The website build supplies the runtime files. */
export function createSceneExport(document,{runtimeBase,local=false,label=document.name,autoplay=true}={}) {
  const scene=structuredClone(assertDocument(document)),inspection=inspectSceneFeatures(scene),base=runtimeBaseURL(runtimeBase,local);
  const runtimeURL=base+inspection.runtime+'.js';
  const manifest={format:'posecraft-website',version:1,scene:scene.id,runtime:inspection.runtime,features:inspection.features,runtimeURL,runtimeManifestURL:base+'manifest.json',documentEmbedded:true,dependencies:[runtimeURL],notes:local?['Serve this directory over HTTP(S).']:['The runtime URL and its imported chunks must remain available.']};
  const html=`<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHTML(label)}</title>
<style>html,body{margin:0;min-height:100%;background:transparent}#posecraft{width:100%;aspect-ratio:${scene.bounds.width}/${scene.bounds.height};overflow:hidden}#posecraft svg{display:block;width:100%;height:100%}#error{font:14px system-ui;padding:1rem;color:#8b2535}</style></head>
<body><main id="posecraft" aria-label="${escapeHTML(label)}"></main><p id="error" role="alert" hidden></p>${scene.fluid?'<button id="phone-motion" type="button">Enable phone motion</button><span id="motion-status" role="status"></span>':''}
<script id="posecraft-scene" type="application/json">${safeJSON(scene)}</script>
<script type="module">
const reportError=error=>{const notice=document.getElementById('error');notice.hidden=false;notice.textContent='This illustration could not start: '+error.message;};
try {
 const {mountExport}=await import(${safeJSON(runtimeURL)});
 const scene=JSON.parse(document.getElementById('posecraft-scene').textContent);
 const player=await mountExport(document.getElementById('posecraft'),scene,{autoplay:${!!autoplay},label:${safeJSON(String(label))},onError:reportError});
 window.posecraft=player;
 ${scene.fluid?`const motionButton=document.getElementById('phone-motion'),motionStatus=document.getElementById('motion-status');
 const showMotion=(enabled,message)=>{motionButton.dataset.enabled=String(enabled);motionButton.textContent=enabled?'Disable phone motion':'Enable phone motion';if(message!==undefined)motionStatus.textContent=message;};
 document.getElementById('posecraft').addEventListener('posecraft-motion',event=>showMotion(!!event.detail.enabled,event.detail.message));
 motionButton.addEventListener('click',async()=>{try{if(motionButton.dataset.enabled==='true'){player.disableMotion();showMotion(false);}else{showMotion(await player.enableMotion());}}catch(error){showMotion(false,error.message);}});`:''}
 window.addEventListener('pagehide',()=>player.dispose(),{once:true});
} catch(error) { reportError(error); }
</script></body></html>`;
  return {html,manifest};
}

const graphEvents=graph=>{
  if(!graph)return {inputs:[],emitted:new Set()};
  const emitted=new Set(),inputs=new Set();
  const visit=value=>{if(Array.isArray(value))value.forEach(visit);else if(value&&typeof value==='object'){if(value.type==='event'&&typeof value.event==='string')emitted.add(value.event);Object.values(value).forEach(visit);}};
  visit(graph.states);visit(graph.handlers);visit(graph.activities);
  for(const h of graph.handlers||[])inputs.add(h.event);
  for(const e of graph.edges||[])if(e.event)inputs.add(e.event);
  return {inputs:[...inputs],emitted};
};

/**
 * Events and variables a host page can send to a scene. Events the graph only
 * raises internally (for example completion events) are excluded.
 */
export function sceneHostInputs(document){
  const scene=assertDocument(document),graphs=[scene.presentation==='sequence'?null:scene.behaviorGraph,...(scene.actorBehaviors||[]).map(spec=>spec.graph)].filter(Boolean);
  const emitted=new Set(),events=new Set();
  for(const graph of graphs){const found=graphEvents(graph);found.emitted.forEach(e=>emitted.add(e));found.inputs.forEach(e=>events.add(e));}
  return {events:[...events].filter(event=>!emitted.has(event)),variables:{...(scene.presentation==='sequence'?{}:scene.behaviorGraph?.variables)}};
}

const packageProviders=[['contacts','contactSolver'],['motionLayers','motionLayerSolver'],['actorBehaviors','actorBehaviorFactory']];
/**
 * Integration for a website that installs `@posecraft/runtime` and serves the
 * scene JSON itself. Reports what the package cannot play yet instead of
 * silently producing an embed that fails.
 */
export function createRuntimeEmbed(document,{label=document.name,elementId='posecraft-illustration',sceneURL}={}){
  const scene=assertDocument(document),inspection=inspectSceneFeatures(scene),file=`${scene.id}.scene.json`,url=sceneURL||`/illustrations/${file}`;
  const missing=[
    ...scene.actors.filter(actor=>(actor.behavior?.mode||'animated')!=='animated').map(actor=>`${actor.name||actor.id} uses ${actor.behavior.mode} physics.`),
    ...(scene.game?['Game commands need the full player.']:[]),
    ...(scene.ensemble?['The campfire ensemble director is not packaged yet.']:[]),
  ];
  const features=packageProviders.some(([key])=>key==='actorBehaviors'?scene.presentation!=='sequence'&&scene[key]?.length:scene[key]?.length);
  // The graph kernel (roles, commands, gaze, switchable contacts) and locomotion are separate opt-in entries.
  const kernel=kernelNeeded(scene),locomotion=!!scene.locomotion?.length,propGames=!!scene.objectGames?.length,objects=!!scene.objects?.length&&!propGames,fluid=!!scene.fluid,canvas=scene.renderer==='canvas',inputs=sceneHostInputs(scene);
  const imports=[`import { mountIllustration, assertDocument } from '@posecraft/runtime';`];
  if(features)imports.push(`import { illustrationFeatures } from '@posecraft/runtime/features';`);
  if(objects)imports.push(`import { objectFeatures } from '@posecraft/runtime/objects';`);
  if(propGames)imports.push(`import { propGameFeatures } from '@posecraft/runtime/prop-games';`);
  if(fluid)imports.push(`import { fluidFeatures } from '@posecraft/runtime/fluid';`);
  if(kernel)imports.push(`import { kernelFeatures, assertKernelDocument } from '@posecraft/runtime/kernel';`);
  if(locomotion)imports.push(`import { locomotionFeatures } from '@posecraft/runtime/locomotion';`);
  if(canvas)imports.push(`import { mountRenderer } from '@posecraft/runtime/canvas';`);
  const options=[
    ...(features?['...illustrationFeatures']:[]),
    ...(objects?['...objectFeatures']:[]),
    ...(propGames?['...propGameFeatures']:[]),
    ...(fluid?['...fluidFeatures']:[]),
    ...(kernel?['...kernelFeatures']:[]),
    ...(locomotion?['...locomotionFeatures']:[]),
    ...(canvas?['mountRenderer']:[]),
    `label: ${JSON.stringify(String(label))}`,
    'onError: error => console.error(error)',
  ];
  const dispatch=inputs.events.slice(0,3).map(event=>`// player.dispatch(${JSON.stringify(event)});`);
  const code=`${imports.join('\n')}

const response = await fetch(${JSON.stringify(url)});
if (!response.ok) throw new Error(\`Scene request failed: \${response.status}\`);
const scene = assertDocument(await response.json());
${kernel?'assertKernelDocument(scene);\n':''}const player = mountIllustration(document.getElementById(${JSON.stringify(elementId)}), scene, {
  ${options.join(',\n  ')},
});
${dispatch.length?dispatch.join('\n')+'\n':''}// Call player.dispose() when the host element is removed.
`;
  const css=`#${elementId} { width: 100%; aspect-ratio: ${scene.bounds.width} / ${scene.bounds.height}; }
#${elementId} svg, #${elementId} canvas { display: block; width: 100%; height: 100%; }`;
  return {supported:missing.length===0,reasons:missing,file,packageEntries:['@posecraft/runtime',...(features?['@posecraft/runtime/features']:[]),...(objects?['@posecraft/runtime/objects']:[]),...(propGames?['@posecraft/runtime/prop-games']:[]),...(fluid?['@posecraft/runtime/fluid']:[]),...(kernel?['@posecraft/runtime/kernel']:[]),...(locomotion?['@posecraft/runtime/locomotion']:[]),...(canvas?['@posecraft/runtime/canvas']:[])],features:inspection.features,html:`<div id="${elementId}" aria-label="${escapeHTML(label)}"></div>`,css,code,events:inputs.events,variables:inputs.variables};
}
