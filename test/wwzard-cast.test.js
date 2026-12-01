import test from 'node:test';
import assert from 'node:assert/strict';
import {createDemo} from '../examples/showcase.js';
import {createWwzardCastPack, wwzardEmotions} from '../examples/wwzard-cast.js';
import {assertDocument, validateDocument} from '../src/schema.js';
import {SceneController, STEP} from '../src/scene.js';
import {EpisodeController} from '../src/episode.js';
import {armGaps, clampedChannels, drawnShape, lidOcclusion, wristDrift, wristSlip} from './helpers/wwzard-geometry.js';
import {poseDefaults, spatialKinematics} from '../src/spatial.js';
import {interpolate} from '../src/index.js';

const advance = (c, seconds) => { for (let i = 0; i < Math.round(seconds / STEP); i++) c.step(STEP); };
const wizard = c => c.frame().actors.find(a => a.id === 'wwzard');

test('spatial packs may offset bend channels in expressions, within one channel span', () => {
  const doc = JSON.parse(JSON.stringify(createDemo('expression-ensemble')));
  doc.packs.wwzard.expressions.sad['hatTip.bend'] = .2;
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
  // A zero expressionBlend switches at once (see expression-blend.test.js).
  doc.packs.wwzard.expressionBlend = 0;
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

// Rendered geometry: the drawn wrist edge of each sleeve against the drawn
// hand, and the lit forearm facet against both, for any pose. See
// test/helpers/wwzard-geometry.js.
const castActions = ['work', 'notice', 'curious', 'greet', 'frustrated', 'rest', 'celebrate'];
const rawPose = (c, pack) => {
  // The evaluated pose before joint limits: blended clips plus the expression.
  const entry = c.actors.find(a => a.actor.id === 'wwzard'), pose = {...entry.runtime.frame.pose};
  for (const [key, value] of Object.entries(pack.expressions[entry.runtime.inputs.emotion] || {})) pose[key] += value;
  return pose;
};
function inspect(pack, record) {
  return (c, label) => {
    const drawn = wizard(c).pose;
    measure(pack, drawn, record, label);
    for (const [key, value] of clampedChannels(pack, rawPose(c, pack))) record.clamps.push(`${label} ${key}=${value.toFixed(2)}`);
    // The torso's forward hunch spans 0..0.5; above it the contour turns
    // into the closed-laptop lean-back drawing.
    const hunch = rawPose(c, pack)['torso.bend'];
    if (hunch > .5 + 1e-6) record.clamps.push(`${label} torso.bend=${hunch.toFixed(2)} (lean-back contour)`);
  };
}
const fresh = () => ({near: [0, ''], far: [0, ''], lit: [0, ''], litSleeve: [0, ''], litUnder: [0, ''], litHidden: [0, ''], nearSlip: [0, ''], farSlip: [0, ''], farDrift: [0, ''], clamps: []});
// Contour attachment (armGaps), slip along the sleeve against the relation the
// drivers author (wristSlip) and, for the far arm, whose cuff keeps one wrist
// relation in every drawing, drift from the rest drawing (wristDrift).
function measure(pack, pose, record, label) {
  const slip = wristSlip(pack, pose), values = {...armGaps(pack, pose), nearSlip: slip.near, farSlip: slip.far, farDrift: wristDrift(pack, pose, poseDefaults(pack)).far};
  // Mid-transition (labels with '->') the held poses' forearm-only lit contour
  // leaves the blending sleeve and the mask hides most of it for a few frames;
  // the coverage floor applies to settled poses, draw order everywhere.
  if (label.includes('->')) values.litHidden = 0;
  for (const [key, value] of Object.entries(values)) if (value > record[key][0]) record[key] = [value, label];
}
const report = (record, bound) => {
  for (const key of ['near', 'far', 'lit']) assert.ok(record[key][0] <= bound, `${key} wrist gap ${record[key][0].toFixed(2)} at ${record[key][1]}`);
  // A 4-7 unit slip keeps the wrist edge inside the hand; measured directly it must stay under half a unit.
  for (const key of ['nearSlip', 'farSlip', 'farDrift']) assert.ok(record[key][0] <= .5, `${key} ${record[key][0].toFixed(2)} at ${record[key][1]}`);
  assert.ok(record.litSleeve[0] <= 1.5, `lit forearm leaves its sleeve by ${record.litSleeve[0].toFixed(2)} at ${record.litSleeve[1]}`);
  // Clipped facets are measured as drawn: above every sleeve fragment, and in
  // settled poses never carved below 90% of their own area by the mask or a
  // later fragment.
  assert.equal(record.litUnder[0], 0, `lit forearm draws under ${record.litUnder[0]} sleeve fragment(s) at ${record.litUnder[1]}`);
  assert.ok(record.litHidden[0] <= .1, `${(record.litHidden[0] * 100).toFixed(1)}% of the lit forearm is hidden at ${record.litHidden[1]}`);
  assert.deepEqual(record.clamps.slice(0, 8), [], `${record.clamps.length} clamped samples`);
};

test('hand joints follow their sleeves through every clip, including the moving wrist pivot', () => {
  const pack = createDemo('expression-ensemble').packs.wwzard, record = fresh();
  for (const id of ['leftHand', 'rightHand']) assert.ok(pack.joints.find(j => j.id === id).drivers.length >= 2, id + ' is driven by its sleeve channels');
  // Every clip at 30 Hz, with the expression its emotion applies.
  for (const [id, clip] of Object.entries(pack.clips)) for (let t = 0; t <= clip.duration + 1e-9; t += 1 / 30) {
    const c = new SceneController(createDemo('expression-ensemble'));
    if (id.startsWith('feel-')) c.setInput('wwzard', 'emotion', id.slice(5));
    c.previewClip('wwzard', id, Math.min(t, clip.duration));
    measure(pack, wizard(c).pose, record, `${id}@${t.toFixed(2)}`);
  }
  report(record, 1);
  // excited->angry used to rotate the raised hand about the keyboard wrist
  // (gap up to 18): with a driven wrist the hand turns about its own wrist.
  const angry = fresh(), c = new SceneController(createDemo('expression-ensemble')), probe = inspect(pack, angry);
  c.setInput('wwzard', 'emotion', 'excited'); advance(c, 1.4); c.setInput('wwzard', 'emotion', 'angry');
  for (let i = 0; i < 40; i++) { advance(c, 1 / 60); probe(c, `excited->angry+${i}`); }
  report(angry, 1);
});

test('every emotion blends into every other with hands attached and no joint clamps', () => {
  const pack = createDemo('expression-ensemble').packs.wwzard, record = fresh(), probe = inspect(pack, record);
  for (const from of wwzardEmotions) for (const to of wwzardEmotions) {
    if (from === to) continue;
    const c = new SceneController(createDemo('expression-ensemble'));
    c.setInput('wwzard', 'emotion', from); advance(c, 1.7); c.setInput('wwzard', 'emotion', to);
    for (let i = 0; i < 30; i += 2) { advance(c, 2 / 60); probe(c, `${from}->${to}+${i}`); }
  }
  report(record, 1);
});

test('every expression colors every action without clamps or detached hands', () => {
  const pack = createDemo('expression-ensemble').packs.wwzard, record = fresh(), probe = inspect(pack, record);
  for (const emotion of wwzardEmotions) {
    // The emotion's own loop.
    const own = new SceneController(createDemo('expression-ensemble'));
    own.setInput('wwzard', 'emotion', emotion); advance(own, 1);
    for (let t = 0; t < pack.clips['feel-' + emotion].duration; t += 1 / 15) { advance(own, 1 / 15); probe(own, `${emotion}@${t.toFixed(2)}`); }
    // Into each action, through it, and back to the emotion.
    for (const action of castActions) {
      const c = new SceneController(createDemo('expression-ensemble'));
      c.setInput('wwzard', 'emotion', emotion); advance(c, 1.2); c.setInput('wwzard', 'action', action);
      for (let t = 0; t < 2.8; t += 1 / 15) { advance(c, 1 / 15); probe(c, `${emotion}:${action}@${t.toFixed(2)}`); }
      c.setInput('wwzard', 'action', 'feel');
      for (let i = 0; i < 30; i += 2) { advance(c, 2 / 60); probe(c, `${emotion}:${action}->feel+${i}`); }
    }
  }
  report(record, 1);
});

test('quiet emotions use their own hand shapes and silhouettes', () => {
  const pack = createDemo('expression-ensemble').packs.wwzard;
  const settled = (emotion, seconds = 2.2) => { const c = new SceneController(createDemo('expression-ensemble')); c.setInput('wwzard', 'emotion', emotion); advance(c, seconds); return wizard(c).pose; };
  // None of them reuses the waving open palm.
  for (const [emotion, shape, seconds] of [['relieved', 'nearFlat'], ['scared', 'nearGuard'], ['hurt', 'nearFist'], ['wink', 'nearPinch', 1.3], ['angry', 'nearFist']]) {
    const pose = settled(emotion, seconds);
    assert.ok(pose[shape + '.bend'] > .95, `${emotion} holds ${shape}`);
    assert.ok((pose['nearOpen.bend'] ?? 0) < .05, `${emotion} does not wave an open palm`);
  }
  // Sad sinks forward into a hunch; sleepy reclines with the head back.
  const sad = settled('sad'), sleepy = settled('sleepy');
  assert.ok(sad['torso.bend'] > .35 && sad['head.rotation'] > 10 && sad['torso.rotation'] >= 0, 'sad hunches forward');
  assert.ok(sleepy['torso.bend'] < .1 && sleepy['torso.rotation'] < -6 && sleepy['head.rotation'] < -6, 'sleepy leans back');
  // Hurt clutches low on the near side and leans the other way.
  const hurt = settled('hurt');
  assert.ok(hurt['waveNear.bend'] < .3 && hurt['torso.rotation'] > 3 && hurt['head.rotation'] < -6, 'hurt guards asymmetrically');
  // Hurt and relieved hold the near arm in their own sleeve drawings (a belly
  // clutch, a hand over the heart), not parked on the wave path, with the lit
  // forearm facet showing and clipped to the sleeve.
  const relieved = settled('relieved'), world = pose => spatialKinematics(pack, pose).leftHand;
  assert.ok(hurt['clutchNear.bend'] > .99 && hurt['waveNear.bend'] < .01 && hurt['waveNear.opacity'] > .99, 'hurt clutches');
  assert.ok(relieved['heartNear.bend'] > .99 && relieved['waveNear.bend'] < .01 && relieved['waveNear.opacity'] > .99, 'relieved lays a hand on the heart');
  assert.ok(world(relieved).y < world(hurt).y - 15, 'the heart hand sits clearly above the clutching fist');
  assert.equal(pack.parts.find(p => p.id === 'left-forearm-lit').spatial.mask, 'left-sleeve');
  assert.ok(!pack.parts.find(p => p.id === 'left-forearm-lit').stroke, 'the lit facet has no outline');
  // The wink's pinch forms only near the brim, never beside the chest.
  for (const [time, value] of pack.clips['feel-wink'].tracks['nearPinch.bend']) {
    const bend = interpolate(pack.clips['feel-wink'].tracks['waveNear.bend'], time);
    if (bend < .42) assert.equal(value, 0, `pinch at bend ${bend.toFixed(2)} (${time} s)`);
  }
  // The scared shiver moves the brim tip at least 2 px at 164 px wide and
  // never jumps by more than 0.8 px in a 60 Hz frame (the flinch is the fastest beat).
  const hatTip = pose => drawnShape(pack, pose, 'hat-front-brim').flat().reduce((best, p) => p[0] > best[0] ? p : best);
  const c = new SceneController(createDemo('expression-ensemble')), pxPerUnit = 164 / 346;
  c.setInput('wwzard', 'emotion', 'scared'); advance(c, 1);
  let previous = hatTip(wizard(c).pose), step = 0;
  const seen = [previous];
  for (let i = 0; i < 144; i++) { advance(c, 1 / 60); const p = hatTip(wizard(c).pose); step = Math.max(step, Math.hypot(p[0] - previous[0], p[1] - previous[1])); seen.push(p); previous = p; }
  const range = Math.max(...seen.flatMap(a => seen.map(b => Math.hypot(a[0] - b[0], a[1] - b[1]))));
  assert.ok(range * pxPerUnit >= 2, `shiver range ${(range * pxPerUnit).toFixed(2)} px`);
  assert.ok(step * pxPerUnit <= .8, `shiver step ${(step * pxPerUnit).toFixed(2)} px`);
});

// The near hand rests against the laptop lid's near edge at the keys, so the
// lid (drawn above him) always covers a sliver of it. No emotion may push
// the hand further behind the lid than his ordinary working pose does; a
// leaning torso or a swaying orbit used to hide up to 38% of the palm.
test('no emotion pushes the near hand further behind the lid than neutral', () => {
  const pack = createDemo('expression-ensemble').packs.wwzard, worst = {};
  for (const emotion of wwzardEmotions) {
    const c = new SceneController(createDemo('expression-ensemble'));
    c.setInput('wwzard', 'emotion', emotion); advance(c, 1.5);
    let most = 0;
    for (let t = 0; t < pack.clips['feel-' + emotion].duration; t += 1 / 15) { advance(c, 1 / 15); most = Math.max(most, lidOcclusion(pack, wizard(c).pose)); }
    worst[emotion] = +most.toFixed(3);
  }
  assert.ok(worst.neutral <= .17, `neutral hides ${(worst.neutral * 100).toFixed(1)}% of the near hand`);
  for (const emotion of wwzardEmotions) assert.ok(worst[emotion] <= worst.neutral + .015, `${emotion} hides ${(worst[emotion] * 100).toFixed(1)}% of the near hand (neutral ${(worst.neutral * 100).toFixed(1)}%)`);
});
