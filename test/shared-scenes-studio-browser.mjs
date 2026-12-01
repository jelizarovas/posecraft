// Studio shared scene sets: open the Wwwzard character + desk libraries with the Home and Contact overlays,
// edit the shared character (library commit), edit Contact only (overlay patch), reload (recovery), save the
// set, export libraries + overlays + resolved scenes, verify the exported files in Node and reopen the saved set.
//   POSECRAFT_URL=http://127.0.0.1:5322 node test/shared-scenes-studio-browser.mjs
import {chromium} from '@playwright/test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {fileURLToPath} from 'node:url';
import {resolveScene,libraryHash} from '../src/scene-compose.js';
import {assertDocument} from '../src/schema.js';

const base=process.env.POSECRAFT_URL||'http://127.0.0.1:5322';
const dir=new URL('../releases/shared/',import.meta.url),out=new URL('../test-results/shared-scenes/',import.meta.url);
fs.mkdirSync(out,{recursive:true});
const at=name=>fileURLToPath(new URL(name,out));
const FILES=['wwwzard.character.library.json','wwwzard.desk.library.json','wwwzard.overlay.json','wwwzard-contact.overlay.json'];
const input=FILES.map(name=>({name,mimeType:'application/json',buffer:fs.readFileSync(new URL(name,dir))}));
const original=Object.fromEntries(FILES.map(name=>[name,JSON.parse(fs.readFileSync(new URL(name,dir),'utf8'))]));
const libs=[original[FILES[0]],original[FILES[1]]];
const head=scene=>scene.packs.wwzard.joints.find(joint=>joint.id==='head');
const homeHead=head(resolveScene(original['wwwzard.overlay.json'],libs)),contactHead=head(resolveScene(original['wwwzard-contact.overlay.json'],libs));
const toast=(page,text)=>page.waitForFunction(text=>document.querySelector('#toast').textContent.includes(text),text);
const draft=page=>page.evaluate(()=>JSON.parse(localStorage.getItem('posecraft.studio.v2')));
async function openSet(page,files){await page.locator('#shared-file').setInputFiles(files);await page.locator('#shared-scenes:not(.hidden)').waitFor();}
async function setPivot(page,axis,value){
  if(await page.locator('#pivot-'+axis).count()===0)await page.locator('.inspector-tabs [data-panel=pose]').click();
  await page.locator('#pivot-'+axis).fill(String(value));await page.locator('#pivot-'+axis).dispatchEvent('change');
}

const browser=await chromium.launch({headless:true,...(process.platform==='win32'?{channel:'msedge'}:{})});
try{
  const context=await browser.newContext({viewport:{width:1300,height:850},acceptDownloads:true});
  const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
  // An in-memory directory stands in for the folder picker; the export writes through the same handle API.
  await page.addInitScript(()=>{
    window.exportedFiles={};
    window.showDirectoryPicker=async()=>{await window.exportGate;return {getFileHandle:async name=>({createWritable:async()=>{let text='';return {write:async chunk=>{text+=chunk;},close:async()=>{window.exportedFiles[name]=text;},abort:async()=>{}};}})};};
  });
  await page.goto(base+'/');await page.locator('#clip').waitFor();
  await openSet(page,input);await toast(page,'Opened 2 shared scenes and 2 libraries');
  assert.deepEqual(await page.locator('#shared-scene option').evaluateAll(options=>options.map(o=>o.value)),['wwwzard','wwwzard-contact']);
  assert.equal((await draft(page)).id,resolveScene(original['wwwzard.overlay.json'],libs).id);
  assert.match(await page.locator('#shared-status').textContent(),/No uncommitted edits/);
  assert.equal(await page.locator('#shared-commit').isDisabled(),true);

  // 1. Shared character edit from Home: move the head pivot and commit it to the library.
  await setPivot(page,'x',homeHead.x+7);
  await page.waitForFunction(()=>document.querySelector('#shared-scenes').dataset.pending==='true');
  await page.locator('#shared-target').selectOption('library');
  await page.locator('#shared-commit').click();
  await toast(page,'Shared library wwwzard.character updated. Scenes changed: home, contact.');
  assert.match(await page.locator('#shared-status').textContent(),/No uncommitted edits · set not saved/);
  await page.screenshot({path:at('home-after-library-commit.png')});

  // 2. Contact sees the shared edit; an overlay-only edit there stays in Contact.
  await page.locator('#shared-scene').selectOption('wwwzard-contact');
  await page.waitForFunction(()=>JSON.parse(localStorage.getItem('posecraft.studio.v2')).packs.wwzard.parts.some(p=>p.id==='left-sleeve-shadow'));
  assert.equal(head(await draft(page)).x,homeHead.x+7,'Contact resolves with the shared head pivot');
  await page.locator('#shared-target').selectOption('overlay');
  await setPivot(page,'y',contactHead.y-9);
  await page.locator('#shared-commit').click();
  await toast(page,'Stored in wwwzard-contact.overlay.json as a patch. Scenes changed: contact.');
  await page.screenshot({path:at('contact-after-overlay-commit.png')});

  // 3. Reload: the set, active scene and unsaved state come back with the recovery draft.
  await page.reload();await page.locator('#shared-scenes:not(.hidden)').waitFor();
  assert.equal(await page.locator('#shared-scene').inputValue(),'wwwzard-contact');
  assert.match(await page.locator('#shared-status').textContent(),/set not saved/);

  // 4. Save the set.
  const downloading=page.waitForEvent('download');await page.locator('#shared-save').click();
  const download=await downloading;assert.equal(download.suggestedFilename(),'wwwzard.posecraft-shared.json');
  const savedPath=at('wwwzard.posecraft-shared.json');await download.saveAs(savedPath);
  const saved=JSON.parse(fs.readFileSync(savedPath,'utf8'));
  assert.equal(saved.format,'posecraft-shared-scenes');
  assert.match(await page.locator('#shared-status').textContent(),/^No uncommitted edits$/);

  // 5. Export libraries, overlays and resolved scenes.
  await page.locator('#shared-export').click();await toast(page,'Exported 6 files');
  const files=await page.evaluate(()=>window.exportedFiles);
  assert.deepEqual(Object.keys(files).sort(),['wwwzard-contact.overlay.json','wwwzard-contact.scene.json','wwwzard.character.library.json','wwwzard.desk.library.json','wwwzard.overlay.json','wwwzard.scene.json']);
  for(const [name,text] of Object.entries(files))fs.writeFileSync(new URL(name,out),text);
  const parse=name=>JSON.parse(files[name]),character=parse('wwwzard.character.library.json'),desk=parse('wwwzard.desk.library.json');
  assert.equal(character.hash,libraryHash(character));assert.notEqual(character.hash,original[FILES[0]].hash);
  assert.equal(files['wwwzard.desk.library.json'],JSON.stringify(original[FILES[1]])+'\n','desk library unchanged');
  assert.equal(head(character).x,homeHead.x+7);assert.equal(head(character).y,homeHead.y,'overlay edit stayed out of the library');
  for(const scene of ['wwwzard','wwwzard-contact']){
    const overlay=parse(`${scene}.overlay.json`);
    assert.equal(overlay.libraries['wwwzard.character'],character.hash);
    const resolved=resolveScene(overlay,[character,desk]);assertDocument(resolved);
    assert.equal(JSON.stringify(resolved)+'\n',files[`${scene}.scene.json`],`${scene}.scene.json is its overlay resolved`);
    assert.equal(head(resolved).x,homeHead.x+7,`${scene} picks up the shared edit`);
  }
  assert.equal(head(parse('wwwzard.scene.json')).y,homeHead.y,'Home is unaffected by the Contact overlay edit');
  assert.equal(head(parse('wwwzard-contact.scene.json')).y,contactHead.y-9);
  const contactJoints=parse('wwwzard-contact.overlay.json').scene.packs.wwzard.joints;
  assert.deepEqual(contactJoints.find(entry=>entry==='head'||entry.$inherit==='head'||entry.id==='head'),{$inherit:'head',y:contactHead.y-9},'Contact stores a patch, not a copy');
  assert.deepEqual(parse('wwwzard.overlay.json').scene.packs.wwzard.joints,{$inherit:true},'Home keeps inheriting every joint');

  // 6. Reopen the saved set in a fresh browser profile; it matches the export.
  const fresh=await browser.newContext({viewport:{width:1300,height:850}}),second=await fresh.newPage();second.on('pageerror',e=>errors.push(e.message));
  await second.goto(base+'/');await second.locator('#clip').waitFor();
  await openSet(second,[{name:'wwwzard.posecraft-shared.json',mimeType:'application/json',buffer:fs.readFileSync(savedPath)}]);
  await second.locator('#shared-scene').selectOption('wwwzard-contact');
  await second.waitForFunction(()=>JSON.parse(localStorage.getItem('posecraft.studio.v2')).packs.wwzard.parts.some(p=>p.id==='left-sleeve-shadow'));
  assert.equal(JSON.stringify(await draft(second)),JSON.stringify(parse('wwwzard-contact.scene.json')));
  // Opening an ordinary project closes the set (Studio keeps working on plain scenes).
  await second.locator('#shared-close').click();await second.locator('#shared-scenes.hidden').waitFor({state:'attached'});
  assert.equal(await second.evaluate(()=>localStorage.getItem('posecraft.studio.v2.shared')),null);
  await fresh.close();

  // 7. A commit made while an export is writing keeps the set unsaved (review 4a).
  await page.evaluate(()=>{window.exportGate=new Promise(resolve=>{window.releaseExport=resolve;});});
  await page.locator('#shared-export').click();
  await setPivot(page,'x',homeHead.x+3);await page.locator('#shared-commit').click();
  await toast(page,'Stored in wwwzard-contact.overlay.json as a patch');
  await page.evaluate(()=>window.releaseExport());await toast(page,'Exported 6 files');
  assert.match(await page.locator('#shared-status').textContent(),/set not saved/);
  await page.evaluate(()=>{window.exportGate=undefined;});

  // 8. A restore that finishes after the draft was replaced does not reattach the set (review 4b).
  let releaseModule;const moduleGate=new Promise(resolve=>{releaseModule=resolve;});
  await page.route(/scene-overlay-authoring\.js/,async route=>{await moduleGate;await route.continue();});
  await page.reload();await page.locator('#clip').waitFor();
  await page.locator('#file').setInputFiles({name:'contact.posecraft.json',mimeType:'application/json',buffer:Buffer.from(files['wwwzard-contact.scene.json'])});
  await toast(page,'Project opened');
  const backup=page.waitForEvent('download');releaseModule();
  assert.equal((await backup).suggestedFilename(),'shared-scenes-backup.posecraft-shared.json');
  await page.waitForFunction(()=>localStorage.getItem('posecraft.studio.v2.shared')===null);
  assert.equal(await page.locator('#shared-scenes').evaluate(el=>el.classList.contains('hidden')),true);
  await page.unroute(/scene-overlay-authoring\.js/);

  // Hold the authoring module on the next page load, so restore() and open() are both mid-await.
  const hold=async()=>{let release;const gate=new Promise(resolve=>{release=resolve;});await page.route(/scene-overlay-authoring\.js/,async route=>{await gate;await route.continue();});await page.reload();await page.locator('#clip').waitFor();return async()=>{release();await page.waitForTimeout(300);await page.unroute(/scene-overlay-authoring\.js/);};};
  const panelHidden=()=>page.locator('#shared-scenes').evaluate(el=>el.classList.contains('hidden'));

  // 9. A slow open overtaken by a newer project does not replace it (review2 5a).
  let release=await hold();
  await page.locator('#shared-file').setInputFiles(input);
  await page.locator('#file').setInputFiles({name:'contact.posecraft.json',mimeType:'application/json',buffer:Buffer.from(files['wwwzard-contact.scene.json'])});
  await toast(page,'Project opened');
  await release();await toast(page,'Another project opened while these files were loading');
  assert.equal(await panelHidden(),true);
  assert.ok((await draft(page)).packs.plane,'the Contact project stays open');

  // 10. A failed open does not cancel a pending restore (review2 5b).
  await openSet(page,input);await toast(page,'Opened 2 shared scenes');
  await setPivot(page,'y',homeHead.y+2);await page.locator('#shared-commit').click();await toast(page,'Stored in wwwzard.overlay.json');
  release=await hold();
  await page.locator('#shared-file').setInputFiles(input.slice(0,2));
  await release();await toast(page,'Open at least one scene overlay');
  assert.equal(await panelHidden(),false,'the recovery set was restored');
  assert.match(await page.locator('#shared-status').textContent(),/set not saved/);
  assert.notEqual(await page.evaluate(()=>localStorage.getItem('posecraft.studio.v2.shared')),null);

  // 11. Opening a set over a restored unsaved set backs the unsaved set up first (review2 5c).
  release=await hold();
  await page.locator('#shared-file').setInputFiles(input);
  const before=page.waitForEvent('download');await release();
  assert.equal((await before).suggestedFilename(),'shared-scenes-before-open.posecraft-shared.json');
  await toast(page,'Opened 2 shared scenes');
  assert.doesNotMatch(await page.locator('#shared-status').textContent(),/set not saved/);

  // 12. A refused commit does not trap the user in a scene (review3 2). The authoring module is served with a switch
  // that makes commits fail, standing in for any refusal.
  const failing=/scene-overlay-authoring\.js/;
  await page.route(failing,async route=>{
    const response=await route.fetch(),text=await response.text();
    const body=text.replace('export function commitSharedSceneEdit(','export function commitSharedSceneEdit(...args){if(globalThis.failSharedCommit)throw new Error("Simulated refusal.");return realCommitSharedSceneEdit(...args);}\nfunction realCommitSharedSceneEdit(');
    assert.notEqual(body,text,'commit switch installed');await route.fulfill({response,body});
  });
  await page.reload();await page.locator('#shared-scenes:not(.hidden)').waitFor();
  assert.equal(await page.locator('#shared-scene').inputValue(),'wwwzard');
  await setPivot(page,'x',homeHead.x+11);await page.evaluate(()=>{window.failSharedCommit=true;});
  page.once('dialog',dialog=>{assert.match(dialog.message(),/Simulated refusal[\s\S]*Leave this scene anyway/);dialog.dismiss();});
  await page.locator('#shared-scene').selectOption('wwwzard-contact');
  await page.waitForFunction(()=>document.querySelector('#shared-scenes').dataset.pending==='true');
  assert.equal(await page.locator('#shared-scene').inputValue(),'wwwzard','Cancel keeps the edits in Home');
  assert.equal(head(await draft(page)).x,homeHead.x+11);
  page.once('dialog',dialog=>dialog.accept());
  const uncommitted=page.waitForEvent('download');
  await page.locator('#shared-scene').selectOption('wwwzard-contact');
  const saved11=await uncommitted;assert.equal(saved11.suggestedFilename(),'wwwzard-uncommitted.posecraft.json');
  await saved11.saveAs(at('wwwzard-uncommitted.posecraft.json'));
  assert.equal(head(JSON.parse(fs.readFileSync(at('wwwzard-uncommitted.posecraft.json'),'utf8'))).x,homeHead.x+11,'the uncommitted edit is in the download');
  await page.waitForFunction(()=>JSON.parse(localStorage.getItem('posecraft.studio.v2')).packs.plane);
  assert.equal(await page.locator('#shared-scene').inputValue(),'wwwzard-contact');
  await page.evaluate(()=>{window.failSharedCommit=false;});
  await page.unroute(failing);

  // 13. A recovery set that no longer matches the draft is backed up before it is dropped (review3 4).
  await setPivot(page,'y',contactHead.y+4);await page.locator('#shared-commit').click();await toast(page,'Stored in wwwzard-contact.overlay.json');
  await page.evaluate(()=>{const doc=JSON.parse(localStorage.getItem('posecraft.studio.v2'));doc.id='another-draft';localStorage.setItem('posecraft.studio.v2',JSON.stringify(doc));});
  const dropped=page.waitForEvent('download');await page.reload();
  assert.equal((await dropped).suggestedFilename(),'shared-scenes-backup.posecraft-shared.json');
  await page.waitForFunction(()=>localStorage.getItem('posecraft.studio.v2.shared')===null);
  assert.equal(await panelHidden(),true);

  assert.deepEqual(errors,[]);
  console.log(`Studio shared scenes passed: library commit reached Home and Contact (${original[FILES[0]].hash} -> ${character.hash}), Contact overlay patch stayed local, reload recovery, save/reopen and export of 6 files. Screenshots and exported files in test-results/shared-scenes/.`);
}finally{await browser.close();}
