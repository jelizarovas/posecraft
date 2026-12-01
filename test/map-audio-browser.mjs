import assert from 'node:assert/strict';
import {suiteServer} from './helpers/server-url.mjs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {chromium} from '@playwright/test';

// POSECRAFT_URL, else a Vite server with the project config on POSECRAFT_PORT or a free port.
const server = await suiteServer('map-audio', {configFile: path.join(fileURLToPath(new URL('..', import.meta.url)), 'vite.config.js')});
const stop = () => server.close();

const browser = await chromium.launch({headless: true, ...(process.platform === 'win32' ? {channel: 'msedge'} : {})}).catch(error => stop().then(() => { throw error; }));
try {
  const page = await browser.newPage({viewport: {width: 1280, height: 720}});
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(server.base + '/play.html');
  await page.waitForFunction(() => window.mapPlay?.view);
  await page.evaluate(() => mapPlay.view.ready);
  await page.evaluate(() => mapPlay.townLife?.dispose());
  const before = await page.evaluate(() => ({context: mapPlay.audio.context, cues: mapPlay.audio.recentCues().length}));
  assert.equal(before.context, null, 'AudioContext must not exist before a gesture');
  assert.equal(before.cues, 0);
  await page.mouse.click(640, 400);
  await page.waitForFunction(() => mapPlay.audio.context?.state === 'running');
  const destination = await page.evaluate(() => {
    const {view, map} = mapPlay;
    const actor = view.controller.actors.get(map.actors[0].id);
    for (const [dx, dy] of [[4, 0], [0, 4], [-4, 0], [0, -4], [5, 2], [3, 3]]) {
      const point = {x: actor.x + dx, y: actor.y + dy};
      if (!view.controller.index.isPointBlocked(point.x, point.y, 0.12)) return point;
    }
    throw new Error('No walkable destination');
  });
  await page.evaluate(point => { mapPlay.view.controller.moveTo(mapPlay.map.actors[0].id, point, {gait: 'walk'}); }, destination);
  await page.waitForFunction(() => mapPlay.audio.recentCues().some(cue => cue.name === 'step'), null, {timeout: 10000});
  const heard = await page.evaluate(() => {
    const cues = mapPlay.audio.recentCues();
    const step = cues.find(cue => cue.name === 'step');
    return {step, early: cues.some(cue => cue.time < 0), state: mapPlay.audio.context.state};
  });
  assert.equal(heard.state, 'running');
  assert.equal(heard.early, false);
  assert.ok(heard.step.gain > 0 && heard.step.gain <= 0.2, `step gain ${heard.step.gain}`);
  assert.ok(['grass', 'road', 'sand'].includes(heard.step.surface), heard.step.surface);
  await page.getByRole('button', {name: 'Open game settings'}).click();
  const volume = page.getByLabel('Volume');
  await volume.evaluate(input => {
    input.value = '0.2';
    input.dispatchEvent(new Event('input', {bubbles: true}));
    input.dispatchEvent(new Event('change', {bubbles: true}));
  });
  await page.getByLabel('Sound', {exact: true}).uncheck();
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('posecraft-map-play-settings-v1')));
  assert.equal(saved.volume, 0.2);
  assert.equal(saved.sound, false);
  assert.equal(typeof saved.volume, 'number');
  assert.deepEqual(errors, []);
  console.log(JSON.stringify({passed: true, surface: heard.step.surface, gain: heard.step.gain, base: server.base}));
} finally {
  await browser.close();
  await stop();
}
