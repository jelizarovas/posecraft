import {posecraftURL} from './helpers/server-url.mjs';
posecraftURL(); // Exit before anything starts when the server variable is unset.
import {chromium} from '@playwright/test';
import assert from 'node:assert/strict';
// Scene frame rate while the day/night `night` input tweens, against idle.
// Usage: POSECRAFT_URL=http://127.0.0.1:<port> [CPU=4] [HEADED=1] [STEP_RATE=240] [STRICT=1] node test/night-tween-performance.mjs
const base=posecraftURL(),cpu=Number(process.env.CPU||1);
const browser=await chromium.launch({headless:process.env.HEADED!=='1',...(process.platform==='win32'?{channel:'msedge'}:{})});
const page=await browser.newPage({viewport:{width:1440,height:900}}),cdp=await page.context().newCDPSession(page),errors=[];page.on('pageerror',e=>errors.push(e.message));
await page.goto(base+'/test/fixtures/night-tween.html'+(process.env.STEP_RATE?'?stepRate='+process.env.STEP_RATE:''));await page.waitForSelector('[data-posecraft-ready="true"]');await page.waitForTimeout(1500);
if(cpu>1)await cdp.send('Emulation.setCPUThrottlingRate',{rate:cpu});
const results={};
for(const [label,to] of [['idle',null],['toDark',1],['idleDark',null],['toLight',0]]){
  await page.evaluate(()=>{const svg=document.querySelector('#host svg'),s=window.__night={scene:[],stops:0,fills:0,transforms:0,remounts:0};window.__o?.disconnect();window.__o=new MutationObserver(list=>{for(const m of list){if(m.type==='childList')s.remounts++;else if(m.attributeName==='data-scene-time')s.scene.push(performance.now());else if(m.attributeName==='stop-color')s.stops++;else if(m.attributeName==='fill')s.fills++;else if(m.attributeName==='transform')s.transforms++;}});window.__o.observe(svg,{attributes:true,subtree:true,attributeFilter:['data-scene-time','stop-color','fill','transform']});window.__o.observe(document.getElementById('host'),{childList:true});});
  if(to!==null)await page.evaluate(to=>window.nightBench.tween(to),to);else await page.waitForTimeout(1600);
  const r=await page.evaluate(()=>window.__night),ts=r.scene,gaps=ts.slice(1).map((t,i)=>t-ts[i]);let worst=Infinity;
  for(let i=0;i<ts.length;i++){let j=i;while(j<ts.length&&ts[j]-ts[i]<100)j++;if(ts[i]+100<=ts.at(-1))worst=Math.min(worst,(j-i)*10);}
  results[label]={sceneFps:Math.round(1000*(ts.length-1)/(ts.at(-1)-ts[0])),worst100msFps:worst,maxGapMs:+Math.max(...gaps).toFixed(1),stopWrites:r.stops,fillWrites:r.fills,transformWrites:r.transforms,remounts:r.remounts};
  await page.waitForTimeout(300);
}
console.log(JSON.stringify({cpu,stepRate:Number(process.env.STEP_RATE)||120,results}));console.table(results);
assert.deepEqual(errors,[]);
if(process.env.STRICT==='1')for(const label of ['toDark','toLight']){const r=results[label];assert.ok(r.sceneFps>=60,`${label} scene fps ${r.sceneFps}`);assert.ok(r.maxGapMs<=33.4,`${label} max gap ${r.maxGapMs} ms`);assert.equal(r.remounts,0,`${label} remounted`);}
await browser.close();
