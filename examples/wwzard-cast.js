import {interpolate, sampleClip} from '@posecraft/runtime/animation';
import {createWwzardIllustration} from './wwzard-illustration.js';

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

// Hands drawn back from the keys along the authored retraction path. Above
// 0.5 the rest clip moves the sleeves behind the desk; here they stay in front,
// so the hands rest on the desk top and every blend keeps one draw order.
function withdrawn(rest, amount) {
  const pose = heldPose(rest, amount <= .5 ? .3 * amount / .5 : .3 + .4 * (amount - .5) / .5);
  return {...pose, 'leftArm.z': 0, 'rightArm.z': 0};
}
// The near sleeve reaches its folded wave contour at exactly 0.6 bend, where
// the greet clip places the hand at its wrist. Holding raised poses there keeps
// hand and sleeve aligned through any linear blend; swings beyond it follow
// the authored folded-to-waved wrist travel.
const raisedHand = greet => heldPose(greet, .78);
const swing = values => ({
  'waveNear.bend': values.map(([time, s]) => [time, .3 * s]),
  'leftHand.x': values.map(([time, s]) => [time, 9 * s]),
  'leftHand.y': values.map(([time, s]) => [time, -3 * s]),
});
// The far sleeve folds cleanly only to about half bend without a rotation.
const farLift = y => ({'rightHand.y': y, 'rightArm.bend': Math.min(.5, -y / 10)});

function feelingClips(clips) {
  const {work, curious, frustrated, greet, rest} = clips;
  const raised = raisedHand(greet);
  const chin = heldPose(curious, 1);
  const fists = heldPose(frustrated, 1.2);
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
    // Near hand up off the keys and pumping, far hand bouncing; quick hat flop.
    'feel-excited': poseLoop(1.2, {...raised, ...farLift(-5)}, {
      'torso.y': [[0, 0], [.15, -5], [.3, 0], [.45, -4], [.6, 0], [.75, -5], [.9, 0], [1.05, -4], [1.2, 0]],
      'hat.y': [[0, 0], [.2, -4], [.35, 0], [.5, -3], [.65, 0], [.8, -4], [.95, 0], [1.1, -3], [1.2, 0]],
      'hatTip.bend': [[0, -.14], [.22, .3], [.45, -.14], [.65, .26], [.85, -.14], [1.05, .26], [1.2, -.14]],
      ...swing([[0, 0], [.15, 1], [.3, 0], [.45, .8], [.6, 0], [.75, 1], [.9, 0], [1.05, .8], [1.2, 0]]),
      'leftHand.rotation': [[0, 0], [.15, 10], [.45, -8], [.75, 10], [1.05, -8], [1.2, 0]],
      'rightHand.y': [[0, 0], [.3, -2], [.6, 0], [.9, -2], [1.2, 0]],
      'head.rotation': [[0, 0], [.3, -4], [.6, 0], [.9, -4], [1.2, 0]],
    }),
    // Forearms slump onto the desk; a slow sigh every few seconds.
    'feel-sad': poseLoop(5.6, withdrawn(rest, .7), {
      'torso.y': [[0, 0], [1.6, 0], [2.6, -2.5], [3.6, 2.5], [4.6, 0], [5.6, 0]],
      'head.rotation': [[0, 0], [1.6, 0], [2.6, -3], [3.8, 3], [5.6, 0]],
      'hat.rotation': [[0, 0], [2.6, -2], [3.9, 2], [5.6, 0]],
    }),
    // Clenched hands on the desk edge, a hard tremor and two knocks on the
    // desk per cycle; the hat tip snaps with each.
    'feel-angry': poseLoop(1.8, fists, {
      'leftHand.y': [[0, 0], [.18, -7], [.3, 3], [.45, 0], [.9, 0], [1.08, -7], [1.2, 3], [1.35, 0], [1.8, 0]],
      'rightHand.y': [[0, 0], [.5, 0], [.68, -6], [.8, 3], [.95, 0], [1.4, 0], [1.58, -6], [1.7, 3], [1.8, 0]],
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
    // Hands slack on the desk; the head sinks, catches itself, drifts again.
    'feel-sleepy': poseLoop(4.6, withdrawn(rest, .8), {
      'head.rotation': [[0, 2], [2.6, 12], [3, 16], [3.2, 4, 'smooth'], [3.6, 2], [4.6, 2]],
      'torso.bend': [[0, .2], [2.6, .55], [3, .7], [3.3, .25], [4.6, .2]],
      'torso.y': [[0, 1], [2.6, 3], [3, 4], [3.3, 0], [4.6, 1]],
      'hat.rotation': [[0, 1], [2.8, 6], [3.1, 8], [3.4, 2], [4.6, 1]],
      'hatTip.bend': [[0, .5], [2.8, .9], [3.2, .3], [3.6, .55], [4.6, .5]],
    }),
    // Hand at the chin; the hat tips toward the question and back.
    'feel-curious': poseLoop(3.2, chin, {
      'head.rotation': [[0, 0], [.8, -4], [1.6, 2], [2.4, -4], [3.2, 0]],
      'hat.rotation': [[0, 0], [.9, -3], [1.7, 2], [2.5, -3], [3.2, 0]],
      'hatTip.bend': [[0, .3], [.5, .5], [1, .05], [1.6, .4], [2.2, .1], [3.2, .3]],
      'leftHand.rotation': [[0, 0], [1.2, 5], [2, -3], [3.2, 0]],
    }),
    // Shrinks into the hat: hands clutched at the chest, a fast shiver.
    'feel-scared': poseLoop(1.6, withdrawn(rest, .45), {
      'leftHand.y': [[0, -6], [1.6, -6]],
      'rightHand.y': [[0, -4], [1.6, -4]],
      'torso.x': wave(1.6, 1.2, 10),
      'hat.x': wave(1.6, .8, 10, 1.1),
      'torso.y': [[0, 0], [.8, 1], [1.6, 0]],
      'hatTip.bend': [[0, 0], [.4, .15], [.8, -.05], [1.2, .2], [1.6, 0]],
    }),
    // Near arm pulled in to the side; a sharp wince, then a slow recovery.
    'feel-hurt': poseLoop(3.4, {...nearOnly(.6), 'rightHand.y': -2, 'rightArm.bend': .2}, {
      'torso.y': [[0, 0], [.25, 4], [.6, 3], [2, 1], [3.4, 0]],
      'torso.rotation': [[0, 0], [.25, 5], [.7, 4], [2.2, 1], [3.4, 0]],
      'head.rotation': [[0, 0], [.25, 7], [.7, 5], [2.2, 2], [3.4, 0]],
      'hatTip.bend': [[0, 0], [.3, .5], [.8, .3], [2.2, .1], [3.4, 0]],
      'rightHand.y': [[0, 0], [.25, -4], [.7, -2], [2.2, 0], [3.4, 0]],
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
    // Hands off the keys, a long exhale, the hat settles.
    'feel-relieved': poseLoop(4.4, withdrawn(rest, .6), {
      'torso.y': [[0, 0], [1.2, -3], [2.6, 3], [3.4, 2], [4.4, 0]],
      'head.rotation': [[0, 0], [1.2, -4], [2.6, 4], [3.4, 2], [4.4, 0]],
      'hat.rotation': [[0, 0], [1.3, -2], [2.8, 3], [4.4, 0]],
      'hatTip.bend': [[0, .1], [1.2, 0], [2.8, .4], [4.4, .1]],
    }),
    // Tips the brim with the near hand: the hat dips over the hidden eye and
    // comes back up, a beat of stillness, then again.
    'feel-wink': loop(2.8, {
      ...Object.fromEntries(Object.entries(greet.tracks).filter(([channel]) => /^(waveNear|leftHand|leftArm|leftGrip)\./.test(channel)).map(([channel]) => {
        const at = t => round(interpolate(greet.tracks[channel], t));
        return [channel, [[0, at(0)], [.6, at(.78)], [1.8, at(.78)], [2.4, at(0)], [2.8, at(0)]]];
      })),
      'leftHand.rotation': [[0, 0], [.6, -4], [.85, 10], [1.3, 10], [1.6, -2], [2.4, 0], [2.8, 0]],
      'hat.rotation': [[0, 0], [.6, 0], [.85, 12], [1.3, 12], [1.6, 2], [2.4, 0], [2.8, 0]],
      'hat.y': [[0, 0], [.6, 0], [.85, 2], [1.3, 2], [1.6, 0], [2.8, 0]],
      'head.rotation': [[0, 0], [.6, -2], [.85, 4], [1.3, 4], [1.8, 0], [2.8, 0]],
      'hatTip.bend': [[0, 0], [.7, 0], [.95, .45], [1.5, .2], [2.1, 0], [2.8, 0]],
      'torso.rotation': [[0, 0], [.6, 3], [1.6, 3], [2.4, 0], [2.8, 0]],
    }),
  };
}

// Small additive posture offsets. They color every action, including greet
// and celebrate, the way a face would on another character.
const expressions = {
  neutral: {},
  happy: {'head.rotation': -3, 'hat.rotation': -2},
  excited: {'head.rotation': -5, 'hat.rotation': -3, 'torso.x': -1},
  sad: {'torso.y': 6, 'torso.bend': .8, 'head.rotation': 14, 'hat.rotation': 8, 'hatTip.bend': 1},
  angry: {'torso.bend': .45, 'head.rotation': 5, 'hat.rotation': 7, 'torso.rotation': 4, 'hatTip.bend': .2},
  surprised: {'torso.rotation': -6, 'head.rotation': -10, 'hat.rotation': -8},
  sleepy: {'torso.y': 4, 'torso.bend': .35, 'hat.rotation': 6, 'hatTip.bend': .45},
  curious: {'head.rotation': -6, 'hat.rotation': -5, 'torso.x': 2},
  scared: {'torso.rotation': 7, 'head.rotation': 10, 'hat.rotation': 10, 'torso.bend': .6, 'torso.y': 4, 'hatTip.bend': .6},
  hurt: {'torso.bend': .5, 'head.rotation': 6, 'hat.rotation': 4},
  dizzy: {'hatTip.bend': .2},
  focused: {'torso.bend': .4, 'head.rotation': 8, 'hat.rotation': 3, 'torso.x': 2},
  relieved: {'torso.rotation': -8, 'torso.x': -3, 'head.rotation': -8, 'hat.rotation': -7},
  wink: {'hat.rotation': 3},
};

// A seated celebration for ensemble cues: both hands up, two bounces.
function celebrateClip(greet) {
  return poseLoop(1.6, {...raisedHand(greet), ...farLift(-5)}, {
    ...swing([[0, 0], [.2, 1], [.4, .2], [.6, 1], [.8, .2], [1.2, 0], [1.6, 0]]),
    'torso.y': [[0, 0], [.2, -6], [.4, 0], [.6, -6], [.8, 0], [1.6, 0]],
    'hat.y': [[0, 0], [.26, -5], [.46, 0], [.66, -5], [.86, 0], [1.6, 0]],
    'hatTip.bend': [[0, -.14], [.3, .4], [.5, -.24], [.7, .4], [.95, -.24], [1.3, 0], [1.6, -.14]],
    'leftHand.rotation': [[0, 0], [.2, 12], [.4, -10], [.6, 12], [.8, -10], [1.2, 0], [1.6, 0]],
    'rightHand.y': [[0, 0], [.2, -2], [.4, 0], [.6, -2], [.8, 0], [1.6, 0]],
    'torso.rotation': [[0, 0], [.4, -3], [.8, 3], [1.2, 0], [1.6, 0]],
  });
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
  hero.parts = [...shadow, ...prop('desk', propDepth.desk), ...prop('keyboard', propDepth.keyboard), ...hero.parts, ...prop('screen', propDepth.screen)];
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
