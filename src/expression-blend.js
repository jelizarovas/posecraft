import {clamp, lerp} from './index.js';

/** Additive expression offsets crossfaded over the pack's `expressionBlend`
 * seconds (default 0.25) with the layer-transition smoothstep. `state` is
 * {emotion, from, elapsed}; `from` holds the offsets the blend started from.
 * With `snap` (reduced motion, frozen animation) or a zero duration the
 * offsets of `emotion` show at once. */
export function expressionOffsets(pack, state, emotion = state.emotion, snap) {
  const duration = pack.expressionBlend ?? .25;
  snap ||= !(duration > 0);
  const target = pack.expressions?.[snap ? emotion : state.emotion] || {};
  if (snap || !state.from) return target;
  const raw = clamp(state.elapsed / duration, 0, 1), t = raw * raw * (3 - 2 * raw), out = {};
  for (const key in {...state.from, ...target}) out[key] = lerp(state.from[key] || 0, target[key] || 0, t);
  return out;
}
/** Advance an expression blend by `dt`; a new emotion restarts it from the
 * offsets showing now, so interrupted blends stay continuous. */
export function stepExpression(pack, state, emotion, dt, snap) {
  const duration = pack.expressionBlend ?? .25;
  snap ||= !(duration > 0);
  if (emotion !== state.emotion) { state.from = snap ? null : expressionOffsets(pack, state); state.emotion = emotion; state.elapsed = 0; }
  else if (state.from && (snap || (state.elapsed += dt) >= duration)) state.from = null;
  return state;
}
/** Offsets at `time` for a keyed emotion history: `base` from time 0, then
 * each [time, emotion] key (ascending) restarts the crossfade from the offsets
 * showing at that key, exactly as `stepExpression` does live. Keys at or
 * before time 0 have nothing earlier to blend from and apply at once. A pure
 * function of time and keys, so episode seeks and scrubbing agree with
 * playback. */
export function keyedExpressionOffsets(pack, base, keys, time) {
  const state = {emotion: base, from: null, elapsed: 0};
  let start = 0;
  for (const [at, emotion] of keys || []) {
    if (at > time) break;
    if (emotion === state.emotion) continue;
    state.elapsed = at - start;
    state.from = at > 0 && expressionOffsets(pack, state);
    state.emotion = emotion; start = at;
  }
  state.elapsed = time - start;
  return expressionOffsets(pack, state);
}
