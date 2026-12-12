import {projectMap} from '../src/map.js';
import {mapPropArtBounds} from '../src/map-depth.js';
import {drawGuard,preloadGuards} from './adventure-guards.js';
import {drawSupply,drawSupplyIcon,preloadSupplies} from './adventure-supplies.js';
import {expedition,sites,camps,supplies,destinations} from './map-adventure.js';
import portraitsURL from './adventure-portraits.webp';

const icon=kind=>`<canvas width="72" height="72" data-icon="${kind}" aria-hidden="true"></canvas>`;
const amounts=(values,prefix='')=>Object.entries(values).map(([kind,value])=>
  `<span class="amount" role="img" title="${kind}" aria-label="${prefix}${value} ${kind}">${icon(kind)}${prefix}${value}</span>`).join('');
const row=(label,values)=>`<div class="ledger"><span>${label}</span>${amounts(values)}</div>`;

async function loadIcons(){
  const portraits=new Image();portraits.src=portraitsURL;
  await Promise.all([portraits.decode(),preloadGuards(),preloadSupplies(),document.fonts.load('700 14px Roboto').catch(()=>{})]);
  const icons=new Map();
  for(const [index,kind] of ['scouts','riders','home','gold','wood','stone'].entries()){
    const image=document.createElement('canvas');image.width=image.height=72;
    const context=image.getContext('2d');
    if(index<3)context.drawImage(portraits,index*72,0,72,72,0,0,72,72);
    else {context.scale(3,3);drawSupplyIcon(context,kind);}
    icons.set(kind,image);
  }
  return icons;
}

function illustration(kind,power){
  const image=document.createElement('canvas');image.width=144;image.height=150;
  const context=image.getContext('2d');context.scale(3,3);context.translate(24,44);
  if(camps.some(camp=>camp.id===kind))drawGuard(context,kind);
  else drawSupply(context,kind);
  if(power){
    context.beginPath();context.arc(15,-35,7.5,0,Math.PI*2);context.fillStyle='#783620';context.fill();
    context.strokeStyle='#ffe8b8';context.lineWidth=.85;context.stroke();context.fillStyle='#fffaf0';
    context.textAlign='center';context.font='700 9px Roboto, Arial';context.fillText(String(power),15,-32);
  }
  return image;
}

export async function mountAdventure(view,map,items,canRide,saved){
  const icons=await loadIcons();
  function fill(element,html){
    element.innerHTML=html;
    for(const target of element.querySelectorAll('[data-icon]')){
      target.getContext('2d').drawImage(icons.get(target.dataset.icon),0,0,72,72);
    }
  }
  const game=expedition(saved?.game),images=new Map(),hud=document.createElement('section');
  let mounted=canRide&&saved?.mounted!==false,timer,disposed=false;
  hud.className='expedition';hud.setAttribute('aria-label','Expedition');
  fill(hud,`<div class="stores"></div><div class="actions">
    <button data-go="atlas">${icon('home')}Places</button>
    ${canRide?`<button data-go="ride"></button>`:''}<button data-go="day"></button></div>
    <aside hidden></aside><output aria-live="polite"></output>`);
  document.body.append(hud);
  const canvas=document.querySelector('#game canvas[role=application]');
  const panel=hud.querySelector('aside'),notice=hud.querySelector('output'),ride=hud.querySelector('[data-go=ride]');
  function refresh(){
    fill(hud.querySelector('.stores'),`<div>${amounts(game.bag)}</div><div>${amounts(game.troops)}<strong>Power ${game.power()}</strong></div>`);
    hud.querySelector('[data-go=day]').textContent=`Day ${game.day}`;
    if(ride)fill(ride,icon('riders')+(mounted?'Dismount':'Mount'));
    for(const item of items)item.hidden=!item.overlay&&game.claimed.has(item.id);
  }
  function announce({text,gain}){
    clearTimeout(timer);fill(notice,text+(gain?amounts(gain,'+'):''));
    timer=setTimeout(()=>notice.replaceChildren(),2700);
  }
  function close(){panel.hidden=true;panel.replaceChildren();}
  function show(title,html,mark){
    notice.replaceChildren();fill(panel,`<header>${mark?icon(mark):''}<h2>${title}</h2><button data-go="close" aria-label="Close">×</button></header>${html}`);
    panel.hidden=false;panel.scrollTop=0;
  }
  function atlas(){
    const places=[...sites,...camps.filter(place=>!game.claimed.has(place.id))];
    const goals=sites.filter(place=>!place.unit),owned=goals.filter(place=>game.claimed.has(place.id)).length;
    show('Places',`<p>${owned===goals.length?'Valley secured!':`${owned} of ${goals.length} sites secured`}</p>`+places.map(place=>
      `<button class="destination" data-go="${place.id}">${icon(place.mark??place.id)}${place.name}<small>${!place.mark?`Power ${place.power}`:place.unit?'Recruit':game.claimed.has(place.id)?'Yours':place.mark==='home'?'Base':'Income'}</small></button>`).join(''));
  }
  function visit(place){
    if(disposed)return;
    if(place.reward&&!place.power){
      const result=game.act(place);if(result){refresh();announce(result);}return;
    }
    const option=game.offer(place);
    const details=[
      option.detail&&`<p>${option.detail}</p>`,
      option.required&&`<div class="ledger"><span>Party power</span><b>${game.power()} / ${option.required}</b></div>`,
      option.reward&&row('Spoils',option.reward),
      option.daily&&row('Daily income',option.daily),
      option.cost&&row('Cost',option.cost),
    ].filter(Boolean).join('');
    const recruit=option.disabled&&place.reward;
    show(place.name,details+(recruit?'<button class="confirm" data-go="cottage-west">Recruit at Trail Lodge</button>':
      option.label?`<button class="confirm" data-go="${option.travel?.id??'act'}" ${option.disabled?'disabled':''}>${option.label}</button>`:''),place.mark??place.id);
    if(option.travel||!option.label)return;
    const at=view.controller.actorPosition('hero');
    panel.querySelector('[data-go=act]').onclick=()=>{
      const now=view.controller.actorPosition('hero');
      if(Math.hypot(at.x-now.x,at.y-now.y)>.35){close();return;}
      const result=game.act(place);if(!result)return;
      refresh();if(place.unit)visit(place);else close();announce(result);
    };
  }
  async function travel(place,gait='run'){
    close();view.followActor('hero');
    try{
      if(place.mark){await view.moveTo('hero',place.id,{gait});return;}
      if(game.claimed.has(place.id))return;
      const target={x:place.x,y:place.y};
      await view.moveTo('hero',place.approach??target,{gait,allowClimb:true});
      if(!disposed&&place.approach)await view.controller.faceTo('hero',target);
      if(!disposed)visit(place);
    }catch(error){if(!disposed&&error.name!=='AbortError')announce({text:'No clear path to that spot'});}
  }
  function onEvent(event){
    if(event.actor!=='hero'||disposed)return;
    if(event.type==='map.move.started')close();
    if(event.type==='map.object.interacted'){
      const place=destinations.find(entry=>entry.id===event.object);if(place)visit(place);
    }
  }
  hud.addEventListener('click',event=>{
    const button=event.target.closest('button');if(!button)return;
    const command=button.dataset.go;
    if(command==='close')close();
    else if(command==='ride'){mounted=!mounted;view.setActorPresentation('hero',{action:'idle',mounted});refresh();view.focusActor('hero');}
    else if(command==='atlas')atlas();
    else if(command==='day')show(`Day ${game.day}`,`${row('Tomorrow',game.income())}<p>New recruits arrive at the lodge and stables.</p><button class="confirm" data-go="advance">End day</button>`);
    else if(command==='advance'){close();announce(game.advance());refresh();}
    else if(command!=='act')travel(destinations.find(entry=>entry.id===command));
    if(!event.detail&&!panel.hidden)panel.querySelector('button:not(:disabled)')?.focus();
    else if(event.detail||panel.hidden)canvas.focus({preventScroll:true});
  });
  const escape=event=>{if(event.key==='Escape'&&!panel.hidden){close();canvas.focus();}};
  document.addEventListener('keydown',escape);
  for(const place of [...supplies,...camps]){
    const point=projectMap(map,place),kind=place.kind??place.id,scale=place.power?.95:.73;
    if(!images.has(kind))images.set(kind,illustration(kind,place.power));
    if(place.power)icons.set(kind,illustration(kind));
    const bounds={x:point.x-24*scale,y:point.y-44*scale,width:48*scale,height:50*scale};
    items.push({id:place.id,x:place.x,y:place.y,bounds,select:gait=>travel(place,gait),draw(context){
      context.drawImage(images.get(kind),bounds.x,bounds.y,bounds.width,bounds.height);
    }});
  }
  for(const place of sites){
    const prop=map.props.find(entry=>entry.id===place.id),roof=mapPropArtBounds(map,prop);
    const centerX=roof.x+roof.width/2,centerY=roof.y+roof.height*.36;
    items.push({id:`flag-${place.id}`,overlay:true,x:prop.x,y:prop.y,bounds:{x:centerX-12,y:centerY-12,width:24,height:26},select:gait=>travel(place,gait),draw(context){
      context.save();context.translate(centerX,centerY);context.lineWidth=1;
      context.fillStyle=game.claimed.has(place.id)?'#87c49a':'#fff3d7';context.strokeStyle='#543721';
      context.beginPath();context.arc(0,-1,10,0,Math.PI*2);context.fill();context.stroke();
      context.clip();context.drawImage(icons.get(place.mark),-8,-9,16,16);context.restore();
    }});
  }
  refresh();if(canRide)view.setActorPresentation('hero',{action:'idle',mounted});
  return {game,onEvent,snapshot:()=>({game:game.snapshot(),mounted}),dispose(){disposed=true;clearTimeout(timer);document.removeEventListener('keydown',escape);hud.remove();items.length=0;images.clear();}};
}
