import {posecraftURL} from './helpers/server-url.mjs';
posecraftURL(); // Exit before anything starts when the server variable is unset.
// End-to-end Edge checks for the re-authored Corner Shop:
// 1. Direct prop/object/actor clicks on sign, lamp, lit bulb and Rusty in BOTH SVG and Canvas.
// 2. Self-contained website export (compileScene) loads and plays the repair quest via direct SVG click.
// 3. Legacy v1 localStorage saves are rejected cleanly without mutating the live scene.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import {chromium} from '@playwright/test';
import {createGameExample} from '../examples/game-scene.js';
import {compileScene} from '../tools/compile-scene.mjs';

const base=posecraftURL();
const browser=await chromium.launch({headless:true,...(process.platform==='win32'?{channel:'msedge'}:{})});
await fs.mkdir('test-results/shop',{recursive:true});

try{
 // 1. Direct clicks on sign, lamp (off), light (on) and Rusty in SVG and Canvas.
 const page=await browser.newPage({viewport:{width:1000,height:600}}),errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 await page.goto(base+'/package.json');
 const pickResults={};
 for(const renderer of ['svg','canvas']){
  await page.evaluate(async renderer=>{
   document.body.innerHTML='<div id="host" style="position:fixed;left:0;top:0;width:900px;height:500px"></div>';
   const [{createGameExample},{mountIllustration},{kernelFeatures,assertKernelDocument},{locomotionFeatures},{objectFeatures},canvasMod]=await Promise.all([
    import('/examples/game-scene.js'),
    import('/packages/runtime/dist/index.js'),
    import('/packages/runtime/dist/kernel.js'),
    import('/packages/runtime/dist/locomotion.js'),
    import('/packages/runtime/dist/objects.js'),
    renderer==='canvas'?import('/packages/runtime/dist/canvas.js'):Promise.resolve(null),
   ]);
   const scene=assertKernelDocument({...createGameExample(),renderer});
   window.picks=[];
   window.player=mountIllustration(document.getElementById('host'),scene,{
    ...objectFeatures,...kernelFeatures,...locomotionFeatures,
    ...(canvasMod?{mountRenderer:canvasMod.mountRenderer}:{}),
    reducedMotion:false,autoplay:true,
   });
   const orig=player.controller.dispatch.bind(player.controller);
   player.controller.dispatch=(event,payload)=>{window.picks.push([event,payload?.prop||payload?.object||payload?.actor||null]);return orig(event,payload);};
  },renderer);
  await page.waitForTimeout(100);
  // Click lamp when light is OFF -> hits prop:shop-lamp -> light turns ON.
  await page.mouse.click(700,244);
  await page.waitForFunction(()=>player.controller.frame().objects.find(o=>o.id==='shop-light').enabled===true);
  // Click lamp again when light is ON -> hits frontmost object:shop-light -> light turns OFF.
  await page.mouse.click(700,244);
  await page.waitForFunction(()=>player.controller.frame().objects.find(o=>o.id==='shop-light').enabled===false);
  // Click Rusty directly -> hits actor:friend -> pet-rusty.
  await page.mouse.click(325,404);
  await page.waitForFunction(()=>player.controller.frame().behavior.state==='pet_paw');
  // Click sign directly -> hits prop:shop-sign -> repair_walk.
  await page.mouse.click(660,155);
  await page.waitForFunction(()=>player.controller.frame().behavior.state==='repair_walk');
  pickResults[renderer]=await page.evaluate(()=>{const out=window.picks.filter(([e])=>['toggle-light','pet-rusty','repair'].includes(e));player.dispose();return out;});
 }
 const expected=[['toggle-light','shop-lamp'],['toggle-light','shop-light'],['pet-rusty','friend'],['repair','shop-sign']];
 assert.deepEqual(pickResults.svg,expected,'SVG direct clicks on lamp, lit bulb, Rusty and sign');
 assert.deepEqual(pickResults.canvas,expected,'Canvas direct clicks match SVG identically');

 // 2. Compiled website export loads and plays the quest via direct SVG click.
 const outDir=await fs.mkdtemp(path.resolve('test-results/shop/export-'));
 const manifest=await compileScene(createGameExample(),outDir);
 assert.equal(manifest.runtime,'illustration');
 const server=http.createServer(async(req,res)=>{
  try{
   const pathname=new URL(req.url,'http://localhost').pathname;
   const file=path.resolve(outDir,'.'+decodeURIComponent(pathname)+(pathname.endsWith('/')?'index.html':''));
   if(!file.startsWith(outDir+path.sep))throw Error('Outside export');
   res.setHeader('content-type',file.endsWith('.js')?'text/javascript':file.endsWith('.json')?'application/json':'text/html');
   res.end(await fs.readFile(file));
  }catch{res.writeHead(404);res.end();}
 });
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 try{
  const expPage=await browser.newPage({viewport:{width:900,height:500}});
  expPage.on('pageerror',e=>errors.push(e.message));
  await expPage.goto(`http://127.0.0.1:${server.address().port}/`);
  await expPage.waitForFunction(()=>window.posecraft?.controller?.frame()?.actors?.length===2);
  assert.equal(await expPage.locator('#error').isVisible(),false);
  await expPage.evaluate(()=>{
   window.__speech=[];
   posecraft.controller.subscribe(e=>{if(e.type==='actor.speech.requested')window.__speech.push(e);});
  });
  // Click the shop sign directly in the exported SVG!
  await expPage.locator('[data-prop="shop-sign"]').click();
  await expPage.waitForFunction(()=>posecraft.controller.frame().behavior.state==='repair_dialogue',null,{timeout:20000});
  assert.equal(await expPage.evaluate(()=>posecraft.controller.frame().objects.find(o=>o.id==='shop-light').enabled),false);
  await expPage.evaluate(()=>posecraft.dispatch('speech.continued',{id:'repair-ask'}));
  await expPage.waitForFunction(()=>posecraft.controller.frame().behavior.variables.opened===true,null,{timeout:10000});
  assert.equal(await expPage.evaluate(()=>posecraft.controller.frame().objects.find(o=>o.id==='shop-light').enabled),true);
  await expPage.close();
 }finally{await new Promise(resolve=>server.close(resolve));}

 // 3. Legacy v1 save in demos.html#corner-shop is rejected cleanly with a clear message.
 const v1Page=await browser.newPage({viewport:{width:1280,height:900}});
 v1Page.on('pageerror',e=>errors.push(e.message));
 await v1Page.goto(base+'/demos.html#corner-shop');
 await v1Page.waitForFunction(()=>window.gameDemo?.player?.controller?.frame()?.actors?.length===2);
 await v1Page.evaluate(()=>{
  localStorage.removeItem('posecraft.corner-shop.game-state.v2');
  localStorage.setItem('posecraft.corner-shop.game-state.v1',JSON.stringify({
   format:'posecraft-corner-save',version:1,quest:{repaired:true,opened:true},scene:{format:'posecraft-game-state',version:1,scene:'pc1-old',time:9.45,actors:[],behavior:null,actorBehaviors:[],objects:[]},
  }));
 });
 await v1Page.locator('#restore-game').click();
 const status=await v1Page.locator('#demo-status').textContent();
 assert.match(status,/Legacy corner-shop v1 saves.*cannot be restored/i);
 assert.equal(await v1Page.evaluate(()=>gameDemo.player.controller.frame().behavior.variables.opened),false);
 await v1Page.close();

 assert.deepEqual(errors,[]);
 console.log(JSON.stringify({passed:true,directClicksSVG:true,directClicksCanvas:true,websiteExportPlayback:true,legacyV1Rejected:true}));
}finally{await browser.close();}
