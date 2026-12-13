import {continuousSegmentClear, trafficIndex} from '../src/map-collision.js';
import {MapNavigationJob} from '../src/map-navigation.js';
import {projectMap} from '../src/map.js';

const heights = new Map([['cow',21],['sheep',13],['chicken',6]]);
const reach = 2, limit = 4, maxTrail = 12, maxBends = 16, patience = 8;
const point = ({x,y}) => ({x,y});
const gap = (from, to) => Math.hypot(from.x - to.x, from.y - to.y);
const grounded = actor => actor && !actor.indoors && !actor.jumping && !actor.rolling &&
  !actor.traversalAction && !actor.swimming && !actor.swimDepth;

export function createPlayerLead(view, map, worldItems, {saved, announce = () => {}, isYoung = () => false} = {}) {
  const {controller} = view, scale = map.tileSize.width / 36;
  let id = null, command = null, previousPace, disposed = false, stalled = 0, last;
  const mounted = () => controller.actors.get('hero-horse')?.indoors;

  let bends = [], anchor, cooldown = 0, recovering = false;
  const clear = (from, to, index = controller.index) => continuousSegmentClear(index, from, to, map.navigation.radius);

  function connection(target, maxDistance, route = []) {
    const hero = controller.actors.get('hero'), animal = controller.actors.get(target);
    if (!grounded(hero) || !grounded(animal) || !heights.has(animal.npc?.species)) return null;
    let distance = 0, from = animal;
    for (const to of [...route, hero]) {
      if (!to || !Number.isFinite(to.x) || !Number.isFinite(to.y)) return null;
      distance += gap(from, to);
      if (distance > maxDistance || !clear(from, to)) return null;
      from = to;
    }
    return {hero, animal, distance, route};
  }

  function liveConnection() {
    if (!id) return null;
    return connection(id, maxTrail, bends) ?? (bends.length < maxBends && connection(id, maxTrail, [...bends, anchor]));
  }

  function shorten(animal, route, hero, index) {
    const result = [];
    let from = animal, cursor = 0;
    while (!clear(from, hero, index)) {
      let next = route.length - 1;
      while (next >= cursor && !clear(from, route[next], index)) next--;
      if (next < cursor || result.length >= maxBends) return null;
      from = route[next];
      result.push(from);
      cursor = next + 1;
    }
    return result;
  }

  let line, sag;
  const rope = {
    id: 'player-lead', overlay: true, bounds: {},
    get hidden() {
      const pair = liveConnection();
      if (!pair) return true;
      const {hero, animal, distance, route} = pair;
      const hand = projectMap(map, hero);
      const kind = animal.npc.species, size = isYoung(id, kind) ? .7 : 1;
      const offset = (kind === 'cow' ? .54 : kind === 'sheep' ? .3 : .08) * size;
      const facing = animal.facing ?? 0;
      const collar = {x: animal.x + Math.cos(facing) * offset, y: animal.y + Math.sin(facing) * offset, z: animal.z};
      const neck = projectMap(map, clear(animal, collar) && clear(collar, route[0] ?? hero) ? collar : animal);
      hand.x += Math.sign(neck.x - hand.x) * 4 * scale;
      const handHeight = (mounted() ? 22 : 13) * scale, neckHeight = heights.get(kind) * scale * size;
      hand.y -= handHeight;
      neck.y -= neckHeight;
      line = [neck];
      let traveled = 0, from = animal;
      for (const bend of route) {
        traveled += gap(from, bend);
        const projected = projectMap(map, bend);
        projected.y -= neckHeight + (handHeight - neckHeight) * traveled / (distance || 1);
        line.push(projected);
        from = bend;
      }
      line.push(hand);
      sag = Math.max(0, limit - distance) * 3 * scale / (line.length - 1);
      this.x = animal.x;
      this.y = animal.y;
      const xs = line.map(vertex => vertex.x), ys = line.map(vertex => vertex.y);
      Object.assign(this.bounds, {x: Math.min(...xs) - 2, y: Math.min(...ys) - 2,
        width: Math.max(...xs) - Math.min(...xs) + 4, height: Math.max(...ys) - Math.min(...ys) + sag + 4});
      return false;
    },
    draw(context) {
      context.save();
      context.beginPath();
      context.moveTo(line[0].x, line[0].y);
      for (let index = 1; index < line.length; index++) {
        const from = line[index - 1], to = line[index];
        context.quadraticCurveTo((from.x + to.x) / 2, (from.y + to.y) / 2 + sag, to.x, to.y);
      }
      context.lineJoin = 'round';
      context.lineCap = 'round';
      context.strokeStyle = '#583d22';
      context.lineWidth = 1.6 * scale;
      context.stroke();
      context.strokeStyle = '#e8be7c';
      context.lineWidth = .7 * scale;
      context.stroke();
      context.restore();
    }
  };

  function release() {
    if (!id) return false;
    const target = id;
    id = null;
    if (command && controller.active.get(target)?.promise === command) controller.cancel(target);
    command = null;
    if (!controller.disposed && controller.actors.has(target)) controller.setActorPace(target, previousPace);
    const index = worldItems.indexOf(rope);
    if (index >= 0) worldItems.splice(index, 1);
    view.invalidate();
    return true;
  }

  function attach(target, restoring = false) {
    if (disposed || controller.disposed) return false;
    const route = restoring ? saved.bends ?? [] : [];
    if (!Array.isArray(route) || route.length > maxBends) return false;
    const restoreLimit = route.length || saved?.recovering === true ? maxTrail : limit;
    const pair = connection(target, restoring ? restoreLimit : reach, route);
    if (!pair) {
      if (!restoring) announce('Move closer on clear ground. Use the gate at a fence.');
      return false;
    }
    if (id === target) return true;
    release();
    id = target;
    controller.cancel(id);
    previousPace = pair.animal.pace ?? null;
    bends = route.map(point);
    anchor = point(pair.hero);
    recovering = restoring && saved.recovering === true;
    stalled = restoring && Number.isFinite(saved.stalled) ? Math.max(0, Math.min(saved.stalled, patience)) : 0;
    cooldown = 0;
    last = point(pair.animal);
    worldItems.push(rope);
    view.invalidate();
    return true;
  }

  function interrupt() {
    if (release()) announce('Lead released. Stay close and walk through the gate.');
  }

  function tick(seconds) {
    if (!id || !Number.isFinite(seconds) || seconds <= 0) return;
    const hero = controller.actors.get('hero'), animal = controller.actors.get(id);
    if (controller.disposed || !grounded(hero) || !grounded(animal) || !heights.has(animal.npc?.species) ||
      !(gap(animal, hero) <= maxTrail) || gap(anchor, hero) > reach) return interrupt();
    const active = controller.active.get(id);
    if (active && (!command || active.promise !== command)) return interrupt();
    if (gap(animal, last) >= .01) {
      stalled = 0;
      last = point(animal);
    }
    else if (active?.input) stalled += seconds;
    cooldown = Math.max(0, cooldown - seconds);
    const traffic = () => trafficIndex(controller.index, controller.trafficFor(animal, maxTrail, hero.id));
    const route = [...bends, anchor];
    let nextRoute = recovering ? shorten(animal, route, hero, traffic()) : null;
    if (!nextRoute) {
      recovering = false;
      nextRoute = shorten(animal, route, hero, controller.index);
    }
    if ((!nextRoute || stalled >= .5) && !cooldown) {
      cooldown = 1;
      const index = nextRoute ? traffic() : controller.index;
      const {path} = new MapNavigationJob(map, index, animal, point(hero), {allowVault:false}).step(160);
      if (path) {
        nextRoute = shorten(animal, path.slice(1,-1), hero, index) ?? nextRoute;
        recovering = !!nextRoute?.length;
      }
    }
    anchor = point(hero);
    if (!nextRoute && !active?.input) stalled += seconds;
    if (stalled >= patience) return interrupt();
    if (!nextRoute) {
      if (active?.input) controller.steer(id, null);
      return;
    }
    bends = nextRoute;
    recovering &&= bends.length > 0;
    const pair = connection(id, maxTrail, bends);
    if (!pair) return interrupt();
    const {distance} = pair, target = bends[0] ?? hero;
    const pull = bends.length > 0 || distance > (active?.input ? 1.15 : 1.5);
    if (!pull) stalled = 0;
    if (!pull && !active?.input) return;
    const run = mounted() ? 5.2 : 3.7;
    if (animal.pace?.run !== run) controller.setActorPace(id, {walk: animal.speed ?? 1.75, run});
    const next = controller.steer(id, pull ? {x: target.x - animal.x, y: target.y - animal.y} : null,
      {gait: distance > 1.8 && gap(animal, target) > .8 ? 'run' : 'walk'});
    if (next === command) return;
    command = next;
    next.then(() => { if (command === next) command = null; }, () => { if (command === next) interrupt(); });
    view.invalidate();
  }

  if (saved?.id) attach(saved.id, true);
  return {
    attach: target => attach(target), release, get id() { return id; }, tick,
    snapshot() {
      if (!id) return null;
      const state = {id};
      const pair = liveConnection();
      const route = pair?.route ?? bends;
      if (route.length) state.bends = route.map(point);
      if (recovering || pair?.distance > limit) state.recovering = true;
      if (stalled) state.stalled = stalled;
      return state;
    },
    dispose() { disposed = true; release(); }
  };
}
