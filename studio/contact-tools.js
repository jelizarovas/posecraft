import {spatialKinematics} from '../src/spatial.js';
import {assertDocument} from '../src/schema.js';
import {
 commonChainsForRef,
 commonClipsForRef,
 commonJointsForRef,
 roleRef,
 syncKernelFeatures,
} from './kernel-features.js';
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const label=v=>v.replace(/([a-z])([A-Z])/g,'$1 $2').replaceAll('-',' ');
const set=(path,value)=>({op:'set',path,value});
const eventName=/^[a-zA-Z][a-zA-Z0-9_.-]{0,63}$/;

export function createContactTools({getDocument,getFrame,commit}){
 let chosen=null,showGuides=true;
 const doc=()=>getDocument();
 const chains=ref=>commonChainsForRef(doc(),ref);
 function point(actor,end){const f=getFrame().actors.find(a=>a.id===actor.id),p=doc().packs[actor.pack],w=p.spatial?spatialKinematics(p,f.pose)[end]:f.world[end],t=f.placement||actor.transform,r=t.rotation*Math.PI/180;return {x:+(t.x+t.scale*(w.x*Math.cos(r)-w.y*Math.sin(r))).toFixed(2),y:+(t.y+t.scale*(w.x*Math.sin(r)+w.y*Math.cos(r))).toFixed(2)};}
 let errorTarget;
 function write(items){
  if(JSON.stringify(items)===JSON.stringify(doc().contacts||[]))return;
  const next=structuredClone(doc());
  next.contacts=items;
  const baseFeatures=(next.requiredFeatures||[]).filter(f=>f!=='contact-targets');
  next.requiredFeatures=[...new Set([...baseFeatures,'contacts',...(items.some(c=>['object','prop'].includes(c.target.type)||c.fadeIn!==undefined||c.fadeOut!==undefined)?['contact-targets']:[])])];
  syncKernelFeatures(next);
  try{
   assertDocument(next);
   const commands=[set(['contacts'],next.contacts),next.requiredFeatures===undefined?{op:'delete',path:['requiredFeatures']}:set(['requiredFeatures'],next.requiredFeatures)];
   commit(commands);
  }catch(e){if(errorTarget)errorTarget.textContent=e.message;}
 }
 function render(target,actor){
  const d=doc();
  // Show concrete contacts for this actor AND role-bound contacts so `$role.*` contacts remain reachable.
  const items=(d.contacts||[]).filter(c=>c.actor===actor.id||roleRef.test(c.actor));
  const actorChoices=chains(actor.id);
  if(!items.some(c=>c.id===chosen))chosen=items[0]?.id;
  const contact=items.find(c=>c.id===chosen);
  const options=(values,value)=>values.map(([id,text])=>`<option value="${esc(id)}" ${id===value?'selected':''}>${esc(text)}</option>`).join('');
  const select=(id,title,values,value)=>`<label class="field">${title}<select id="contact-${id}">${options(values,value)}</select></label>`;
  const number=(id,title,value,min,max,step=1,extra='')=>`<label class="field">${title}<input id="contact-${id}" type="number" value="${esc(value)}" min="${min}" max="${max}" step="${step}" ${extra}></label>`;
  const text=(id,title,value,extra='')=>`<label class="field">${title}<input id="contact-${id}" type="text" value="${esc(value)}" ${extra}></label>`;

  target.innerHTML=`<div class="contact-heading"><strong>Contacts & grips</strong><button id="contact-add" ${actorChoices.length?'':'disabled'} title="Hold a hand or foot at its current position"><span class="material-symbols-outlined" aria-hidden="true">add</span>Add</button></div>${items.length?select('select','Contact',items.map(c=>[c.id,roleRef.test(c.actor)?`${c.name} (${c.actor})`:c.name]),chosen):'<p class="note">Add a contact to plant a foot or keep a hand on a handle. The two connected bones follow the target.</p>'}${!actorChoices.length?'<p class="note">This actor needs a chain of three connected joints with nonzero bone lengths.</p>':''}`;
  target.querySelector('#contact-add').onclick=()=>{const chain=actorChoices.find(c=>/leftFoot/i.test(c.end))||actorChoices.find(c=>/Wrist|Hand/.test(c.end))||actorChoices[0];if(!chain)return;let n=1;while(doc().contacts?.some(c=>c.id==='contact-'+n))n++;chosen='contact-'+n;write([...(doc().contacts||[]),{id:chosen,name:label(chain.end)+' contact',enabled:true,actor:actor.id,chain,target:{type:'point',...point(actor,chain.end)},bend:1,weight:1,start:0,end:180}]);};
  if(!contact)return;

  const roles=Object.keys(d.behaviorGraph?.roles||{});
  const endpointOptions=[
   ...d.actors.filter(a=>chains(a.id).length>0).map(a=>[a.id,a.name]),
   ...roles.filter(r=>chains('$role.'+r).length>0).map(r=>['$role.'+r,'Role · $role.'+r]),
  ];
  const choices=chains(contact.actor);
  const clipChoices=commonClipsForRef(d,contact.actor);
  const bound=contact.target.type!=='point';
  const targetIsJoint=contact.target.type==='joint';
  const targetJoints=targetIsJoint?commonJointsForRef(d,contact.target.actor):[];
  const targetValue=contact.target.type==='object'?'@object/'+contact.target.object:contact.target.type==='prop'?'@prop/'+contact.target.prop:contact.target.actor||'';
  const targetOptions=[
   ['','Scene point'],
   ...d.actors.map(a=>[a.id,'Character joint · '+a.name]),
   ...roles.filter(r=>commonJointsForRef(d,'$role.'+r).length>0).map(r=>['$role.'+r,'Role joint · $role.'+r]),
   ...(d.objects||[]).map(o=>['@object/'+o.id,'Shared object · '+o.name]),
   ...(d.props||[]).map(p=>['@prop/'+p.id,'Prop · '+p.name]),
  ];
  const isGraphGate=contact.gate==='graph';

  target.insertAdjacentHTML('beforeend',
   `<div class="contact-tabs"><button id="contact-enabled" aria-pressed="${contact.enabled}">${contact.enabled?'Enabled':'Disabled'}</button><label class="face-auto"><input id="contact-guides" type="checkbox" ${showGuides?'checked':''}>Show targets</label></div>`
   +select('actor','Reaching actor or role',endpointOptions,contact.actor)
   +select('end','Hand or foot',choices.map(c=>[c.end,label(c.end)]),contact.chain.end)
   +`<p class="note">${esc(label(contact.chain.upper))} → ${esc(label(contact.chain.lower))} → ${esc(label(contact.chain.end))}</p>`
   +select('target-actor','Hold onto',targetOptions,targetValue)
   +(targetIsJoint?select('target-joint','Target joint',targetJoints.map(j=>[j.id,label(j.id)]),contact.target.joint):'')
   +`<div class="two-col">${number('x',bound?'Offset X':'Target X',contact.target.x??contact.target.offsetX??0,bound?-1000:-10000,bound?1000:10000,.5)}${number('y',bound?'Offset Y':'Target Y',contact.target.y??contact.target.offsetY??0,bound?-1000:-10000,bound?1000:10000,.5)}</div>`
   +(!bound&&!roleRef.test(contact.actor)?'<button id="contact-capture" class="text-button">Use current hand / foot position</button>':'')
   +`<div class="two-col">${select('bend','Knee / elbow side',[['1','Side A'],['-1','Side B']],String(contact.bend))}${number('weight','Strength',contact.weight,0,1,.05)}</div>`
   +select('clip','During animation',[['','Every animation'],...clipChoices.map(id=>[id,label(id)])],contact.clip||'')
   +`<div class="two-col">${number('start','Start, seconds',contact.start,0,180,.05)}${number('end-time','End, seconds',contact.end,0,180,.05)}</div>`
   +`<div class="two-col">${number('fade-in','Fade in, seconds',contact.fadeIn??0,0,contact.end-contact.start,.05)}${number('fade-out','Fade out, seconds',contact.fadeOut??0,0,contact.end-contact.start,.05)}</div>`
   +number('period','Repeat every, seconds · 0 = off',contact.period||0,0,180,.1)
   +`<fieldset class="kernel-sub"><legend>Graph gating & satisfaction</legend>${select('gate','Activation gate',[['window','Time window (default)'],['graph','Graph action (switchable)']],contact.gate||'window')}${number('threshold','Satisfaction threshold (px)',contact.threshold??'',0,1000,'any','placeholder="3"')}${isGraphGate?`<div class="two-col">${number('timeout','Timeout (s)',contact.timeout??'',.1,600,'any','placeholder="1"')}${text('on-satisfied','On satisfied event',contact.onSatisfied||'','placeholder="contact.satisfied"')}</div>`:'<p class="note">Switch gate to Graph action to toggle this contact from behavior graphs and emit satisfaction or timeout outcomes.</p>'}</fieldset>`
   +`<p id="contact-error" class="note" role="alert"></p><p id="contact-readout" class="note" role="status"></p><p class="note">Times repeat with the source clip. Joint limits stay in force. Unreachable targets show an orange gap. Contacts do not move the torso.</p><button id="contact-delete" class="text-button">Remove contact</button>`);

  errorTarget=target.querySelector('#contact-error');
  const patch=change=>write(doc().contacts.map(c=>{
   if(c.id!==chosen)return c;
   const next={...c,...change};
   for(const k of ['clip','period','gate','threshold','timeout','onSatisfied'])if(next[k]===undefined||next[k]===''||k==='period'&&!next[k])delete next[k];
   return next;
  }));

  target.querySelector('#contact-select').onchange=e=>{chosen=e.target.value;render(target,actor);};
  target.querySelector('#contact-enabled').onclick=()=>patch({enabled:!contact.enabled});
  target.querySelector('#contact-guides').onchange=e=>{showGuides=e.target.checked;};
  target.querySelector('#contact-actor').onchange=e=>{
   const nextActor=e.target.value;
   const nextChains=chains(nextActor);
   const nextClips=commonClipsForRef(doc(),nextActor);
   const chain=nextChains.find(c=>c.upper===contact.chain.upper&&c.lower===contact.chain.lower&&c.end===contact.chain.end)||nextChains[0];
   if(!chain){if(errorTarget)errorTarget.textContent='Selected actor or role candidates share no compatible 3-joint chain.';return;}
   patch({actor:nextActor,chain,...(contact.clip&&!nextClips.includes(contact.clip)?{clip:undefined}:{})});
  };
  target.querySelector('#contact-end').onchange=e=>patch({chain:choices.find(c=>c.end===e.target.value)});
  target.querySelector('#contact-target-actor').onchange=e=>{
   const value=e.target.value,offsets={offsetX:contact.target.offsetX??0,offsetY:contact.target.offsetY??0};
   if(value.startsWith('@object/'))return patch({target:{type:'object',object:value.slice(8),...offsets}});
   if(value.startsWith('@prop/'))return patch({target:{type:'prop',prop:value.slice(6),...offsets}});
   if(!value)return patch({target:{type:'point',...point(actor,contact.chain.end)}});
   const joints=commonJointsForRef(doc(),value);
   if(!joints.length){if(errorTarget)errorTarget.textContent='Selected target candidates share no common joint.';return;}
   patch({target:{type:'joint',actor:value,joint:joints.some(j=>j.id===contact.target.joint)?contact.target.joint:joints[0].id,...offsets}});
  };
  if(targetIsJoint)target.querySelector('#contact-target-joint').onchange=e=>patch({target:{...contact.target,joint:e.target.value}});
  if(!bound&&!roleRef.test(contact.actor))target.querySelector('#contact-capture').onclick=()=>patch({target:{type:'point',...point(actor,contact.chain.end)}});
  for(const axis of ['x','y'])target.querySelector('#contact-'+axis).onchange=e=>{if(e.target.value.trim()&&e.target.reportValidity())patch({target:{...contact.target,[bound?'offset'+axis.toUpperCase():axis]:+e.target.value}});};
  for(const [id,key]of [['bend','bend'],['weight','weight'],['start','start'],['end-time','end'],['period','period'],['fade-in','fadeIn'],['fade-out','fadeOut']])target.querySelector('#contact-'+id).onchange=e=>{if(e.target.value.trim()&&e.target.reportValidity())patch({[key]:+e.target.value});};
  target.querySelector('#contact-clip').onchange=e=>patch({clip:e.target.value});
  target.querySelector('#contact-gate').onchange=e=>{
   const v=e.target.value;
   if(v==='graph')patch({gate:'graph'});
   else patch({gate:undefined,timeout:undefined,onSatisfied:undefined});
  };
  target.querySelector('#contact-threshold').onchange=e=>{
   if(e.target.value.trim()==='')return patch({threshold:undefined});
   if(e.target.reportValidity())patch({threshold:+e.target.value});
  };
  if(isGraphGate){
   target.querySelector('#contact-timeout').onchange=e=>{
    if(e.target.value.trim()==='')return patch({timeout:undefined});
    if(e.target.reportValidity())patch({timeout:+e.target.value});
   };
   target.querySelector('#contact-on-satisfied').onchange=e=>{
    const v=e.target.value.trim();
    if(!v)return patch({onSatisfied:undefined});
    if(!eventName.test(v)){if(errorTarget)errorTarget.textContent='Enter a valid event name.';return;}
    patch({onSatisfied:v});
   };
  }
  target.querySelector('#contact-delete').onclick=()=>write(doc().contacts.filter(c=>c.id!==chosen));
 }
 function update(frame,svg,active){
  const status=document.getElementById('contact-readout'),c=frame.contacts?.find(c=>c.id===chosen);if(status)status.textContent=!c?'Waiting for preview…':!c.active?({'target-unavailable':'Target is unavailable','self-owned-object':'Inactive while this actor owns the object','self-attached-prop':'Inactive while artwork follows this actor',weight:'Contact strength is zero'}[c.reason]||'Outside active window or disabled'):`Target gap: ${c.error.toFixed(1)} px${c.limited?' · limited by reach or joint range':''}`;
  let g=svg?.querySelector('[data-contact-guides]');if(!active||!showGuides){g?.remove();return;}if(!svg)return;if(!g){g=document.createElementNS('http://www.w3.org/2000/svg','g');g.dataset.contactGuides='';g.setAttribute('pointer-events','none');svg.append(g);}
  const points=(frame.contacts||[]).filter(c=>c.active&&c.target&&c.actual);g.innerHTML=points.map(c=>{const color=c.error>2?'#e78b35':'#6b55b4';return `<g data-contact-guide="${esc(c.id)}" stroke="${color}" stroke-width="1.5" fill="none"><path d="M${c.actual.x} ${c.actual.y}L${c.target.x} ${c.target.y}" stroke-dasharray="3 3"/><circle cx="${c.target.x}" cy="${c.target.y}" r="6"/><path d="M${c.target.x-9} ${c.target.y}h18M${c.target.x} ${c.target.y-9}v18"/><circle cx="${c.actual.x}" cy="${c.actual.y}" r="2" fill="${color}"/></g>`;}).join('');
 }
 return {render,update};
}
