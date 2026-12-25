// Gives up pixels, not frames, on a device that cannot keep up: watches the time between frames and
// lowers the share of the pixel budget in steps until the frames are smooth. Then it shows the share it
// came from and the lower one in turn and compares: only if the lower one is faster every time were the
// pixels what was slow. A passing load, a cap on the frames (a phone saving power) or frames that take
// just about one refresh so cost no pixels for good. A share that has proved itself is kept for the view
// it was found in, so the picture does not pump. While that is smooth a little more is tried now and then:
// a phone low on power or hot takes three times as long for the same picture, and only for a while.
const FRAMES = 60, SLOW = 1 / 54, STEP = 0.78, GAIN = 0.92, ROUNDS = 2, PLAIN = 0.75;
/** The fewest pixels a picture is given, as a share of the usual budget. */
export const LEAST = 0.34;
// a window ends sooner when its frames are long: nobody should look at them for three seconds
const ENOUGH = 24, LONG = 0.8, SMOOTH = 1 / 60;
// seconds without another try after one in vain: the load had passed, or the frames are capped; longer each time
const PASSED = [30, 60, 120, 240], CAPPED = [180, 540];
// no cap makes frames this long: such a device is slow in earnest, so it is tried again soon, and without going back to all the pixels first
const CRAWL = 1 / 27, AGAIN = [15, 60, 180, 540];
// a rest is over when the frames have become this much longer than those it was taken at
const WORSE = 1.5;
// seconds of smooth frames before more pixels are tried: the first time, and after tries in vain
const SOON = 6, VAIN = [60, 180, 540];

// below how many metres a view begins; it is left a little further off, or a hand at the border would change it to and fro
const VIEWS = [['near', 2.6], ['close', 7], ['home', Infinity]], LEAVE = 1.15;

/** Which view the camera has from `far` metres off, coming from the view `was`: a pinch gets as near as the button does. */
export function viewAt(far, was) {
  const from = VIEWS.findIndex(([n]) => n === was);
  return VIEWS.find(([, to], i) => far < to * (i === from ? LEAVE : 1))[0];
}

const DAY = 864e5;
// a device left with this much of the usual pixels for the whole room does without the turf's pile
const SCANT = 0.7;

/**
 * What an earlier visit found on this device, for a day: a phone that was hot or short of power yesterday may not be so today.
 * A device that was left with few pixels is `bare` for a day, and looks for its share anew without what was taken away.
 * @param {{pixels: number, base: number, store: {getItem, setItem}, key?: string, now?: () => number}} o  pixels: the most the device draws; base: the usual budget
 * @returns {{kept: Object<string, number>, keep(shares): void, bare: boolean, onBare(take: () => void): void}}  onBare: take is called if a later share leaves the device with few
 */
export function paceNotes({ pixels, base, store, key = 'muse.pace', now = Date.now }) {
  let kept = {}, bare = 0, taken = () => {}, stale = false;
  try {
    const n = JSON.parse(store.getItem(key) ?? 'null');
    // a share is of the budget it was found under; a note that names none was found under the usual one
    if (n && now() - n.at < DAY && Object.values(n.kept).every((s) => s > 0 && s <= 1)) kept = Object.fromEntries(Object.entries(n.kept).map(([view, s]) => [view, Math.min(1, s * (n.pixels ?? base) / pixels)]));
    if (n && now() - n.bare < DAY) bare = n.bare;
  } catch { /* no storage: it is found anew */ }
  const scant = (shares) => shares.home * pixels < SCANT * base;
  const save = (shares) => { try { store.setItem(key, JSON.stringify({ at: now(), kept: shares, pixels, ...(bare && { bare }) })); } catch { /* the same */ } };
  if (!bare && scant(kept)) { bare = now(); kept = {}; save(kept); }
  return {
    kept,
    get bare() { return Boolean(bare); },
    onBare(take) { taken = take; },
    keep(shares) {
      // what is found on the visit that takes it away was begun with it: the next visit looks again
      if (!bare && scant(shares)) { bare = now(); stale = true; taken(); }
      save(stale ? {} : shares);
    },
  };
}

/**
 * @param {{kept?: Object<string, number>, keep?: (shares: Object<string, number>) => void, least?: number}} o  kept: the shares an earlier visit found, by view; keep: is given them when one is found; least: the lowest share
 * @returns {{share: number, tick(dt: number): boolean, rested(): boolean, view(name: string): boolean, stand(far: number): boolean}}
 *   tick: seconds since the last frame; view: which of its views the page now shows; stand: the same, told by how far off the camera is (m); each is true when the share has just changed
 */
export function makePace({ kept: known = {}, keep = () => {}, least = LEAST } = {}) {
  let seen = [], skip = 45;            // the first seconds are spent compiling shaders and loading light
  let gaveAt = Infinity, rest = 0, passed = 0, capped = 0, up = { wait: SOON, vain: 0 };
  let name = '', kept = 1, state;      // state: what the next measured window is for
  const others = Object.fromEntries(Object.entries(known).map(([n, share]) => [n, { kept: share, share }]));

  const show = (share, next, frames = 15) => {
    const changed = share !== pace.share;
    pace.share = share; state = next; seen = []; skip = Math.max(skip, frames);
    return changed;
  };
  const giveUp = (mid) => {
    gaveAt = Math.max(mid, SLOW);
    rest = mid > CRAWL ? AGAIN[Math.min(capped++, AGAIN.length - 1)] : mid < SLOW ? PASSED[Math.min(passed++, PASSED.length - 1)] : CAPPED[Math.min(capped++, CAPPED.length - 1)];
    return show(kept, watch);
  };
  const watch = (mid) => {
    if (mid < SLOW && kept < 1 && up.wait <= 0) return show(Math.min(1, kept / STEP), rise);
    if (mid > gaveAt * WORSE && mid > SLOW) rest = 0;
    if (mid < SLOW || rest > 0 || kept <= least) return false;
    return descend([])(mid);
  };
  const rise = (mid) => {
    if (mid >= SLOW) { up = { wait: VAIN[Math.min(up.vain, VAIN.length - 1)], vain: up.vain + 1 }; return show(kept, watch); }
    up = { wait: 0, vain: up.vain }; found(pace.share);
    return false;
  };
  const found = (share) => {
    kept = share; state = watch;
    keep({ ...Object.fromEntries(Object.entries(others).map(([n, o]) => [n, o.kept])), [name]: kept });
  };
  const take = (low) => {
    gaveAt = low.mid; found(low.share); up = { ...up, wait: SOON };
    if (low.mid >= SLOW) rest = CAPPED[0];
    return show(low.share, watch);
  };
  const descend = (steps) => (mid) => {
    const all = [...steps, { share: pace.share, mid }];
    if (all.length === 1 || (mid >= SLOW && pace.share > least)) return show(Math.max(least, pace.share * Math.min(STEP, SMOOTH / mid)), descend(all));
    if (mid >= all[0].mid * GAIN) return giveUp(all[0].mid);
    const low = all.at(-1);
    return mid < SLOW ? settle(low, all[0].mid) : climb(low, all[0].mid);
  };
  // never smooth: back up to the most pixels that are as good as the fewest
  const climb = (low, first) => {
    const up = low.share / STEP;
    if (up >= kept * 0.99) return settle(low, first);
    return show(up, (mid) => (mid * GAIN <= low.mid ? climb({ share: up, mid: Math.min(mid, low.mid) }, first) : settle(low, first)));
  };
  // a plain gain is looked at once more, a doubtful one twice
  const settle = (low, first) => (first > CRAWL && low.mid < first * PLAIN ? take(low) : show(kept, (mid) => compare(low, low.mid < mid * PLAIN ? 1 : ROUNDS)(mid)));
  const compare = (low, rounds) => (mid) => {
    if (low.mid >= mid * GAIN) return giveUp(mid);
    return show(low.share, (again) => {
      if (again >= mid * GAIN) return giveUp(mid);
      if (rounds > 1) return show(kept, compare({ ...low, mid: again }, rounds - 1));
      return take(low);
    });
  };

  let held = null;
  const pace = {
    share: 1,
    /** It is finding out something and needs every frame there is. */
    get busy() { return state !== watch || (kept < 1 && up.wait <= 0); },
    /** A share to stay at while something is measured; null lets go. */
    set hold(share) { if (held === null && share !== null) others[name] = { kept, share: pace.share, state }; held = share; if (share !== null) pace.share = share; else { const back = others[name]; kept = back.kept; show(back.share, back.state); } },
    tick(dt) {
      if (held !== null) return false;
      rest -= dt; up = { ...up, wait: up.wait - dt };
      if (dt > 0.25) { seen = []; skip = Math.max(skip, 20); return false; }
      if (skip > 0) { skip--; return false; }
      seen = [...seen, dt];
      const sum = seen.reduce((a, b) => a + b, 0);
      // a try with more pixels that plainly fails is over at once
      const vain = state === rise && seen.length >= 12 && sum / seen.length > SLOW * 1.3;
      if (!vain && seen.length < FRAMES && !(seen.length >= ENOUGH && sum >= LONG)) return false;
      // the mean without the worst few: when every third frame is late the middle one is still on time
      const mid = seen.sort((a, b) => a - b).slice(0, -3).reduce((a, b) => a + b, 0) / (seen.length - 3);
      seen = [];
      return state(mid);
    },
    /** The device was stalled and is being rested: what was being found out was measured against the stall. */
    rested() {
      if (held !== null) return false;
      for (const o of Object.values(others)) Object.assign(o, { share: o.kept, state: watch });
      return show(kept, watch, 30);
    },
    view(to) {
      if (to === name || held !== null) return false;
      // a search that a short visit cuts off goes on with the next, or it would begin again every time
      others[name] = { kept, share: pace.share, state, up };
      // nearer by, a picture costs no less
      const at = (n) => VIEWS.findIndex(([v]) => v === n), first = name && at(to) < at(name) ? kept : 1;
      const then = others[to] ?? { kept: first, share: first };
      name = to; kept = then.kept; up = then.up ?? { wait: SOON, vain: 0 };
      return show(then.share, then.state ?? watch);
    },
    stand(far) { return pace.view(viewAt(far, name)); },
  };
  state = watch;
  return pace;
}
