// Contact sheets of the campfire fire errand and back-facing serve/burn, for art review at embed size.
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
 const d=createCampfire();d.behaviorGraph.edges.find(e=>e.id==='recover').after={min:1,max:1};const c=new SceneController(d),frames=[];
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
 const d=createCampfire();d.behaviorGraph.edges.find(e=>e.id==='recover').after={min:1,max:1};const c=new SceneController(d),frames=[];
 c.dispatch('extinguish-fire');let started=null,helper=null,doused=null;
 for(let t=0;t<16;t+=1/60){const f=c.step(1/60);helper??=helperOf(f);if(started===null&&helper)started=f.time;
  if(started!==null&&doused===null&&f.time-started>=at){c.dispatch('extinguish-fire');doused=f.time;}
  if(doused!==null&&Math.abs(((f.time-doused)/.25)-Math.round((f.time-doused)/.25))<1/120&&f.time-doused>=-.3)frames.push({time:f.time,caption:`douse +${(f.time-doused).toFixed(2)} s · ${note(f,helper)}`,svg:renderSVG(d,f)});
  if(doused!==null&&f.time-doused>3.6)break;}
 c.dispose();return frames.slice(0,16);
}
// The walk home and the turn back to the seat, sampled finely so a profile sliver cannot hide between frames.
function turns(){
 const d=createCampfire();d.behaviorGraph.edges.find(e=>e.id==='recover').after={min:1,max:1};const c=new SceneController(d),frames=[];
 c.dispatch('extinguish-fire');let helper=null,lit=null,n=0;
 for(let t=0;t<20;t+=1/60){const f=c.step(1/60),fire=f.ensemble?.fire;helper??=helperOf(f);if(helper&&lit===null&&fire?.lit)lit=f.time;
  if(lit!==null&&++n%8===0)frames.push({time:f.time,caption:`lit +${(f.time-lit).toFixed(2)} s · ${note(f,helper)}`,svg:renderSVG(d,f)});
  if(lit!==null&&f.time-lit>4.2)break;}
 c.dispose();return frames.slice(0,32);
}
// `--view x,y,w,h` crops every frame to a scene region (for close review of the hearth), `--only a,b` picks sheets.
const view=arg('view',null),only=arg('only',null)?.split(','),crop=svg=>view?svg.replace(/viewBox="[^"]*"/,`viewBox="${view.split(',').join(' ')}"`):svg;
const sheets={errand:errand(),douse:douse(),turns:turns(),'serve-back':cooking('serve','camper-2'),'burn-back':cooking('burn','camper-3')};
const browser=await chromium.launch({headless:true,...(process.platform==='win32'?{channel:'msedge'}:{})});
try{for(const [name,frames] of Object.entries(sheets).filter(([name])=>!only||only.includes(name)))for(const width of [400,1000]){
 const columns=width===400?4:2,page=await browser.newPage({viewport:{width:columns*(width+8)+8,height:800},deviceScaleFactor:1});
 const html=`<!doctype html><meta charset="utf-8"><style>body{margin:0;padding:4px;background:#111;font:12px system-ui;color:#ddd;display:grid;grid-template-columns:repeat(${columns},${width}px);gap:8px}figure{margin:0}figure svg{width:${width}px;height:auto;display:block}figcaption{padding:2px 0}</style>${frames.map(f=>`<figure>${crop(f.svg)}<figcaption>${label} · ${f.caption}</figcaption></figure>`).join('')}`;
 await page.setContent(html);const file=path.join(out,`${label}-${name}${view?'-hearth':''}-${width}.png`);await page.screenshot({path:file,fullPage:true});await page.close();console.log(file,frames.length+' frames');
}}finally{await browser.close();}
