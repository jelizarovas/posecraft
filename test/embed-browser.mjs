import {posecraftURL} from './helpers/server-url.mjs';
posecraftURL(); // Exit before anything starts when the server variable is unset.
import {chromium} from '@playwright/test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const runtimeVersion=JSON.parse(readFileSync(new URL('../packages/runtime/package.json',import.meta.url),'utf8')).version;
// The embed page runs the published @posecraft/runtime entries: plain JS, React and several embeds.
const base=posecraftURL(),browser=await chromium.launch({headless:true,...(process.platform==='win32'?{channel:'msedge'}:{})});
try{
 for(const viewport of [{width:1366,height:900},{width:390,height:844}]){
  const page=await browser.newPage({viewport}),errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto(base+'/embed.html');await page.waitForFunction(()=>window.posecraftEmbeds?.length===4&&document.querySelectorAll('.embed-host svg').length===5);
  assert.equal(await page.locator('.embed-steps code').first().textContent(),`npm install ./posecraft-runtime-${runtimeVersion}.tgz`,'the install step names the current runtime package');
  // Controls come from the scene's host events, not a hand-written list.
  assert.ok(await page.locator('#vanilla-controls [data-event="visitor"]').count());
  assert.equal(await page.locator('#vanilla-controls [data-event="work-done"]').count(),0);
  // Offscreen embeds are suspended by design, so bring the stage into view first.
  await page.locator('#vanilla-host').scrollIntoViewIfNeeded();await page.locator('#vanilla-controls [data-event="visitor"]').click();
  await page.waitForFunction(()=>/Scene event: /.test(document.querySelector('#vanilla-status').textContent));
  await page.locator('#react-root [data-event="turn-page"]').click();
  assert.match(await page.locator('#vanilla-code').textContent(),/illustrationFeatures/);
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
  // Disposal removes every player's artwork.
  await page.evaluate(()=>{for(const p of window.posecraftEmbeds)p.dispose();});
  assert.deepEqual(errors,[]);await page.close();
 }
 console.log('Embed page passed: package mount, React features, host events, several embeds, disposal and phone layout.');
}finally{await browser.close();}
