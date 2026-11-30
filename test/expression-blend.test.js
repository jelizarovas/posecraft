// Expression offsets crossfade when the shown emotion changes, identically on
// both controllers, through checkpoints and seeks, and snap under reduced motion.
import test from 'node:test';
import assert from 'node:assert/strict';
import {createDemo} from '../examples/showcase.js';
import {wwzardEmotions} from '../examples/wwzard-cast.js';
import {SceneController, STEP} from '../src/scene.js';
import {IllustrationController} from '../src/illustration-core.js';
import {captureIllustrationState} from '../src/illustration-checkpoint.js';
import {expressionOffsets, stepExpression} from '../src/expression-blend.js';
import {validateDocument} from '../src/schema.js';
import {spatialKinematics} from '../src/spatial.js';
import {drawnShape} from './helpers/wwzard-geometry.js';

// The seated Wwwzard alone, so both controllers can run the same document.
function soloWizard(patch = {}) {
  const source = createDemo('expression-ensemble'), doc = structuredClone(source);
  doc.actors = doc.actors.filter(a => a.id === 'wwzard');
  doc.packs = {wwzard: doc.packs.wwzard};
  doc.contacts = []; delete doc.behaviorGraph;
  Object.assign(doc.packs.wwzard, patch);
  return doc;
}
const wizard = c => c.frame().actors.find(a => a.id === 'wwzard');
const advance = (c, seconds) => { for (let i = 0; i < Math.round(seconds / STEP); i++) c.step(STEP); };
const near = (a, b, label, tolerance = 1e-9) => { for (const key of Object.keys(a)) assert.ok(Math.abs(a[key] - b[key]) <= tolerance, `${label} ${key}: ${a[key]} vs ${b[key]}`); };

test('expression blend helpers crossfade with smoothstep, restart from the shown offsets and snap on request', () => {
  const pack = {expressions: {a: {x: 0}, b: {x: 10, y: 4}, c: {x: -10}}, expressionBlend: .4};
  const state = {emotion: 'a', from: null, elapsed: 0};
  stepExpression(pack, state, 'b', .1);
  assert.deepEqual(expressionOffsets(pack, state), {x: 0, y: 0}, 'a blend starts at the offsets showing');
  stepExpression(pack, state, 'b', .2);
  assert.deepEqual(expressionOffsets(pack, state), {x: 5, y: 2}, 'halfway (smoothstep 0.5)');
  // Interrupted mid-blend: the next blend starts from what is showing now.
  stepExpression(pack, state, 'c', 1 / 120);
  assert.deepEqual(state.from, {x: 5, y: 2});
  assert.deepEqual(expressionOffsets(pack, state), {x: 5, y: 2});
  stepExpression(pack, state, 'c', .5);
  assert.equal(state.from, null, 'the blend ends after its duration');
  assert.deepEqual(expressionOffsets(pack, state), {x: -10});
  // Snap (reduced motion, frozen animation) and a zero duration show the target at once.
  assert.deepEqual(expressionOffsets(pack, {emotion: 'a', from: {x: 3}, elapsed: 0}, 'b', true), {x: 10, y: 4});
  const instant = {...pack, expressionBlend: 0}, s = {emotion: 'a', from: null, elapsed: 0};
  assert.deepEqual(expressionOffsets(instant, s, 'b'), {x: 10, y: 4});
  stepExpression(instant, s, 'b', 0);
  assert.deepEqual(s, {emotion: 'b', from: null, elapsed: 0});
  // Packs without expressionBlend crossfade over 0.25 s.
  const fallback = {expressions: pack.expressions}, d = {emotion: 'a', from: null, elapsed: 0};
  stepExpression(fallback, d, 'b', 0); stepExpression(fallback, d, 'b', .125);
  assert.deepEqual(expressionOffsets(fallback, d), {x: 5, y: 2});
});

test('expressionBlend is validated pack data', () => {
  const doc = soloWizard();
  assert.deepEqual(validateDocument(doc).errors, []);
  for (const value of [-.1, 6, '1', null]) {
    const bad = soloWizard({expressionBlend: value});
    assert.ok(validateDocument(bad).errors.some(e => e.path === 'packs.wwzard.expressionBlend'), String(value));
  }
  // Save and reopen keeps it.
  assert.equal(JSON.parse(JSON.stringify(doc)).packs.wwzard.expressionBlend, .45);
});

test('both controllers blend an emotion switch identically, at any cadence', () => {
  const doc = soloWizard(), scene = new SceneController(structuredClone(doc)), illustration = new IllustrationController(structuredClone(doc)), slow = new IllustrationController(structuredClone(doc));
  try {
    for (const c of [scene, illustration, slow]) { c.setInput('wwzard', 'emotion', 'sad'); }
    for (let i = 0; i < 90; i++) { scene.step(1 / 60); illustration.step(1 / 60); }
    for (let i = 0; i < 60; i++) slow.step(1 / 40);
    for (const c of [scene, illustration, slow]) c.setInput('wwzard', 'emotion', 'surprised');
    for (let i = 0; i < 24; i++) {
      scene.step(1 / 60); illustration.step(1 / 60);
      near(wizard(illustration).pose, wizard(scene).pose, `frame ${i}`, 1e-9);
    }
    for (let i = 0; i < 16; i++) slow.step(1 / 40);
    near(wizard(slow).pose, wizard(illustration).pose, '40 Hz', 1e-9);
    // Mid-blend the offsets are between the two emotions.
    const c = new SceneController(structuredClone(doc));
    c.setInput('wwzard', 'emotion', 'sad'); advance(c, 1);
    c.setInput('wwzard', 'emotion', 'surprised'); advance(c, .2);
    const entry = c.actors[0];
    assert.equal(entry.expression.emotion, 'surprised');
    assert.ok(entry.expression.from && entry.expression.elapsed > .15 && entry.expression.elapsed < .25);
  } finally { scene.dispose(); illustration.dispose(); slow.dispose(); }
});

test('checkpoints and seeks carry the blend state', () => {
  const doc = soloWizard(), live = new IllustrationController(structuredClone(doc)), cold = new IllustrationController(structuredClone(doc), {checkpoints: false}), cached = new IllustrationController(structuredClone(doc), {checkpoints: {interval: .1}});
  try {
    for (const c of [live, cold, cached]) { c.setInput('wwzard', 'emotion', 'sad'); }
    advance(live, 1); advance(cold, 1); advance(cached, 1);
    for (const c of [live, cold, cached]) c.setInput('wwzard', 'emotion', 'surprised');
    advance(live, .2); advance(cold, .2); advance(cached, .4);
    // The live controller is mid-blend; the captured state includes it.
    const state = captureIllustrationState(live);
    assert.ok(state.actors[0].data.expression.from, 'checkpoint holds the blend origin');
    const target = live.time;
    near(cold.seek(target).actors[0].pose, wizard(live).pose, 'cold seek mid-blend', 1e-9);
    cached.seek(target + .1); const back = cached.seek(target);
    near(back.actors[0].pose, wizard(live).pose, 'cached seek mid-blend', 1e-9);
    assert.ok(cached.checkpointStats().hits >= 1);
    // Scene controller seeks agree too.
    const scene = new SceneController(structuredClone(doc));
    scene.setInput('wwzard', 'emotion', 'sad'); advance(scene, 1); scene.setInput('wwzard', 'emotion', 'surprised'); advance(scene, .2);
    const stepped = wizard(scene).pose;
    near(scene.seek(scene.time).actors[0].pose, stepped, 'scene seek mid-blend', 1e-9);
    scene.dispose();
  } finally { live.dispose(); cold.dispose(); cached.dispose(); }
});

test('reduced motion and frozen animation show the new expression at once', () => {
  const doc = soloWizard();
  for (const make of [d => new SceneController(d, {reducedMotion: true}), d => new IllustrationController(d, {reducedMotion: true})]) {
    const c = make(structuredClone(doc));
    c.setInput('wwzard', 'emotion', 'sad');
    const pose = wizard(c).pose, base = {...c.actors[0].runtime.frame.pose};
    // Reduced motion holds the clip still; only the full sad offsets are added.
    for (const [key, value] of Object.entries(doc.packs.wwzard.expressions.sad)) assert.ok(Math.abs(pose[key] - Math.max(-180, base[key] + value)) < 1e-6 || key.endsWith('.rotation'), key);
    c.step(STEP);
    assert.equal(c.actors[0].expression.from, null);
    assert.equal(c.actors[0].expression.emotion, 'sad');
    c.dispose();
  }
});

// The pop the review measured: switching emotion moved the brim tip by up to
// 59 pack units (28 px at 164 px wide) in one frame. Every pair now moves at
// most a fraction of a pixel on the first frame and stays within a bounded
// speed through the whole change.
test('every emotion pair changes without a pop: bounded per-frame displacement at 164 px', () => {
  const doc = createDemo('expression-ensemble'), pack = doc.packs.wwzard, px = 164 / (346);
  const points = pose => {
    const world = spatialKinematics(pack, pose), brim = drawnShape(pack, pose, 'hat-front-brim', world).flat().reduce((b, p) => p[0] > b[0] ? p : b);
    return {brim, hatTip: [world.hatTip.x, world.hatTip.y], head: [world.head.x, world.head.y], near: [world.leftHand.x, world.leftHand.y], far: [world.rightHand.x, world.rightHand.y]};
  };
  let firstWorst = [0, ''], worst = [0, ''];
  for (const from of wwzardEmotions) for (const to of wwzardEmotions) {
    if (from === to) continue;
    const c = new SceneController(structuredClone(doc));
    c.setInput('wwzard', 'emotion', from); advance(c, 1.7);
    let previous = points(wizard(c).pose);
    c.setInput('wwzard', 'emotion', to);
    for (let frame = 0; frame < 45; frame++) {
      advance(c, 1 / 60);
      const now = points(wizard(c).pose);
      for (const key of Object.keys(now)) {
        const moved = Math.hypot(now[key][0] - previous[key][0], now[key][1] - previous[key][1]) * px;
        if (frame === 0 && moved > firstWorst[0]) firstWorst = [moved, `${from}->${to} ${key}`];
        if (moved > worst[0]) worst = [moved, `${from}->${to} ${key} frame ${frame}`];
      }
      previous = now;
    }
  }
  assert.ok(firstWorst[0] <= .5, `first frame after switching moves ${firstWorst[0].toFixed(2)} px (${firstWorst[1]})`);
  // The fastest legitimate move is the raised hand dropping back to the keys
  // over the 0.45 s state blend.
  assert.ok(worst[0] <= 6, `per-frame displacement ${worst[0].toFixed(2)} px (${worst[1]})`);
});
