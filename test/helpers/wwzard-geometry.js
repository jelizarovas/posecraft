// Rendered-geometry probes for the seated Wwwzard: where the near sleeve,
// lit forearm, hands and far cuff actually draw in pack space for a pose,
// including every morph frame and layer and the joint chain. Attachment is
// measured on the drawn contours, not on channel values, so a new sleeve or
// hand channel cannot hide a detachment from these checks.
import {morphPath, spatialKinematics, spatialChannels} from '../../src/spatial.js';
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
    const lit = shape('left-forearm-lit'), sleeve = shape('left-sleeve');
    result.lit = pointToShape(mid(lit[0][1], lit[0][2]), hand);
    result.litSleeve = Math.max(...lit[0].map(corner => pointToShape(corner, sleeve)));
  }
  return result;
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
