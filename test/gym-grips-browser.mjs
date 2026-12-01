import {posecraftURL} from './helpers/server-url.mjs';
posecraftURL(); // Exit before anything starts when the server variable is unset.
import {chromium} from '@playwright/test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {gymGripReviews} from '../examples/gym.js';
import {assertDocument} from '../src/schema.js';
const base=posecraftURL(),browser=await chromium.launch({headless:true,...(process.platform==='win32'?{channel:'msedge'}:{})}),page=await browser.newPage({viewport:{width:1366,height:900},reducedMotion:'reduce'}),errors=[];page.setDefaultTimeout(20000);page.on('pageerror',e=>errors.push(e.message));
async function seek(t){t=Math.round(t*25)/25;await page.locator('#demo-scrub').fill(String(t));await page.locator('#demo-scrub').dispatchEvent('input');await page.waitForFunction(t=>Math.abs(+document.querySelector('#demo-art svg').dataset.sceneTime-t)<.03,t);}
// Hands are drawn by Atlas's skinned mesh, so measure the solved contacts the frame reports instead of grip marker parts.
const grips=()=>page.evaluate(()=>{const active=window.posecraftGallery.frame.contacts?.filter(c=>c.active)||[],gap=side=>{const c=active.find(c=>c.id.endsWith('-'+side));return c?c.error:Infinity;};return {left:gap('left'),right:gap('right')};});
try{
 await fs.mkdir('test-results',{recursive:true});await page.goto(base+'/demos.html?legacy=1#gym-routine');await page.locator('#gym-grip-review').waitFor();
 for(const review of gymGripReviews){
  await page.locator('#gym-grip-review').selectOption(review.clip);await page.waitForFunction(label=>document.querySelector('#demo-caption').textContent.includes(label),review.label);assert.equal(await page.locator('#demo-scrub').getAttribute('max'),String(review.duration));await seek(review.hold);const held=review.clip==='jump-grab-right'?'right':'left',free=held==='left'?'right':'left',g=await grips();assert.ok(g[held]<1,`${review.clip} anchored hand: ${g[held]}`);assert.ok(g[free]>8,`${review.clip} free hand detaches`);await page.locator('#demo-art').screenshot({path:'test-results/'+review.clip+'.png'});
  if(review.clip.startsWith('jump-')){await seek(3.5);const both=await grips();assert.ok(both.left<1&&both.right<1,'second hand joins the bar');}
  await seek(review.duration);assert.match(await page.locator('#demo-time').textContent(),new RegExp(review.duration.toFixed(1)+' /'));await page.locator('#demo-reset').click();assert.equal(await page.locator('#gym-grip-review').inputValue(),review.clip);
 }
 const download=page.waitForEvent('download');await page.locator('#download-demo').click();const d=assertDocument(JSON.parse(await fs.readFile(await(await download).path(),'utf8')));for(const v of gymGripReviews)assert.ok(d.packs.atlas.clips[v.clip]);assert.ok(d.behaviorGraph.activities['recover-failed'].variants.some(v=>v.clip==='release-cheer'));
 await page.locator('#edit-demo').click();await page.locator('#character-workspace').click();await page.locator('#actors').selectOption('atlas');for(const v of gymGripReviews){await page.locator('#clip').selectOption(v.clip);assert.equal(await page.locator('#clip').inputValue(),v.clip);}await page.locator('#scene-workspace').click();await page.locator('#scene-behaviors').click();await page.locator('[data-behavior-page="actions"]').click();await page.locator('#recipe-selected').selectOption('recover-failed');assert.ok((await page.locator('#recipe-variant').textContent()).includes('release-cheer'));
 await page.setViewportSize({width:390,height:844});await page.goto(base+'/demos.html?legacy=1#gym-routine');await page.locator('#gym-grip-review').waitFor();assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1&&document.documentElement.scrollHeight<=innerHeight+1));await page.screenshot({path:'test-results/gym-grips-mobile.png'});assert.deepEqual(errors,[]);console.log('Grip variations passed: anchored/free hands, second grip, individual review/reset, exported clips, Studio recipe access and mobile layout.');
}finally{await browser.close();}
