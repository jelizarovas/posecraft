import fs from 'node:fs/promises';
import {chromium} from '@playwright/test';
import {createDemo} from '../examples/showcase.js';
import {wwzardEmotions, wwzardUnitBounds} from '../examples/wwzard-cast.js';
import {SceneController, STEP} from '../src/scene.js';
import {EpisodeController} from '../src/episode.js';
import {renderSVG} from '../src/svg.js';

// Contact sheets for the seated Wwwzard recast: every lineup expression at
// embed sizes, transitions at quarter speed and key frames of every episode
// shot. Evidence for review, never an approval by itself.
const out = process.env.OUT || 'test-results/recast';
await fs.mkdir(out, {recursive: true});
const advance = (c, seconds) => { for (let i = 0; i < Math.round(seconds / STEP); i++) c.step(STEP); };
const unique = (svg, i) => svg.replaceAll(/id="([^"]+)"/g, (_, id) => `id="s${i}-${id}"`).replaceAll(/url\(#([^)]*)\)/g, (_, id) => `url(#s${i}-${id})`).replaceAll(/href="#([^"]+)"/g, (_, id) => `href="#s${i}-${id}"`);
function crop(svg, doc, pad = 12) {
  const a = doc.actors.find(a => a.pack === 'wwzard'), s = a.transform.scale, b = wwzardUnitBounds;
  const box = [a.transform.x + b.left * s - pad, a.transform.y + b.top * s - pad, (b.right - b.left) * s + pad * 2, (b.bottom - b.top) * s + pad * 2].map(n => +n.toFixed(2));
  return svg.replace(/viewBox="[^"]*"/, `viewBox="${box.join(' ')}"`);
}
const sheet = (cells, width, columns) => `<!doctype html><style>body{margin:0;background:#fff;font:12px system-ui;color:#4b3d5c}main{display:grid;grid-template-columns:repeat(${columns},${width}px);gap:6px;padding:6px}figure{margin:0}svg{display:block;width:${width}px;height:auto}figcaption{padding:3px 4px}</style><main>${cells.map(([svg, label], i) => `<figure>${unique(svg, i)}<figcaption>${label}</figcaption></figure>`).join('')}</main>`;
const browser = await chromium.launch({headless: true, ...(process.platform === 'win32' ? {channel: 'msedge'} : {})});
const shoot = async (html, path, viewportWidth) => { const page = await browser.newPage({viewport: {width: viewportWidth, height: 600}}); await page.setContent(html); await page.screenshot({path, fullPage: true}); await page.close(); };
const written = [];
try {
  // 1. Lineup: every expression on the whole cast at ~340 and ~800 px.
  const full = [], close = [];
  for (const emotion of wwzardEmotions) {
    const doc = createDemo('expression-ensemble'), c = new SceneController(doc);
    for (const a of doc.actors) c.setInput(a.id, 'emotion', emotion);
    advance(c, 1.6);
    const svg = renderSVG(doc, c.frame());
    full.push([svg, emotion]);
    close.push([crop(svg, doc), emotion]);
    for (const width of [340, 800]) {
      const path = `${out}/lineup-${emotion}-${width}.png`;
      await shoot(sheet([[svg, `${emotion} · ${width}px`]], width, 1), path, width + 12); written.push(path);
    }
  }
  await shoot(sheet(full, 340, 4), `${out}/lineup-contact-340.png`, 4 * 346 + 12); written.push(`${out}/lineup-contact-340.png`);
  await shoot(sheet(close, 170, 7), `${out}/lineup-wwzard-contact.png`, 7 * 176 + 12); written.push(`${out}/lineup-wwzard-contact.png`);
  // 2. Each expression's own timing: one loop sampled on the seated unit.
  const timing = [];
  for (const emotion of wwzardEmotions) {
    const doc = createDemo('expression-ensemble'), c = new SceneController(doc), id = doc.actors[0].id;
    c.setInput(id, 'emotion', emotion); advance(c, .8);
    const duration = doc.packs.wwzard.clips['feel-' + emotion].duration;
    for (let i = 0; i < 6; i++) { timing.push([crop(renderSVG(doc, c.frame()), doc), `${emotion} +${(i * duration / 6).toFixed(2)}s`]); advance(c, duration / 6); }
  }
  await shoot(sheet(timing, 150, 6), `${out}/lineup-timing-contact.png`, 6 * 156 + 12); written.push(`${out}/lineup-timing-contact.png`);
  // 3. Quarter-speed transitions: neutral -> emotion and the cast actions.
  const transitions = [];
  const sequence = [['emotion', 'sad'], ['emotion', 'excited'], ['emotion', 'scared'], ['emotion', 'wink'], ['action', 'greet'], ['action', 'celebrate'], ['action', 'feel']];
  { const doc = createDemo('expression-ensemble'), c = new SceneController(doc), id = doc.actors[0].id; advance(c, 1);
    for (const [input, value] of sequence) {
      c.setInput(id, input, value);
      // 60 ms of scene time per frame = 240 ms at quarter speed.
      for (let i = 0; i < 10; i++) { transitions.push([crop(renderSVG(doc, c.frame()), doc), `${input}=${value} +${(i * .06).toFixed(2)}s`]); advance(c, .06); }
      advance(c, 1.2);
    } }
  await shoot(sheet(transitions, 130, 10), `${out}/transitions-quarter-speed.png`, 10 * 136 + 12); written.push(`${out}/transitions-quarter-speed.png`);
  // 4. Episodes: key frames of every shot at 340 and 800 px.
  for (const id of ['www-after-hours', 'neon-rehearsal']) {
    const project = createDemo(id), e = new EpisodeController(project), cells = [];
    let start = 0;
    for (const shot of project.shots) {
      for (const at of [0, .25, .5, .75, .98]) {
        const time = start + shot.duration * at, f = e.frame(time), scene = project.scenes[f.scene];
        cells.push([renderSVG(scene, f), `${shot.id} ${(shot.duration * at).toFixed(2)}s`]);
      }
      start += shot.duration;
    }
    for (const width of [340, 800]) { const path = `${out}/${id}-contact-${width}.png`; await shoot(sheet(cells, width, width > 400 ? 2 : 5), path, (width > 400 ? 2 : 5) * (width + 6) + 12); written.push(path); }
  }
  console.log(JSON.stringify({directory: out, files: written.length, review: 'pending visual inspection; emulated sizes only'}));
} finally { await browser.close(); }
