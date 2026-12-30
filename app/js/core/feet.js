// Feet that stand on the floor while the body goes over them: each stays where it was put until it is lifted, in a
// walk, in a turn and under a body that leans or twists. Places are on the floor, in the world: { x, z, yaw }.

const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const smooth = (t) => t * t * (3 - 2 * t);
const mix = (a, b, k) => a + (b - a) * k;

const APART = 0.09;    // m: a foot this far from under the hips steps after them
const SETTLED = 0.12;  // as a share of what makes it step: nearer than this it is left where it is once all is still
const SOON = 0.5;      // s: what is about to go on turning is not still
const OF_STEP = 0.66;  // of the time from one step to the next, the foot is off the floor
const LATE = 0.08;     // s: a foot in the air comes after where it is to go
const ALOFT = 0.05;    // s of a run with both feet off the floor, at the most
const REACH = 1.2;     // rad: a foot is put down turned no further than this from the hips
const HEEL = 0.07;     // m behind the hips, where the heel begins to come up
const TIPPED = 0.42;   // rad: how far a foot is tipped as it leaves the floor, and up at the toes as it comes down
const STRIDE = 0.22;   // m: a step as long as this tips it that far
const CAUGHT = 0.12;   // s: the arms come round to the foot that opens a walk

/**
 * @param side  m from the middle of the body to the middle of each foot
 * @param body  the body's size (size.js bodyRatio): its lengths here are written for 1
 * @param steps  the gait's "steps": { angle: rad the hips turn over a foot before it steps, time: s a step on the spot takes, lift: m }
 */
export function makeFeet({ side, steps, body = 1 }) {
  const SIDE = [side, -side];
  let feet = null;     // [left, right] { x, z, yaw, tip, air: null | { t, dur, from, up, lift } }
  let beat = 0;        // steps walked, and the part of the next
  let last = 1;        // the foot that stepped last
  let walked = false;
  let behind = 0;      // steps the arms are off the feet

  const under = (at, i) => ({ x: at.x + Math.cos(at.yaw) * SIDE[i], z: at.z - Math.sin(at.yaw) * SIDE[i], yaw: at.yaw });
  const apart = (f, at, i) => { const u = under(at, i); return Math.max(Math.abs(wrap(at.yaw - f.yaw)) / steps.angle, Math.hypot(u.x - f.x, u.z - f.z) / (APART * body)); };
  const stand = (at) => { feet = [0, 1].map((i) => ({ ...under(at, i), tip: 0, height: 0, air: null })); };
  const raise = (i, dur, lift) => { const f = feet[i]; f.air = { t: 0, dur, lift, from: { x: f.x, z: f.z, yaw: f.yaw, tip: f.tip, height: f.height } }; last = i; };

  /** Where a foot in the air is, on its way to `aim`, which may change under way. */
  function swing(f, aim, dt, facing) {
    const a = f.air, p = Math.min(1, (a.t += dt) / a.dur), k = smooth(clamp((p - 0.08) / 0.84, 0, 1));
    const to = (a.to ??= { ...aim, yaw: a.from.yaw + wrap(aim.yaw - a.from.yaw) }), near = 1 - Math.exp(-dt / LATE);
    to.x += (aim.x - to.x) * near; to.z += (aim.z - to.z) * near; to.yaw += wrap(aim.yaw - to.yaw) * near;
    f.x = mix(a.from.x, to.x, k); f.z = mix(a.from.z, to.z, k); f.yaw = mix(a.from.yaw, to.yaw, k);
    f.height = Math.max(a.lift * Math.sin(Math.PI * Math.min(1, p) ** 0.85), a.from.height * (1 - p));
    const ahead = ((to.x - a.from.x) * Math.sin(facing) + (to.z - a.from.z) * Math.cos(facing)) / (STRIDE * body);
    f.tip = mix(a.from.tip, TIPPED * clamp(ahead, -0.3, 1), smooth(clamp(p * 1.5, 0, 1)));
    if (p >= 1) { f.air = null; f.height = 0; }
  }

  return {
    get up() { return feet?.map((f) => Boolean(f.air)) ?? [false, false]; },
    /** Steps walked, and the part of the next: a foot is lifted at every whole one, the left at the even. */
    get beat() { return beat; },
    /** Steps since the left foot last came down, 0-2: the right one comes down at 1. */
    get down() { return (((beat + behind - OF_STEP) % 2) + 2) % 2; },
    /** rad, the most the hips at `yaw` have turned over a foot that is down, the way `sign` tells. */
    twist: (yaw, sign) => Math.max(0, ...(feet ?? []).filter((f) => !f.air).map((f) => sign * wrap(yaw - f.yaw))),
    /** They are carried by the body, off the floor. */
    drop() { feet = null; },
    /**
     * @param now  where the hips are
     * @param base  the same without what a gesture adds: once the gesture is over the feet are put under it
     * @param where  (s) → where the hips will be then
     * @param rate  steps a second, 0 when it does not walk
     * @param lift  m, of a step of the walk;  flight: more than 1 has both feet off the floor for a moment
     */
    update(dt, { now, base, where, rate = 0, lift = 0, flight = 1 }) {
      if (!feet) stand(now);
      const down = (i) => !feet[i].air;
      behind *= Math.exp(-dt / CAUGHT);
      if (rate > 0) {
        // from standing, the foot on the side it turns to goes first, else the one that did not step last
        if (!walked) {
          const by = wrap(where(SOON).yaw - now.yaw), was = beat + behind;
          beat = (Math.abs(by) > 0.4 ? (by > 0 ? 0 : 1) : 1 - last) - 1e-6 + 2;
          behind = ((((was - beat + 1) % 2) + 2) % 2) - 1;
        }
        const next = Math.floor(beat) + 1, i = next % 2;
        beat += rate * dt;
        if (beat >= next) {
          // a step waits for the foot in the air rather than be left out
          if (down(i) && (down(1 - i) || (flight > 1 && feet[1 - i].air.dur - feet[1 - i].air.t < ALOFT))) raise(i, OF_STEP * flight / rate, lift);
          else beat = next - 1e-6;
        }
      } else if (down(0) && down(1)) {
        const off = feet.map((f, i) => apart(f, now, i)), soon = where(SOON), left = wrap(soon.yaw - now.yaw);
        const still = Math.abs(left) < 0.04 && Math.hypot(soon.x - now.x, soon.z - now.z) < 0.02;
        const owed = feet.map((f, i) => apart(f, base, i));
        // under a body held aside by a gesture there is no place that is under both
        const held = Math.max(Math.abs(wrap(now.yaw - base.yaw)) / steps.angle, Math.hypot(now.x - base.x, now.z - base.z) / (APART * body)) > SETTLED;
        // the foot on the side it turns to opens the way
        const by = wrap(now.yaw - (feet[0].yaw + wrap(feet[1].yaw - feet[0].yaw) / 2)), first = by > 0 ? 0 : 1;
        // with one ahead of the turn and one behind it, the one behind holds the hips: the other could be lifted for ever
        const late = feet.map((f) => wrap(now.yaw - f.yaw) * Math.sign(left || by)), astride = Math.min(...off) > 1 && Math.min(...late) < 0 && Math.max(...late) > 0;
        const most = astride ? (late[0] > late[1] ? 0 : 1) : Math.abs(off[0] - off[1]) < 0.25 ? first : off[0] > off[1] ? 0 : 1;
        // the further it is behind, the quicker it comes
        if (off[most] > 1) raise(most, steps.time * (1 - 0.25 * clamp(off[most] - 1, 0, 1)), steps.lift);
        else if (still && !held && Math.max(...owed) > SETTLED) { const i = owed[0] > owed[1] ? 0 : 1; raise(i, steps.time, steps.lift * clamp(owed[i], 0.35, 1)); }
      }
      walked = rate > 0;
      feet.forEach((f, i) => {
        if (f.air) {
          const left = f.air.dur - f.air.t, carries = rate > 0 ? 2 / rate - f.air.dur : steps.time;
          const aim = where(Math.max(0, left) + carries / 2);
          swing(f, under({ ...aim, yaw: now.yaw + clamp(wrap(aim.yaw - now.yaw), -REACH, REACH) }, i), dt, now.yaw);
          return;
        }
        const u = under(now, i), back = -((f.x - u.x) * Math.sin(now.yaw) + (f.z - u.z) * Math.cos(now.yaw));
        const heel = rate > 0 ? -TIPPED * clamp((back - HEEL * body) / (HEEL * body), 0, 1) : 0;
        f.tip += (heel - f.tip) * (1 - Math.exp(-dt / 0.04));
      });
      return feet;
    },
  };
}
