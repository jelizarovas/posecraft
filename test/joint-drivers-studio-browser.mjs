import {posecraftURL} from './helpers/server-url.mjs';
posecraftURL(); // Exit before anything starts when the server variable is unset.
// Studio joint-driver editor: shows the Wwwzard wrist drivers, edits a stop
// with undo/redo, then authors a new driver on a second rig (Ona's head) and
// proves it survives project save/reopen and changes the rendered pose.
//   POSECRAFT_URL=http://127.0.0.1:<port> node test/joint-drivers-studio-browser.mjs
import {chromium} from '@playwright/test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const base = posecraftURL();
const key = 'posecraft.studio.v2.demo.expression-ensemble';
const browser = await chromium.launch({headless: true, ...(process.platform === 'win32' ? {channel: 'msedge'} : {})});
const errors = [];
const saved = page => page.evaluate(key => JSON.parse(localStorage.getItem(key)), key);
const joint = (doc, pack, id) => doc.packs[pack].joints.find(j => j.id === id);
try {
  const page = await browser.newPage({viewport: {width: 1280, height: 900}, acceptDownloads: true, reducedMotion: 'reduce'});
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(base + '/?demo=expression-ensemble');
  await page.locator('#character-workspace').click();
  await page.locator('#clip').waitFor();
  await page.locator('#actors').selectOption('wwzard');
  await page.locator('[data-select-joint="leftHand"]').click();
  // The cast pack's wrist drivers are listed with their channels and stops.
  await page.locator('.joint-drivers .driver').first().waitFor();
  assert.equal(await page.locator('.joint-drivers .driver').count(), 6);
  assert.deepEqual(await page.locator('[data-driver-channel]').evaluateAll(s => s.map(e => e.value)), ['leftGrip.bend', 'nearRetract.bend', 'waveNear.bend', 'clutchNear.bend', 'poundNear.bend', 'heartNear.bend']);
  const original = joint(await saved(page) || {packs: {wwzard: {joints: []}}}, 'wwzard', 'leftHand')?.drivers ?? null;
  // Edit the retract driver's last stop.
  const stop = page.locator('[data-stop="1.2.1"]');
  assert.equal(await stop.inputValue(), '-48');
  await stop.fill('-50'); await stop.press('Tab');
  await page.waitForFunction(key => JSON.parse(localStorage.getItem(key))?.packs.wwzard.joints.find(j => j.id === 'leftHand').drivers[1].stops[2][1] === -50, key);
  // An invalid edit (stop values out of order) is rejected by the schema.
  await page.locator('[data-stop="1.1.0"]').fill('5'); await page.locator('[data-stop="1.1.0"]').press('Tab');
  assert.equal(joint(await saved(page), 'wwzard', 'leftHand').drivers[1].stops[1][0], .5, 'out-of-order stop rejected');
  // The inspector shows the kept value again and the message names the problem.
  await page.waitForFunction(() => document.querySelector('[data-stop="1.1.0"]')?.value === '0.5');
  assert.match(await page.locator('#toast').textContent(), /Driver 2 stop values must increase: stop 3 \(1\) is not above stop 2 \(5\)/);
  // Undo restores the authored stop; redo reapplies it.
  await page.locator('#undo').click();
  assert.equal(joint(await saved(page), 'wwzard', 'leftHand').drivers[1].stops[2][1], -48);
  if (original) assert.deepEqual(joint(await saved(page), 'wwzard', 'leftHand').drivers, original);
  await page.locator('#redo').click();
  assert.equal(joint(await saved(page), 'wwzard', 'leftHand').drivers[1].stops[2][1], -50);
  await page.locator('#undo').click();

  // The pack's expression crossfade is a Motion inspector setting with undo.
  await page.locator('[data-panel="motion"]').click();
  assert.equal(await page.locator('#expression-blend').inputValue(), '0.45');
  await page.locator('#expression-blend').fill('0.8'); await page.locator('#expression-blend').press('Tab');
  await page.waitForFunction(key => JSON.parse(localStorage.getItem(key))?.packs.wwzard.expressionBlend === .8, key);
  await page.locator('#expression-blend').fill('9'); await page.locator('#expression-blend').press('Tab');
  await page.waitForFunction(() => document.querySelector('#expression-blend')?.value === '0.8');
  assert.equal((await saved(page)).packs.wwzard.expressionBlend, .8, 'out-of-range blend rejected');
  await page.locator('#undo').click();
  assert.equal((await saved(page)).packs.wwzard.expressionBlend, .45);
  await page.locator('#redo').click();
  assert.equal((await saved(page)).packs.wwzard.expressionBlend, .8);
  await page.locator('[data-panel="pose"]').click();

  // Second rig: Ona's head gains a driver authored entirely in Studio.
  await page.locator('#actors').selectOption('ona');
  await page.locator('[data-select-joint="head"]').click();
  assert.equal(await page.locator('.joint-drivers .driver').count(), 0);
  const headMatrix = () => page.locator('#art svg [data-joint="head"][data-fragment="hair-front"]').first().getAttribute('transform').then(t => t.match(/-?[\d.]+/g).map(Number));
  const hairBefore = await headMatrix();
  await page.locator('#driver-add').click();
  await page.locator('[data-driver-channel="0"]').selectOption('leftArm.rotation');
  await page.waitForFunction(key => JSON.parse(localStorage.getItem(key))?.packs.ona.joints.find(j => j.id === 'head').drivers?.[0].channel === 'leftArm.rotation', key);
  await page.locator('[data-add-stop="0"]').click();
  await page.waitForFunction(key => JSON.parse(localStorage.getItem(key))?.packs.ona.joints.find(j => j.id === 'head').drivers[0].stops.length === 3, key);
  for (const [s, value] of [[0, 14], [1, 14], [2, 14]]) { const input = page.locator(`[data-stop="0.${s}.1"]`); await input.fill(String(value)); await input.press('Tab'); }
  await page.waitForFunction(key => JSON.parse(localStorage.getItem(key))?.packs.ona.joints.find(j => j.id === 'head').drivers[0].stops.every(s => s[1] === 14), key);
  const authored = joint(await saved(page), 'ona', 'head').drivers;
  assert.equal(authored.length, 1);
  // The head's drawn placement moves 14 units along its parent's x axis.
  await page.waitForFunction(before => { const t = document.querySelector('#art svg [data-joint="head"][data-fragment="hair-front"]')?.getAttribute('transform')?.match(/-?[\d.]+/g)?.map(Number); return t && Math.abs(t[4] - before[4] - 14) < .5; }, hairBefore).catch(async error => { throw new Error(`head did not move: ${hairBefore} -> ${await headMatrix()}`); });
  // Remove a stop and put it back with undo.
  await page.locator('[data-remove-stop="0.1"]').click();
  await page.waitForFunction(key => JSON.parse(localStorage.getItem(key))?.packs.ona.joints.find(j => j.id === 'head').drivers[0].stops.length === 2, key);
  await page.locator('#undo').click();
  assert.deepEqual(joint(await saved(page), 'ona', 'head').drivers, authored);

  // Save the project, reopen it in a fresh Studio, and find the driver there.
  const download = page.waitForEvent('download'); await page.locator('#export').click();
  const project = JSON.parse(fs.readFileSync(await (await download).path(), 'utf8'));
  assert.deepEqual(joint(project, 'ona', 'head').drivers, authored);
  const fresh = await browser.newPage({viewport: {width: 1280, height: 900}, reducedMotion: 'reduce'});
  fresh.on('pageerror', error => errors.push(error.message));
  await fresh.goto(base + '/?demo=wwzard-desk');
  await fresh.locator('#file').setInputFiles({name: 'lineup.posecraft.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(project))});
  await fresh.locator('#actors').selectOption('ona');
  await fresh.locator('[data-select-joint="head"]').click();
  await fresh.locator('.joint-drivers .driver').first().waitFor();
  assert.equal(await fresh.locator('[data-driver-channel="0"]').inputValue(), 'leftArm.rotation');
  assert.equal(await fresh.locator('[data-stop="0.2.1"]').inputValue(), '14');
  // The blend setting reopened with the project.
  assert.equal(project.packs.wwzard.expressionBlend, .8);
  await fresh.locator('#actors').selectOption('wwzard'); await fresh.locator('[data-panel="motion"]').click();
  assert.equal(await fresh.locator('#expression-blend').inputValue(), '0.8');
  await fresh.locator('[data-panel="pose"]').click(); await fresh.locator('#actors').selectOption('ona'); await fresh.locator('[data-select-joint="head"]').click();
  // Removing the only driver deletes the field.
  await fresh.locator('[data-remove-driver="0"]').click();
  await fresh.waitForFunction(() => !document.querySelector('.joint-drivers .driver'));
  assert.equal(errors.length, 0, errors.join('\n'));
  console.log('Joint driver editor and expression blend: listed, edited, validated, undone, authored on a second rig, saved and reopened.');
} finally { await browser.close(); }
