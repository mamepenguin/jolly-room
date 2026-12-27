// Feet that stay where they are on the floor while the body turns over them, and go round one at a time.

const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const smooth = (t) => t * t * (3 - 2 * t);
const IN_AIR = 0.8;   // of a step, the foot is off the floor
const UP = 0.1;       // of a step's height: a foot lower than this is as good as down
const LEAST = 0.12;   // rad: a turn smaller than this takes no step

/** How many steps a turn of `by` rad takes, at most `angle` rad of it to a step; the feet end side by side. */
export const stepsFor = (by, angle) => (Math.abs(by) < LEAST ? 0 : Math.max(2, Math.ceil(Math.abs(by) / angle - 1e-6)));

/** The two feet, [left, right], each with the way it points on the floor (rad). */
export function makeFeet() {
  let feet = null;   // while they do not simply go with the body
  let lifted = [0, 0];   // how high each was when a turn was broken off, on its way down
  let height = [0, 0];
  let turn = null;   // { n, yawAt(0..1), from: [left, right], first }

  const sinking = (dt) => { lifted = lifted.map((h) => h * Math.exp(-dt / 0.06)); };

  return {
    /** They stand under the body at once. */
    reset() { feet = null; turn = null; lifted = [0, 0]; height = [0, 0]; },
    /** A turn begins: `yawAt(x)` is where the body faces x of the way through its time; `walked`: how high the walk has each foot, 1 a step. */
    begin(n, by, yawAt, walked = [0, 0]) {
      const now = yawAt(0);
      lifted = height.map((h, i) => Math.max(h, walked[i]));
      // the foot on the side it turns to opens the way, unless the other is up already
      const side = by > 0 ? 0 : 1;
      turn = { n, yawAt, first: lifted[1 - side] > Math.max(lifted[side], UP) ? 1 - side : side, from: feet ?? [now, now] };
    },
    /** x of the way through the turn: for each foot { turn: rad off the way the body faces, up: 0..1 }. */
    at(x, yaw, dt) {
      const { n, yawAt, first, from } = turn;
      const landed = [...from], up = [0, 0], p = Math.min(1, x) * n;
      for (let i = 0; i < n && p > i; i++) {
        const foot = (first + i) % 2, w = Math.min(1, (p - i) / IN_AIR);
        // down where the body will be half way through the time it carries it
        const to = i >= n - 2 ? yawAt(1) : yawAt((i + 1.5 + (1 - IN_AIR) / 2) / n);
        landed[foot] += wrap(to - landed[foot]) * smooth(w);
        up[foot] = w < 1 ? Math.sin(Math.PI * w) : 0;
      }
      feet = landed;
      sinking(dt);
      height = up.map((h, i) => Math.max(h, lifted[i]));
      return landed.map((a, i) => ({ turn: wrap(a - yaw), up: height[i] }));
    },
    /** No turn under way: what is left of it goes over into the way the body faces. */
    ease(dt, yaw) {
      if (turn) { turn = null; lifted = height; }
      if (!feet) return null;
      sinking(dt);
      height = lifted;
      feet = feet.map((a) => yaw + wrap(a - yaw) * Math.exp(-dt / 0.08));
      const off = feet.map((a, i) => ({ turn: wrap(a - yaw), up: height[i] }));
      if (off.every((f) => Math.abs(f.turn) < 1e-3 && f.up < 1e-3)) this.reset();
      return off;
    },
  };
}
