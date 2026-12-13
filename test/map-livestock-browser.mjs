import assert from 'node:assert/strict';
import {chromium} from '@playwright/test';
import {posecraftURL} from './helpers/server-url.mjs';

const browser=await chromium.launch({channel:'chrome'});
try{
  for(const founding of [false,true]){
    const page=await browser.newPage({hasTouch:true}),errors=[];
    page.on('pageerror',error=>errors.push(error.message));
    await page.routeWebSocket(/.*/,socket=>socket.close());
    if(founding)await page.addInitScript(()=>{
      if(localStorage.getItem('posecraft.founding.v1'))return;
      const animals={cow:{count:2,young:true},sheep:{count:3,young:true},chicken:{count:3,young:true}};
      localStorage.setItem('posecraft.founding.v1',JSON.stringify({settlement:{pasture:{animals}}}));
    });
    await page.goto(posecraftURL()+'/play.html'+(founding?'?founding=1':''));
    await page.waitForFunction(()=>window.mapPlay?.view.stats().characters?.mode==='3d');
    const center=async id=>{
      await page.evaluate(id=>{
        const {view}=mapPlay;
        view.zoomTo(3);view.focusActor(id);
      },id);
      await page.waitForFunction(()=>mapPlay.view.stats().camera.zoom===3);
      await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))));
    };
    const select=async id=>{
      await page.locator('#loading').waitFor({state:'hidden'});
      await center(id);
      const point=await page.evaluate(id=>mapPlay.view.mapToScreen(mapPlay.view.controller.actorPosition(id)),id);
      await page.touchscreen.tap(point.x,point.y-18);
    };
    await select('cow-2');
    const panel=page.locator('.expedition aside');
    await panel.waitFor({timeout:3000});
    assert.equal((await panel.innerText()).toLowerCase().includes('calf'),founding);
    await panel.locator('[data-go=lead]').tap();
    await page.waitForFunction(()=>mapPlay.adventure.lead.id==='cow-2',null,{timeout:18000});
    assert.equal(await page.evaluate(()=>mapPlay.adventure.snapshot().lead.id),'cow-2');
    const position=()=>page.evaluate(()=>mapPlay.view.controller.actorPosition('cow-2'));
    const start=await position();
    await page.keyboard.down('w');
    await page.waitForTimeout(420);
    await page.keyboard.up('w');
    await page.waitForTimeout(600);
    const end=await position();
    assert.ok(Math.hypot(end.x-start.x,end.y-start.y)>.1);
    if(founding){
      await page.reload();
      await page.waitForFunction(()=>window.mapPlay?.adventure?.lead.id==='cow-2',null,{timeout:10000});
      const restored=await position();
      assert.ok(Math.hypot(restored.x-end.x,restored.y-end.y)<1);
    }
    await select('cow-2');
    await panel.locator('[data-go=release]').tap({timeout:3000});
    assert.equal(await page.evaluate(()=>mapPlay.adventure.snapshot().lead),null);
    assert.deepEqual(errors,[]);
    await page.close();
  }
}finally{await browser.close();}
