import assert from 'node:assert/strict';
import {chromium} from '@playwright/test';
import {posecraftURL} from './helpers/server-url.mjs';

const browser=await chromium.launch({channel:'chrome'});
try{
  const page=await browser.newPage({hasTouch:true}),errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  await page.routeWebSocket(/.*/,socket=>socket.close());
  await page.goto(posecraftURL()+'/play.html');
  await page.waitForFunction(()=>window.mapPlay?.adventure);
  await page.locator('#loading').waitFor({state:'hidden'});
  const bar=page.locator('.play-bar');
  for(const [width,height] of [[1280,800],[844,390],[561,750],[390,844],[320,680]]){
    await page.setViewportSize({width,height});
    const footer=page.locator('.play-foot');
    for(const message of ['', 'The watch spotted raiders near the stores.']){
      await footer.locator('output').evaluate((element,text)=>element.textContent=text,message);
      const controls=await footer.locator('button,output,#fps').evaluateAll(elements=>elements.filter(element=>element.offsetWidth).map(element=>element.getBoundingClientRect().toJSON()));
      assert.equal(controls.length,message&&width>880?5:4);
      const center=controls[0].top+controls[0].height/2;
      for(const [index,box] of controls.entries()){
        assert.ok(box.left>=(controls[index-1]?.right??0)&&box.right<=width&&box.top<=center&&box.bottom>=center,`Footer at ${width}px: ${index}`);
      }
    }
    await footer.locator('output').evaluate(element=>element.replaceChildren());
    const boxes=await bar.locator('.pc-site-button,.stores .amount,#settings-toggle').evaluateAll(elements=>
      elements.map(element=>element.getBoundingClientRect().toJSON()));
    assert.equal(boxes.length,8);
    if(width===1280)assert.ok(Math.abs((boxes[1].left+boxes[6].right)/2-width/2)<1);
    const middle=boxes[0].top+boxes[0].height/2;
    for(const [index,box] of boxes.entries()){
      assert.ok(box.left>=(boxes[index-1]?.right??0)&&box.right<=width,`Overlap at ${width}px: ${index}`);
      assert.ok(box.top<=middle&&box.bottom>=middle,`Wrapped at ${width}px: ${index}`);
    }
  }
  await bar.locator('.pc-site-button').tap();
  await page.locator('#pc-site-menu').waitFor({state:'visible'});
  await page.keyboard.press('Escape');
  await page.evaluate(()=>{
    mapPlay.adventure.deliver({gold:3});mapPlay.adventure.deliver({gold:4});mapPlay.adventure.deliver({wood:2});
  });
  for(const [kind,delta] of [['gold','+7'],['wood','+2']]){
    const counter=bar.locator(`.amount:has([data-icon=${kind}])`);
    assert.equal(await counter.evaluate(element=>getComputedStyle(element,'::after').content),JSON.stringify(delta));
  }
  assert.doesNotMatch(await page.locator('.expedition output').innerText(),/Harvest sold|Mill delivery/);
  await bar.locator('[data-gain]').first().waitFor({state:'detached',timeout:5000});
  await bar.locator('#settings-toggle').tap();
  const outline=page.getByLabel('Player outline');
  assert.equal(await outline.isChecked(),true);
  await page.evaluate(()=>{
    const {view}=mapPlay,apply=view.setPlayerOutline;
    window.outlineCalls=[];
    view.setPlayerOutline=enabled=>{window.outlineCalls.push(enabled);apply(enabled);};
  });
  await outline.uncheck();
  assert.deepEqual(await page.evaluate(()=>window.outlineCalls),[false]);
  await page.reload();
  await page.waitForFunction(()=>window.mapPlay?.adventure);
  await bar.locator('#settings-toggle').tap();
  assert.equal(await outline.isChecked(),false);
  await outline.check();
  assert.deepEqual(errors,[]);
}finally{await browser.close();}
