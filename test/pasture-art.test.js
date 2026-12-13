import assert from 'node:assert/strict';
import test from 'node:test';
import {addPastureArt} from '../examples/pasture-art.js';
import {createTownMap} from '../examples/town-map.js';
import {MapIndex, approachTiles} from '../src/map.js';

const map = createTownMap();

function paint(item) {
  const calls = [];
  const context = new Proxy({canvas: {width: 640, height: 480}}, {
    get(target, name) {
      return target[name] ?? ((...args) => {
        calls.push([name, ...args]);
        return {addColorStop() {}};
      });
    }
  });
  item.draw(context, item.bounds);
  assert.deepEqual(calls[0], ['save']);
  assert.deepEqual(calls.at(-1), ['restore']);
  return JSON.stringify(calls);
}

test('stock care overlays follow each independent supply at every level', () => {
  const items = [], stock = {water: 0, feed: 0, eggs: 0};
  addPastureArt(map, items, () => stock);
  assert.equal(new Set(items.map(item => item.id)).size, 5);
  for (const item of items) {
    const resource = item.id.endsWith('water') ? 'water' : item.id.endsWith('hay') ? 'feed' : 'eggs';
    const draws = new Set();
    for (let level = 0; level <= 12; level++) {
      stock[resource] = level;
      draws.add(paint(item));
    }
    assert.equal(draws.size, 13, item.id);
    stock[resource] = 0;
  }
});

test('stock chore approaches are open and adjacent to their artwork', () => {
  const index = new MapIndex(map), items = [];
  addPastureArt(map, items, () => assert.fail());
  for (const item of items) {
    const prop = index.prop(item.id.slice('pasture-'.length));
    const approaches = approachTiles(map, index, prop);
    assert.ok(approaches.some(point => Math.hypot(point.x - item.x, point.y - item.y) < 1.2));
  }
});

test('decorations skip pointer and keyboard picking and dispose only their own items', () => {
  const items = [];
  addPastureArt({props: []}, items, () => assert.fail())();
  assert.equal(items.length, 0);
  const dispose = addPastureArt(map, items, () => assert.fail());
  for (const item of items) {
    assert.equal(item.overlay, true);
    item.draw({canvas: {width: 1, height: 1}}, item.bounds);
    item.select('walk');
  }
  const stale = items[0], other = {id: stale.id};
  items.unshift(other);
  dispose();
  dispose();
  stale.draw({}, stale.bounds);
  assert.deepEqual(items, [other]);
});
