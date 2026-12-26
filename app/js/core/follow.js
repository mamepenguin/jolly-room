// The head and the back follow the eyes. The eyes alone cover what is near; the head takes what is
// past that, later, and the back what is past the head, later still. As they turn, the eyes come
// back toward the middle of the face.
//   motion.follow: { free: rad the eyes cover alone, head: rad, spine: rad (the most each turns),
//                    lag: [head s, spine s] }
//   a loop's clip says how much may follow: "follow": "body" | "head" (when it says nothing) | "none"

const AXES = ['yaw', 'pitch'];
export const FOLLOWS = ['body', 'head', 'none'];
/** Gaze channel units per rad, across and up. */
export const GAZE_PER_RAD = { yaw: 1.5, pitch: 2 };

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const past = (v, by) => Math.sign(v) * Math.max(0, Math.abs(v) - by);

/** Throws on a "motion.follow" or a clip's "follow" that cannot be used. */
export function checkFollow(M, where) {
  for (const [name, c] of Object.entries(M.clips)) {
    if (c.follow === undefined) continue;
    if (!FOLLOWS.includes(c.follow) || !c.loop) throw new Error(`${where}: clips.${name}.follow is ${FOLLOWS.map((f) => `"${f}"`).join(', ')}, on a loop`);
  }
  const F = M.follow;
  if (F === undefined || F === null) return;
  for (const k of ['free', 'head', 'spine']) if (!(Number.isFinite(F[k]) && F[k] >= 0)) throw new Error(`${where}: motion.follow.${k} is a number ≥ 0`);
  if (!Array.isArray(F.lag) || F.lag.length !== 2 || !F.lag.every((s) => Number.isFinite(s) && s > 0)) throw new Error(`${where}: motion.follow.lag is [head s, spine s]`);
}

/** Null without "motion.follow" or on a body that does not bend at the head and the spine. */
export function makeFollow(F, bends) {
  if (!F || !bends?.head || !bends.spine) return null;
  const still = () => ({ at: 0, v: 0 });
  const fresh = () => ({ head: { yaw: still(), pitch: still() }, spine: { yaw: still(), pitch: still() } });
  let turned = fresh();

  // a critically damped spring: it starts from rest and does not overshoot, at any step length
  function toward({ at, v }, goal, lag, dt) {
    const w = 2 / lag, e = Math.exp(-w * dt), d = at - goal, c = (v + w * d) * dt;
    return { at: goal + (d + c) * e, v: (v - w * c) * e };
  }

  return {
    /** Straight ahead again at once. */
    reset() { turned = fresh(); },
    /**
     * Advances dt toward looking at `want` ({ yaw, pitch }: rad, + to the left and down). `may`
     * says of each axis how much turns: "body", "head" or "none".
     */
    update(want, may, dt) {
      const step = (zone, axis) => {
        const far = past(want[axis], F.free);
        const goal = zone === 'head' ? far : past(far, F.head);
        const on = may[axis] === 'body' || (zone === 'head' && may[axis] === 'head');
        const [lo, hi] = bends[zone][axis];
        const most = F[zone];
        return toward(turned[zone][axis], on ? clamp(goal, Math.max(lo, -most), Math.min(hi, most)) : 0, F.lag[zone === 'head' ? 0 : 1], dt);
      };
      turned = Object.fromEntries(['head', 'spine'].map((zone) => [zone, Object.fromEntries(AXES.map((axis) => [axis, step(zone, axis)]))]));
    },
    /** How far each has turned: { "head.yaw": rad, ... }. */
    get channels() {
      return Object.fromEntries(Object.entries(turned).flatMap(([zone, axes]) => AXES.map((axis) => [`${zone}.${axis}`, axes[axis].at])));
    },
    /** Head and back together (rad), by axis. */
    total: (axis) => turned.head[axis].at + turned.spine[axis].at,
  };
}
