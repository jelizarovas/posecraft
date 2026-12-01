import {posecraftURL} from './helpers/server-url.mjs';
posecraftURL(); // Exit before anything starts when the server variable is unset.
// Studio's "Export poster" downloads the shared scene-poster contract for the open scene:
// the same bytes as exportScenePoster on the saved document, static and theme-merged.
import {chromium} from '@playwright/test';
import fs from 'node:fs/promises';
import assert from 'node:assert/strict';
import {exportScenePoster} from '../src/scene-poster.js';
const base=posecraftURL();
const browser=await chromium.launch({headless:true,...(process.platform==='win32'?{channel:'msedge'}:{})});
const errors=[];
try{
  const id='wwwzard-stories';
  const page=await browser.newPage({viewport:{width:1280,height:850},acceptDownloads:true,reducedMotion:'reduce'});
  page.on('pageerror',error=>errors.push(error.message));
  await page.goto(base+'/demos.html#'+id);await page.locator('#portfolio-visitor').waitFor();
  await page.locator('#edit-demo').click();await page.locator('#clip').waitFor();
  await page.locator('details.more summary').click();
  const button=page.locator('#poster-export');assert.equal(await button.textContent(),'Export poster');
  assert.equal(await page.evaluate(()=>document.querySelector('#poster-export').previousElementSibling.id),'website-export','next to the website export');
  const downloading=page.waitForEvent('download');await button.click();
  const download=await downloading,svg=await fs.readFile(await download.path(),'utf8');
  assert.equal(download.suggestedFilename(),id+'.poster.svg');
  await page.locator('#toast').filter({hasText:'Poster exported'}).waitFor();
  const exporting=page.waitForEvent('download');await page.locator('#export').click();
  const saved=JSON.parse(await fs.readFile(await (await exporting).path(),'utf8'));
  const expected=await exportScenePoster(saved);assert.equal(expected.idPrefix,'pc-'+saved.id,'shared default prefix');
  assert.equal(expected.mode,'css');assert.equal(svg,expected.svg,'Studio and the Node API produce the same poster');
  assert.doesNotMatch(svg,/<script|<animate|\son\w+=/i);assert.match(svg,/<style>:root,\[data-theme=light\]\{--pc-wwwzard-stories-0:[^}]*\}\[data-theme=dark\]\{--pc-wwwzard-stories-0:/);
  // The poster renders as an image on its own, without the page's theme CSS.
  const size=await page.evaluate(async svg=>{const image=new Image();image.src=URL.createObjectURL(new Blob([svg],{type:'image/svg+xml'}));await image.decode();return [image.naturalWidth,image.naturalHeight];},svg);
  assert.ok(size[0]>0&&size[1]>0);
  assert.deepEqual(errors,[]);
  console.log(JSON.stringify({scene:id,file:download.suggestedFilename(),bytes:Buffer.byteLength(svg),mode:expected.mode,matchesNodeExport:true}));
}finally{await browser.close();}
