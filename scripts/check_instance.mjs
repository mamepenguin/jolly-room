// What an instance does over its hours, weathers, seasons and days, without looking at pictures.
//   node scripts/check_instance.mjs URL INSTANCE [DAYS]        URL = where index.html is served; DAYS = 14
// Fails on an error in the console, on an activity that never comes up in DAYS, on a prop that hangs in the air and on a seat with nothing under it.
// Prints what the room and the body rule out, which may be as intended, and the days as planned.
import { chromium } from '../tests/browser.mjs';
import { standing } from '../tests/ways_in_page.mjs';

const [base, inst, days = '14'] = process.argv.slice(2);
if (!inst) { console.error('usage: node scripts/check_instance.mjs URL INSTANCE [DAYS]'); process.exit(2); }
const url = `${base.replace(/\/(index\.html)?$/, '')}/index.html?instance=${inst}`;
const browser = await chromium.launch({ args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] });
const bad = [];

async function open(query, again = true) {
  const page = await browser.newPage({ viewport: { width: 640, height: 400 } });
  const said = [];
  page.on('console', (m) => { if (['error', 'warning'].includes(m.type())) said.push(m.text().slice(0, 300)); });
  page.on('pageerror', (e) => said.push(String(e).slice(0, 300)));
  await page.goto(`${url}&${query}`);
  await page.waitForFunction(() => ['loaded', 'failed'].includes(window.__museStatus), null, { timeout: 90000 }).catch(() => said.push('not loaded within 90 s'));
  // a small file server turns connections away when many pages ask at once; that says nothing about the instance
  if (again && said.some((t) => t.includes('net::ERR_CONNECTION'))) { await page.close(); return open(query, false); }
  return { page, said };
}

// under a sky that is always sunny, what is for rainy days would seem never to come up
const { page, said } = await open('date=2026-12-18&at=15:00&weather=climate');
if (await page.evaluate(() => window.__museStatus) !== 'loaded') { console.log(`FAIL ${inst} does not load: ${said.join(' | ')}`); await browser.close(); process.exit(1); }
const r = await page.evaluate((n) => {
  const R = window.__museRoles, M = window.__museMotion;
  const planned = Array.from({ length: n }, (_, i) => {
    const key = new Date(Date.UTC(2026, 11, 18 + i * 13)).toISOString().slice(0, 10);          // days apart, through the seasons
    return { key, acts: window.__museLife.plan(key).segments.map(({ start, id, way, place }) => ({ start, id, way, place })) };
  });
  const ways = Object.values(R.ways()).flat();
  const props = [...new Set(ways.flatMap((w) => Object.values(w.bind ?? {})))];
  return { planned, ways: R.ways(), unreached: R.unreached(), props: Object.fromEntries(props.map((p) => [p, M.restGap(p)])) };
}, +days);
const { bare, blank } = await page.evaluate(standing, inst);
await page.close();
for (const k of bare) bad.push(`nothing to sit or lie on at places.${k}`);
const clock = (m) => `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
for (const d of r.planned.slice(0, 3)) console.log(d.key, d.acts.map((a) => `${clock(a.start)} ${a.id}${a.way && a.way !== a.id ? `/${a.way}` : ''}${a.place ? `@${a.place}` : ''}`).join('  '));
const seen = new Set(r.planned.flatMap((d) => d.acts.map((a) => a.id)));
for (const [id, list] of Object.entries(r.ways)) {
  console.log(`${id}: ${list.map((w) => `${w.way}@${w.place}`).join(', ') || 'nowhere in this room'}`);
  if (list.length && !seen.has(id)) bad.push(`${id} never comes up in ${days} days`);
}
if (blank.length) console.log(`stands before nothing: ${blank.join(', ')}`);
console.log(`out of reach: ${r.unreached.join('; ') || 'nothing'}`);
for (const [p, g] of Object.entries(r.props)) if (!g || Math.abs(g.gap) > 0.01) bad.push(`${p} is ${g ? `${g.gap} m off ${g.on}` : 'over nothing'}`);

const skies = [['spring', '2027-04-10'], ['summer', '2027-07-20'], ['autumn', '2026-10-30'], ['winter', '2026-12-18']]
  .flatMap(([season, date]) => (season === 'winter' ? ['sunny', 'cloudy', 'rain', 'snow'] : ['sunny', 'rain']).map((weather) => ({ season, date, weather })));
const HOURS = ['06:00', '07:30', '10:00', '12:30', '16:00', '17:30', '21:30'];
const queue = [...skies];
await Promise.all(Array.from({ length: 3 }, async () => {
  while (queue.length) {
    const { season, date, weather } = queue.shift();
    const o = await open(`date=${date}&at=${HOURS[0]}&weather=${weather}`);
    for (const at of HOURS) {
      const before = o.said.length;
      await o.page.evaluate((t) => window.__museLife.setTime(t), at).catch((e) => o.said.push(e.message.split('\n')[0]));
      await o.page.waitForTimeout(500);
      if (o.said.length > (at === HOURS[0] ? 0 : before)) bad.push(`${season} ${weather} ${at}: ${o.said.slice(at === HOURS[0] ? 0 : before).slice(0, 3).join(' | ')}`);
    }
    await o.page.close();
  }
}));
if (said.length) bad.push(`console: ${said.slice(0, 5).join(' | ')}`);
await browser.close();
console.log(bad.length ? `FAIL ${inst}\n  ${bad.join('\n  ')}` : `PASS ${inst}: ${skies.length} skies at ${HOURS.length} hours, ${days} days planned, nothing complained`);
process.exit(bad.length ? 1 : 0);
