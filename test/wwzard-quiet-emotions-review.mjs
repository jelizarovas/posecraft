import {posecraftURL} from './helpers/server-url.mjs';
posecraftURL(); // Exit before anything starts when the server variable is unset.
// Visual review for the lineup Wwwzard's quiet emotions. Renders the real
// expression-ensemble document with the runtime SVG renderer, cropped to the
// seated unit at embed size (340 px wide), and captures the live lineup page.
//   POSECRAFT_URL=http://127.0.0.1:<port> REVIEW_LABEL=after node test/wwzard-quiet-emotions-review.mjs
// Writes PNG contact sheets under artifacts/wwzard-quiet-emotions/<label>/.
import fs from 'node:fs/promises';
import {chromium} from '@playwright/test';
import {createDemo} from '../examples/showcase.js';
import {wwzardEmotions} from '../examples/wwzard-cast.js';
import {SceneController, STEP} from '../src/scene.js';
import {EpisodeController} from '../src/episode.js';
import {renderSVG} from '../src/svg.js';

const base = posecraftURL();
const label = process.env.REVIEW_LABEL || 'after';
const out = `artifacts/wwzard-quiet-emotions/${label}`;
const quiet = (process.env.EMOTIONS || 'sad,sleepy,relieved,scared,hurt').split(',');
await fs.mkdir(out, {recursive: true});

// Pack bounds placed in scene space, with headroom for the hat.
const crop = {x: 46, y: 104, width: 228, height: 306}, width = 340, height = Math.round(width * crop.height / crop.width);
const advance = (c, seconds) => { for (let i = 0; i < Math.round(seconds / STEP); i++) c.step(STEP); };
let serial = 0;
const draw = (doc, c) => renderSVG(doc, c.frame(), {idPrefix: 'q' + serial++})
  .replace(/viewBox="[^"]*"/, `viewBox="${crop.x} ${crop.y} ${crop.width} ${crop.height}"`)
  .replace(/<svg([^>]*?)\swidth="[^"]*"/, '<svg$1').replace(/<svg([^>]*?)\sheight="[^"]*"/, '<svg$1');
const neighbours = emotion => { const i = wwzardEmotions.indexOf(emotion); return [wwzardEmotions[i - 1] || 'neutral', wwzardEmotions[i + 1] || 'neutral']; };
const fresh = (emotion, settle = 1.5) => {
  const doc = createDemo('expression-ensemble'), c = new SceneController(structuredClone(doc));
  c.setInput('wwzard', 'emotion', emotion); advance(c, settle); return {doc, c};
};

function rows(emotion) {
  const [previous, next] = neighbours(emotion), duration = createDemo('expression-ensemble').packs.wwzard.clips['feel-' + emotion].duration;
  const result = [];
  for (const from of ['neutral', previous]) {
    // The last frame before the switch, then +0.0 s at the switch itself (no
    // time advanced), so a pop between the two cells cannot hide.
    const {doc, c} = fresh(from, 1.3), cells = [{svg: draw(doc, c), caption: `${from} before switch`}];
    c.setInput('wwzard', 'emotion', emotion);
    for (let i = 0; i <= 7; i++) { cells.push({svg: draw(doc, c), caption: `${from}→${emotion} +${(i * .1).toFixed(1)}s`}); advance(c, .1); }
    result.push({title: `In from ${from}`, cells});
  }
  // One full loop, 16 even samples (quarter-speed review of a 60 Hz loop).
  const {doc, c} = fresh(emotion, 2), loop = [];
  for (let i = 0; i < 16; i++) { loop.push({svg: draw(doc, c), caption: `${emotion} ${(i * duration / 16).toFixed(2)}/${duration}s`}); advance(c, duration / 16); }
  result.push({title: `Loop ${duration}s`, cells: loop.slice(0, 8)}, {title: '', cells: loop.slice(8)});
  for (const to of [next, 'neutral']) for (const phase of [.3, .7]) {
    const {doc, c} = fresh(emotion, 2 + duration * phase), cells = [{svg: draw(doc, c), caption: `${emotion}@${Math.round(phase * 100)}% before switch`}];
    c.setInput('wwzard', 'emotion', to);
    for (let i = 0; i <= 7; i++) { cells.push({svg: draw(doc, c), caption: `${emotion}@${Math.round(phase * 100)}%→${to} +${(i * .1).toFixed(1)}s`}); advance(c, .1); }
    result.push({title: `Out to ${to} from ${Math.round(phase * 100)}% of loop`, cells});
  }
  return result;
}

const sheet = (title, sections) => `<!doctype html><style>body{margin:0;background:#ede4db;font:12px system-ui;color:#333}h1{font-size:16px;margin:10px}h2{font-size:12px;margin:8px 10px 2px}
.row{display:flex;gap:2px;padding:0 10px}figure{margin:0;background:#ede4db;border:1px solid #d6c9bc}svg{display:block;width:${width}px;height:${height}px}figcaption{padding:2px 4px;font-size:11px}</style>
<h1>${title}</h1>${sections.map(s => `<h2>${s.title}</h2><div class="row">${s.cells.map(cell => `<figure>${cell.svg}<figcaption>${cell.caption}</figcaption></figure>`).join('')}</div>`).join('')}`;

const browser = await chromium.launch({headless: true, channel: 'msedge'});
try {
  const page = await browser.newPage({viewport: {width: 9 * (width + 4) + 20, height: 900}});
  await page.goto(base + '/demos.html');
  for (const emotion of quiet) {
    await page.setContent(sheet(`Wwwzard ${emotion} (${label}) — 340 px embed crop`, rows(emotion)));
    await page.screenshot({path: `${out}/${emotion}.png`, fullPage: true});
  }
  // Every emotion at one settled time, side by side, at 170 px (lineup thumbnail scale).
  const all = wwzardEmotions.map(emotion => { const {doc, c} = fresh(emotion, 2.2); return {svg: draw(doc, c).replace('<svg', '<svg style="width:170px;height:' + Math.round(height / 2) + 'px"'), caption: emotion}; });
  await page.setViewportSize({width: 7 * 176 + 20, height: 900});
  await page.setContent(sheet(`All emotions (${label}) at lineup thumbnail scale`, [{title: '', cells: all.slice(0, 7)}, {title: '', cells: all.slice(7)}]));
  await page.screenshot({path: `${out}/all-emotions.png`, fullPage: true});

  // Frames 0-6 (60 Hz) after switching, for the pairs that popped worst
  // before expression offsets crossfaded, at the real embed widths.
  const pairs = (process.env.SWITCH_PAIRS || 'sad>surprised,relieved>sad,surprised>sad,excited>focused,curious>scared,scared>hurt,relieved>wink,hurt>relieved,relieved>hurt,excited>sad,sleepy>angry').split(',');
  for (const w of [164, 99]) {
    const sections = pairs.map(pair => {
      const [from, to] = pair.split('>'), {doc, c} = fresh(from, 1.7), cells = [{svg: draw(doc, c), caption: `${from} before`}];
      c.setInput('wwzard', 'emotion', to);
      for (let f = 0; f <= 6; f++) { cells.push({svg: draw(doc, c), caption: `${to} f${f}`}); advance(c, 1 / 60); }
      return {title: `${from} → ${to}`, cells: cells.map(cell => ({...cell, svg: cell.svg.replace('<svg', `<svg style="width:${w}px;height:${Math.round(w * crop.height / crop.width)}px"`)}))};
    });
    await page.setViewportSize({width: 8 * (w + 4) + 20, height: 900});
    await page.setContent(sheet(`Expression switch frames 0-6 at 60 Hz (${label}), ${w} px`, sections));
    await page.screenshot({path: `${out}/expression-switch-${w}.png`, fullPage: true});
  }

  // Director: www-after-hours "goodnight" keys surprised -> relieved at 1.1 s.
  // Episode frames are sampled by time, so each cell is an independent seek.
  {
    const project = createDemo('www-after-hours'), episode = new EpisodeController(project), start = 8;
    const shotScene = project.scenes[project.shots.find(s => s.id === 'goodnight').scene];
    const cells = [];
    for (let t = .9; t <= 1.71; t += .1) {
      // The shot's camera is on Ona and Rusty here; frame the wizard instead.
      const shotFrame = episode.frame(start + t), frame = {...shotFrame, camera: {...shotFrame.camera, x: 190, y: 220, zoom: 2.2}}, svg = renderSVG(shotScene, frame, {idPrefix: 'e' + serial++}).replace(/<svg([^>]*?)\swidth="[^"]*"/, '<svg$1').replace(/<svg([^>]*?)\sheight="[^"]*"/, '<svg$1');
      cells.push({svg: svg.replace('<svg', '<svg style="width:300px;height:auto"'), caption: `goodnight ${t.toFixed(2)} s${Math.abs(t - 1.1) < .01 ? ' (key)' : ''}`});
    }
    await page.setViewportSize({width: 5 * 306 + 20, height: 900});
    await page.setContent(sheet(`Director www-after-hours, goodnight surprised→relieved key at 1.1 s (${label})`, [{title: '', cells: cells.slice(0, 5)}, {title: '', cells: cells.slice(5)}]).replace(/svg\{display:block;width:[^}]*\}/, 'svg{display:block}'));
    await page.screenshot({path: `${out}/director-goodnight.png`, fullPage: true});
  }

  // The live lineup page, as a visitor sees it: the wizard's region of the
  // real gallery canvas, sampled every 0.4 s after each expression change.
  const summary = [];
  for (const viewport of [{width: 1366, height: 768}, {width: 390, height: 844}]) {
    const live = await browser.newPage({viewport});
    await live.goto(base + '/demos.html');
    await live.locator('[data-demo="expression-ensemble"]').click();
    await live.locator('#demo-art [data-actor="wwzard"]').waitFor();
    await live.locator('#demo-target').selectOption('wwzard');
    const svg = await live.locator('#demo-art svg').first().boundingBox(), k = svg.width / 800;
    const clip = {x: svg.x + crop.x * k, y: svg.y + crop.y * k, width: crop.width * k, height: crop.height * k};
    const rowsOut = [];
    for (const emotion of ['neutral', ...quiet]) {
      await live.locator('#ensemble-emotion').selectOption(emotion);
      const frames = [];
      for (let i = 0; i < 12; i++) { frames.push((await live.screenshot({clip})).toString('base64')); await live.waitForTimeout(400); }
      rowsOut.push({emotion, frames});
    }
    await live.screenshot({path: `${out}/page-lineup-${viewport.width}.png`});
    await live.close();
    summary.push({viewport: viewport.width, wizardWidthPx: Math.round(clip.width)});
    const w = Math.round(clip.width), h = Math.round(clip.height);
    await page.setViewportSize({width: 12 * (w + 2) + 100, height: 600});
    await page.setContent(`<style>body{margin:4px;background:#fff;font:12px system-ui}.r{display:flex;gap:2px;align-items:center;margin-bottom:2px}b{width:90px}img{width:${w}px;height:${h}px}</style><h3>Live demos.html at ${viewport.width}px viewport: wizard region (${w}px wide), 0.4 s apart after selecting the expression</h3>${rowsOut.map(r => `<div class="r"><b>${r.emotion}</b>${r.frames.map(f => `<img src="data:image/png;base64,${f}">`).join('')}</div>`).join('')}`);
    await page.screenshot({path: `${out}/page-live-${viewport.width}.png`, fullPage: true});
  }
  console.log(JSON.stringify({out, summary}));
} finally { await browser.close(); }
