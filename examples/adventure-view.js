import {projectMap} from '../src/map.js';
import {mapPropArtBounds} from '../src/map-depth.js';
import {drawGuard,preloadGuards} from './adventure-guards.js';
import {drawSupply,drawSupplyIcon,preloadSupplies} from './adventure-supplies.js';
import {expedition,sites,camps,supplies,destinations} from './map-adventure.js';
import portraitsURL from './adventure-portraits.webp';
import {startCompanion} from './map-companion.js';
import {districts,millbrook} from './millbrook.js';
import {drawGoods,preloadGoods} from './village-goods.js';
import {addPastureArt} from './pasture-art.js';
import {startBandits,rigEncounter} from './adventure-bandits.js';
import {drawCamp,preloadCamps} from './outlaw-camp-art.js';
import {createPlayerLead} from './player-lead.js';

const offspring={cow:'calf',sheep:'lamb',chicken:'chick'};

const icon=kind=>`<canvas width="72" height="72" data-icon="${kind}" aria-hidden="true"></canvas>`;
const amounts=(values,prefix='')=>Object.entries(values).map(([kind,value])=>
  `<span class="amount" role="img" title="${kind}" aria-label="${prefix}${value} ${kind}">${icon(kind)}${prefix}${value}</span>`).join('');
const row=(label,values)=>`<div class="ledger"><span>${label}</span>${amounts(values)}</div>`;

async function loadIcons(){
  const portraits=new Image();portraits.src=portraitsURL;
  await Promise.all([portraits.decode(),preloadGuards(),preloadSupplies(),preloadGoods(),preloadCamps(),document.fonts.load('700 14px Roboto').catch(()=>{})]);
  const icons=new Map();
  for(const [index,kind] of ['scouts','riders','home','gold','wood','stone','power'].entries()){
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
  if(kind&&camps.some(camp=>camp.id===kind))drawGuard(context,kind);
  else if(kind)drawSupply(context,kind);
  if(power){
    context.beginPath();context.arc(15,-35,7.5,0,Math.PI*2);context.fillStyle='#783620';context.fill();
    context.strokeStyle='#ffe8b8';context.lineWidth=.85;context.stroke();context.fillStyle='#fffaf0';
    context.textAlign='center';context.font='700 9px Roboto, Arial';context.fillText(String(power),15,-32);
  }
  return image;
}

export async function mountAdventure(view,map,items,canRide,saved,settlement){
  const icons=await loadIcons();
  const village=millbrook(saved?.village),displays=[];
  const pasture=settlement?.pasture??village.pasture;
  let animalLife,levels=pasture.snapshot();
  function syncPasture(){
    const next=pasture.snapshot();
    animalLife?.syncAnimals?.(next.animals);
    if(next.revision!==levels.revision||next.water!==levels.water||next.eggs!==levels.eggs)view.invalidate();
    levels=next;
  }
  function connectPasture(simulation){
    animalLife=simulation;syncPasture();
    if(lead.id){
      if(animalLife?.setLed(lead.id,true))startLeading();else lead.release();
    }
  }
  let homes=[];
  function fill(element,html){
    element.innerHTML=html;
    for(const target of element.querySelectorAll('[data-icon]')){
      target.getContext('2d').drawImage(icons.get(target.dataset.icon),0,0,72,72);
    }
  }
  const game=expedition(saved?.game),images=new Map(),hud=document.createElement('section');
  let mounted=canRide&&saved?.mounted!==false,timer,disposed=false,economy,clock,ledgerOpen=false;
  let companion,calling=false,profileId;
  function applyMount(){
    view.controller.setActorPace('hero',mounted?{walk:4.8,run:11.52}:null);
    view.setActorPresentation('hero',{action:'idle',mounted});
  }
  hud.className='expedition';hud.setAttribute('aria-label','Expedition');
  fill(hud,`<div class="play-bar"><div class="stores"><div>${amounts(game.bag)}</div><div>${amounts({...game.troops,power:game.power()})}</div></div>
    <span class="pc-visually-hidden" role="status"></span></div><div class="play-foot"><div class="actions" role="group" aria-label="Journey">
    <button data-go="atlas">${icon('home')}Places</button>
    ${canRide?`<button data-go="ride"></button>`:''}<button data-go="day"></button></div>
    <output aria-live="polite"></output></div><aside hidden></aside>`);
  const fps=document.querySelector('#fps');
  hud.querySelector('.play-foot').append(fps);
  const bar=hud.querySelector('.play-bar'),nav=document.querySelector('.pc-site-nav'),settings=document.querySelector('#settings-toggle');
  nav.classList.remove('pc-site-floating');bar.prepend(nav);bar.append(settings);
  const counters=new Map([...bar.querySelectorAll('.amount')].map(counter=>[counter.firstElementChild.dataset.icon,counter]));
  const gains=new Map();
  document.body.append(hud);
  const canvas=document.querySelector('#game canvas[role=application]');
  const panel=hud.querySelector('aside'),notice=hud.querySelector('output'),ride=hud.querySelector('[data-go=ride]');
  const available=place=>!settlement||settlement.isBuilt(place.id);
  function refresh(){
    updateClock();
    for(const [kind,value] of Object.entries({...game.bag,...game.troops,power:game.power()})){
      const counter=counters.get(kind);
      counter.firstElementChild.nextSibling.data=String(value);
      counter.setAttribute('aria-label',`${value} ${kind}`);
    }
    if(ride)fill(ride,icon('riders')+(mounted?'Dismount':calling?'Cancel call':'Mount'));
    for(const item of items)if(!item.display&&!item.overlay&&!item.freight)item.hidden=game.claimed.has(item.id);
    updateTraffic();
  }
  function updateTraffic(){
    view.controller.setTraffic({actorRadius:.4,obstacles:items.filter(item=>!item.overlay&&!item.hidden&&item.radius)});
  }
  function deliver(gain){
    if(disposed)return;
    const result=game.deliver(gain);village.deliver(gain);refresh();
    const changes=Object.entries(gain).filter(([,value])=>value>0);
    bar.querySelector('[role=status]').textContent=`${result.text}: ${changes.map(([kind,value])=>`+${value} ${kind}`).join(', ')}`;
    for(const [kind,value] of changes){
      const counter=counters.get(kind),previous=gains.get(kind);
      clearTimeout(previous?.timer);
      const total=(previous?.total??0)+value;
      counter.dataset.gain=`+${total}`;
      gains.set(kind,{total,timer:setTimeout(()=>{delete counter.dataset.gain;gains.delete(kind);},1600)});
    }
  }
  function updateClock(){
    const status=economy?.status();
    if(status&&game.day<status.day)announce(game.advance());
    hud.querySelector('[data-go=day]').textContent=`Day ${game.day}${status?' · '+status.time:''}`;
    if(!status)return;
    village.sync(status);
    syncPasture();
    for(const item of displays){
      const next=Math.max(0,Math.min(3,village.stocks[item.display]-item.skip));
      if(item.level===next)continue;
      item.level=next;item.hidden=!next&&item.display!=='laundry';
      updateTraffic();view.invalidate();
    }
    const twilight=Math.max(0,Math.min(1,(status.hour-18)/3));
    hud.style.setProperty('--night',String(.42*(status.hour<8?Math.min(1,(8-status.hour)/2):twilight)));
    if(ledgerOpen)updateLedger(status);
    if(profileId)updateProfile(status.villagers.find(person=>person.id===profileId));
  }
  function connectVillage(simulation){
    economy=simulation;if(!economy)return;
    homes=economy.status().households.filter(family=>['brook','meadow','mill','wood'].includes(family.id)).map(family=>({
      id:family.homeId,name:`${family.name} cottage`,family:family.id,hint:family.memberIds.map(id=>map.actors.find(actor=>actor.id===id).name).join(', ')
    }));
    updateClock();clock=setInterval(()=>{
      if(document.hidden)return;
      if(game.day<economy.status().day)refresh();else updateClock();
    },1000);
  }
  function inspect(id){
    const actor=view.controller.actors.get(id),kind=actor?.npc?.species;
    if(animalLife&&Object.hasOwn(offspring,kind)&&!actor.indoors){
      const pen=pasture.snapshot().animals[kind],young=pen.young&&id===`${kind}-${pen.limit}`;
      show('',`<p>Water ${pen.water}/4 · Feed ${pen.feed}/4</p>`+
        (young?'<p>Grows up after one more day with water and feed.</p>':'')+
        (lead.id===id?'<button class="confirm" data-go="release">Release</button>':
        `<button class="confirm" data-go="lead" data-actor="${id}">Lead</button><button data-go="hello" data-actor="${id}">Say hello</button>`)+
        '<button data-go="pastures">Pastures</button>');
      panel.querySelector('h2').textContent=young?`Young ${offspring[kind]}`:map.actors.find(entry=>entry.id===id).name;
      return true;
    }
    if(settlement?.status().workers.some(worker=>worker.id===id)){ledger(id);return true;}
    const person=economy?.status().villagers.find(entry=>entry.id===id);
    if(!person||disposed)return false;
    const meters=['Hunger','Energy','Trust in you','Grain Market'].map(label=>`<label>${label}<meter min="0" max="100"></meter><strong></strong></label>`);
    show('',`<div class="profile"><div class="ledger"><b></b><span class="amount">${icon('gold')}<strong></strong></span></div>
      <p></p>${meters.slice(0,2).join('')}<h3>Relationships</h3>${meters.slice(2).join('')}
      <p></p><p hidden></p><h3>Recent activity</h3><ol></ol></div>
      ${homes.filter(home=>home.family===person.householdId).map(destination).join('')}
      <button class="confirm" data-go="hello">Say hello</button><button data-go="village">Village ledger</button>`);
    profileId=id;panel.querySelector('h2').textContent=person.name;updateProfile(person);return true;
  }
  function updateProfile(person){
    if(!person)return close();
    const profile=panel.querySelector('.profile'),[activity,prices,friends]=profile.querySelectorAll('p');
    const bonds=Object.entries(person.friends).sort((left,right)=>right[1]-left[1]);
    friends.hidden=!bonds.length;
    if(bonds.length)friends.textContent='Playmates: '+bonds.map(([id,value])=>`${map.actors.find(actor=>actor.id===id)?.name??id} ${value}%`).join(' · ');
    const role=person.child?'Child':map.actors.find(actor=>actor.id===person.id)?.npc.role;
    profile.querySelector('b').textContent=role??'Resident';
    profile.querySelector('.amount strong').textContent=`${person.wallet} gold`;
    activity.textContent=`${person.activity.replaceAll('-',' ')} · Wants ${person.want} · Strength ${person.strength} · Carry limit ${person.capacity}`;
    const values=[person.hunger,person.energy,person.relationship,person.marketBond];
    profile.querySelectorAll('meter').forEach((bar,index)=>{bar.value=values[index];bar.nextElementSibling.textContent=`${values[index]}%`;});
    prices.textContent=`Market prices: ${person.marketFoodPrice} gold for food, ${person.marketMaterialPrice} for materials`;
    const list=profile.querySelector('ol');
    const lines=person.log.length?person.log.slice().reverse():['No activity recorded yet'];
    if(list.childElementCount!==lines.length||list.firstChild?.textContent!==lines[0])list.replaceChildren(...lines.map(text=>{
      const item=document.createElement('li');item.textContent=text;return item;
    }));
    panel.querySelector('[data-go=hello]').disabled=person.activity==='sleep'||role==='forestry'||role==='patrol';
  }
  function updateLedger({villagers}){
    const list=panel.querySelector('.villagers');
    villagers.forEach((person,index)=>{
      let entry=list.children[index];
      if(!entry){
        entry=document.createElement('section');
        fill(entry,`<div class="ledger"><span><button data-go="profile"><b></b> ›</button></span><span class="amount">${icon('gold')}<strong></strong></span></div><div></div><div></div><div></div>`);
        entry.querySelector('button').dataset.actor=person.id;
        list.append(entry);
      }
      const [heading,needs,prices,history]=entry.children,name=heading.querySelector('b');
      heading.querySelector('strong').textContent=`${person.wallet} gold`;
      name.textContent=`${person.name} · ${person.activity}`;
      needs.textContent=`Hunger ${person.hunger}% · Energy ${person.energy}% · Wants ${person.want}`;
      prices.textContent=`Market trust ${person.marketBond}% · Food ${person.marketFoodPrice} · Materials ${person.marketMaterialPrice}`;
      history.textContent=`Trust in you ${person.relationship}%`+(person.lastPurchase?` · Paid ${person.lastPurchase.cost} for ${person.lastPurchase.kind}`:'');
    });
  }
  function announce({text,gain}){
    clearTimeout(timer);fill(notice,text+(gain?amounts(gain,'+'):''));
    timer=setTimeout(()=>notice.replaceChildren(),2700);
  }
  function close(){profileId=null;ledgerOpen=false;panel.hidden=true;panel.replaceChildren();}
  function show(title,html,mark){
    profileId=null;ledgerOpen=false;
    notice.replaceChildren();fill(panel,`<header>${mark?icon(mark):''}<h2>${title}</h2><button data-go="close" aria-label="Close">×</button></header>${html}`);
    panel.hidden=false;panel.scrollTop=0;
  }
  function destination(place){
    return `<button class="destination" data-go="${place.id}">${place.name}<small>${place.hint}</small></button>`;
  }
  function district(id){
    return districts.find(place=>place.id===id)??homes.find(place=>place.id===id);
  }
  function visitDistrict(place){
    const {wood,grain,beer,laundry}=village.stocks;
    const detail={
      'town-storehouse':`Timber ${wood}/3 · Grain ${grain}/3. Each dawn the village takes one load of each, if available.`,
      'town-brewery':`${beer} of 3 barrels in the yard. The inn takes one each morning.`,
      'town-washhouse':`${laundry} of 3 loads hung today.`
    };
    const lines=place.id==='town-memorial'?village.memorial():place.family?[place.hint,village.listen(place.family)]:[place.story,detail[place.id]];
    show(place.name,lines.filter(Boolean).map(text=>`<p>${text}</p>`).join('')+(place.family?destination(districts[0]):'')+'<button data-go="atlas">Places</button>');
  }
  function ledger(selected){
    const {families,workers,stock,roles,defence,food,hungry,gold,doctor,fee,granary,expansion,herd}=settlement.status();
    const lines=workers.map((worker,index)=>{
      const {name,id,activity,site,wallet,sick,vacant,deaths,home,commute,market,hut,yard,visits}=worker;
      if(selected&&selected!==id)return '';
      const condition=vacant?'Death · heir arrives tomorrow':sick?`Fever day ${sick}${wallet<fee?' · cannot afford care':''}`:'Well';
      return `<section><b>${name} · ${roles[index]}</b><p>${condition} · ${wallet} gold · ${visits} visits${deaths?` · ${deaths} lost`:''}</p>
        <p>Strength ${worker.strength} · Carry limit ${worker.capacity}<br>${home.replaceAll('-',' ')} · ${yard} open tiles<br>Steps to work ${commute} · market ${market} · founder ${hut}</p>
        ${vacant?'':`<button class="destination" data-go="follow" data-actor="${id}">Follow<small>${activity} ${site?.replaceAll('-',' ')??''} ›</small></button>`}</section>`;
    });
    show(`Millbrook · ${families}/16`,`<p>${food} food · ${hungry} hungry · ${defence} defence · ${gold} village gold</p>`+
      `<p>Grain ${stock.grain}/${granary} · Cattle: ${herd}</p>`+
      (expansion?`<p>Next harvest: 8 grain. Granary extension (+24): ${Math.min(stock.wood,expansion.wood)}/${expansion.wood} timber and ${Math.min(stock.stone,expansion.stone)}/${expansion.stone} stone reserved.</p>`:'')+
      `<h3>Doctor’s hut</h3><p>${families<2?'Opens with the second family.':`${doctor?`${doctor} on duty`:'On call'} · ${fee} gold per treatment.`} Hunger prolongs fever. Three days without recovery can be fatal.</p>`+
      '<div class="villagers">'+lines.join('')+'</div><h3>Stores</h3><p>'+Object.entries(stock).map(([kind,count])=>`${count} ${kind}`).join(' · ')+
      '</p><button data-go="ledger">All households ↻</button><button data-go="hero">Find hero</button>');
  }
  const hideouts=[
    {id:'camp-highwayman',owner:'highwayman',name:'Mill Road camp',x:77.25,y:66.5,approach:{x:76.5,y:67.5}},
    {id:'camp-brigands',owner:'brigands',name:'Quarry Road camp',x:94.5,y:65.5,approach:{x:93.5,y:65.5}}
  ];
  const describeLoot=loot=>Object.entries(loot).map(([kind,count])=>`${count} ${kind}`).join(' · ');
  function visitCamp(place,recover=false){
    const hero=view.controller.actorPosition('hero');
    if(Math.hypot(hero.x-place.x,hero.y-place.y)>2.6)return close();
    const guarded=game.raids.guarded(place.owner);
    let feedback='';
    if(recover&&!guarded){
      const returned=describeLoot(game.raids.reclaim(place.owner,(settlement??village).restore));
      feedback=returned?`<p>Returned to Millbrook: ${returned}.</p>`:'';
      if(game.raids.stocked(place.owner))feedback+='<p>No room in town. The rest is still here.</p>';
      syncPasture();refresh();view.invalidate();
    }
    const goods=describeLoot(game.raids.stash(place.owner));
    show(place.name,feedback+`<p>${goods?'In camp: '+goods:'No stolen supplies here.'}</p>`+
      (guarded?`<p>The camp is guarded. Wait for the next trip or confront the guard.</p><button data-go="${place.owner}">Approach guard</button>`:
        goods?`<button class="confirm" data-go="recover" data-actor="${place.id}">Recover for Millbrook</button>`:'')+
      `<button data-go="${place.id}">Check camp</button><button data-go="watch">Watch report</button>`);
  }
  function report(){
    const state=settlement?.status()??village.snapshot(),stock=state.stock??state;
    const reports=[];
    for(const [id,raid] of game.raids.active){
      if(game.claimed.has(id))continue;
      const motive={wood:'Expand camp',forage:'Gather berries',cow:'Lead away cattle',meat:'Collect meat by cart',grain:'Gather grain'}[raid.kind];
      const delay=Math.max(0,raid.due-game.day);
      const cargo=raid.load?`${raid.load} ${raid.kind==='forage'?'berries':raid.kind} in transit`:raid.phase==='rest'?(delay?`Next trip in ${delay}d`:'Preparing supplies'):motive;
      const response=raid.reason?`<br>${raid.reason}`:'';
      reports.push(`<h3>${raid.camp.name} · ${raid.phase}</h3><p>${cargo}<br>Food: ${raid.food}/6 days · Thefts: ${raid.crimes}<br>Strength ${raid.strength} · Carry limit ${raid.capacity}${raid.cart?' with cart':''}${response}</p>`);
    }
    show('Watch report',`<p>Grain ${stock.grain}/${state.granary??village.granary} · ${stock.meat} meat · Cattle: ${state.herd}</p>`+
      (settlement?`<p>Defence ${state.defence} · Alarm ${state.alarm}/4</p>`:!state.annex&&stock.grain>=2?`<p>Granary extension: ${stock.wood}/2 timber ready.</p>`:'')+
      hideouts.map(place=>destination({...place,hint:describeLoot(game.raids.stash(place.owner))||'Empty'})).join('')+
      (reports.join('')||'<p>Both roads are clear.</p>')+'<button data-go="watch">Refresh</button><button data-go="atlas">Places</button>');
  }
  function atlas(){
    const places=[...sites.filter(available),...camps.filter(place=>!game.claimed.has(place.id))];
    const goals=sites.filter(place=>!place.unit),owned=goals.filter(place=>game.claimed.has(place.id)).length;
    show('Places',(settlement?'<button class="destination" data-go="ledger">Households & stores <small>Follow a worker ›</small></button>':'')+
      '<button class="destination" data-go="pastures">Pastures <small>Herd, flock & keeper ›</small></button>'+
      '<button class="destination" data-go="watch">Watch report <small>Stores & camps ›</small></button>'+
      `<button class="destination" data-go="found">${settlement?'Return to town':'Found a village'}<small>${settlement?'Save & leave':'Separate local save'} ›</small></button>`+
      `<p>${owned===goals.length?'Valley secured!':`${owned} of ${goals.length} sites secured`}</p>`+places.map(place=>
      `<button class="destination" data-go="${place.id}">${icon(place.mark??place.id)}${place.name}<small>${!place.mark?amounts({power:place.power}):place.unit?'Recruit':game.claimed.has(place.id)?'Yours':place.mark==='home'?'Base':'Income'}</small></button>`).join('')+
      (districts.some(available)?'<h3>Millbrook</h3>'+districts.filter(available).map(destination).join(''):'')+(homes.length?'<h3>Families</h3>'+homes.map(destination).join(''):''));
  }
  function visit(place){
    if(disposed)return;
    if(place.owner)return visitCamp(place);
    if(place.reward&&!place.power){
      const result=game.act(place);if(result){refresh();announce(result);}return;
    }
    const option=game.offer(place);
    const details=[
      option.detail&&`<p>${option.detail}</p>`,
      option.required&&row('Party / required',{power:`${game.power()} / ${option.required}`}),
      place.unit&&row('Per recruit',{power:place.power}),
      option.reward&&row('Spoils',option.reward),
      option.daily&&row('Daily income',option.daily),
      option.cost&&row('Cost',option.cost),
    ].filter(Boolean).join('');
    const recruit=option.disabled&&place.reward&&(!settlement||settlement.isBuilt('cottage-west'));
    show(place.name,details+(recruit?'<button class="confirm" data-go="cottage-west">Recruit at Trail Lodge</button>':
      option.label?`<button class="confirm" data-go="${option.travel?.id??'act'}" ${option.disabled?'disabled':''}>${option.label}</button>`:''),place.mark??place.id);
    const at=view.controller.actorPosition('hero');
    if(place.id==='town-workshop'||place.id==='town-granary'){
      const stock=settlement?.status().stock.gear;
      const shop=document.createElement('section');
      fill(shop,`<h3>Blacksmith · ${game.gear}/3 kits</h3><p>Each kit adds 2 power.${settlement?` ${stock} forged and available.`:''}</p>
        <button data-go="buy" ${game.gear>=3||game.bag.gold<24||stock===0?'disabled':''}>Buy · 24 gold</button>
        <button data-go="sell" ${game.gear?'':'disabled'}>Sell · 12 gold</button>`);
      shop.onclick=event=>{
        event.stopPropagation();const now=view.controller.actorPosition('hero');
        if(Math.hypot(at.x-now.x,at.y-now.y)>.35){close();return;}
        game.tradeGear(event.target.dataset.go,settlement);refresh();visit(place);
      };
      panel.append(shop);
    }
    if(option.travel||!option.label)return;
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
      if(place.mark||district(place.id)){await view.moveTo('hero',place.id,{gait});return;}
      if(game.claimed.has(place.id))return;
      place=bandits.intercept(place);
      const target={x:place.x,y:place.y};
      await view.moveTo('hero',place.approach??target,{gait,allowClimb:true,stopDistance:place.approach?0:1.05});
      if(!disposed)await view.controller.faceTo('hero',target);
      if(!disposed)visit(place);
    }catch(error){bandits.release(place);if(!disposed&&error.name!=='AbortError')announce({text:'No clear path to that spot'});}
  }
  function onEvent(event){
    if(!disposed&&event.type==='village.pasture')syncPasture();
    if(!disposed&&event.type==='village.greeting'){
      const person=economy?.status().villagers.find(entry=>entry.id===event.actor);
      const home=homes.find(entry=>entry.family===person?.householdId);
      if(home)show(person.name,`<p>“${village.listen(home.family)}”</p>`+destination(home)+destination(districts[0]));
      return;
    }
    if(event.actor!=='hero'||disposed)return;
    if(event.type==='map.move.started')close();
    if(mounted&&event.type==='map.traversal.started'&&map.props.find(prop=>prop.id===event.object)?.art?.startsWith('timber-ladder-')){
      if(companion?.dismount(true))announce({text:'Dismounted to climb'});
    }
    if(event.type==='map.object.interacted'){
      if(settlement&&!settlement.isBuilt(event.object))return;
      if(settlement&&event.object==='doctor-hut')return ledger();
      const local=district(event.object);if(local)return visitDistrict(local);
      const place=destinations.find(entry=>entry.id===event.object);if(place)visit(place);
    }
  }
  hud.addEventListener('click',event=>{
    const button=event.target.closest('button[data-go]');if(!button)return;
    const command=button.dataset.go;
    if(command==='close')close();
    else if(command==='found'){
      const url=new URL(location.href);
      if(settlement)url.searchParams.delete('founding');else url.searchParams.set('founding','1');
      location.assign(url);
    }
    else if(command==='ledger')ledger();
    else if(command==='follow'||command==='hero'){close();view.followActor(button.dataset.actor??'hero');}
    else if(command==='profile')inspect(button.dataset.actor);
    else if(command==='hello'){
      const id=button.dataset.actor??profileId;close();view.visitActor(id).catch(error=>{if(!disposed&&error.name!=='AbortError')announce({text:'No clear path to them'});});
    }
    else if(command==='lead'){close();approachAnimal(button.dataset.actor);}
    else if(command==='release'){close();stopLeading();}
    else if(command==='ride'){companion?.toggle();view.focusActor('hero');}
    else if(command==='atlas')atlas();
    else if(command==='watch')report();
    else if(command==='pastures'){
      const families=settlement?.status().families;
      const keeper=!settlement?'npc-herder':families>=8?'settler-8':families>=5?'settler-4':null;
      const state=pasture.snapshot(),job=pasture.next(!settlement&&village.shortage());
      const pens=Object.entries(state.animals).map(([kind,pen])=>{
        const days=Math.max(1,pen.days-pen.growth-1);
        return `<p>${pen.count} ${{cow:'cattle',sheep:'sheep',chicken:'hens'}[kind]} · Water ${pen.water}/4 · Feed ${pen.feed}/4`+
          (pen.young?`<button data-go="follow" data-actor="${kind}-${pen.limit}">Find ${offspring[kind]}</button>`:pen.count<pen.limit?`<br>New arrival in ${days} tended day${days===1?'':'s'}`:'')+'</p>';
      });
      show('Pastures',pens.join('')+`<p>Eggs: ${state.eggs} in nests · ${state.stored} stored</p>`+
        (keeper?`<button class="destination" data-go="follow" data-actor="${keeper}">Follow keeper <small>${job?job.action.replaceAll('-',' '):'Pens tended'} ›</small></button>`:'<p>Keeper duty starts with the fifth household.</p>')+
        (lead.id?'<button data-go="release">Release lead</button>':'')+
        '<button data-go="pastures">Refresh</button><button data-go="atlas">Places</button>');
    }
    else if(command==='day')show(`Day ${game.day}`,`${row('Tomorrow',game.income())}<p>New recruits arrive at the lodge and stables.</p>${economy?'<button class="destination" data-go="village">Village ledger <small>Needs & prices ›</small></button>':''}<button class="confirm" data-go="advance">End day</button>`);
    else if(command==='village'){
      show('Village ledger','<p>Villagers earn wages and spend their own gold. Higher trust means lower prices.</p><div class="villagers"></div>');
      ledgerOpen=true;updateClock();
    }
    else if(command==='advance'){close();economy?.advanceDay();settlement?.advanceDay();announce(game.advance());refresh();}
    else if(command==='recover')visitCamp(hideouts.find(place=>place.id===button.dataset.actor),true);
    else if(command!=='act')travel(hideouts.find(place=>place.id===command)??district(command)??destinations.find(entry=>entry.id===command));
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
    items.push({id:place.id,x:place.x,y:place.y,radius:place.power?.68:.45,bounds,select:gait=>travel(place,gait),draw(context){
      context.drawImage(images.get(kind),bounds.x,bounds.y,bounds.width,bounds.height);
    }});
  }
  for(const place of sites){
    const prop=map.props.find(entry=>entry.id===place.id),roof=mapPropArtBounds(map,prop);
    const centerX=roof.x+roof.width/2,centerY=roof.y+roof.height*.36;
    items.push({id:`flag-${place.id}`,overlay:true,get hidden(){return !available(place);},x:prop.x,y:prop.y,bounds:{x:centerX-12,y:centerY-12,width:24,height:26},select:gait=>travel(place,gait),draw(context){
      context.save();context.translate(centerX,centerY);context.lineWidth=1;
      context.fillStyle=game.claimed.has(place.id)?'#87c49a':'#fff3d7';context.strokeStyle='#543721';
      context.beginPath();context.arc(0,-1,10,0,Math.PI*2);context.fill();context.stroke();
      context.clip();context.drawImage(icons.get(place.mark),-8,-9,16,16);context.restore();
    }});
  }
  for(const [display,building,offsetX,offsetY,skip=0] of [
    ['wood','town-storehouse',7.5,-.5],['grain','town-storehouse',8.5,-2.5],
    ['grain','town-storehouse',8.5,-4,3],
    ['beer','town-brewery',.6,.3],['laundry','town-washhouse',1.5,.3]
  ]){
    const prop=map.props.find(entry=>entry.id===building);
    const x=prop.x+offsetX,y=prop.y+prop.height+offsetY,point=projectMap(map,{x,y});
    const scale=display==='laundry'?1:.7;
    const item={id:`display-${display}${skip?'-annex':''}`,display,building,skip,x,y,hidden:true,radius:display==='laundry'||skip?undefined:.52,
      bounds:{x:point.x-56*scale,y:point.y-84*scale,width:112*scale,height:88*scale},select:gait=>travel(district(building),gait),
      draw(context){context.save();context.translate(point.x,point.y);context.scale(scale,scale);drawGoods(context,display,item.level);context.restore();}};
    displays.push(item);items.push(item);
  }
  const removePastureArt=addPastureArt(map,items,kind=>levels.animals[kind]??levels);
  for(const place of hideouts){
    const point=projectMap(map,place),scale=.75;
    const bounds={x:point.x-52*scale,y:point.y-52*scale,width:104*scale,height:72*scale};
    items.push({...place,bounds,radius:.48,select:gait=>travel(place,gait),draw(context){
      context.save();context.translate(point.x,point.y);context.scale(scale,scale);
      drawCamp(context,place.owner,game.raids.stocked(place.owner));context.restore();
    }});
  }
  const bandits=startBandits(view,map,{items,game,village,settlement,announce,updateTraffic,updateClock,isLed:id=>lead.id===id});
  for(const camp of camps)rigEncounter(items.find(item=>item.id===camp.id),game.raids,view.controller,map.tileSize.width/64,illustration(null,camp.power));
  const lead=createPlayerLead(view,map,items,{saved:saved?.lead,announce:text=>announce({text}),isYoung(id,kind){
    const pen=levels.animals[kind];
    return pen.young&&id===`${kind}-${pen.limit}`;
  }});
  let leadTimer,held;
  function stopLeading(){
    clearInterval(leadTimer);lead.release();
    if(held)animalLife.setLed(held,false);
    held=null;
  }
  function startLeading(){
    held=lead.id;
    leadTimer=setInterval(()=>{
      if(document.hidden||animalLife.paused)return;
      lead.tick(.1);
      if(!lead.id)stopLeading();
    },100);
  }
  async function approachAnimal(id){
    if(held===id&&!lead.id)return;
    stopLeading();
    if(!animalLife.setLed(id,true))return announce({text:'Animal unavailable. Try again shortly.'});
    held=id;view.followActor('hero');
    try{
      await view.visitActor(id);
      if(disposed||held!==id)return;
      if(!lead.attach(id))return stopLeading();
      startLeading();announce({text:'Walk to lead. Tap the animal to release.'});
    }catch(error){
      if(disposed||held!==id)return;
      stopLeading();if(error.name!=='AbortError')announce({text:'No clear path to the animal.'});
    }
  }
  if(settlement)clock=setInterval(()=>{
    if(document.hidden)return;
    syncPasture();
    const state=settlement.status();
    if(state.day>game.day){announce(game.advance());refresh();}
    for(const item of displays){
      const next=settlement.isBuilt(item.building)?Math.max(0,Math.min(3,Math.ceil((state.stock[item.display]??0)/8)-item.skip)):0;
      if(item.level!==next){item.level=next;item.hidden=!next;updateTraffic();view.invalidate();}
    }
  },1000);
  refresh();
  if(canRide){
    applyMount();
    companion=startCompanion(view,{saved,notify:text=>announce({text}),change(next,pending){mounted=next;calling=pending;applyMount();refresh();}});
  }
  return {game,bandits,pasture,lead,shortage:village.shortage,connectPasture,onEvent,deliver,connectVillage,inspect,snapshot:()=>({game:game.snapshot(),mounted,village:village.snapshot(),lead:lead.snapshot()}),dispose(){
    stopLeading();lead.dispose();
    removePastureArt();
    bandits.dispose();
    disposed=true;companion?.dispose();clearInterval(clock);clearTimeout(timer);document.removeEventListener('keydown',escape);
    for(const gain of gains.values())clearTimeout(gain.timer);
    nav.classList.add('pc-site-floating');document.body.prepend(nav);document.querySelector('#play-settings').before(settings);
    hud.before(fps);hud.remove();items.length=0;images.clear();
  }};
}
