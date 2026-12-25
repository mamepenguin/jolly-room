// An iPhone that has been drawing for a while (some 20 s on an iPhone 17 Pro) drops its screen to about
// half its rate and stays there, whatever is drawn. Only leaving the canvas alone for a moment brings it
// back; fewer pixels, frames or effects do not.
import { viewAt } from './pace.js';

/** How long the canvas is left alone (ms). 0.1 s was too short on the device that showed the stall. */
export const REST = 300;
// against the best this device has shown from about as far: one that is always at 30 has lost nothing,
// and one that is slower close by has not stalled there
const SLOW = 0.7, WINDOW = 1000, WINDOWS = 2;
// a rest helped if the rate came up by this much; not measured against the best, which a warm device no longer reaches
const HELPED = 1.25;
// the first seconds compile shaders; a gap this long is a hidden page or a load, not a rate
const SETTLE = 5000, GAP = 250;
const STILL = 500, MOVED = 0.002, APART = 8000, VAIN = 2;

/**
 * @returns {{holds(now: number, o: {view: number[], far: number, held: boolean, walking: boolean, measuring?: boolean}): boolean}}
 *   holds: to be asked at every refresh of the screen, drawn or not (now: ms; view: where the camera is;
 *   far: how far off what it looks at is, m); true while nothing is to be drawn. A rest waits for a still
 *   view, with no finger down and nobody walking, and after VAIN rests that did not help there are no
 *   more from that far. measuring: the parts are being timed, and the rates say nothing.
 */
export function makeStall() {
  let last = 0, began = null, until = 0, sum = 0, n = 0, slow = 0, rate = 0;
  let was = null, stillFrom = 0, restedAt = -Infinity, band = '', before = null, owed = false;
  const known = {};
  const afresh = () => { sum = 0; n = 0; slow = 0; };
  return {
    holds(now, { view, far, held, walking, measuring = false }) {
      const gap = now - last;
      last = now;
      began ??= now;
      if (!was || Math.hypot(...view.map((v, i) => v - was[i])) > MOVED) stillFrom = now;
      was = [...view];
      if (now < until) return true;
      const at = viewAt(far, band);
      if (at !== band) {
        // a stall goes along to where nothing fast has been seen yet, and would pass there for that view's rate
        owed ||= slow > 0 && !known[at];
        band = at; before = null; afresh();
      }
      if (now - began < SETTLE || gap > GAP || measuring) { afresh(); return false; }
      const here = known[band] ??= { best: 0, vain: 0 };
      sum += gap; n++;
      if (sum >= WINDOW) {
        rate = n / sum;
        if (before !== null) { here.vain = rate >= before * HELPED ? 0 : here.vain + 1; before = null; }
        here.best = Math.max(here.best, rate);
        slow = rate < here.best * SLOW ? slow + 1 : 0;
        // back at its best by itself: whatever a rest could not help is over
        if (rate >= here.best * 0.85) here.vain = 0;
        sum = 0; n = 0;
      }
      if ((slow < WINDOWS && !(owed && here.best)) || here.vain >= VAIN || held || walking || now - stillFrom < STILL || now - restedAt < APART) return false;
      before = rate; owed = false; restedAt = now; until = now + REST; afresh();
      return true;
    },
  };
}
