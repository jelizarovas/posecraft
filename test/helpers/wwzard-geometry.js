// Rendered-geometry probes for the seated Wwwzard: where the near sleeve,
// lit forearm, hands and far cuff actually draw in pack space for a pose,
// including every morph frame and layer and the joint chain. Attachment is
// measured on the drawn contours, not on channel values, so a new sleeve or
// hand channel cannot hide a detachment from these checks.
import {morphPath, spatialKinematics, spatialChannels, spatialParts} from '../../src/spatial.js';
import {apply} from '../../src/joint-matrix.js';

const numbers = /[-+]?(?:\d*\.\d+|\d+\.?\d*)(?:[eE][-+]?\d+)?/g;
const values = d => d.match(numbers).map(Number);

// Flatten a path made of absolute M/L/Q/C/Z commands into subpath polygons.
function polygons(d) {
  const out = [];
  let current = null, last = null;
  for (const [, command, args] of d.matchAll(/([MLQCZ])([^MLQCZ]*)/g)) {
    const n = (args.match(numbers) || []).map(Number);
    if (command === 'M') { current = [[n[0], n[1]]]; out.push(current); last = [n[0], n[1]]; continue; }
    if (command === 'Z') continue;
    if (command === 'L') { current.push([n[0], n[1]]); last = [n[0], n[1]]; continue; }
    const steps = 6;
    for (let i = 1; i <= steps; i++) {
      const t = i / steps, u = 1 - t;
      const point = command === 'Q'
        ? [u * u * last[0] + 2 * u * t * n[0] + t * t * n[2], u * u * last[1] + 2 * u * t * n[1] + t * t * n[3]]
        : [u * u * u * last[0] + 3 * u * u * t * n[0] + 3 * u * t * t * n[2] + t * t * t * n[4], u * u * u * last[1] + 3 * u * u * t * n[1] + 3 * u * t * t * n[3] + t * t * t * n[5]];
      current.push(point);
    }
    last = command === 'Q' ? [n[2], n[3]] : [n[4], n[5]];
  }
  return out;
}
const inside = ([x, y], polygon) => {
  let hit = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const [xi, yi] = polygon[i], [xj, yj] = polygon[j];
    if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) hit = !hit;
  }
  return hit;
};
const segmentDistance = ([px, py], [ax, ay], [bx, by]) => {
  const dx = bx - ax, dy = by - ay, length = dx * dx + dy * dy;
  const t = length ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / length)) : 0;
  return Math.hypot(px - ax - t * dx, py - ay - t * dy);
};
/** Distance from a point to a filled shape (0 inside). */
export function pointToShape(point, shape) {
  if (shape.some(polygon => inside(point, polygon))) return 0;
  let best = Infinity;
  for (const polygon of shape) for (let i = 0; i < polygon.length; i++) best = Math.min(best, segmentDistance(point, polygon[i], polygon[(i + 1) % polygon.length]));
  return best;
}
/** Distance between two filled shapes (0 when they overlap). */
export function shapeGap(a, b) {
  let best = Infinity;
  for (const polygon of a) for (const point of polygon) best = Math.min(best, pointToShape(point, b));
  for (const polygon of b) for (const point of polygon) best = Math.min(best, pointToShape(point, a));
  return best;
}

/** The drawn contour of `id` in pack space for `pose`. */
export function drawnShape(pack, pose, id, world = spatialKinematics(pack, pose)) {
  const part = pack.parts.find(item => item.id === id);
  const d = part.spatial?.morph ? morphPath(part, pose[part.spatial.morph.channel], pose) : part.d;
  const offset = part.transform ? values(part.transform) : [0, 0], joint = world[part.joint];
  return polygons(d).map(polygon => polygon.map(([x, y]) => { const p = apply(joint.m, x + offset[0], y + offset[1], 0); return [joint.x + p.x, joint.y + p.y]; }));
}
const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
// A contour point of `id` (pair index) in pack space.
function contourPoint(pack, pose, world, id, index) {
  const part = pack.parts.find(item => item.id === id), n = values(morphPath(part, pose[part.spatial.morph.channel], pose));
  const offset = values(part.transform), joint = world[part.joint], p = apply(joint.m, n[index * 2] + offset[0], n[index * 2 + 1] + offset[1], 0);
  return [joint.x + p.x, joint.y + p.y];
}
/** Near-arm and far-arm attachment for one pose, in pack units: how far the
 * drawn wrist edge of each sleeve lies outside its drawn hand, and for the
 * lit forearm facet, its wrist end and how far its corners leave the sleeve. */
export function armGaps(pack, pose) {
  const world = spatialKinematics(pack, pose), shape = id => drawnShape(pack, pose, id, world);
  const hand = shape('left-hand'), point = (id, index) => contourPoint(pack, pose, world, id, index);
  // Near sleeve: its wrist edge is the 8th and 9th points (see wwzard-cast.js);
  // far cuff: its distal edge is the 3rd and 4th points.
  const result = {
    near: pointToShape(mid(point('left-sleeve', 7), point('left-sleeve', 8)), hand),
    far: pointToShape(mid(point('right-cuff', 2), point('right-cuff', 3)), shape('right-hand')),
    lit: 0, litSleeve: 0,
  };
  if ((pose['waveNear.opacity'] ?? 1) >= .2 && pack.parts.some(p => p.id === 'left-forearm-lit')) {
    // The lit overlay carries the sleeve's contour: its wrist edge is the same
    // 8th and 9th points, and every drawn point must stay on the sleeve.
    // A facet clipped to the sleeve (spatial.mask) cannot draw outside it,
    // however its own contour blends; only an unclipped one is measured.
    const lit = shape('left-forearm-lit'), sleeve = shape('left-sleeve'), clipped = pack.parts.find(p => p.id === 'left-forearm-lit').spatial?.mask === 'left-sleeve';
    result.lit = pointToShape(mid(point('left-forearm-lit', 7), point('left-forearm-lit', 8)), hand);
    result.litSleeve = clipped ? 0 : Math.max(...lit.flat().map(corner => pointToShape(corner, sleeve)));
    Object.assign(result, litCoverage(pack, pose));
  }
  return result;
}

// The lit facet's contour in its joint's local space.
const localShape = (pack, pose, id) => {
  const part = pack.parts.find(item => item.id === id), offset = part.transform ? values(part.transform) : [0, 0];
  return polygons(morphPath(part, pose[part.spatial.morph.channel], pose)).map(polygon => polygon.map(([x, y]) => [x + offset[0], y + offset[1]]));
};
/** What the renderer leaves of the lit facet: `litUnder` counts sleeve
 * fragments the engine draws after it (each paints over the facet), and
 * `litHidden` is the share of the facet's own area that its mask and those
 * later fragments remove, sampled on the shared joint's local grid. */
export function litCoverage(pack, pose) {
  const order = spatialParts(pack, {pose}).fragmentOrder, at = order.indexOf('left-forearm-lit');
  const sleevePart = pack.parts.find(p => p.id === 'left-sleeve'), split = sleevePart.spatial?.depthSplit;
  const later = order.slice(at + 1).filter(id => id.startsWith('left-sleeve--'));
  const lit = localShape(pack, pose, 'left-forearm-lit'), sleeve = localShape(pack, pose, 'left-sleeve');
  const covers = ([x, y]) => later.some(id => {
    if (!split) return true;
    const v = split.axis === 'x' ? x : y, high = id.endsWith('--depth-high');
    return high ? v >= split.at - .15 : v <= split.at + .15;
  });
  const points = lit.flat(), xs = points.map(p => p[0]), ys = points.map(p => p[1]), step = 1;
  let area = 0, shown = 0;
  for (let x = Math.min(...xs); x <= Math.max(...xs); x += step) for (let y = Math.min(...ys); y <= Math.max(...ys); y += step) {
    if (!lit.some(polygon => inside([x, y], polygon))) continue;
    area++;
    if (sleeve.some(polygon => inside([x, y], polygon)) && !covers([x, y])) shown++;
  }
  return {litUnder: later.length, litHidden: area ? 1 - shown / area : 1};
}

/** Channels whose evaluated value exceeds its joint limit or unit range. */
export function clampedChannels(pack, pose, tolerance = 1e-6) {
  const out = [];
  for (const joint of pack.joints) {
    const value = pose[joint.id + '.rotation'];
    if (value !== undefined && (value > joint.max + tolerance || value < joint.min - tolerance)) out.push([joint.id + '.rotation', value]);
  }
  for (const [key, value] of Object.entries(pose)) {
    const range = spatialChannels[key.split('.').pop()];
    if (range && key.endsWith('.bend') && (value > range.max + tolerance || value < range.min - tolerance)) out.push([key, value]);
  }
  return out;
}

// Drawn wrist edge to hand origin, per arm, in pack space.
function wristRelation(pack, pose) {
  const world = spatialKinematics(pack, pose), point = (id, index) => contourPoint(pack, pose, world, id, index);
  const near = mid(point('left-sleeve', 7), point('left-sleeve', 8)), far = mid(point('right-cuff', 2), point('right-cuff', 3));
  return {near: [world.leftHand.x - near[0], world.leftHand.y - near[1]], far: [world.rightHand.x - far[0], world.rightHand.y - far[1]]};
}
/** How far each hand has slipped along or off its drawn sleeve, in pack units.
 * The wrist edge stays inside the hand under a 4-7 unit slip, so `armGaps`
 * alone cannot see one. Here the drawn wrist-edge-to-hand vector is compared
 * with the same vector when the hand carries no offsets of its own: the
 * relation the joint drivers author for every sleeve drawing. A counter-track
 * that cancels a driver, or a keyed offset that drags the hand along its
 * sleeve, shows up at full size. */
export function wristSlip(pack, pose) {
  const a = wristRelation(pack, pose), b = wristRelation(pack, {...pose, 'leftHand.x': 0, 'leftHand.y': 0, 'rightHand.x': 0, 'rightHand.y': 0});
  return {near: Math.hypot(a.near[0] - b.near[0], a.near[1] - b.near[1]), far: Math.hypot(a.far[0] - b.far[0], a.far[1] - b.far[1])};
}
/** The same drawn relation against the rest drawing's, after undoing the
 * parent rotation: how much an arm's sleeve morphs move its wrist edge
 * relative to the driven hand. */
export function wristDrift(pack, pose, rest) {
  const a = wristRelation(pack, pose), b = wristRelation(pack, rest), world = spatialKinematics(pack, pose), restWorld = spatialKinematics(pack, rest);
  const unrotate = (v, id) => { const m = world[id].m, r = restWorld[id].m, x = m[0] * v[0] + m[3] * v[1], y = m[1] * v[0] + m[4] * v[1]; return [r[0] * x + r[1] * y, r[3] * x + r[4] * y]; };
  const near = unrotate(a.near, 'leftArm'), far = unrotate(a.far, 'rightArm');
  return {near: Math.hypot(near[0] - b.near[0], near[1] - b.near[1]), far: Math.hypot(far[0] - b.far[0], far[1] - b.far[1])};
}

/** Share of the drawn near hand (palm and thumb) that the laptop lid, drawn
 * above the wizard, covers in `pose`: sampled on a 0.5-unit pack-space grid. */
export function lidOcclusion(pack, pose) {
  const world = spatialKinematics(pack, pose);
  const hand = ['left-hand', 'left-thumb'].flatMap(id => drawnShape(pack, pose, id, world));
  const lid = ['screen-lid-back', 'screen-lid-side', 'screen-lid-bottom'].flatMap(id => drawnShape(pack, pose, id, world));
  const points = hand.flat(), xs = points.map(p => p[0]), ys = points.map(p => p[1]), step = .5;
  let area = 0, hidden = 0;
  for (let x = Math.min(...xs); x <= Math.max(...xs); x += step) for (let y = Math.min(...ys); y <= Math.max(...ys); y += step) {
    if (!hand.some(polygon => inside([x, y], polygon))) continue;
    area++;
    if (lid.some(polygon => inside([x, y], polygon))) hidden++;
  }
  return area ? hidden / area : 0;
}
