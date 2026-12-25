// When the drawing rests to clear a stalled screen, and when it must not.
//   node tests/stall.mjs
import { makeStall, REST } from '../app/js/studio/stall.js';
import { makePace } from '../app/js/studio/pace.js';

const results = [];
const check = (name, ok, detail) => { results.push(ok); console.log(ok ? 'PASS' : 'FAIL', name, ok ? '' : JSON.stringify(detail ?? '')); };

/** A screen that refreshes `rate(t, rests)` times a second for `seconds`; returns when the rests began (s). */
function run(rate, seconds, { view = () => [0, 0, 0], held = () => false, walking = () => false, far = () => 3, measuring = () => false, stall = makeStall() } = {}) {
  const rests = [];
  let resting = false;
  for (let now = 0; now < seconds * 1000;) {
    now += 1000 / rate(now / 1000, rests);
    const holds = stall.holds(now, { view: view(now / 1000), held: held(now / 1000), walking: walking(now / 1000), far: far(now / 1000), measuring: measuring(now / 1000) });
    if (holds && !resting) rests.push(now / 1000);
    resting = holds;
  }
  return rests;
}

// 60 until 20 s, then 30 until a rest
const stalls = (t, rests) => (t > 20 && !rests.length ? 30 : 60);
let r = run(stalls, 60);
check('a screen that falls to half its rate is given one rest, soon', r.length === 1 && r[0] > 21 && r[0] < 24, r);

r = run((t, rests) => (t % 20 > 15 && rests.length === Math.floor(t / 20) ? 30 : 60), 100);
check('one that stalls again and again is rested every time', r.length === 5, r);

r = run((t) => (t > 20 ? 30 : 60), 200);
check('one that a rest does not help is given up after two', r.length === 2, r);

check('a device that is always at 30 is never rested', run(() => 30, 100).length === 0);
check('nor one at 60', run(() => 60, 100).length === 0);
check('nor for a short dip', run((t) => (t > 20 && t < 21.5 ? 30 : 60), 100).length === 0);

r = run(stalls, 60, { view: (t) => [t < 30 ? t : 30, 0, 0] });
check('a moving view is not stopped: the rest waits for it', r.length === 1 && r[0] >= 30.5, r);
r = run(stalls, 60, { held: (t) => t < 30 });
check('nor while a finger is down', r.length === 1 && r[0] >= 30, r);
r = run(stalls, 60, { walking: (t) => t < 30 });
check('nor while the character walks', r.length === 1 && r[0] >= 30, r);

r = run((t) => (t > 20 && t < 21 ? 2 : 60), 60);
check('a page that was hidden or busy loading is not a stall', r.length === 0, r);

// 30 over the whole room and 20 close by, gone to and fro: a slow device, not a stalled one
const near = (t) => (t % 40 >= 20 ? 1.5 : 12);
r = run((t) => (near(t) < 2 ? 20 : 30), 300, { far: near });
check('a view that is heavier by nature is not a stall', r.length === 0, r);

r = run((t, rests) => (t < 20 ? 60 : t % 20 > 15 && rests.length === Math.floor(t / 20) - 1 ? 25 : 48), 200);
check('a rest that clears a stall counts, also when the device no longer reaches its best', r.length === 9, r);

r = run((t) => (t > 20 && t < 40 ? 30 : 60), 100, { measuring: (t) => t < 40 });
check('nothing is made of the rates while the parts are measured', r.length === 0, r);

// stalled, and only then come close for the first time: nothing fast has been seen from there
for (const at of [21.2, 22.0, 22.1]) {
  r = run(stalls, 80, { far: (t) => (t < at ? 3 : 1.5) });
  check(`a stall taken along to a new distance is rested there (${at} s)`, r.length === 1, r);
}
// the pixels follow the frames: a stall that a rest clears must not be taken for one that pixels cured
const saved = [];
const pace = makePace({ keep: (s) => saved.push(...Object.values(s)) }), shares = [];
const both = makeStall();
for (let now = 0, stalled = false, rests = 0, resting = false; now < 120000;) {
  if (now > 20000 && now < 20100 && !rests) stalled = true;
  const gap = 1000 / (stalled ? 24 : 60);
  now += gap;
  const holds = both.holds(now, { view: [0, 0, 0], held: false, walking: false, far: 3 });
  if (holds && !resting) { rests++; stalled = false; pace.rested(); }
  resting = holds;
  if (!holds) pace.tick(gap / 1000);
  shares.push(pace.share);
}
// a share that is kept outlasts the visit, and a low one takes the turf's pile with it
check('a stall that is rested leaves no share to remember', saved.every((s) => s === 1) && pace.share === 1, { saved, share: pace.share });

const stall = makeStall();
let now = 0, held = 0;
for (; now < 40000; now += 1000 / (now > 20000 && !held ? 30 : 60)) {
  if (stall.holds(now, { view: [0, 0, 0], held: false, walking: false, far: 3 })) held += 1000 / 60;
}
check('the rest is as long as said', Math.abs(held - REST) < 50, { held, REST });

console.log(`${results.filter(Boolean).length}/${results.length} passed`);
process.exit(results.every(Boolean) ? 0 : 1);
