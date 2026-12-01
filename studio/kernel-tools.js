import {resolveTarget,rootJoint} from '../src/scene-targets.js';
import {PROFILE} from '../src/profile-band.js';
import {spatialKinematics} from '../src/spatial.js';
import {forwardKinematics} from '../src/index.js';
import {
 actorGraphVariables,
 actorPickerOptions,
 commonJointsForRef,
 graphActionLists,
 reserveIds,
 roleRef,
} from './kernel-features.js';

/** Whether a `$role.<name>` reference could resolve to this actor (no candidates means any actor). */
const roleMayHold=(doc,ref,actor)=>{if(typeof ref!=='string'||!ref.startsWith('$role.'))return false;const role=doc.behaviorGraph?.roles?.[ref.slice(6)];return !!role&&(!role.candidates?.length||role.candidates.includes(actor));};
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const safeId=/^[a-zA-Z][a-zA-Z0-9_-]{0,63}$/;
const eventName=/^[a-zA-Z][a-zA-Z0-9_.-]{0,63}$/;
const plainText=v=>typeof v==='string'&&v.length>0&&v.length<=280&&!/[<>\u0000-\u001f\u007f]/.test(v);
const select=(id,label,values,value,attrs='')=>`<label class="field">${label}<select id="${id}" ${attrs}>${values.map(v=>{const [key,text]=Array.isArray(v)?v:[v,v];return `<option value="${esc(key)}" ${key===value?'selected':''}>${esc(text)}</option>`;}).join('')}</select></label>`;
const input=(id,label,value,type='text',attrs='')=>`<label class="field">${label}<input id="${id}" type="${type}" value="${esc(value)}" ${attrs}></label>`;
const button=(id,label,cls='text-button')=>`<button id="${id}" type="button" class="${cls}">${label}</button>`;
const numValid=el=>el&&el.value.trim()!==''&&Number.isFinite(Number(el.value))&&el.reportValidity();
const round1=v=>Math.round(v*10)/10;

const TARGET_LABELS={
 '': 'Use contact default target',
 point: 'Scene point',
 actor: 'Actor',
 joint: 'Actor joint',
 prop: 'Prop',
 object: 'Shared object',
 anchor: 'Named anchor',
 home: 'Home position',
 clear: 'Clear gaze (neutral)',
};

export function allowedTargetTypes(sceneDoc,types){
 return types.filter(t=>{
  if(t==='prop')return (sceneDoc.props?.length||0)>0;
  if(t==='object')return (sceneDoc.objects?.length||0)>0;
  if(t==='anchor')return Object.keys(sceneDoc.anchors||{}).length>0;
  return true;
 });
}

export function defaultTarget(sceneDoc,type,{allowTrigger=true,allowRoles=true}={}){
 if(!type)return undefined;
 if(type==='point')return {type:'point',x:Math.round(sceneDoc.bounds.width/2),y:Math.round(sceneDoc.bounds.height/2)};
 if(type==='home'||type==='clear')return {type};
 if(type==='anchor')return {type:'anchor',name:Object.keys(sceneDoc.anchors||{})[0]};
 if(type==='prop')return {type:'prop',prop:sceneDoc.props[0].id};
 if(type==='object')return {type:'object',object:sceneDoc.objects[0].id};
 if(type==='actor'){
  const opts=actorPickerOptions(sceneDoc,{includeTrigger:allowTrigger,includeRoles:allowRoles});
  return {type:'actor',actor:opts.find(([v])=>v!=='$actor')?.[0]||opts[0]?.[0]||sceneDoc.actors[0]?.id};
 }
 if(type==='joint'){
  const actor=sceneDoc.actors[0]?.id;
  const joints=commonJointsForRef(sceneDoc,actor);
  const joint=joints.find(j=>/head|hand|wrist/i.test(j.id))?.id||joints[0]?.id;
  return {type:'joint',actor,joint};
 }
 return {type:'point',x:0,y:0};
}

export function formatTarget(t){
 if(!t)return 'default';
 if(t.type==='point')return `(${round1(t.x)}, ${round1(t.y)})`;
 if(t.type==='actor')return t.actor+(t.standOff?` ±${t.standOff}`:'');
 if(t.type==='joint')return `${t.actor}.${t.joint}`;
 if(t.type==='prop')return `prop:${t.prop}`;
 if(t.type==='object')return `object:${t.object}`;
 if(t.type==='anchor')return `anchor:${t.name}`;
 return t.type;
}

export function renderTargetPicker(sceneDoc,prefix,target,types,{label='Target',allowTrigger=true,allowRoles=true,allowStandOff=false,owner=null}={}){
 const avail=allowedTargetTypes(sceneDoc,types);
 const currentType=target?.type||'';
 const typeOptions=avail.map(t=>[t,TARGET_LABELS[t]||t]);
 let detail='';
 if(currentType==='point'){
  detail=`<div class="two-col">${input(prefix+'-x','X',target.x??0,'number','min="-10000" max="10000" step="any"')}${input(prefix+'-y','Y',target.y??0,'number','min="-10000" max="10000" step="any"')}</div>${button(prefix+'-pick','Pick point on canvas')}`;
 }else if(currentType==='actor'){
  const opts=actorPickerOptions(sceneDoc,{includeTrigger:allowTrigger,includeRoles:allowRoles});
  detail=select(prefix+'-actor','Target actor',opts,target.actor)+(allowStandOff?`<div class="two-col">${input(prefix+'-standoff','Stand-off px',target.standOff??'','number','min="0" max="1000" step="any" placeholder="0"')}${select(prefix+'-side','Approach side',[['','Nearest (default)'],['near','Nearest'],['left','Left'],['right','Right']],target.side||'')}</div>`:'');
 }else if(currentType==='joint'){
  const opts=actorPickerOptions(sceneDoc,{includeTrigger:allowTrigger,includeRoles:allowRoles});
  const joints=commonJointsForRef(sceneDoc,target.actor,owner);
  detail=select(prefix+'-actor','Target actor',opts,target.actor)+select(prefix+'-joint','Joint',joints.map(j=>[j.id,j.id]),target.joint)+`<div class="two-col">${input(prefix+'-ox','Offset X',target.offsetX??'','number','min="-1000" max="1000" step="any" placeholder="0"')}${input(prefix+'-oy','Offset Y',target.offsetY??'','number','min="-1000" max="1000" step="any" placeholder="0"')}</div>`;
 }else if(currentType==='prop'){
  detail=select(prefix+'-prop','Prop',(sceneDoc.props||[]).map(p=>[p.id,p.name]),target.prop)+`<div class="two-col">${input(prefix+'-ox','Offset X',target.offsetX??'','number','min="-1000" max="1000" step="any" placeholder="0"')}${input(prefix+'-oy','Offset Y',target.offsetY??'','number','min="-1000" max="1000" step="any" placeholder="0"')}</div>`;
 }else if(currentType==='object'){
  detail=select(prefix+'-object','Shared object',(sceneDoc.objects||[]).map(o=>[o.id,o.name]),target.object)+`<div class="two-col">${input(prefix+'-ox','Offset X',target.offsetX??'','number','min="-1000" max="1000" step="any" placeholder="0"')}${input(prefix+'-oy','Offset Y',target.offsetY??'','number','min="-1000" max="1000" step="any" placeholder="0"')}</div>`;
 }else if(currentType==='anchor'){
  detail=select(prefix+'-anchor','Anchor',Object.keys(sceneDoc.anchors||{}),target.name);
 }
 return select(prefix+'-type',label,typeOptions,currentType)+detail;
}

export function wireTargetPicker(root,sceneDoc,prefix,target,onChange,{allowTrigger=true,allowRoles=true,owner=null,startPick,notify}={}){
 const $=id=>root.querySelector('#'+id);
 const on=(id,fn)=>{const el=$(id);if(el)el.onchange=ev=>fn(ev.target);};
 on(prefix+'-type',el=>onChange(defaultTarget(sceneDoc,el.value,{allowTrigger,allowRoles})));
 if(!target)return;
 if(target.type==='point'){
  for(const axis of ['x','y'])on(prefix+'-'+axis,el=>{if(!numValid(el))return notify('Enter a coordinate in range.');onChange({...target,[axis]:Number(el.value)});});
  const pickBtn=$(prefix+'-pick');
  if(pickBtn&&startPick)pickBtn.onclick=()=>startPick('Click on the canvas to pick a point.',(x,y)=>onChange({type:'point',x:round1(x),y:round1(y)}));
 }else if(target.type==='actor'){
  on(prefix+'-actor',el=>onChange({...target,actor:el.value}));
  on(prefix+'-standoff',el=>{const next={...target};if(el.value.trim()===''){delete next.standOff;}else if(numValid(el)){next.standOff=Number(el.value);}else return notify('Enter a stand-off 0–1000.');onChange(next);});
  on(prefix+'-side',el=>{const next={...target};if(el.value)next.side=el.value;else delete next.side;onChange(next);});
 }else if(target.type==='joint'){
  on(prefix+'-actor',el=>{const joints=commonJointsForRef(sceneDoc,el.value,owner);if(!joints.length)return notify('Selected candidates share no common joint.');const joint=joints.some(j=>j.id===target.joint)?target.joint:joints[0].id;onChange({...target,actor:el.value,joint});});
  on(prefix+'-joint',el=>onChange({...target,joint:el.value}));
  for(const [suffix,key] of [['ox','offsetX'],['oy','offsetY']])on(prefix+'-'+suffix,el=>{const next={...target};if(el.value.trim()==='')delete next[key];else if(numValid(el))next[key]=Number(el.value);else return notify('Enter an offset −1000..1000.');onChange(next);});
 }else if(target.type==='prop'){
  on(prefix+'-prop',el=>onChange({...target,prop:el.value}));
  for(const [suffix,key] of [['ox','offsetX'],['oy','offsetY']])on(prefix+'-'+suffix,el=>{const next={...target};if(el.value.trim()==='')delete next[key];else if(numValid(el))next[key]=Number(el.value);else return notify('Enter an offset −1000..1000.');onChange(next);});
 }else if(target.type==='object'){
  on(prefix+'-object',el=>onChange({...target,object:el.value}));
  for(const [suffix,key] of [['ox','offsetX'],['oy','offsetY']])on(prefix+'-'+suffix,el=>{const next={...target};if(el.value.trim()==='')delete next[key];else if(numValid(el))next[key]=Number(el.value);else return notify('Enter an offset −1000..1000.');onChange(next);});
 }else if(target.type==='anchor'){
  on(prefix+'-anchor',el=>onChange({...target,name:el.value}));
 }
}

/** Optional `match: { actor?, id?, contact? }` filter editor for handlers and event edges. */
export function renderMatchEditor(sceneDoc,prefix,match){
 const actorOpts=actorPickerOptions(sceneDoc,{includeNone:true,noneLabel:'Any actor',includeTrigger:true,includeRoles:true});
 const contactOpts=[['','Any contact'],...(sceneDoc.contacts||[]).map(c=>[c.id,c.name])];
 return `<fieldset class="kernel-sub"><legend>Match payload filter (optional)</legend>${select(prefix+'-actor','Actor',actorOpts,match?.actor||'')}${input(prefix+'-id','Command ID',match?.id||'','text','placeholder="Any ID"')}${select(prefix+'-contact','Contact',contactOpts,match?.contact||'')}</fieldset>`;
}

export function wireMatchEditor(root,prefix,match,onChange,notify){
 const $=id=>root.querySelector('#'+id);
 const build=()=>{
  const actor=$(prefix+'-actor')?.value||'';
  const id=($(prefix+'-id')?.value||'').trim();
  const contact=$(prefix+'-contact')?.value||'';
  if(id&&!safeId.test(id)){notify('Command ID must start with a letter and use letters, digits, _ or -.');return false;}
  const next={};
  if(actor)next.actor=actor;
  if(id)next.id=id;
  if(contact)next.contact=contact;
  onChange(Object.keys(next).length?next:undefined);
  return true;
 };
 for(const suffix of ['actor','id','contact']){
  const el=$(prefix+'-'+suffix);
  if(el)el.onchange=build;
 }
}

/** Render fields for kernel action types inside `behavior-tools.js` `actions()`. */
// Reservation conditions: one object or a list (1-4) of actor-graph variable or actor input checks.
const reserveWhere=a=>a.where===undefined?[]:structuredClone(Array.isArray(a.where)?a.where:[a.where]);
const reserveKey=w=>w.input!==undefined?'input:'+w.input:'variable:'+w.variable;
function reserveSignals(d){const out=actorGraphVariables(d).map(v=>({key:'variable:'+v.name,name:v.name,label:`${v.name} (decision variable, ${v.type})`,type:v.type,sample:v.sample})),seen=new Set();
 for(const a of d.actors)for(const [name,spec] of Object.entries(d.packs[a.pack]?.inputs||{}))if(['number','boolean'].includes(spec?.type)&&!seen.has(name)){seen.add(name);out.push({key:'input:'+name,name,input:true,label:`${name} (actor input, ${spec.type})`,type:spec.type,sample:spec.default??(spec.type==='boolean'?false:0)});}
 return out;}
// Candidate or recipient conditions shared by reservations and broadcasts.
function whereFields(sceneDoc,a,i,legend){const signals=reserveSignals(sceneDoc),conds=reserveWhere(a);
 return `<fieldset class="kernel-sub"><legend>${legend}</legend>${conds.map((w,j)=>{const info=signals.find(v=>v.key===reserveKey(w)),ops=info?.type==='number'?['eq','neq','gt','gte','lt','lte']:['eq','neq'];return `<div class="two-col">${select(`action-reserve-where-src-${i}-${j}`,'Signal',signals.map(v=>[v.key,v.label]),reserveKey(w))}${select(`action-reserve-where-op-${i}-${j}`,'Op',ops,w.op)}</div>${info?.type==='boolean'?select(`action-reserve-where-val-${i}-${j}`,'Value',['true','false'],String(w.value)):input(`action-reserve-where-val-${i}-${j}`,'Value',w.value,'number','step="any"')}${button(`action-reserve-where-remove-${i}-${j}`,'Remove condition')}`;}).join('')}${signals.length?conds.length<4?button('action-reserve-where-add-'+i,'Add condition'):'':'<p class="note">Add character decision variables or numeric/boolean inputs to filter actors.</p>'}<p class="note">Actors without the variable or input never match.</p></fieldset>`;}
function wireWhereFields(root,sceneDoc,a,i,mutate,notify){const on=(id,fn)=>{const el=root.querySelector('#'+id);if(el)el.onchange=ev=>fn(ev.target);};
  const signals=reserveSignals(sceneDoc),conds=reserveWhere(a),write=(list,next)=>{if(!next.length)delete list[i].where;else list[i].where=next.length===1?next[0]:next;};
  const make=info=>({...(info.input?{input:info.name}:{variable:info.name}),op:'eq',value:info.sample});
  const addBtn=root.querySelector('#action-reserve-where-add-'+i);if(addBtn)addBtn.onclick=()=>{const used=new Set(conds.map(reserveKey)),info=signals.find(v=>!used.has(v.key))||signals[0];if(info)mutate(list=>write(list,[...reserveWhere(list[i]),make(info)]));};
  conds.forEach((w,j)=>{
   on(`action-reserve-where-src-${i}-${j}`,el=>{const info=signals.find(v=>v.key===el.value);if(info)mutate(list=>{const next=reserveWhere(list[i]);next[j]=make(info);write(list,next);});});
   on(`action-reserve-where-op-${i}-${j}`,el=>mutate(list=>{const next=reserveWhere(list[i]);next[j].op=el.value;write(list,next);}));
   on(`action-reserve-where-val-${i}-${j}`,el=>{const info=signals.find(v=>v.key===reserveKey(w));if(!info)return;if(info.type!=='boolean'&&!numValid(el))return notify('Enter a finite number.');mutate(list=>{const next=reserveWhere(list[i]);next[j].value=info.type==='boolean'?el.value==='true':Number(el.value);write(list,next);});});
   const rm=root.querySelector(`#action-reserve-where-remove-${i}-${j}`);if(rm)rm.onclick=()=>mutate(list=>{const next=reserveWhere(list[i]);next.splice(j,1);write(list,next);});
  });}
/** Timer IDs a graph starts (for cancel pickers). */
export function timerIds(g){return [...new Set(graphActionLists(g).flat().filter(a=>a?.type==='timer'&&typeof a.id==='string').map(a=>a.id))];}
const conditionOps=type=>type==='number'?['eq','neq','gt','gte','lt','lte']:['eq','neq'];
const conditionList=w=>w===undefined?[]:structuredClone(Array.isArray(w)?w:[w]);
/** Optional handler conditions (1-4, all must hold): graph variables, and in the scene graph role holders. */
export function renderConditionsEditor(sceneDoc,g,prefix,when,{owner=null}={}){
 const conds=conditionList(when),roles=owner?[]:Object.keys(sceneDoc.behaviorGraph?.roles||{}),sources=[...Object.keys(g.variables||{}).map(k=>[k,k]),...roles.map(r=>['$role:'+r,'Role · '+r])],holders=actorPickerOptions(sceneDoc,{includeNone:true,noneLabel:'Unbound (null)',includeTrigger:true,includeRoles:true});
 return `<fieldset class="kernel-sub" data-first-source="${esc(sources[0]?.[0])}"><legend>Only when (all must hold)</legend>${conds.map((c,j)=>{const role=c.role!==undefined,key=role?'$role:'+c.role:c.variable;return `<div class="two-col">${select(`${prefix}-src-${j}`,'Variable or role',sources,key)}${select(`${prefix}-op-${j}`,'Op',role?['eq','neq']:conditionOps(typeof g.variables[c.variable]),c.op)}</div>${role?select(`${prefix}-val-${j}`,'Holder',holders,c.value===null?'':c.value):typeof g.variables[c.variable]==='boolean'?select(`${prefix}-val-${j}`,'Value',['true','false'],String(c.value)):input(`${prefix}-val-${j}`,'Value',c.value,'number','step="any"')}${button(`${prefix}-remove-${j}`,'Remove condition')}`;}).join('')}${sources.length&&conds.length<4?button(prefix+'-add','Add condition'):''}<p class="note">Without conditions the handler runs on every matching event.</p></fieldset>`;
}
export function wireConditionsEditor(root,g,prefix,when,onChange,notify){
 const $=id=>root.querySelector('#'+id),conds=conditionList(when),write=next=>onChange(next.length?next.length===1?next[0]:next:undefined);
 const make=key=>key.startsWith('$role:')?{role:key.slice(6),op:'eq',value:null}:{variable:key,op:'eq',value:g.variables[key]};
 const add=$(prefix+'-add');if(add)add.onclick=()=>{// The first variable, else the first role (scene graphs that only hold roles have no variables).
  const key=Object.keys(g.variables||{})[0]??(add.closest('fieldset')?.dataset.firstSource||undefined);if(key===undefined)return notify('Add a variable first.');write([...conds,make(key)]);};
 conds.forEach((c,j)=>{
  const src=$(`${prefix}-src-${j}`);if(src)src.onchange=()=>{const next=conditionList(when);next[j]=make(src.value);write(next);};
  const op=$(`${prefix}-op-${j}`);if(op)op.onchange=()=>{const next=conditionList(when);next[j].op=op.value;write(next);};
  const val=$(`${prefix}-val-${j}`);if(val)val.onchange=()=>{const next=conditionList(when);if(c.role!==undefined)next[j].value=val.value===''?null:val.value;else if(typeof g.variables[c.variable]==='boolean')next[j].value=val.value==='true';else{if(!numValid(val))return notify('Enter a finite number.');next[j].value=Number(val.value);}write(next);};
  const rm=$(`${prefix}-remove-${j}`);if(rm)rm.onclick=()=>{const next=conditionList(when);next.splice(j,1);write(next);};
 });
}
export function renderKernelActionFields(sceneDoc,g,a,i,{owner=null}={}){
 const scene=!owner;
 const roles=sceneDoc.behaviorGraph?.roles||{};
 const roleNames=Object.keys(roles);
 const gazed=new Set((sceneDoc.gaze||[]).map(e=>e.actor));
 const walkers=new Set((sceneDoc.locomotion||[]).map(e=>e.actor));
 const scopes=new Set((sceneDoc.actorBehaviors||[]).map(s=>s.actor));
 const graphContacts=(sceneDoc.contacts||[]).filter(c=>c.gate==='graph');
 const optId=input('action-id-'+i,'Command ID (optional)',a.id||'','text','placeholder="Optional ID"');

 if(a.type==='role'){
  const cand=roles[a.role]?.candidates;
  const actorOpts=actorPickerOptions(sceneDoc,{
   includeNone:true,
   noneLabel:'Unassign (null)',
   includeTrigger:true,
   includeRoles:true,
   filter:cand?id=>cand.includes(id):null,
  });
  return select('action-role-'+i,'Role',roleNames,a.role)+select('action-role-actor-'+i,'Assign actor',actorOpts,a.actor===null?'':a.actor);
 }
 if(a.type==='reserve'){
  const signals=reserveSignals(sceneDoc),conds=reserveWhere(a);
  return input('action-id-'+i,'Reservation ID',a.id||'','text','required')
   +`<fieldset class="kernel-sub"><legend>Roles to reserve (1–4)</legend><div class="check-list">${roleNames.map(r=>`<label class="check-item"><input type="checkbox" data-reserve-role="${i}" value="${esc(r)}" ${(a.roles||[]).includes(r)?'checked':''}>${esc(r)}</label>`).join('')}</div></fieldset>`
   +`<fieldset class="kernel-sub"><legend>Candidate pool (empty = all)</legend><div class="check-list">${sceneDoc.actors.map(x=>`<label class="check-item"><input type="checkbox" data-reserve-pool="${i}" value="${esc(x.id)}" ${(a.pool||[]).includes(x.id)?'checked':''}>${esc(x.name)}</label>`).join('')}</div></fieldset>`
   +select('action-reserve-order-'+i,'Selection order (pool, else document order)',[['random','Random (seeded)'],['document','First candidate'],['reverse','Last candidate']],a.order||'random')
   +whereFields(sceneDoc,a,i,'Candidate conditions (all must hold)')
   +`<div class="two-col">${input('action-reserve-ok-'+i,'On success event',a.onSuccess||'','text','placeholder="reservation.succeeded"')}${input('action-reserve-fail-'+i,'On failure event',a.onFailure||'','text','placeholder="reservation.failed"')}</div>`;
 }
 if(a.type==='release'){
  const ids=reserveIds(g);
  return select('action-release-id-'+i,'Reservation to release',[['','All reservations'],...ids.map(id=>[id,id])],a.id||'');
 }
 if(a.type==='broadcast'){
  const mode=Array.isArray(a.target)?'list':a.target;
  const scopedRefs=actorPickerOptions(sceneDoc,{includeTrigger:!!owner,includeRoles:true,filter:id=>scopes.has(id)});
  return optId
   +input('action-event-'+i,'Broadcast event',a.event||'scene-event')
   +select('action-bcast-mode-'+i,'Recipients',[['all','All character graphs'],['others','Others (exclude sender)'],['one','Pick one available'],['list','Selected list']],mode)
   +(mode==='list'?`<fieldset class="kernel-sub"><legend>Target recipients</legend><div class="check-list">${scopedRefs.map(([val,lbl])=>`<label class="check-item"><input type="checkbox" data-bcast-target="${i}" value="${esc(val)}" ${a.target.includes(val)?'checked':''}>${esc(lbl)}</label>`).join('')}</div></fieldset>`:'')
   +`<fieldset class="kernel-sub"><legend>Exclude (optional)</legend><div class="check-list">${scopedRefs.map(([val,lbl])=>`<label class="check-item"><input type="checkbox" data-bcast-exclude="${i}" value="${esc(val)}" ${(a.exclude||[]).includes(val)?'checked':''}>${esc(lbl)}</label>`).join('')}</div></fieldset>`
   +`<div class="two-col">${input('action-bcast-delay-min-'+i,'Delay min (s)',a.delay?.min??'','number','min="0" max="60" step="any" placeholder="0"')}${input('action-bcast-delay-max-'+i,'Delay max (s)',a.delay?.max??'','number','min="0" max="60" step="any" placeholder="0"')}</div>`
   +`<div class="two-col">${input('action-bcast-stagger-min-'+i,'Stagger min (s)',a.stagger?.min??'','number','min="0" max="60" step="any" placeholder="0"')}${input('action-bcast-stagger-max-'+i,'Stagger max (s)',a.stagger?.max??'','number','min="0" max="60" step="any" placeholder="0"')}</div>`
   +(scene&&mode==='one'&&roleNames.length?select('action-bcast-role-'+i,'Assign picked recipient to role',[['','None'],...roleNames],a.assignRole||''):'')
   +whereFields(sceneDoc,a,i,'Recipient conditions (all must hold)');
 }
 if(a.type==='timer'){
  return input('action-id-'+i,'Timer ID',a.id||'','text','required')
   +input('action-event-'+i,'Event when it fires',a.event||'timer-done')
   +`<div class="two-col">${input('action-timer-min-'+i,'After min (s)',a.after?.min??1,'number','min="0" max="86400" step="any"')}${input('action-timer-max-'+i,'After max (s)',a.after?.max??1,'number','min="0" max="86400" step="any"')}</div>`
   +`<label class="face-auto"><input id="action-timer-keep-${i}" type="checkbox" ${a.keep?'checked':''}>Keep a pending timer (do not restart it)</label>`
   +'<p class="note">The event reaches this graph with payload <code>{id}</code>. Timers count graph time and wait while the scene is paused or reduced motion is on.</p>';
 }
 if(a.type==='cancelTimer'){
  const ids=timerIds(g);
  return select('action-timer-id-'+i,'Timer to cancel',ids.length?ids:[a.id],a.id);
 }
 if(a.type==='lookAt'){
  const actorOpts=actorPickerOptions(sceneDoc,{owner,includeTrigger:true,includeRoles:scene,filter:id=>gazed.has(id)});
  return optId
   +select('action-actor-'+i,'Actor',actorOpts,a.actor)
   +renderTargetPicker(sceneDoc,'action-target-'+i,a.target,['point','actor','joint','prop','object','anchor','clear'],{label:'Look target',owner})
   +`<div class="two-col">${input('action-duration-'+i,'Duration (s)',a.duration??'','number','min=".05" max="180" step="any" placeholder="Hold"')}${input('action-weight-'+i,'Weight (0–1)',a.weight??'','number','min="0" max="1" step="any" placeholder="1"')}</div>`;
 }
 if(a.type==='moveTo'){
  const actorOpts=actorPickerOptions(sceneDoc,{owner,includeTrigger:true,includeRoles:scene,filter:id=>walkers.has(id)});
  return optId
   +select('action-actor-'+i,'Actor',actorOpts,a.actor)
   +renderTargetPicker(sceneDoc,'action-target-'+i,a.target,['point','home','anchor','actor','prop','object'],{label:'Destination',allowStandOff:true,owner})
   +`<div class="two-col">${input('action-stop-'+i,'Stop distance',a.stopDistance??'','number','min="0" max="500" step="any" placeholder="0"')}${input('action-speed-'+i,'Speed override',a.speed??'','number','min="1" max="1000" step="any" placeholder="Profile"')}</div>`
   +input('action-timeout-'+i,'Timeout (s)',a.timeout??'','number','min=".1" max="600" step="any" placeholder="Profile"')
   +select('action-face-'+i,'Facing',[['heading','Turn toward the walk'],['keep','Keep the current facing']],a.face||'heading');
 }
 if(a.type==='cancelMotion'){
  const actorOpts=actorPickerOptions(sceneDoc,{owner,includeTrigger:true,includeRoles:scene,filter:id=>walkers.has(id)});
  return select('action-actor-'+i,'Actor',actorOpts,a.actor);
 }
 if(a.type==='cancelActivity'){
  // Only actors a scene recipe animates can have an activity to stop.
  const performers=new Set(Object.values(sceneDoc.behaviorGraph?.activities||{}).map(r=>r?.actor).filter(Boolean));
  const actorOpts=actorPickerOptions(sceneDoc,{owner,includeTrigger:true,includeRoles:scene,filter:id=>performers.has(id)});
  return select('action-actor-'+i,'Actor',actorOpts,a.actor)+'<p class="note">Stops the running recipe without its success or failure actions; the graph receives <code>actor.command.cancelled</code>.</p>';
 }
 if(a.type==='contact'){
  return optId
   +select('action-contact-'+i,'Graph contact',graphContacts.map(c=>[c.id,c.name]),a.contact)
   +select('action-enabled-'+i,'Switch',['true','false'],String(a.enabled))
   +renderTargetPicker(sceneDoc,'action-target-'+i,a.target,['','point','joint','prop','object','anchor'],{label:'Target override',owner});
 }
 if(a.type==='say'){
  const actorOpts=actorPickerOptions(sceneDoc,{owner,includeTrigger:true,includeRoles:scene});
  return input('action-id-'+i,'Speech ID',a.id||'','text','required')
   +select('action-actor-'+i,'Speaker',actorOpts,a.actor)
   +input('action-text-'+i,'Plain text (≤280 chars)',a.text||'','text','maxlength="280" required')
   +`<label class="face-auto"><input id="action-await-ack-${i}" type="checkbox" ${a.awaitAck?'checked':''}>Wait for host acknowledgement</label>`;
 }
 return '';
}

export function wireKernelActionFields(root,sceneDoc,g,a,i,mutate,{owner=null,startPick,notify}={}){
 const $=id=>root.querySelector('#'+id);
 const on=(id,fn)=>{const el=$(id);if(el)el.onchange=ev=>fn(ev.target);};
 const roles=sceneDoc.behaviorGraph?.roles||{};
 const scopes=new Set((sceneDoc.actorBehaviors||[]).map(s=>s.actor));

 // Optional or required `id` field shared across commands.
 if(['perform','object','broadcast','lookAt','moveTo','contact','say'].includes(a.type)){
  on('action-id-'+i,el=>{
   const val=el.value.trim();
   if(!val){
    if(a.type==='say')return notify('Speech actions require an ID.');
    mutate(list=>{delete list[i].id;});
    return;
   }
   if(!safeId.test(val))return notify('ID must start with a letter and use letters, digits, _ or -.');
   mutate(list=>{list[i].id=val;});
  });
 }

 if(a.type==='role'){
  on('action-role-'+i,el=>mutate(list=>{
   const role=el.value,cand=roles[role]?.candidates;
   list[i].role=role;
   if(list[i].actor&&cand&&!cand.includes(list[i].actor))list[i].actor=cand[0]||null;
  }));
  on('action-role-actor-'+i,el=>mutate(list=>{list[i].actor=el.value===''?null:el.value;}));
 }else if(a.type==='reserve'){
  on('action-id-'+i,el=>{const val=el.value.trim();if(!safeId.test(val))return notify('Reservation ID must start with a letter.');mutate(list=>{list[i].id=val;});});
  root.querySelectorAll(`[data-reserve-role="${i}"]`).forEach(cb=>cb.onchange=()=>{
   const picked=[...root.querySelectorAll(`[data-reserve-role="${i}"]:checked`)].map(el=>el.value);
   if(picked.length<1||picked.length>4){cb.checked=!cb.checked;return notify('Choose 1 to 4 distinct roles.');}
   mutate(list=>{list[i].roles=picked;});
  });
  root.querySelectorAll(`[data-reserve-pool="${i}"]`).forEach(cb=>cb.onchange=()=>{
   const picked=[...root.querySelectorAll(`[data-reserve-pool="${i}"]:checked`)].map(el=>el.value);
   mutate(list=>{if(picked.length)list[i].pool=picked;else delete list[i].pool;});
  });
  on('action-reserve-order-'+i,el=>mutate(list=>{if(el.value==='random')delete list[i].order;else list[i].order=el.value;}));
  wireWhereFields(root,sceneDoc,a,i,mutate,notify);
  for(const [suffix,key] of [['ok','onSuccess'],['fail','onFailure']])on('action-reserve-'+suffix+'-'+i,el=>{
   const val=el.value.trim();
   if(!val)return mutate(list=>{delete list[i][key];});
   if(!eventName.test(val))return notify('Enter a valid event name.');
   mutate(list=>{list[i][key]=val;});
  });
 }else if(a.type==='release'){
  on('action-release-id-'+i,el=>mutate(list=>{if(el.value)list[i].id=el.value;else delete list[i].id;}));
 }else if(a.type==='broadcast'){
  on('action-bcast-mode-'+i,el=>mutate(list=>{
   if(el.value==='list'){
    const first=[...scopes][0];
    list[i].target=[first];
    delete list[i].assignRole;
   }else{
    list[i].target=el.value;
    if(el.value!=='one')delete list[i].assignRole;
   }
  }));
  root.querySelectorAll(`[data-bcast-target="${i}"]`).forEach(cb=>cb.onchange=()=>{
   const picked=[...root.querySelectorAll(`[data-bcast-target="${i}"]:checked`)].map(el=>el.value);
   if(!picked.length){cb.checked=true;return notify('Keep at least one broadcast recipient.');}
   mutate(list=>{list[i].target=picked;});
  });
  root.querySelectorAll(`[data-bcast-exclude="${i}"]`).forEach(cb=>cb.onchange=()=>{
   const picked=[...root.querySelectorAll(`[data-bcast-exclude="${i}"]:checked`)].map(el=>el.value);
   mutate(list=>{if(picked.length)list[i].exclude=picked;else delete list[i].exclude;});
  });
  for(const field of ['delay','stagger']){
   const updateRange=()=>{
    const minEl=$('action-bcast-'+field+'-min-'+i),maxEl=$('action-bcast-'+field+'-max-'+i);
    const minRaw=minEl.value.trim(),maxRaw=maxEl.value.trim();
    if(minRaw===''&&maxRaw===''){mutate(list=>{delete list[i][field];});return;}
    const min=minRaw===''?0:Number(minRaw),max=maxRaw===''?min:Number(maxRaw);
    if(!Number.isFinite(min)||!Number.isFinite(max)||min<0||max>60)return notify('Enter range values between 0 and 60 seconds.');
    mutate(list=>{list[i][field]={min:Math.min(min,max),max:Math.max(min,max)};});
   };
   on('action-bcast-'+field+'-min-'+i,updateRange);
   on('action-bcast-'+field+'-max-'+i,updateRange);
  }
  on('action-bcast-role-'+i,el=>mutate(list=>{if(el.value)list[i].assignRole=el.value;else delete list[i].assignRole;}));
  wireWhereFields(root,sceneDoc,a,i,mutate,notify);
 }else if(a.type==='timer'){
  on('action-id-'+i,el=>{const val=el.value.trim();if(!safeId.test(val))return notify('Timer ID must start with a letter and use letters, digits, _ or -.');mutate(list=>{list[i].id=val;});});
  on('action-event-'+i,el=>{const val=el.value.trim();if(!eventName.test(val))return notify('Enter a valid event name.');mutate(list=>{list[i].event=val;});});
  const range=()=>{const lo=$('action-timer-min-'+i),hi=$('action-timer-max-'+i);if(!numValid(lo)||!numValid(hi))return notify('Enter delays between 0 and 86400 seconds.');const min=Number(lo.value),max=Number(hi.value);if(min<0||max>86400)return notify('Enter delays between 0 and 86400 seconds.');mutate(list=>{list[i].after={min:Math.min(min,max),max:Math.max(min,max)};});};
  on('action-timer-min-'+i,range);on('action-timer-max-'+i,range);
  on('action-timer-keep-'+i,el=>mutate(list=>{if(el.checked)list[i].keep=true;else delete list[i].keep;}));
 }else if(a.type==='cancelTimer'){
  on('action-timer-id-'+i,el=>mutate(list=>{list[i].id=el.value;}));
 }else if(a.type==='lookAt'){
  wireTargetPicker(root,sceneDoc,'action-target-'+i,a.target,next=>mutate(list=>{list[i].target=next;}),{owner,startPick,notify});
  on('action-duration-'+i,el=>{if(el.value.trim()==='')return mutate(list=>{delete list[i].duration;});if(!numValid(el))return notify('Duration must be 0.05..180 seconds.');mutate(list=>{list[i].duration=Number(el.value);});});
  on('action-weight-'+i,el=>{if(el.value.trim()==='')return mutate(list=>{delete list[i].weight;});if(!numValid(el))return notify('Weight must be 0..1.');mutate(list=>{list[i].weight=Number(el.value);});});
 }else if(a.type==='moveTo'){
  wireTargetPicker(root,sceneDoc,'action-target-'+i,a.target,next=>mutate(list=>{list[i].target=next;}),{owner,startPick,notify});
  for(const [suffix,key,msg] of [['stop','stopDistance','Stop distance must be 0..500.'],['speed','speed','Speed must be 1..1000.'],['timeout','timeout','Timeout must be 0.1..600.']]){
   on('action-'+suffix+'-'+i,el=>{if(el.value.trim()==='')return mutate(list=>{delete list[i][key];});if(!numValid(el))return notify(msg);mutate(list=>{list[i][key]=Number(el.value);});});
  }
  on('action-face-'+i,el=>mutate(list=>{if(el.value==='keep')list[i].face='keep';else delete list[i].face;}));
 }else if(a.type==='contact'){
  on('action-contact-'+i,el=>mutate(list=>{list[i].contact=el.value;}));
  on('action-enabled-'+i,el=>mutate(list=>{list[i].enabled=el.value==='true';}));
  wireTargetPicker(root,sceneDoc,'action-target-'+i,a.target,next=>mutate(list=>{if(next)list[i].target=next;else delete list[i].target;}),{owner,startPick,notify});
 }else if(a.type==='say'){
  on('action-text-'+i,el=>{const val=el.value;if(!plainText(val))return notify('Text must be 1–280 plain characters without <, >, or control characters.');mutate(list=>{list[i].text=val;});});
  on('action-await-ack-'+i,el=>mutate(list=>{if(el.checked)list[i].awaitAck=true;else delete list[i].awaitAck;}));
 }
}

/** Check if a role name is still referenced anywhere in the document. */
function roleReferences(doc,name){
 const ref='$role.'+name,refs=[];
 const checkActions=(actions,where)=>{
  for(const a of actions||[]){
   if(a.role===name||a.assignRole===name||a.roles?.includes(name)||a.actor===ref||a.target?.actor===ref||a.command?.actor===ref||a.command?.from===ref||Array.isArray(a.target)&&a.target.includes(ref)||Array.isArray(a.exclude)&&a.exclude.includes(ref))refs.push(where);
  }
 };
 // Handler and edge conditions: one condition or a list; a role condition names the role or compares with it.
 const usesRole=w=>conditionList(w).some(c=>c?.role===name||c?.value===ref);
 const g=doc.behaviorGraph;
 if(g){
  for(const [s,st] of Object.entries(g.states||{}))checkActions(st.actions,'state '+s);
  for(const h of g.handlers||[]){if(h.match?.actor===ref||usesRole(h.when))refs.push('handler '+h.event);checkActions(h.actions,'handler '+h.event);}
  for(const e of g.edges||[]){if(usesRole(e.when)||e.match?.actor===ref)refs.push('branch '+e.id);}
  for(const [id,r] of Object.entries(g.activities||{})){for(const k of ['onStart','onSuccess','onFailure'])checkActions(r[k],'recipe '+id);for(const v of [...(r.variants||[]),...(r.failureVariants||[])])checkActions(v.onSuccess,'recipe '+id+' variant');}
 }
 for(const s of doc.actorBehaviors||[]){
  if(s.sensors?.some(b=>b.source==='role.'+name))refs.push('actor sensor '+s.actor);
  for(const [st,v] of Object.entries(s.graph?.states||{}))checkActions(v.actions,'actor '+s.actor+' state '+st);
  for(const h of s.graph?.handlers||[]){if(h.match?.actor===ref||usesRole(h.when))refs.push('actor '+s.actor+' handler '+h.event);checkActions(h.actions,'actor '+s.actor+' handler '+h.event);}
  for(const e of s.graph?.edges||[])if(e.match?.actor===ref)refs.push('actor '+s.actor+' branch '+e.id);
 }
 for(const c of doc.contacts||[])if(c.actor===ref||c.target?.actor===ref)refs.push('contact '+c.name);
 return [...new Set(refs)];
}

/** Check if an anchor name is still referenced in actions. */
function anchorReferences(doc,name){
 const refs=[];
 for(const g of [doc.behaviorGraph,...(doc.actorBehaviors||[]).map(s=>s.graph)].filter(Boolean)){
  for(const a of graphActionLists(g).flat())if(a?.target?.type==='anchor'&&a.target.name===name)refs.push(a.type+' action');
 }
 return [...new Set(refs)];
}

/**
 * Live look/walk previews share one path for every controller: SceneController and the simulation
 * worker take a logged `kernelAction` (seek and replay repeat it); the runtime illustration
 * controller runs its kernel directly. A rejected action reaches the author as a notice.
 */
function runKernelAction(c,action,kind){
 if(c?.kernelAction){c.kernelAction(action);return true;}
 if(c?.kernel?.[kind]){c.kernel.action(action);return true;}
 return false;
}
/** Gaze and locomotion state as plain data, from the controller or the worker's latest frame. */
function kernelLive(c){
 if(c?.kernelState)return c.kernelState();
 return c?.kernel?{gaze:c.kernel.gaze?.state??null,locomotion:c.kernel.locomotion?.state??null}:null;
}

/** Create the stateful manager for kernel tabs, live inspector, and canvas overlays. */
export function createKernelTools({getDocument,change,graph,getController,play,notify,rerender}){
 let selectedRole='',selectedGaze='',selectedLoco='',selectedAnchor='';
 let showAnchors=true,showAvoid=true,showGazeGuide=true;
 let gazePreview={x:null,y:null},locoPreview={x:null,y:null};
 let pickState=null,dragHandle=null;
 let trackedController=null,unsubscribe=null,outcomeLog=[];
 let liveCache={};

 function attachController(controller){
  if(controller===trackedController)return;
  unsubscribe?.();
  trackedController=controller||null;
  outcomeLog=[];
  liveCache={};
  if(!controller?.subscribe)return;
  unsubscribe=controller.subscribe(event=>{
   const interesting=/^(actor\.|contact\.|reservation\.|speech\.)/.test(event.type)||event.prop!==undefined||event.object!==undefined;
   if(!interesting)return;
   outcomeLog.unshift({
    time:Number(event.time??0),
    type:event.type,
    actor:event.actor,
    id:event.id,
    contact:event.contact,
    reason:event.reason,
    error:event.error,
    text:event.text,
    prop:event.prop,
    object:event.object,
   });
   if(outcomeLog.length>40)outcomeLog.length=40;
  });
 }

 function startPick(label,onPick){
  pickState={label,onPick};
  const stage=document.getElementById('stage');
  if(stage)stage.classList.add('kernel-picking');
  notify(label);
  rerender();
 }

 function cancelPick(){
  if(!pickState)return;
  pickState=null;
  const stage=document.getElementById('stage');
  if(stage)stage.classList.remove('kernel-picking');
  rerender();
 }

 function renderPickBanner(){
  if(!pickState)return '';
  return `<div class="pick-banner" id="kernel-pick-banner"><span>${esc(pickState.label)}</span><button type="button" id="kernel-pick-cancel">Cancel</button></div>`;
 }

 function wirePickBanner(root){
  const btn=root.querySelector('#kernel-pick-cancel');
  if(btn)btn.onclick=cancelPick;
 }

 /** Roles tab */
 function renderRoles(fields,d,g){
  const roles=g.roles||{},names=Object.keys(roles);
  if(!names.includes(selectedRole))selectedRole=names[0]||'';
  const role=roles[selectedRole];
  const eligible=role?(Array.isArray(role.candidates)?role.candidates:d.actors.map(a=>a.id)):[];
  fields.innerHTML=`<h3>Roles</h3><p class="note">Assign roles dynamically with <code>role</code> or <code>reserve</code>. Reference them anywhere as <code>$role.&lt;name&gt;</code>. Actor graphs read membership via <code>role.&lt;name&gt;</code> sensors.</p>`
   +select('role-selected','Role',names.length?names:[['','No roles yet']],selectedRole)
   +input('role-new-name','New role name','','text','placeholder="e.g. leader"')
   +button('role-add','Add role')
   +(role?`<fieldset class="kernel-sub"><legend>Candidates (leave all unchecked for any actor)</legend><div class="check-list">${d.actors.map(a=>`<label class="check-item"><input type="checkbox" data-role-candidate="${esc(a.id)}" value="${esc(a.id)}" ${role.candidates?.includes(a.id)?'checked':''}>${esc(a.name)}</label>`).join('')}</div></fieldset>`
    +select('role-initial','Initial holder',[['','None (unbound)'],...eligible.map(id=>[id,d.actors.find(a=>a.id===id)?.name||id])],role.initial||'')
    +button('role-remove','Remove role'):'');
  const $=id=>fields.querySelector('#'+id);
  $('role-selected').onchange=e=>{selectedRole=e.target.value;rerender();};
  $('role-add').onclick=()=>{
   const name=$('role-new-name').value.trim();
   if(names.length>=16)return notify('Keep at most 16 roles.');
   if(!safeId.test(name)||roles[name])return notify('Use a unique role name starting with a letter.');
   selectedRole=name;
   graph(g=>{(g.roles??={})[name]={};});
  };
  if(!role)return;
  fields.querySelectorAll('[data-role-candidate]').forEach(cb=>cb.onchange=()=>{
   const picked=[...fields.querySelectorAll('[data-role-candidate]:checked')].map(el=>el.value);
   graph(g=>{
    const r=g.roles[selectedRole];
    if(picked.length){
     r.candidates=picked;
     if(r.initial&&!picked.includes(r.initial))delete r.initial;
    }else delete r.candidates;
   });
  });
  $('role-initial').onchange=e=>graph(g=>{
   const r=g.roles[selectedRole];
   if(e.target.value)r.initial=e.target.value;
   else delete r.initial;
  });
  $('role-remove').onclick=()=>{
   const refs=roleReferences(d,selectedRole);
   if(refs.length)return notify('Remove role references first: '+refs.join(', '));
   graph(g=>{delete g.roles[selectedRole];});
  };
 }

 /** Gaze rigs tab */
 function renderGaze(fields,d){
  const list=d.gaze||[];
  if(!list.some(e=>e.actor===selectedGaze))selectedGaze=list[0]?.actor||'';
  const entry=list.find(e=>e.actor===selectedGaze);
  const available=d.actors.filter(a=>!list.some(e=>e.actor===a.id));
  const actorObj=entry?d.actors.find(a=>a.id===entry.actor):null;
  const pack=actorObj?d.packs[actorObj.pack]:null;
  if(entry&&(gazePreview.x===null||gazePreview.y===null)){
   gazePreview={x:round1(Math.min(d.bounds.width-20,actorObj.transform.x+120)),y:round1(Math.max(20,actorObj.transform.y-80))};
  }
  fields.innerHTML=`<h3>Gaze rigs</h3><p class="note">Critically damped spring look-at per actor. Applied after motion layers and locomotion, before contacts.</p>`
   +renderPickBanner()
   +select('gaze-selected','Gaze rig',list.length?list.map(e=>[e.actor,(d.actors.find(a=>a.id===e.actor)?.name||e.actor)+' · '+e.joint]):[['','No gaze rigs']],selectedGaze)
   +(available.length?select('gaze-new-actor','Add gaze rig for',available.map(a=>[a.id,a.name]),available[0].id)+button('gaze-add','Add gaze rig'):'<p class="note">Every actor already has a gaze rig.</p>')
   +(entry?select('gaze-joint','Gaze joint',pack.joints.map(j=>[j.id,j.id]),entry.joint)
    +`<div class="two-col">${input('gaze-max-angle','Max angle (°)',entry.maxAngle??'','number','min="0" max="180" step="any" placeholder="30"')}${input('gaze-omega','Spring omega',entry.omega??'','number','min=".5" max="60" step="any" placeholder="8"')}</div>`
    +input('gaze-forward','Forward offset (°)',entry.forward??'','number','min="-180" max="180" step="any" placeholder="0"')
    +(pack.spatial?`<div class="two-col">${input('gaze-max-yaw','Max yaw (°)',entry.maxYaw??'','number','min="0" max="90" step="any" placeholder="Off"')}${input('gaze-max-pitch','Max pitch (°)',entry.maxPitch??'','number','min="0" max="90" step="any" placeholder="Off"')}</div>`:'<p class="note">Yaw and pitch limits require a spatial rig.</p>')
    +`<fieldset class="kernel-sub"><legend>Live look-target preview</legend><label class="face-auto"><input id="gaze-guides" type="checkbox" ${showGazeGuide?'checked':''}>Show look guide on canvas</label><div class="two-col">${input('gaze-preview-x','Target X',gazePreview.x??0,'number','min="-10000" max="10000" step="any"')}${input('gaze-preview-y','Target Y',gazePreview.y??0,'number','min="-10000" max="10000" step="any"')}</div><div class="two-col">${button('gaze-preview-pick','Pick on canvas')}${button('gaze-preview-run','Look at point')}</div>${button('gaze-preview-clear','Clear look')}</fieldset>`
    +button('gaze-remove','Remove gaze rig'):'');
  wirePickBanner(fields);
  const $=id=>fields.querySelector('#'+id);
  $('gaze-selected').onchange=e=>{selectedGaze=e.target.value;gazePreview={x:null,y:null};rerender();};
  if($('gaze-add'))$('gaze-add').onclick=()=>{
   const actorId=$('gaze-new-actor').value;
   const p=d.packs[d.actors.find(a=>a.id===actorId).pack];
   const joint=p.joints.find(j=>j.id==='head')?.id||p.joints[0].id;
   selectedGaze=actorId;
   gazePreview={x:null,y:null};
   change(doc=>{(doc.gaze??=[]).push({actor:actorId,joint,maxAngle:30,omega:8});});
  };
  if(!entry)return;
  const patch=fn=>change(doc=>{const item=doc.gaze.find(e=>e.actor===selectedGaze);if(item)fn(item);});
  $('gaze-joint').onchange=e=>patch(item=>{item.joint=e.target.value;});
  for(const [id,key,msg] of [['gaze-max-angle','maxAngle','Max angle must be 0..180.'],['gaze-omega','omega','Omega must be 0.5..60.'],['gaze-forward','forward','Forward offset must be -180..180.'],['gaze-max-yaw','maxYaw','Max yaw must be 0..90.'],['gaze-max-pitch','maxPitch','Max pitch must be 0..90.']]){
   const el=$(id);
   if(el)el.onchange=()=>{if(el.value.trim()==='')return patch(item=>{delete item[key];});if(!numValid(el))return notify(msg);patch(item=>{item[key]=Number(el.value);});};
  }
  const runPreview=(x,y)=>{
   if(!Number.isFinite(x)||!Number.isFinite(y))return notify('Pick or enter a look target first.');
   try{if(!runKernelAction(getController(),{type:'lookAt',actor:entry.actor,target:{type:'point',x,y}},'gaze'))return notify('The scene is still preparing. Try the look preview again.');}catch(error){return notify(error.message);}
   play();
  };
  $('gaze-guides').onchange=e=>{showGazeGuide=e.target.checked;};
  $('gaze-preview-x').onchange=e=>{if(numValid(e.target)){gazePreview.x=Number(e.target.value);runPreview(gazePreview.x,gazePreview.y);}};
  $('gaze-preview-y').onchange=e=>{if(numValid(e.target)){gazePreview.y=Number(e.target.value);runPreview(gazePreview.x,gazePreview.y);}};
  $('gaze-preview-pick').onclick=()=>startPick('Click on the canvas to preview gaze look-target.',(x,y)=>{gazePreview={x:round1(x),y:round1(y)};runPreview(gazePreview.x,gazePreview.y);});
  $('gaze-preview-run').onclick=()=>runPreview(gazePreview.x,gazePreview.y);
  $('gaze-preview-clear').onclick=()=>{try{if(runKernelAction(getController(),{type:'lookAt',actor:entry.actor,target:{type:'clear'}},'gaze'))play();}catch(error){notify(error.message);}};
  $('gaze-remove').onclick=()=>{
   const refs=[];
   for(const g of [d.behaviorGraph,...(d.actorBehaviors||[]).map(s=>s.graph)].filter(Boolean))for(const a of graphActionLists(g).flat())if(a?.type==='lookAt'&&(a.actor===selectedGaze||roleMayHold(d,a.actor,selectedGaze)))refs.push(a.type);
   if(refs.length)return notify('Remove lookAt actions targeting this actor first.');
   change(doc=>{doc.gaze=doc.gaze.filter(e=>e.actor!==selectedGaze);});
  };
 }

 /** Locomotion profiles tab */
 function renderLocomotion(fields,d){
  const list=d.locomotion||[];
  if(!list.some(e=>e.actor===selectedLoco))selectedLoco=list[0]?.actor||'';
  const entry=list.find(e=>e.actor===selectedLoco);
  const available=d.actors.filter(a=>!list.some(e=>e.actor===a.id));
  const actorObj=entry?d.actors.find(a=>a.id===entry.actor):null;
  const pack=actorObj?d.packs[actorObj.pack]:null;
  if(entry&&(locoPreview.x===null||locoPreview.y===null)){
   locoPreview={x:round1(Math.min(d.bounds.width-40,actorObj.transform.x+100)),y:round1(actorObj.transform.y)};
  }
  fields.innerHTML=`<h3>Locomotion profiles</h3><p class="note">Walking with authored clips and obstacle/circle avoidance (no Planck needed). Placement space moves the frame placement and ground line; targets are then feet positions.</p>`
   +renderPickBanner()
   +select('loco-selected','Profile',list.length?list.map(e=>[e.actor,(d.actors.find(a=>a.id===e.actor)?.name||e.actor)+' · '+e.mode]):[['','No locomotion profiles']],selectedLoco)
   +(available.length?select('loco-new-actor','Add profile for',available.map(a=>[a.id,a.name]),available[0].id)+button('loco-add','Add locomotion profile'):'<p class="note">Every actor already has a locomotion profile.</p>')
   +(entry?select('loco-mode','Movement mode',[['ground-x','Ground X (horizontal)'],['planar','Planar (2D + detour)'],['arc','Arc (orbit avoid circle)']],entry.mode)
    +`<div class="two-col">${input('loco-speed','Speed (px/s)',entry.speed,'number','min="1" max="1000" step="any" required')}${select('loco-clip','Walk clip',[['','Default (walk)'],...Object.keys(pack.clips).map(c=>[c,c])],entry.clip||'')}</div>`
    +`<div class="two-col">${input('loco-clearance','Clearance (px)',entry.clearance??'','number','min="0" max="500" step="any" placeholder="12"')}${input('loco-timeout','Timeout (s)',entry.timeout??'','number','min=".1" max="600" step="any" placeholder="None"')}</div>`
    +`<div class="two-col">${select('loco-space','Moves',[['pose','Root pose offset'],['placement','Placement and ground (feet)']],entry.space||'pose')}${select('loco-posture','Posture while away',[['','None'],...Object.keys(pack.clips).map(c=>[c,c])],entry.posture||'')}</div>`
    +(pack.spatial?input('loco-turn','Turn to face the walk (°/s)',entry.turn??'','number','min="1" max="2000" step="any" placeholder="Off"'):'')
    +(Object.keys(d.anchors||{}).length?`<fieldset class="kernel-sub"><legend>Anchor spots</legend><p class="note">Where this actor stands when it walks to an anchor. Leave blank to walk to the anchor itself (minus the stop distance).</p>${Object.keys(d.anchors).map((name,k)=>`<div class="two-col">${input('loco-spot-x-'+k,name+' · X',entry.spots?.[name]?.x??'','number','min="-10000" max="10000" step="any" placeholder="Anchor"')}${input('loco-spot-y-'+k,name+' · Y',entry.spots?.[name]?.y??'','number','min="-10000" max="10000" step="any" placeholder="Anchor"')}</div>${button('loco-spot-pick-'+k,'Pick spot for '+name)}`).join('')}</fieldset>`:'')
    +`<fieldset class="kernel-sub"><legend>Avoid circle (drawn on canvas)</legend><label class="face-auto"><input id="loco-avoid-enabled" type="checkbox" ${entry.avoid?'checked':''} ${entry.mode==='arc'?'disabled':''}>Enable avoid circle${entry.mode==='arc'?' (required for arc)':''}</label><label class="face-auto"><input id="loco-guides" type="checkbox" ${showAvoid?'checked':''}>Show walk guides on canvas (avoid circle, anchor spots, facing)</label>${entry.avoid?`<div class="two-col">${input('loco-avoid-x','Center X',entry.avoid.x,'number','min="-10000" max="10000" step="any" required')}${input('loco-avoid-y','Center Y',entry.avoid.y,'number','min="-10000" max="10000" step="any" required')}</div>${input('loco-avoid-radius','Radius (px)',entry.avoid.radius,'number','min="1" max="2000" step="any" required')}${button('loco-avoid-pick','Place center on canvas')}`:''}</fieldset>`
    +`<fieldset class="kernel-sub"><legend>Try walk now</legend><div class="two-col">${input('loco-preview-x','Goal X',locoPreview.x??0,'number','min="0" max="'+d.bounds.width+'" step="any"')}${input('loco-preview-y','Goal Y',locoPreview.y??0,'number','min="0" max="'+d.bounds.height+'" step="any"')}</div><div class="two-col">${button('loco-preview-pick','Pick & walk')}${button('loco-preview-walk','Walk to point')}</div>${button('loco-preview-cancel','Cancel walk')}</fieldset>`
    +button('loco-remove','Remove locomotion profile'):'');
  wirePickBanner(fields);
  const $=id=>fields.querySelector('#'+id);
  $('loco-selected').onchange=e=>{selectedLoco=e.target.value;locoPreview={x:null,y:null};rerender();};
  if($('loco-add'))$('loco-add').onclick=()=>{
   const actorId=$('loco-new-actor').value;
   const p=d.packs[d.actors.find(a=>a.id===actorId).pack];
   selectedLoco=actorId;
   locoPreview={x:null,y:null};
   change(doc=>{(doc.locomotion??=[]).push({actor:actorId,mode:'planar',speed:120,...(p.clips.walk?{clip:'walk'}:{})});});
  };
  if(!entry)return;
  const patch=fn=>change(doc=>{const item=doc.locomotion.find(e=>e.actor===selectedLoco);if(item)fn(item);});
  $('loco-mode').onchange=e=>patch(item=>{
   item.mode=e.target.value;
   if(item.mode==='arc'&&!item.avoid)item.avoid={x:Math.round(d.bounds.width/2),y:Math.round(d.bounds.height/2),radius:40};
  });
  $('loco-speed').onchange=e=>{if(!numValid(e.target))return notify('Speed must be 1..1000.');patch(item=>{item.speed=Number(e.target.value);});};
  $('loco-clip').onchange=e=>patch(item=>{if(e.target.value)item.clip=e.target.value;else delete item.clip;});
  $('loco-space').onchange=e=>patch(item=>{if(e.target.value==='placement')item.space='placement';else delete item.space;});
  $('loco-posture').onchange=e=>patch(item=>{if(e.target.value)item.posture=e.target.value;else delete item.posture;});
  if($('loco-turn'))$('loco-turn').onchange=e=>{if(e.target.value.trim()==='')return patch(item=>{delete item.turn;});if(!numValid(e.target))return notify('Turn rate must be 1..2000.');patch(item=>{item.turn=Number(e.target.value);});};
  // A walker keeps at most 16 anchor spots (the validator's limit); a new one past that is refused, edits are not.
  const setSpot=(name,spot)=>{const spots=getDocument().locomotion?.find(e=>e.actor===selectedLoco)?.spots||{};if(spot&&!Object.hasOwn(spots,name)&&Object.keys(spots).length>=16)return notify('A walker can have at most 16 anchor spots. Clear one first.');patch(item=>{if(spot)(item.spots??={})[name]=spot;else if(item.spots){delete item.spots[name];if(!Object.keys(item.spots).length)delete item.spots;}});};
  Object.keys(d.anchors||{}).forEach((name,k)=>{
   for(const axis of ['x','y'])$('loco-spot-'+axis+'-'+k).onchange=()=>{const x=$('loco-spot-x-'+k),y=$('loco-spot-y-'+k);if(x.value.trim()===''&&y.value.trim()==='')return setSpot(name,null);if(x.value.trim()===''||y.value.trim()===''||!numValid(x)||!numValid(y))return notify('Enter both X and Y for the spot, or clear both.');setSpot(name,{x:Number(x.value),y:Number(y.value)});};
   $('loco-spot-pick-'+k).onclick=()=>startPick('Click where this actor should stand for '+name+'.',(x,y)=>setSpot(name,{x:round1(x),y:round1(y)}));
  });
  for(const [id,key,msg] of [['loco-clearance','clearance','Clearance must be 0..500.'],['loco-timeout','timeout','Timeout must be 0.1..600.']]){
   $(id).onchange=e=>{if(e.target.value.trim()==='')return patch(item=>{delete item[key];});if(!numValid(e.target))return notify(msg);patch(item=>{item[key]=Number(e.target.value);});};
  }
  $('loco-avoid-enabled').onchange=e=>patch(item=>{
   if(e.target.checked)item.avoid={x:Math.round(d.bounds.width/2),y:Math.round(d.bounds.height/2),radius:40};
   else if(item.mode!=='arc')delete item.avoid;
  });
  $('loco-guides').onchange=e=>{showAvoid=e.target.checked;};
  if(entry.avoid){
   for(const [id,key] of [['loco-avoid-x','x'],['loco-avoid-y','y'],['loco-avoid-radius','radius']]){
    $(id).onchange=e=>{if(!numValid(e.target))return notify('Enter a valid avoid circle value.');patch(item=>{item.avoid[key]=Number(e.target.value);});};
   }
   $('loco-avoid-pick').onclick=()=>startPick('Click on the canvas to place the avoid circle center.',(x,y)=>patch(item=>{item.avoid={...item.avoid,x:round1(x),y:round1(y)};}));
  }
  const runWalk=(x,y)=>{
   if(!Number.isFinite(x)||!Number.isFinite(y))return notify('Pick or enter a walk goal first.');
   try{if(!runKernelAction(getController(),{type:'moveTo',actor:entry.actor,target:{type:'point',x,y}},'locomotion'))return notify('The scene is still preparing. Try the walk preview again.');}catch(error){return notify(error.message);}
   play();
  };
  $('loco-preview-x').onchange=e=>{if(numValid(e.target))locoPreview.x=Number(e.target.value);};
  $('loco-preview-y').onchange=e=>{if(numValid(e.target))locoPreview.y=Number(e.target.value);};
  $('loco-preview-pick').onclick=()=>startPick('Click on the canvas to walk this actor there.',(x,y)=>{locoPreview={x:round1(x),y:round1(y)};runWalk(locoPreview.x,locoPreview.y);});
  $('loco-preview-walk').onclick=()=>runWalk(locoPreview.x,locoPreview.y);
  $('loco-preview-cancel').onclick=()=>{try{if(runKernelAction(getController(),{type:'cancelMotion',actor:entry.actor},'locomotion'))play();}catch(error){notify(error.message);}};
  $('loco-remove').onclick=()=>{
   const refs=[];
   for(const g of [d.behaviorGraph,...(d.actorBehaviors||[]).map(s=>s.graph)].filter(Boolean))for(const a of graphActionLists(g).flat())if(['moveTo','cancelMotion'].includes(a?.type)&&(a.actor===selectedLoco||roleMayHold(d,a.actor,selectedLoco)))refs.push(a.type);
   if(refs.length)return notify('Remove moveTo/cancelMotion actions targeting this actor first.');
   change(doc=>{doc.locomotion=doc.locomotion.filter(e=>e.actor!==selectedLoco);});
  };
 }

 /** Anchors tab */
 function renderAnchors(fields,d){
  const anchors=d.anchors||{},names=Object.keys(anchors);
  if(!names.includes(selectedAnchor))selectedAnchor=names[0]||'';
  const current=anchors[selectedAnchor];
  fields.innerHTML=`<h3>Scene anchors</h3><p class="note">Named targets reusable across <code>lookAt</code>, <code>moveTo</code> and <code>contact</code> actions. Drag point anchor handles directly on the canvas.</p>`
   +renderPickBanner()
   +`<label class="face-auto"><input id="anchor-guides" type="checkbox" ${showAnchors?'checked':''}>Show anchor handles on canvas</label>`
   +select('anchor-selected','Anchor',names.length?names.map(n=>[n,`${n} · ${formatTarget(anchors[n])}`]):[['','No anchors yet']],selectedAnchor)
   +input('anchor-new-name','New anchor name','','text','placeholder="e.g. stageCenter"')
   +button('anchor-add','Add anchor')
   +(current?`<div id="anchor-target-fields">${renderTargetPicker(d,'anchor-target',current,['point','joint','prop','object'],{label:'Anchor target',allowTrigger:false,allowRoles:false})}</div>`+button('anchor-remove','Remove anchor'):'');
  wirePickBanner(fields);
  const $=id=>fields.querySelector('#'+id);
  $('anchor-guides').onchange=e=>{showAnchors=e.target.checked;};
  $('anchor-selected').onchange=e=>{selectedAnchor=e.target.value;rerender();};
  $('anchor-add').onclick=()=>{
   const name=$('anchor-new-name').value.trim();
   if(names.length>=128)return notify('Keep at most 128 anchors.');
   if(!safeId.test(name)||anchors[name])return notify('Use a unique anchor name starting with a letter.');
   selectedAnchor=name;
   change(doc=>{(doc.anchors??={})[name]={type:'point',x:Math.round(doc.bounds.width/2),y:Math.round(doc.bounds.height/2)};});
  };
  if(!current)return;
  wireTargetPicker(fields,d,'anchor-target',current,next=>change(doc=>{doc.anchors[selectedAnchor]=next;}),{allowTrigger:false,allowRoles:false,startPick,notify});
  $('anchor-remove').onclick=()=>{
   const refs=anchorReferences(d,selectedAnchor);
   if(refs.length)return notify('Remove anchor references first: '+refs.join(', '));
   change(doc=>{delete doc.anchors[selectedAnchor];for(const e of doc.locomotion||[])if(e.spots?.[selectedAnchor]){delete e.spots[selectedAnchor];if(!Object.keys(e.spots).length)delete e.spots;}});
  };
 }

 /** Live inspector tab */
 function renderLive(fields){
  liveCache={};
  fields.innerHTML=`<h3>Live kernel inspector</h3><p class="note">Inspect active roles, reservations, broadcast deliveries, walks, gaze springs, pending speech and routed outcomes while the scene runs.</p>`
   +`<div class="kernel-live-section"><h4>Roles</h4><div id="live-roles" class="kernel-live-body"></div></div>`
   +`<div class="kernel-live-section"><h4>Reservations</h4><div id="live-reservations" class="kernel-live-body"></div></div>`
   +`<div class="kernel-live-section"><h4>Pending deliveries</h4><div id="live-deliveries" class="kernel-live-body"></div></div>`
   +`<div class="kernel-live-section"><h4>Running timers</h4><div id="live-timers" class="kernel-live-body"></div></div>`
   +`<div class="kernel-live-section"><h4>Active walks</h4><div id="live-walks" class="kernel-live-body"></div></div>`
   +`<div class="kernel-live-section"><h4>Gaze springs</h4><div id="live-gaze" class="kernel-live-body"></div></div>`
   +`<div class="kernel-live-section"><h4>Pending speech</h4><div id="live-speech" class="kernel-live-body"></div></div>`
   +`<div class="kernel-live-section"><div class="kernel-log-head"><h4>Routed outcomes</h4><button id="kernel-log-clear" type="button" class="mini-button">Clear</button></div><ol id="kernel-outcome-log" class="kernel-log"></ol></div>`;
  fields.querySelector('#kernel-log-clear').onclick=()=>{outcomeLog=[];liveCache.log='';updateLivePanel(getController()?.frame?.());};
  updateLivePanel(getController()?.frame?.());
 }

 function setLiveSection(id,html,afterWire){
  const el=document.getElementById(id);
  if(!el)return;
  if(liveCache[id]===html)return;
  liveCache[id]=html;
  el.innerHTML=html;
  afterWire?.(el);
 }

 function updateLivePanel(frame){
  const c=getController();
  if(!document.getElementById('live-roles'))return;
  const g=c?.behaviors||c?.graph;
  const roles=frame?.behavior?.roles||g?.roles||null;
  setLiveSection('live-roles',roles&&Object.keys(roles).length
   ?Object.entries(roles).map(([k,v])=>`<div class="kernel-live-row"><strong>${esc(k)}</strong><span>${v?esc(v):'<em>unbound</em>'}</span></div>`).join('')
   :'<p class="note">No roles declared.</p>');

  const res=g?.reservations||[];
  setLiveSection('live-reservations',res.length
   ?res.map(r=>`<div class="kernel-live-row"><strong>${esc(r.id)}</strong><span>${r.roles.map((rn,idx)=>`${esc(rn)}=${esc(r.actors[idx])}`).join(', ')}</span></div>`).join('')
   :'<p class="note">No active reservations.</p>');

  const deliveries=[
   ...(g?.deliveries||[]).map(d=>({scope:'scene',due:d.due,time:g.time||0,actor:d.actor,event:d.event,id:d.id})),
   ...(c?.actorBehaviors?.scopes||[]).flatMap(s=>(s.runtime.deliveries||[]).map(d=>({scope:s.spec.actor,due:d.due,time:s.runtime.time||0,actor:d.actor,event:d.event,id:d.id}))),
  ].sort((a,b)=>a.due-b.due);
  setLiveSection('live-deliveries',deliveries.length
   ?deliveries.map(d=>`<div class="kernel-live-row"><strong>${esc(d.event)}</strong><span>→ ${esc(d.actor)} (${Math.max(0,d.due/1e6-d.time).toFixed(2)}s${d.id?', '+esc(d.id):''})</span></div>`).join('')
   :'<p class="note">No pending deliveries.</p>');
  const timers=[...(g?.timers||[]).map(t=>({scope:'scene',time:g.time||0,...t})),...(c?.actorBehaviors?.scopes||[]).flatMap(s=>(s.runtime.timers||[]).map(t=>({scope:s.spec.actor,time:s.runtime.time||0,...t})))];
  setLiveSection('live-timers',timers.length?timers.map(t=>`<div class="kernel-live-row"><strong>${esc(t.id)}</strong><span>${esc(t.scope)} → ${esc(t.event)} in ${Math.max(0,t.due/1e6-t.time).toFixed(2)}s</span></div>`).join(''):'<p class="note">No running timers.</p>');

  const live=kernelLive(c);
  const walks=live?.locomotion?.walks||{};
  const offsets=live?.locomotion?.offsets||{};
  const walkEntries=Object.entries(walks);
  const offsetEntries=Object.entries(offsets).filter(([a])=>!walks[a]);
  setLiveSection('live-walks',walkEntries.length||offsetEntries.length
   ?[
    ...walkEntries.map(([a,w])=>`<div class="kernel-live-row"><strong>${esc(a)}</strong><span>→ ${esc(formatTarget(w.target))} · ${Math.round(w.traveled)}/${Math.round(w.length)}px</span></div>`),
    ...offsetEntries.map(([a,o])=>`<div class="kernel-live-row"><strong>${esc(a)}</strong><span>offset (${round1(o.x)}, ${round1(o.y)})</span></div>`),
   ].join('')
   :'<p class="note">No active walks.</p>');

  const gazeState=live?.gaze||{};
  const gazeEntries=Object.entries(gazeState);
  setLiveSection('live-gaze',gazeEntries.length
   ?gazeEntries.map(([a,s])=>`<div class="kernel-live-row"><strong>${esc(a)}</strong><span>${s.target?esc(formatTarget(s.target)):'easing to neutral'} (${s.x.map(v=>Math.round(v)+'°').join(', ')})</span></div>`).join('')
   :'<p class="note">No active gaze.</p>');

  const speech=frame?.speech||Object.entries(c?.kernel?.speech||{}).map(([actor,s])=>({actor,...s}));
  setLiveSection('live-speech',speech.length
   ?speech.map(s=>`<div class="speech-card"><div class="kernel-live-row"><strong>${esc(s.actor)}</strong><code>${esc(s.id)}</code></div><p class="speech-text">${esc(s.text)}</p><button type="button" class="text-button" data-ack-speech="${esc(s.id)}">Acknowledge</button></div>`).join('')
   :'<p class="note">No pending speech acknowledgements.</p>',
   el=>{
    el.querySelectorAll('[data-ack-speech]').forEach(btn=>btn.onclick=()=>{
     const id=btn.dataset.ackSpeech;
     try{getController().dispatch('speech.continued',{id});play();}catch(err){notify(err.message);}
    });
   });

  setLiveSection('kernel-outcome-log',outcomeLog.length
   ?outcomeLog.map(item=>{
    const parts=[item.actor,item.id?'id='+item.id:'',item.contact?'contact='+item.contact:'',item.reason?'reason='+item.reason:'',item.error!=null?'err='+round1(item.error):'',item.prop?'prop='+item.prop:'',item.object?'object='+item.object:'',item.text?`"${item.text}"`:''].filter(Boolean);
    return `<li><span class="log-time">${item.time.toFixed(2)}s</span> <strong>${esc(item.type)}</strong>${parts.length?' · '+esc(parts.join(', ')):''}</li>`;
   }).join('')
   :'<li class="log-empty">No routed outcomes yet.</li>');
 }

 /** Draw anchor handles, locomotion avoid circles and gaze preview target on the SVG stage. */
 function updateGuides(frame,svg,activePage){
  if(!svg)return;
  let layer=svg.querySelector('[data-kernel-guides]');
  const doc=getDocument();
  const drawAnchors=showAnchors&&activePage==='anchors'&&doc.anchors&&Object.keys(doc.anchors).length>0;
  const drawAvoid=showAvoid&&activePage==='locomotion'&&(doc.locomotion||[]).some(e=>e.avoid);
  const walker=showAvoid&&activePage==='locomotion'?(doc.locomotion||[]).find(e=>e.actor===selectedLoco):null;
  const walkerActor=walker&&doc.actors.find(a=>a.id===walker.actor),walkerPack=walkerActor&&doc.packs[walkerActor.pack];
  const drawSpots=!!walker&&Object.keys(walker.spots||{}).some(name=>doc.anchors?.[name]);
  const drawBand=!!walker?.turn&&!!walkerPack?.spatial&&!!frame?.actors?.some(a=>a.id===walker.actor);
  const drawGaze=showGazeGuide&&activePage==='gaze'&&selectedGaze&&gazePreview.x!==null&&gazePreview.y!==null;
  if(!drawAnchors&&!drawAvoid&&!drawGaze&&!drawSpots&&!drawBand){layer?.remove();return;}
  if(!layer){
   layer=document.createElementNS('http://www.w3.org/2000/svg','g');
   layer.dataset.kernelGuides='';
   svg.append(layer);
  }
  const chunks=[];
  if(drawAvoid){
   for(const e of doc.locomotion||[]){
    if(!e.avoid)continue;
    const active=e.actor===selectedLoco;
    const cx=dragHandle?.kind==='avoid'&&dragHandle.actor===e.actor?dragHandle.x:e.avoid.x;
    const cy=dragHandle?.kind==='avoid'&&dragHandle.actor===e.actor?dragHandle.y:e.avoid.y;
    const r=e.avoid.radius,clr=e.clearance??12;
    const color=active?'#c94d3b':'#8a7e95';
    chunks.push(`<g data-avoid-guide="${esc(e.actor)}">`
     +`<circle cx="${cx}" cy="${cy}" r="${r+clr}" fill="none" stroke="${color}" stroke-width="1" stroke-dasharray="3 4" opacity=".45" pointer-events="none"/>`
     +`<circle cx="${cx}" cy="${cy}" r="${r}" fill="${color}" fill-opacity=".10" stroke="${color}" stroke-width="1.6" stroke-dasharray="5 3" pointer-events="none"/>`
     +`<circle cx="${cx}" cy="${cy}" r="6" fill="#fff" stroke="${color}" stroke-width="2" data-avoid-handle="${esc(e.actor)}" style="cursor:move"/>`
     +`<text x="${cx+9}" y="${cy-8}" font-size="10" fill="${color}" pointer-events="none">avoid: ${esc(e.actor)}</text>`
     +`</g>`);
   }
  }
  // Where the selected walker stands for each anchor: a foot mark joined to the anchor it serves.
  if(drawSpots){
   for(const [name,spot] of Object.entries(walker.spots||{})){
    const t=doc.anchors?.[name];if(!t)continue;
    const anchor=t.type==='point'?{x:t.x,y:t.y}:(frame?resolveTarget(doc,frame,t):null);
    chunks.push(`<g data-spot-guide="${esc(name)}" pointer-events="none">`
     +(anchor?`<path d="M${anchor.x} ${anchor.y}L${spot.x} ${spot.y}" stroke="#3a7d7c" stroke-width="1.2" stroke-dasharray="2 3" fill="none"/>`:'')
     +`<ellipse cx="${spot.x}" cy="${spot.y}" rx="9" ry="3.5" fill="#3a7d7c" fill-opacity=".18" stroke="#3a7d7c" stroke-width="1.5"/>`
     +`<text x="${spot.x+11}" y="${spot.y+12}" font-size="10" fill="#3a7d7c">${esc(walker.actor)} · ${esc(name)}</text>`
     +`</g>`);
   }
  }
  // Turn-to-face: a floor dial at the walker's feet. The shaded wedges are the edge-on profile band the
  // walker never holds; the needle is the root yaw on screen (0° faces the viewer).
  if(drawBand){
   // Drawn at the ground point the walker is measured from: a placement-space walk moves the frame
   // placement and ground line, a pose-space walk only the live offset.
   const f=frame.actors.find(a=>a.id===walker.actor),p=f.placement||walkerActor.transform,yaw=f.pose?.[rootJoint(walkerPack)+'.yaw']??0;
   const o=walker.space==='placement'?null:kernelLive(getController())?.locomotion?.offsets?.[walker.actor];
   const t={x:p.x+(o?.x||0),y:(f.groundY??walkerActor.groundY??p.y)+(o?.y||0),scale:p.scale};
   const rx=30*Math.abs(t.scale||1),ry=rx*.38,at=deg=>[t.x+rx*Math.sin(deg*Math.PI/180),t.y+ry*Math.cos(deg*Math.PI/180)];
   const wedge=side=>{const pts=[];for(let d=90-PROFILE;d<=90+PROFILE+1e-9;d+=4)pts.push(at(side*d));return `M${t.x} ${t.y}`+pts.map(([x,y])=>`L${x.toFixed(1)} ${y.toFixed(1)}`).join('')+'Z';};
   const edge=Math.abs(Math.abs(((yaw%360)+540)%360-180)-90)<PROFILE,[nx,ny]=at(yaw);
   chunks.push(`<g data-band-guide="${esc(walker.actor)}" data-edge-on="${edge}" pointer-events="none">`
    +`<ellipse cx="${t.x}" cy="${t.y}" rx="${rx}" ry="${ry}" fill="none" stroke="#8a7e95" stroke-width="1" opacity=".6"/>`
    +`<path d="${wedge(1)}${wedge(-1)}" fill="#c94d3b" fill-opacity=".16"/>`
    +`<path d="M${t.x} ${t.y}L${nx.toFixed(1)} ${ny.toFixed(1)}" stroke="${edge?'#c94d3b':'#2f74c0'}" stroke-width="2" stroke-linecap="round"/>`
    +`<text x="${t.x+rx+4}" y="${t.y+3}" font-size="10" fill="#8a7e95">facing ${Math.round(((yaw%360)+540)%360-180)}°</text>`
    +`</g>`);
  }
  if(drawAnchors){
   for(const [name,t] of Object.entries(doc.anchors||{})){
    const isPoint=t.type==='point';
    const pos=isPoint
     ?(dragHandle?.kind==='anchor'&&dragHandle.name===name?{x:dragHandle.x,y:dragHandle.y}:{x:t.x,y:t.y})
     :(frame?resolveTarget(doc,frame,t):null);
    if(!pos)continue;
    const active=name===selectedAnchor;
    const color=active?'#7351bd':'#3a7d7c';
    const handleAttr=isPoint?`data-anchor-handle="${esc(name)}" style="cursor:move"`:'pointer-events="none"';
    chunks.push(`<g data-anchor-guide="${esc(name)}">`
     +`<path d="M${pos.x} ${pos.y-8}L${pos.x+8} ${pos.y}L${pos.x} ${pos.y+8}L${pos.x-8} ${pos.y}Z" fill="${active?'#eee8f8':'#fff'}" stroke="${color}" stroke-width="2" ${handleAttr}/>`
     +`<circle cx="${pos.x}" cy="${pos.y}" r="2.2" fill="${color}" pointer-events="none"/>`
     +`<text x="${pos.x+10}" y="${pos.y+3}" font-size="10" font-weight="${active?'700':'500'}" fill="${color}" pointer-events="none">${esc(name)}</text>`
     +`</g>`);
   }
  }
  if(drawGaze){
   const entry=(doc.gaze||[]).find(e=>e.actor===selectedGaze);
   const a=entry&&doc.actors.find(x=>x.id===entry.actor);
   const f=frame?.actors?.find(x=>x.id===entry?.actor);
   const gx=dragHandle?.kind==='gaze'?dragHandle.x:gazePreview.x;
   const gy=dragHandle?.kind==='gaze'?dragHandle.y:gazePreview.y;
   let origin=a?{x:a.transform.x,y:a.transform.y}:null;
   if(entry&&a&&f){
    const pack=doc.packs[a.pack];
    const j=(pack.spatial?spatialKinematics(pack,f.pose):forwardKinematics(pack.joints,f.pose))[entry.joint];
    if(j){
     const t=f.placement||a.transform,rad=t.rotation*Math.PI/180;
     origin={x:t.x+t.scale*(j.x*Math.cos(rad)-j.y*Math.sin(rad)),y:t.y+t.scale*(j.x*Math.sin(rad)+j.y*Math.cos(rad))};
    }
   }
   chunks.push(`<g data-gaze-guide="${esc(selectedGaze)}">`
    +(origin?`<line x1="${origin.x}" y1="${origin.y}" x2="${gx}" y2="${gy}" stroke="#2f74c0" stroke-width="1.5" stroke-dasharray="4 3" pointer-events="none"/>`:'')
    +`<circle cx="${gx}" cy="${gy}" r="7" fill="#fff" fill-opacity=".85" stroke="#2f74c0" stroke-width="2" data-gaze-preview-handle="" style="cursor:move"/>`
    +`<path d="M${gx-10} ${gy}h20M${gx} ${gy-10}v20" stroke="#2f74c0" stroke-width="1.2" pointer-events="none"/>`
    +`</g>`);
  }
  const html=chunks.join('');
  if(layer._lastHtml!==html){layer._lastHtml=html;layer.innerHTML=html;}
 }

 function handlePointerDown(e,toScenePoint){
  if(pickState){
   const p=toScenePoint(e.clientX,e.clientY);
   const doc=getDocument();
   const x=Math.max(0,Math.min(doc.bounds.width,p.x)),y=Math.max(0,Math.min(doc.bounds.height,p.y));
   const cb=pickState.onPick;
   pickState=null;
   const stage=document.getElementById('stage');
   if(stage)stage.classList.remove('kernel-picking');
   cb(x,y);
   rerender();
   return true;
  }
  const anchorEl=e.target.closest?.('[data-anchor-handle]');
  if(anchorEl){
   const name=anchorEl.dataset.anchorHandle;
   const t=getDocument().anchors?.[name];
   if(t?.type==='point'){
    selectedAnchor=name;
    dragHandle={kind:'anchor',name,x:t.x,y:t.y,moved:false};
    return true;
   }
  }
  const avoidEl=e.target.closest?.('[data-avoid-handle]');
  if(avoidEl){
   const actor=avoidEl.dataset.avoidHandle;
   const entry=getDocument().locomotion?.find(item=>item.actor===actor);
   if(entry?.avoid){
    selectedLoco=actor;
    dragHandle={kind:'avoid',actor,x:entry.avoid.x,y:entry.avoid.y,moved:false};
    return true;
   }
  }
  const gazeEl=e.target.closest?.('[data-gaze-preview-handle]');
  if(gazeEl){
   dragHandle={kind:'gaze',x:gazePreview.x??0,y:gazePreview.y??0,moved:false};
   return true;
  }
  return false;
 }

 function handlePointerMove(e,toScenePoint){
  if(!dragHandle)return false;
  const p=toScenePoint(e.clientX,e.clientY);
  const doc=getDocument();
  dragHandle.x=round1(Math.max(0,Math.min(doc.bounds.width,p.x)));
  dragHandle.y=round1(Math.max(0,Math.min(doc.bounds.height,p.y)));
  dragHandle.moved=true;
  if(dragHandle.kind==='gaze'){
   gazePreview={x:dragHandle.x,y:dragHandle.y};
   try{if(selectedGaze&&runKernelAction(getController(),{type:'lookAt',actor:selectedGaze,target:{type:'point',x:dragHandle.x,y:dragHandle.y}},'gaze'))play();}catch(error){notify(error.message);}
  }
  return true;
 }

 function handlePointerUp(){
  if(!dragHandle)return false;
  const h=dragHandle;
  dragHandle=null;
  if(h.kind==='anchor'){
   if(h.moved)change(doc=>{if(doc.anchors?.[h.name]?.type==='point')doc.anchors[h.name]={type:'point',x:h.x,y:h.y};});
   else rerender();
  }else if(h.kind==='avoid'){
   if(h.moved)change(doc=>{const item=doc.locomotion?.find(e=>e.actor===h.actor);if(item?.avoid)item.avoid={...item.avoid,x:h.x,y:h.y};});
   else rerender();
  }else if(h.kind==='gaze'){
   rerender();
  }
  return true;
 }

 return {
  attachController,
  startPick,
  cancelPick,
  renderPickBanner,
  wirePickBanner,
  renderRoles,
  renderGaze,
  renderLocomotion,
  renderAnchors,
  renderLive,
  updateLivePanel,
  updateGuides,
  handlePointerDown,
  handlePointerMove,
  handlePointerUp,
  isCapturingPointer:()=>!!pickState||!!dragHandle,
  getOutcomeLog:()=>outcomeLog,
 };
}
