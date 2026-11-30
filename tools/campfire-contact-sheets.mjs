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
const sheets={errand:errand(),'serve-back':cooking('serve','camper-2'),'burn-back':cooking('burn','camper-3')};
const browser=await chromium.launch({headless:true,...(process.platform==='win32'?{channel:'msedge'}:{})});
try{for(const [name,frames] of Object.entries(sheets))for(const width of [400,1000]){
 const columns=width===400?4:2,page=await browser.newPage({viewport:{width:columns*(width+8)+8,height:800},deviceScaleFactor:1});
 const html=`<!doctype html><meta charset="utf-8"><style>body{margin:0;padding:4px;background:#111;font:12px system-ui;color:#ddd;display:grid;grid-template-columns:repeat(${columns},${width}px);gap:8px}figure{margin:0}figure svg{width:${width}px;height:auto;display:block}figcaption{padding:2px 0}</style>${frames.map(f=>`<figure>${f.svg}<figcaption>${label} · ${f.caption}</figcaption></figure>`).join('')}`;
 await page.setContent(html);const file=path.join(out,`${label}-${name}-${width}.png`);await page.screenshot({path:file,fullPage:true});await page.close();console.log(file,frames.length+' frames');
}}finally{await browser.close();}
