// Joint drivers in the Pose inspector: show, add, edit and remove the
// channel-driven offsets of the selected joint and their [value, x, y] stops.
// Every edit is one document transaction, so undo, save/reopen and export
// carry it like any other rig data; the schema rejects invalid stops.
import {spatialChannels} from '../src/spatial.js';

const MAX_DRIVERS = 8, MAX_STOPS = 64;
const fixed = value => +(+value).toFixed(4);

/** Channels a driver may read: every joint's rotation/x/y, plus spatial channels on spatial packs. */
export function driverChannels(pack) {
  const properties = ['rotation', 'x', 'y', ...(pack.spatial ? Object.keys(spatialChannels) : [])];
  return pack.joints.flatMap(joint => properties.map(property => `${joint.id}.${property}`));
}

/** A new driver on the first bend (spatial) or rotation channel that is not the joint's own. */
export function newDriver(pack, jointId) {
  const channels = driverChannels(pack).filter(channel => !channel.startsWith(jointId + '.'));
  const channel = channels.find(c => c.endsWith('.bend')) || channels.find(c => c.endsWith('.rotation')) || channels[0];
  const range = spatialChannels[channel.split('.')[1]];
  return {channel, stops: [[range ? range.min : 0, 0, 0], [range ? range.max : 90, 0, 0]]};
}

/** Insert a stop halfway between the last two, interpolating its offset. */
export function addStop(stops) {
  const a = stops.at(-2), b = stops.at(-1);
  return [...stops.slice(0, -1), [fixed((a[0] + b[0]) / 2), fixed((a[1] + b[1]) / 2), fixed((a[2] + b[2]) / 2)], b];
}

/** Why a driver list cannot be saved, naming the driver and stop, or null.
 * Studio checks this before committing so the message is specific; the
 * shared schema keeps only a short generic error for the website bundle. */
export function driverProblem(drivers) {
  for (const [d, driver] of drivers.entries()) {
    const name = `Driver ${d + 1}`;
    if (driver.stops.length < 2) return `${name} needs at least two stops.`;
    for (const [s, stop] of driver.stops.entries()) {
      if (!stop.every(Number.isFinite)) return `${name} stop ${s + 1} needs finite numbers.`;
      if (s && stop[0] <= driver.stops[s - 1][0]) return `${name} stop values must increase: stop ${s + 1} (${stop[0]}) is not above stop ${s} (${driver.stops[s - 1][0]}).`;
    }
  }
  return null;
}

/** Append the drivers section to `container` for `joint` of `packId`. */
export function renderJointDrivers(container, {pack, packId, joint, transact, set, esc, reject}) {
  const index = pack.joints.indexOf(joint), drivers = joint.drivers || [], path = ['packs', packId, 'joints', index, 'drivers'];
  // A refused edit restores the inspector (reject rebuilds it) and says what is wrong.
  const commit = (next, message) => { const problem = driverProblem(next); if (problem) return reject ? reject(problem) : transact([], problem); transact([next.length ? set(path, next) : {op: 'delete', path}], message); };
  const options = selected => driverChannels(pack).filter(channel => !channel.startsWith(joint.id + '.')).map(channel => `<option value="${esc(channel)}" ${channel === selected ? 'selected' : ''}>${esc(channel)}</option>`).join('');
  const section = document.createElement('div');
  section.className = 'joint-drivers';
  section.innerHTML = `<div class="section-label">Joint drivers</div>${joint.parent ? '' : '<p class="note">The root joint cannot be driven.</p>'}${drivers.map((driver, d) => `<div class="driver" data-driver="${d}"><label class="field">Driver ${d + 1} channel<select data-driver-channel="${d}" aria-label="Driver ${d + 1} channel">${options(driver.channel)}</select></label>
<table class="driver-stops"><thead><tr><th>Value</th><th>X</th><th>Y</th><th></th></tr></thead><tbody>${driver.stops.map((stop, s) => `<tr>${stop.map((value, k) => `<td><input type="number" step="any" data-stop="${d}.${s}.${k}" aria-label="Driver ${d + 1} stop ${s + 1} ${['value', 'x', 'y'][k]}" value="${value}"></td>`).join('')}<td><button class="text-button" data-remove-stop="${d}.${s}" aria-label="Remove driver ${d + 1} stop ${s + 1}" ${driver.stops.length <= 2 ? 'disabled' : ''}>×</button></td></tr>`).join('')}</tbody></table>
<div class="two-col"><button class="text-button" data-add-stop="${d}" ${driver.stops.length >= MAX_STOPS ? 'disabled' : ''}>Add stop</button><button class="text-button" data-remove-driver="${d}">Remove driver</button></div></div>`).join('')}
${joint.parent ? `<button id="driver-add" class="text-button" ${drivers.length >= MAX_DRIVERS ? 'disabled' : ''}>Add driver</button>` : ''}<p class="note">A driver moves this joint in its parent's space as another channel changes: [value, x, y] stops with increasing values, held past the ends. Drive a wrist from the channel that reshapes its sleeve so both move together.</p>`;
  container.append(section);
  const edit = change => { const next = structuredClone(drivers); change(next); return next; };
  section.querySelector('#driver-add')?.addEventListener('click', () => commit([...drivers, newDriver(pack, joint.id)], 'Driver added.'));
  for (const select of section.querySelectorAll('[data-driver-channel]')) select.onchange = e => commit(edit(next => { next[+select.dataset.driverChannel].channel = e.target.value; }), 'Driver channel changed.');
  for (const input of section.querySelectorAll('[data-stop]')) input.onchange = e => {
    const [d, s, k] = input.dataset.stop.split('.').map(Number), value = e.target.value === '' ? NaN : Number(e.target.value);
    if (!Number.isFinite(value)) return reject?.(`Driver ${d + 1} stop ${s + 1} needs a number.`);
    commit(edit(next => { next[d].stops[s][k] = value; }), 'Driver stop changed.');
  };
  for (const button of section.querySelectorAll('[data-add-stop]')) button.onclick = () => commit(edit(next => { const d = +button.dataset.addStop; next[d].stops = addStop(next[d].stops); }), 'Stop added.');
  for (const button of section.querySelectorAll('[data-remove-stop]')) button.onclick = () => commit(edit(next => { const [d, s] = button.dataset.removeStop.split('.').map(Number); next[d].stops.splice(s, 1); }), 'Stop removed.');
  for (const button of section.querySelectorAll('[data-remove-driver]')) button.onclick = () => commit(drivers.filter((_, d) => d !== +button.dataset.removeDriver), 'Driver removed.');
  return section;
}
