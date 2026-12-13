import {projectMap, unprojectMap} from '../src/map.js';

const bench = [0, 352, 112, 104, 22, 32];
const stage = [112, 352, 168, 128, 33, 36];
const shelves = [280, 352, 132, 128, 26, 44];
const table = [412, 352, 100, 112, 20, 34];

export function startInn(view, map, worldItems, settlement) {
  const inn = map.props.find(prop => prop.id === 'town-inn' && prop.art === 'taproom');
  if (!inn) return {dispose() {}};
  const center = projectMap(map, {x: inn.x + inn.width / 2, y: inn.y + inn.height / 2});
  const scale = map.tileSize.width / 36;
  const motion = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)');
  const atlas = new Image();
  const owned = [];
  let disposed = false, ready = false, wake = 0;

  function beat() {
    const reduced = view.preferences().reducedMotion;
    if (reduced === true || (reduced === 'system' && motion?.matches)) return 0;
    const now = performance.now();
    if (!wake && !disposed) {
      wake = setTimeout(() => {
        wake = 0;
        if (!disposed) view.invalidate();
      }, 100 - now % 100);
    }
    return Math.floor(now / 100) % 8;
  }

  function place(name, across, down, width, height, base, paint, depth = 0) {
    const point = {x: center.x + across * scale, y: center.y + down * scale};
    const position = unprojectMap(map, {...point, y: point.y + depth * scale});
    const bounds = {x: point.x - width * scale / 2, y: point.y - base * scale,
      width: width * scale, height: height * scale};
    const item = {
      id: `inn-${name}`, ...position, bounds, display: 'inn',
      get hidden() { return !!settlement && !settlement.isBuilt(inn.id); },
      select: gait => view.moveTo(map.actors[0].id, inn.id, {gait}),
      draw(context) {
        if (!ready || disposed) return;
        context.save();
        context.translate(point.x, point.y);
        context.scale(scale, scale);
        paint(([left, top, wide, high, anchor, floor], offset, level, size = 1) => {
          context.drawImage(atlas, left, top, wide, high, offset - anchor * size,
            level - floor * size, wide * size / 2.5, high * size / 2.5);
        });
        context.restore();
      }
    };
    owned.push(item);
    worldItems.push(item);
  }

  place('taproom', 19, 16, 52, 53, 43, draw => {
    draw(shelves, 0, 0, .96);
  }, 21);
  place('band', 42, 40, 68, 62, 44, draw => {
    const frame = beat();
    draw(stage, 0, 0);
    draw([frame * 64, 88, 64, 88, 12.8, 32], 9, -9, .91);
    draw([frame * 64, 0, 64, 88, 12.8, 32], -10, -1, .95);
  });
  place('reel', 29, 64, 54, 43, 35, draw => {
    const frame = beat();
    draw([frame * 64, 176, 64, 88, 12.8, 32], -10, 0, .94);
    draw([((frame + 4) % 8) * 64, 264, 64, 88, 12.8, 32], 10, -4, .96);
  });
  place('terrace', -12, 54, 46, 51, 33, draw => {
    draw(bench, 0, 0);
    draw(table, 2, 9, .95);
  });

  atlas.src = new URL('./inn/revel.webp', import.meta.url).href;
  atlas.decode().then(() => {
    if (disposed) return;
    ready = true;
    view.invalidate();
  }).catch(error => {
    if (!disposed) {
      dispose();
      console.warn('Inn artwork unavailable', error);
    }
  });

  function dispose() {
    if (disposed) return;
    disposed = true;
    clearTimeout(wake);
    for (const item of owned) {
      const index = worldItems.indexOf(item);
      if (index >= 0) worldItems.splice(index, 1);
    }
    view.invalidate();
  }
  return {dispose};
}
