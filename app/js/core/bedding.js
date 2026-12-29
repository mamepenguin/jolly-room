// Into the bed under its quilt and out again, as moves of the walk (locomotion.js): beside the bed it folds the
// quilt down with both hands, pushes it on to the foot as it turns its back to the bed, lies down, sits up for it and
// draws it over itself lying back; waking it pushes it down again, gets up and makes the bed.
// The quilt (room.quilt, studio/quilt.js) goes with the hands.
//
// behaviour pack "motion.walk.quilt": { reach: rad of arm.lift with the hands on the quilt beside the bed, step: m it stands nearer the foot
// to make the bed, back: m farther from the bed than the room pack's stand it does all that, seat: m nearer the pillow than the room pack's perch it sits down }
import { STAGES } from '../studio/quilt.js';

const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
const CURL = 0.6, SIT = 0.45;         // rad: how far it sits up in bed, by its back and all of it
const SLIDE = 0.18;                    // m it comes down the bed for that
const CLEAR = 0.55;                    // how far up the bed it moves from the quilt to turn, in parts of SLIDE
const ASIDE = 0.6;                     // rad its arms are farther out lying on the bed
const FEET = 0.2;                      // how far it draws its feet in, in the units of the character
const sm = (a, b, t) => { const x = clamp((t - a) / (b - a)); return x * x * (3 - 2 * x); };

/** @param foot  -1 where the foot of the bed is to the right of one who stands before it, 1 to the left */
export function makeBedding({ quilt, walking, foot, character }) {
  const Q = walking.quilt;
  if (!quilt || !Q) return null;
  const on = (stage, t) => { const { grab, free, dur } = STAGES[stage]; return [sm(0, grab, t) * (1 - sm(free, dur ?? free + 0.45, t)), sm(grab, free, t)]; };
  // standing, the hand towards the head of the bed
  const head = foot < 0 ? 0 : 1;
  let beside = 0;         // 0-1: it holds its hands before it on the way past the quilt
  let curled = 0;         // 0-1: how far it is still up from pushing the quilt down
  let spread = 0;         // 0-1: how far its arms lie beside it
  let hold = 0;           // 0-1: how far its hands are on the quilt, lying
  // its legs stay down as it sits up
  const sitUp = (k, ch, legs, down = k) => {
    ch['spine.pitch'] = (ch['spine.pitch'] ?? 0) + CURL * k; ch['body.pitch'] = (ch['body.pitch'] ?? 0) + SIT * k; ch['body.y'] = (ch['body.y'] ?? 0) - SLIDE * down;
    character.poseState.legPitch = legs - SIT * k;
  };
  const RISE = 1.1;       // s, from there until it sits
  // up: 0-1 the quilt drawn up; down: 0-1 its hands laid on the edge of it, from above
  const holds = (ch, arms, on, up, down) => { hold = on; arms.forEach((l) => {
    const add = (c, v) => { ch[c] = (ch[c] ?? 0) + v * on; }, a = l.split('.')[0];
    add(l, 0.45 + 0.75 * up - 1.6 * down); add(`${a}.out`, -0.1 * (1 - up) + 0.4 * down); add(`${a.replace('arm', 'elbow')}.bend`, 0.1 + 0.3 * up + 1.5 * down);
  }); };
  return {
    /** It is somewhere else at once, with nothing left of what it did. */
    reset() { beside = 0; curled = 0; spread = 0; hold = 0; },
    step: Q.step, seat: Q.seat, back: Q.back ?? 0, foot,
    /** Lying uncovered it has its arms beside it, not under the hands folded on the belly of its pose. k: 0-1 how far it lies; every frame, after pose() and sleep(). */
    aside(dt, ch, arms, k) {
      const to = k * (1 - hold); hold = 0;
      spread += clamp(to - spread, -dt / 0.8, dt / 0.8);
      for (const l of arms) { const o = `${l.split('.')[0]}.out`; ch[o] = (ch[o] ?? 0) + ASIDE * sm(0, 1, spread); }
    },
    wait: (stage, more = {}) => ({ type: 'wait', bed: stage, dur: STAGES[stage].dur, last: true, ...more }),
    /** How far along the bed towards its foot it is, m, and 0-1 how much it steps. */
    along(stage, t) {
      if (stage !== 'make') return null;
      const [, k] = on(stage, t);
      return { at: Q.step * (1 - k), go: Math.sin(Math.PI * k) };
    },
    /** Waking it does not lie back between pushing the quilt down and sitting up: every frame, after pose(). legs: rad its pose has them at. */
    rise(stage, dt, ch, legs) {
      if (stage === 'push' || !curled) return;
      sitUp(sm(0, 1, curled), ch, legs, -CLEAR * sm(0, 0.5, curled));
      curled = Math.max(0, curled - dt / RISE);
    },
    /** Asleep it keeps its hands on the edge of the quilt: every frame it is covered and at rest. */
    sleep(ch, arms) { holds(ch, arms, 1, 1, 1); },
    /** Along the bed it holds its hands before it, or the arm would go through the quilt pushed together there and the post: every frame. */
    past(dt, ch, arms, by) {
      beside = clamp(beside + (by ? dt / 0.45 : -dt / STAGES.make.grab));
      if (!beside) return;
      const on = sm(0, 1, beside), add = (c, v) => { ch[c] = (ch[c] ?? 0) + v * on; };
      for (const l of arms) { const a = l.split('.')[0], e = a.replace('arm', 'elbow'); add(l, 0.55); add(`${a}.out`, -0.47); add(`${e}.bend`, 0.7); add(`${e}.in`, 0.9); }
    },
    /** Lays the move on the channels: arms, feet: the lift and leg channels, [left, right]; legs: rad its pose has them at. */
    pose(stage, t, ch, arms, feet, legs) {
      const add = (c, v) => { ch[c] = (ch[c] ?? 0) + v; };
      const [held, k] = on(stage, t);
      const arm = (i, lift, out, bend = 0) => { const l = arms[i], a = l.split('.')[0]; add(l, lift); add(`${a}.out`, out); add(`${a.replace('arm', 'elbow')}.bend`, bend); };
      if (stage === 'fold' || stage === 'make') {
        const far = stage === 'fold' ? k : 1 - k;
        arm(head, Q.reach * held, 0);
        // the hands are side by side on the edge
        arm(1 - head, (Q.reach - 0.1) * held, -0.45 * held, 0.1 * held);
        add(`${arms[1 - head].split('.')[0].replace('arm', 'elbow')}.in`, 0.6 * held);
        add('spine.pitch', 0.46 * held); add('head.pitch', 0.05 * held);
        // it turns from the head of the bed towards its foot with the quilt
        add('body.yaw', foot * (0.45 * far - 0.05) * held); add('spine.yaw', foot * (0.25 * far - 0.05) * held); add('head.yaw', 0.15 * foot * (2 * far - 1) * held);
        add('gaze.x', 0.4 * foot * (2 * far - 1) * held); add('gaze.y', -0.5 * held);
      } else if (stage === 'tuck') {
        // the hand comes back to its front before it goes down, clear of the corner of the quilt
        const { grab, free } = STAGES.tuck, up = sm(0, grab, t) * (1 - sm(free + 0.3, free + 0.97, t)), back = sm(free, free + 0.6, t);
        arm(head, (1.1 + 0.25 * back) * up, (0.2 - 0.6 * back) * up, 0.9 * back * up);
        add(`${arms[head].split('.')[0].replace('arm', 'elbow')}.in`, 0.9 * back * up);
        add('head.yaw', -0.35 * foot * held); add('spine.pitch', 0.12 * held); add('gaze.y', -0.4 * held);
      } else {
        // lying it sits up to the quilt, and lies back with it, or the other way round
        const up = stage === 'cover' ? k : 1 - k, on = stage === 'cover' ? sm(0, STAGES.cover.grab, t) : 1 - sm(STAGES.push.free, STAGES.push.dur, t);
        holds(ch, arms, on, up, stage === 'cover' ? sm(1.95, 2.75, t) : 1 - sm(0.05, STAGES.push.grab + 0.45, t));
        if (stage === 'push') curled = sm(0, STAGES.push.free, t);
        // letting go it moves back up the bed, or its feet would go through the quilt as it turns to sit
        if (stage === 'push') sitUp(k, ch, legs, k * (1 - (1 + CLEAR) * sm(1.6, STAGES.push.dur, t)));
        else sitUp((1 - up) * held, ch, legs);
        // its feet are drawn in while the quilt goes over them
        const drawn = stage === 'cover' ? sm(0.6, 0.95, t) * (1 - sm(1.5, 2.3, t)) : sm(0.3, 1.0, t) * (1 - sm(2.0, 2.5, t));
        for (const l of feet) add(`${l.split('.')[0]}.up`, FEET * drawn);
        add('head.pitch', (0.1 + 0.2 * (1 - up)) * held); add('gaze.y', -0.4 * (1 - up) * held);
        ch['eyes.open'] = stage === 'cover' ? 1 - sm(2.2, 2.9, t) : sm(0.05, 0.45, t);
      }
    },
  };
}
