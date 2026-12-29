// Plays the behaviour pack's clips on rig channels (rig.js). A clip:
//   { "length": s, "loop": bool, "fade": s, "tracks": { "<channel>": track } }
// A track is a number (held), keyframes [[t, v], ...] (smooth, at rest speed at both ends and
// through every key's neighbours), or { "base": v, "waves": [[amplitude, rad/s, phase], ...] }.
// One looping base clip runs under at most one action clip; an action replaces the base on the
// channels it has, faded in and out.
// An action played with "keep" stops at its clip's "keep": [a, b] until released, then moves from
// its pose at a to its pose at b and plays on. One gesture clip can run over an action, kept or not,
// adding only how far it has moved from its own first pose.
// A clip with "stow": t can run between the two, stopping at t until let go: a kept thing put under
// the arm for a walk.
//   "marks": { name: t }   reported as the clip passes t
//   "alive": { "<channel>": { "base", "waves" } }   added to the pose while the clip is kept: one who holds a thing
//                          breathes, and looks over it. A channel the gesture over it moves is left to the gesture.

const smooth = (x) => x * x * (3 - 2 * x);
const ANGLE_CHANNELS = new Set(['body.yaw', 'body.roll', 'body.pitch', 'legL.turn', 'legR.turn']);
const wrapAngle = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const lerpChannel = (ch, from, to, w) => (ANGLE_CHANNELS.has(ch) ? from + wrapAngle(to - from) * w : from * (1 - w) + to * w);

function keyframes(keys, t) {
  if (t <= keys[0][0]) return keys[0][1];
  const last = keys[keys.length - 1];
  if (t >= last[0]) return last[1];
  let i = 1;
  while (keys[i][0] < t) i++;
  const [t0, v0] = keys[i - 1], [t1, v1] = keys[i];
  const u = (t - t0) / (t1 - t0);
  // cubic Hermite with Catmull-Rom slopes; the first and last keys stand still
  const slope = (j) => (j <= 0 || j >= keys.length - 1 ? 0
    : (keys[j + 1][1] - keys[j - 1][1]) / (keys[j + 1][0] - keys[j - 1][0]));
  const m0 = slope(i - 1) * (t1 - t0), m1 = slope(i) * (t1 - t0);
  const u2 = u * u, u3 = u2 * u;
  return (2 * u3 - 3 * u2 + 1) * v0 + (u3 - 2 * u2 + u) * m0 + (-2 * u3 + 3 * u2) * v1 + (u3 - u2) * m1;
}

export function sampleTrack(track, t) {
  if (typeof track === 'number') return track;
  if (Array.isArray(track)) return keyframes(track, t);
  let v = track.base ?? 0;
  for (const [a, w, p] of track.waves ?? []) v += a * Math.sin(w * t + (p ?? 0));
  return v;
}

// s: from one loop to the next
export const CROSS = 0.8;
// seconds: the slowdown before keep[0] (half of it clip time), the move from keep[0]'s pose to
// keep[1]'s, and the fade of a gesture dropped early
const SLOW = 0.4;
const RELEASE = 0.6;
const DROP = 0.3;
// s for what goes on in a kept pose to come in, and to go
const LIVE = 0.8;
// a "with" gesture carries the prop, as far as from the chest to the mouth: its fade is as long as a move there
const DROP_WITH = 1.9;

/** Throws on a clip the animator cannot play, naming the clip and channel. */
export function checkClip(name, clip, channels) {
  const where = `behaviour pack: clips.${name}`;
  if (!clip.loop && !(clip.length > 0)) throw new Error(`${where}: an action clip needs "length" > 0`);
  const known = (ch) => { if (!channels.includes(ch)) throw new Error(`${where}: channel "${ch}" is not one of the rig's (${channels.join(', ')})`); };
  if (clip.alive !== undefined && !clip.keep) throw new Error(`${where}: "alive" is for a clip with "keep"`);
  for (const [ch, track] of Object.entries(clip.alive ?? {})) {
    known(ch);
    if (!Array.isArray(track?.waves)) throw new Error(`${where}.alive.${ch}: { base, waves }`);
  }
  for (const [ch, track] of Object.entries(clip.tracks ?? {})) {
    known(ch);
    if (Array.isArray(track)) {
      if (!track.length || track.some((k, i) => !Array.isArray(k) || k.length !== 2 || (i && k[0] <= track[i - 1][0]))) {
        throw new Error(`${where}.tracks.${ch}: keys are [[t, v], ...] with t going up`);
      }
    } else if (typeof track !== 'number' && !(typeof track === 'object' && Array.isArray(track.waves ?? []))) {
      throw new Error(`${where}.tracks.${ch}: a number, [[t, v], ...] or { base, waves }`);
    }
  }
}

export function sampleClip(clip, t, out = {}) {
  for (const [ch, track] of Object.entries(clip.tracks ?? {})) out[ch] = sampleTrack(track, t);
  return out;
}

/**
 * @param {Record<string, object>} clips  the behaviour pack's clips
 * @param {(channel: string) => number} restOf  a channel's value when no clip sets it
 * @param {{of: string[], are: string[]}[]} tied  when an action moves all of `of`, `are` go to rest unless it moves them too
 * @param {(mark: string) => void} onMark  a clip passed one of its "marks"
 */
export function makeAnimator(clips, restOf = () => 0, tied = [], onMark = () => {}) {
  let base = null, baseT = 0;           // { name, clip }
  let prev = null, prevT = 0, cross = 1; // the base being faded out
  let action = null;                     // { name, clip, t, onEnd }
  let fading = [];                       // actions stopped or replaced: { ...action, out, outLen }
  let gesture = null;                    // { name, clip, t, skip, from, onEnd }
  let stowed = null;                     // a gesture that stops at its clip's "stow": { name, clip, t, from, released }
  let dropped = [];                      // gestures dropped early: { ...gesture, out }

  const clipOf = (name) => {
    const c = clips[name];
    if (!c) throw new Error(`clip "${name}" is not in the behaviour pack`);
    return c;
  };

  return {
    /** The loop underneath; `over` holds tracks that take the place of the clip's own. */
    setBase(name, instant = false, over = null) {
      if ((base?.name ?? null) === name && (base?.over ?? null) === over) return;
      // from no base or to none, the fade is from or to rest; instant cuts avoid leaking the prior pose on tab jumps
      prev = instant ? null : base; prevT = baseT; cross = instant ? 1 : 0;
      const clip = name && clipOf(name);
      base = name ? { name, over, clip: over ? { ...clip, tracks: { ...clip.tracks, ...over } } : clip } : null;
      baseT = 0;
    },
    /**
     * Plays an action; `bend(t, values)` may change its sampled values (reach.js). With `keep`, a
     * clip that has "keep" stops there until release(). With `follow`, the action before it plays out
     * to its own end underneath. With `kept`, one played with `keep` begins where it stops.
     */
    play(name, onEnd, bend = null, { keep = false, follow = false, kept = false } = {}) {
      fadeOut(follow);
      const clip = clipOf(name);
      action = { name, clip, t: 0, onEnd, bend, keep: (keep && clip.keep) || null, played: 0, released: false, moved: null, lived: 0, shares: {} };
      if (kept && action.keep) action.t = action.played = action.keep[0];
    },
    /** Lets a kept action go on to its end; asked while it is still on the way, it does not stop. */
    release() { if (action?.keep) action.released = true; },
    /** Where a kept action holds the channel, 0 where it does not or none is kept. */
    held(channel) {
      const track = action?.keep && action.clip.tracks[channel];
      return track ? sampleTrack(track, action.keep[0]) : 0;
    },
    /** 'take' | 'keep' | 'put' for an action played with `keep`, else null. */
    get phase() {
      if (!action?.keep) return null;
      if (action.moved !== null) return 'put';
      if (action.t < action.keep[0]) return 'take';
      return action.released ? 'put' : 'keep';
    },
    /** Starts a gesture over the action, in place of the one under way; `skip(channel)` leaves channels alone; dropped, a `slow` one fades as its clip does. */
    gesture(name, skip = () => false, onEnd = null, slow = false) {
      dropGesture();
      const clip = clipOf(name);
      gesture = { name, clip, t: 0, skip, from: sampleClip(clip, 0), onEnd, slow };
    },
    dropGesture,
    /** Starts a clip with "stow": t over the action, stopping there until unstow(); gestures go over it. `there`: it begins where it stops. */
    stow(name, there = false) {
      const clip = clipOf(name), from = sampleClip(clip, 0), kept = action?.keep ? sampleClip(action.clip, action.keep[0]) : {};
      // where the clip begins off the pose the action is kept in: made up for by the time it stops, for that pose is one to walk in
      const off = Object.fromEntries(Object.entries(from).map(([ch, v]) => [ch, ch in kept ? v - kept[ch] : 0]));
      stowed = { name, clip, t: there ? clip.stow : 0, from, off, skip: () => false, released: false };
    },
    unstow() { if (stowed) stowed.released = true; },
    /** 'going' | 'in' | 'coming', or null when nothing is stowed. */
    get stowing() { return !stowed ? null : stowed.t < stowed.clip.stow ? 'going' : stowed.released ? 'coming' : 'in'; },
    get gesturing() { return gesture?.name ?? null; },
    /** Ends the action and the gesture over it, fading them out. */
    stop() {
      dropGesture();
      if (stowed) dropped.push({ ...stowed, out: 0 });
      stowed = null;
      fadeOut();
      action = null;
    },
    /** Ends the action and any fading out at once (the base stays). */
    cut() {
      action?.onEnd?.(false);
      gesture?.onEnd?.(false);
      action = null;
      gesture = null;
      stowed = null;
      fading = [];
      dropped = [];
    },
    get action() { return action?.name ?? null; },
    get base() { return base?.name ?? null; },
    /** Whether the action takes `channel` off 0 within the next `s` seconds. */
    soon(channel, s) {
      const track = action?.clip.tracks[channel], at = (t) => sampleClip({ tracks: { [channel]: track } }, t)[channel];
      return track !== undefined && at(action.t) < 1e-3 && at(action.t + s) > 1e-3;
    },
    /** Advances by dt and returns the channel values; `under(values)` may change the loop's before the actions go over them; `alive`: whether a kept pose is, now. */
    update(dt, under = null, alive = true) {
      const out = {};
      baseT += dt; prevT += dt;
      cross = Math.min(1, cross + dt / CROSS);
      if (base) sampleClip(base.clip, baseT, out);
      if (cross < 1) {
        const old = prev ? sampleClip(prev.clip, prevT) : {};
        const w = smooth(cross);
        for (const ch of new Set([...Object.keys(old), ...Object.keys(out)])) out[ch] = lerpChannel(ch, old[ch] ?? restOf(ch), out[ch] ?? restOf(ch), w);
      } else prev = null;
      under?.(out);
      for (const f of fading) {
        f.t += dt; f.out += dt;
        blend(out, f, 1 - smooth(Math.min(1, f.out / f.outLen)));
        live(out, f, false, dt);
      }
      fading = fading.filter((f) => f.out < f.outLen && f.t < f.clip.length);
      if (action) {
        const before = action.t;
        advance(action, dt);
        // the move from keep[0] to keep[1] skips the clip between them, marks and all
        passed(action, action.moved === null ? before : Math.max(before, action.keep[1]));
        blend(out, action, 1);
        live(out, action, alive && !stowed && action.moved === null && action.t >= (action.keep?.[0] ?? Infinity), dt);
        if (action.t >= action.clip.length) {
          const done = action;
          action = null;
          done.onEnd?.(true);
        }
      }
      for (const g of dropped) {
        g.t += dt; g.out += dt;
        overlay(out, g, 1 - smooth(Math.min(1, g.out / fadeOf(g))));
      }
      dropped = dropped.filter((g) => g.out < fadeOf(g) && g.t < g.clip.length);
      if (stowed) {
        stowed.t = stowed.released ? stowed.t + dt : Math.min(stowed.clip.stow, stowed.t + dt);
        overlay(out, stowed, 1);
        const { t: at, clip: { stow, length }, off } = stowed, k = smooth(at < stow ? at / stow : (length - at) / (length - stow));
        for (const [ch, d] of Object.entries(off)) if (d) out[ch] += k * d;
        if (stowed.t >= stowed.clip.length) stowed = null;
      }
      if (gesture) {
        const before = gesture.t;
        gesture.t += dt;
        passed(gesture, before);
        overlay(out, gesture, 1);
        if (gesture.t >= gesture.clip.length) {
          const done = gesture;
          gesture = null;
          done.onEnd?.(true);
        }
      }
      return out;
    },
    reset() { base = null; prev = null; action = null; gesture = null; stowed = null; fading = []; dropped = []; cross = 1; },
  };

  function dropGesture() {
    if (!gesture) return;
    const g = gesture;
    gesture = null;
    dropped.push({ ...g, out: 0 });
    g.onEnd?.(false);
  }

  function fadeOf(g) { return g.clip.with ? DROP_WITH : g.slow ? Math.max(DROP, g.clip.fade ?? 0) : DROP; }

  function passed({ clip, t }, before) {
    for (const [mark, at] of Object.entries(clip.marks ?? {})) if (at <= t && (at > before || before === 0)) onMark(mark);
  }

  // Clip time of a kept action follows the wall clock up to the slowdown, which is worked out from
  // the time played, so the step length does not change where it stops.
  function advance(a, dt) {
    if (!a.keep) { a.t += dt; return; }
    const [from, to] = a.keep;
    if (a.moved === null) {
      if (a.t < from) {
        a.played += dt;
        const s = a.played - (from - SLOW);
        a.t = s <= 0 ? a.played : s >= 2 * SLOW ? from : from - SLOW * (1 - s / (2 * SLOW)) ** 2;
        return;
      }
      // a prop still coming back from a dropped gesture: the two moves at once go too fast
      if (!a.released || dropped.some((g) => g.clip.with)) return;
      a.moved = 0;
    }
    if (a.moved < RELEASE) {
      a.moved += dt;
      if (a.moved >= RELEASE) a.t = to + (a.moved - RELEASE);
      return;
    }
    a.t += dt;
  }

  function fadeOut(plays = false) {
    if (!action) return;
    action.onEnd?.(false);
    fading.push({ ...action, out: 0, outLen: plays ? Infinity : action.clip.fade ?? 0.4 });
  }

  // an action over `out`, weighted by its own fade in and out, times `k`
  function blend(out, a, k) {
    const { clip, t } = a;
    const fade = clip.fade ?? 0.4;
    const w = k * smooth(Math.min(1, t / fade, Math.max(0, (clip.length - t) / fade)));
    const values = a.moved !== null && a.moved !== undefined && a.moved < RELEASE ? between(a) : at(a, Math.min(t, clip.length));
    for (const { of, are } of tied) if (of.every((ch) => ch in values) && !are.some((ch) => ch in values)) for (const ch of are) if (ch in out) values[ch] = restOf(ch);
    for (const [ch, v] of Object.entries(values)) out[ch] = lerpChannel(ch, out[ch] ?? restOf(ch), v, w);
  }

  // what goes on in the pose the action is kept in, each channel coming and going by itself
  function live(out, a, on, dt) {
    if (!a.keep || !a.clip.alive) return;
    a.lived += dt;
    for (const [ch, v] of Object.entries(sampleClip({ tracks: a.clip.alive }, a.lived))) {
      const goal = on && !(ch in (gesture?.clip.tracks ?? {})) ? 1 : 0, was = a.shares[ch] ?? 0;
      a.shares[ch] = was < goal ? Math.min(goal, was + dt / LIVE) : Math.max(goal, was - dt / LIVE);
      if (a.shares[ch]) out[ch] = (out[ch] ?? restOf(ch)) + smooth(a.shares[ch]) * v;
    }
  }

  function at({ clip, bend }, t) {
    const values = sampleClip(clip, t);
    bend?.(t, values);
    return values;
  }

  // the pose on the way from keep[0]'s to keep[1]'s
  function between(a) {
    const [from, to] = a.keep.map((t) => at(a, t));
    const u = smooth(Math.min(1, a.moved / RELEASE));
    return Object.fromEntries(Object.keys({ ...from, ...to }).map((ch) => [ch, lerpChannel(ch, from[ch] ?? restOf(ch), to[ch] ?? restOf(ch), u)]));
  }

  // a gesture over `out`: how far each channel has moved from the gesture's first pose, so a clip
  // written as poses does not pull the character out of the one it holds
  function overlay(out, g, k) {
    const { clip, t } = g;
    const fade = clip.fade ?? 0.4;
    const w = k * smooth(Math.min(1, t / fade, Math.max(0, (clip.length - t) / fade)));
    for (const [ch, v] of Object.entries(sampleClip(clip, Math.min(t, clip.length)))) {
      if (g.skip(ch)) continue;
      const d = ANGLE_CHANNELS.has(ch) ? wrapAngle(v - g.from[ch]) : v - g.from[ch];
      out[ch] = (out[ch] ?? restOf(ch)) + w * d;
    }
  }
}
