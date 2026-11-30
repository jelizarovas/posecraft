// Gallery-page adapter for the campfire browser suites. Like choreography.js it
// is the single place that knows how the page exposes choreography state
// (window.posecraftGallery.frame, svg data attributes, rendered part names), so
// the suites find beats by behaviour instead of hard-coded scene times or ids.
export const STEP=.04; // #demo-scrub step
export const snap=t=>Number((Math.round(t/STEP)*STEP).toFixed(2));

export function campfirePage(page){
 const part=(actor,name)=>page.locator(`#demo-art [data-actor="${actor}"] [data-part="${name}"]`);
 async function seek(time){const t=snap(time);if(await page.locator('#demo-scrub').isHidden())await page.locator('#camp-review').click();await page.locator('#demo-scrub').fill(String(t));await page.locator('#demo-scrub').dispatchEvent('input');await page.waitForFunction(t=>Math.abs(+document.querySelector('#demo-art svg').dataset.sceneTime-t)<.025,t);return state();}
 // ADAPTER: baseline frame.ensemble shape and per-actor placement/groundY.
 const state=()=>page.evaluate(()=>{const f=window.posecraftGallery.frame,e=f.ensemble||{},svg=document.querySelector('#demo-art svg');
  // Authored shares: scene-graph roles and state, the snack object's owner and the receiver's reach contact (legacy files: frame.ensemble.share).
  const phases={'share-pick':'prepare','share-prep':'prepare','share-carry':'carry','share-offer':'offer','share-call':'offer','share-wait':'offer','share-noticed':'notice','share-reach':'handoff','share-hold':'handoff','share-pass':'handoff','share-done':'eat','share-fail':'toss','share-end':'return','share-abort':'cancelled'},roles=f.behavior?.roles||{},snack=f.objects?.find(o=>o.id==='snack'),reach=f.contacts?.find(c=>c.id==='share-reach-'+roles.receiver);
  const s=e.share?.phase?e.share:roles.giver&&roles.receiver?{phase:phases[f.behavior.state]||'return',giver:roles.giver,receiver:roles.receiver,owner:snack?.visible&&snack.owner?.actor||'',observer:roles.caller||'',giverHand:'take',receiverHand:'take',contact:reach?.active?reach.error:null}:null;return {time:+svg.dataset.sceneTime,phase:s?.phase||'',giver:s?.giver||'',receiver:s?.receiver||'',owner:s?.owner||'',observer:s?.observer||'',giverHand:s?.giverHand||'',receiverHand:s?.receiverHand||'',contact:s?.contact??null,fire:e.fire||null,events:(e.events||[]).map(v=>({type:v.type,actors:v.actors,time:v.time})),caption:document.querySelector('#demo-caption').textContent,actors:Object.fromEntries(f.actors.map(a=>[a.id,{activity:a.activity||'',placement:a.placement?{x:a.placement.x,y:a.placement.y}:null,groundY:a.groundY??null}]))};});
 /** Seeks forward in scrub steps until predicate(state) holds; returns that state or null. */
 async function find(predicate,{from=0,to=25,step=STEP*5}={}){for(let t=snap(from);t<=to+1e-9;t=snap(t+step)){const s=await seek(t);if(predicate(s))return s;}return null;}
 /** Like find, then walks back one coarse step in fine steps to land on the first matching scrub time. */
 async function first(predicate,options={}){const step=options.step??STEP*5,hit=await find(predicate,{...options,step});if(!hit)return null;for(let t=snap(Math.max(options.from??0,hit.time-step+STEP));t<hit.time;t=snap(t+STEP)){const s=await seek(t);if(predicate(s))return s;}return seek(hit.time);}
 const opacity=async(actor,name)=>+await part(actor,name).first().getAttribute('opacity');
 /** Peak opacity of several parts of one actor over a time window, in one scan. */
 async function peaks(actor,names,from,to,step=STEP*2){const best=Object.fromEntries(names.map(n=>[n,0]));for(let t=from;t<=to+1e-9;t+=step){await seek(t);for(const n of names)best[n]=Math.max(best[n],await opacity(actor,n));}return best;}
 const point=(actor,name)=>part(actor,name).first().evaluate(e=>{const m=e.getCTM();return {x:m.e,y:m.f};});
 /** Rendered part that marks the palm of a sharing hand joint ('take-hand' -> 'take-palm'). */
 const palm=hand=>hand.replace(/-hand$/,'')+'-palm';
 const giverPalm=s=>palm(s.giverHand),receiverPalm=s=>palm(s.receiverHand);
 /** Rendered contact shadow under an actor (its centre y follows the actor's ground line). */
 const shadowY=async actor=>+await page.locator(`#demo-art [data-contact="${actor}"]`).getAttribute('cy');
 const snack='marshmallow',toast='toast';
 /** Rendered position of the shared snack object (authored shares). */
 const sharedSnack=()=>page.locator('#demo-art [data-object="snack"]').evaluate(e=>{const m=e.getCTM();return {x:m.e,y:m.f,visible:e.getAttribute('display')!=='none'};});
 return {part,seek,state,find,first,opacity,peaks,point,palm,giverPalm,receiverPalm,shadowY,snack,toast,sharedSnack};
}
export const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
/** The campfire configuration of a downloaded scene file (type and evening seed). */
export const campfireConfig=doc=>({type:doc.ensemble?.type??null,seed:doc.ensemble?.seed??null});
