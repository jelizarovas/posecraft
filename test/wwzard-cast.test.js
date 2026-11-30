import test from 'node:test';
import assert from 'node:assert/strict';
import {createDemo} from '../examples/showcase.js';
import {createWwzardCastPack, wwzardEmotions} from '../examples/wwzard-cast.js';
import {assertDocument, validateDocument} from '../src/schema.js';
import {SceneController, STEP} from '../src/scene.js';
import {EpisodeController} from '../src/episode.js';

const advance = (c, seconds) => { for (let i = 0; i < Math.round(seconds / STEP); i++) c.step(STEP); };
const wizard = c => c.frame().actors.find(a => a.id === 'wwzard');

test('spatial packs may offset bend channels in expressions, within one channel span', () => {
  const doc = JSON.parse(JSON.stringify(createDemo('expression-ensemble')));
  assert.ok(doc.packs.wwzard.expressions.sad['hatTip.bend'] > 0);
  assertDocument(doc);
  const bad = structuredClone(doc);
  bad.packs.wwzard.expressions.sad['hatTip.bend'] = 1.5;
  assert.ok(validateDocument(bad).errors.some(e => e.path === 'packs.wwzard.expressions.sad.hatTip.bend'));
  const unknown = structuredClone(doc);
  unknown.packs.wwzard.expressions.sad['missing.bend'] = .2;
  assert.ok(validateDocument(unknown).errors.some(e => e.path === 'packs.wwzard.expressions.sad.missing.bend'));
  // Non-spatial packs keep the original x/y/rotation contract.
  const flat = structuredClone(doc);
  assert.ok(!flat.packs.rusty.spatial);
  flat.packs.rusty.expressions.happy['head.bend'] = .2;
  assert.ok(validateDocument(flat).errors.some(e => e.path === 'packs.rusty.expressions.happy.head.bend'));
});

test('the seated cast pack carries his desk unit and 14 authored emotions', () => {
  const pack = createWwzardCastPack();
  assert.deepEqual(pack.inputs.emotion.options, wwzardEmotions);
  assert.equal(wwzardEmotions.length, 14);
  for (const emotion of wwzardEmotions) {
    assert.ok(pack.clips['feel-' + emotion]?.loop, emotion + ' has its own loop');
    assert.ok(pack.expressions[emotion], emotion + ' has an expression');
  }
  for (const id of ['desk-top', 'keyboard-top', 'screen-lid-back', 'desk-shadow']) assert.ok(pack.parts.some(p => p.id === id), id);
  // No legs are invented, and no part draws facial features.
  assert.ok(!pack.joints.some(j => /thigh|calf|foot|leg|eye|mouth/i.test(j.id)));
  assert.ok(!pack.parts.some(p => /eye|mouth|brow|pupil/i.test(p.id)));
  // Working-only artwork stays hidden in every new clip.
  for (const [id, clip] of Object.entries(pack.clips)) if (id.startsWith('feel-') && id !== 'feel-neutral' && id !== 'feel-focused' && id !== 'feel-happy')
    for (const i of [1, 2, 3, 4]) assert.ok(clip.tracks[`magic-${i}.opacity`].every(([, v]) => v === 0), `${id} hides sparkles`);
});

test('lineup emotion and action inputs drive distinct states and round-trip', () => {
  const doc = createDemo('expression-ensemble');
  assert.deepEqual(doc.actors.map(a => a.pack), ['wwzard', 'ona', 'dummy', 'rusty']);
  assert.ok(['part-gradients', 'scene-depth'].every(f => doc.requiredFeatures.includes(f)));
  const c = new SceneController(JSON.parse(JSON.stringify(doc)));
  advance(c, .5);
  assert.equal(wizard(c).state, 'feel-neutral');
  const poses = {};
  for (const emotion of wwzardEmotions) {
    c.setInput('wwzard', 'emotion', emotion); advance(c, 1);
    const f = wizard(c);
    assert.equal(f.state, 'feel-' + emotion);
    assert.equal(f.inputs.emotion, emotion);
    assert.ok(Object.values(f.pose).every(Number.isFinite));
    poses[emotion] = f.pose;
  }
  // Each emotion's posture differs from neutral on the channels that carry it.
  for (const emotion of wwzardEmotions.filter(e => e !== 'neutral')) {
    const delta = ['torso.y', 'torso.rotation', 'torso.bend', 'head.rotation', 'hat.rotation', 'hat.y', 'hatTip.bend', 'leftHand.x', 'leftHand.y', 'rightHand.y']
      .reduce((sum, key) => sum + Math.abs((poses[emotion][key] ?? 0) - (poses.neutral[key] ?? 0)), 0);
    assert.ok(delta > 2, `${emotion} reads apart from neutral (${delta.toFixed(2)})`);
  }
  for (const [action, state] of [['greet', 'greet'], ['celebrate', 'celebrate'], ['feel', 'feel-wink']]) {
    c.setInput('wwzard', 'action', action); advance(c, .6);
    assert.equal(wizard(c).state, state);
  }
});

test('physics labs cast Ona, Dummy and Rusty; episodes cast the seated Wwwzard', () => {
  for (const id of ['shake-and-settle', 'zero-gravity']) {
    const doc = createDemo(id);
    assert.deepEqual(doc.actors.map(a => a.pack).sort(), ['dummy', 'ona', 'rusty']);
    assert.ok(!doc.packs.wwwzard && !doc.packs.wwzard);
  }
  for (const id of ['expression-ensemble']) assert.ok(!createDemo(id).packs.wwwzard);
  for (const id of ['www-after-hours', 'neon-rehearsal']) {
    const project = createDemo(id), e = new EpisodeController(JSON.parse(JSON.stringify(project)));
    for (const scene of Object.values(project.scenes)) { assert.ok(scene.packs.wwzard && !scene.packs.wwwzard); assert.ok(scene.requiredFeatures.includes('scene-depth')); }
    let start = 0;
    for (const shot of project.shots) {
      const cue = shot.actors.wwzard;
      assert.ok(cue && project.scenes[shot.scene].packs.wwzard.clips[cue.clip], `${id}/${shot.id} uses an authored Wwwzard clip`);
      const f = e.frame(start + shot.duration / 2).actors.find(a => a.id === 'wwzard');
      assert.equal(f.clip, cue.clip);
      assert.ok(Object.values(f.pose).every(Number.isFinite));
      start += shot.duration;
    }
  }
});

test('opacity channels are clamped where both renderers read them', async () => {
  const {channelOpacity} = await import('../src/render-shared.js');
  const {renderSVG} = await import('../src/svg.js');
  const {evaluateDrawing} = await import('../src/render-evaluation.js');
  assert.deepEqual([-.5, 0, .4, 1, 1.5, NaN, undefined].map(v => channelOpacity({'a.opacity': v}, 'a.opacity')), [0, 0, .4, 1, 1, 1, 1]);
  assert.equal(channelOpacity({}, undefined), 1);
  // A negative additive sum (clip 0.5 + expression -1) must hide the part in
  // SVG and Canvas alike, not produce a negative or sign-flipped product.
  const doc = createDemo('expression-ensemble'), c = new SceneController(doc), frame = c.frame();
  frame.actors.find(a => a.id === 'wwzard').pose['waveNear.opacity'] = -.5;
  const svg = renderSVG(doc, frame), match = svg.match(/data-source-part="left-forearm-lit"[^>]*?opacity="([^"]+)"|opacity="([^"]+)"[^>]*?data-source-part="left-forearm-lit"/);
  assert.ok(match, 'forearm facet is rendered');
  assert.equal(Number(match[1] ?? match[2]), 0);
  const commands = evaluateDrawing(doc, frame).units.flatMap(u => u.commands).filter(cmd => cmd.pick?.part === 'left-forearm-lit');
  assert.ok(commands.length && commands.every(cmd => cmd.opacity === 0));
});

test('expressions offset yaw, pitch, z and opacity channels on spatial packs', () => {
  const doc = JSON.parse(JSON.stringify(createDemo('expression-ensemble')));
  doc.packs.wwzard.expressions.happy = {'hat.yaw': 10, 'hat.pitch': -5, 'leftArm.z': -3, 'magic-1.opacity': -1};
  assertDocument(doc);
  for (const [key, value] of [['hat.yaw', 361], ['hat.pitch', 181], ['leftArm.z', 1001], ['magic-1.opacity', 1.01]]) {
    const bad = structuredClone(doc); bad.packs.wwzard.expressions.happy[key] = value;
    assert.ok(validateDocument(bad).errors.some(e => e.path === `packs.wwzard.expressions.happy.${key}`), key + ' bounded by its channel span');
  }
  const c = new SceneController(doc); advance(c, .2);
  const before = wizard(c).pose;
  c.setInput('wwzard', 'emotion', 'happy');
  const after = c.frame().actors.find(a => a.id === 'wwzard').pose;
  // Same simulation time: only the expression offsets differ.
  assert.equal(after['hat.yaw'] - before['hat.yaw'], 10);
  assert.equal(after['hat.pitch'] - before['hat.pitch'], -5);
  assert.equal(after['leftArm.z'] - before['leftArm.z'], -3);
  assert.equal(after['magic-1.opacity'] - before['magic-1.opacity'], -1);
});

test('settling from an action into a non-neutral emotion is continuous', () => {
  const doc = createDemo('expression-ensemble'), c = new SceneController(doc);
  c.setInput('wwzard', 'emotion', 'sad'); c.setInput('wwzard', 'action', 'celebrate'); advance(c, 1.2);
  c.setInput('wwzard', 'action', 'feel');
  let previous = wizard(c).pose, largest = 0;
  for (let i = 0; i < Math.round(.6 / STEP); i++) {
    c.step(STEP);
    const pose = wizard(c).pose;
    for (const key of ['leftHand.x', 'leftHand.y', 'torso.y', 'head.rotation', 'hat.rotation']) largest = Math.max(largest, Math.abs(pose[key] - previous[key]));
    previous = pose;
  }
  assert.equal(wizard(c).state, 'feel-sad');
  // The pass through feel-neutral lasts one tick and the next blend starts from
  // the captured pose, so no channel jumps (hand travel peaks near 3 units/tick).
  assert.ok(largest < 4, `largest per-tick change ${largest.toFixed(2)}`);
});
