// Expression offsets crossfade when the shown emotion changes, identically on
// both controllers, through checkpoints and seeks, and snap under reduced motion.
import test from 'node:test';
import assert from 'node:assert/strict';
import {createDemo, demoCatalog} from '../examples/showcase.js';
import {wwzardEmotions} from '../examples/wwzard-cast.js';
import {SceneController, STEP} from '../src/scene.js';
import {IllustrationController} from '../src/illustration-core.js';
import {captureIllustrationState} from '../src/illustration-checkpoint.js';
import {expressionOffsets, keyedExpressionOffsets, stepExpression} from '../src/expression-blend.js';
import {EpisodeController} from '../src/episode.js';
import {applyTake, takeReviewOffsets} from '../src/performance.js';
import {createAnimationPreview} from '../src/animation-preview.js';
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

test('keyed expression history is the live blend as a pure function of time', () => {
  const pack = {expressions: {a: {x: 0}, b: {x: 10, y: 4}, c: {x: -10}}, expressionBlend: .4};
  const keys = [[0, 'a'], [1, 'b'], [1.2, 'b'], [1.3, 'c'], [3, 'c']];
  // The same history stepped live at 120 Hz.
  const state = {emotion: 'a', from: null, elapsed: 0}, dt = 1 / 120;
  for (let i = 1; i <= 360; i++) {
    const time = i * dt, emotion = [...keys].reverse().find(k => k[0] <= time + 1e-9)[1];
    stepExpression(pack, state, emotion, dt);
    // Live stepping samples an interrupted blend's start one tick late; the
    // keyed history samples it at the key. They agree within one tick of motion
    // (x moves at most 1.5 * 20 / 0.4 units per second here), exactly otherwise.
    const tolerance = Math.abs(time - 1.3) < .41 ? 1.5 * 20 / .4 * dt : 1e-6;
    near(keyedExpressionOffsets(pack, 'a', keys, time), {x: 0, y: 0, ...expressionOffsets(pack, state)}, `t=${time.toFixed(3)}`, tolerance);
  }
  // Before a key, at it and after the blend; a repeated emotion is not a new blend.
  assert.deepEqual(keyedExpressionOffsets(pack, 'a', keys, .99), {x: 0});
  assert.deepEqual(keyedExpressionOffsets(pack, 'a', keys, 1), {x: 0, y: 0});
  assert.deepEqual(keyedExpressionOffsets(pack, 'a', [[1, 'b'], [1.2, 'b']], 1.4), {x: 10, y: 4});
  assert.deepEqual(keyedExpressionOffsets({...pack, expressionBlend: 0}, 'a', keys, 1), {x: 10, y: 4}, 'zero duration switches at once');
  assert.deepEqual(keyedExpressionOffsets(pack, 'b', undefined, 5), {x: 10, y: 4});
});

test('Director episodes crossfade keyed expressions and stay deterministic under seek', () => {
  const project = createDemo('www-after-hours'), start = 8, key = 1.1; // goodnight: surprised -> relieved at 1.1 s
  const pack = project.scenes[project.shots.find(s => s.id === 'goodnight').scene].packs.wwzard;
  assert.ok(Math.abs(pack.expressions.surprised['hat.rotation'] - pack.expressions.relieved['hat.rotation']) > 5, 'the key changes the hat');
  const controller = new EpisodeController(project), wizardAt = (c, t) => c.frame(start + t).actors.find(a => a.id === 'wwzard');
  // The brim (hat joint) moves continuously through the key instead of jumping.
  const hat = t => wizardAt(controller, t).world.hat;
  const jump = Math.hypot(hat(key + 1e-6).x - hat(key - 1e-6).x, hat(key + 1e-6).y - hat(key - 1e-6).y);
  assert.ok(jump < .01, `hat jumps ${jump.toFixed(3)} units at the key`);
  let largest = 0;
  for (let t = key - .1; t < key + .6; t += 1 / 60) { const a = hat(t), b = hat(t + 1 / 60); largest = Math.max(largest, Math.hypot(b.x - a.x, b.y - a.y)); }
  const settled = wizardAt(controller, key + .5), keyed = wizardAt(controller, key - .01);
  const zero = Object.fromEntries([...Object.keys(pack.expressions.surprised), ...Object.keys(pack.expressions.relieved)].map(k => [k, 0]));
  near({...zero, ...settled.expression}, {...zero, ...pack.expressions.relieved}, 'settled on relieved', 1e-9);
  near({...zero, ...keyed.expression}, {...zero, ...pack.expressions.surprised}, 'surprised before the key', 1e-9);
  // Seeking: any order of sampling gives identical frames.
  const fresh = new EpisodeController(project), times = [key + .2, key - .3, key + .05, 3, key + .2];
  for (const t of [...times].reverse()) controller.frame(start + t);
  for (const t of times) assert.deepEqual(wizardAt(fresh, t).pose, wizardAt(controller, t).pose, `seek to ${t}`);
  assert.ok(largest < 3, `hat moves at most ${largest.toFixed(2)} units per 60 Hz frame through the blend`);
});

test('clip preview guides use the live blend state, matching the paused controller mid-blend', () => {
  const doc = soloWizard(), c = new SceneController(structuredClone(doc));
  c.setInput('wwzard', 'emotion', 'surprised'); advance(c, 1.5);
  c.setInput('wwzard', 'emotion', 'sad'); advance(c, .2);
  const a = c.actors.find(x => x.actor.id === 'wwzard');
  assert.ok(a.expression.from, 'paused mid-blend');
  const studio = c.previewClip('wwzard', 'greet', .9).actors.find(x => x.id === 'wwzard').pose;
  const guided = createAnimationPreview(doc, c.frame(), {actor: 'wwzard', clip: 'greet', expression: a.expression}).sample(.9).actors.find(x => x.id === 'wwzard').pose;
  near(guided, studio, 'mid-blend guide', 1e-9);
  const settled = createAnimationPreview(doc, c.frame(), {actor: 'wwzard', clip: 'greet'}).sample(.9).actors.find(x => x.id === 'wwzard').pose;
  assert.ok(Math.abs(settled['hat.rotation'] - studio['hat.rotation']) > .5, 'without the state the guide would pop to the settled offsets');
});

test('a sleeping actor holds its blend with its clip time and resumes it without a pop', () => {
  const c = new SceneController(soloWizard());
  c.setInput('wwzard', 'emotion', 'surprised'); advance(c, 1.5);
  c.setInput('wwzard', 'emotion', 'sad'); advance(c, .15);
  const a = c.actors.find(x => x.actor.id === 'wwzard'), held = structuredClone(a.expression), clipTime = a.runtime.layers[0].time;
  const before = wizard(c).pose;
  c.setActorSleeping('wwzard', true); advance(c, 3);
  assert.deepEqual(a.expression, held, 'asleep, the blend is frozen like the clip it colors');
  assert.equal(a.runtime.layers[0].time, clipTime);
  c.setActorSleeping('wwzard', false);
  near(wizard(c).pose, before, 'woken frame continues the frozen one', 1e-9);
  advance(c, (c.document.packs.wwzard.expressionBlend ?? .25) - .15 + STEP);
  assert.equal(a.expression.from, null, 'the remaining blend completes after waking');
});

test('a key at the start of a shot applies at once instead of blending from the base', () => {
  const pack = {expressions: {a: {x: 0}, b: {x: 10, y: 4}, c: {x: -10}}, expressionBlend: .4};
  // Nothing precedes time 0, so there is nothing to crossfade from.
  for (const time of [0, .1, .39]) assert.deepEqual(keyedExpressionOffsets(pack, 'a', [[0, 'b']], time), {x: 10, y: 4}, `t=${time}`);
  // A later key still blends from the start key's offsets, not from the base.
  near(keyedExpressionOffsets(pack, 'a', [[0, 'b'], [1, 'c']], 1.2), {x: 0, y: 2}, 'from b to c', 1e-9);
  // Frame-0 keying in Director replaces the cue's emotion from the first frame.
  const project = createDemo('www-after-hours'), shot = project.shots[0], [id] = Object.keys(shot.actors);
  shot.actors[id].expressions = [[0, 'surprised']];
  const scene = project.scenes[shot.scene], packOf = scene.packs[scene.actors.find(a => a.id === id).pack];
  const frame0 = new EpisodeController(project).frame(0).actors.find(a => a.id === id);
  const zero = Object.fromEntries(Object.keys({...frame0.expression, ...packOf.expressions.surprised}).map(k => [k, 0]));
  near({...zero, ...frame0.expression}, {...zero, ...packOf.expressions.surprised}, 'frame 0 shows its key');
});

test('episode shots keyed at 0 s show that emotion from their first frame', () => {
  const found = [];
  for (const {id} of demoCatalog) {
    let project; try { project = createDemo(id); } catch { continue; }
    if (project?.kind !== 'episode' && !project?.shots) continue;
    const controller = new EpisodeController(project);
    let start = 0;
    for (const shot of project.shots) {
      for (const [actorId, cue] of Object.entries(shot.actors || {})) {
        const first = cue.expressions?.[0];
        if (!first || first[0] !== 0) continue;
        const scene = project.scenes[shot.scene], pack = scene.packs[scene.actors.find(a => a.id === actorId).pack];
        const until = cue.expressions[1]?.[0] ?? shot.duration;
        for (const t of [0, .1, .25, .45].filter(t => t < until && t < shot.duration)) {
          const shown = controller.frame(start + t).actors.find(a => a.id === actorId).expression;
          const zero = Object.fromEntries(Object.keys({...shown, ...pack.expressions?.[first[1]]}).map(k => [k, 0]));
          near({...zero, ...shown}, {...zero, ...pack.expressions?.[first[1]]}, `${id} ${shot.id} ${actorId} t=${t}`);
        }
        found.push(`${shot.id}:${actorId}`);
      }
      start += shot.duration;
    }
  }
  for (const expected of ['goodnight:wwzard', 'goodnight:rusty', 'an-idea:ona', 'a-paw:rusty']) assert.ok(found.includes(expected), `${expected} is covered (${found})`);
});

test('take review shows the expression the applied take plays, at any start', () => {
  const take = {kind: 'performance-take', schemaVersion: 1, duration: 1, frames: [
    {time: 0, pose: {'head.rotation': 0}, emotion: 'happy'}, {time: .3, pose: {'head.rotation': 5}, emotion: 'scared'},
    {time: .6, pose: {'head.rotation': -5}, emotion: 'scared'}, {time: .7, pose: {'head.rotation': 0}, emotion: 'relieved'}, {time: 1, pose: {'head.rotation': 0}, emotion: 'relieved'}]};
  for (const start of [0, .5, 1.6]) {
    const project = createDemo('www-after-hours'), index = project.shots.findIndex(s => s.id === 'goodnight'), shot = project.shots[index];
    const offset = project.shots.slice(0, index).reduce((sum, s) => sum + s.duration, 0);
    const scene = project.scenes[shot.scene], actor = scene.actors.find(a => a.id === 'wwzard'), pack = scene.packs[actor.pack], before = structuredClone(shot.actors.wwzard);
    applyTake(project, 'goodnight', 'wwzard', take, start);
    const controller = new EpisodeController(project);
    for (let t = 0; t <= take.duration + 1e-9; t += 1 / 30) {
      const applied = controller.frame(offset + start + t).actors.find(a => a.id === 'wwzard').expression;
      const reviewed = takeReviewOffsets(pack, actor, before, start, take, t);
      const zero = Object.fromEntries(Object.keys({...applied, ...reviewed}).map(k => [k, 0]));
      near({...zero, ...reviewed}, {...zero, ...applied}, `start ${start} take t=${t.toFixed(3)}`, 1e-6);
    }
  }
});
