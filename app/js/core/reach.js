// Bends a clip that holds a prop toward the reach the prop is taken with (roles.js): while the clip
// picks the prop up and puts it back, the slot's arm(s) and the body move by the difference between
// the reach and the clip's own pose at that moment, so one clip serves a table, a sill or a shelf.
import { sampleClip } from './animator.js';

const smooth = (x) => x * x * (3 - 2 * x);
// seconds over which the bend comes in before a pick and goes after it
export const EASE = 0.6;

/**
 * When a hold's keyframes take the prop and put it back: { pick: [last key at 0 before it rises,
 * first key at 1], put: [last key at 1, first key at 0 after it] }, or null without both.
 */
export function holdWindows(keys) {
  const up = keys.findIndex((k) => k[1] > 0);
  const full = keys.findIndex((k, i) => i >= up && k[1] >= 1);
  let last = -1;
  for (let i = keys.length - 1; i >= 0; i--) if (keys[i][1] >= 1) { last = i; break; }
  const down = keys.findIndex((k, i) => i > last && k[1] <= 0);
  if (up < 1 || full < 0 || last < 0 || down < 0) return null;
  return { pick: [keys[up - 1][0], keys[full][0]], put: [keys[last][0], keys[down][0]] };
}

// m: as far as one stands off a place to be stood at to get a hand to something
const MOST_SHIFT = 0.4;
const within = (side) => Math.min(MOST_SHIFT, Math.max(-MOST_SHIFT, side));
// m across the floor: a place to stand at farther from a thing than this is not in front of it
const NEAR = 1.2;

/** The stand place a thing over (x, z) is got to from, as [name, [x, z]]; undefined when none is near it. */
export function placeNear(walk, x, z) {
  const far = ([, at]) => Math.hypot(at[0] - x, at[1] - z);
  const nearest = Object.entries(walk.stand).sort((a, b) => far(a) - far(b))[0];
  return nearest && far(nearest) <= NEAR ? nearest : undefined;
}

/**
 * Where to stand, and how far to raise the arm, so that a hand holding a thing gets it to a point. One faces
 * `yaw` at the stand place nearest the point, and is shifted back and to the side from there; never forward,
 * toward what the thing is put on, and no farther than MOST_SHIFT.
 * @param walk       the room pack's "walk"
 * @param reaches    the character's reaches when standing: { name: { lift, out, pitch, yaw, hand: { R, L } } }
 * @param point      [x, y, z] m: where the hand has to be
 * @returns {{ place, back, side, yaw, reach, miss, before }}  before: the "side" that stands one in front of the
 *   point itself; miss: m the hand stops short; reach: null when that is more
 *   than `tolerance`, and then one stands in line with the point. place: null when no stand place is near it
 */
export function standFor({ walk, reaches, hand, point: [x, y, z], yaw, tolerance }) {
  const near = placeNear(walk, x, z);
  if (!near) return { place: null, back: 0, side: 0, yaw, reach: null, miss: Infinity, before: 0 };
  const [place, at] = near;
  const list = Object.values(reaches).filter((r) => r.hand[hand]).sort((a, b) => a.hand[hand][1] - b.hand[hand][1]);
  // between the two reaches the height lies between, the arm and the hand in proportion
  const up = y - walk.floorY - (walk.up?.[place] ?? 0);
  const above = list.findIndex((r) => r.hand[hand][1] >= up);
  const hi = list[above < 0 ? list.length - 1 : above], lo = list[above <= 0 ? (above < 0 ? list.length - 1 : 0) : above - 1];
  const span = hi.hand[hand][1] - lo.hand[hand][1], s = span > 0 ? Math.min(1, Math.max(0, (up - lo.hand[hand][1]) / span)) : 0;
  const mix = (a, b) => a + (b - a) * s;
  const [right, height, forward] = [0, 1, 2].map((i) => mix(lo.hand[hand][i], hi.hand[hand][i]));
  const [sin, cos] = [Math.sin(yaw), Math.cos(yaw)], dx = x - at[0], dz = z - at[1];
  const aside = dz * sin - dx * cos, side = aside - right, short = dx * sin + dz * cos - forward;
  const back = Math.max(0, -short);
  const k = Math.min(1, MOST_SHIFT / Math.hypot(back, side));
  const miss = Math.hypot(height - up, Math.max(0, short), Math.hypot(back, side) * (1 - k));
  const fits = Math.hypot(back, side) <= MOST_SHIFT && miss <= tolerance;
  const reach = fits ? { lift: mix(lo.lift, hi.lift), out: mix(lo.out, hi.out), pitch: mix(lo.pitch, hi.pitch), yaw: mix(lo.yaw, hi.yaw) } : null;
  return { place, back: fits ? back * k : 0, side: fits ? side : within(side), yaw, reach, miss, before: within(aside) };
}

/**
 * The bend of a clip for the reaches of its held slots: (t, values) => void, adding to the sampled
 * channel values; null when nothing is bent.
 * @param clip      the behaviour pack clip
 * @param reaches   { slot: { lift, out, pitch, yaw } } for the slots it holds that have a reach, or { slot: { pick, put } }
 *                  with one for each, null where the clip is left as it is
 * @param armsOf    slot → the rig parts of its hand's arm(s), whose lift and out the reach sets
 */
export function reachBend(clip, reaches, armsOf) {
  const parts = [];
  for (const [slot, r] of Object.entries(reaches)) {
    const keys = clip.tracks?.[`${slot}.hold`];
    if (!Array.isArray(keys)) continue;
    const win = holdWindows(keys);
    if (!win) continue;
    const arms = armsOf(slot);
    const delta = (to, t) => {
      if (!to) return {};
      const target = { 'body.pitch': to.pitch, 'body.yaw': to.yaw }, v = sampleClip(clip, t);
      for (const a of arms) { target[`${a}.lift`] = to.lift; target[`${a}.out`] = to.out; }
      return Object.fromEntries(Object.entries(target).map(([ch, x]) => [ch, x - (v[ch] ?? 0)]));
    };
    const { pick, put } = 'pick' in r ? r : { pick: r, put: r };
    parts.push({ win, pick: delta(pick, win.pick[0]), put: delta(put, win.put[1]) });
  }
  if (!parts.length) return null;
  return (t, v) => {
    for (const { win, pick, put } of parts) {
      const [a, b] = win.pick, [c, d] = win.put;
      const wPick = t < a ? smooth(Math.max(0, t / a)) : t <= b ? 1 : 1 - smooth(Math.min(1, (t - b) / EASE));
      const wPut = t < c - EASE ? 0 : t < c ? smooth((t - c + EASE) / EASE) : t <= d ? 1 : 1 - smooth(Math.min(1, (t - d) / Math.max(EASE, clip.length - d)));
      for (const ch of new Set([...Object.keys(pick), ...Object.keys(put)])) {
        const add = wPick * (pick[ch] ?? 0) + wPut * (put[ch] ?? 0);
        if (add) v[ch] = (v[ch] ?? 0) + add;
      }
    }
  };
}

/**
 * The one of `points` a hand gets to most easily, by its index: one that is reached before one that is not, then
 * the one the hand stops least short of, then the one stood least aside for. The rest is as for standFor().
 */
export function slotFor({ points, ...rest }) {
  const scored = points.map((point, i) => {
    const s = standFor({ ...rest, point });
    return [s.reach ? 0 : 1, Math.round(s.miss * 1000), Math.hypot(s.back, s.side), i];
  });
  return scored.sort((a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2])[0][3];
}
