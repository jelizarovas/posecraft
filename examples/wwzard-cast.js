import {drivenOffset, interpolate, sampleClip} from '@posecraft/runtime/animation';
import {laptopGrip} from './wwzard-laptop.js';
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
// The far cuff lifts 10 units by 0.25 bend; beyond that its contour reaches
// down toward the trackpad. Returns the bend that lifts the hand `y` units.
const farLift = y => { if (y < 0 || y > 10) throw new Error('The far hand lifts at most 10 units'); return round(y / 40); };
// A trembling accent that runs hard after each flinch (at 0 and half the loop)
// and eases between them: the amplitude swells and decays, never constant.
function shiver(duration, amplitude, calm, phase = 0) {
  const steps = 96, cycles = Math.round(4.5 * duration);
  return Array.from({length: steps + 1}, (_, i) => {
    const t = i / steps, burst = Math.exp(-((t * 2) % 1) * 3.2);
    return [duration * t, (calm + (amplitude - calm) * burst) * Math.sin(Math.PI * 2 * cycles * t + phase)];
  });
}
// Blows that land at each time in `impacts`: `rest` while held, then a
// wind-up to `windup` (0.16 s), a strike to `rest + strike` (0.14 s), a beat
// on the target and a 0.32 s recovery. Impacts must sit at least 0.8 s apart.
function strikes(duration, impacts, rest, strike, windup = rest) {
  const keys = [[0, rest]];
  for (const at of impacts) keys.push([at - .3, rest], [at - .14, windup], [at, rest + strike], [at + .18, rest + strike], [at + .5, rest]);
  if (keys.at(-1)[0] < duration) keys.push([duration, rest]);
  return keys;
}
// A tremor that swells toward each impact and settles out of it. Its
// frequency fits a whole number of cycles between impacts (and around the
// loop), so it crosses zero at every blow and at the seam.
function seethe(duration, impacts, amplitude, calm) {
  const steps = 120, spacing = duration / impacts.length, cycles = 6 / spacing;
  return Array.from({length: steps + 1}, (_, i) => {
    const time = duration * i / steps;
    const next = Math.min(...impacts.map(at => ((at - time) % duration + duration) % duration));
    const swell = next < .12 ? next / .12 : Math.max(0, 1 - (next - .12) / .6);
    const envelope = calm + (amplitude - calm) * swell * swell * (3 - 2 * swell);
    return [time, envelope * Math.sin(Math.PI * 2 * cycles * (time - impacts[0]))];
  });
}
// The near arm held against the body in one of its own authored sleeve poses
// (see heldArms below); the hand joint's drivers place the wrist.
const heldArm = channel => ({[channel + '.bend']: 1, 'waveNear.bend': 0, 'waveNear.z': 0, 'leftArm.bend': 0, 'leftArm.rotation': 0, 'leftGrip.bend': 0});
// The near hand held in front of the body on the wave sleeve's own path
// (0.3 is its halfway contour, at the chest). The hand joint's drivers place it.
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

// A raised clip whose hand takes `shape` instead of the wave's open palm.
// The shape forms only over the last stretch of the rise, from `from` to the
// folded 0.6 contour, so a pinch's finger cannot sprout beside the chest
// while the wrist is still low (or while another emotion's hand fades out).
function shapeFromBend(clip, shape, from = .42) {
  const bend = clip.tracks['waveNear.bend'], steps = Math.ceil(clip.duration * 30);
  const amount = value => { const t = Math.max(0, Math.min(1, (value - from) / (.6 - from))); return t * t * (3 - 2 * t); };
  clip.tracks[shape + '.bend'] = Array.from({length: steps + 1}, (_, i) => { const time = round(clip.duration * i / steps); return [time, round(amount(interpolate(bend, time))), 'linear']; });
  clip.tracks['nearOpen.bend'] = [[0, 0]];
  return clip;
}

function feelingClips(clips) {
  const {work, curious, greet, rest} = clips;
  const chin = heldPose(curious, 1);
  const farOnly = amount => { const pose = withdrawn(rest, amount); for (const key of Object.keys(pose)) if (!/^(right|farRetract)/.test(key)) delete pose[key]; return pose; };
  const nearOnly = amount => { const pose = withdrawn(rest, amount); for (const key of Object.keys(pose)) if (/^(right|farRetract)/.test(key)) delete pose[key]; return pose; };
  return {
    // His ordinary state is the work loop itself.
    'feel-neutral': retime(work, work.duration),
    // Locked in on the screen: hunched low with the head pushed forward at
    // the lid and the brim pitched down like a visor (about 12 degrees with
    // the expression), the crown held stiff, never flopped like sad. The
    // shoulders stay where neutral's are, so both hands keep his normal place
    // on the keys clear of the lid; only the head and hat lean in. Typing
    // runs almost twice as fast as neutral with no bob; the head creeps
    // closer, then resets with a short breath.
    'feel-focused': retime(work, 2.6, {
      'torso.y': [[0, 4.5], [2, 5], [2.2, 4], [2.6, 4.5]],
      'torso.bend': hold(2.6, .38),
      'head.x': [[0, 9], [2, 11], [2.2, 8.5], [2.6, 9]],
      'head.y': hold(2.6, 2.5),
      'head.rotation': [[0, 5], [2, 6], [2.2, 4], [2.6, 5]],
      'hat.rotation': hold(2.6, 3.5),
      'hat.y': hold(2.6, 2.5),
      // Cancels the work loop's crown bob: the tip stays stiff at 0.
      'hatTip.bend': hold(2.6, -.12),
    }),
    // Sitting back with the chin up: the brim tipped back toward the sky,
    // shoulders high, a springy bounce on every phrase with the head bobbing
    // a beat behind and the crown swinging wide after it. Hands stay typing.
    'feel-happy': retime(work, 4, {
      'torso.y': wave(4, 1.8, 4, Math.PI / 2, -3),
      // Cancels the work loop's small hunch: he stays upright all phrase.
      'torso.bend': hold(4, -.075),
      'head.rotation': wave(4, 2.5, 4, Math.PI / 2 - .5, -10),
      'hat.rotation': wave(4, 2.5, 4, Math.PI / 2 - 1, -6.5),
      'hat.y': wave(4, 1.4, 4, Math.PI / 2 - .6, -1.6),
      'hatTip.bend': wave(4, .22, 4, -.9, .22),
    }),
    // Throws the near hand up and pumps it, far hand bouncing on its lifted
    // cuff, then drops back to the keys for a beat before the next burst.
    'feel-excited': raiseHoldLower(greet, 3.2, 2.4, [[0, 0], [.12, 1], [.25, 0], [.37, .8], [.5, 0], [.62, 1], [.75, 0], [.87, .8], [1, 0]], (up, down) => ({
      'torso.y': [[0, 0], [up, -3], [up + .2, 0], [up + .4, -4], [up + .6, 0], [up + .8, -4], [up + 1, 0], [up + 1.2, -4], [up + 1.4, 0], [3.2, 0]],
      'hat.y': [[0, 0], [up + .05, -3], [up + .25, 0], [up + .45, -3], [up + .65, 0], [up + .85, -3], [up + 1.05, 0], [up + 1.25, -3], [up + 1.45, 0], [3.2, 0]],
      'hatTip.bend': [[0, 0], [up + .1, .3], [up + .3, 0], [up + .5, .26], [up + .7, 0], [up + .9, .26], [up + 1.1, 0], [up + 1.3, .26], [up + 1.5, 0], [3.2, 0]],
      'rightArm.bend': [[0, 0], [.4, farLift(5)], [up + .3, farLift(7)], [up + .6, farLift(5)], [up + .9, farLift(7)], [up + 1.2, farLift(5)], [down + .3, farLift(5)], [down + .6, 0], [3.2, 0]],
      'head.rotation': [[0, 0], [up, -4], [up + .4, 0], [up + .8, -4], [up + 1.2, 0], [3.2, 0]],
    })),
    // Deflated: pulled back from the desk and sunk low, both hands slid limp
    // off the keys into his lap, the head hung so the brim points at the
    // floor and the crown flopped over it. Long stillness, one shaky breath
    // in that barely lifts him, then a heavier sigh lower than before.
    'feel-sad': poseLoop(6, {...withdrawn(rest, maxWithdraw), 'leftHand.rotation': 4, 'rightHand.rotation': 10, 'torso.x': -4, 'torso.y': 6, 'torso.bend': .38, 'head.rotation': 13, 'hat.rotation': 9, 'hat.y': 2.5, 'hatTip.bend': .95}, {
      'torso.y': [[0, 0], [2, 0], [3, -2], [3.3, -2], [4.5, 1.2], [5.2, .5], [6, 0]],
      'torso.bend': [[0, 0], [2, 0], [3, -.1], [3.3, -.1], [4.5, .06], [6, 0]],
      'head.rotation': [[0, 0], [2.1, 0], [3.1, -4], [3.35, -4], [4.6, 1.5], [6, 0]],
      'hat.rotation': [[0, 0], [2.2, 0], [3.2, -2.5], [3.45, -2.5], [4.7, 1.5], [6, 0]],
      'hatTip.bend': [[0, 0], [2.3, 0], [3.35, -.25], [3.6, -.25], [4.65, -.1], [5, .05], [6, 0]],
      'leftHand.rotation': [[0, 0], [2, 0], [3, -3], [4.4, 1], [6, 0]],
      'rightHand.rotation': [[0, 0], [2.1, 0], [3.1, -3], [4.5, 1], [6, 0]],
    }),
    // Sat up tall and squared off at the screen, the near elbow cocked back
    // past his side and the fist held low over the keys (its own sleeve
    // drawing), the brim jammed down steep and the crown bristling. The fist
    // trembles harder as he winds up, then slams the keys twice a cycle; the
    // body jolts, the head nods with the blow and the hat jumps after it.
    'feel-angry': poseLoop(2, {...heldArm('poundNear'), 'nearFist.bend': 1, 'leftHand.rotation': -4, 'rightHand.rotation': 8, 'rightArm.rotation': -3, 'torso.rotation': 3, 'torso.x': 1, 'torso.y': -2, 'torso.bend': .15, 'head.rotation': 7, 'hat.rotation': 7, 'hatTip.bend': 0}, {
      'poundNear.bend': strikes(2, [.5, 1.5], 0, -.94),
      'leftArm.rotation': strikes(2, [.5, 1.5], 0, 2, -6),
      'leftHand.rotation': seethe(2, [.5, 1.5], 6, 1.2),
      'torso.y': [[0, 0], [.48, -.6], [.53, 2.4], [.8, 0], [1.48, -.6], [1.53, 2.4], [1.8, 0], [2, 0]],
      'head.rotation': [[0, 0], [.5, 0], [.56, 3], [.85, 0], [1.5, 0], [1.56, 3], [1.85, 0], [2, 0]],
      'hat.y': [[0, 0], [.53, 0], [.6, -2.5], [.9, 0], [1.53, 0], [1.6, -2.5], [1.9, 0], [2, 0]],
      'hatTip.bend': [[0, 0], [.55, .3], [.85, 0], [1.55, .3], [1.85, 0], [2, 0]],
      'rightHand.rotation': [[0, 0], [.5, 0], [.56, 4], [.8, 0], [1.5, 0], [1.56, 4], [1.8, 0], [2, 0]],
    }),
    // Thrown back with the near hand flung up to the shoulder, fingers
    // spread, the far one lifted high off the keys behind the lid; the hat
    // jumps up with its crown standing and slowly resettles.
    'feel-surprised': poseLoop(2.4, {...chestHand(.46), 'nearOpen.bend': 1, 'rightArm.bend': farLift(8), 'rightArm.rotation': 6, 'torso.rotation': -2, 'head.rotation': -4, 'hat.rotation': -2}, {
      'hat.y': [[0, -9], [1.2, -7], [2.4, -9]],
      'torso.x': [[0, -2], [1.2, -1], [2.4, -2]],
      'leftHand.rotation': wave(2.4, 3, 3),
      'rightHand.rotation': wave(2.4, 3, 3, 1),
      'hatTip.bend': [[0, 0], [.6, .08], [1.2, 0], [1.8, .06], [2.4, 0]],
    }),
    // Reclined and slack: slumped back in the chair with the head tipped
    // back and the hat slid forward over the face, the near hand loose in
    // his lap and the far arm turned to keep its hand on the keys. Slow
    // breaths; then the head drifts forward into a nod, jerks back, and the
    // hat lags, pops and resettles.
    'feel-sleepy': poseLoop(6.4, {...nearOnly(.3), 'leftHand.rotation': 8, 'torso.rotation': -6, 'torso.x': -5, 'torso.y': 3, 'head.rotation': -9, 'hat.rotation': 9, 'hat.x': 2, 'hat.y': 4, 'hatTip.bend': .8, 'rightArm.rotation': 10}, {
      'torso.y': [[0, 0], [1.4, -1], [2.8, 0], [3.9, .8], [4.07, -1], [4.6, -.4], [5.6, .3], [6.4, 0]],
      'torso.rotation': [[0, 0], [2.6, 0], [3.9, 2], [4.07, -1.5], [4.4, 0], [6.4, 0]],
      'rightArm.rotation': [[0, 0], [2.6, 0], [3.9, -2], [4.07, 1.5], [4.4, 0], [6.4, 0]],
      'head.rotation': [[0, 0], [2.6, 0], [3.4, 4], [3.9, 9], [4.05, -3], [4.3, -1.5], [5, 0], [6.4, 0]],
      'hat.rotation': [[0, 0], [2.8, 0], [3.95, 2], [4.1, 2], [4.25, -4], [4.55, 1], [5, 0], [6.4, 0]],
      'hat.y': [[0, 0], [2.8, 0], [4, 1.5], [4.1, 1.5], [4.25, -2.5], [4.55, .6], [5, 0], [6.4, 0]],
      'hatTip.bend': [[0, 0], [3, 0], [4, .15], [4.3, -.25], [4.6, .12], [5.1, 0], [6.4, 0]],
      'leftHand.rotation': [[0, 0], [3, 2], [3.9, 5], [4.1, -2], [4.8, 0], [6.4, 0]],
    }),
    // Hand at the chin; the hat tips toward the question and back.
    'feel-curious': poseLoop(3.2, chin, {
      'head.rotation': [[0, 0], [.8, -4], [1.6, 2], [2.4, -4], [3.2, 0]],
      'hat.rotation': [[0, 0], [.9, -3], [1.7, 2], [2.5, -3], [3.2, 0]],
      'hatTip.bend': [[0, .3], [.5, .5], [1, .05], [1.6, .4], [2.2, .1], [3.2, .3]],
      'leftHand.rotation': [[0, 0], [1.2, 5], [2, -3], [3.2, 0]],
    }),
    // Cowering: hunched low under a hat pulled down, the near palm raised
    // beside the brim as a shield (the wave's folded contour, clear of the
    // shoulder) and the far hand drawn back to his chest. Bursts of
    // shivering, each set off by a small flinch, with calmer trembling between.
    'feel-scared': poseLoop(2.4, {...chestHand(.6), 'waveNear.z': 38, 'nearGuard.bend': 1, 'leftArm.rotation': -4, 'leftHand.rotation': 6, ...farOnly(maxWithdraw), 'torso.y': 3, 'torso.bend': .42, 'torso.x': -2, 'head.rotation': 5, 'hat.rotation': 4, 'hat.y': 2, 'hatTip.bend': .1}, {
      'torso.x': shiver(2.4, 1.4, .5),
      'hat.rotation': shiver(2.4, 1.1, .45, .9),
      'leftHand.rotation': shiver(2.4, 4, 1.4, 1.7),
      'torso.y': [[0, 0], [.12, 1.8], [.36, .6], [1.2, 0], [1.32, 1.6], [1.56, .5], [2.4, 0]],
      'hat.y': [[0, 0], [.12, 1.5], [.4, .5], [1.2, 0], [1.32, 1.3], [1.6, .4], [2.4, 0]],
      'hatTip.bend': [[0, .05], [.2, .25], [.5, 0], [1.3, .22], [1.6, 0], [2.4, .05]],
    }),
    // Clutching his side with a tight near fist, the far hand braced on the
    // keyboard. He leans onto the brace while his head and hat tilt back
    // toward the hurt side. Shallow breaths, then a wince that squeezes the
    // fist and curls him over it, and a slow, careful recovery.
    'feel-hurt': poseLoop(6, {...heldArm('clutchNear'), 'nearFist.bend': 1, 'leftHand.rotation': 4, 'rightArm.rotation': 16, 'torso.rotation': 3, 'torso.bend': .4, 'torso.x': 2, 'torso.y': 4, 'head.rotation': -6, 'hat.rotation': -6, 'hat.y': 1.5, 'hatTip.bend': .12}, {
      'torso.y': [[0, 0], [.7, .6], [1.4, 0], [2.1, .6], [2.8, 0], [3.6, 0], [3.72, 2.5], [4.3, 1.8], [6, 0]],
      'torso.bend': [[0, 0], [3.6, 0], [3.72, .1], [4.5, .06], [6, 0]],
      'torso.rotation': [[0, 0], [3.6, 0], [3.74, 2.5], [4.4, 1.6], [6, 0]],
      'head.rotation': [[0, 0], [3.6, 0], [3.76, -4], [4.5, -2.5], [6, 0]],
      'hat.rotation': [[0, 0], [3.65, 0], [3.82, -4], [4.6, -2.5], [6, 0]],
      'hatTip.bend': [[0, 0], [3.72, 0], [3.9, .3], [4.3, .12], [6, 0]],
      'leftHand.rotation': [[0, 0], [3.6, 0], [3.7, 5], [3.8, 2], [3.9, 5], [4.6, 3], [6, 0]],
      'rightArm.rotation': [[0, 0], [3.6, 0], [3.74, 3], [4.6, 1.5], [6, 0]],
    }),
    // A wobbling orbit: torso leads, head and hat lag behind it.
    'feel-dizzy': loop(2.4, {
      'torso.rotation': wave(2.4, 6, 1),
      // The orbit sits a little back from the desk, and the near arm swings
      // a quarter turn ahead of it, so the near hand stays on the keys
      // instead of riding up behind the lid as he sways.
      'torso.x': wave(2.4, 4, 1, Math.PI / 2, -3),
      'leftArm.rotation': wave(2.4, -3, 1, -Math.PI / 2),
      'head.rotation': wave(2.4, 9, 1, -.7),
      'hat.rotation': wave(2.4, 10, 1, -1.4),
      'hat.x': wave(2.4, 3, 1, -1.4 + Math.PI / 2),
      'hatTip.bend': wave(2.4, .3, 2, 0, .65),
      'leftArm.bend': wave(2.4, .25, 1, .5, .25),
      // The near cuff lifts 12 per 0.125 of grip bend, the far cuff 10 per 0.25.
      'leftGrip.bend': wave(2.4, .03125, 1, .5, .03125),
      'rightArm.bend': wave(2.4, farLift(2), 1, 2, farLift(2)),
    }),
    // A hand laid flat on his chest and the shoulders let go: a breath in
    // that lifts them and tips the head back, then a long exhale that sinks
    // him, bows the head and lets the crown droop over the brim. Settled, he
    // is lower and softer than neutral, never thrown back like surprise.
    'feel-relieved': poseLoop(4.8, {...heldArm('heartNear'), 'nearFlat.bend': 1, 'leftHand.rotation': -4, 'rightArm.rotation': 6, 'torso.rotation': -2, 'torso.y': 2, 'head.rotation': 5, 'hat.rotation': 3, 'hatTip.bend': .45}, {
      'torso.y': [[0, 0], [1.1, -3], [1.6, -3], [3, 2], [3.8, 1], [4.8, 0]],
      'torso.rotation': [[0, 0], [1.1, 1], [3, -2], [4.8, 0]],
      'rightArm.rotation': [[0, 0], [1.1, -1], [3, 2], [4.8, 0]],
      'head.rotation': [[0, 0], [1.1, -7], [1.7, -8], [3, 2], [3.7, 1], [4.8, 0]],
      'hat.rotation': [[0, 0], [1.2, -4], [1.7, -6], [2.2, -5], [3.1, 1], [4.8, 0]],
      'hat.y': [[0, 0], [1.6, -2], [2.3, -1], [3.1, 0], [4.8, 0]],
      'hatTip.bend': [[0, 0], [1.2, -.35], [1.7, -.3], [3.1, .1], [3.7, .05], [4.8, 0]],
      'leftHand.rotation': [[0, 0], [1.1, -2], [3, 2], [4.8, 0]],
    }),
    // Reaches up, pinches the brim and tips the hat down over the hidden eye
    // with a small seated bow, then lowers the hand back to the keys.
    'feel-wink': shapeFromBend(raiseHoldLower(greet, 3, 1.92, undefined, (up, down) => ({
      'leftArm.rotation': [[0, 0], [up, 0], [up + .2, 12], [down - .4, 13], [down - .05, 0], [3, 0]],
      'hat.rotation': [[0, 0], [up + .1, 0], [up + .35, -9], [down - .45, -9], [down - .1, 0], [3, 0]],
      'hat.y': [[0, 0], [up + .1, 0], [up + .35, 1.5], [down - .45, 1.5], [down - .1, 0], [3, 0]],
      'head.rotation': [[0, 0], [up, -2], [up + .3, 6], [down - .4, 6], [down, 0], [3, 0]],
      'torso.bend': [[0, 0], [up, 0], [up + .3, .3], [down - .4, .3], [down, 0], [3, 0]],
      'torso.y': [[0, 0], [up, 0], [up + .3, 2], [down - .4, 2], [down, 0], [3, 0]],
      'hatTip.bend': [[0, 0], [up + .1, 0], [up + .4, .35], [down - .3, .15], [down + .2, 0], [3, 0]],
    })), 'nearPinch'),
  };
}

// Small additive posture offsets. They color every action, including greet
// and celebrate, the way a face would on another character. Each emotion's
// full posture lives in its own feel clip; these offsets stay inside the
// headroom every action leaves below the joint limits, and leave the unit
// bend channels (torso hunch, crown) to the clips, where frustrated and
// notice already reach their ends. Torso rotation moves both hands, so moods
// that keep the hands on the keys avoid it.
const expressions = {
  neutral: {},
  happy: {'head.rotation': -4, 'hat.rotation': -3},
  excited: {'head.rotation': -5, 'hat.rotation': -3, 'torso.x': -1},
  sad: {'torso.y': 2, 'head.rotation': 4, 'hat.rotation': 3, 'hat.y': 1},
  angry: {'head.rotation': 5, 'hat.rotation': 7},
  surprised: {'torso.rotation': -4, 'head.rotation': -6, 'hat.rotation': -8},
  sleepy: {'torso.y': 2, 'torso.rotation': -4, 'torso.x': -3, 'head.rotation': -5, 'hat.rotation': 7, 'hat.y': 2},
  curious: {'head.rotation': -4, 'hat.rotation': -5, 'torso.x': 2},
  scared: {'torso.rotation': -3, 'torso.x': -2, 'torso.y': 3, 'head.rotation': 5, 'hat.rotation': 5, 'hat.y': 2},
  hurt: {'torso.rotation': 3, 'torso.y': 2, 'head.rotation': -4, 'hat.rotation': -4},
  dizzy: {},
  focused: {'head.rotation': 4},
  relieved: {'torso.rotation': -3, 'torso.x': -2, 'torso.y': 1, 'head.rotation': 2, 'hat.rotation': 2},
  wink: {'hat.rotation': 3},
};

// A seated celebration for ensemble cues: near hand up, two big bounces.
function celebrateClip(greet) {
  return raiseHoldLower(greet, 2.6, 1.9, [[0, 0], [.2, 1], [.4, .2], [.6, 1], [.8, .2], [1, 0]], (up, down) => ({
    'torso.y': [[0, 0], [up - .1, -2], [up + .15, -6], [up + .35, 0], [up + .55, -6], [up + .75, 0], [2.6, 0]],
    'hat.y': [[0, 0], [up + .2, -5], [up + .4, 0], [up + .6, -5], [up + .8, 0], [2.6, 0]],
    'hatTip.bend': [[0, 0], [up + .25, .4], [up + .45, 0], [up + .65, .4], [up + .9, 0], [2.6, 0]],
    'rightArm.bend': [[0, 0], [.4, farLift(5)], [up + .2, farLift(7)], [up + .4, farLift(5)], [up + .6, farLift(7)], [down + .3, farLift(5)], [down + .6, 0], [2.6, 0]],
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

// Near-hand shapes, each a morph layer on the palm, thumb and finger parts in
// the resting hand's place and drawn with the same faceted contours. The
// joint drivers carry them to the wrist, so every shape works at the keys,
// on the chest or raised. Unused finger contours stay collapsed in the palm.
const handShapes = ['nearOpen', 'nearFist', 'nearFlat', 'nearGuard', 'nearPinch'];
const collapsedFinger = 'M276 310L276 310Q276 310 276 310Q276 310 276 310L276 310Z';
const handArt = {
  // Clutched: a compact block with the thumb wrapped across the knuckles.
  nearFist: {
    'left-hand': 'M266 307Q276 300 287 304L293 308Q298 314 296 322L292 327L285 329L276 330Q265 331 263 322Q262 313 266 307Z',
    'left-thumb': 'M272 311Q280 307 289 310L294 313L292 317L283 317L275 316Z',
  },
  // Laid flat on the chest: fingers together, pointing up toward the far shoulder.
  nearFlat: {
    'left-hand': 'M276.1 304.2Q282.5 297.5 290.4 293L296 292.5Q303 294.5 300 303.4L294 310.5L287.6 316.8L276.9 325.9Q270.5 326 266.1 314.1Q268.5 307 276.1 304.2Z',
    'left-thumb': 'M275.5 306Q280.5 298 286.5 295L290.5 294L288.5 298L282.5 303L277.5 309Z',
  },
  // Raised in defence: a closed upright palm turned toward the screen.
  nearGuard: {
    'left-hand': 'M264 314Q262 298 268 291L276 287Q286 286 290 295L290 306L287 318L282 328Q276 334 269 330Q265 323 264 314Z',
    'left-thumb': 'M266 312Q259 303 257 306L259 313L265 322L271 321L270 316Z',
  },
  // Pinching the brim: thumb and index finger meet above a closed palm.
  nearPinch: {
    'left-hand': 'M266 318Q263 309 268 304L276 301Q284 300 288 306L289 314L286 322L281 329Q275 333 270 329Q266 325 266 318Z',
    'left-thumb': 'M268 314Q264 303 269 297L275 292L279 295L274 302L272 311Z',
    'wave-fingers': 'M276 305L279 293Q280 288 284 288Q288 289 287 294L284 306Z' + collapsedFinger + collapsedFinger,
  },
};
function addHandShapes(hero) {
  for (const [shape, parts] of Object.entries(handArt)) for (const [id, target] of Object.entries(parts)) {
    const part = hero.parts.find(item => item.id === id), morph = part.spatial.morph;
    if (target.match(/[-+]?\d*\.?\d+/g).length !== part.d.match(/[-+]?\d*\.?\d+/g).length) throw new Error(`${shape} ${id} must keep its contour topology`);
    (morph.layers ??= []).push({channel: shape + '.bend', target});
  }
}
// Re-express a clip's own hand x/y keys as offsets from the joint's drivers.
// Wrist travel already keyed in step with the sleeve leaves nothing behind.
// Only clips that key the hand themselves (the imported clips and poses held
// from them) carried wrist travel; a clip that keys only sleeve channels is
// placed by the drivers alone, so no counter-track can pin its hand.
function residualTracks(clip, joint) {
  const at = time => sampleClip({...clip, loop: false}, time), steps = Math.ceil(clip.duration * 60);
  for (const [axis, index] of [['x', 0], ['y', 1]]) {
    const channel = `${joint.id}.${axis}`;
    if (!clip.tracks[channel]) continue;
    const residual = time => { const pose = at(time); return (pose[channel] || 0) - drivenOffset(joint, pose)[index]; };
    const samples = Array.from({length: steps + 1}, (_, i) => clip.duration * i / steps);
    if (samples.every(time => Math.abs(residual(time)) < .35)) { clip.tracks[channel] = [[0, 0]]; continue; }
    clip.tracks[channel] = samples.filter((_, i) => i % 2 === 0 || i === steps).map(time => [round(time), round(residual(time)), 'linear']);
  }
}

// Held near-arm drawings in pack space (sleeve joint at rest). `sleeve` and
// `shadow` keep the topology of the resting sleeve and its underside facet;
// `lit` is the forearm alone, so it reads as the nearer, lit segment over the
// upper arm instead of one bright shape from the shoulder. `wrist` is where the
// hand's wrist sits, inside the cuff edge (the two L points).
const heldArms = {
  clutchNear: {
    wrist: [208, 296],
    sleeve: 'M181 244Q197 232 207 247Q206 268 194 283Q199 286 203 286L213 287L211 306Q190 313 165 310Q151 302 158 281Q164 255 181 244Z',
    shadow: 'M160 286Q178 284 194 284L203 287L203 291L194 290Q178 291 161 292Z',
    lit: 'M168 291Q172 289 176 288Q185 286 194 285Q199 285 203 286L213 287L211 306Q190 313 165 310Q154 306 158 297Q162 292 168 291Z',
  },
  // Cocked to pound: the upper arm drawn back and down so the elbow juts out
  // behind his side, the forearm rising forward to a fist held low over the
  // keys, clear of the lid. Blending back to the resting sleeve brings the
  // fist straight down onto the keys.
  poundNear: {
    wrist: [240, 274],
    sleeve: 'M181 244Q197 232 207 247Q204 262 196 276Q216 268 236 266L241 265L244 283Q213 291 176 303Q143 300 148 280Q160 256 181 244Z',
    shadow: 'M170 297Q205 290 236 282L243 282L243 286L236 286Q205 295 171 302Z',
    lit: 'M186 283Q190 281 194 279Q206 272 218 269Q230 266 236 266L241 265L244 283Q215 290 182 300Q172 298 176 290Q180 285 186 283Z',
  },
  heartNear: {
    wrist: [194, 272],
    sleeve: 'M181 244Q197 232 207 247Q201 263 186 277Q187 271 188 266L190 264L201 279Q181 297 160 308Q146 302 155 283Q163 258 181 244Z',
    shadow: 'M157 291Q171 283 185 270L190 265L191 269L186 274Q173 287 159 296Z',
    lit: 'M156 296Q160 293 164 291Q171 285 178 278Q183 272 188 266L190 264L201 279Q181 297 160 308Q153 307 152 302Q153 298 156 296Z',
  },
};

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
  // frames: rest (0), halfway (0.3), folded (0.6) and waved (1).
  const wristAt = bend => bend <= .6 ? restWrist.map((value, i) => value + (foldedWaveWrist[i] - value) * bend / .6)
    : foldedWaveWrist.map((value, i) => value + (wavedWaveWrist[i] - value) * (bend - .6) / .4);
  // Each hand joint follows the wrist its sleeve contours were drawn for. As
  // joint drivers on the sleeve's own channels and stops, hand and sleeve
  // interpolate identically through every clip and state blend, and
  // leftHand.rotation turns the hand about its current wrist instead of the
  // resting keyboard wrist.
  const sleeveIndex = hero.parts.findIndex(part => part.id === 'left-sleeve'), sleeve = hero.parts[sleeveIndex];
  const offsetOf = point => [round(point[0] - restWrist[0]), round(point[1] - restWrist[1])];
  const gripWrist = value => value === 0 ? restWrist : value === .125 ? [275, 305] : value <= .5 + 1e-9 ? laptopGrip((value * 2 - .4) / .6) : {.65: [248, 332], .8: [300, 301], 1: [200, 371]}[value];
  const gripStops = [0, ...sleeve.spatial.morph.frames.map(frame => frame.value), 1];
  const nearDrivers = [
    {channel: 'leftGrip.bend', stops: gripStops.map(value => [value, ...offsetOf(gripWrist(value))])},
    {channel: 'nearRetract.bend', stops: [[0, 0, 0], [.5, -43, -30], [1, -48, 39]]},
    {channel: 'waveNear.bend', stops: [0, .3, .6, 1].map(value => [value, ...offsetOf(wristAt(value))])},
  ];
  hero.joints.find(joint => joint.id === 'leftHand').drivers = nearDrivers;
  hero.joints.find(joint => joint.id === 'rightHand').drivers = [
    {channel: 'rightArm.bend', stops: [[0, 0, 0], [.25, 0, -10], [.5, 7, 14], [1, -40, 98]]},
    {channel: 'farRetract.bend', stops: [[0, 0, 0], [.5, -60, -32], [1, -65, 48]]},
  ];
  // Three held near-arm poses drawn as sleeve morph layers of their own, each
  // with its wrist driver: a clutch across the belly (upper arm pressed to
  // the side, forearm wrapped under the chest, fist at its end), a fist
  // cocked to pound (elbow jutting back, forearm rising to a fist low over
  // the keys) and a hand over the heart (elbow out past the silhouette,
  // forearm rising across the chest). Each layer keeps the sleeve's contour topology; the cuff edge is
  // still its 8th and 9th points, so the hand covers it in every blend.
  const numbers = d => d.match(/[-+]?\d*\.?\d+/g).length;
  for (const [channel, arm] of Object.entries(heldArms)) {
    for (const key of ['sleeve', 'lit']) if (numbers(arm[key]) !== numbers(sleeve.d)) throw new Error(`${channel} ${key} must keep the sleeve's contour topology`);
    for (const id of ['left-sleeve', 'left-sleeve-shadow']) hero.parts.find(part => part.id === id).spatial.morph.layers.push({channel: channel + '.bend', target: id.endsWith('shadow') ? arm.shadow : arm.sleeve});
    nearDrivers.push({channel: channel + '.bend', stops: [[0, 0, 0], [1, ...offsetOf(arm.wrist)]]});
  }
  hero.joints.push(...Object.keys(heldArms).map(id => ({id, parent: 'root', x: 0, y: 0, rotation: 0, min: -180, max: 180, length: 0})));
  // In front of the chest the sleeve shares the robe's magenta, so a raised
  // or held arm melts into the body. A lit facet one step lighter than the
  // robe's own lit planes (no outline, matching the faceted style) draws the
  // raised arm from shoulder to wrist with the sleeve's own contour and every
  // morph frame, and only the forearm in the held poses, so the nearer segment
  // reads over the upper arm. It is clipped to the sleeve (spatial.mask): no
  // blend of sleeve channels can carry it off the arm. Opacity follows the
  // raise (waveNear.bend, full from 0.12) or a held pose; at the keys it is 0.
  const sleeveMorph = sleeve.spatial.morph;
  const lit = {id: 'left-forearm-lit', joint: sleeve.joint, transform: sleeve.transform, d: sleeve.d, fill: '#a33a88',
    gradient: {...structuredClone(sleeve.gradient), stops: [[0, '#742b6b'], [1, '#bc4c9f']]}, opacityChannel: 'waveNear.opacity',
    spatial: {sceneDepth: {value: 40, channel: 'leftArm.z'}, mask: 'left-sleeve', morph: structuredClone(sleeveMorph)}};
  for (const layer of lit.spatial.morph.layers) if (heldArms[layer.channel.split('.')[0]]) layer.target = heldArms[layer.channel.split('.')[0]].lit;
  hero.parts.splice(sleeveIndex + 1, 0, lit);
  // The wave's open palm becomes its own shape channel. Where the wrist is
  // (drivers) and what the hand does (shape layers) are independent, so a
  // raised hand can be open, flat, guarding, pinching or a fist.
  hero.joints.push(...handShapes.map(id => ({id, parent: 'root', x: 0, y: 0, rotation: 0, min: -180, max: 180, length: 0})));
  for (const id of ['left-hand', 'left-thumb']) {
    const morph = hero.parts.find(item => item.id === id).spatial.morph, layer = morph.layers.find(item => item.channel === 'waveNear.bend');
    morph.layers = [{channel: 'nearOpen.bend', target: layer.target}];
  }
  const fingers = hero.parts.find(item => item.id === 'wave-fingers');
  fingers.spatial.morph = {channel: 'nearOpen.bend', target: fingers.spatial.morph.target};
  addHandShapes(hero);
  // Clips authored before the drivers keyed the same wrist travel into
  // leftHand/rightHand x and y. Keep only what differs from the drivers.
  // Raised clips keyed the old wave-morph hand travel into leftHand x/y,
  // which the waveNear driver now replaces outright (below).
  const raised = clip => clip.tracks['waveNear.bend']?.some(([, value]) => value > 0);
  for (const clip of Object.values(clips)) for (const joint of hero.joints.filter(item => item.drivers)) if (joint.id !== 'leftHand' || !raised(clip)) residualTracks(clip, joint);
  for (const clip of Object.values(clips)) {
    const bend = clip.tracks['waveNear.bend'], steps = Math.ceil(clip.duration * 30);
    const timed = map => Array.from({length: steps + 1}, (_, i) => { const time = round(clip.duration * i / steps); return [time, round(map(time)), 'linear']; });
    const sampled = map => timed(time => map(interpolate(bend, time)));
    // A held arm (clutch, pound, heart) shows its lit forearm like a raised one.
    const held = Object.keys(heldArms).map(id => clip.tracks[id + '.bend']).filter(Boolean);
    if (!raised(clip)) clip.tracks['waveNear.opacity'] = held.length ? timed(time => Math.min(1, Math.max(...held.map(track => interpolate(track, time))) / .12)) : [[0, 0], [clip.duration, 0]];
    else {
      // The driver places the raised hand; authored wrist turns (the greet
      // wave, a shiver, a wince) stay, pivoting at the driven wrist.
      for (const channel of ['leftHand.x', 'leftHand.y']) clip.tracks[channel] = [[0, 0]];
      // Opacity reaches 1 where bend crosses 0.12; the palm opens by 0.6.
      clip.tracks['waveNear.opacity'] = sampled(value => Math.min(1, value / .12));
      // A clip that keys a hand shape of its own keeps it; others wave open.
      if (!handShapes.some(shape => clip.tracks[shape + '.bend'])) clip.tracks['nearOpen.bend'] = sampled(value => Math.min(1, value / .6));
    }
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
    // Offsets crossfade over the same 0.45 s as the emotion state transitions,
    // so posture and loop change together instead of the offsets popping.
    expressionBlend: .45,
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
