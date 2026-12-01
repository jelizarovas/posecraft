// Contact sheets of the campfire fire errand, back-facing serve/burn and the graph-driven social beats
// (conversation, doze and wake, meteor notice cascade, meteor during a conversation), for art review at embed size.
//   node tools/campfire-contact-sheets.mjs --root <checkout root with src/ and examples/> --label after --out test-results/fire1
// Renders SVG frames with that checkout's controller and renderer, then rasterises grids in Edge/Chromium
// at ~400 px and ~1000 px per frame. Run it once per checkout (for example a `git archive` of an older commit).
import {chromium} from '@playwright/test';
import {mkdirSync,writeFileSync} from 'node:fs';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
const arg=(name,fallback)=>{const i=process.argv.indexOf('--'+name);return i>0?process.argv[i+1]:fallback;};
const root=path.resolve(arg('root','.')),label=arg('label','after'),out=path.resolve(arg('out','test-results/fire1'));mkdirSync(out,{recursive:true});
const load=file=>import(pathToFileURL(path.join(root,file)).href);
const [{createCampfire},{SceneController},{renderSVG}]=await Promise.all([load('examples/campfire.js'),load('src/scene.js'),load('src/svg.js')]);

function errand(){
 const d=createCampfire();d.behaviorGraph.states.cold.actions.find(a=>a.id==='relight-clock').after={min:1,max:1};const c=new SceneController(d),frames=[];
 c.dispatch('extinguish-fire');let started=null,ended=null;
 for(let t=0;t<14;t+=1/60){const f=c.step(1/60),fire=f.ensemble?.fire;if(started===null&&fire?.actor)started=f.time;if(started!==null&&!fire?.actor&&fire?.lit){ended??=f.time;}
  if(started!==null&&Math.abs(((f.time-started)/.35)-Math.round((f.time-started)/.35))<1/120&&(ended===null||f.time<ended+.8))frames.push({time:f.time,caption:`${f.time.toFixed(2)} s · ${fire?.phase||''} · ${fire?.actor||'—'}`,svg:renderSVG(d,f)});
  if(ended!==null&&f.time>ended+.8)break;}
 c.dispose();return frames.slice(0,28);
}
function cooking(kind,actor){
 const d=createCampfire(),c=new SceneController(d),frames=[];if(kind==='burn')c.triggerEnsemble('burn',{actor});
 let start=kind==='burn'?0:null;
 for(let t=0;t<60;t+=1/20){const f=c.step(1/20),a=f.actors.find(v=>v.id===actor);if(start===null&&/serve/.test(a.state||'')||start===null&&/preparing/.test(a.activity||''))start=f.time;
  if(start!==null&&f.time-start<=11&&Math.abs((f.time-start)-Math.round(f.time-start))<1e-6)frames.push({time:f.time,caption:`${kind} ${actor} +${(f.time-start).toFixed(0)} s · ${a.activity||a.state}`,svg:renderSVG(d,f)});
  if(start!==null&&f.time-start>11)break;}
 c.dispose();return frames;
}
// The helper's frame, for captions: activity, walk state and whether its walk posture applies.
const helperOf=f=>f.ensemble?.fire?.actor||null;
const note=(f,id)=>{const a=id&&f.actors.find(v=>v.id===id);return a?`${a.activity||'no activity'}${a.state==='walk'?' · walk':''}`:'';};
// Dousing again partway through the errand (default 2.5 s after the helper sets off).
function douse(at=+arg('douse-at','2.5')){
 const d=createCampfire();d.behaviorGraph.states.cold.actions.find(a=>a.id==='relight-clock').after={min:1,max:1};const c=new SceneController(d),frames=[];
 c.dispatch('extinguish-fire');let started=null,helper=null,doused=null;
 for(let t=0;t<16;t+=1/60){const f=c.step(1/60);helper??=helperOf(f);if(started===null&&helper)started=f.time;
  if(started!==null&&doused===null&&f.time-started>=at){c.dispatch('extinguish-fire');doused=f.time;}
  if(doused!==null&&Math.abs(((f.time-doused)/.25)-Math.round((f.time-doused)/.25))<1/120&&f.time-doused>=-.3)frames.push({time:f.time,caption:`douse +${(f.time-doused).toFixed(2)} s · ${note(f,helper)}`,svg:renderSVG(d,f)});
  if(doused!==null&&f.time-doused>3.6)break;}
 c.dispose();return frames.slice(0,16);
}
// The walk home and the turn back to the seat, sampled finely so a profile sliver cannot hide between frames.
function turns(){
 const d=createCampfire();d.behaviorGraph.states.cold.actions.find(a=>a.id==='relight-clock').after={min:1,max:1};const c=new SceneController(d),frames=[];
 c.dispatch('extinguish-fire');let helper=null,lit=null,n=0;
 for(let t=0;t<20;t+=1/60){const f=c.step(1/60),fire=f.ensemble?.fire;helper??=helperOf(f);if(helper&&lit===null&&fire?.lit)lit=f.time;
  if(lit!==null&&++n%8===0)frames.push({time:f.time,caption:`lit +${(f.time-lit).toFixed(2)} s · ${note(f,helper)}`,svg:renderSVG(d,f)});
  if(lit!==null&&f.time-lit>4.2)break;}
 c.dispose();return frames.slice(0,32);
}
// Social beats. Captions list each camper's `social` input (t talking, l listening, z dozing, r roused, s stars,
// p pointing, w watching, - none) and its look target.
const short={none:'-',talking:'t',listening:'l',dozing:'z',roused:'r',stars:'s',pointing:'p',watching:'w'};
const socialNote=(c,f)=>c.actors.filter(a=>a.runtime.inputs.social!==undefined).map(a=>a.actor.id.slice(-1)+short[a.runtime.inputs.social]).join(' ');
function beat(name,{lead=1,setup,at,every,count}){
 const d=createCampfire(),c=new SceneController(d),frames=[];let start=null;
 for(let t=0;t<60&&frames.length<count;t+=1/60){const f=c.step(1/60);if(setup&&f.time>=lead-1e-9&&start===null){const s=setup(c);if(s!==undefined)start=s;}
  if(start!==null&&f.time>=start+(at||0)-1e-9){const k=(f.time-start-(at||0))/every;if(Math.abs(k-Math.round(k))<1/(120*every))frames.push({time:f.time,caption:`${name} +${(f.time-start).toFixed(2)} s · ${socialNote(c,f)}`,svg:renderSVG(d,f)});}}
 c.dispose();return frames;
}
const chatting=c=>{const r=c.graph.roles;return !!r.chatA&&!!r.chatB;};
function conversation(){return beat('talk',{setup:c=>{c.triggerEnsemble('conversation');return c.time;},every:.5,count:28});}
function doze(){return beat('doze',{setup:c=>{c.triggerEnsemble('doze');return c.time;},every:.5,count:32});}
function meteor(){return beat('meteor',{setup:c=>{c.triggerEnsemble('meteor');return c.time;},every:.2,count:24});}
function meteorChat(){let wait=null;return beat('chat+meteor',{setup:c=>{if(wait===null){c.triggerEnsemble('conversation');wait=c.time;}if(!chatting(c)||c.time<wait+2.5)return undefined;c.triggerEnsemble('meteor');return c.time;},lead:1,every:.25,count:28});}
// Sharing. Works on both the legacy ensemble share (frame.ensemble.share) and the graph share (giver/receiver
// roles, scene-graph state, the snack object and the share-reach contact), so one checkout's sheet compares with another's.
const shareOf=(c,f)=>{const s=f.ensemble?.share;if(s?.phase)return {phase:s.phase,giver:s.giver,receiver:s.receiver,owner:s.owner,contact:s.contact};const r=c.graph?.roles||{};if(!r.giver&&!/^share/.test(f.behavior?.state||''))return null;const snack=f.objects?.find(o=>o.id==='snack'),reach=f.contacts?.find(v=>v.id==='share-reach-'+r.receiver);return {phase:(f.behavior?.state||'').replace(/^share-/,''),giver:r.giver,receiver:r.receiver,owner:snack?.enabled&&snack.owner?.actor||'',contact:reach?.active?reach.error:null};};
const shareNote=(c,f)=>{const s=shareOf(c,f);if(!s)return 'no share';const act=id=>{const a=f.actors.find(v=>v.id===id);return (a?.activity||a?.state||'').replace(/-camper-\d$/,'');};return `${s.phase} · ${s.giver?.slice(-1)}→${s.receiver?.slice(-1)} · owner ${s.owner?.slice(-1)||'-'}${s.contact!=null?' · gap '+(+s.contact).toFixed(1):''} · g:${act(s.giver)} r:${act(s.receiver)}`;};
function share(kind,{every=.4,count=32,interrupt,reduced=false,startWhen,seed}={}){
 const d=createCampfire();if(seed!==undefined&&d.behaviorGraph.roles.giver)d.behaviorGraph.seed=seed;const c=new SceneController(d,{reducedMotion:reduced}),frames=[],push=(f,tag)=>frames.push({time:f.time,caption:`${kind}${tag?' '+tag:''} ${f.time.toFixed(2)} s · ${shareNote(c,f)}`,svg:renderSVG(d,f)});
 c.step(1/60);c.triggerEnsemble(kind);const start=c.time;let cut=null,seen=false;
 if(reduced){push(c.frame(),'input');for(let i=0;i<count-1;i++){const f=c.step(1/60);push(f,'tick');if(i===2&&interrupt){interrupt(c);push(c.frame(),'interrupt');}}c.dispose();return frames.slice(0,count);}
 let from=startWhen?null:start;for(let t=0;t<40&&frames.length<count;t+=1/60){const f=c.step(1/60),s=shareOf(c,f);seen||=!!s;if(from===null){if(s&&startWhen(s))from=f.time;else continue;}
  if(interrupt&&cut===null&&s&&interrupt.when(s,f,c)){interrupt.run(c);cut=c.time;}
  const k=(f.time-from)/every;if(Math.abs(k-Math.round(k))<1/(120*every))push(f,cut!==null?`(cut +${(f.time-cut).toFixed(1)})`:'');
  if(seen&&!s&&f.time-start>2&&(cut===null||f.time-cut>3))break;}
 c.dispose();return frames;
}
const shareSheets={share:()=>share('share'),'share-missed':()=>share('share-missed'),'share-help':()=>share('share-help'),
 // Mid-share interruptions: a meteor while the snack is offered, and dousing the fire while the giver walks.
 'share-meteor':()=>share('share',{every:.25,interrupt:{when:s=>/offer|take|handoff/.test(s.phase),run:c=>c.triggerEnsemble('meteor')}}),
 'share-douse':()=>share('share',{every:.25,seed:1,interrupt:{when:(s,f)=>/carry|approach|offer/.test(s.phase)&&f.time>3.6,run:c=>c.dispatch('extinguish-fire')}}),
 // Dousing while a front-row giver holds the snack out (turned 55° to its partner): it turns back to the fire, then walks home.
 'share-douse-offer':()=>share('share',{every:.2,seed:1,interrupt:{when:s=>/offer|wait/.test(s.phase),run:c=>c.dispatch('extinguish-fire')}}),
 // The give-up and the lob, finely sampled from the moment the offer is given up (legacy: disappointed).
 'share-toss':()=>share('share-missed',{every:.15,count:24,startWhen:s=>/fail|disappointed|toss/.test(s.phase)}),
 // The other pairings (graph seeds that pick them): a front-row giver walking the gift over, and the right-hand pair both ways.
 'share-front-giver':()=>share('share',{seed:1}),'share-right':()=>share('share',{seed:3}),'share-right-back':()=>share('share',{seed:16}),
 'share-reduced':()=>share('share',{reduced:true,count:8}),'share-missed-reduced':()=>share('share-missed',{reduced:true,count:8})};
// `--view x,y,w,h` crops every frame to a scene region (for close review of the hearth), `--only a,b` picks sheets.
const view=arg('view',null),only=arg('only',null)?.split(','),crop=svg=>view?svg.replace(/viewBox="[^"]*"/,`viewBox="${view.split(',').join(' ')}"`):svg;
const make={errand,douse:()=>douse(),turns,'serve-back':()=>cooking('serve','camper-2'),'burn-back':()=>cooking('burn','camper-3'),conversation,doze,meteor,'meteor-chat':meteorChat,...shareSheets};
const sheets=Object.fromEntries(Object.entries(make).filter(([name])=>!only||only.includes(name)).map(([name,f])=>[name,f()]));
const browser=await chromium.launch({headless:true,...(process.platform==='win32'?{channel:'msedge'}:{})});
try{for(const [name,frames] of Object.entries(sheets).filter(([name])=>!only||only.includes(name)))for(const width of [400,1000]){
 const columns=width===400?4:2,page=await browser.newPage({viewport:{width:columns*(width+8)+8,height:800},deviceScaleFactor:1});
 const html=`<!doctype html><meta charset="utf-8"><style>body{margin:0;padding:4px;background:#111;font:12px system-ui;color:#ddd;display:grid;grid-template-columns:repeat(${columns},${width}px);gap:8px}figure{margin:0}figure svg{width:${width}px;height:auto;display:block}figcaption{padding:2px 0}</style>${frames.map(f=>`<figure>${crop(f.svg)}<figcaption>${label} · ${f.caption}</figcaption></figure>`).join('')}`;
 await page.setContent(html);const file=path.join(out,`${label}-${name}${view?'-hearth':''}-${width}.png`);await page.screenshot({path:file,fullPage:true});await page.close();console.log(file,frames.length+' frames');
}}finally{await browser.close();}
