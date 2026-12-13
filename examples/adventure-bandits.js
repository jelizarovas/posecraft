import {projectMap} from '../src/map.js';
import {drawRaider} from './adventure-guards.js';
import {locateFreight} from './road-raids.js';

export function rigEncounter(item,raids,controller,scale,badge){
  const raid=raids.active.get(item.id),fallback=item.draw;
  let action,since;
  item.pose=time=>{
    const hero=controller.actors.get('hero'),dx=hero.x-item.x,dy=hero.y-item.y;
    const nearby=dx*dx+dy*dy<16,engaged=raid&&raids.engaged(raid);
    const returning=raid?.phase==='return',walking=!engaged&&(returning||raid?.phase==='outbound');
    const running=returning&&!raid.cart&&raid.kind!=='cow';
    const next=walking?(returning?(raid.load&&!raid.cart&&raid.kind!=='cow'?'haul':'idle'):'sneak'):
      engaged||nearby||raid?.phase==='threat'?'alert':'rest';
    if(next!==action){since=time;action=next;}
    const facing=walking?raid.facing:nearby?Math.atan2(dy,dx):item.id==='wolves'?.2:2.8;
    return {action,since,facing,walking,running,phase:walking?raid.distance*(returning?-1:1)*2*Math.PI/(running?2.6:1.7):0};
  };
  item.draw=(context,bounds,art,frame,shadow)=>{
    if(!frame)return fallback(context,bounds,art);
    const {image,x,y,width,height,spec}=frame;
    const left=bounds.x+bounds.width/2,base=bounds.y+bounds.height*.88;
    context.save();context.translate(left,base);context.scale(scale,scale);
    if(shadow){
      context.beginPath();context.ellipse(0,0,item.id==='wolves'?19:12,5,0,0,2*Math.PI);
      context.fillStyle='rgba(20,31,23,.24)';context.fill();
    }
    context.drawImage(image,x,y,width,height,-spec.anchorX*spec.width,-spec.anchorY*spec.height,spec.width,spec.height);
    context.restore();
    context.drawImage(badge,bounds.x,bounds.y,bounds.width,bounds.height);
  };
}

export function startBandits(view,map,{items,game,village,settlement,announce,updateTraffic,updateClock,isLed,
  host=globalThis.document,now=()=>performance.now(),setTimer=setTimeout,clearTimer=clearTimeout}){
  const {raids}=game;
  const patrol=map.actors.filter(actor=>actor.npc?.role==='patrol'||settlement&&actor.appearance?.design==='sentinel').map(actor=>actor.id);
  const media=globalThis.matchMedia?.('(prefers-reduced-motion: reduce)');
  let timer,last=now(),disposed=false,life,watch;
  const stores=settlement??village;
  const raidStores=stores.raidStores&&((kind,take,quantity)=>!(kind==='cow'&&isLed?.('cow-2'))&&stores.raidStores(kind,take,quantity));
  const sprites=[];
  for(const [id,raid] of raids.active){
    const item=items.find(entry=>entry.id===id);
    if(!item)continue;
    const {draw,radius,bounds}=item;
    item.draw=context=>{
      if(raid.phase==='rest')return draw(context);
      const setting=view.preferences().reducedMotion;
      drawRaider(context,raid,bounds,draw,setting==='system'?media?.matches:setting);
    };
    const body={},lead={};
    const freight={id:`freight-${id}`,freight:true,bounds:{},select:item.select,
      get hidden(){return item.hidden||raid.phase==='rest'||!(raid.cart||raid.kind==='cow'&&raid.load);},
      draw(context,rect,art){
        const image=art?.image(raid.cart?'wagon':'farm-cow');
        if(!image)return;
        context.save();
        context.translate(body.x+body.width/2,body.y);
        if(freight.right)context.scale(-1,1);
        context.drawImage(image,-body.width/2,0,body.width,body.height);
        context.restore();
        if(raid.cart)return;
        context.save();
        context.beginPath();
        context.moveTo(lead.head,body.y+20);
        context.quadraticCurveTo((lead.head+lead.hand)/2,Math.max(body.y+20,lead.height)+7,lead.hand,lead.height);
        context.lineWidth=2;context.strokeStyle='#583d22';context.stroke();
        context.lineWidth=.9;context.strokeStyle='#e8be7c';context.stroke();
        context.restore();
      }};
    items.push(freight);sprites.push({item,raid,radius,freight,body,lead});
  }
  function sync(){
    let dirty=false,traffic=false;
    for(const sprite of sprites){
      const {item,raid,radius,freight,body,lead}=sprite;
      if(!raids.active.has(item.id))continue;
      if(sprite.phase===raid.phase&&item.x===raid.x&&item.y===raid.y)continue;
      sprite.phase=raid.phase;dirty=true;
      const next=raid.phase==='rest'?radius:undefined;
      if(next!==item.radius){item.radius=next;traffic=true;}
      item.x=raid.x;item.y=raid.y;
      const point=projectMap(map,item);
      item.bounds.x=point.x-item.bounds.width/2;
      item.bounds.y=point.y-item.bounds.height*.88;
      if(!freight.hidden){
        locateFreight(raid,freight);
        const anchor=projectMap(map,freight),width=raid.cart?78:64,height=raid.cart?54:43;
        Object.assign(body,{x:anchor.x-width/2,y:anchor.y-height*.8,width,height});
        if(raid.cart)Object.assign(freight.bounds,body);
        else{
          freight.right=point.x>anchor.x;
          lead.head=anchor.x+(freight.right?21:-21);
          lead.hand=point.x+(freight.right?-9:9);lead.height=point.y-14;
          const left=Math.min(body.x,lead.hand-2),top=Math.min(body.y,lead.height-2);
          Object.assign(freight.bounds,{x:left,y:top,width:Math.max(body.x+width,lead.hand+2)-left,
            height:Math.max(body.y+height,lead.height+9)-top});
        }
      }
    }
    if(traffic)updateTraffic();
    if(dirty)view.invalidate();
  }
  function notify(text,cargo){
    if(cargo==='cow')life?.removeAnimal('cow-2');
    if(cargo)updateClock();
    announce({text});
  }
  function schedule(){
    if(!disposed&&!host.hidden&&raids.active.size){
      const moving=sprites.some(({raid,item})=>raids.active.has(item.id)&&(raid.phase==='outbound'||raid.phase==='return'));
      timer=setTimer(step,moving?1000/30:125);
    }
  }
  function step(){
    if(disposed||host.hidden)return;
    const time=now(),actors=view.controller.actors;
    raids.tick((time-last)/1000,village.stocks,patrol.map(id=>actors.get(id)).filter(Boolean),actors.get('hero'),notify,raidStores,game.day,respond);
    last=time;sync();schedule();
  }
  function visibility(){clearTimer(timer);last=now();schedule();}
  host.addEventListener('visibilitychange',visibility);
  sync();schedule();
  function respond(raid){
    if(!watch)return;
    const party=raid.crimes>=2;
    const target=party?raid.camp.approach:{x:raid.x,y:raid.y};
    watch.respond(target,party?2:1,()=>{
      if(disposed||!party||game.claimed.has(raid.camp.id))return;
      game.claimed.add(raid.camp.id);
      items.find(item=>item.id===raid.camp.id).hidden=true;
      updateTraffic();view.invalidate();notify(`The watch dispersed the ${raid.camp.name}.`);
    });
  }
  return {connect(simulation,guards){
    life=simulation;watch=guards;
    if(stores.herd===1)life?.removeAnimal('cow-2');
    for(const raid of raids.active.values())if(raid.crimes>=2)respond(raid);
  },intercept:raids.intercept,release:raids.release,snapshot:raids.snapshot,dispose(){
    disposed=true;clearTimer(timer);host.removeEventListener('visibilitychange',visibility);
  }};
}
