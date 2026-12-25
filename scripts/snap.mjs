// Pictures of the app, and what it complained about while they were taken.
//   node scripts/snap.mjs OUTDIR URL SPEC ...
//   SPEC: 'name|query|WxH@dpr|wait ms|js'      all but name and query may be left out or empty; a name that ends in .jpg makes a JPEG
//   node scripts/snap.mjs shots http://127.0.0.1:8795 'noon|instance=jolly&at=12:30' 'face|instance=jolly&at=12:30|900x900@2||bare(); go("relax","chill"); view(20)'
// In js, besides the hooks of app/js/core/hooks.js:
//   bare()                    only the picture, no panels
//   go(activity, way, place)  the character is there at once; without a place, the first that will do
//   solo(ground, soft)        only the character, on a plain ground: to lay beside a reference picture; soft: after view(), in even
//                             studio light of that strength (about 1) instead of the room's
//   closer()                  the page's own close view
//   view(az, el)              the whole character from an angle: 0 is its front, 90 its left side, 180 its back
//   room(az, el, k)           the whole room from an angle: 0 is its open front, 90 the wall with the window, 180 behind; k times as far
//   from([x,y,z], [x,y,z], fov)   the camera at a point, looking at another, as for a photo; go("outing") first leaves the room empty
//   midway(clip, seconds)     last of all: the picture is taken that far into a motion clip
//   holding(gesture, seconds) last of all: the prop of the way is held ("linger"), and the picture is taken that far into a gesture over it;
//                             without a gesture, while it is held still
// Exits with 1 when a page failed to load or wrote an error.
import fs from 'node:fs';
import { chromium } from '../tests/browser.mjs';

const [out, base, ...specs] = process.argv.slice(2);
if (!specs.length) { console.error('usage: node scripts/snap.mjs OUTDIR URL "name|query|WxH@dpr|wait|js" ...'); process.exit(2); }
fs.mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] });
let failed = 0;

function helpers() {
  Object.assign(window, {
    bare: () => document.querySelectorAll('body > *:not(canvas)').forEach((e) => { if (!e.querySelector('canvas')) e.style.visibility = 'hidden'; }),
    go: (activity, way, place) => {
      const ways = window.__museRoles.ways()[activity] ?? [];
      const w = ways.find((q) => (!way || q.way === way) && (!place || q.place === place));
      if (!w) throw new Error(`no ${activity}/${way ?? '*'}@${place ?? '*'}; there are ${ways.map((q) => `${q.way}@${q.place}`).join(', ') || 'none'}`);
      window.__museRoles.walk(activity, w.way, w.place); window.__museMotion.finishWalk(); window.__museMotion.simulate(0.5);
    },
    solo: (ground, soft) => window.__museSolo(ground, soft),
    closer: () => { const b = document.getElementById('btn-closer'); if (b.classList.contains('on')) b.click(); b.click(); },
    view: (az, el = 8) => window.__viewCharacter(az, el),
    room: (az, el, k) => window.__viewRoom(az, el, k),
    from: (at, to, fov = 32) => window.__viewFrom(at, to, fov),
    midway: async (clip, seconds) => {
      await new Promise((r) => setTimeout(r, 2500));
      window.__museMotion.play(clip); window.__museMotion.simulate(seconds); window.__shootNow = true;
    },
    holding: async (gesture, seconds = 1) => {
      await new Promise((r) => setTimeout(r, 2500));
      const M = window.__museMotion;
      if (!M.linger()) throw new Error('this way holds nothing: no "linger"');
      const until = (done, s) => { for (let t = 0; t < s; t += 1 / 30) { if (done()) return; M.simulate(1 / 30); } throw new Error(gesture ? `no "${gesture}" in ${s} s; it is a clip of "pick" in the way's "linger"` : 'nothing was taken'); };
      const seen = M.events.at(-1);
      if (gesture) until(() => M.events.slice(M.events.indexOf(seen) + 1).some((e) => e.type === 'gesture' && e.name === gesture), 1200);
      else until(() => M.linger().stage === 'keep', 400);
      M.simulate(seconds); window.__shootNow = true;
    },
  });
}

async function shoot(spec) {
  const [name, query, size, wait, ...js] = spec.split('|');
  const [, w, h, dpr] = /^(\d+)x(\d+)(?:@([\d.]+))?$/.exec(size || '1344x756') ?? [];
  if (!w) throw new Error(`${name}: size is WxH or WxH@dpr, not "${size}"`);
  const page = await browser.newPage({ viewport: { width: +w, height: +h }, deviceScaleFactor: +(dpr ?? 1) });
  const said = [];
  page.on('console', (m) => { if (['error', 'warning'].includes(m.type())) said.push(m.text().slice(0, 300)); });
  page.on('pageerror', (e) => said.push(String(e).slice(0, 300)));
  await page.goto(`${base.replace(/\/$/, '')}/index.html?${query}`);
  await page.waitForFunction(() => ['loaded', 'failed'].includes(window.__museStatus), null, { timeout: 90000 }).catch(() => said.push('not loaded within 90 s'));
  await page.evaluate(helpers);
  if (js.length) await page.evaluate(js.join('|')).then((r) => { if (r !== undefined) console.log(name, '=', JSON.stringify(r)); }, (e) => said.push(`js: ${e.message.split('\n')[0].slice(0, 300)}`));
  if (!await page.evaluate(() => window.__shootNow)) await page.waitForTimeout(+(wait || 2500));
  const file = `${out}/${name}${name.endsWith('.jpg') ? '' : '.png'}`;
  await page.screenshot({ path: file, ...(name.endsWith('.jpg') && { type: 'jpeg', quality: 88 }) });
  if (said.length) failed++;
  console.log(said.length ? 'BAD ' : 'ok  ', file, said.slice(0, 4).join(' | '));
  await page.close();
}

const queue = [...specs];
await Promise.all(Array.from({ length: 3 }, async () => { while (queue.length) await shoot(queue.shift()); }));
await browser.close();
process.exit(failed ? 1 : 0);
