import fs from 'node:fs/promises';
import {chromium} from '@playwright/test';
import {createDemo} from '../examples/showcase.js';
import {wwzardEmotions, wwzardUnitBounds} from '../examples/wwzard-cast.js';
import {SceneController, STEP} from '../src/scene.js';
import {renderSVG} from '../src/svg.js';

// Contact sheets for telling the seated Wwwzard's emotions apart at embed
// size: every emotion across its loop in colour and as a filled silhouette
// (the face is hidden, so the outline has to carry it), plus transitions into
// and out of the emotions under review. Evidence for review, not approval.
//   OUT=test-results/wwzard-emotions/after node tools/review-wwzard-emotions.mjs
const out = process.env.OUT || 'test-results/wwzard-emotions/after';
await fs.mkdir(out, {recursive: true});
const advance = (c, seconds) => { for (let i = 0; i < Math.round(seconds / STEP); i++) c.step(STEP); };
let serial = 0;
const unique = svg => { const p = 'r' + serial++; return svg.replaceAll(/id="([^"]+)"/g, (_, id) => `id="${p}-${id}"`).replaceAll(/url\(#([^)]*)\)/g, (_, id) => `url(#${p}-${id})`).replaceAll(/href="#([^"]+)"/g, (_, id) => `href="#${p}-${id}"`); };
function draw(doc, c, pad = 6, b = wwzardUnitBounds) {
  const a = doc.actors.find(item => item.pack === 'wwzard'), s = a.transform.scale;
  const box = [a.transform.x + b.left * s - pad, a.transform.y + b.top * s - pad, (b.right - b.left) * s + pad * 2, (b.bottom - b.top) * s + pad * 2].map(n => +n.toFixed(2));
  const only = {...doc, actors: doc.actors.filter(item => item === a), props: []};
  return unique(renderSVG(only, c.frame(), {}).replace(/viewBox="[^"]*"/, `viewBox="${box.join(' ')}"`).replace(/<svg([^>]*?)\swidth="[^"]*"/, '<svg$1').replace(/<svg([^>]*?)\sheight="[^"]*"/, '<svg$1'));
}
// Paths are instanced through <use>, which page CSS cannot restyle, so the
// silhouette is painted into the markup: the wizard solid, his desk unit pale.
// Every drawn path, including depth-split fragments, carries data-source-part.
const silhouette = svg => svg.replace(/<path\b([^>]*?)\sdata-source-part="([^"]+)"([^>]*)>/g, (_, a, part, b) => {
  const attrs = (a + b).replace(/\s(fill|stroke|stroke-width|filter|fill-opacity)="[^"]*"/g, '');
  const fill = /^magic/.test(part) ? 'none' : /^(desk|keyboard|screen)/.test(part) ? '#cfc6d8' : '#2b2238';
  return `<path${attrs} data-source-part="${part}" fill="${fill}">`;
});
const fresh = (emotion, settle) => { const doc = createDemo('expression-ensemble'), c = new SceneController(doc); c.setInput('wwzard', 'emotion', emotion); advance(c, settle); return {doc, c}; };
const duration = emotion => createDemo('expression-ensemble').packs.wwzard.clips['feel-' + emotion].duration;
const page = (title, rows, width) => `<!doctype html><style>body{margin:0;background:#f4eee8;font:12px system-ui;color:#3b2f48}h1{font-size:15px;margin:8px 10px}
.r{display:flex;gap:4px;padding:2px 10px;align-items:flex-end}.r b{width:76px;flex:none;align-self:center}figure{margin:0}svg{display:block;width:${width}px;height:auto}
.sil svg [data-light-wash],.sil svg [data-light-effects]{display:none}

figcaption{font-size:10px;padding:1px 2px;color:#776}</style><h1>${title}</h1>${rows.map(r => `<div class="r"><b>${r.label}</b>${r.cells.map(c => `<figure class="${c.sil ? 'sil' : ''}">${c.svg}<figcaption>${c.caption}</figcaption></figure>`).join('')}</div>`).join('')}`;
const browser = await chromium.launch({headless: true, ...(process.platform === 'win32' ? {channel: 'msedge'} : {})});
const shoot = async (html, path, width) => { const p = await browser.newPage({viewport: {width, height: 400}}); await p.setContent(html); await p.screenshot({path, fullPage: true}); await p.close(); };
const written = [];
try {
  // 1. Every emotion at 6 phases of its loop, colour and silhouette, at the
  // wizard's width on the live lineup page: 164 px (1366 viewport), 99 px (390).
  for (const [width, phases] of [[164, 6], [99, 4]]) {
    const rows = [];
    for (const emotion of wwzardEmotions) {
      const d = duration(emotion), {doc, c} = fresh(emotion, 1.2), colour = [], sil = [];
      for (let i = 0; i < phases; i++) { const svg = draw(doc, c); colour.push({svg, caption: `${(i * d / phases).toFixed(1)}s`}); sil.push({svg: unique(silhouette(svg)), caption: '', sil: true}); advance(c, d / phases); }
      rows.push({label: emotion, cells: [...colour, ...sil]});
    }
    const path = `${out}/all-emotions-${width}.png`;
    await shoot(page(`All emotions, ${width} px unit width: loop phases (colour, then silhouette) — ${out}`, rows, width), path, 2 * phases * (width + 4) + 110); written.push(path);
  }
  // 2. The former look-alike groups side by side, at both live sizes.
  for (const width of [164, 99]) { const rows = [['neutral', 'happy', 'focused'], ['sad', 'angry']].map(group => ({label: group.join(' / '), cells: group.flatMap(emotion => {
    const d = duration(emotion), {doc, c} = fresh(emotion, 1.2), cells = [];
    for (const phase of [0, .5]) { const svg = draw(doc, c); cells.push({svg, caption: `${emotion} ${phase * 100}%`}, {svg: unique(silhouette(svg)), caption: '', sil: true}); advance(c, d / 2); }
    return cells;
  })}));
  const path = `${out}/lookalike-groups-${width}.png`; await shoot(page(`Former look-alike groups at ${width} px — ${out}`, rows, width), path, 12 * (width + 4) + 110); written.push(path); }
  // 3. Transitions into and out of each former look-alike and directly
  // between them, 0.1 s apart.
  const rows = [];
  const pairs = (process.env.PAIRS || 'neutral>happy,happy>neutral,neutral>focused,focused>neutral,happy>focused,focused>happy,neutral>sad,sad>neutral,neutral>angry,angry>neutral,sad>angry,angry>sad').split(',').map(pair => pair.split('>'));
  {
    for (const [a, b] of pairs) {
      const {doc, c} = fresh(a, 1.7), cells = [{svg: draw(doc, c), caption: `${a}`}];
      c.setInput('wwzard', 'emotion', b);
      for (let i = 0; i <= 10; i++) { cells.push({svg: draw(doc, c), caption: `+${(i * .1).toFixed(1)}s`}); advance(c, .1); }
      rows.push({label: `${a}→${b}`, cells});
    }
  }
  const path = `${out}/transitions.png`; await shoot(page(`Transitions at 120 px, 0.1 s apart — ${out}`, rows, 120), path, 12 * 124 + 110); written.push(path);
  // 4. Hands against the lid edge: the keyboard and lid region enlarged,
  // across the loops of the emotions that keep or bring a hand to the keys.
  { const hands = {left: 210, top: 250, right: 380, bottom: 360}, rows = [];
    for (const emotion of ['neutral', 'happy', 'focused', 'angry']) {
      const d = duration(emotion), {doc, c} = fresh(emotion, 1.2), cells = [];
      for (let i = 0; i < 8; i++) { cells.push({svg: draw(doc, c, 0, hands), caption: `${(i * d / 8).toFixed(2)}s`}); advance(c, d / 8); }
      rows.push({label: emotion, cells});
    }
    const path = `${out}/hands-and-lid.png`; await shoot(page(`Hands and lid edge, enlarged — ${out}`, rows, 180), path, 8 * 184 + 110); written.push(path); }
  console.log(JSON.stringify({out, written}));
} finally { await browser.close(); }
