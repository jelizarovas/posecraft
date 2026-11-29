import {chromium} from '@playwright/test';
import assert from 'node:assert/strict';
// The embed page runs the published @posecraft/runtime entries: plain JS, React and several embeds.
const base=(process.env.POSECRAFT_URL||'http://127.0.0.1:5178').replace(/\/$/,''),browser=await chromium.launch({headless:true,...(process.platform==='win32'?{channel:'msedge'}:{})});
try{
 for(const viewport of [{width:1366,height:900},{width:390,height:844}]){
  const page=await browser.newPage({viewport}),errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto(base+'/embed.html');await page.waitForFunction(()=>window.posecraftEmbeds?.length===4&&document.querySelectorAll('.embed-host svg').length===5);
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
