// Corner-shop page adapter: the single place that knows how the demo exposes
// game events, frame state, local saves and downloaded scene bindings.
// Completion events are normalised so the suite accepts both the baseline form
// (actor.command.completed + command) and the behavior-graph contract form
// (actor.arrived / actor.action.completed / actor.look.completed,
// actor.command.cancelled), see docs/plans/2026-11-30-demo-refresh-execution.md item 7.
export function shopPage(page){
 /** Starts (or restarts) recording; every entry carries scene time and host-visible state. */
 const record=()=>page.evaluate(()=>{
  window.__shopStop?.();
  const c=gameDemo.player.controller,log=window.__shop=[];let last=null,raf=0,stopped=false;
  const kinds={'actor.arrived':'arrived','actor.action.completed':'action','actor.look.completed':'look','actor.speech.completed':'speech','actor.command.cancelled':'cancelled'},byCommand={move:'arrived',action:'action',look:'look',speech:'speech'};
  const normalise=e=>e.type==='actor.command.completed'?byCommand[e.command]:e.type==='actor.command.failed'&&e.cancelled?'cancelled':kinds[e.type];
  const view=()=>{if(!document.querySelector('#quest')||!window.gameDemo)return null;const f=c.frame(),keeper=f.actors.find(a=>a.id==='shopkeeper'),friend=f.actors.find(a=>a.id==='friend');return {t:f.time,quest:document.querySelector('#quest').textContent,dialogue:!document.querySelector('#continue').hidden,light:!!f.objects.find(o=>o.id==='shop-light')?.enabled,keeperX:keeper.pose['root.x']||0,keeperState:keeper.state,keeperBusy:keeper.clip!=='idle'||keeper.state!=='idle',friendBusy:friend.clip!=='idle'||friend.state!=='idle'};};
  const push=(kind,extra={})=>{const v=view();if(v)log.push({kind,...extra,...v});};
  const unsubscribe=c.subscribe(e=>{const kind=normalise(e);if(kind)push(kind,{actor:e.actor});});
  // Poll rendered state every animation frame so changes are timed when they become visible.
  const poll=()=>{if(stopped)return;const v=view();if(v){const changed=k=>last&&last[k]!==v[k];if(!last)log.push({kind:'start',...v});else{if(changed('dialogue'))log.push({kind:v.dialogue?'dialogue-shown':'dialogue-closed',...v});if(changed('light'))log.push({kind:v.light?'light-on':'light-off',...v});if(changed('quest'))log.push({kind:'quest',...v});if(changed('friendBusy')&&v.friendBusy)log.push({kind:'friend-starts',actor:'friend',...v});}last=v;}raf=requestAnimationFrame(poll);};poll();
  window.__shopStop=()=>{stopped=true;cancelAnimationFrame(raf);unsubscribe();};
 });
 const log=()=>page.evaluate(()=>window.__shop);
 const stop=()=>page.evaluate(()=>window.__shopStop?.());
 const index=(entries,predicate,label)=>{const i=entries.findIndex(predicate);if(i<0)throw Error(label+' never happened: '+JSON.stringify(entries.map(e=>e.kind+(e.actor?':'+e.actor:''))));return i;};
 const keeperX=()=>page.evaluate(()=>gameDemo.player.controller.frame().actors.find(a=>a.id==='shopkeeper').pose['root.x']||0);
 const light=()=>page.evaluate(()=>gameDemo.player.controller.frame().objects.find(o=>o.id==='shop-light').enabled);
 const sceneTime=()=>page.evaluate(()=>gameDemo.player.controller.frame().time);
 const waitReady=()=>page.waitForFunction(()=>window.gameDemo?.player?.controller?.frame()?.actors?.length);
 const waitLight=expected=>page.waitForFunction(want=>gameDemo.player.controller.frame().objects.find(o=>o.id==='shop-light').enabled===want,expected);
 const waitWalking=()=>page.waitForFunction(()=>gameDemo.player.controller.frame().actors.find(a=>a.id==='shopkeeper').state==='walk',null,{timeout:10000});
 const savedOpened=()=>page.evaluate(()=>{
  const v2=JSON.parse(localStorage.getItem('posecraft.corner-shop.game-state.v2')||'null');
  if(v2?.scene?.behavior?.variables)return !!v2.scene.behavior.variables.opened;
  const v1=JSON.parse(localStorage.getItem('posecraft.corner-shop.game-state.v1')||'null');
  return !!v1?.quest?.opened;
 });
 const hasPortableShopAnchor=data=>data.game===undefined&&data.anchors?.shop_sign?.prop==='shop-sign'&&data.anchors?.shop_front?.prop==='shop';
 /** Waits until two reads of scene time 150 ms apart agree (no frame in flight from the worker). */
 const settledTime=async()=>{let a=await sceneTime();for(let i=0;i<20;i++){await page.waitForTimeout(150);const b=await sceneTime();if(b===a)return b;a=b;}throw Error('scene time never settled');};
 return {record,log,stop,index,keeperX,light,sceneTime,settledTime,waitReady,waitLight,waitWalking,savedOpened,hasPortableShopAnchor};
}
