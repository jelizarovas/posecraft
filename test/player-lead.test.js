import test from 'node:test';
import assert from 'node:assert/strict';
import {MapController} from '../src/map-runtime.js';
import {continuousSegmentClear} from '../src/map-collision.js';
import {createTownMap} from '../examples/town-map.js';
import {prepareFounding} from '../examples/settlement-life.js';
import {createPlayerLead} from '../examples/player-lead.js';

function fixture(context, founding = false, mounted = false) {
  const map = createTownMap();
  if (founding) prepareFounding(map);
  if (mounted) map.actors.push({...map.actors[0], id:'hero-horse'});
  const controller = new MapController(map, {execution:'main'});
  if (mounted) {
    controller.setActorIndoors('hero-horse', true);
    controller.setActorPace('hero', {walk:4.8, run:11.52});
  }
  controller.setTraffic({actorRadius:.4});
  const items = [], messages = [], view = {controller, invalidate() {}};
  const create = saved => createPlayerLead(view, map, items, {saved, announce: text => messages.push(text)});
  const hero = controller.actors.get('hero'), sheep = controller.actors.get('sheep-1');
  Object.assign(hero, {x:68.125, y:78.25});
  Object.assign(sheep, {x:68.125, y:80});
  const lead = create();
  context.after(() => { lead.dispose(); controller.dispose(); });
  return {controller, hero, sheep, lead, items, messages, create};
}

for (const founding of [false, true]) {
  test((founding ? 'founding' : 'regular') + ': a delayed cow follows a saved bend through the gate', context => {
    const {controller, hero, sheep, lead, items, create} = fixture(context, founding, true);
    if (!founding) controller.setActorIndoors('npc-herder', true);
    controller.setActorIndoors(sheep.id, true);
    const cow = controller.actors.get('cow-1');
    Object.assign(cow, {x:sheep.x, y:sheep.y});
    const obstacles = [[0,-1],[1,0],[0,1],[-1,0]].map(([dx,dy]) => ({x:cow.x+dx,y:cow.y+dy,radius:1}));
    controller.setTraffic({actorRadius:.4, obstacles});
    assert.ok(lead.attach(cow.id));
    controller.steer(hero.id, {x:0,y:-1});
    for (let step = 0; step < 32; step++) {
      if (step === 4) controller.steer(hero.id, {x:1,y:0});
      if (step === 13) controller.steer(hero.id, null);
      lead.tick(.1);
      controller.advance(.1);
    }
    assert.equal(cow.y, 80);
    assert.ok(hero.x > 71 && hero.y < 77.3);
    const clear = (from,to) => continuousSegmentClear(controller.index,from,to,controller.map.navigation.radius);
    assert.ok(!clear(cow, hero));
    const saved = JSON.parse(JSON.stringify(lead.snapshot()));
    assert.ok(saved.bends.length && saved.bends.length <= 16);
    assert.ok(saved.stalled > 2);
    lead.dispose();
    assert.equal(create({...saved,bends:[{x:69.5,y:77.5}]}).id, null);
    const restored = create(saved);
    context.after(() => restored.dispose());
    assert.deepEqual(restored.snapshot(), saved);
    restored.tick(0);
    restored.tick(NaN);
    assert.deepEqual(restored.snapshot(), saved);
    const [rope] = items;
    assert.equal(rope.hidden, false);
    let segments = 0;
    rope.draw({save(){},restore(){},beginPath(){},moveTo(){},stroke(){},quadraticCurveTo(cx,cy,x,y){
      assert.ok(x >= rope.bounds.x && x <= rope.bounds.x + rope.bounds.width);
      assert.ok(y >= rope.bounds.y && y <= rope.bounds.y + rope.bounds.height);
      segments++;
    }});
    assert.equal(segments, saved.bends.length + 1);
    controller.setTraffic({actorRadius:.4});
    for (let step = 0; step < 60; step++) {
      const previous = {x:cow.x,y:cow.y};
      restored.tick(.1);
      assert.equal(restored.id, cow.id);
      assert.equal(rope.hidden, false);
      controller.advance(.1);
      assert.ok(clear(previous,cow));
      assert.ok(Math.hypot(cow.x-previous.x,cow.y-previous.y) <= .521);
    }
    assert.ok(cow.y < 77.5 && Math.hypot(hero.x-cow.x,hero.y-cow.y) < 1.5);
    assert.deepEqual(restored.snapshot(), {id:cow.id});
    assert.equal(cow.walking, false);
  });

  test((founding ? 'founding' : 'regular') + ': walk through the pasture gate, settle and release', context => {
    const {controller, hero, sheep, lead, items} = fixture(context, founding);
    if (!founding) controller.setActorIndoors('npc-herder', true);
    assert.equal(lead.attach(sheep.id), true);
    assert.equal(lead.attach(sheep.id), true);
    assert.equal(items.length, 1);
    const [rope] = items;
    assert.equal(rope.overlay, true);
    assert.equal(rope.hidden, false);
    const start = {...rope.bounds};
    controller.steer(hero.id, {x:0, y:-1});
    for (let frame = 0; frame < 60; frame++) {
      if (frame === 21) controller.steer(hero.id, null);
      if (frame % 2 === 0) lead.tick(.1);
      controller.advance(.05);
    }
    assert.equal(lead.id, sheep.id);
    assert.ok(sheep.y < 77 && sheep.y - hero.y >= .8 && sheep.y - hero.y < 1.5);
    assert.equal(sheep.walking, false);
    assert.equal(rope.hidden, false);
    assert.notDeepEqual(rope.bounds, start);
    let strokes = 0;
    rope.draw({save(){}, restore(){}, beginPath(){}, moveTo(){}, stroke(){strokes++;},
      quadraticCurveTo(...points){assert.ok(points.every(Number.isFinite));}});
    assert.equal(strokes, 2);
    assert.equal(lead.release(), true);
    assert.equal(sheep.pace, null);
    assert.deepEqual(items, []);
  });

  test((founding ? 'founding' : 'regular') + ': solid fence blocks attachment and breaks a lead', context => {
    const {hero, sheep, lead, items} = fixture(context, founding);
    hero.x = sheep.x = 69.5;
    hero.y = 76.75;
    sheep.y = 78.5;
    assert.equal(lead.attach(sheep.id), false);
    hero.y = 79.75;
    assert.equal(lead.attach(sheep.id), true);
    hero.y = 76.75;
    assert.equal(items[0].hidden, true);
    lead.tick(.1);
    assert.equal(lead.id, null);
    assert.equal(sheep.y, 78.5);
  });
}

test('restore validates live positions and availability, dispose stops only owned motion', async context => {
  const {controller, hero, sheep, lead, items, create, messages} = fixture(context);
  assert.equal(lead.attach('hero'), false);
  assert.equal(lead.attach('cow-1'), false);
  assert.equal(lead.attach(sheep.id), true);
  lead.tick(.1);
  const saved = lead.snapshot();
  lead.dispose();
  assert.equal(controller.isMoving, false);
  assert.equal(lead.attach(sheep.id), false);
  hero.y = 77;
  const restored = create(saved);
  assert.equal(restored.id, sheep.id);
  restored.tick(.1);
  await Promise.resolve();
  assert.equal(items.length, 1);
  hero.y = 74;
  restored.tick(.1);
  assert.equal(restored.snapshot(), null);
  assert.equal(controller.isMoving, false);
  assert.equal(create(saved).id, null);
  hero.y = 78.25;
  controller.setActorIndoors(sheep.id, true);
  assert.equal(create(saved).id, null);
  assert.equal(create({id:'missing'}).id, null);
  assert.equal(messages.length, 3);
});

test('a cow keeps up with a mounted walk through the gate', context => {
  const {controller, hero, sheep, lead} = fixture(context, true, true);
  const cow = controller.actors.get('cow-1');
  controller.setActorIndoors(sheep.id, true);
  Object.assign(cow, {x:sheep.x, y:sheep.y});
  assert.ok(lead.attach(cow.id));
  controller.steer(hero.id, {x:0, y:-1});
  for (let step = 0; step < 21; step++) {
    lead.tick(.1);
    controller.advance(.1);
  }
  assert.equal(lead.id, cow.id);
  assert.ok(cow.y < 77 && cow.y - hero.y < 3);
});

test('replacing a lead command preserves the new movement', async context => {
  const {controller, sheep, lead, items} = fixture(context);
  assert.ok(lead.attach(sheep.id));
  lead.tick(.1);
  controller.cancel(sheep.id);
  const replacement = controller.steer(sheep.id, {x:1, y:0});
  await Promise.resolve();
  assert.equal(lead.id, null);
  assert.equal(items.length, 0);
  assert.equal(controller.active.get(sheep.id).promise, replacement);
});

test('traffic detours survive save and restore; player traversal interrupts immediately', context => {
  const {controller, hero, sheep, lead, create} = fixture(context);
  controller.setTraffic({actorRadius:.4, obstacles:[{x:sheep.x, y:79.15, radius:.45}]});
  assert.ok(lead.attach(sheep.id));
  for (let step = 0; step < 6; step++) {
    lead.tick(.1);
    controller.advance(.1);
  }
  const saved = lead.snapshot();
  assert.equal(saved.recovering, true);
  assert.ok(saved.bends.length);
  lead.dispose();
  const restored = create(saved);
  context.after(() => restored.dispose());
  for (let step = 0; step < 25; step++) {
    restored.tick(.1);
    controller.advance(.1);
  }
  assert.ok(sheep.y < 79);
  assert.equal(restored.id, sheep.id);
  hero.jumping = true;
  restored.tick(.1);
  assert.equal(restored.id, null);
});

test('an enclosed animal times out only after sustained active simulation', context => {
  const {controller, sheep, lead, messages} = fixture(context);
  const obstacles = [[0,-1],[1,0],[0,1],[-1,0]].map(([dx,dy]) => ({x:sheep.x+dx,y:sheep.y+dy,radius:1}));
  controller.setTraffic({actorRadius:.4, obstacles});
  assert.ok(lead.attach(sheep.id));
  for (let step = 0; step < 84; step++) {
    lead.tick(.1);
    controller.advance(.1);
    if (step < 80) assert.equal(lead.id, sheep.id);
  }
  assert.equal(lead.id, null);
  assert.equal(messages.length, 1);
  assert.equal(sheep.pace, null);
});
