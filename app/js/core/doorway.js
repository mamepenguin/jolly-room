// Out through the door of the room and in again, as moves of the walk (locomotion.js): it pushes the leaf
// open, goes out, turns round and shuts it after itself; coming in it opens it, turns round on the sill and
// pulls it shut, stepping back into the room; with something large before the belly, which the leaf would go
// through, it comes right in and shuts it with its back. The leaf (room.door, studio/door.js) hangs on the right as
// seen from the room and opens outwards, so it is the left hand's: the right one may be holding something.
//
// behaviour pack "motion.walk.door": { speed m/s, reach: rad of arm.lift with the hand at the leaf,
//   fold: [lift, out] rad of both arms between the posts }

const OUT = { porch: 1.62, stoop: 1 };   // m beyond the leaf: where it turns round, and as near as the shut leaf lets it be
const OPEN = 1.75, AJAR = 0.42;          // rad: open, and as far as it is pushed to from the stoop
const PULLED = 0.78;                     // rad: as far as it is drawn before stepping back
const ARM = 0.73;                        // m from the middle of the body to the edge of the leaf in the hand
const HAND = { side: 0.51, ahead: 0.55 };   // m from the middle of a size.js BODY to its hand on the leaf, as it faces
const STAGE = { reach: 1.15, unreach: 0.6, grab: 0.4, click: 0.5, open: 0.55, hook: 0.8, pull: 1.7, shut: 0.85, nudge: 1.1 };   // s
const ROUND = 1;                         // rad the hips go round in the time of one step, at the most
const SPARE = 0.1;                       // m on either side of the trunk between the posts
/** m from the leaf: as far in as one with something large comes before shutting it. */
export const INSIDE = 0.4;
const BEFORE = { aside: 0.12, near: 0.45, far: 0.9 };   // m: where a place to stand is before the door

const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
const sm = (a, b, t) => { const x = clamp((t - a) / (b - a)); return x * x * (3 - 2 * x); };

/**
 * null where nobody can go through: the room has no door that opens, the pack no "walk.door", or the trunk (m wide) does not fit.
 * @param floor  ([x, z]) → a point of the floor
 * @param walk, turn  the walker's own segments: walk(corners, ), turn(fromYaw, toYaw)
 * @param body  times size.js BODY: a smaller one's arm is shorter, so it stands that much nearer to the leaf and beside it
 */
export function makeDoorway({ door, walking, width, floor, walk, turn, body = 1 }) {
  const D = walking.door;
  if (!door || !D || door.opening.x1 - door.opening.x0 < width + 2 * SPARE) return null;
  const { x0, x1, z: face } = door.opening, mid = (x0 + x1) / 2, leaf = x1 - x0;
  const short = Math.max(0, 1 - body);
  // never so far to the side that the trunk would meet a post
  const aside = Math.min(HAND.side * short, (leaf - width) / 2 - SPARE), nearer = HAND.ahead * short;
  const porch = OUT.porch - nearer, stoop = OUT.stoop - nearer;
  // nearer to the free edge for its size, a smaller one lets the leaf come round later, or the edge would sweep through it
  const lag = 1.4 + 2.5 * short;
  // the hand it opens and pulls with is the one on the free side from in the room, on the hinge side from outside
  const inX = mid - aside, outX = mid + aside;
  const wait = (stage, more = {}) => ({ type: 'wait', stage, dur: STAGE[stage], ...more });
  const go = (stage, [ax, a], [bx, b], more = {}) => {
    const w = walk([floor([ax, a]), floor([bx, b])]);
    // across the doorway it slides over to its other side without turning from the way it goes
    return { ...w, stage, rate: D.speed / walking.speed, ...(ax === bx ? {} : { aside: true }), ...more };
  };
  // the feet go round a little slower than the way is walked, or they would be snatched up, and the hips no faster than the feet can follow
  const about = (stage, a, b, more = {}) => {
    const t = turn(a, b), quickest = 1.5 * Math.abs(b - a) / t.dur;   // rad/s, half way
    const follow = walking.steps ? ROUND / (walking.steps.time * quickest) : Infinity;
    return { ...t, stage, rate: Math.min(0.9 * D.speed / walking.speed, follow), ...more };
  };
  // between the posts: 1 from just before the sill to a little into the room
  const between = (z) => sm(-1, -0.62, z) * (1 - sm(0.5, 0.85, z));

  const inFront = ([x, z], cx, cz) => Math.abs(x - cx) < BEFORE.aside && z - cz > BEFORE.near && z - cz < BEFORE.far;

  const sill = [inX, face - nearer];
  return {
    /** [x, z] where it turns round on its way in. */
    sill,
    /** The places to stand of the room pack, with the one before the door where this body reaches the leaf from. */
    stands: (stand) => Object.fromEntries(Object.entries(stand).map(([place, at]) => [place, at && inFront(at, mid, face) ? [at[0] - aside, at[1] - nearer] : at])),
    /** Whether a place to stand (of stands()) is the one before the door. */
    before: (at) => inFront(at, inX, face - nearer),
    /** From before the door, at `z`, facing it: out, and the door shut. */
    out: (z) => [
      wait('reach'), go('leave', [inX, z], [outX, face - porch]), about('leave', Math.PI, 0, { outside: true }),
      wait('grab'), go('close', [outX, face - porch], [inX, face - stoop], { rate: 0.84 * D.speed / walking.speed }), wait('click', { last: true }),
    ],
    /** Thought better of with the hand at the door: it shuts again. */
    back: () => [wait('unreach', { last: true })],
    /** From outside to before the door, at `z`, facing it; `left`: 'open' with the door open still, 'near' with it just shut from the stoop; `laden`: something large is held in front. */
    in: (z, left = null, laden = false) => {
      const pull = go('pull', sill, [inX, z], { backward: true });
      return [
        ...(left === 'near' ? [go('back', [inX, face - stoop], [outX, face - porch], { backward: true })] : []),
        ...(left === 'open' ? [] : [wait('open', { put: { at: floor([outX, face - porch]), yaw: 0 } })]),
        ...(laden ? [go('in', [outX, face - porch], [inX, Math.min(z, face + INSIDE)]), wait('nudge', { last: true })] : [go('in', [outX, face - porch], sill), about('in', 0, Math.PI),
        wait('hook'), { ...pull, rate: pull.dur / STAGE.pull }, wait('shut', { last: true })]),
      ];
    },
    /**
     * How things are `t` s into a stage, for one at `z`: { angle: rad of the leaf, hand: 0-1 at the leaf, fold: 0-1, out, pitch }.
     * was: the same of the frame before; from: of the last frame of the stage before
     */
    at(stage, t, z, was, from) {
      const d = z - face, now = { angle: was.angle, hand: 0, fold: 0, out: 0, pitch: 0 };
      if (stage === 'reach') {
        now.hand = sm(0, 0.6, t); now.pitch = 0.06 * now.hand;
        now.angle = OPEN * sm(0.75, 1.7, t);
      } else if (stage === 'unreach') {
        now.hand = from.hand * (1 - sm(0.3, 0.6, t)); now.pitch = 0.06 * now.hand;
        now.angle = from.angle * (1 - sm(0, 0.4, t));
      } else if (stage === 'leave') {
        now.hand = 1 - sm(0.25, 0.8, t);
        now.fold = Math.max(sm(0.1, 0.7, t) * (d > 0.4 ? 1 : 0), sm(0, 0.4, t) * between(d));
        now.angle = OPEN * sm(0.75, 1.7, t + STAGE.reach);
      } else if (stage === 'grab') {
        now.hand = sm(0, 0.38, t); now.pitch = 0.08 * now.hand;
      } else if (stage === 'close') {
        const f = clamp((-d - stoop) / (porch - stoop));
        now.hand = 0.75 + 0.25 * f; now.out = -0.25 * (1 - f); now.pitch = 0.08;
        now.angle = Math.min(was.angle, AJAR + (OPEN - AJAR) * f ** lag);
      } else if (stage === 'click') {
        const left = 1 - sm(0, 0.3, t);
        now.hand = 0.75 * left; now.out = -0.25 * left; now.pitch = 0.08 * left;
        now.angle = from.angle * (1 - sm(0, 0.38, t));
      } else if (stage === 'open') {
        now.hand = 1 - sm(0.5, 1, t);
        now.angle = OPEN * sm(0, 0.95, t);
      } else if (stage === 'in') {
        now.hand = from.hand * (1 - sm(0, 0.45, t)); now.fold = between(d);
        now.angle = Math.max(was.angle, OPEN * sm(0, 0.95, t + STAGE.open));
      } else if (stage === 'hook') {
        now.hand = sm(0, 0.45, t); now.fold = from.fold * (1 - sm(0, 0.4, t)); now.pitch = 0.16 * now.hand;
        now.angle = from.angle - (from.angle - PULLED) * sm(0.25, 0.8, t);
      } else if (stage === 'pull') {
        // where a BODY-sized one would be with its hand at the same point of the leaf
        const whole = d + nearer, k = clamp(whole / 0.62);
        now.hand = 1; now.out = 0.02; now.pitch = 0.16 * (1 - k);
        now.angle = Math.min(was.angle, Math.max(0.05, Math.asin(clamp((ARM - whole - 0.06 * k) / leaf))));
      } else if (stage === 'nudge') {
        now.fold = from.fold * (1 - sm(0, 0.4, t));
        now.pitch = -0.13 * sm(0.1, 0.4, t) * (1 - sm(0.55, 1, t));
        now.angle = from.angle * (1 - sm(0.3, 0.8, t));
      } else if (stage === 'shut') {
        now.hand = 1 - sm(0.25, 0.8, t); now.out = 0.02 * now.hand;
        now.angle = from.angle * (1 - sm(0, 0.15, t));
      }
      return now;
    },
    /** Lays it on the channels: arms: [left, right] lift channels. */
    pose(now, ch, arms) {
      const add = (c, v) => { ch[c] = (ch[c] ?? 0) + v; };
      const [left, right] = arms.map((lift) => ({ lift, out: lift.replace('.lift', '.out') }));
      const swing = (a, w) => { if (a.lift in ch) ch[a.lift] *= 1 - w; };
      swing(left, Math.max(now.hand, now.fold)); swing(right, now.fold);
      add(left.lift, D.reach * now.hand * (1 - now.fold) + D.fold[0] * now.fold);
      add(right.lift, D.fold[0] * now.fold);
      add(left.out, D.fold[1] * now.fold + now.out);
      add(right.out, D.fold[1] * now.fold);
      add('body.pitch', now.pitch);
    },
  };
}

/** Nobody at the door. */
export const SHUT = { angle: 0, hand: 0, fold: 0, out: 0, pitch: 0 };
