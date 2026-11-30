import test from 'node:test';
import assert from 'node:assert/strict';
import {AnimationController, drivenOffset, forwardKinematics, jointOffset} from '../src/index.js';
import {solveContact} from '../src/contacts.js';
import {PoseBindings} from '../src/pose-bindings.js';
import {jointMatrices, reparentJoint} from '../src/vector-authoring.js';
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

test('a driver channel missing from the pose reads its rest value', () => {
  const arm = {id: 'arm', parent: 'root', x: 0, y: 0, rotation: 30, min: -90, max: 90, length: 10};
  const hand = {id: 'hand', parent: 'arm', x: 10, y: 0, rotation: 0, min: -90, max: 90, length: 0,
    drivers: [{channel: 'arm.rotation', stops: [[0, 0, 0], [60, 6, 0]]}, {channel: 'fade.opacity', stops: [[0, 0, 0], [1, 0, 4]]}]};
  // Rest rotation 30 -> x 3; missing opacity reads 1 -> y 4.
  assert.deepEqual(drivenOffset(hand, {}, [arm, hand]), [3, 4]);
  assert.deepEqual(drivenOffset(hand, {'arm.rotation': 60, 'fade.opacity': 0}, [arm, hand]), [6, 0]);
  // Without the joint list a rotation channel falls back to 0.
  assert.deepEqual(drivenOffset(hand, {}), [0, 4]);
  // forwardKinematics passes its joints, so an unposed rotation driver sits at rest.
  const root = {id: 'root', parent: null, x: 0, y: 0, rotation: 0, min: -180, max: 180, length: 0};
  const world = forwardKinematics([root, arm, hand], {});
  const r = 30 * Math.PI / 180;
  assert.ok(Math.abs(world.hand.x - (13 * Math.cos(r) - 4 * Math.sin(r))) < 1e-9 && Math.abs(world.hand.y - (13 * Math.sin(r) + 4 * Math.cos(r))) < 1e-9);
  assert.deepEqual(jointOffset(hand, {'hand.x': 1, 'arm.rotation': 0, 'fade.opacity': 0}), [11, 0]);
});

test('direct AnimationController definitions validate their drivers', () => {
  const definition = drivers => ({joints: [joints[0], joints[1], {...joints[2], drivers}, joints[3], joints[4]]});
  assert.doesNotThrow(() => new AnimationController(definition(joints[2].drivers)));
  for (const drivers of [{}, [{channel: 'missing.bend', stops: [[0, 0, 0], [1, 1, 1]]}], [{channel: 'sleeve.bend', stops: [[0, 0, 0]]}], [{channel: 'sleeve.bend', stops: [[1, 0, 0], [0, 1, 1]]}], [{channel: 'sleeve.bend', stops: [[0, 0, 0], [1, NaN, 1]]}], [{channel: 'sleeve.bend', stops: [[0, 0], [1, 1]]}]])
    assert.throws(() => new AnimationController(definition(drivers)), /Invalid drivers: hand/, JSON.stringify(drivers));
  assert.throws(() => new AnimationController({joints: [{...joints[0], drivers: [{channel: 'sleeve.bend', stops: [[0, 0, 0], [1, 1, 1]]}]}]}), /Invalid drivers: root/);
});

// A shoulder/elbow/wrist chain whose wrist is pushed 10 units by a driver.
const chain = [
  {id: 'root', parent: null, x: 0, y: 0, rotation: 0, min: -180, max: 180, length: 0},
  {id: 'upper', parent: 'root', x: 0, y: 0, rotation: 0, min: -170, max: 170, length: 20},
  {id: 'lower', parent: 'upper', x: 20, y: 0, rotation: 0, min: -170, max: 170, length: 20},
  {id: 'wrist', parent: 'lower', x: 20, y: 0, rotation: 0, min: -90, max: 90, length: 0, drivers: [{channel: 'tuck.bend', stops: [[0, 0, 0], [1, -6, 8]]}]},
  {id: 'tuck', parent: 'root', x: 0, y: 0, rotation: 0, min: -180, max: 180, length: 0},
];

test('contacts solve a driven end joint onto its target', () => {
  const pack = {spatial: true, joints: chain};
  for (const target of [{x: 20, y: 25}, {x: 10, y: -28}]) {
    const result = solveContact(pack, {'tuck.bend': 1}, {upper: 'upper', lower: 'lower', end: 'wrist'}, target);
    assert.ok(result.error < .05, `error ${result.error} for ${JSON.stringify(target)}`);
    const world = spatialKinematics(pack, result.pose).wrist;
    assert.ok(Math.hypot(world.x - target.x, world.y - target.y) < .05);
  }
});

test('pose bindings place a driven joint at its world target', () => {
  const doc = {actors: [{id: 'a', pack: 'p'}], packs: {p: {joints: chain, clips: {}}}, poseBindings: [{actor: 'a', joint: 'wrist', space: 'world', x: {variable: 'x'}, y: {variable: 'y'}}]};
  const bindings = new PoseBindings(doc), pose = {'tuck.bend': 1, 'upper.rotation': 30, 'lower.rotation': 20};
  const frame = bindings.apply({actors: [{id: 'a', clip: 'idle', pose}]}, {x: 30, y: 30});
  const world = forwardKinematics(chain, frame.actors[0].pose).wrist;
  assert.ok(Math.hypot(world.x - 30, world.y - 30) < 1e-9, `${world.x}, ${world.y}`);
});

test('reparenting a driven joint rotates its stops into the new parent; a root joint drops them', () => {
  const pack = {joints: [
    {id: 'root', parent: null, x: 0, y: 0, rotation: 0, min: -180, max: 180, length: 0},
    {id: 'arm', parent: 'root', x: 10, y: 0, rotation: 90, min: -180, max: 180, length: 10},
    {id: 'hand', parent: 'arm', x: 10, y: 0, rotation: 0, min: -90, max: 90, length: 0, drivers: [{channel: 'sleeve.bend', stops: [[0, 2, 0], [1, 2, 6]]}]},
    {id: 'sleeve', parent: 'root', x: 0, y: 0, rotation: 0, min: -180, max: 180, length: 0},
  ], parts: []};
  // Rest matrices include the driven offset at rest (2, 0 in the arm's frame).
  const before = jointMatrices(pack).hand;
  assert.ok(Math.abs(before[4] - 10) < 1e-9 && Math.abs(before[5] - 12) < 1e-9, before.join());
  const moved = reparentJoint(pack, 'hand', 'root'), hand = moved.joints.find(j => j.id === 'hand');
  // The arm turned 90 degrees, so (x, y) offsets become (-y, x) under root.
  assert.deepEqual(hand.drivers[0].stops.map(s => s.map(v => +v.toFixed(9) || 0)), [[0, 0, 2], [1, -6, 2]]);
  const after = jointMatrices(moved).hand;
  assert.ok(Math.abs(after[4] - before[4]) < 1e-9 && Math.abs(after[5] - before[5]) < 1e-9, 'rest position kept');
  // Posed, the hand still follows the same channel to the same place.
  const posed = p => forwardKinematics(p.joints, {'sleeve.bend': 1, 'arm.rotation': 90}).hand;
  assert.ok(Math.abs(posed(moved).x - posed(pack).x) < 1e-9 && Math.abs(posed(moved).y - posed(pack).y) < 1e-9);
  // A joint moved to the root cannot be driven; its rest placement is kept.
  const rooted = reparentJoint(pack, 'hand', null), top = rooted.joints.find(j => j.id === 'hand');
  assert.equal(top.drivers, undefined);
  const restAtRoot = jointMatrices(rooted).hand;
  assert.ok(Math.abs(restAtRoot[4] - before[4]) < 1e-9 && Math.abs(restAtRoot[5] - before[5]) < 1e-9);
});
