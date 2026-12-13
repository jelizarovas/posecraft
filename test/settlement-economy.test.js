import test from 'node:test';
import assert from 'node:assert/strict';
import {createSettlementEconomy} from '../examples/settlement-economy.js';

function work(economy, reverse = false) {
  const jobs = economy.status().roles.map((role, index) => economy.nextJob(index + 1)).filter(Boolean);
  if (reverse) jobs.reverse();
  return jobs.filter(economy.complete);
}

test('one worker per family can grow from any depleted settlement with daily upkeep', () => {
  for (const reverse of [false, true]) {
    for (let families = 1; families < 16; families++) {
      const economy = createSettlementEconomy({families});
      assert.equal(economy.advanceDay().hungry, families);
      for (let round = 0; round < 180 && economy.status().families < 16; round++) {
        work(economy, reverse);
        economy.advanceDay();
      }
      assert.equal(economy.status().families, 16, `start ${families}, reverse ${reverse}`);
      assert.equal(economy.status().hungry, 0);
    }
  }
});

test('founder can supply all chains and build each home in order without free inventory', () => {
  const economy = createSettlementEconomy();
  assert.equal(economy.status().families, 1);
  const visited = new Set();
  for (let round = 0; round < 200 && economy.status().families < 16; round++) {
    const before = economy.status();
    const job = economy.nextJob(1);
    visited.add(job.site);
    assert.ok(economy.complete(job));
    const after = economy.status();
    if (job.site === 'home') {
      assert.equal(job.targetFamily, before.families + 1);
      assert.equal(after.families, job.targetFamily);
      assert.ok(after.defence >= after.families);
      assert.ok(after.stock.wood < before.stock.wood && after.stock.stone < before.stock.stone);
    } else assert.equal(after.families, before.families);
    if (job.site === 'gear') {
      assert.equal(after.stock.iron, before.stock.iron - 2);
      assert.equal(after.stock.cloth, before.stock.cloth - 1);
    }
  }
  assert.equal(economy.status().families, 16);
  assert.deepEqual(visited, new Set([...Object.keys(economy.status().stock), 'home', 'defence']));
});

test('jobs reject invalid workers, forgery, replay and stock sold during work', () => {
  const economy = createSettlementEconomy({families: 1, defence: 2, stock: {wood: 4, stone: 3, berries: 4}});
  for (const index of [0, 2, 1.5, '1', NaN]) assert.equal(economy.nextJob(index), null);
  const job = economy.nextJob(1);
  assert.equal(economy.complete({...job, targetFamily: 16}), false);
  assert.deepEqual(economy.nextJob(1), job);
  assert.equal(economy.trade('wood', 4), 4);
  assert.equal(economy.complete(job), false);
  assert.equal(economy.status().stock.stone, 3);
  const replacement = economy.nextJob(1);
  assert.equal(replacement.site, 'wood');
  assert.ok(economy.complete(replacement));
  assert.equal(economy.complete(replacement), false);
  assert.equal(economy.complete(job), false);
  assert.ok(economy.complete(economy.nextJob(1)));
});

test('trade, upkeep and JSON saves preserve bounded independent state', () => {
  const economy = createSettlementEconomy({families: 16, day: 6, defence: 16, stock: {berries: 20, gear: 3}});
  const before = economy.snapshot();
  for (const amount of [0, -1, 4, 0.5, Infinity, '1']) assert.equal(economy.trade('gear', amount), 0);
  for (const kind of ['gold', '__proto__', 'constructor', 'home']) assert.equal(economy.trade(kind), 0);
  assert.deepEqual(economy.snapshot(), before);
  assert.equal(economy.trade('gear', 2), 24);
  assert.equal(economy.advanceDay().food, 4);
  assert.equal(economy.status().defence, 15);
  assert.equal(economy.nextJob(16).site, 'wood');
  const restored = createSettlementEconomy(JSON.parse(JSON.stringify(economy.snapshot())));
  assert.deepEqual(restored.snapshot(), economy.snapshot());
  assert.equal(restored.status().gold, 24);
  const detached = restored.snapshot();
  detached.stock.gear = 90;
  assert.equal(restored.status().stock.gear, 1);
  for (let round = 0; round < 300; round++) work(restored);
  assert.equal(restored.status().defence, 16);
  assert.deepEqual(work(restored), []);
  assert.ok(Object.values(restored.status().stock).every(amount => amount >= 0 && amount <= 128));
  assert.equal(economy.status().defence, 15);
});
