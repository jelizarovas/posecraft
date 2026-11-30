import test from 'node:test';
import assert from 'node:assert/strict';
import {drivenOffset, forwardKinematics} from '../src/index.js';
import {spatialKinematics} from '../src/spatial.js';
import {validateDocument} from '../src/schema.js';

const joints = [
  {id: 'root', parent: null, x: 0, y: 0, rotation: 0, min: -180, max: 180, length: 0},
  {id: 'arm', parent: 'root', x: 10, y: 0, rotation: 0, min: -90, max: 90, length: 0},
  {id: 'hand', parent: 'arm', x: 20, y: 0, rotation: 0, min: -90, max: 90, length: 0,
    drivers: [{channel: 'sleeve.bend', stops: [[0, 0, 0], [.5, 0, -10], [1, 6, -10]]}, {channel: 'tuck.bend', stops: [[0, 0, 0], [1, -4, 2]]}]},
  {id: 'sleeve', parent: 'root', x: 0, y: 0, rotation: 0, min: -180, max: 180, length: 0},
  {id: 'tuck', parent: 'root', x: 0, y: 0, rotation: 0, min: -180, max: 180, length: 0},
];

test('driven joint offsets follow piecewise-linear stops, add across drivers and hold past the ends', () => {
  const hand = joints[2];
  assert.deepEqual(drivenOffset(hand, {}), [0, 0]);
  assert.deepEqual(drivenOffset(hand, {'sleeve.bend': .25}), [0, -5]);
  assert.deepEqual(drivenOffset(hand, {'sleeve.bend': .75}), [3, -10]);
  assert.deepEqual(drivenOffset(hand, {'sleeve.bend': 1.5, 'tuck.bend': .5}), [4, -9]);
  assert.deepEqual(drivenOffset(hand, {'sleeve.bend': -1}), [0, 0]);
});

test('both kinematics place a driven joint in its parent space, so it rotates with the parent', () => {
  const pack = {spatial: true, joints};
  const pose = {'sleeve.bend': .5, 'arm.rotation': 90};
  const flat = forwardKinematics(joints, pose).hand, spatial = spatialKinematics(pack, pose).hand;
  // Offset (20, -10) in the arm's frame, rotated 90 degrees about (10, 0).
  for (const world of [flat, spatial]) { assert.ok(Math.abs(world.x - 20) < 1e-9, `x ${world.x}`); assert.ok(Math.abs(world.y - 20) < 1e-9, `y ${world.y}`); }
  // The hand's own rotation pivots at the driven position.
  const turned = spatialKinematics(pack, {...pose, 'hand.rotation': 30}).hand;
  assert.ok(Math.abs(turned.x - spatial.x) < 1e-9 && Math.abs(turned.y - spatial.y) < 1e-9);
});

test('driver data is validated as editable rig data', () => {
  const doc = {schemaVersion: 1, kind: 'scene', id: 'drivers', name: 'Drivers', revision: 0, bounds: {width: 100, height: 100}, requiredFeatures: ['rigs', 'paths', 'instances', 'spatial-rig'],
    packs: {p: {spatial: true, joints: structuredClone(joints), parts: [{id: 'palm', joint: 'hand', d: 'M0 0L4 0L4 4Z', fill: '#000'}], inputs: {}, clips: {idle: {duration: 1, loop: true, tracks: {'sleeve.bend': [[0, 0], [1, 1]]}}}, states: {idle: {clip: 'idle', transitions: []}}, initial: 'idle'}},
    actors: [{id: 'a', name: 'a', pack: 'p', transform: {x: 0, y: 0, rotation: 0, scale: 1}}]};
  assert.deepEqual(validateDocument(doc).errors, []);
  for (const drivers of [[{channel: 'missing.bend', stops: [[0, 0, 0], [1, 1, 1]]}], [{channel: 'sleeve.bend', stops: [[0, 0, 0]]}], [{channel: 'sleeve.bend', stops: [[.5, 0, 0], [.5, 1, 1]]}], [{channel: 'sleeve.bend', stops: [[0, 0, 0], [1, 1e9, 1]]}], [{channel: 'sleeve.bend', stops: [[0, 0, 0], [1, 1, 1]], extra: 1}], 'drivers']) {
    const bad = structuredClone(doc); bad.packs.p.joints[2].drivers = drivers;
    assert.ok(validateDocument(bad).errors.some(e => e.path === 'packs.p.joints.hand.drivers'), JSON.stringify(drivers));
  }
  const rooted = structuredClone(doc); rooted.packs.p.joints[0].drivers = [{channel: 'sleeve.bend', stops: [[0, 0, 0], [1, 1, 1]]}];
  assert.ok(validateDocument(rooted).errors.some(e => e.path === 'packs.p.joints.root.drivers'));
});
