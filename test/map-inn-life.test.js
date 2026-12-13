import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {startInn} from '../examples/inn-life.js';
import {createTownMap} from '../examples/town-map.js';
import {mapPropOccludesActor} from '../src/map-depth.js';

test('inn artwork and module stay inside the incremental budgets', () => {
  const image = readFileSync(new URL('../examples/inn/revel.webp', import.meta.url));
  const script = readFileSync(new URL('../examples/inn-life.js', import.meta.url));
  assert.ok(image.length + script.length < 100000);
  assert.equal(image.toString('ascii', 12, 16), 'VP8X');
  const width = image.readUIntLE(24, 3) + 1, height = image.readUIntLE(27, 3) + 1;
  assert.deepEqual([width, height], [512, 480]);
  assert.ok(width * height * 4 < 1000000);
});

test('unrelated maps need neither artwork nor browser globals', () => {
  const items = [];
  startInn({}, {props: []}, items).dispose();
  assert.deepEqual(items, []);
});

test('band and dancers share a beat and stop scheduling on reduced motion or disposal', async context => {
  const map = createTownMap();
  const inn = map.props.find(prop => prop.id === 'town-inn');
  const original = {id: 'other'};
  const items = [original];
  let reduced = false, invalidations = 0;
  const view = {preferences: () => ({reducedMotion: reduced}), invalidate: () => invalidations++};
  const originalImage = globalThis.Image;
  globalThis.Image = class { async decode() {} };
  context.after(() => {
    if (originalImage) globalThis.Image = originalImage;
    else delete globalThis.Image;
  });
  context.mock.timers.enable({apis: ['setTimeout']});
  const clock = context.mock.method(performance, 'now', () => 0);
  const life = startInn(view, map, items);
  await Promise.resolve();
  assert.equal(invalidations, 1);
  assert.equal(items.length, 5);
  const sources = [];
  const canvas = {save() {}, restore() {}, translate() {}, scale() {},
    drawImage(image, left, top) { if (top < 352) sources.push(left); }};
  for (const item of items.slice(1)) assert.equal(mapPropOccludesActor(inn, item, map), false);
  for (let frame = 0; frame < 8; frame++) {
    clock.mock.mockImplementation(() => frame * 100);
    for (const item of items.slice(1)) item.draw(canvas);
    assert.deepEqual(sources.splice(0), [frame * 64, frame * 64, frame * 64, (frame + 4) % 8 * 64]);
    context.mock.timers.tick(100);
    assert.equal(invalidations, frame + 2);
  }
  reduced = true;
  for (const item of items.slice(1)) item.draw(canvas);
  assert.deepEqual(sources, [0, 0, 0, 256]);
  context.mock.timers.tick(500);
  assert.equal(invalidations, 9);
  reduced = false;
  items[2].draw(canvas);
  life.dispose();
  life.dispose();
  context.mock.timers.tick(500);
  assert.equal(invalidations, 10);
  assert.deepEqual(items, [original]);
});
