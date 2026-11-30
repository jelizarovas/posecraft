#!/usr/bin/env node
// Captures reference choreography traces for the campfire and corner shop.
//
//   node tools/capture-choreography.mjs            # write campfire fixtures
//   node tools/capture-choreography.mjs --check    # compare current traces with the fixtures (summary only)
//   POSECRAFT_URL=http://127.0.0.1:5402 node tools/capture-choreography.mjs --shop
//                                                  # also capture the corner-shop quest in Edge/Chromium
//   ... --shop-only                                 # only the corner-shop quest
//
// The traces are reference ENVELOPES for reviewing a migration, not exact-match
// oracles: draw order and tick timing are expected to change. Tests assert
// behavioural invariants (test/ensemble*.test.js); this tool records what the
// baseline actually did so a reviewer can compare orders, phase durations,
// frequencies and contact distances side by side.
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {forcedScenarios,naturalSeeds,NATURAL_DURATION,captureForced,captureNatural,summarize} from '../test/helpers/choreography.js';
import {shopPage} from '../test/helpers/shop-page.mjs';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..'),out=path.join(root,'test/fixtures/choreography');
const args=new Set(process.argv.slice(2));

function write(name,data){fs.mkdirSync(out,{recursive:true});fs.writeFileSync(path.join(out,name),JSON.stringify(data,null,1)+'\n');console.log('wrote',path.relative(root,path.join(out,name)));}
const meta={capturedFrom:'CampfireEnsemble baseline (src/ensemble.js) at refresh/demo-pages 9c60068',tick:.05,note:'Reference envelopes for migration review; not exact-match oracles. Times are scene seconds.'};

if(args.has('--shop-only')){}
else if(args.has('--check')){
 const fixture=JSON.parse(fs.readFileSync(path.join(out,'campfire-natural.json'),'utf8'));
 for(const seed of naturalSeeds){const now=summarize(captureNatural(seed),NATURAL_DURATION),then=fixture.seeds[seed]?.summary;console.log(seed,JSON.stringify({now,then}));}
 const forced=JSON.parse(fs.readFileSync(path.join(out,'campfire-forced.json'),'utf8'));
 for(const name of Object.keys(forcedScenarios)){const now=captureForced(name),then=forced.scenarios[name];console.log(name,'events now:',now.events.map(e=>e.type).join(','),'\n  baseline:',then?.events.map(e=>e.type).join(','));}
}else{
 const scenarios=Object.fromEntries(Object.keys(forcedScenarios).map(name=>[name,captureForced(name)]));
 write('campfire-forced.json',{...meta,scenarios});
 const seeds=Object.fromEntries(naturalSeeds.map(seed=>{const trace=captureNatural(seed);return [seed,{summary:summarize(trace,NATURAL_DURATION),...trace}];}));
 write('campfire-natural.json',{...meta,duration:NATURAL_DURATION,seeds});
}

if(args.has('--shop'))await captureShop();
if(args.has('--shop-only'))await captureShop();

async function captureShop(){
 const {chromium}=await import('@playwright/test');
 const base=(process.env.POSECRAFT_URL||'http://127.0.0.1:5402').replace(/\/$/,''),browser=await chromium.launch({headless:true,...(process.platform==='win32'?{channel:'msedge'}:{})});
 try{
  const page=await browser.newPage({viewport:{width:1280,height:960}});
  await page.goto(base+'/game-demo.html');await page.waitForURL('**/demos.html#corner-shop');await page.waitForFunction(()=>window.gameDemo?.player?.controller?.frame()?.actors?.length);
  // Let the autoplayed greeting finish so the quest starts from a quiet scene.
  await page.waitForFunction(()=>document.querySelector('#cancel').disabled,null,{timeout:30000});
  const shop=shopPage(page);await shop.record();await page.waitForTimeout(100);
  await page.locator('#sign').click();await page.locator('#continue').waitFor({state:'visible',timeout:30000});
  await page.locator('#continue').click();await page.waitForFunction(()=>document.querySelector('#quest').textContent==='The shop is open.',null,{timeout:30000});await page.waitForTimeout(300);
  const raw=await shop.log(),start=raw[0].t,trace=raw.map(e=>({...e,t:+(e.t-start).toFixed(3),keeperX:+e.keeperX.toFixed(1)}));await shop.stop();
  write('corner-shop-quest.json',{capturedFrom:'examples/game-demo.js host quest at refresh/demo-pages 9c60068 (worker controller, Edge)',note:'Reference ordering for the repair quest, recorded through test/helpers/shop-page.mjs (kinds are normalised completion events plus visible state changes). Times are scene seconds after recording started and include host acknowledgement latency.',trace});
 }finally{await browser.close();}
}
