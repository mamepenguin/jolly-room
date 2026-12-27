// What the guide has everybody run first: each way of beginning a character gives a room that opens, in a copy of app/
// and scripts/ of its own.
//   node tests/start_instance.mjs
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { chromium } from './browser.mjs';

const from = path.resolve(import.meta.dirname, '..'), at = fs.mkdtempSync(path.join(os.tmpdir(), 'starter-'));
const results = [];
const check = (name, ok, detail) => { results.push(Boolean(ok)); console.log(ok ? 'PASS' : 'FAIL', name, ok ? '' : String(detail).slice(0, 600)); };
const run = (...args) => execFileSync('python3', args, { cwd: at, encoding: 'utf8', stdio: 'pipe' });

for (const d of ['app', 'scripts', 'assets/studio/figures', 'assets/studio/rooms']) fs.cpSync(path.join(from, d), path.join(at, d), { recursive: true });
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.wasm': 'application/wasm' };
const server = http.createServer((q, r) => {
  const f = path.join(at, 'app', decodeURIComponent(new URL(q.url, 'http://x').pathname));
  if (!fs.existsSync(f) || !fs.statSync(f).isFile()) { r.writeHead(404).end(); return; }
  r.writeHead(200, { 'content-type': TYPES[path.extname(f)] ?? 'application/octet-stream' }); fs.createReadStream(f).pipe(r);
});
await new Promise((ok) => { server.listen(0, '127.0.0.1', ok); });
const browser = await chromium.launch({ args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] });

const ways = {
  plain: [[]], eared: [['--body', 'cat', '--paint']], round: [['--body', 'bear']], paint: [['--paint']], own: [['--room']], later: [[], ['--room', 'annex']],
  guest: [['--room', 'loft']], back: [['--room', 'loft'], ['--room', 'diorama']],
  bare: [['--room', 'loft'], ['without', 'tidy'], ['--room']], owned: [[], ['write'], ['--room', 'loft']],
};
const told = {}, OWN = { tree: null, bed: null };
const day = (id) => path.join(at, 'app/packs/behaviors', `${id}-day/pack.json`), read = (f) => JSON.parse(fs.readFileSync(f, 'utf8'));
const write = (id) => fs.writeFileSync(day(id), JSON.stringify({ ...read(day(id)), reactions: { targets: OWN } }));
async function opens(id) {
  const page = await browser.newPage({ viewport: { width: 480, height: 300 } }), said = [];
  page.on('pageerror', (e) => said.push(e.message)); page.on('console', (m) => { if (m.type() === 'error') said.push(m.text()); });
  await page.goto(`http://127.0.0.1:${server.address().port}/index.html?instance=${id}&at=12:30`);
  const status = await page.waitForFunction(() => ['loaded', 'failed'].includes(window.__museStatus) && window.__museStatus, null, { timeout: 60000 }).then((h) => h.jsonValue(), () => 'slow');
  await page.close();
  return status === 'loaded' && !said.length ? null : `${status}: ${said.join(' | ')}`;
}
try {
  for (const [id, runs] of Object.entries(ways)) {
    let wrong = null;
    try {
      for (const more of runs) told[id] = more[0] === 'write' ? write(id) : more[0] === 'without' ? run('scripts/behavior_pack.py', `${id}-day`, ...more) : run('scripts/start_instance.py', id, '--name', 'こ', ...more);
    } catch (e) { wrong = e.stderr; }
    check(`start_instance ${id}: ${runs.map((r) => r.join(' ') || 'no option').join(', then ')}`, !wrong, wrong);
  }
  for (const [room, day] of [['own', 'own-day'], ['annex', 'later-day'], ['loft', 'spare-day']]) {
    let said = '';
    try { said = run('scripts/prune_pack.py', room, '--behavior', day); } catch (e) { check(`prune_pack ${room} as it was copied`, false, e.stderr); continue; }
    check(`prune_pack ${room} as it was copied`, said.includes('nothing to take out'), said);
  }
  const nulls = (id) => Object.keys(read(day(id)).interactions?.targets ?? {}).sort().join(' ');
  check('a day is silent about what the loft has not', nulls('guest') === 'bookshelf hobby telescope', nulls('guest'));
  check('and back home it is told what stays silent', /silent +.*hobby/.test(told.back), told.back);
  const kept = Object.keys(read(day('owned')).reactions.targets);
  check('what the owner wrote stays, beside what the loft has not', ['tree', 'bed', 'telescope'].every((k) => kept.includes(k)), kept);
  const room = (id) => read(path.join(at, 'app/instances', `${id}.json`)).packs.room.split('/').at(-2);
  const lives = Object.keys(ways).map(room).join(' ');
  check('each lives where it was told to', lives === 'diorama eared diorama paint own annex loft diorama bare loft', lives);
  await Promise.all([0, 1].map(async (k) => { for (const id of Object.keys(ways).filter((_, i) => i % 2 === k)) { const wrong = await opens(id); check(`${id} opens`, !wrong, wrong); } }));
} finally {
  await browser.close(); server.close();
  fs.rmSync(at, { recursive: true, force: true });
}
const failed = results.filter((ok) => !ok).length;
console.log(failed ? `FAIL ${failed}` : 'PASS', `${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);
