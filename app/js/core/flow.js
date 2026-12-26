// Gestures that run into each other: one beside another, one begun before the last has died away,
// and a slightly different pose to come back to after each.
//   motion.flow: { over: 0-1 how often a gesture has another beside it, next: 0-1 how often another
//                  follows it at once, settle: { head: rad, spine: rad, legs: rad } }
// Two clips go together when no part that does one thing at a time is in both: an arm or a leg with
// all that hangs on it, the eyes' lids, the mouth, a prop. Nor do two that move the whole body the
// same way: the sum leans it into the furniture. The back, the head, the gaze, the ears and the
// cheeks add up.

/** Of a clip's length: when the next one may begin, and between which the one beside it does. */
const NEXT_AT = 0.7;
const BESIDE_AT = [0.2, 0.45];
/** The most two together may lean, back and body summed (rad): further, the body reaches the desk or the wall. */
const LEAN = 0.3;
/** How many may follow the first at once. */
const IN_A_ROW = 2;
/** How often the pose stays as it was; seconds to move to a new one, and back to none. */
const STAY = 0.35;
const LAG = { to: 1.4, back: 0.5 };

const peak = (track) => (typeof track === 'number' ? Math.abs(track)
  : Array.isArray(track) ? Math.max(...track.map(([, v]) => Math.abs(v)))
    : Math.abs(track.base ?? 0) + (track.waves ?? []).reduce((s, [a]) => s + Math.abs(a), 0));
const partOf = (ch) => ch.slice(0, ch.indexOf('.'));
const moves = (clip, parts) => Object.keys(clip.tracks ?? {}).some((ch) => parts.has(partOf(ch)));

/** The parts that do one thing at a time, as sets of names: `rig` is { walk, tied } of rig.js, `props` the prop slots. */
export function aloneParts(rig, props) {
  const hung = (part) => rig.tied.filter(({ of }) => of.some((ch) => partOf(ch) === part)).flatMap(({ are }) => are.map(partOf));
  const arms = rig.walk.arms.map((ch) => new Set([partOf(ch), ...hung(partOf(ch))]));
  return { arms, alone: [...arms, ...rig.walk.legs.map((ch) => new Set([partOf(ch)])), new Set(['eyes']), new Set(['mouth']), ...props.map((p) => new Set([p]))] };
}

/** Throws on a "motion.flow" that cannot be used. */
export function checkFlow(F, where) {
  if (F === undefined || F === null) return;
  for (const k of ['over', 'next']) if (!(F[k] >= 0 && F[k] <= 1)) throw new Error(`${where}: motion.flow.${k} is 0-1`);
  for (const k of ['head', 'spine', 'legs']) if (!(Number.isFinite(F.settle?.[k]) && F.settle[k] >= 0)) throw new Error(`${where}: motion.flow.settle.${k} is a number ≥ 0`);
}

/**
 * Null without "motion.flow". `parts`: aloneParts(); `legs`: the legs' channels; `holding`: the clips that hold one; `random`: numbers of its own, so the rest is chosen as without it.
 */
export function makeFlow({ F, clips, parts: { arms, alone }, legs, holding, random }) {
  if (!F) return null;
  const armParts = new Set(arms.flatMap((s) => [...s]));
  const trunk = new Set(['body', 'spine']);
  let run = null;       // the gesture of its own under way: { name, kind, start, length, row, beside, asked }
  let goal = {}, at = {};   // the pose come back to: channel → rad; at: channel → { v, s }

  const whole = (name) => Object.keys(clips[name].tracks ?? {}).filter((ch) => partOf(ch) === 'body');
  const leans = (name, axis) => ['body', 'spine'].reduce((s, zone) => s + peak(clips[name].tracks?.[`${zone}.${axis}`] ?? 0), 0);
  const together = (a, b) => !alone.some((parts) => moves(clips[a], parts) && moves(clips[b], parts))
    && ['pitch', 'roll'].every((axis) => leans(a, axis) + leans(b, axis) <= LEAN || !leans(a, axis) || !leans(b, axis)) && !whole(a).some((ch) => whole(b).includes(ch));
  const free = (name) => clips[name]?.length > 0 && !holding.has(name) && !clips[name].with;

  return {
    random,
    together,
    get running() { return run?.name ?? null; },
    /** A gesture of its own has begun at t; `row`: how many ran into it. */
    begin(name, kind, t, row = 0) {
      const { length } = clips[name];
      const beside = free(name) && random() < F.over ? t + length * (BESIDE_AT[0] + random() * (BESIDE_AT[1] - BESIDE_AT[0])) : Infinity;
      run = { name, kind, start: t, length, row, beside, asked: false };
    },
    stop() { run = null; },
    /** True once, when one beside it is due. */
    besideDue(t) {
      if (!run || t < run.beside) return false;
      run.beside = Infinity;
      return true;
    },
    /** What may go beside it. With the hands at work, what leaves the arms and the trunk alone. */
    fitsBeside: (name, hands) => free(name) && name !== run?.name && together(run.name, name)
      && !(hands && (moves(clips[name], armParts) || moves(clips[name], trunk))),
    /** Once, near its end: { kind, row } for one to follow at once, or null. */
    nextDue(t) {
      if (!run || run.asked || t < run.start + run.length * NEXT_AT) return null;
      run.asked = true;
      return free(run.name) && run.row < IN_A_ROW && random() < F.next ? { kind: run.kind, row: run.row + 1 } : null;
    },
    /** When `name` may begin after the one under way: at once, or, needing the same arm or leg, as that one ends. */
    nextAt: (name, t) => (together(run.name, name) ? t : Math.max(t, run.start + run.length - (clips[run.name].fade ?? 0.4))),
    fitsNext: (name, beside) => free(name) && name !== run?.name && (!beside || (name !== beside && together(beside, name))),
    /** Another pose to come back to, now that a gesture is over. */
    settle() {
      if (random() < STAY) return;
      const about = (most) => (random() * 2 - 1) * most;
      const S = F.settle;
      goal = {
        'head.yaw': about(S.head), 'head.roll': about(S.head), 'head.pitch': about(S.head) / 2,
        'spine.roll': about(S.spine), 'spine.pitch': about(S.spine),
        ...Object.fromEntries(legs.map((ch) => [ch, about(S.legs)])),
      };
    },
    /** Straight again at once. */
    reset() { run = null; goal = {}; at = {}; },
    /** The pose now: `may` is "body" (all; the legs only `seated`), "head" or "none". */
    pose(may, seated, dt) {
      const allowed = (ch) => (may === 'none' ? false : ch.startsWith('head.') || (may === 'body' && (ch.startsWith('spine.') || seated)));
      at = Object.fromEntries(Object.keys({ ...at, ...goal }).map((ch) => {
        const to = allowed(ch) ? goal[ch] ?? 0 : 0;
        const { v, s } = at[ch] ?? { v: 0, s: 0 };
        const w = 2 / (allowed(ch) ? LAG.to : LAG.back), e = Math.exp(-w * dt), d = v - to, c = (s + w * d) * dt;
        return [ch, { v: to + (d + c) * e, s: (s - w * c) * e }];
      }));
      return Object.fromEntries(Object.entries(at).map(([ch, { v }]) => [ch, v]));
    },
  };
}
