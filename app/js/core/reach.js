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

/**
 * The bend of a clip for the reaches of its held slots: (t, values) => void, adding to the sampled
 * channel values; null when nothing is bent.
 * @param clip      the behaviour pack clip
 * @param reaches   { slot: { lift, out, pitch, yaw } } for the slots it holds that have a reach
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
    const target = { 'body.pitch': r.pitch, 'body.yaw': r.yaw };
    for (const a of arms) { target[`${a}.lift`] = r.lift; target[`${a}.out`] = r.out; }
    const at = (t) => sampleClip(clip, t);
    const delta = (t) => { const v = at(t); return Object.fromEntries(Object.entries(target).map(([ch, x]) => [ch, x - (v[ch] ?? 0)])); };
    parts.push({ win, pick: delta(win.pick[0]), put: delta(win.put[1]) });
  }
  if (!parts.length) return null;
  return (t, v) => {
    for (const { win, pick, put } of parts) {
      const [a, b] = win.pick, [c, d] = win.put;
      const wPick = t < a ? smooth(Math.max(0, t / a)) : t <= b ? 1 : 1 - smooth(Math.min(1, (t - b) / EASE));
      const wPut = t < c - EASE ? 0 : t < c ? smooth((t - c + EASE) / EASE) : t <= d ? 1 : 1 - smooth(Math.min(1, (t - d) / Math.max(EASE, clip.length - d)));
      for (const ch of Object.keys(pick)) {
        const add = wPick * pick[ch] + wPut * put[ch];
        if (add) v[ch] = (v[ch] ?? 0) + add;
      }
    }
  };
}
