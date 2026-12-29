// The drawn rooms get over what a phone does to them: a capped frame rate, a light file that did not
// arrive, a graphics context taken away and given back.
//   node tests/studio_recover.mjs URL [INSTANCE]      URL = the page with no query
import { chromium } from './browser.mjs';
import { makePace, paceNotes, viewAt } from '../app/js/studio/pace.js';
import { makeEase } from '../app/js/studio/ease.js';
import { makeCap } from '../app/js/core/cap.js';

const [url, instance = 'jolly'] = process.argv.slice(2);
const results = [];
const check = (name, ok, detail) => { results.push(Boolean(ok)); console.log(ok ? 'PASS' : 'FAIL', name, ok ? '' : JSON.stringify(detail)?.slice(0, 600)); };

/** The share of the pixels after some minutes, and how often it changed; frame(share, seconds) is what a frame takes. */
function run(frame, minutes = 3) {
  const pace = makePace(); let t = 0, changes = 0;
  while (t < minutes * 60) { const dt = frame(pace.share, t); t += dt; if (pace.tick(dt)) changes++; }
  return { share: pace.share, changes };
}
const settle = (frame, minutes) => run(frame, minutes).share;
const vsync = (ms) => Math.ceil(ms / (1000 / 60) - 1e-6) / 60;
const whole = (name, share) => check(name, share === 1, share);
whole('a cap of 30 frames a second costs no pixels', settle(() => 1 / 30));
for (const end of [6, 9, 12, 15, 60]) whole(`nor does one that is lifted after ${end} s`, settle((_, t) => (t < end ? 1 / 30 : 1 / 60)));
for (const long of [3, 5, 8, 14]) whole(`nor do ${long} slow seconds with another cause`, settle((_, t) => (t > 20 && t < 20 + long ? 0.034 : 1 / 60)));
// a frame is a part that pixels do not carry and a part that goes with their number, rounded up to a refresh
const slow = [], given = [], wasted = [], rungs = [1];
while (rungs.at(-1) > 0.34) rungs.push(Math.max(0.34, rungs.at(-1) * 0.78));
for (let fixed = 0; fixed <= 16; fixed += 2) for (let full = 4; full <= 90; full += 2) {
  const took = (s) => vsync(fixed + full * s), share = settle((s) => took(s));
  if (took(0.34) < 1 / 54 && took(share) > 1 / 54) slow.push([fixed, full, share]);
  if (took(0.34) === took(1) && share !== 1) given.push([fixed, full, share]);
  if (took(0.34) > 1 / 54 && rungs.some((s) => s > share / 0.78 + 0.01 && took(s) <= took(share) + 1e-6)) wasted.push([fixed, full, share]);
}
check('a device that fewer pixels make smooth ends up smooth', !slow.length, slow);
check('one that they do not help keeps them all', !given.length, given);
check('one that is never smooth gives up no more than what makes its frames shorter', !wasted.length, wasted);
const helped = settle((s) => vsync(6 + 90 * s));
check('and it keeps that help', vsync(6 + 90 * helped) <= vsync(6 + 90 * 0.34), helped);
const later = settle((s, t) => (t < 60 ? 1 / 30 : t < 120 ? 1 / 60 : vsync(3 + 26 * s)), 12);
check('some minutes after a cap a heavier view sheds pixels', later < 1, later);
const pumping = [];
for (const ms of [16, 16.3, 16.5, 16.7, 17, 24, 25, 26, 33, 41, 42]) {
  const runs = [7, 11, 23, 42, 99, 1234].map((seed) => {
    const noise = () => { seed = (seed * 16807) % 2147483647; return (seed / 2147483647 - 0.5) * 3; };
    return run(() => vsync(ms + noise()), 10);
  });
  const mean = (k) => runs.reduce((n, r) => n + r[k], 0) / runs.length;
  if (mean('changes') > 16 || mean('share') < 0.9) pumping.push([ms, mean('changes'), mean('share')]);
}
check('frame times at the edge of a refresh do not make it pump, nor cost pixels', !pumping.length, pumping);
const views = makePace(), ended = {};
for (const [view, full] of [['home', 9], ['close', 28], ['home', 9], ['close', 28]]) {
  views.view(view);
  for (let t = 0; t < 30;) { const dt = vsync(3 + full * views.share); t += dt; views.tick(dt); }
  (ended[view] ??= []).push(+views.share.toFixed(2));
}
check('a close view that needs fewer pixels takes none from the other', ended.home.every((s) => s === 1) && ended.close.every((s) => s < 1 && s === ended.close[0]), ended);
const walk = (...far) => far.reduce((seen, d) => [...seen, viewAt(d, seen.at(-1))], ['home']).slice(1).join();
check('coming nearer by hand changes the view too, and a tremble at the border does not', walk(20, 6.9, 7.1, 6.9, 2.5, 2.7, 2.5, 4, 20) === 'home,close,close,close,near,near,near,close,home', walk(20, 6.9, 7.1, 6.9, 2.5, 2.7, 2.5, 4, 20));
const early = makePace(); let first = 0, notes = {};
for (let t = 0; t < 8 && early.share === 1;) { const dt = vsync(6 + 45 * early.share); t += dt; early.tick(dt); first = t; }
check('a picture that takes 50 ms is given fewer pixels within five seconds', first < 5, first);
const visit = makePace({ keep: (k) => { notes = k; } }); visit.view('close');
for (let t = 0; t < 30;) { const dt = vsync(4 + 30 * visit.share); t += dt; visit.tick(dt); }
const next = makePace({ kept: notes }); next.view('close');
check('the next visit begins with what this one found', notes.close < 1 && next.share === notes.close, notes);
for (const [what, begin] of [['when the load has passed', {}], ['on a visit that began with few', { kept: { close: 0.44 } }]]) {
  const tired = makePace(begin); tired.view('close'); let worst = 1, late = 0;
  for (let t = 0; t < 90;) { const dt = vsync((!begin.kept && t < 25 ? 45 : 14) * tired.share + 2); t += dt; if (tired.tick(dt)) worst = Math.min(worst, tired.share); if (t > 60 && tired.share < 1) late += dt; }
  check(`the pixels come back ${what}`, (begin.kept || worst < 1) && late === 0, { worst, late });
}
const heating = makePace(); let stuck = 0;
for (let t = 0; t < 120;) { const dt = vsync(2 + (t < 20 ? 14 : Math.min(60, 14 + (t - 20) * 4)) * heating.share); t += dt; if (heating.tick(dt)) stuck = 0; stuck = dt > 1 / 27 && heating.share > 0.5 ? stuck + dt : 0; if (stuck > 20) break; }
check('a phone that gets slower while it is looked at is not left with all the pixels', stuck < 20 && heating.share < 0.5, { stuck, share: heating.share });
const ease = makeEase(); let drew = [0, 0, 0];
for (let i = 0; i < 1200; i++) { const t = i / 60; if (Math.abs(t - 15) < 0.001) ease.touch(); if (!ease.skip(t, false)) drew[t < 4 ? 0 : t >= 5 && t < 15 ? 1 : t >= 15.1 && t < 19 ? 2 : 0] += 1; }
check('untouched it draws every other frame, touched every one', Math.abs(drew[1] - 300) < 5 && Math.abs(drew[2] - 234) < 3, drew);
const alone = makeEase(); let rare = 0;
for (let i = 0; i < 4800; i++) if (!alone.skip(i / 60, false) && i >= 4200) rare++;
check('left alone for a minute it draws a third of the frames', Math.abs(rare - 200) < 5, rare);
/** Ten seconds of a screen that refreshes `hz` times a second, its times up to `shake` ms off, or up to that late and in whole ms (`clock`): how many frames a second are drawn, and the pauses between them in refreshes. */
function capped(hz, shake = 0, clock = false) {
  const cap = makeCap(), drawn = []; let seed = 7;
  const off = () => { seed = (seed * 16807) % 2147483647; return (seed / 2147483647 - 0.5) * 2 * shake; };
  for (let i = 0; i < hz * 10; i++) if (!cap.skip(clock ? Math.floor(5000 + i * 1000 / hz + (off() + shake) / 2) : 5000 + i * 1000 / hz + off())) drawn.push(i);
  return { fps: drawn.length / 10, first: drawn[0], pauses: [...new Set(drawn.slice(1).map((n, i) => n - drawn[i]))].sort() };
}
// 54: below it the pace takes the frames for slow
for (const hz of [75, 90, 100, 120, 144, 165, 240]) for (const shake of [0, 0.5]) {
  const got = capped(hz, shake);
  check(`a screen of ${hz} Hz is drawn 60 times a second at most${shake ? ', its times a little off' : ''}`, got.first === 0 && got.fps <= 61 && got.fps > 54, got);
}
for (const [hz, every] of [[30, 1], [50, 1], [59.94, 1], [60, 1], [60.05, 1], [119.88, 2], [120, 2], [120.1, 2], [240, 4]]) for (const shake of [0, 0.5]) {
  const got = capped(hz, shake);
  check(`one of ${hz} Hz is drawn evenly, every ${every}. refresh${shake ? ', its times a little off' : ''}`, got.pauses.join() === `${every}`, got);
}
// Safari tells the time at which it came to the frame, in whole milliseconds
for (const [hz, every] of [[60, 1], [120, 2]]) {
  const got = capped(hz, 3, true);
  check(`nor does one of ${hz} Hz lose frames in Safari`, got.pauses.join() === `${every}`, got);
}
const behind = makeCap(), caught = [];
for (let t = 0; t < 2000; t += 1000 / 120) if ((t < 500 || t > 1200) && !behind.skip(t)) caught.push(t);
check('after a pause the frames left out are not made up for', caught.filter((t) => t > 1200 && t < 1300).length <= 7, caught.filter((t) => t > 1200 && t < 1300));

// looks of ten seconds, each shorter than the search for the right share
const glances = makePace(), late = [];
for (let look = 0; look < 12; look++) for (const [view, full] of [['home', 9], ['close', 28]]) {
  glances.view(view); let long = 0;
  for (let t = 0; t < 10;) { const dt = vsync(3 + full * glances.share); t += dt; if (dt > 1 / 54) long += dt; glances.tick(dt); }
  if (view === 'close' && look > 3 && long > 1) late.push([look, +long.toFixed(1)]);
}
check('nor is the search begun anew with every short look', !late.length, late);

// an iPad of two generations ago: 38.5 ms with 900 000 pixels, 26.7 ms with half as many
const older = (s) => (14.9 + 23.6 * s) / 1000;
const ends = (cap, opts) => { const pace = makePace(opts); for (let t = 0; t < 180;) { const dt = older(pace.share * cap / 0.9e6); t += dt; pace.tick(dt); } return pace.share * cap; };
const small = ends(0.9e6, {}), large = ends(1.6e6, { least: 0.34 * 0.9 / 1.6 });
check('with a larger cap a slow tablet still comes down to as few pixels', large <= small * 1.05, { small, large });
// a device left with few pixels does without the turf, for a day
const DAY = 864e5, box = () => { let v = null; return { getItem: () => v, setItem: (_, x) => { v = x; }, read: () => JSON.parse(v) }; };
const notesOf = (store, now = 1e12) => { const n = paceNotes({ pixels: 1.6e6, base: 0.9e6, store, now: () => now }); n.cut = 0; n.onBare(() => { n.cut++; }); return n; };
const shelf = box(), opened = notesOf(shelf);
opened.keep({ home: 0.6 }); opened.keep({ home: 0.6, close: 0.2 });
check('a little less than the usual pixels, or few from close by, leaves the turf', !opened.bare && opened.cut === 0, { bare: opened.bare });
opened.keep({ home: 0.3 }); opened.keep({ home: 0.3, close: 0.3 });
check('few pixels for the whole room take it, once, and what was found with it is not kept', opened.bare && opened.cut === 1 && Object.keys(shelf.read().kept).length === 0, { cut: opened.cut, saved: shelf.read() });
const again = notesOf(shelf, 1e12 + 3600e3); again.keep({ home: 0.7 });
check('the next visit that day is without it from the start and keeps what it finds', again.bare && again.cut === 0 && shelf.read().kept.home === 0.7, shelf.read());
check('a day later it stands again', !notesOf(shelf, 1e12 + DAY + 1).bare, shelf.read());
const before = box(); before.setItem('', JSON.stringify({ at: 1e12, kept: { home: 0.5 } }));
const updated = notesOf(before);
check('what an older version found counts, and the search begins anew', updated.bare && !updated.kept.home && before.read().bare === 1e12, { saved: before.read() });
for (const [what, frame, want] of [['a slow tablet ends up without it', older, true], ['a tablet that keeps up does not', () => 1 / 60, false]]) {
  const notes = notesOf(box()), pace = makePace({ least: 0.34 * 0.9 / 1.6, keep: notes.keep }); pace.view('home');
  for (let t = 0; t < 120;) { const dt = frame(pace.share * 1.6 / 0.9); t += dt; pace.tick(dt); }
  check(what, notes.bare === want, { share: pace.share });
}
const browser = await chromium.launch({ args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] });
const open = async (at, before = async () => {}) => {
  const page = await browser.newPage({ viewport: { width: 640, height: 400 } });
  await before(page);
  await page.goto(`${url}?instance=${instance}&seed=3&weather=sunny&date=2026-04-10&at=${at}`);
  await page.waitForFunction(() => window.__museStatus === 'loaded');
  return page;
};

// a new size empties the canvas: a refresh left out then would show nothing
const resized = async () => {
  const page = await open('12:30', (p) => p.addInitScript(() => {
    const next = window.requestAnimationFrame.bind(window); let n = 0, at = -1;
    window.requestAnimationFrame = (f) => next((t) => { if (t !== at) { at = t; n++; } f(1000 + n * 1000 / 120); });
  }));
  const drawn = await page.evaluate(async () => {
    const { info } = window.__studio.renderer, count = async (each) => {
      let n = 0;
      for (let i = 0; i < 40; i++) { const was = info.render.frame; each(); await new Promise((ok) => { requestAnimationFrame(ok); }); if (info.render.frame > was) n++; }
      return n;
    };
    return [await count(() => {}), await count(() => window.dispatchEvent(new Event('resize')))];
  });
  check('at 120 Hz every other refresh is drawn, and every one while the window is being resized', Math.abs(drawn[0] - 20) <= 1 && drawn[1] === 40, drawn);
  await page.close();
};

const black = async () => {
  const page = await open('17:30');
  const [empty, again] = await page.evaluate(async () => {
    const { rig, renderer } = window.__studio, px = new Uint16Array(4 * 1024);
    const max = () => Math.max(...[1, 3].flatMap((x) => [1, 3].map((y) => {
      renderer.readRenderTargetPixels(rig.target, (rig.target.width * x) >> 2, (rig.target.height * y) >> 2, 32, 32, px);
      return px.reduce((m, v, i) => (i % 4 === 3 ? m : Math.max(m, v)), 0);
    })));
    const wipe = () => { const was = renderer.getRenderTarget(); renderer.setRenderTarget(rig.target); renderer.clear(); renderer.setRenderTarget(was); };
    // the drawing is dropped twice
    const draw = rig.pass.render.bind(rig.pass); let left = 2;
    rig.pass.render = (...a) => { if (left-- > 0) wipe(); else draw(...a); };
    rig.restore(); await new Promise((r) => { setTimeout(r, 200); });
    const none = max(); await new Promise((r) => { setTimeout(r, 4000); });
    return [none, max()];
  });
  check('a light map that came out empty is drawn again', empty === 0 && again > 1000, { empty, again });
  await page.close();
};
const dark = async () => {
  // a device on which every picture but an image element arrives as black
  const page = await open('17:30', (p) => p.addInitScript(() => {
    const P = WebGL2RenderingContext.prototype, real = P.texSubImage2D;
    P.texSubImage2D = function (...a) { const im = a.at(-1); return im instanceof ImageBitmap || im instanceof HTMLCanvasElement && im.width >= 512 ? real.call(this, ...a.slice(0, 4), im.width, im.height, this.RGBA, this.UNSIGNED_BYTE, new Uint8Array(im.width * im.height * 4)) : real.apply(this, a); };
  }));
  await page.waitForTimeout(1500);
  const seen = await page.evaluate(() => {
    const { rig, renderer, lib } = window.__studio, over = ([n]) => !/^(floor_oak|sprig)_/.test(n), gl = renderer.getContext(), px = new Uint8Array(4), half = new Uint16Array(4096), fb = gl.createFramebuffer();
    const light = [1, 3].some((x) => [1, 3].some((y) => {
      renderer.readRenderTargetPixels(rig.target, (rig.target.width * x) >> 2, (rig.target.height * y) >> 2, 32, 32, half);
      return half.some((v, i) => i % 4 !== 3 && v > 1000);
    }));
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    const black = [...lib.textures].filter(over).filter(([, { value: t }]) => {
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, renderer.properties.get(t).__webglTexture, Math.floor(Math.log2(Math.max(t.image.width, t.image.height))));
      gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); return px.every((v) => v === 0);
    }).map(([n]) => n);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return { black, light };
  });
  check('pictures that arrive as black are handed over another way', !seen.black.length && seen.light, seen);
  await page.close();
};
const lost = async () => {
  let asked = 0;
  const page = await open('17:30', (p) => p.route('**/evening.webp*', (r) => (asked++ ? r.continue() : r.abort())));
  const lit = await page.waitForFunction(() => window.__studio.rig.weights.evening?.some((v) => v > 0), null, { timeout: 15000 }).then(() => true, () => false);
  check('a light file that did not arrive is asked for again', lit && asked > 1, { asked, lit });
  await page.close();
};

const waited = async () => {
  const page = await open('17:30', (p) => p.route('**/evening.webp*', async (r) => { await new Promise((ok) => { setTimeout(ok, 5000); }); await r.continue(); }));
  const lit = await page.evaluate(() => Object.values(window.__studio.rig.weights).some((w) => w.some((v) => v > 0)));
  check('the page opens with its light on, however late that arrives', lit);
  await page.close();
};

const hurried = async () => {
  let arrive; const held = new Promise((ok) => { arrive = ok; });
  const page = await open('20:30', (p) => p.route('**/morning.webp*', async (r) => { await held; await r.continue(); }));
  await page.exposeFunction('morningArrives', () => arrive());
  const gone = await page.evaluate(async () => {
    const { rig } = window.__studio, on = (...names) => Object.fromEntries(names.map((n) => [n, [1, 1, 1]]));
    await rig.set(on('lamps', 'fairy'), null, true);
    await rig.set(on('sky', 'noon'));                          // begins to fade the lamps out
    const back = rig.set(on('lamps', 'fairy', 'morning'));     // wants them back and waits for a file until they are out
    while (rig.dirty) await new Promise((ok) => { requestAnimationFrame(ok); });
    await window.morningArrives(); await back;
    return ['lamps', 'fairy', 'morning'].filter((n) => !rig.textures.has(n));
  });
  check('lamps asked back while they fade out come on', !gone.length, gone);
  await page.close();
};

const survivesLoss = async (page, name) => {
  await page.waitForTimeout(3000);
  await page.evaluate(() => window.__still());                 // clouds that drift for five seconds change the picture as much as a lost light would
  await page.waitForTimeout(1000);                              // a picture taken at once can still be of the frame before
  const mean = async () => {
    const png = (await page.screenshot({ clip: { x: 0, y: 0, width: 640, height: 400 } })).toString('base64');
    return page.evaluate(async (b) => {
      const img = await createImageBitmap(await (await fetch(`data:image/png;base64,${b}`)).blob());
      const c = new OffscreenCanvas(16, 10), g = c.getContext('2d'); g.drawImage(img, 0, 0, 16, 10);
      return [...g.getImageData(0, 0, 16, 10).data].filter((_, i) => i % 4 !== 3);
    }, png);
  };
  const before = await mean();
  await page.evaluate(async () => {
    const x = window.__studio.renderer.getContext().getExtension('WEBGL_lose_context');
    x.loseContext(); await new Promise((r) => setTimeout(r, 500)); x.restoreContext();
  });
  await page.waitForTimeout(4000);
  const after = await mean();
  const off = before.reduce((s, v, i) => s + Math.abs(v - after[i]), 0) / before.length;
  check(name, off < 2.5, { off });
};
const restored = async () => {
  const page = await open('12:30');
  await survivesLoss(page, 'the picture is the same after the graphics context was lost');
  await page.close();
};
// canvas sizes on the screens measured: [screen, page], the pixels drawn
const caps = async () => {
  for (const [what, screen, viewport, want, kept] of [
    ['a phone draws what it did', { width: 402, height: 874 }, { width: 402, height: 748 }, 0.9e6],
    ['a tablet draws up to 1.6 million pixels', { width: 744, height: 1133 }, { width: 744, height: 987 }, 1.6e6],
    ['a tablet with a narrow page too', { width: 1024, height: 1366 }, { width: 500, height: 900 }, 1.6e6],
    ['what was found under the smaller cap counts as the same pixels', { width: 744, height: 1133 }, { width: 744, height: 987 }, 0.72e6, { home: 0.8 }],
  ]) {
    const context = await browser.newContext({ screen, viewport, deviceScaleFactor: 2, hasTouch: true, isMobile: true });
    const page = await context.newPage();
    if (kept) await page.addInitScript((k) => localStorage.setItem('muse.pace', JSON.stringify({ at: Date.now(), kept: k })), kept);
    await page.goto(`${url}?instance=${instance}&seed=3&weather=sunny&date=2026-04-10&at=12:30`);
    await page.waitForFunction(() => window.__museStatus === 'loaded');
    await page.waitForTimeout(300);
    const got = await page.evaluate(() => document.querySelector('canvas').width * document.querySelector('canvas').height);
    check(what, Math.abs(got / want - 1) < 0.01, { got, want });
    if (kept) {
      const fur = await page.evaluate(() => window.__studio.tier.share());
      check('and the same pixels carry the same fur', Math.abs(fur - 0.8 * 0.56) < 0.01, fur);
    }
    await context.close();
  }
};

const turf = async () => {
  for (const [what, home, want] of [['a room opens with its turf standing', null, true], ['a device left with few pixels opens without it', 0.5, false]]) {
    const context = await browser.newContext({ screen: { width: 744, height: 1133 }, viewport: { width: 744, height: 987 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true });
    const page = await context.newPage();
    if (home) await page.addInitScript((k) => localStorage.setItem('muse.pace', JSON.stringify({ at: Date.now(), kept: k })), { home });
    await page.goto(`${url}?instance=${instance}&seed=3&weather=sunny&date=2026-04-10&at=12:30`);
    await page.waitForFunction(() => window.__museStatus === 'loaded');
    const seen = await page.evaluate(() => {
      const piles = { turf: [], rug: [] };
      window.__studio.scene.traverse((o) => { const m = o.isMesh && /^(turf|rug).*_Shell$/.exec(o.material.name); if (m) piles[m[1]].push(o.visible); });
      return piles;
    });
    check(what, seen.turf.length && seen.turf.every((v) => v === want) && seen.rug.every(Boolean), seen);
    await context.close();
  }
};

// An iPad asks for pages as a Mac does; only the touch screen tells them apart
const tablet = async () => {
  const context = await browser.newContext({ viewport: { width: 640, height: 400 }, hasTouch: true, userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Safari/605.1.15' });
  const page = await context.newPage();
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'maxTouchPoints', { get: () => 5 });
    const P = WebGL2RenderingContext.prototype, real = P.texSubImage2D;
    P.texSubImage2D = function (...a) { const im = a.at(-1); return im instanceof ImageBitmap ? real.call(this, ...a.slice(0, 4), im.width, im.height, a.at(-3), a.at(-2), new Uint8Array(im.width * im.height * 4)) : real.apply(this, a); };
  });
  const from = Date.now();
  await page.goto(`${url}?instance=${instance}&seed=3&weather=sunny&date=2026-04-10&at=17:30`);
  await page.waitForFunction(() => window.__museStatus === 'loaded');
  const took = Date.now() - from;
  await page.waitForTimeout(1500);
  const seen = await page.evaluate(() => {
    const { rig, lib } = window.__studio, kind = (t) => t.image.constructor.name;
    return { kinds: [...new Set([...[...lib.textures.values()].map((s) => kind(s.value)), ...[...rig.textures.values()].map(kind)])], again: rig.uploads.again, tried: rig.uploads.tried };
  });
  check('an iPad is handed image elements from the start, none a second time', seen.kinds.join() === 'HTMLImageElement' && seen.again === 0, seen);
  check('and no picture waits for one that never comes', took < 2900, took);
  await survivesLoss(page, 'and it comes back the same after the graphics context was lost');
  await context.close();
};
const refused = async () => {
  const context = await browser.newContext({ viewport: { width: 640, height: 400 }, userAgent: 'Mozilla/5.0 (iPad; CPU OS 26_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Safari/605.1.15' });
  const page = await context.newPage();
  await page.addInitScript(() => { URL.createObjectURL = () => 'blob:refused'; });
  await page.goto(`${url}?instance=${instance}&seed=3&weather=sunny&date=2026-04-10&at=17:30`);
  const opened = await page.waitForFunction(() => window.__museStatus === 'loaded', null, { timeout: 30000 }).then(() => true, () => false);
  check('a room still opens where pictures from a blob address are refused', opened, {});
  await context.close();
};
await Promise.all([black(), dark(), lost(), waited(), hurried(), restored()]);
await tablet();
await caps();
await turf();
await refused();
await resized();
await browser.close();
const failed = results.filter((ok) => !ok).length;
console.log(failed ? `FAIL ${failed}` : 'PASS', `${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);
