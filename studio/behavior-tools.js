import {objectCommandError} from '../src/kernel-validation.js';
import {createActionTools} from './action-tools.js';
import {createPlacementTools} from './placement-tools.js';
import {inspectSceneFeatures,createSceneExport,createRuntimeEmbed} from '../src/scene-export.js';
import {behaviorEnsembleEvents} from '../src/behaviors.js';
import {
 actorPickerOptions,
 commonJointsForRef,
 packsForRef,
 syncKernelFeatures,
} from './kernel-features.js';
import {
 createKernelTools,
 defaultTarget,
 renderKernelActionFields,
 renderMatchEditor,
 renderConditionsEditor,
 wireConditionsEditor,
 timerIds,
 wireKernelActionFields,
 wireMatchEditor,
} from './kernel-tools.js';

const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const select=(id,label,values,value)=>`<label class="field">${label}<select id="${id}">${values.map(v=>{const [key,text]=Array.isArray(v)?v:[v,v];return `<option value="${esc(key)}" ${key===value?'selected':''}>${esc(text)}</option>`;}).join('')}</select></label>`;
const input=(id,label,value,type='text',attrs='')=>`<label class="field">${label}<input id="${id}" type="${type}" value="${esc(value)}" ${attrs}></label>`;
const button=(id,label)=>`<button id="${id}" type="button" class="text-button">${label}</button>`;
const parse=v=>v==='true'?true:v==='false'?false:Number.isFinite(+v)&&v.trim()!==''?+v:v;
const fresh=()=>({seed:17,variables:{enabled:true},initial:'idle',states:{idle:{actions:[]}},edges:[],handlers:[]});
const safeId=/^[a-zA-Z][a-zA-Z0-9_-]{0,63}$/;
const eventName=/^[a-zA-Z][a-zA-Z0-9_.-]{0,63}$/;

/** The npm path used by websites such as jelizarovas.com: install @posecraft/runtime and serve the scene JSON. */
function runtimeEmbedHTML(scene){
 const embed=createRuntimeEmbed(scene);
 const supportsState=!scene.ensemble&&!scene.fluid&&!scene.objectGames?.length;
 return `<h3 class="runtime-embed-heading">Embed with @posecraft/runtime</h3>${embed.supported
  ?`<div class="pkg-entries" id="runtime-embed-entries">${embed.packageEntries.map(e=>`<code>${esc(e)}</code>`).join(' ')}</div>`
   +`<p class="note">Install ${embed.packageEntries.map(e=>'<code>'+esc(e)+'</code>').join(' + ')}, serve <code>${esc(embed.file)}</code> with your site, then mount it.${embed.events.length?' Host events: '+embed.events.map(e=>'<code>'+esc(e)+'</code>').join(', ')+'.':''}</p>`
   +(supportsState?`<p class="note" id="runtime-embed-state">Optional semantic saves: add <code>@posecraft/runtime/state</code> (<code>stateFeatures</code>) for <code>controller.snapshot()</code> / <code>restore()</code>.</p>`:'')
   +`<pre class="runtime-embed-code" id="runtime-embed-code" tabindex="0">${esc(embed.code)}</pre><div class="runtime-embed-actions"><button id="runtime-embed-scene" type="button">Download scene JSON</button><button id="runtime-embed-copy" type="button">Copy code</button></div>`
  :`<p class="note" id="runtime-embed-unsupported">The package cannot play this scene yet: ${esc(embed.reasons.join(' '))} Use the website HTML above, which loads the full player.</p>`}`;
}
function downloadSceneJSON(scene){const embed=createRuntimeEmbed(scene),url=URL.createObjectURL(new Blob([JSON.stringify(scene)],{type:'application/json'})),a=document.createElement('a');a.href=url;a.download=embed.file;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
async function copyEmbed(scene){const embed=createRuntimeEmbed(scene),text=`<!-- HTML -->
${embed.html}

/* CSS */
${embed.css}

// JavaScript
${embed.code}`;try{await navigator.clipboard.writeText(text);document.getElementById('runtime-embed-copy').textContent='Copied';}catch{const range=document.createRange();range.selectNodeContents(document.getElementById('runtime-embed-code'));getSelection().removeAllRanges();getSelection().addRange(range);document.getElementById('runtime-embed-copy').textContent='Code selected';}}

const TAB_LABELS={
 states:'States',
 branches:'Branches',
 events:'Events',
 roles:'Roles',
 gaze:'Gaze',
 locomotion:'Walk',
 anchors:'Anchors',
 stats:'Stats',
 actions:'Actions',
 placements:'Placements',
 pointer:'Pointer',
 'page-motion':'Page motion',
 water:'Water',
 live:'Live',
 export:'Export',
};

export function createBehaviorTools({getDocument,getSceneDocument=getDocument,ownerActor=()=>null,commit,getController,getBottleControls=()=>null,play,notify}){
 const actionTools=createActionTools(),placementTools=createPlacementTools();
 let page='states',state='',edgeId='',bindingId='',handlerIndex=0,pageActor='',previewPhase='depart',previewDirection='right',previewProgress=.5;
 let lastTarget=null;
 const doc=()=>getDocument();
 const sceneDoc=()=>getSceneDocument();
 const owner=()=>ownerActor();

 function change(fn){
  const next=structuredClone(doc());
  fn(next);
  syncKernelFeatures(next);
  const keys=['presentation','behaviorGraph','poseBindings','interactions','fluid','hostTransition','gaze','locomotion','anchors','contacts','requiredFeatures'];
  const commands=keys.filter(k=>JSON.stringify(next[k])!==JSON.stringify(doc()[k])).map(k=>next[k]===undefined?{op:'delete',path:[k]}:{op:'set',path:[k],value:next[k]});
  if(commands.length)commit(commands);
 }
 function graph(fn){
  change(d=>{
   d.behaviorGraph??=fresh();
   d.requiredFeatures=[...new Set([...(d.requiredFeatures||[]),'behavior-graphs'])];
   fn(d.behaviorGraph);
   if(Object.keys(d.behaviorGraph.activities||{}).length)d.requiredFeatures=[...new Set([...d.requiredFeatures,'action-variations'])];
  });
 }

 const kernelTools=createKernelTools({
  getDocument:sceneDoc,
  change,
  graph,
  getController,
  play,
  notify,
  rerender:()=>{if(lastTarget)render(lastTarget);},
 });

 function exportWebsite(){try{const result=createSceneExport(doc(),{runtimeBase:new URL('./runtime/',location.href).href}),url=URL.createObjectURL(new Blob([result.html],{type:'text/html'})),a=document.createElement('a');a.href=url;a.download=doc().id+'.html';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);notify('Website illustration exported. Its runtime loads from this site.');}catch(e){notify(e.message);}}

 function render(target){
  lastTarget=target;
  kernelTools.attachController(getController());
  const d=doc(),sd=sceneDoc(),owned=owner(),g=d.behaviorGraph;
  if(page==='water'&&!d.fluid)page='states';
  if(owned&&!['states','branches','events','stats'].includes(page))page='states';
  const $=id=>target.querySelector('#'+id),on=(id,fn)=>{const e=$(id);if(e)e.onchange=ev=>fn(ev.target.value);},click=(id,fn)=>{const e=$(id);if(e)e.onclick=fn;};
  const pages=owned
   ?['states','branches','events','stats']
   :['states','branches','events','roles','gaze','locomotion','anchors','stats','actions','placements','pointer','page-motion',...(d.fluid?['water']:[]),'live','export'];
  target.innerHTML='<div class="inspector-heading">Scene behaviors<small>Events, states and interaction</small></div>'
   +select('behavior-presentation','Playback',[['live','Live illustration'],['sequence','Sequenced scene']],d.presentation||'live')
   +'<p class="note">Live scenes keep responding. Clips supply individual movements; branches decide what happens next. Sequence mode disables the live graph for a directed shot.</p>'
   +'<nav class="prop-tabs">'+pages.map(p=>`<button type="button" data-behavior-page="${p}" class="${p===page?'active':''}">${TAB_LABELS[p]||p}</button>`).join('')+'</nav>'
   +'<div id="behavior-fields"></div><p id="behavior-live" class="note" aria-live="off"></p>';
  on('behavior-presentation',v=>change(d=>d.presentation=v));
  target.querySelectorAll('[data-behavior-page]').forEach(b=>b.onclick=()=>{
   if(page==='page-motion')getController()?.clearHostTransition?.();
   kernelTools.cancelPick();
   page=b.dataset.behaviorPage;
   render(target);
  });
  const fields=$('behavior-fields');

  if(page==='gaze'){kernelTools.renderGaze(fields,sd);return;}
  if(page==='locomotion'){kernelTools.renderLocomotion(fields,sd);return;}
  if(page==='anchors'){kernelTools.renderAnchors(fields,sd);return;}
  if(page==='live'){kernelTools.renderLive(fields);return;}

  if(page==='page-motion'){
   if(!d.actors.some(a=>a.id===pageActor))pageActor=d.hostTransition?.actors[0]?.actor||d.actors[0]?.id;
   const actor=d.actors.find(a=>a.id===pageActor),pack=d.packs[actor?.pack],clips=Object.keys(pack?.clips||{}),binding=d.hostTransition?.actors.find(b=>b.actor===pageActor);
   const choice=(phase,direction)=>binding?.[phase][direction]||clips.find(id=>id===`host-${phase}-${direction}`)||clips[0];
   fields.innerHTML=select('page-motion-actor','Actor',d.actors.map(a=>[a.id,a.name]),pageActor)+'<p class="note">Choose the clips used when the website moves this illustration. Left and right mean its direction across the screen. Edit these clips in the timeline.</p>'+['depart','arrive'].map(phase=>`<fieldset><legend>${phase==='depart'?'Leaving the page':'Arriving on the page'}</legend>${['left','right'].map(direction=>select(`page-motion-${phase}-${direction}`,direction==='left'?'Moving left':'Moving right',clips,choice(phase,direction))).join('')}</fieldset>`).join('')+button(binding?'page-motion-remove':'page-motion-add',binding?'Remove page motion':'Add page motion')+(binding?'<h3>Try page motion</h3>'+select('page-motion-phase','Phase',[['depart','Depart'],['arrive','Arrive']],previewPhase)+select('page-motion-direction','Direction',[['left','Left'],['right','Right']],previewDirection)+input('page-motion-progress','Progress',previewProgress,'range','min="0" max="1" step=".01"')+button('page-motion-preview','Preview pose')+button('page-motion-clear','Clear preview'):'')+'<p class="note">Only keyed channels blend over the current action. The start and end return to the live pose. These bindings are saved with the scene.</p>';
   on('page-motion-actor',value=>{getController()?.clearHostTransition?.();pageActor=value;render(target);});
   if(!binding)click('page-motion-add',()=>{if(!clips.length)return notify('Create a clip for this actor first.');change(d=>{const value={actor:pageActor,depart:{},arrive:{}};for(const phase of ['depart','arrive'])for(const direction of ['left','right'])value[phase][direction]=$(`page-motion-${phase}-${direction}`).value;(d.hostTransition??={actors:[]}).actors.push(value);d.requiredFeatures=[...new Set([...(d.requiredFeatures||[]),'host-transition'])];});});
   else{
    for(const phase of ['depart','arrive'])for(const direction of ['left','right'])on(`page-motion-${phase}-${direction}`,value=>change(d=>d.hostTransition.actors.find(b=>b.actor===pageActor)[phase][direction]=value));
    click('page-motion-remove',()=>{getController()?.clearHostTransition?.();change(d=>{d.hostTransition.actors=d.hostTransition.actors.filter(b=>b.actor!==pageActor);if(!d.hostTransition.actors.length){delete d.hostTransition;d.requiredFeatures=(d.requiredFeatures||[]).filter(feature=>feature!=='host-transition');}});});
    const preview=()=>{const controller=getController();if(typeof controller?.setHostTransition!=='function')return notify('Page-motion preview needs the illustration player. The clips remain editable in the timeline.');controller.setHostTransition({phase:previewPhase,direction:previewDirection==='left'?-1:1,progress:previewProgress});play();};
    on('page-motion-phase',value=>{previewPhase=value;preview();});on('page-motion-direction',value=>{previewDirection=value;preview();});$('page-motion-progress').oninput=event=>{previewProgress=+event.target.value;preview();};click('page-motion-preview',preview);click('page-motion-clear',()=>{getController()?.clearHostTransition?.();play();});
   }
   return;
  }

  if(page==='export'){
   const info=inspectSceneFeatures(d);
   const declared=(d.requiredFeatures||[]).filter(f=>f.startsWith('graph-')||f==='target-interactions');
   fields.innerHTML=`<h3>${info.runtime==='illustration'?'Physics-free illustration':'Full scene player'}</h3><p class="note">${esc(info.features.join(', '))}</p>${declared.length?`<p class="note" id="export-kernel-features">Kernel capabilities: ${declared.map(f=>`<code>${esc(f)}</code>`).join(' ')}</p>`:''}<p class="note">${esc(info.reasons.join(' '))} The HTML contains your scene and loads only its selected runtime from this website. Use the compiler for a self-hosted folder.</p>`+button('behavior-export','Download website HTML')+runtimeEmbedHTML(d);
   click('behavior-export',exportWebsite);
   click('runtime-embed-scene',()=>downloadSceneJSON(d));
   click('runtime-embed-copy',()=>copyEmbed(d));
   return;
  }

  if(page==='water'){
   const f=d.fluid;fields.innerHTML='<h3>Contained water</h3>'+input('fluid-fill','Water fill',f.fill,'number','min=".1" max=".65" step=".01"')+input('fluid-damping','Slosh damping',f.damping,'number','min=".1" max="3" step=".05"')+input('fluid-wind','Wind strength / direction',f.wind,'number','min="-2" max="2" step=".05"')+input('fluid-mass','Ship mass',f.ship.mass,'number','min=".1" max="10" step=".1"')+input('fluid-scale','Ship size',f.ship.scale,'number','min=".35" max="1" step=".05"')+button('fluid-nudge','Swirl water')+button('fluid-phone','Enable phone motion')+'<p class="note">Drag the bottle with one finger to let it hang. Two fingers hold its rotation. Shift-drag gives a second grip with a mouse. Water and ship continue moving after release. Arrow keys nudge a focused bottle.</p><p class="note">These settings are saved with the scene and included in website exports. This is a bounded 2D slosh and buoyancy model.</p>';
   for(const key of ['fill','damping','wind'])on('fluid-'+key,v=>change(d=>d.fluid[key]=+v));for(const key of ['mass','scale'])on('fluid-'+key,v=>change(d=>d.fluid.ship[key]=+v));click('fluid-nudge',()=>{const c=getController();if(!c)return notify('The scene is still preparing.');c.fluidInput({type:'nudge',ax:1100,ay:-350});play();});click('fluid-phone',async()=>{const controls=getBottleControls();if(controls?.motionEnabled){controls.disableMotion();$('fluid-phone').textContent='Enable phone motion';}else{play();if(await controls?.enableMotion())$('fluid-phone').textContent='Motion off';}});return;
  }

  if(page!=='pointer'&&!g){fields.innerHTML=button('behavior-enable','Add behavior graph');click('behavior-enable',()=>graph(()=>{}));return;}
  if(page==='roles'){kernelTools.renderRoles(fields,sd,g);return;}

  const actors=actorPickerOptions(sd,{owner:owned,includeTrigger:true,includeRoles:!owned});
  const names=g?Object.keys(g.states):[];

  function actions(container,items,mutate,allowPerform=true){
   // A character graph performs the scene recipes that animate its own character.
   // Adding the first one declares graph-commands (see syncKernelFeatures).
   const recipes=owned?Object.keys(sd.behaviorGraph?.activities||{}).filter(k=>sd.behaviorGraph.activities[k].actor===owned):Object.keys(g.activities||{});
   const performers=Object.values(sd.behaviorGraph?.activities||{}).map(r=>r?.actor).filter(v=>v&&(!owned||v===owned));
   const roles=sd.behaviorGraph?.roles||{};
   const roleNames=Object.keys(roles);
   const hasGaze=(sd.gaze?.length||0)>0&&(!owned||sd.gaze.some(e=>e.actor===owned));
   const hasLoco=(sd.locomotion?.length||0)>0&&(!owned||sd.locomotion.some(e=>e.actor===owned));
   const hasGraphContacts=(sd.contacts||[]).some(c=>c.gate==='graph');
   const hasScopes=(sd.actorBehaviors?.length||0)>0;

   const inputSpecs=a=>{
    const packs=packsForRef(sd,a.actor,owned);
    if(packs.length===1)return packs[0].inputs||{};
    if(packs.length>1){
     const common={};
     for(const [k,spec] of Object.entries(packs[0].inputs||{}))if(packs.every(p=>p.inputs?.[k]?.type===spec.type))common[k]=spec;
     return common;
    }
    return Object.assign({},...sd.actors.map(v=>sd.packs[v.pack].inputs));
   };
   const valueField=(id,label,value,spec)=>spec?.options?select(id,label,spec.options,value):spec?.type==='boolean'?select(id,label,['true','false'],String(value)):input(id,label,value,spec?.type==='number'?'number':'text');
   const actionLabel=type=>({
    perform:'Perform action',
    add:'Change stat',
    set:'Set variable',
    input:'Set character input',
    event:'Send event',
    emitter:'Change emission',
    ensemble:'Character response',
    object:'Shared object command',
    role:'Assign role',
    reserve:'Reserve roles',
    release:'Release reservation',
    broadcast:'Broadcast to actors',
    lookAt:'Look at target',
    moveTo:'Move to target',
    cancelMotion:'Cancel motion',
    cancelActivity:'Cancel activity',
    contact:'Switch contact',
    say:'Say speech',
    timer:'Start timer',
    cancelTimer:'Cancel timer',
   }[type]||type);
   const types=[
    'event',
    ...(allowPerform&&recipes.length?['perform']:[]),
    ...(Object.values(g.variables).some(v=>typeof v==='number')?['add']:[]),
    ...(Object.keys(g.variables).length?['set']:[]),
    ...(d.actors.some(a=>Object.keys(d.packs[a.pack].inputs).length)?['input']:[]),
    ...(sd.emitters?.length?['emitter']:[]),
    ...(sd.ensemble?['ensemble']:[]),
    ...(sd.objects?.length?['object']:[]),
    ...(!owned&&roleNames.length?['role','reserve','release']:[]),
    ...(hasScopes?['broadcast']:[]),
    ...(hasGaze?['lookAt']:[]),
    ...(hasLoco?['moveTo','cancelMotion']:[]),
    ...(performers.length?['cancelActivity']:[]),
    ...(hasGraphContacts?['contact']:[]),
    'say',
    'timer',
    ...(timerIds(g).length?['cancelTimer']:[]),
   ];

   const objectActorChoices=actorPickerOptions(sd,{includeTrigger:true,includeRoles:true});
   const objectJoints=c=>commonJointsForRef(sd,c.actor,owned);
   const objectDefault=(type,objectId)=>{
    const prop=sd.objects.find(o=>o.id===objectId)||sd.objects[0];
    const actor=sd.actors.find(a=>a.id===prop.owner?.actor)||sd.actors[0];
    const joints=sd.packs[actor?.pack]?.joints||[];
    const joint=joints.find(j=>j.id===prop.owner?.joint)||joints.find(j=>/wrist|hand/i.test(j.id))||joints[0];
    if(!prop.mass||!actor)type='enable';
    return {type,object:prop.id,...(['attach','transfer'].includes(type)?{actor:actor.id,joint:joint.id,maxDistance:(prop.radius||12)+6,offsetX:0,offsetY:0}:{}),...(type==='transfer'?{from:prop.owner?.actor||actor.id}:{}),...(['release','impulse'].includes(type)?{vx:0,vy:0}:{}),...(type==='place'?{x:prop.x,y:prop.y}:{}),...(type==='enable'?{enabled:true}:{})};
   };
   const objectFields=(a,i)=>{
    const c=a.command,prop=sd.objects.find(o=>o.id===c.object);
    const num=(key,label,value)=>input('object-action-'+key+'-'+i,label,value,'number','required min="'+(key==='maxDistance'?0:-2000)+'" max="2000" step="any"');
    const joints=objectJoints(c);
    return input('action-id-'+i,'Command ID (optional)',a.id||'','text','placeholder="Optional ID"')
     +select('object-action-object-'+i,'Shared object',sd.objects.map(o=>[o.id,o.name]),c.object)
     +select('object-action-type-'+i,'Command',prop.mass?['attach','transfer','release','impulse','place','enable']:['enable'],c.type)
     +(['attach','transfer'].includes(c.type)
      ?(c.type==='transfer'?select('object-action-from-'+i,'Required current owner',objectActorChoices,c.from):'')
       +select('object-action-actor-'+i,'Receiving actor',objectActorChoices,c.actor)
       +select('object-action-joint-'+i,'Grip joint',joints.map(j=>j.id),c.joint)
       +num('maxDistance','Maximum contact distance',c.maxDistance??(prop.radius||12)+6)
       +num('offsetX','Grip offset X',c.offsetX||0)
       +num('offsetY','Grip offset Y',c.offsetY||0)
      :c.type==='enable'
       ?select('object-action-enabled-'+i,'Enabled',['true','false'],String(c.enabled))
       :select('object-action-actor-'+i,'Required owner (optional)',[['','No owner check'],...objectActorChoices],c.actor||'')
        +(c.type==='place'?num('x','Scene X',c.x)+num('y','Scene Y',c.y):num('vx','Horizontal speed / impulse',c.vx||0)+num('vy','Vertical speed / impulse',c.vy||0)))
     +'<p class="note">Transfers require the named owner and hand contact. Static objects only support enable/disable.</p>';
   };

   const kernelTypes=['role','reserve','release','broadcast','lookAt','moveTo','cancelMotion','cancelActivity','contact','say','timer','cancelTimer'];
   container.innerHTML=kernelTools.renderPickBanner()
    +items.map((a,i)=>`<fieldset data-action="${i}"><legend>${i+1}. ${esc(actionLabel(a.type))}</legend>`
     +select('action-type-'+i,'Action',types.map(t=>[t,actionLabel(t)]),a.type)
     +(kernelTypes.includes(a.type)
      ?renderKernelActionFields(sd,g,a,i,{owner:owned})
      :a.type==='object'
       ?objectFields(a,i)
       :a.type==='perform'
        ?input('action-id-'+i,'Command ID (optional)',a.id||'','text','placeholder="Optional ID"')+select('action-activity-'+i,'Recipe',recipes,a.activity)
        :['set','add'].includes(a.type)
         ?select('action-variable-'+i,a.type==='add'?'Stat':'Variable',Object.keys(g.variables).filter(k=>a.type!=='add'||typeof g.variables[k]==='number'),a.variable)+input('action-value-'+i,a.type==='add'?'Change (+ or −)':'Value',a.value,a.type==='add'?'number':'text','step="any"')
         :a.type==='input'
          ?select('action-actor-'+i,'Actor',actors,a.actor)+select('action-input-'+i,'Input',Object.keys(inputSpecs(a)),a.input)+valueField('action-value-'+i,'Value',a.value,inputSpecs(a)[a.input])
          :a.type==='emitter'
           ?select('action-emitter-'+i,'Effect',(sd.emitters||[]).map(e=>[e.id,e.name]),a.emitter)+select('action-enabled-'+i,'Emission',['true','false'],String(a.enabled))
           :select('action-actor-'+i,'Actor',[['','None'],...actors],a.actor||'')+(a.type==='ensemble'?select('action-event-'+i,'Response',behaviorEnsembleEvents,a.event):input('action-event-'+i,'Event',a.event)))
     +button('action-remove-'+i,'Remove action')+'</fieldset>').join('')
    +select('action-add-type','New action',types.map(t=>[t,actionLabel(t)]),'event')
    +button('action-add','Add action');

   kernelTools.wirePickBanner(container);

   const defaultAction=type=>{
    if(type==='object')return {type,command:objectDefault('enable',sd.objects[0].id)};
    if(type==='perform')return {type,activity:recipes[0]};
    if(type==='add')return {type,variable:Object.keys(g.variables).find(k=>typeof g.variables[k]==='number'),value:1};
    if(type==='set'){const variable=Object.keys(g.variables)[0];return {type,variable,value:g.variables[variable]};}
    if(type==='input'){const actor=d.actors.find(a=>Object.keys(d.packs[a.pack].inputs||{}).length),inp=Object.keys(d.packs[actor.pack].inputs)[0];return {type,actor:actor.id,input:inp,value:d.packs[actor.pack].inputs[inp].default};}
    if(type==='emitter')return {type,emitter:sd.emitters?.[0]?.id,enabled:true};
    if(type==='role'){const r=roleNames[0],c=roles[r]?.candidates;return {type,role:r,actor:c?.[0]||sd.actors[0]?.id||null};}
    if(type==='reserve'){let n=1;while(items.some(x=>x.id==='reserve-'+n))n++;return {type,id:'reserve-'+n,roles:[roleNames[0]]};}
    if(type==='release')return {type};
    if(type==='broadcast')return {type,event:'scene-event',target:'all'};
    if(type==='timer'){let n=1;while(timerIds(g).includes('timer-'+n))n++;return {type,id:'timer-'+n,event:'timer-done',after:{min:1,max:1}};}
    if(type==='cancelTimer')return {type,id:timerIds(g)[0]};
    if(type==='lookAt'){const a=owned||sd.gaze[0].actor;return {type,actor:a,target:defaultTarget(sd,'point')};}
    if(type==='moveTo'){const a=owned||sd.locomotion[0].actor;return {type,actor:a,target:defaultTarget(sd,'point')};}
    if(type==='cancelMotion'){const a=owned||sd.locomotion[0].actor;return {type,actor:a};}
    if(type==='cancelActivity')return {type,actor:owned?'$actor':performers[0]};
    if(type==='contact'){const c=sd.contacts.find(x=>x.gate==='graph');return {type,contact:c.id,enabled:true};}
    if(type==='say'){let n=1;while(items.some(x=>x.id==='say-'+n))n++;return {type,id:'say-'+n,actor:owned||sd.actors[0].id,text:'Hello.'};}
    return {type,event:type==='ensemble'?'conversation':'scene-event'};
   };

   items.forEach((a,i)=>{
    if(a.type!=='object')return;
    for(const key of ['object','type','actor','joint','from','enabled','x','y','vx','vy','offsetX','offsetY','maxDistance']){
     on('object-action-'+key+'-'+i,v=>{
      const el=$('object-action-'+key+'-'+i),numeric=['x','y','vx','vy','offsetX','offsetY','maxDistance'].includes(key);
      if(numeric&&(v.trim()===''||!Number.isFinite(Number(v))||!el.reportValidity()))return notify('Enter a number in the shown range.');
      let command=structuredClone(a.command);
      if(key==='type')command=objectDefault(v,command.object);
      else if(key==='object')command=objectDefault(command.type,v);
      else if(key==='actor'){
       if(v){
        command.actor=v;
        if(['attach','transfer'].includes(command.type)){
         const js=objectJoints(command);
         command.joint=js.find(j=>/wrist|hand/i.test(j.id))?.id||js[0]?.id;
        }
       }else delete command.actor;
      }else command[key]=numeric?Number(v):key==='enabled'?v==='true':v;
      const nextAction={type:'object',...(a.id?{id:a.id}:{}),command};
      const err=objectCommandError(sd,nextAction,{roles:sd.behaviorGraph?.roles,owner:owned});
      if(err)return notify(err);
      mutate(list=>list[i]=nextAction);
     });
    }
   });

   items.forEach((a,i)=>{
    on('action-type-'+i,v=>mutate(list=>list[i]=defaultAction(v)));
    wireKernelActionFields(container,sd,g,a,i,mutate,{owner:owned,startPick:kernelTools.startPick,notify});
    for(const key of ['variable','actor','input','value','emitter','enabled','event','activity']){
     if(kernelTypes.includes(a.type)&&!['actor','event'].includes(key))continue;
     if(a.type==='role'&&key==='actor')continue;
     on('action-'+key+'-'+i,v=>mutate(list=>{
      if(key==='actor'&&!v)delete list[i][key];
      else list[i][key]=key==='value'||key==='enabled'?parse(v):v;
      if(key==='variable')list[i].value=list[i].type==='add'?1:g.variables[v];
      if(list[i].type==='input'){
       if(key==='actor'){list[i].input=Object.keys(inputSpecs(list[i]))[0];list[i].value=inputSpecs(list[i])[list[i].input].default;}
       if(key==='input')list[i].value=inputSpecs(list[i])[v].default;
       if(key==='value'&&inputSpecs(list[i])[list[i].input]?.type==='string')list[i].value=v;
      }
     }));
    }
    click('action-remove-'+i,()=>mutate(list=>list.splice(i,1)));
   });
   click('action-add',()=>{if(items.length>=16)return notify('Keep at most 16 effects here.');mutate(list=>list.push(defaultAction($('action-add-type').value)));});
  }

  if(page==='placements'){placementTools({fields,d,change,notify,rerender:()=>render(target)});return;}
  if(page==='stats'||page==='actions'){actionTools({page,fields,target,d,g,graph,notify,actions:(container,items,mutate)=>actions(container,items,mutate,false),rerender:()=>render(target)});return;}

  if(page==='states'){
   if(!names.includes(state))state=g.initial;
   fields.innerHTML=select('behavior-initial','Start in',names,g.initial)+input('behavior-seed','Random seed',g.seed,'number','min="0" max="4294967295"')+select('behavior-state','Edit state',names,state)+input('behavior-new-state','New state name','')+button('behavior-add-state','Add state')+button('behavior-remove-state','Remove selected state')+'<h3>On entering this state</h3><div id="behavior-actions"></div>';
   on('behavior-initial',v=>graph(g=>g.initial=v));
   on('behavior-seed',v=>graph(g=>g.seed=+v));
   on('behavior-state',v=>{state=v;render(target);});
   click('behavior-add-state',()=>{const name=$('behavior-new-state').value.trim();if(!/^[a-zA-Z][\w-]{0,63}$/.test(name)||g.states[name])return notify('Use a unique state name, starting with a letter.');state=name;graph(g=>g.states[name]={actions:[]});});
   click('behavior-remove-state',()=>{if(names.length<2)return notify('Keep at least one state.');graph(g=>{delete g.states[state];g.edges=g.edges.filter(e=>e.from!==state&&e.to!==state);if(g.initial===state)g.initial=Object.keys(g.states)[0];});});
   actions($('behavior-actions'),g.states[state].actions,fn=>graph(g=>fn(g.states[state].actions)));
  }else if(page==='branches'){
   let edge=g.edges.find(e=>e.id===edgeId)||g.edges[0];edgeId=edge?.id||'';
   const roles=!owned?g.roles||{}:{};
   const roleNames=Object.keys(roles);
   const condOptions=[
    ['','Always'],
    ...Object.keys(g.variables).map(k=>[k,k]),
    ...roleNames.map(r=>['$role:'+r,'Role · '+r]),
   ];
   const condValue=edge?.when?.role!==undefined?'$role:'+edge.when.role:edge?.when?.variable||'';
   const roleCondition=edge?.when?.role!==undefined;
   const roleValueOptions=actorPickerOptions(sd,{includeNone:true,noneLabel:'Unbound (null)',includeTrigger:true,includeRoles:true});
   fields.innerHTML=select('behavior-edge','Branch',g.edges.map(e=>[e.id,e.from+' → '+e.to+(e.event?' ('+e.event+')':'')]),edgeId)
    +button('behavior-add-edge','Add branch')
    +(edge
     ?select('edge-from','From',['*',...names],edge.from)
      +select('edge-to','To',names,edge.to)
      +select('edge-trigger','Trigger',['event','delay'],edge.after?'delay':'event')
      +(edge.after
       ?input('edge-min','Earliest, seconds',edge.after.min,'number','min="0" step=".1"')+input('edge-max','Latest, seconds',edge.after.max,'number','min="0" step=".1"')
       :input('edge-event','Event name',edge.event)+renderMatchEditor(sd,'edge-match',edge.match))
      +input('edge-weight','Choice weight',edge.weight,'number','min=".01" max="1000" step=".1"')
      +select('edge-condition','Only if variable or role',condOptions,condValue)
      +(edge.when
       ?(roleCondition
        ?select('edge-op','Comparison',['eq','neq'],edge.when.op)+select('edge-value','Holder',roleValueOptions,edge.when.value===null?'':edge.when.value)
        :select('edge-op','Comparison',['eq','neq',...(typeof g.variables[edge.when.variable]==='number'?['gt','gte','lt','lte']:[])],edge.when.op)+input('edge-value','Value',edge.when.value))
       :'')
      +button('behavior-remove-edge','Remove branch')
     :'')
    +'<p class="note">Delays are sampled on state entry. Weights choose among eligible branches. * means any state.</p>';
   const patch=fn=>graph(g=>fn(g.edges.find(e=>e.id===edgeId)));
   on('behavior-edge',v=>{edgeId=v;render(target);});
   click('behavior-add-edge',()=>{edgeId='branch-'+Date.now().toString(36);graph(g=>g.edges.push({id:edgeId,from:g.initial,to:g.initial,event:'scene-event',weight:1}));});
   if(edge){
    for(const key of ['from','to','event','weight'])on('edge-'+key,v=>patch(e=>e[key]=key==='weight'?+v:v));
    on('edge-trigger',v=>patch(e=>{delete e.event;delete e.after;delete e.match;if(v==='delay')e.after={min:2,max:5};else e.event='scene-event';}));
    on('edge-min',v=>patch(e=>{e.after.min=+v;e.after.max=Math.max(+v,e.after.max);}));
    on('edge-max',v=>patch(e=>{e.after.max=+v;e.after.min=Math.min(+v,e.after.min);}));
    if(!edge.after)wireMatchEditor(fields,'edge-match',edge.match,next=>patch(e=>{if(next)e.match=next;else delete e.match;}),notify);
    on('edge-condition',v=>patch(e=>{
     if(!v){delete e.when;return;}
     if(v.startsWith('$role:')){e.when={role:v.slice(6),op:'eq',value:null};return;}
     e.when={variable:v,op:'eq',value:g.variables[v]};
    }));
    on('edge-op',v=>patch(e=>{e.when.op=v;}));
    on('edge-value',v=>patch(e=>{
     if(e.when.role!==undefined)e.when.value=v===''?null:v;
     else e.when.value=parse(v);
    }));
    click('behavior-remove-edge',()=>graph(g=>g.edges=g.edges.filter(e=>e.id!==edgeId)));
   }
  }else if(page==='events'){
   const handlers=g.handlers||[];
   handlerIndex=Math.min(handlerIndex,Math.max(0,handlers.length-1));
   const cur=handlers[handlerIndex];
   const handlerKey=(event,match,when)=>event+JSON.stringify([match??0,when??0]);
   const handlerLabel=h=>{
    const parts=h.match?[h.match.actor,h.match.id?'#'+h.match.id:'',h.match.contact?'@'+h.match.contact:''].filter(Boolean):[],conds=[].concat(h.when??[]).map(c=>(c.role!==undefined?'role '+c.role:c.variable)+' '+c.op+' '+c.value);
    return h.event+(parts.length?` [${parts.join(', ')}]`:'')+(conds.length?` if ${conds.join(' & ')}`:'');
   };
   fields.innerHTML='<h3>Initial variables</h3>'
    +Object.entries(g.variables).map(([name,value],i)=>input('variable-'+i,name,value)).join('')
    +input('variable-name','New variable','')
    +select('variable-type','Type',['boolean','number'],'boolean')
    +button('variable-add','Add variable')
    +'<h3>Events in any state</h3>'
    +select('behavior-handler','Handler',handlers.map((h,i)=>[String(i),handlerLabel(h)]),String(handlerIndex))
    +(cur?input('handler-name','Event name',cur.event)+renderMatchEditor(sd,'handler-match',cur.match)+renderConditionsEditor(sd,g,'handler-when',cur.when,{owner:owner()}):'')
    +input('handler-new-name','New event name','scene-event')
    +input('handler-new-match-id','New handler match ID (optional)','','text','placeholder="Optional command ID"')
    +button('handler-add','Add event handler')
    +(cur?button('handler-remove','Remove handler')+'<div id="handler-actions"></div>':'')
    +'<h3>Try an event</h3>'
    +input('behavior-test-event','Event','extinguish-fire')
    +select('behavior-test-actor','Actor',[['','None'],...sd.actors.map(a=>[a.id,a.name])],'')
    +input('behavior-test-id','Payload ID (optional)','','text','placeholder="Optional command/speech ID"')
    +button('behavior-test','Send event');
   Object.keys(g.variables).forEach((name,i)=>on('variable-'+i,v=>{const value=parse(v);if(typeof value!==typeof g.variables[name])return notify('Keep the variable’s existing type.');graph(g=>g.variables[name]=value);}));
   click('variable-add',()=>{const name=$('variable-name').value.trim();if(!/^[a-zA-Z][\w-]{0,63}$/.test(name)||name in g.variables)return notify('Use a unique variable name.');graph(g=>g.variables[name]=$('variable-type').value==='boolean'?false:0);});
   on('behavior-handler',v=>{handlerIndex=+v;render(target);});
   on('handler-name',v=>{
    const nextEvent=v.trim();
    if(!eventName.test(nextEvent))return notify('Enter a valid event name.');
    const key=handlerKey(nextEvent,cur.match,cur.when);
    if(handlers.some((h,idx)=>idx!==handlerIndex&&handlerKey(h.event,h.match,h.when)===key))return notify('Another handler already matches that event, filter and conditions.');
    graph(g=>{g.handlers[handlerIndex].event=nextEvent;});
   });
   if(cur){
    wireMatchEditor(fields,'handler-match',cur.match,next=>{
     const key=handlerKey(cur.event,next,cur.when);
     if(handlers.some((h,idx)=>idx!==handlerIndex&&handlerKey(h.event,h.match,h.when)===key))return notify('Another handler already matches that event, filter and conditions.');
     graph(g=>{if(next)g.handlers[handlerIndex].match=next;else delete g.handlers[handlerIndex].match;});
    },notify);
    wireConditionsEditor(fields,g,'handler-when',cur.when,next=>{
     const key=handlerKey(cur.event,cur.match,next);
     if(handlers.some((h,idx)=>idx!==handlerIndex&&handlerKey(h.event,h.match,h.when)===key))return notify('Another handler already matches that event, filter and conditions.');
     graph(g=>{if(next)g.handlers[handlerIndex].when=next;else delete g.handlers[handlerIndex].when;});
    },notify);
   }
   click('handler-add',()=>{
    const event=$('handler-new-name').value.trim();
    const matchId=($('handler-new-match-id')?.value||'').trim();
    if(!event||!eventName.test(event))return notify('Enter a valid event name.');
    if(matchId&&!safeId.test(matchId))return notify('Match ID must start with a letter and use letters, digits, _ or -.');
    const match=matchId?{id:matchId}:undefined,taken=when=>handlers.some(h=>handlerKey(h.event,h.match,h.when)===handlerKey(event,match,when));
    // A second handler for the same event and filter starts with a condition (the first variable, else the first
    // scene role) so it differs; the author then edits the condition in the handler's "Only when" list.
    let when;if(taken(undefined)){const variable=Object.keys(g.variables||{})[0],role=owner()?undefined:Object.keys(sd.behaviorGraph?.roles||{})[0];when=variable!==undefined?{variable,op:'eq',value:g.variables[variable]}:role!==undefined?{role,op:'eq',value:null}:undefined;
     if(!when||taken(when))return notify('This event already has a handler with that filter; supply a Match ID or edit the existing handler conditions.');}
    handlerIndex=handlers.length;
    graph(g=>(g.handlers??=[]).push({event,...(match?{match}:{}),...(when?{when}:{}),actions:[]}));
    if(when)notify('Added a second handler with a condition; edit "Only when" so it describes this case.');
   });
   click('handler-remove',()=>graph(g=>g.handlers.splice(handlerIndex,1)));
   if(cur)actions($('handler-actions'),cur.actions,fn=>graph(g=>fn(g.handlers[handlerIndex].actions)));
   click('behavior-test',()=>{
    try{
     const c=getController();
     if(!c)return notify('Scene runtime is still preparing…');
     const payload={};
     if($('behavior-test-actor').value)payload.actor=$('behavior-test-actor').value;
     const tid=($('behavior-test-id')?.value||'').trim();
     if(tid)payload.id=tid;
     c.dispatch($('behavior-test-event').value,payload);
     play();
    }catch(e){notify(e.message);}
   });
  }else if(page==='pointer'){
   const bindings=d.interactions||[],b=bindings.find(b=>b.id===bindingId)||bindings[0];
   bindingId=b?.id||'';
   const targetKind=!b?'actor':b.prop!==undefined?'prop':b.object!==undefined?'object':'actor';
   const a=targetKind==='actor'?d.actors.find(a=>a.id===b?.actor):null,pack=a?d.packs[a.pack]:null;
   const bindingLabel=item=>item.prop!==undefined?`Prop · ${item.prop} · click`:item.object!==undefined?`Object · ${item.object} · click`:`${item.actor} · ${item.gesture} · ${item.joint||'whole actor'}`;
   const kindOpts=[['actor','Character'],...(d.props?.length?[['prop','Prop (click)']]:[]),...(d.objects?.length?[['object','Shared object (click)']]:[])];
   fields.innerHTML=select('pointer-binding','Binding',bindings.map(item=>[item.id,bindingLabel(item)]),bindingId)
    +button('pointer-add','Add interaction')
    +(b
     ?select('pointer-target-kind','Target type',kindOpts,targetKind)
      +(targetKind==='prop'
       ?select('pointer-prop','Prop',d.props.map(p=>[p.id,p.name]),b.prop)
        +input('pointer-event','Send event on click',b.event)
        +input('pointer-cooldown','Repeat delay (seconds)',b.cooldown??.8,'number','min="0" max="10" step=".05"')
        +'<p class="note">Prop clicks fire on the frontmost visible hit and dispatch <code>{ prop, x, y }</code> in scene coordinates.</p>'
       :targetKind==='object'
        ?select('pointer-object','Shared object',d.objects.map(o=>[o.id,o.name]),b.object)
         +input('pointer-event','Send event on click',b.event)
         +input('pointer-cooldown','Repeat delay (seconds)',b.cooldown??.8,'number','min="0" max="10" step=".05"')
         +'<p class="note">Shared object clicks fire on the frontmost visible hit and dispatch <code>{ object, x, y }</code> in scene coordinates.</p>'
        :select('pointer-actor','Actor',d.actors.map(a=>[a.id,a.name]),b.actor)
         +select('pointer-joint','Body part',[['','Whole actor'],...pack.joints.map(j=>j.id)],b.joint||'')
         +select('pointer-gesture','Gesture',['click','drag','hover-fast'],b.gesture)
         +select('pointer-response','Response',b.gesture==='drag'?['event','carry','resist']:['event'],b.response)
         +input('pointer-event','Send event on release / gesture',b.event)
         +input('pointer-resistance','Resistance',b.resistance,'number','min="0" max="1" step=".05"')
         +input('pointer-cooldown','Repeat delay (seconds)',b.cooldown??.8,'number','min="0" max="10" step=".05"')
         +(b.gesture==='hover-fast'?input('pointer-threshold','Speed threshold',b.threshold||450,'number','min="50" max="5000"')+input('pointer-radius','Nearby radius (0 = artwork only)',b.radius||0,'number','min="0" max="1000"')+select('pointer-direction','Movement direction',[['','Any'],['left','Left'],['right','Right']],b.direction||''):''))
      +button('pointer-remove','Remove interaction')
     :'')
    +'<p class="note">Carry follows the pointer. Resist bends a limb or tugs the head and settles on release. Use an event handler to choose the character’s response. Test gestures on the stage while in Scene mode.</p>';
   const patch=fn=>change(d=>fn(d.interactions.find(item=>item.id===bindingId)));
   on('pointer-binding',v=>{bindingId=v;render(target);});
   click('pointer-add',()=>{
    bindingId='pointer-'+Date.now().toString(36);
    change(d=>{
     (d.interactions??=[]).push({id:bindingId,actor:d.actors[0].id,gesture:'click',response:'event',event:'scene-event',resistance:.7});
     d.requiredFeatures=[...new Set([...(d.requiredFeatures||[]),'pointer-interactions'])];
    });
   });
   if(b){
    on('pointer-target-kind',v=>change(d=>{
     const idx=d.interactions.findIndex(item=>item.id===bindingId);
     if(idx<0)return;
     const ev=safeId.test(b.event)?b.event:'scene-event';
     const cool=b.cooldown!==undefined?{cooldown:b.cooldown}:{};
     if(v==='prop')d.interactions[idx]={id:b.id,prop:d.props[0].id,gesture:'click',response:'event',event:ev,...cool};
     else if(v==='object')d.interactions[idx]={id:b.id,object:d.objects[0].id,gesture:'click',response:'event',event:ev,...cool};
     else d.interactions[idx]={id:b.id,actor:d.actors[0].id,gesture:'click',response:'event',event:ev,resistance:.7,...cool};
    }));
    if(targetKind==='prop'){
     on('pointer-prop',v=>patch(item=>{item.prop=v;}));
     on('pointer-event',v=>{if(!safeId.test(v.trim()))return notify('Event name must start with a letter and use letters, digits, _ or -.');patch(item=>{item.event=v.trim();});});
     on('pointer-cooldown',v=>patch(item=>{item.cooldown=+v;}));
    }else if(targetKind==='object'){
     on('pointer-object',v=>patch(item=>{item.object=v;}));
     on('pointer-event',v=>{if(!safeId.test(v.trim()))return notify('Event name must start with a letter and use letters, digits, _ or -.');patch(item=>{item.event=v.trim();});});
     on('pointer-cooldown',v=>patch(item=>{item.cooldown=+v;}));
    }else{
     on('pointer-actor',v=>patch(item=>{item.actor=v;delete item.joint;delete item.part;delete item.radius;item.response='event';}));
     on('pointer-joint',v=>patch(item=>{if(v)item.joint=v;else{delete item.joint;delete item.radius;item.response='event';}delete item.part;}));
     on('pointer-gesture',v=>patch(item=>{item.gesture=v;if(v!=='hover-fast'){delete item.radius;delete item.direction;}if(v!=='drag')item.response='event';}));
     on('pointer-response',v=>patch(item=>{item.response=v;if(v!=='event'&&!item.joint)item.joint=pack.joints.find(j=>j.id==='head')?.id||pack.joints[0].id;}));
     on('pointer-radius',v=>patch(item=>{if(+v>0){item.joint??=pack.joints[0].id;item.radius=+v;}else delete item.radius;}));
     on('pointer-direction',v=>patch(item=>{if(v)item.direction=v;else delete item.direction;}));
     for(const key of ['event','resistance','threshold','cooldown'])on('pointer-'+key,v=>patch(item=>item[key]=key==='event'?v:+v));
    }
    click('pointer-remove',()=>change(d=>{d.interactions=d.interactions.filter(item=>item.id!==bindingId);}));
   }
  }
 }

 function update(frame,svg,active=false){
  kernelTools.attachController(getController());
  const el=document.getElementById('behavior-live');
  if(el&&frame?.behavior){
   const rolesText=frame.behavior.roles&&Object.keys(frame.behavior.roles).length
    ?' · roles: '+Object.entries(frame.behavior.roles).map(([k,v])=>k+'='+(v||'—')).join(', ')
    :'';
   el.textContent='Now: '+frame.behavior.state+' · '+Object.entries(frame.behavior.variables).map(([k,v])=>k+'='+(typeof v==='number'?Math.round(v*100)/100:v)).join(' · ')+Object.entries(frame.behavior.actions||{}).map(([actor,a])=>' · '+actor+': '+a.activity+' / '+a.variant+' '+Math.round((a.progress||0)*100)+'%'+(a.active?'':' · done')).join('')+rolesText;
  }
  if(active&&page==='live')kernelTools.updateLivePanel(frame);
  if(svg)kernelTools.updateGuides(frame,svg,active?page:null);
 }

 return {
  render,
  update,
  exportWebsite,
  attachController:kernelTools.attachController,
  handlePointerDown:kernelTools.handlePointerDown,
  handlePointerMove:kernelTools.handlePointerMove,
  handlePointerUp:kernelTools.handlePointerUp,
  isCapturingPointer:kernelTools.isCapturingPointer,
 };
}
