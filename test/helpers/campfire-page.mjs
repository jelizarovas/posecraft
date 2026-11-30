// Gallery-page adapter for the campfire browser suites. Like choreography.js it
// is the single place that knows how the page exposes choreography state
// (window.posecraftGallery.frame and the svg data-share-* attributes), so the
// suites can find beats by behaviour instead of hard-coded scene times.
export const STEP=.04; // #demo-scrub step
export const snap=t=>Number((Math.round(t/STEP)*STEP).toFixed(2));

export function campfirePage(page){
 const part=(actor,name)=>page.locator(`#demo-art [data-actor="${actor}"] [data-part="${name}"]`);
 async function seek(time){const t=snap(time);if(await page.locator('#demo-scrub').isHidden())await page.locator('#camp-review').click();await page.locator('#demo-scrub').fill(String(t));await page.locator('#demo-scrub').dispatchEvent('input');await page.waitForFunction(t=>Math.abs(+document.querySelector('#demo-art svg').dataset.sceneTime-t)<.025,t);return state();}
 const state=()=>page.evaluate(()=>{const f=window.posecraftGallery.frame,e=f.ensemble||{},s=e.share,svg=document.querySelector('#demo-art svg');return {time:+svg.dataset.sceneTime,phase:s?.phase||'',giver:s?.giver||'',receiver:s?.receiver||'',owner:s?.owner||'',observer:s?.observer||'',contact:s?.contact??null,fire:e.fire||null,events:(e.events||[]).map(v=>({type:v.type,actors:v.actors,time:v.time})),caption:document.querySelector('#demo-caption').textContent,dataset:{...svg.dataset}};});
 /** Seeks forward in scrub steps until predicate(state) holds; returns that state or null. */
 async function find(predicate,{from=0,to=25,step=STEP*5}={}){for(let t=snap(from);t<=to+1e-9;t=snap(t+step)){const s=await seek(t);if(predicate(s))return s;}return null;}
 /** Like find, then walks back one coarse step in fine steps to land on the first matching scrub time. */
 async function first(predicate,options={}){const step=options.step??STEP*5,hit=await find(predicate,{...options,step});if(!hit)return null;for(let t=snap(Math.max(options.from??0,hit.time-step+STEP));t<hit.time;t=snap(t+STEP)){const s=await seek(t);if(predicate(s))return s;}return seek(hit.time);}
 const opacity=async(actor,name)=>+await part(actor,name).first().getAttribute('opacity');
 const point=(actor,name)=>part(actor,name).first().evaluate(e=>{const m=e.getCTM();return {x:m.e,y:m.f};});
 const eventOf=(s,type)=>s.events.find(e=>e.type===type);
 return {part,seek,state,find,first,opacity,point,eventOf};
}
export const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
