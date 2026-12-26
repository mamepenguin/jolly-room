// A loop that goes on for a while under the gestures, as humming does:
//   motion.activities.<id>.layers, or ways[].motion.layers:
//     [{ clip (a loop), weight, for: [s, s], rest: [s, s], when? }]
// Where an action or a gesture needs a part that does one thing at a time (flow.js), the layer lets go
// of that part and takes it again after; elsewhere it adds to what the activity's own loop does.
import { sampleClip } from './animator.js';

const FADE = 0.8;    // s, in and out, of a clip without "fade"
const YIELD = 0.35;  // s to let go of a part, and to take it again

const smooth = (x) => x * x * (3 - 2 * x);
const toward = (v, goal, step) => (v < goal ? Math.min(goal, v + step) : Math.max(goal, v - step));

export function checkLayers({ behavior, condition }) {
  const M = behavior.motion, where = `behaviour pack ${behavior.id}`;
  const list = (entries, at) => {
    if (entries === undefined) return;
    const fail = (what) => { throw new Error(`${where}: ${what}`); };
    if (!Array.isArray(entries)) fail(`${at} is a list`);
    entries.forEach((e, i) => {
      const here = `${at}[${i}]`, clip = M.clips[e?.clip];
      if (!clip?.loop) fail(`${here}.clip "${e?.clip}" is a loop of motion.clips`);
      if (Object.keys(clip.tracks ?? {}).some((ch) => M.props?.[ch.split('.')[0]])) fail(`${here}.clip "${e.clip}" moves a prop`);
      if (!(e.weight > 0)) fail(`${here}.weight is a number > 0`);
      for (const [k, least] of [['for', 0.1], ['rest', 0]]) {
        const v = e[k];
        if (!Array.isArray(v) || v.length !== 2 || !(v[0] >= least) || !(v[1] >= v[0]) || !Number.isFinite(v[1])) fail(`${here}.${k} is [min s, max s]`);
      }
      condition(e.when, `${where}: ${here}`);
    });
  };
  for (const [id, a] of Object.entries(M.activities)) list(a.layers, `motion.activities.${id}.layers`);
  for (const a of behavior.activities) for (const w of a.ways ?? []) list(w.motion?.layers, `activities.${a.id}.${w.id}.motion.layers`);
}

/** `alone`: the parts that do one thing at a time, as sets; `random` is drawn from only while there are layers. */
export function makeLayers({ clips, alone, restOf, random }) {
  const between = ([a, b]) => a + random() * (b - a);
  const partOf = (ch) => ch.slice(0, ch.indexOf('.'));
  const groupOf = (ch) => alone.findIndex((parts) => parts.has(partOf(ch)));
  let list = null, key = null;
  let next = null;       // when the next one begins; null: not worked out yet
  let on = null;         // { entry, until }
  let playing = [];      // { clip, t, w, going, held: { group: 0-1 } }, the last one the one that is on

  const start = (entry, t) => {
    on = { entry, until: t + between(entry.for) };
    playing = [...playing, { clip: clips[entry.clip], t: 0, w: 0, going: true, held: {} }];
  };
  const end = () => { on = null; playing = playing.map((p) => ({ ...p, going: false })); };

  return {
    get name() { return on?.entry.clip ?? null; },
    /** The way now: its layers (or none) and a key of the way and its place. */
    arm(entries, at) {
      if (at !== key) { end(); next = null; }
      list = entries?.length ? entries : null;
      key = at;
      if (!list && on) end();
    },
    /** All of it off at once. */
    cut() { on = null; playing = []; next = null; },
    /** Advances dt; `may`: whether it goes on now; `over`: the clips over it. Returns the name of one that begins. */
    update(t, dt, may, over, fits) {
      if (on && (!may || t >= on.until)) { next = t + between(on.entry.rest); end(); }
      let begun = null;
      if (may && list && !on) {
        next ??= t + random() * Math.min(...list.map((e) => e.rest[0]));
        const ok = t >= next ? list.filter((e) => fits(e.when)) : [];
        if (ok.length) {
          let r = random() * ok.reduce((s, e) => s + e.weight, 0);
          const entry = ok.find((e) => (r -= e.weight) <= 0) ?? ok.at(-1);
          start(entry, t);
          begun = entry.clip;
        }
      }
      const taken = new Set(over.flatMap((name) => Object.keys(clips[name].tracks ?? {}).map(groupOf)));
      playing = playing.map((p) => ({
        ...p, t: p.t + dt, w: toward(p.w, p.going ? 1 : 0, dt / (p.clip.fade ?? FADE)),
        held: Object.fromEntries(alone.map((_, g) => [g, toward(p.held[g] ?? (taken.has(g) ? 0 : 1), taken.has(g) ? 0 : 1, dt / YIELD)])),
      })).filter((p) => p.going || p.w > 0);
      return begun;
    },
    /** Lays them over the loop's channel values. */
    apply(out) {
      for (const p of playing) for (const [ch, v] of Object.entries(sampleClip(p.clip, p.t))) {
        const g = groupOf(ch), w = smooth(p.w) * (g < 0 ? 1 : smooth(p.held[g]));
        const was = out[ch] ?? restOf(ch);
        out[ch] = g < 0 ? was + w * v : was + w * (v - was);
      }
    },
  };
}
