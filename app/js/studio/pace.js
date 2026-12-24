// Gives up pixels, not frames, on a device that cannot keep up: watches the time between frames and
// lowers the share of the pixel budget in steps until the frames are smooth. Then it shows the share it
// came from and the lower one in turn and compares: only if the lower one is faster every time were the
// pixels what was slow. A passing load, a cap on the frames (a phone saving power) or frames that take
// just about one refresh so cost no pixels for good. A share that has proved itself is kept for the view
// it was found in, so the picture does not pump.
const FRAMES = 60, SLOW = 1 / 54, STEP = 0.78, LEAST = 0.34, GAIN = 0.92, ROUNDS = 2;
// seconds without another try after one in vain: the load had passed, or the frames are capped; longer each time
const PASSED = [30, 60, 120, 240], CAPPED = [180, 540];

// below how many metres a view begins; it is left a little further off, or a hand at the border would change it to and fro
const VIEWS = [['near', 2.6], ['close', 7], ['home', Infinity]], LEAVE = 1.15;

/** Which view the camera has from `far` metres off, coming from the view `was`: a pinch gets as near as the button does. */
export function viewAt(far, was) {
  const from = VIEWS.findIndex(([n]) => n === was);
  return VIEWS.find(([, to], i) => far < to * (i === from ? LEAVE : 1))[0];
}

/**
 * @returns {{share: number, tick(dt: number): boolean, view(name: string): boolean, stand(far: number): boolean}}
 *   tick: seconds since the last frame; view: which of its views the page now shows; stand: the same, told by how far off the camera is (m); each is true when the share has just changed
 */
export function makePace() {
  let seen = [], skip = 90;            // the first seconds are spent compiling shaders and loading light
  let rest = 0, passed = 0, capped = 0;
  let name = '', kept = 1, state;      // state: what the next measured window is for
  const others = {};

  const show = (share, next, frames = 15) => {
    const changed = share !== pace.share;
    pace.share = share; state = next; seen = []; skip = Math.max(skip, frames);
    return changed;
  };
  const giveUp = (mid) => {
    rest = mid < SLOW ? PASSED[Math.min(passed++, PASSED.length - 1)] : CAPPED[Math.min(capped++, CAPPED.length - 1)];
    return show(kept, watch);
  };
  const watch = (mid) => {
    if (mid < SLOW || rest > 0 || kept <= LEAST) return false;
    return descend([])(mid);
  };
  const descend = (steps) => (mid) => {
    const all = [...steps, { share: pace.share, mid }];
    if (all.length === 1 || (mid >= SLOW && pace.share > LEAST)) return show(Math.max(LEAST, pace.share * STEP), descend(all));
    // of the steps as good as the last, the one with the most pixels
    const best = mid < SLOW ? all.at(-1) : all.slice(1).find((s) => s.mid * GAIN <= mid);
    return show(kept, compare(best, ROUNDS));
  };
  const compare = (low, rounds) => (mid) => {
    if (low.mid >= mid * GAIN) return giveUp(mid);
    return show(low.share, (again) => {
      if (again >= mid * GAIN) return giveUp(mid);
      if (rounds > 1) return show(kept, compare({ ...low, mid: again }, rounds - 1));
      kept = low.share; state = watch;
      return false;
    });
  };

  const pace = {
    share: 1,
    tick(dt) {
      rest -= dt;
      if (dt > 0.25) { seen = []; skip = Math.max(skip, 20); return false; }
      if (skip > 0) { skip--; return false; }
      seen = [...seen, dt];
      if (seen.length < FRAMES) return false;
      // the mean without the worst few: when every third frame is late the middle one is still on time
      const mid = seen.sort((a, b) => a - b).slice(0, FRAMES - 3).reduce((a, b) => a + b, 0) / (FRAMES - 3);
      seen = [];
      return state(mid);
    },
    view(to) {
      if (to === name) return false;
      // a search that a short visit cuts off goes on with the next, or it would begin again every time
      others[name] = { kept, share: pace.share, state };
      const then = others[to] ?? { kept: 1, share: 1, state: watch };
      name = to; kept = then.kept;
      return show(then.share, then.state);
    },
    stand(far) { return pace.view(viewAt(far, name)); },
  };
  state = watch;
  return pace;
}
