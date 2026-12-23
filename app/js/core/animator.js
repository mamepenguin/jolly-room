// Plays the behaviour pack's clips on rig channels (rig.js). A clip:
//   { "length": s, "loop": bool, "fade": s, "tracks": { "<channel>": track } }
// A track is a number (held), keyframes [[t, v], ...] (smooth, at rest speed at both ends and
// through every key's neighbours), or { "base": v, "waves": [[amplitude, rad/s, phase], ...] }.
// One looping base clip runs under at most one action clip; an action replaces the base on the
// channels it has, faded in and out.

const smooth = (x) => x * x * (3 - 2 * x);
const ANGLE_CHANNELS = new Set(['body.yaw', 'body.roll', 'body.pitch']);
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

function sampleTrack(track, t) {
  if (typeof track === 'number') return track;
  if (Array.isArray(track)) return keyframes(track, t);
  let v = track.base ?? 0;
  for (const [a, w, p] of track.waves ?? []) v += a * Math.sin(w * t + (p ?? 0));
  return v;
}

/** Throws on a clip the animator cannot play, naming the clip and channel. */
export function checkClip(name, clip, channels) {
  const where = `behaviour pack: clips.${name}`;
  if (!clip.loop && !(clip.length > 0)) throw new Error(`${where}: an action clip needs "length" > 0`);
  for (const [ch, track] of Object.entries(clip.tracks ?? {})) {
    if (!channels.includes(ch)) throw new Error(`${where}: channel "${ch}" is not one of the rig's (${channels.join(', ')})`);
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
 */
export function makeAnimator(clips, restOf = () => 0, tied = []) {
  let base = null, baseT = 0;           // { name, clip }
  let prev = null, prevT = 0, cross = 1; // the base being faded out
  let action = null;                     // { name, clip, t, onEnd }
  let fading = [];                       // actions stopped or replaced: { ...action, out, outLen }
  const CROSS = 0.8;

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
    /** Plays an action; `bend(t, values)` may change its sampled values (reach.js). */
    play(name, onEnd, bend = null) {
      fadeOut();
      action = { name, clip: clipOf(name), t: 0, onEnd, bend };
    },
    /** Ends the action, fading it out. */
    stop() {
      fadeOut();
      action = null;
    },
    /** Ends the action and any fading out at once (the base stays). */
    cut() {
      if (action) action.onEnd?.(false);
      action = null;
      fading = [];
    },
    get action() { return action?.name ?? null; },
    get base() { return base?.name ?? null; },
    /** Advances by dt and returns the channel values. */
    update(dt) {
      const out = {};
      baseT += dt; prevT += dt;
      cross = Math.min(1, cross + dt / CROSS);
      if (base) sampleClip(base.clip, baseT, out);
      if (cross < 1) {
        const old = prev ? sampleClip(prev.clip, prevT) : {};
        const w = smooth(cross);
        for (const ch of new Set([...Object.keys(old), ...Object.keys(out)])) out[ch] = lerpChannel(ch, old[ch] ?? restOf(ch), out[ch] ?? restOf(ch), w);
      } else prev = null;
      for (const f of fading) {
        f.t += dt; f.out += dt;
        blend(out, f, 1 - smooth(Math.min(1, f.out / f.outLen)));
      }
      fading = fading.filter((f) => f.out < f.outLen && f.t < f.clip.length);
      if (action) {
        action.t += dt;
        blend(out, action, 1);
        if (action.t >= action.clip.length) {
          const done = action;
          action = null;
          done.onEnd?.(true);
        }
      }
      return out;
    },
    reset() { base = null; prev = null; action = null; fading = []; cross = 1; },
  };

  function fadeOut() {
    if (!action) return;
    action.onEnd?.(false);
    fading.push({ ...action, out: 0, outLen: action.clip.fade ?? 0.4 });
  }

  // an action over `out`, weighted by its own fade in and out, times `k`
  function blend(out, a, k) {
    const { clip, t } = a;
    const fade = clip.fade ?? 0.4;
    const w = k * smooth(Math.min(1, t / fade, Math.max(0, (clip.length - t) / fade)));
    const values = sampleClip(clip, Math.min(t, clip.length));
    a.bend?.(Math.min(t, clip.length), values);
    for (const { of, are } of tied) if (of.every((ch) => ch in values) && !are.some((ch) => ch in values)) for (const ch of are) if (ch in out) values[ch] = restOf(ch);
    for (const [ch, v] of Object.entries(values)) out[ch] = lerpChannel(ch, out[ch] ?? restOf(ch), v, w);
  }
}
