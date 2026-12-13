import assert from 'node:assert/strict';
import {chromium} from '@playwright/test';
import {posecraftURL} from './helpers/server-url.mjs';

const browser=await chromium.launch({channel:'chrome'});
try{
  const page=await browser.newPage({hasTouch:true}),errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  await page.routeWebSocket(/.*/,socket=>socket.close());
  await page.goto(posecraftURL()+'/play.html?renderer='+(process.env.RENDERER??'canvas2d'));
  await page.locator('#loading').waitFor({state:'hidden'});
  await page.waitForFunction(()=>window.mapPlay?.view.stats().characters?.mode==='3d');
  const press=command=>page.locator(`[data-go="${command}"]`).tap();
  const panel=page.locator('.expedition aside');
  await page.locator('.stores').waitFor();
  assert.ok(await page.evaluate(()=>document.fonts.check('700 14px Roboto')&&getComputedStyle(document.querySelector('.stores')).fontFamily.startsWith('Roboto')));
  for(const kind of ['gold','wood','stone','power']){
    const count=page.locator(`.stores [role=img][aria-label$=" ${kind}"]`);
    assert.match(await count.innerText(),/^\d+$/);
    assert.ok(await count.locator(`[data-icon=${kind}]`).evaluate(canvas=>canvas.getContext('2d').getImageData(0,0,72,72).data.some(value=>value>0)));
  }
  const item=async(x,y,touch=false)=>{
    const point=await page.evaluate(({x,y})=>{
      const view=mapPlay.view,point=view.mapToScreen({x,y});
      return {x:point.x,y:point.y-10*view.stats().camera.zoom};
    },{x,y});
    if(touch)await page.touchscreen.tap(point.x,point.y);else await page.mouse.click(point.x,point.y);
  };
  await item(66.5,63.5);
  await page.waitForFunction(()=>mapPlay.adventure.game.bag.gold===135);
  await item(71.5,63.5,true);
  await panel.getByText(/Mill Road highwayman/).waitFor();
  await panel.getByText(/Since the flood/).waitFor();
  assert.doesNotMatch(await panel.innerText(),/gold|wood|stone/i);
  await press('act');
  await press('atlas');await press('town-workshop');await panel.getByText(/Pine Mill/).waitFor();await press('act');
  await press('day');
  assert.ok(await panel.getByRole('img',{name:'3 wood'}).isVisible());
  assert.doesNotMatch(await panel.innerText(),/gold|wood|stone/i);
  const wood=await page.evaluate(()=>mapPlay.adventure.game.bag.wood);
  await press('advance');
  assert.ok(await page.evaluate(()=>mapPlay.adventure.game.bag.wood)>=wood+3);
  await press('day');await press('village');
  assert.equal(await panel.locator('.villagers').evaluate(list=>list.childElementCount),13);
  await press('close');
  await page.setViewportSize({width:360,height:780});
  const stores=await page.locator('.stores').boundingBox();
  assert.ok(stores.x>=0&&stores.x+stores.width<=360&&stores.height<48);
  const zoom=await page.evaluate(()=>{
    const {view}=mapPlay,prior=view.stats().camera.zoom;
    view.focusActor('npc-trader');view.zoomTo(.45);return prior;
  });
  await page.waitForFunction(()=>mapPlay.view.stats().camera.zoom===.45);
  const trader=await page.evaluate(()=>{
    const {view}=mapPlay;return view.mapToScreen(view.controller.actorPosition('npc-trader'));
  });
  await page.touchscreen.tap(trader.x,trader.y-7);
  await panel.getByText('Relationships').waitFor({timeout:3000});
  assert.match(await panel.innerText(),/Tomas/i);
  assert.match(await panel.innerText(),/Recent activity/i);
  await press('close');
  await page.evaluate(zoom=>{mapPlay.view.zoomTo(zoom);mapPlay.view.focusActor('hero');},zoom);
  await press('ride');
  const horse=await page.evaluate(()=>mapPlay.view.controller.actorPosition('hero-horse'));
  assert.ok(!horse.indoors);
  await page.waitForFunction(start=>{
    const horse=mapPlay.view.controller.actorPosition('hero-horse');
    return Math.hypot(horse.x-start.x,horse.y-start.y)>.5;
  },horse,{timeout:8000});
  await press('atlas');await press('east-stable');
  await panel.getByText(/Briar Stables/).waitFor();await press('act');
  assert.equal(await page.evaluate(()=>mapPlay.adventure.game.power()),10);
  await press('close');await press('ride');
  await page.waitForFunction(()=>mapPlay.adventure.snapshot().mounted&&mapPlay.view.controller.actorPosition('hero-horse').indoors);
  console.log(await page.evaluate(()=>[mapPlay.view.stats().renderer,mapPlay.view.stats().characters]));
  await page.locator('#settings-toggle').tap();
  const next=process.env.RENDERER==='webgl2'?'canvas2d':'webgl2';
  await page.locator('[data-setting=renderer]').selectOption(next);
  await page.waitForURL(`**/play.html?renderer=${next}`);
  await page.waitForFunction(()=>window.mapPlay?.adventure);
  assert.deepEqual(await page.evaluate(()=>{
    const game=mapPlay.adventure.game;
    return [game.day,game.power(),game.claimed.has('gold-66'),game.income().wood,mapPlay.townLife.economy.status().day];
  }),[2,10,true,3,2]);
  await press('atlas');await press('cottage-south');
  await panel.getByText(/Tomas tipped the grain/).waitFor();
  await press('town-memorial');
  await panel.getByText('1 of 4 accounts').waitFor();
  assert.deepEqual(await page.evaluate(()=>mapPlay.adventure.snapshot().village.heard),['brook']);
  assert.deepEqual(errors,[]);
}finally{await browser.close();}
