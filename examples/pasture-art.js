import {projectMap} from '../src/map.js';
import {mapImageBounds} from '../src/map-art-layout.js';

const clutch = [[-5,0],[1,-1],[6,1],[-1,2],[-9,-2],[5,-4],[-3,-4],[10,-2],[0,-6],[-7,3],[4,4],[0,5]];

function oval(context, color, left, top, wide, high, tilt = 0) {
  context.fillStyle = color;
  context.beginPath();
  context.ellipse(left, top, wide, high, tilt, 0, Math.PI * 2);
  context.fill();
}

function water(context, level) {
  context.transform(370, 158, -74, 37, 228, 116);
  context.fillStyle = '#382b1ff5';
  context.fillRect(0, 0, 1, 1);
  if (!level) return;
  const depth = .3 + level * .7 / 12;
  context.translate(0, 1 - depth);
  context.scale(1, depth);
  const surface = context.createLinearGradient(0, 0, 0, 1);
  surface.addColorStop(0, '#163b40');
  surface.addColorStop(.55, '#42878a');
  surface.addColorStop(1, '#8dc9bc');
  context.fillStyle = surface;
  context.fillRect(0, 0, 1, 1);
  oval(context, '#d2efe0', .26, .4, .077, .046, -.9);
  oval(context, '#abdcd1', .63, .5, .11, .055, -.9);
  oval(context, '#f6f8df', .75, .24, .042, .032, -.9);
}

function basket(context, level, nest) {
  oval(context, '#33221455', 1, 3, 16, 6);
  oval(context, '#54351f', 0, 0, 14, 6);
  oval(context, '#996437', 0, -2, 15, 6);
  oval(context, nest ? '#d5a754' : '#bf905b', 0, -4, 15, 7);
  oval(context, '#49301e', 0, -4, 13, 5);
  if (nest) {
    for (let index = 0; index < 18; index++) {
      const angle = index * Math.PI / 9;
      oval(context, index % 2 ? '#926029' : '#edc575', 13 * Math.cos(angle),
        6 * Math.sin(angle) - 4, 3.6, .75, angle + 1.1);
    }
  } else if (level) {
    oval(context, '#c78324', 0, -4 - level / 4, 5 + level * .66, 2 + level / 3);
  }
  for (let index = 0; index < level; index++) {
    const [across, down] = clutch[index];
    if (nest) {
      oval(context, '#926440', across, down - 6, 3.4, 4.4, across * .06);
      oval(context, '#fff2ce', across - .3, down - 7, 2.9, 3.8, across * .06);
    } else {
      oval(context, index % 2 ? '#ffdf80' : '#eca53c', across, down * .7 - 5 - level / 4, 1.7, 1, index);
    }
  }
}

export function addPastureArt(map, items, read) {
  const owned = new Set();
  function place(id, art, resource, across, down) {
    const prop = map.props.find(entry => entry.id === id && entry.art === art);
    if (!prop) return;
    const position = {x: prop.x + prop.width / 2 + across, y: prop.y + prop.height / 2 + down};
    const trough = resource === 'water';
    const point = projectMap(map, position), scale = map.tileSize.width / 36;
    const bounds = trough ? mapImageBounds(map, position, map.art.images[art]) :
      {x: point.x - 17 * scale, y: point.y - 18 * scale, width: 34 * scale, height: 28 * scale};
    const item = {
      id: `pasture-${id}`, ...position, bounds, overlay: true, select() {},
      draw(context, rect = bounds) {
        if (!owned.has(item) || (context.canvas?.width === 1 && context.canvas.height === 1)) return;
        const state = read(resource === 'eggs' ? null : id.split('-')[0]);
        const level = state[resource] * (state.limit ? 3 : 1);
        context.save();
        if (trough) {
          context.translate(rect.x, rect.y);
          context.scale(rect.width / 768, rect.height / 512);
          water(context, level);
        } else {
          context.translate(point.x, point.y);
          context.scale(scale, scale);
          basket(context, level, resource === 'eggs');
        }
        context.restore();
      }
    };
    owned.add(item);
    items.push(item);
  }
  for (const species of ['sheep', 'cow']) {
    place(`${species}-water`, 'farm-water-trough', 'water', 0, 0);
    place(`${species}-hay`, 'farm-hay-rack', 'feed', 1.4, .1);
  }
  place('chicken-coop', 'farm-coop', 'eggs', .3, 1.55);
  return () => {
    for (const item of owned) {
      const index = items.indexOf(item);
      if (index !== -1) items.splice(index, 1);
    }
    owned.clear();
  };
}
