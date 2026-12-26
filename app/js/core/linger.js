// Holding a prop through an activity, as the behaviour pack's "linger" lists it: the clip is taken,
// kept with a gesture now and then, put down, and after a rest taken again.
//   motion.activities.<id>.linger, or ways[].motion.linger:
//     [{ clip (with "keep", animator.js), weight, for: [s, s], every: [s, s], rest: [s, s],
//        pick: [[clip, weight, when?], ...] }]
//   "pick" may name an errand that carries the prop (director.js)
//   a clip of "pick" that moves the arms holding the prop, or the prop, says "with": slot
import { sampleClip } from './animator.js';
import { holdWindows, EASE } from './reach.js';
import { holdsOf } from './roles.js';

// seconds from the start of an activity to the first take
const FIRST = [1, 3];
const SPANS = ['for', 'every', 'rest'];
const ANGLES = new Set(['body.yaw', 'body.roll', 'body.pitch']);

/**
 * The stages and timers of one character. Draws from `random` only while there is a linger list;
 * times are the caller's.
 */
export function makeLinger({ random }) {
  const between = ([a, b]) => a + random() * (b - a);
  let list = null;      // the activity's entries
  let activity = null, key = null;
  let entry = null;     // the one taken; kept through its rest
  let stage = 'rest';
  let next = null;      // when to take again; null: a short while after the next time it is free
  let until = 0;        // when the holding has lasted long enough
  let nextGesture = 0;
  let moved = false;    // the activity changed since the take: the old entry's rest does not apply
  let marks = {};

  const rest = () => { stage = 'rest'; moved = false; };

  return {
    /** The activity now: its entries (or none), its id and a key of the way and place it is done in. */
    arm(entries, id, at) {
      if (id !== activity) marks = {};
      if (at !== key) { next = null; moved = stage !== 'rest'; }
      list = entries?.length ? entries : null;
      activity = id;
      key = at;
    },
    /** The entry to take now, or null. */
    take(t) {
      if (!list || stage !== 'rest') return null;
      next ??= t + between(FIRST);
      if (t < next) return null;
      let r = random() * list.reduce((s, e) => s + e.weight, 0);
      entry = list.find((e) => (r -= e.weight) <= 0) ?? list[list.length - 1];
      stage = 'take';
      return entry;
    },
    kept(t) {
      stage = 'keep';
      until = t + between(entry.for);
      nextGesture = t + between(entry.every);
    },
    /** True once the holding has lasted its time. */
    over: (t) => stage === 'keep' && t >= until,
    gestureDue: (t) => stage === 'keep' && t >= nextGesture,
    /** The next gesture waits "every" from now. */
    gestureDone(t) { if (stage === 'keep') nextGesture = t + between(entry.every); },
    putting() { stage = 'put'; },
    /** The prop is put down and the clip has ended. */
    down(t) {
      next = moved || !list ? null : t + between(entry.rest);
      rest();
    },
    /** The clip was cut short: the prop is at rest already. */
    cut() {
      if (stage === 'rest') return;
      next = null;
      rest();
    },
    mark(name) { if (list || stage !== 'rest') marks = { ...marks, [name]: (marks[name] ?? 0) + 1 }; },
    get stage() { return stage; },
    get entry() { return entry; },
    /** { clip, stage, marks }, or null when the activity has no linger and nothing is held. */
    get state() {
      if (!list && stage === 'rest') return null;
      const clip = (stage === 'rest' && !list.includes(entry) ? list[0] : entry).clip;
      return { clip, stage, marks: { ...marks } };
    },
  };
}

/**
 * Throws on "keep", "with", "marks" and "linger" the motion cannot play, naming the place in the pack.
 * @param condition  (when, at) => void, throws on a pick's condition
 */
export function checkLinger({ behavior, character, condition }) {
  const M = behavior.motion;
  const where = `behaviour pack ${behavior.id}`;
  const fail = (at, what) => { throw new Error(`${where}: ${at} ${what}`); };
  const slots = Object.keys(M.props ?? {});
  const holds = holdsOf(M);

  for (const [name, c] of Object.entries(M.clips)) {
    if (c.keep !== undefined) checkKeep(c, holds[name], `motion.clips.${name}.keep`, fail);
    if (c.with !== undefined) checkWith(c, slots, `motion.clips.${name}`, fail);
    for (const [mark, at] of Object.entries(c.marks ?? {})) {
      if (!(at >= 0 && at <= c.length)) fail(`motion.clips.${name}.marks.${mark}`, 'is a time within the clip');
    }
  }

  const armsOf = (slot) => (M.props[slot].hand === 'both' ? ['R', 'L'] : [M.props[slot].hand]);
  const parts = character.rig?.parts ?? {};
  const armParts = (slot) => armsOf(slot).flatMap((h) => {
    const arm = character.reach?.arms?.[h];
    return arm ? [arm, ...Object.keys(parts).filter((p) => parts[p].with === arm)] : [];
  });

  const entryList = (list, at, actions) => {
    if (!Array.isArray(list)) fail(at, 'is a list');
    list.forEach((e, i) => {
      const here = `${at}[${i}]`;
      const clip = M.clips[e?.clip];
      if (!clip?.keep) fail(`${here}.clip`, `"${e?.clip}" is a clip of motion.clips with "keep"`);
      if (actions?.pick.some(([n]) => n === e.clip)) fail(`${here}.clip`, `"${e.clip}" is in actions.pick too: a rest would take it again`);
      if (!(e.weight > 0)) fail(`${here}.weight`, 'is a number > 0');
      for (const k of SPANS) {
        const v = e[k];
        if (!Array.isArray(v) || v.length !== 2 || !(v[0] > 0) || !(v[1] >= v[0])) fail(`${here}.${k}`, 'is [min s, max s]');
      }
      const held = holds[e.clip];
      for (const slot of held) {
        for (const h of armsOf(slot)) if (!character.reach?.arms?.[h]) fail(`${here}.clip`, `"${e.clip}" needs reach.arms.${h} of character pack ${character.id}`);
      }
      if (!Array.isArray(e.pick) || !e.pick.length) fail(`${here}.pick`, 'is a list of gestures');
      gestures(e.pick, `${here}.pick`, e.clip, held);
    });
  };
  const gestures = (list, at, holder, held, away = false) => {
    list.forEach(([name, weight, when], j) => {
      const g = M.clips[name], spot = `${at}[${j}]`, errand = !away && M.errands?.[name];
      if (errand) {
        if (g) fail(spot, `"${name}" is both a clip and an errand`);
        if (held.length !== 1 || errand.carry !== held[0]) fail(spot, `"${name}" is an errand without "carry": "${held.join(', ')}", which "${holder}" holds`);
        if (!(weight > 0)) fail(spot, 'weight must be > 0');
        condition(when, `${where}: ${spot}`);
        if (!Array.isArray(errand.pick) || !errand.pick.length) fail(`motion.errands.${name}.pick`, 'is a list of gestures');
        gestures(errand.pick, `motion.errands.${name}.pick`, holder, held, true);
        return;
      }
      if (!g?.length || g.loop) fail(spot, `"${name}" is a clip with a length`);
      if (holds[name]?.length) fail(spot, `"${name}" takes a prop`);
      if (!(weight > 0)) fail(spot, 'weight must be > 0');
      condition(when, `${where}: ${spot}`);
      if (g.with !== undefined && !held.includes(g.with)) fail(spot, `"${name}" is "with" ${g.with}, which "${holder}" does not hold`);
      for (const ch of Object.keys(g.tracks ?? {})) {
        const part = ch.slice(0, ch.indexOf('.'));
        const slot = held.find((s) => s === part || armParts(s).includes(part));
        if (slot && g.with !== slot) fail(spot, `"${name}" moves ${ch} while ${slot} is held: it needs "with": "${slot}"`);
      }
    });
  };

  for (const [id, a] of Object.entries(M.activities)) {
    if (a.linger !== undefined) entryList(a.linger, `motion.activities.${id}.linger`, a.actions);
  }
  // a way's "motion" goes over the activity's, key by key (roles.js)
  for (const a of behavior.activities) {
    (a.ways ?? []).forEach((w, i) => {
      const merged = { ...M.activities[a.id], ...w.motion };
      const own = w.motion?.linger !== undefined;
      if (merged.linger !== undefined && w.motion) entryList(merged.linger, own ? `activities "${a.id}".ways[${i}].motion.linger` : `motion.activities.${a.id}.linger (activities "${a.id}".ways[${i}])`, merged.actions);
    });
  }
}

function checkKeep(clip, held, at, fail) {
  const [a, b] = Array.isArray(clip.keep) ? clip.keep : [];
  if (!Array.isArray(clip.keep) || clip.keep.length !== 2 || !(a > 0 && b > a && b < clip.length)) fail(at, 'is [a, b] with 0 < a < b < length');
  if (!held?.length) fail(at, 'is for a clip that holds a prop');
  for (const slot of held) {
    const keys = clip.tracks[`${slot}.hold`];
    const win = holdWindows(keys);
    if (!win || a < win.pick[1] + EASE - 1e-9) fail(at, `starts ${EASE} s after ${slot} is taken, or later`);
    if (b > win.put[0] - EASE + 1e-9) fail(at, `ends ${EASE} s before ${slot} is put back, or earlier`);
    for (let t = a; t <= b; t += 0.05) {
      if (sampleClip({ tracks: { hold: keys } }, t).hold < 1 - 1e-6) fail(at, `holds ${slot} from ${a} to ${b}`);
    }
  }
}

function checkWith(clip, slots, at, fail) {
  if (!slots.includes(clip.with)) fail(`${at}.with`, `is a slot of motion.props: ${slots.join(', ')}`);
  const start = sampleClip(clip, 0), end = sampleClip(clip, clip.length);
  for (const ch of Object.keys(clip.tracks ?? {})) {
    if (ch === `${clip.with}.hold`) fail(`${at}.tracks.${ch}`, 'is not for a gesture to write');
    const d = end[ch] - start[ch];
    if (Math.abs(ANGLES.has(ch) ? Math.atan2(Math.sin(d), Math.cos(d)) : d) > 1e-4) fail(`${at}.tracks.${ch}`, 'ends as it starts');
  }
}
