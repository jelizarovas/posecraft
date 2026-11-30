import {interpolate, sampleClip} from '@posecraft/runtime/animation';
import {createWwzardIllustration} from './wwzard-illustration.js';
import {foldedWaveWrist, nearSleeve, wavedWaveWrist} from './wwzard-wave.js';

// Wwwzard as a cast member for shared scenes and Director episodes. He keeps
// his desk, keyboard and laptop as one seated unit: there are no legs to
// invent, and the hat conceals his face. Every emotion below is ordinary saved
// scene data (clips, states and additive expression offsets), so Studio,
// Director, save/reopen and export treat it like any other character.
export const wwzardEmotions = ['neutral','happy','excited','sad','angry','surprised','sleepy','curious','scared','hurt','dizzy','focused','relieved','wink'];
const round = value => +value.toFixed(4) || 0;
// Pack-space extent of the seated unit (hat tip to desk shadow, plant excluded).
export const wwzardUnitBounds = {left: 96, top: 52, right: 442, bottom: 512};

// Desk-relative scene depths reuse the illustration's authored order:
// shadow < robe 0 < desk 5 < keyboard 10 < wizard 30 < screen 50 < lid rim 70.
const propDepth = {shadow: -10, desk: 5, keyboard: 10, screen: 50};

// Channels that every clip must pin because their neutral values would show
// working-only artwork (laptop grip fingers, keystroke sparkles).
function hiddenTracks(duration, tracks) {
  for (const id of ['leftGrip', 'magic-1', 'magic-2', 'magic-3', 'magic-4']) tracks[id + '.opacity'] ??= [[0, 0], [duration, 0]];
  return tracks;
}
const keys = values => values.map(([time, value, easing]) => easing ? [round(time), round(value), easing] : [round(time), round(value)]);
// A periodic accent sampled at `steps` keys, closed so the loop is seamless.
const wave = (duration, amplitude, cycles = 1, phase = 0, offset = 0, steps = 16) => Array.from({length: steps + 1}, (_, i) => {
  const time = duration * i / steps;
  return [time, offset + amplitude * Math.sin(Math.PI * 2 * (cycles * i / steps) + phase)];
});
const hold = (duration, value) => [[0, value], [duration, value]];
// Bend and opacity are unit channels; clamp summed accents at authoring time.
const unit = (channel, values) => /\.(bend|opacity)$/.test(channel) ? values.map(([time, value, ...rest]) => [time, Math.max(0, Math.min(1, value)), ...rest]) : values;
function loop(duration, tracks) {
  return {duration, loop: true, tracks: hiddenTracks(duration, Object.fromEntries(Object.entries(tracks).map(([channel, values]) => [channel, keys(unit(channel, values))])))};
}
// Retime an existing authored clip; keeps its own keys and easings.
function retime(source, duration, extra = {}) {
  const scale = duration / source.duration, tracks = {};
  for (const [channel, values] of Object.entries(source.tracks)) tracks[channel] = values.map(([time, value, easing]) => [round(time * scale), value, ...(easing ? [easing] : [])]);
  for (const [channel, values] of Object.entries(extra)) {
    const base = tracks[channel];
    const times = [...new Set([...(base || []).map(k => k[0]), ...values.map(k => round(k[0]))])].sort((a, b) => a - b);
    tracks[channel] = unit(channel, times.map(time => [time, round((base ? interpolate(base, time) : 0) + interpolate(values, time))]));
  }
  return {duration, loop: true, tracks, ...(source.events ? {events: source.events.map(e => ({...e, time: round(e.time * scale)}))} : {})};
}
// Hold a sampled source pose as the base of a loop, then add accents.
function heldPose(source, time) { return Object.fromEntries(Object.entries(sampleClip(source, time)).filter(([channel]) => Object.hasOwn(source.tracks, channel))); }
function poseLoop(duration, pose, accents = {}) {
  const tracks = {};
  for (const [channel, value] of Object.entries(pose)) tracks[channel] = hold(duration, value);
  for (const [channel, values] of Object.entries(accents)) {
    const base = pose[channel] || 0;
    tracks[channel] = values.map(([time, value, easing]) => [time, base + value, ...(easing ? [easing] : [])]);
  }
  return loop(duration, tracks);
}

// Hands drawn back from the keys along the authored retraction path. Each
// sleeve is depth-split: its shoulder side draws behind the robe. Beyond about
// 0.35 the retracting forearm crosses that split while the hand stays in
// front, so these poses stop well short of it and never change draw order.
const maxWithdraw = .35;
function withdrawn(rest, amount) {
  if (amount > maxWithdraw) throw new Error('Withdrawn hands must stay in front of their sleeves');
  return heldPose(rest, .3 * amount / .5);
}
// The far sleeve folds cleanly only to about half bend without a rotation.
const farLift = y => ({'rightHand.y': y, 'rightArm.bend': Math.min(.5, -y / 10)});
// The near hand held in front of the body on the wave sleeve's own path
// (0.3 is its halfway contour, at the chest). The wave frames place the hand.
const chestHand = bend => ({'waveNear.bend': bend, 'waveNear.z': 0, 'leftArm.bend': 0, 'leftArm.rotation': 0, 'leftGrip.bend': 0});

// The near arm's raise and lower follow greet's own keys (sleeve morph, fold
// depth and their easings); only the hold between them is new. The wave morph
// frames place the hand, so leftHand.x/y/rotation stay pinned to 0 below.
const nearArm = /^(waveNear|leftArm|leftGrip)\./;
function segment(source, from, to, at) {
  const tracks = {};
  for (const [channel, values] of Object.entries(source.tracks)) {
    if (!nearArm.test(channel)) continue;
    const inner = values.filter(([time]) => time > from + 1e-6 && time < to - 1e-6);
    const easing = values.filter(([time]) => time <= from + 1e-6).at(-1)?.[2];
    tracks[channel] = [[at, interpolate(values, from), ...(easing ? [easing] : [])], ...inner.map(([time, value, easing]) => [at + time - from, value, ...(easing ? [easing] : [])]), [at + to - from, interpolate(values, to)]];
  }
  return tracks;
}
// Join timed pieces per channel. Later pieces must start after earlier ones.
function join(...pieces) {
  const tracks = {};
  for (const piece of pieces) for (const [channel, values] of Object.entries(piece)) {
    const track = tracks[channel] ??= [];
    for (const key of values) {
      const last = track.at(-1);
      if (last && round(key[0]) <= round(last[0])) { if (round(key[0]) === round(last[0])) track[track.length - 1] = key; continue; }
      track.push(key);
    }
  }
  return tracks;
}
// A held raised hand. The sleeve's folded wave contour sits at exactly 0.6
// bend with the wrist where greet places the hand; swings toward the waved
// contour follow the authored wrist travel.
function raisedHold(greet, from, to, swings = [[0, 0], [1, 0]]) {
  const base = heldPose(greet, .78), tracks = {};
  for (const [channel, value] of Object.entries(base)) if (nearArm.test(channel)) tracks[channel] = [[from, value], [to, value]];
  tracks['waveNear.bend'] = swings.map(([phase, amount]) => [from + phase * (to - from), base['waveNear.bend'] + .3 * amount]);
  return tracks;
}
// Raise (greet 0–0.78 s), hold from `up` to `down`, lower (greet 1.65–2.2 s,
// which starts from the folded 0.6 contour the hold ends on).
function raiseHoldLower(greet, duration, down, swings, accents) {
  const up = .78, lowered = down + .55;
  const arm = join(segment(greet, 0, .78, 0), raisedHold(greet, up + .02, down, swings), segment(greet, 1.65, 2.2, down), Object.fromEntries(Object.keys(greet.tracks).filter(c => nearArm.test(c)).map(c => [c, [[duration, interpolate(greet.tracks[c], 0)]]])));
  if (lowered > duration) throw new Error('Clip too short for its lower');
  return loop(duration, {...arm, ...accents(up, down)});
}

function feelingClips(clips) {
  const {work, curious, frustrated, greet, rest} = clips;
  const chin = heldPose(curious, 1);
  // Earlier in the clench, so the near fist rests on the keys rather than at
  // the keyboard's front corner, where the angry lean would push it into the desk.
  const fists = heldPose(frustrated, .4);
  const farOnly = amount => { const pose = withdrawn(rest, amount); for (const key of Object.keys(pose)) if (!/^(right|farRetract)/.test(key)) delete pose[key]; return pose; };
  const nearOnly = amount => { const pose = withdrawn(rest, amount); for (const key of Object.keys(pose)) if (/^(right|farRetract)/.test(key)) delete pose[key]; return pose; };
  return {
    // His ordinary state is the work loop itself.
    'feel-neutral': retime(work, work.duration),
    // Quicker, steadier keystrokes; the expression leans him into the screen.
    'feel-focused': retime(work, 3.6, {'torso.y': wave(3.6, .8, 4, 0, .8), 'hatTip.bend': wave(3.6, .05, 2, 0, .05)}),
    // Light bounce on every phrase; the hat tip swings after the body.
    'feel-happy': retime(work, 4, {
      'torso.y': wave(4, 2.2, 4, Math.PI / 2, -2.2),
      'hat.y': wave(4, 1.6, 4, Math.PI / 2 - .6, -1.6),
      'hatTip.bend': wave(4, .16, 4, -.9, .16),
      'head.rotation': wave(4, 2.5, 2, 0, -1),
    }),
    // Throws the near hand up and pumps it, far hand bouncing, then drops back
    // to the keys for a beat before the next burst.
    'feel-excited': raiseHoldLower(greet, 3.2, 2.4, [[0, 0], [.12, 1], [.25, 0], [.37, .8], [.5, 0], [.62, 1], [.75, 0], [.87, .8], [1, 0]], (up, down) => ({
      'torso.y': [[0, 0], [up, -3], [up + .2, 0], [up + .4, -4], [up + .6, 0], [up + .8, -4], [up + 1, 0], [up + 1.2, -4], [up + 1.4, 0], [3.2, 0]],
      'hat.y': [[0, 0], [up + .05, -3], [up + .25, 0], [up + .45, -3], [up + .65, 0], [up + .85, -3], [up + 1.05, 0], [up + 1.25, -3], [up + 1.45, 0], [3.2, 0]],
      'hatTip.bend': [[0, 0], [up + .1, .3], [up + .3, 0], [up + .5, .26], [up + .7, 0], [up + .9, .26], [up + 1.1, 0], [up + 1.3, .26], [up + 1.5, 0], [3.2, 0]],
      'rightHand.y': [[0, 0], [.4, -5], [up + .3, -7], [up + .6, -5], [up + .9, -7], [up + 1.2, -5], [down + .3, -5], [down + .6, 0], [3.2, 0]],
      'rightArm.bend': [[0, 0], [.4, .5], [down + .3, .5], [down + .6, 0], [3.2, 0]],
      'head.rotation': [[0, 0], [up, -4], [up + .4, 0], [up + .8, -4], [up + 1.2, 0], [3.2, 0]],
    })),
    // Sunk deep into the robe, the hat brim pulled level over the hidden face
    // and both hands slid back off the keys to lie limp at the keyboard edge.
    // Nothing moves for a long beat, then one small breath in and a heavier
    // settle out; the crown flops after the brim.
    'feel-sad': poseLoop(5.6, {...withdrawn(rest, maxWithdraw), 'leftHand.rotation': 2, 'rightHand.rotation': 10, 'torso.y': 5, 'torso.bend': .2, 'head.rotation': 4, 'hat.rotation': 3, 'hat.y': 1}, {
      'torso.y': [[0, 0], [1.8, 0], [2.8, -3], [4.2, 1.2], [5, .3], [5.6, 0]],
      'head.rotation': [[0, 0], [1.8, 0], [2.8, -4], [4.2, 1], [5.6, 0]],
      'hat.rotation': [[0, 0], [1.9, 0], [2.9, -2], [4.4, 1], [5.6, 0]],
      'leftHand.rotation': [[0, 0], [1.8, 0], [2.8, -2], [4.2, 1], [5.6, 0]],
      'rightHand.rotation': [[0, 0], [1.9, 0], [2.9, -3], [4.3, 1], [5.6, 0]],
    }),
    // Clenched fists on the keyboard: a tremor and two hammering wrist beats
    // per cycle. The fists rotate in place; they never press into the desk.
    'feel-angry': poseLoop(1.8, fists, {
      'leftHand.rotation': [[0, 0], [.18, -9], [.3, 3], [.45, 0], [.9, 0], [1.08, -9], [1.2, 3], [1.35, 0], [1.8, 0]],
      'rightHand.rotation': [[0, 0], [.5, 0], [.68, 9], [.8, -3], [.95, 0], [1.4, 0], [1.58, 9], [1.7, -3], [1.8, 0]],
      'torso.y': [[0, 0], [.3, 1.5], [.45, 0], [.8, 1.5], [.95, 0], [1.2, 1.5], [1.35, 0], [1.7, 1.5], [1.8, 0]],
      'hatTip.bend': [[0, 0], [.3, .35], [.5, 0], [.8, .3], [1, 0], [1.2, .35], [1.4, 0], [1.7, .3], [1.8, 0]],
      'torso.x': wave(1.8, .6, 6),
    }),
    // Thrown back with hands up; the hat hangs lifted and slowly resettles.
    'feel-surprised': poseLoop(2.4, {'leftHand.y': -12, 'leftArm.bend': 1, 'leftGrip.bend': .25, ...farLift(-5)}, {
      'hat.y': [[0, -7], [1.2, -5], [2.4, -7]],
      'torso.x': [[0, -2], [1.2, -1], [2.4, -2]],
      'leftHand.rotation': wave(2.4, 3, 3),
      'rightHand.rotation': wave(2.4, 3, 3, 1),
      'hatTip.bend': [[0, .35], [.6, .5], [1.2, .3], [1.8, .45], [2.4, .35]],
    }),
    // Leaned back and slack, the far hand left on the keys: the near hand
    // rolls loose off the keyboard while the head sinks forward and the hat slides down over the face. At the bottom
    // of the nod he jerks upright; the hat lags, pops up and resettles, and
    // the slow sink starts again.
    'feel-sleepy': poseLoop(5.2, {...nearOnly(.25), 'leftHand.rotation': 2, 'hat.x': 2, 'hatTip.bend': .3}, {
      'head.rotation': [[0, 0], [2.7, 12], [3.05, 17], [3.25, -4], [3.6, -2], [4.4, 0], [5.2, 0]],
      'torso.bend': [[0, 0], [2.7, .35], [3.05, .5], [3.3, 0], [5.2, 0]],
      'torso.y': [[0, 0], [2.7, 2], [3.05, 3], [3.3, -1], [3.6, 0], [5.2, 0]],
      'torso.rotation': [[0, 0], [2.7, 3], [3.05, 4], [3.3, -2], [3.7, 0], [5.2, 0]],
      'hat.rotation': [[0, 0], [2.7, 6], [3.1, 10], [3.3, 10], [3.45, -2], [3.75, 1], [4.2, 0], [5.2, 0]],
      'hat.y': [[0, 0], [2.8, 2], [3.2, 4], [3.33, 4], [3.48, -1.5], [3.75, .5], [4.1, 0], [5.2, 0]],
      'hatTip.bend': [[0, 0], [2.8, .2], [3.1, .4], [3.4, -.3], [3.65, .15], [4.1, 0], [5.2, 0]],
      'leftHand.rotation': [[0, 0], [2.8, 6], [3.1, 9], [3.3, 0], [5.2, 0]],
    }),
    // Hand at the chin; the hat tips toward the question and back.
    'feel-curious': poseLoop(3.2, chin, {
      'head.rotation': [[0, 0], [.8, -4], [1.6, 2], [2.4, -4], [3.2, 0]],
      'hat.rotation': [[0, 0], [.9, -3], [1.7, 2], [2.5, -3], [3.2, 0]],
      'hatTip.bend': [[0, .3], [.5, .5], [1, .05], [1.6, .4], [2.2, .1], [3.2, .3]],
      'leftHand.rotation': [[0, 0], [1.2, 5], [2, -3], [3.2, 0]],
    }),
    // Recoils from the screen and shrinks under a hat pulled low: the near
    // hand comes up in front of the chest as a guard, the far hand lifts
    // above the lid, and everything trembles with a fast, small shiver.
    'feel-scared': poseLoop(1.6, {...chestHand(.38), 'rightHand.y': -12, 'rightArm.bend': .5, 'rightArm.rotation': -20, 'torso.y': 3, 'torso.bend': .3, 'head.rotation': 5, 'hat.rotation': 4, 'hat.y': 3}, {
      'torso.x': wave(1.6, .7, 12, 0, 0, 48),
      'hat.x': wave(1.6, .5, 12, 1.1, 0, 48),
      'waveNear.bend': wave(1.6, .012, 8, .4, 0, 32),
      'rightHand.y': wave(1.6, .8, 8, 1.3, 0, 32),
      'torso.y': [[0, 0], [.8, .8], [1.6, 0]],
      'hatTip.bend': [[0, .05], [.4, .15], [.8, 0], [1.2, .18], [1.6, .05]],
    }),
    // Curled over the near hand, which presses into his side; the far hand
    // braces on the desk and the hat cants toward the hurt side. He holds very
    // still, breathing shallowly, until a small second wince.
    'feel-hurt': poseLoop(6, {...chestHand(.22), 'rightHand.y': -2, 'rightArm.bend': .2, 'torso.x': 2, 'torso.y': 3}, {
      'torso.y': [[0, 0], [1.4, .6], [2.8, 0], [3.6, 0], [3.75, 2.5], [4.3, 1.8], [6, 0]],
      'torso.rotation': [[0, 0], [3.6, 0], [3.75, 3], [4.4, 2], [6, 0]],
      'head.rotation': [[0, 0], [3.6, 0], [3.75, 4], [4.5, 3], [6, 0]],
      'hat.rotation': [[0, 0], [3.6, 0], [3.8, 3], [4.6, 2], [6, 0]],
      'hatTip.bend': [[0, 0], [3.75, 0], [3.9, .35], [4.3, .15], [6, 0]],
      'waveNear.bend': [[0, 0], [3.6, 0], [3.75, .03], [4.6, .015], [6, 0]],
      'rightHand.y': [[0, 0], [3.6, 0], [3.75, -1.5], [4.6, -.5], [6, 0]],
    }),
    // A wobbling orbit: torso leads, head and hat lag behind it.
    'feel-dizzy': loop(2.4, {
      'torso.rotation': wave(2.4, 6, 1),
      'torso.x': wave(2.4, 4, 1, Math.PI / 2),
      'head.rotation': wave(2.4, 9, 1, -.7),
      'hat.rotation': wave(2.4, 10, 1, -1.4),
      'hat.x': wave(2.4, 3, 1, -1.4 + Math.PI / 2),
      'hatTip.bend': wave(2.4, .3, 2, 0, .45),
      'leftHand.y': wave(2.4, 3, 1, .5, -3),
      'leftArm.bend': wave(2.4, .25, 1, .5, .25),
      'leftGrip.bend': wave(2.4, .0625, 1, .5, .0625),
      'rightHand.y': wave(2.4, 2, 1, 2, -2),
      'rightArm.bend': wave(2.4, .2, 1, 2, .2),
    }),
    // A hand to the chest and a lean back in the chair: a breath in, then a
    // long exhale that drops the shoulders, with the hat tipping back on the
    // release before it settles.
    'feel-relieved': poseLoop(4.4, {...chestHand(.3), ...farOnly(.3), 'hat.y': -1}, {
      'torso.y': [[0, 0], [1.1, -3], [1.5, -3], [2.7, 3], [3.5, 2], [4.4, 0]],
      'torso.rotation': [[0, 0], [1.1, 1], [2.7, -3], [4.4, 0]],
      'head.rotation': [[0, 0], [1.1, -3], [1.6, -4], [2.7, 4], [3.4, 3], [4.4, 0]],
      'hat.rotation': [[0, 0], [1.2, -3], [1.5, -7], [2, -6], [2.8, -1], [4.4, 0]],
      'hat.y': [[0, 0], [1.5, -2], [2.2, -1], [2.8, 0], [4.4, 0]],
      'hatTip.bend': [[0, .1], [1.2, 0], [1.6, .15], [2.8, .45], [3.4, .35], [4.4, .1]],
      'waveNear.bend': [[0, 0], [1.1, .02], [2.7, -.03], [3.1, -.01], [4.4, 0]],
    }),
    // Lifts the near hand to the brim and tips the hat down over the hidden
    // eye with a small seated bow, then lowers the hand back to the keys.
    'feel-wink': raiseHoldLower(greet, 3, 1.92, undefined, (up, down) => ({
      'hat.rotation': [[0, 0], [up, 0], [up + .25, 12], [down - .4, 12], [down - .1, 2], [3, 0]],
      'hat.y': [[0, 0], [up, 0], [up + .25, 2], [down - .4, 2], [down - .1, 0], [3, 0]],
      'head.rotation': [[0, 0], [up, -2], [up + .25, 8], [down - .4, 8], [down, 0], [3, 0]],
      'torso.bend': [[0, 0], [up, 0], [up + .3, .45], [down - .4, .45], [down, 0], [3, 0]],
      'torso.y': [[0, 0], [up, 0], [up + .3, 3], [down - .4, 3], [down, 0], [3, 0]],
      'hatTip.bend': [[0, 0], [up + .1, 0], [up + .35, .45], [down - .3, .2], [down + .2, 0], [3, 0]],
    })),
  };
}

// Small additive posture offsets. They color every action, including greet
// and celebrate, the way a face would on another character. Torso rotation
// moves both hands, so moods that keep the hands on the keys avoid it.
const expressions = {
  neutral: {},
  happy: {'head.rotation': -3, 'hat.rotation': -2},
  excited: {'head.rotation': -5, 'hat.rotation': -3, 'torso.x': -1},
  sad: {'torso.y': 6, 'torso.bend': .8, 'head.rotation': 14, 'hat.rotation': 8, 'hat.y': 3, 'hatTip.bend': 1},
  angry: {'torso.bend': .45, 'head.rotation': 5, 'hat.rotation': 7, 'hatTip.bend': .2},
  surprised: {'torso.rotation': -6, 'head.rotation': -10, 'hat.rotation': -8},
  sleepy: {'torso.y': 4, 'torso.rotation': -4, 'torso.x': -4, 'torso.bend': .3, 'hat.rotation': 10, 'hat.y': 2, 'hatTip.bend': .2},
  curious: {'head.rotation': -6, 'hat.rotation': -5, 'torso.x': 2},
  scared: {'torso.rotation': -4, 'torso.x': -3, 'torso.y': 7, 'torso.bend': .6, 'head.rotation': 12, 'hat.rotation': 6, 'hat.y': 4, 'hatTip.bend': .2},
  hurt: {'torso.bend': .6, 'torso.rotation': 4, 'head.rotation': 8, 'hat.rotation': 10, 'hatTip.bend': .2},
  dizzy: {'hatTip.bend': .2},
  focused: {'torso.bend': .4, 'head.rotation': 8, 'hat.rotation': 3, 'torso.x': 2},
  relieved: {'torso.rotation': -8, 'torso.x': -3, 'head.rotation': -8, 'hat.rotation': -7},
  wink: {'hat.rotation': 3},
};

// A seated celebration for ensemble cues: near hand up, two big bounces.
function celebrateClip(greet) {
  return raiseHoldLower(greet, 2.6, 1.9, [[0, 0], [.2, 1], [.4, .2], [.6, 1], [.8, .2], [1, 0]], (up, down) => ({
    'torso.y': [[0, 0], [up - .1, -2], [up + .15, -6], [up + .35, 0], [up + .55, -6], [up + .75, 0], [2.6, 0]],
    'hat.y': [[0, 0], [up + .2, -5], [up + .4, 0], [up + .6, -5], [up + .8, 0], [2.6, 0]],
    'hatTip.bend': [[0, 0], [up + .25, .4], [up + .45, 0], [up + .65, .4], [up + .9, 0], [2.6, 0]],
    'rightHand.y': [[0, 0], [.4, -5], [up + .2, -7], [up + .4, -5], [up + .6, -7], [down + .3, -5], [down + .6, 0], [2.6, 0]],
    'rightArm.bend': [[0, 0], [.4, .5], [down + .3, .5], [down + .6, 0], [2.6, 0]],
    'torso.rotation': [[0, 0], [up, -3], [up + .4, 3], [down, 0], [2.6, 0]],
  }));
}

// Static unit artwork with identical paint draws as one path per run: the
// keyboard's 44 matching keys and 5 bottom keys become two parts.
function mergeStatic(parts) {
  const merged = [], paint = ({id, d, ...rest}) => JSON.stringify(rest);
  for (const part of parts) {
    const group = /^keyboard-key-bottom-/.test(part.id) ? 'keyboard-bottom-keys' : /^keyboard-key-/.test(part.id) ? 'keyboard-keys' : null, last = merged.at(-1);
    if (group && last?.id === group && paint(last) === paint(part)) { last.d += part.d; continue; }
    merged.push(group ? {...part, id: group} : {...part});
  }
  return merged;
}

// A morph layer that follows the near sleeve's retraction: each of the
// sleeve's nearRetract stops is turned into the wrist travel at that stop
// (the sleeve's wrist edge is its 8th and 9th points) and handed to `at`.
function retractLayer(sleeve, at) {
  const layer = sleeve.spatial.morph.layers.find(item => item.channel === 'nearRetract.bend');
  const wrist = d => { const n = d.match(/[-+]?(?:\d*\.\d+|\d+\.?\d*)(?:[eE][-+]?\d+)?/g).map(Number); return [(n[14] + n[16]) / 2, (n[15] + n[17]) / 2]; };
  const base = wrist(sleeve.d), travel = d => wrist(d).map((value, i) => value - base[i]);
  return {channel: 'nearRetract.bend', frames: layer.frames.map(frame => ({value: frame.value, target: at(travel(frame.target))})), target: at(travel(layer.target))};
}

/** One self-contained pack: the seated wizard plus his desk, keyboard and laptop. */
export function createWwzardCastPack() {
  const scene = createWwzardIllustration();
  const hero = structuredClone(scene.packs.wwzard);
  const actions = ['work', 'notice', 'curious', 'greet', 'frustrated', 'rest'];
  const source = hero.clips;
  const clips = Object.fromEntries(actions.map(id => [id, source[id]]));
  // The illustration's work clip loops; its reactions settle back to rest.
  clips.celebrate = celebrateClip(source.greet);
  Object.assign(clips, feelingClips(source));
  // Unit props become depth-sorted parts of the same rig. The lid keeps its
  // open contour; its hinge joint stays available for later edits.
  const prop = (pack, depth) => scene.packs[pack].parts.map(part => ({...structuredClone(part), id: part.id.startsWith(pack) ? part.id : `${pack}-${part.id}`, 
    spatial: {...(part.spatial || {}), sceneDepth: part.spatial?.sceneDepth || {value: depth}}}));
  const shadow = scene.packs.room.parts.filter(part => part.id === 'desk-shadow').map(part => ({...structuredClone(part), spatial: {sceneDepth: {value: propDepth.shadow}}}));
  hero.joints.push(...scene.packs.screen.joints.filter(joint => joint.id !== 'root'));
  hero.parts = [...shadow, ...prop('desk', propDepth.desk), ...mergeStatic(prop('keyboard', propDepth.keyboard)), ...hero.parts, ...prop('screen', propDepth.screen)];
  // The wave sleeve morphs from its resting contour straight to the folded
  // one at 0.6, which collapses the forearm mid-raise while the hand travels
  // in front of the chest. A halfway contour built by the same authored
  // function keeps the sleeve's wrist on the hand at 0.3 as well.
  const restWrist = [275, 317], mid = restWrist.map((value, i) => value + (foldedWaveWrist[i] - value) / 2);
  for (const id of ['left-sleeve', 'left-sleeve-shadow']) {
    const layer = hero.parts.find(part => part.id === id).spatial.morph.layers.find(item => item.channel === 'waveNear.bend');
    layer.frames = [{value: .3, target: nearSleeve(mid, id.endsWith('shadow'))}, ...layer.frames.filter(frame => frame.value !== .3)];
  }
  // The sleeve's wrist moves piecewise-linearly with waveNear.bend through its
  // frames: rest (0), halfway (0.3), folded (0.6) and waved (1). The lit
  // forearm and the hand use this same wrist (greet's lower used to move the
  // hand ahead of a lingering bend).
  const wristAt = bend => bend <= .6 ? restWrist.map((value, i) => value + (foldedWaveWrist[i] - value) * bend / .6)
    : foldedWaveWrist.map((value, i) => value + (wavedWaveWrist[i] - value) * (bend - .6) / .4);
  // Raised in front of the chest, the sleeve shares the robe's magenta and its
  // interpolated forearm thins out, so the hand reads as floating. A lit
  // forearm facet runs from the tucked elbow to the same wrist. Opacity follows
  // waveNear.bend, full from 0.12; at the keys it is invisible.
  const sleeveIndex = hero.parts.findIndex(part => part.id === 'left-sleeve'), sleeve = hero.parts[sleeveIndex];
  const forearm = ([wx, wy]) => {
    const [ex, ey] = [192, 292], length = Math.hypot(wx - ex, wy - ey) || 1, [ux, uy] = [(wx - ex) / length, (wy - ey) / length], [px, py] = [-uy, ux];
    const [tx, ty] = [wx - ux * 3, wy - uy * 3], point = (x, y) => `${round(x)} ${round(y)}`;
    return `M${point(ex + px * 12, ey + py * 12)}L${point(tx + px * 8, ty + py * 8)}L${point(tx - px * 8, ty - py * 8)}L${point(ex - px * 12, ey - py * 12)}Z`;
  };
  hero.parts.splice(sleeveIndex + 1, 0, {id: 'left-forearm-lit', joint: sleeve.joint, transform: sleeve.transform, d: forearm(wristAt(0)), fill: '#b0408c',
    gradient: {...structuredClone(sleeve.gradient), stops: [[0, '#7a2d6d'], [1, '#c957a2']]}, opacityChannel: 'waveNear.opacity',
    spatial: {sceneDepth: {value: 40, channel: 'leftArm.z'}, morph: {channel: 'waveNear.bend', frames: [{value: .3, target: forearm(wristAt(.3))}, {value: .6, target: forearm(wristAt(.6))}], target: forearm(wristAt(1)),
      // The sleeve's retraction moves its wrist too. Blending a raised hand
      // into a withdrawn one mixes both layers, so the facet carries the same
      // wrist travel as an additive layer and stays on the sleeve.
      layers: [retractLayer(sleeve, wrist => forearm(wristAt(0).map((value, i) => value + wrist[i])))]}}});
  // The palm, thumb and fingers travel with the same wave frames instead of
  // through leftHand.x/y. Above 0.6 the wrist barely moves while the bend
  // still changes a lot, so a hand keyed separately would leave the sleeve in
  // any linear state blend; morph frames interpolate identically for all four.
  const number = /[-+]?(?:\d*\.\d+|\d+\.?\d*)(?:[eE][-+]?\d+)?/g, pair = /([-+]?(?:\d*\.\d+|\d+\.?\d*))\s+([-+]?(?:\d*\.\d+|\d+\.?\d*))/g;
  const shift = (d, [dx, dy]) => d.replace(pair, (_, x, y) => `${round(+x + dx)} ${round(+y + dy)}`);
  const mix = (from, to, t) => { const target = to.match(number).map(Number); let i = 0; return from.replace(number, value => String(round(+value + (target[i++] - value) * t))); };
  const offset = bend => wristAt(bend).map((value, i) => value - restWrist[i]);
  for (const id of ['left-hand', 'left-thumb', 'wave-fingers']) {
    const part = hero.parts.find(item => item.id === id), morph = part.spatial.morph;
    const layer = morph.channel === 'waveNear.bend' ? morph : morph.layers.find(item => item.channel === 'waveNear.bend');
    const open = layer.frames.find(frame => frame.value === .6).target;
    layer.frames = [{value: .3, target: shift(mix(part.d, open, .5), offset(.3))}, {value: .6, target: shift(open, offset(.6))}];
    layer.target = shift(layer.target, offset(1));
  }
  for (const clip of Object.values(clips)) {
    const bend = clip.tracks['waveNear.bend'];
    if (!bend?.some(([, value]) => value > 0)) { clip.tracks['waveNear.opacity'] = [[0, 0], [clip.duration, 0]]; continue; }
    // The wave frames place the hand; its joint stays at the keyboard wrist.
    for (const channel of ['leftHand.x', 'leftHand.y', 'leftHand.rotation']) clip.tracks[channel] = [[0, 0]];
    // Opacity is sampled from the eased bend so it reaches 1 where bend crosses 0.12.
    const steps = Math.ceil(clip.duration * 30);
    clip.tracks['waveNear.opacity'] = Array.from({length: steps + 1}, (_, i) => { const time = round(clip.duration * i / steps); return [time, round(Math.min(1, interpolate(bend, time) / .12)), 'linear']; });
  }
  const actionStates = [...actions, 'celebrate'];
  const transition = (to, input, equals, duration) => ({to, duration, when: {input, equals}});
  const states = {};
  for (const id of actionStates) states[id] = {clip: id, transitions: [
    ...actionStates.filter(to => to !== id).map(to => transition(to, 'action', to, to === 'rest' ? .32 : .25)),
    transition('feel-neutral', 'action', 'feel', .3),
  ]};
  for (const emotion of wwzardEmotions) states['feel-' + emotion] = {clip: 'feel-' + emotion, transitions: [
    ...wwzardEmotions.filter(other => other !== emotion).map(other => transition('feel-' + other, 'emotion', other, .45)),
    ...actionStates.map(to => transition(to, 'action', to, .3)),
  ]};
  return {
    ...hero,
    name: 'Wwwzard at his desk',
    description: 'Seated cast version of Wwwzard with his desk, keyboard and laptop. Emotions read through posture, hands, hat and timing; the hat conceals his face.',
    inputs: {
      action: {type: 'string', default: 'feel', options: [...actionStates, 'feel']},
      emotion: {type: 'string', default: 'neutral', options: [...wwzardEmotions]},
    },
    expressions: structuredClone(expressions),
    clips, states, initial: 'feel-neutral',
  };
}

/** Required document features for scenes that cast the seated Wwwzard. */
export const wwzardCastFeatures = ['spatial-rig', 'scene-depth', 'part-gradients'];

/** Place the unit so its desk base rests on `floorY`, centered on `x`, `width` scene units wide. */
export function wwzardCastActor({id = 'wwzard', name = 'Wwwzard', x, floorY, width, emotion = 'neutral', action = 'feel'}) {
  const scale = round(width / (wwzardUnitBounds.right - wwzardUnitBounds.left));
  const center = (wwzardUnitBounds.left + wwzardUnitBounds.right) / 2;
  return {id, name, pack: 'wwzard', transform: {x: round(x - center * scale), y: round(floorY - 509 * scale), rotation: 0, scale},
    depth: {value: 30}, inputs: {action, emotion}};
}
