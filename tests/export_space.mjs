// A room written by scripts/export_space.mjs, made in a copy without node_modules and served with nothing else beside it, under a policy that
// lets it ask for its own files only: it opens, and every season, weather and hour finds what it asks for. The host forbids the browser to
// keep anything and names each file's content, as Muse's shared pages do.
//   node tests/export_space.mjs [INSTANCE ...]        without names: the samples, and rooms begun with start_instance.py
import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { chromium } from './browser.mjs';
import { bundle } from '../scripts/bundle.mjs';

const from = path.resolve(import.meta.dirname, '..'), at = fs.mkdtempSync(path.join(os.tmpdir(), 'space-'));
const results = [];
const check = (name, ok, detail) => { results.push(Boolean(ok)); console.log(ok ? 'PASS' : 'FAIL', name, ok ? '' : String(detail).slice(0, 800)); };
const start = (...args) => execFileSync('python3', ['scripts/start_instance.py', ...args], { cwd: at, encoding: 'utf8', stdio: 'pipe' });
const write = (...args) => spawnSync('node', ['scripts/export_space.mjs', ...args], { cwd: at, encoding: 'utf8' });
const POLICY = "default-src 'self'; script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self'";
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json' };
const SKIES = [['2027-04-10', 'sunny'], ['2027-04-10', 'rain'], ['2027-07-20', 'sunny'], ['2026-10-30', 'cloudy'], ['2026-12-18', 'snow'], ['2027-01-02', 'sunny']];
const HOURS = ['06:00', '10:00', '12:30', '16:00', '17:30', '21:30'];

for (const d of ['app', 'scripts', 'assets/studio/figures']) fs.cpSync(path.join(from, d), path.join(at, d), { recursive: true });
fs.mkdirSync(path.join(at, 'kit'));
const shipped = path.join(from, 'kit/engine.js');
fs.writeFileSync(path.join(at, 'kit/engine.js'), fs.existsSync(shipped) ? fs.readFileSync(shipped) : await bundle());
const sent = [];
let policy = 'no-store';
const server = http.createServer((q, r) => {
  const f = path.join(at, 'space', decodeURIComponent(new URL(q.url, 'http://x').pathname));
  if (!fs.existsSync(f) || !fs.statSync(f).isFile()) { r.writeHead(404).end(); return; }
  const body = fs.readFileSync(f), etag = `"${createHash('sha1').update(body).digest('hex')}"`;
  const headers = { 'content-type': TYPES[path.extname(f)] ?? 'application/octet-stream', 'content-security-policy': POLICY, 'cache-control': policy, etag };
  const same = q.headers['if-none-match'] === etag;
  sent.push([q.url.split('?')[0], same ? 304 : 200]);
  r.writeHead(same ? 304 : 200, headers).end(same ? undefined : body);
});
await new Promise((ok) => { server.listen(0, '127.0.0.1', ok); });
const browser = await chromium.launch({ args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] });

const CAN = `export const shapes = {
  wateringCan(P, { THREE, mesh, turned, material }) {
    const g = new THREE.Group(), body = material(P.body);
    const lid = mesh(new THREE.CircleGeometry(P.radius * 0.9, 24), body, 'Can_Lid'); lid.rotation.x = -Math.PI / 2; lid.position.y = P.height;
    g.add(mesh(turned([[0.0001, 0], [P.radius, 0], [P.radius, P.height]]), body, 'Can_Body'), lid);
    return { object: g, parts: { lid: (v) => { lid.rotation.x = -Math.PI / 2 + v; } } };
  },
  mug(P, { THREE, mesh, material }) { const map = P.pattern, box = mesh(new THREE.BoxGeometry(0.1, 0.1, 0.1), material({ map, color: '#d8c8b0' }), 'Own_Mug'); box.position.y = 0.05; return { object: box }; },
};
`;
const read = (rel) => JSON.parse(fs.readFileSync(path.join(at, rel), 'utf8')), put = (rel, v) => { fs.mkdirSync(path.dirname(path.join(at, rel)), { recursive: true }); fs.writeFileSync(path.join(at, rel), typeof v === 'string' ? v : JSON.stringify(v)); };
/** Gives "hers" shapes of her own: a can in her room, and a stool in a room laid on that one. */
function shapesOfHerOwn() {
  const can = { shape: 'wateringCan', radius: 0.07, height: 0.12, body: { map: 'ceramic', color: '#5b8f7a', rough: 0.5 }, at: [1.2, 0, 0.9], grip: [0, 0.1, 0] };
  put('app/packs/rooms/hers/pack.json', { ...read('app/packs/rooms/hers/pack.json'), shapes: 'shapes.js', props: { can, cup: { pattern: 'handknit' } } });
  put('app/packs/rooms/hers/shapes.js', CAN);
  put('app/packs/rooms/hers-new/pack.json', { id: 'hers-new', extends: '../hers/pack.json', shapes: 'more.js', props: { stool: { shape: 'stool', at: [1.5, 0, 0.9], grip: [0, 0.1, 0], wood: 'wood_table' } } });
  put('app/packs/rooms/hers-new/more.js', "export const shapes = { stool(P, { THREE, mesh, roundBox, material }) { const g = new THREE.Group(), top = mesh(roundBox(0.2, 0.03, 0.2), material(P.wood), 'Stool_Top'); top.position.y = 0.2; g.add(top); return { object: g }; } };\n");
  const I = read('app/instances/hers.json');
  put('app/instances/hers.json', { ...I, packs: { ...I.packs, room: '../packs/rooms/hers-new/pack.json' } });
}
/** A photo in her diary under a name of her own language. */
function photoOfHerOwn() {
  const diary = 'app/packs/memories/hers-diary';
  fs.mkdirSync(path.join(at, diary, 'photos'), { recursive: true });
  fs.copyFileSync(path.join(at, 'app/packs/memories/sample-diary/photos/snow.jpg'), path.join(at, diary, 'photos/雪の日 1.jpg'));
  put(`${diary}/pack.json`, { ...read(`${diary}/pack.json`), memories: [{ id: 'snow', date: '2026-10-01', place: '窓辺', text: '雪。', photo: 'photos/雪の日 1.jpg', lines: ['雪だね'] }] });
}
async function ownShapes(id) {
  const page = await browser.newPage({ viewport: { width: 390, height: 640 } });
  await page.goto(`http://127.0.0.1:${server.address().port}/${id}/index.html?date=2027-04-10&weather=sunny&at=12:30`);
  await page.waitForFunction(() => ['loaded', 'failed'].includes(window.__museStatus), null, { timeout: 45000 });
  const low = await page.evaluate(() => { const o = window.__studio?.scene.getObjectByName('Own_Mug'), rest = window.__studio?.scene.getObjectByName('Prop_cup'); return o && rest && o !== rest && o.position.y; });
  check('a shape that is one mesh stays where its code put it', low === 0.05, low);
  const seen = await page.evaluate(() => ['Can_Body', 'Stool_Top', 'Own_Mug', 'Mug_Handle', 'Spoon_Handle'].filter((n) => window.__studio?.scene.getObjectByName(n)));
  await page.close();
  check('shapes of her own are there, from both packs, and before the kit\'s of the same name', seen.join() === 'Can_Body,Stool_Top,Own_Mug,Spoon_Handle', seen);
}

async function tour(id) {
  const page = await browser.newPage({ viewport: { width: 390, height: 640 } }), said = [];
  page.on('pageerror', (e) => said.push(e.message));
  page.on('console', (m) => { if (['error', 'warning'].includes(m.type())) said.push(m.text()); });
  page.on('response', (r) => { if (r.status() >= 400) said.push(`${r.status()} ${new URL(r.url()).pathname}`); });
  for (const [date, weather] of SKIES) {
    await page.goto(`http://127.0.0.1:${server.address().port}/${id}/index.html?date=${date}&weather=${weather}&quality=${date === SKIES[0][0] ? 'phone' : 'desk'}`);
    const state = await page.waitForFunction(() => ['loaded', 'failed'].includes(window.__museStatus) && window.__museStatus, null, { timeout: 45000 }).then((h) => h.jsonValue(), () => 'slow');
    if (state !== 'loaded') { said.push(`${date} ${weather}: ${state}`); break; }
    for (const h of HOURS) { await page.evaluate((t) => window.__museLife.setTime(t), h); await page.waitForTimeout(250); }
    // the light's files are fetched behind the picture
    await page.waitForLoadState('networkidle', { timeout: 20000 }).catch(() => said.push(`${date}: still loading`));
  }
  await page.close();
  return [...new Set(said)].join(' | ');
}

/** What a later visit of one device receives. */
async function visits(id) {
  const maps = path.join(at, 'space', id, 'assets/textures');
  const pictures = fs.readdirSync(path.join(maps, 'half')).filter((f) => f.endsWith('_d.webp')).sort();
  const context = await browser.newContext({ viewport: { width: 390, height: 640 }, hasTouch: true, isMobile: true });
  const address = `http://127.0.0.1:${server.address().port}/${id}/index.html?date=2027-04-10&weather=sunny&at=12:30&quality=phone`;
  const visit = async (ctx = context) => {
    const page = await ctx.newPage(); sent.length = 0;
    await page.goto(address);
    await page.waitForFunction(() => window.__museStatus === 'loaded', null, { timeout: 45000 });
    // 'networkidle' comes once, and may have come before the room begins to fetch the light of the other hours
    for (let had = -1, end = Date.now() + 20000; had !== sent.length && Date.now() < end;) { had = sent.length; await page.waitForTimeout(1500); }
    const widths = await page.evaluate(() => Object.fromEntries([...window.__studio.lib.textures].map(([n, t]) => [n, t.value?.image?.width])));
    await page.close();
    return { widths, heavy: sent.filter(([u]) => /\.(glb|webp|bin)$/.test(u)) };
  };
  const first = await visit(), second = await visit(), anew = second.heavy.filter(([, s]) => s !== 304);
  check('a later visit receives no picture, shape or light again', first.heavy.length > 30 && second.heavy.length === first.heavy.length && !anew.length, `${first.heavy.length} ${second.heavy.length} ${anew.slice(0, 5)}`);
  const name = (f) => f.replace(/\.webp$/, ''), old = pictures.find((f) => second.widths[name(f)] && first.heavy.some(([u]) => u.endsWith(`half/${f}`)));
  fs.copyFileSync(path.join(maps, old), path.join(maps, 'half', old));
  const third = await visit(), got = third.heavy.filter(([, s]) => s !== 304).map(([u]) => path.basename(u));
  check('a file that was changed is received, and it alone, and is what is shown', got.join() === old && third.widths[name(old)] > second.widths[name(old)], `${got} ${old} ${third.widths[name(old)]}`);
  const fourth = await visit();
  check('the changed file is kept in place of the old one', fourth.heavy.every(([, s]) => s === 304), fourth.heavy.filter(([, s]) => s !== 304).slice(0, 5));
  policy = 'max-age=3600';
  const cacheable = await browser.newContext({ viewport: { width: 390, height: 640 }, hasTouch: true, isMobile: true });
  await visit(cacheable);
  const later = await visit(cacheable);
  check('where the browser may keep files itself, none is asked after', !later.heavy.length, `${later.heavy.length} ${later.heavy.slice(0, 3)}`);
  policy = 'no-store';
  await cacheable.close();
  const without = await browser.newContext({ viewport: { width: 390, height: 640 } });
  await without.addInitScript(() => { Object.defineProperty(window, 'caches', { get() { throw new DOMException('no', 'SecurityError'); } }); });
  check('a page that may keep nothing still opens', await visit(without).then(() => true, () => false), '');
  await without.close(); await context.close();
}

try {
  let ids = process.argv.slice(2);
  if (!ids.length) {
    start('hers', '--name', 'A & <b>', '--body', 'cat', '--paint'); start('guest', '--name', 'こ', '--body', 'bear', '--room', 'loft'); shapesOfHerOwn(); photoOfHerOwn();
    ids = ['jolly', 'mint', 'cat', 'bear', 'hers', 'guest'];
  }
  for (const id of ids) { const r = write(id); check(`${id} is written`, r.status === 0, r.stderr); if (r.status === 0) console.log('    ', r.stdout.trim()); }
  const queue = [...ids];
  await Promise.all([0, 1, 2].map(async () => { while (queue.length) { const id = queue.shift(), wrong = await tour(id); check(`${id} opens and lacks nothing`, !wrong, wrong); } }));
  const models = fs.readdirSync(path.join(at, 'space', ids[0]), { recursive: true }).filter((f) => f.endsWith('.glb'));
  check('the shapes are written small', models.length && models.every((f) => fs.readFileSync(path.join(at, 'space', ids[0], f)).readUInt16BE(0) === 0x1f8b), models);
  if (ids.includes('hers')) {
    await ownShapes('hers');
    const own = 'app/packs/rooms/hers/shapes.js', keep = fs.readFileSync(path.join(at, own), 'utf8');
    for (const [what, text, word] of [['has code in another file', `export * from '${'./more.js'}';\n${keep}`, 'import'], ['imports', `import * as THREE from 'three';\n${keep}`, 'import']]) {
      put(own, text); const r = write('hers');
      check(`a shape that ${what} is not exported`, r.status !== 0 && r.stderr.includes('shapes.js') && r.stderr.includes(word), r.stderr || r.stdout);
    }
    put(own, keep);
  }
  await visits(ids[0]);
  const again = write(ids[0]);
  check('a second export takes the place of the first', again.status === 0, again.stderr);
  fs.mkdirSync(path.join(at, 'mine')); fs.writeFileSync(path.join(at, 'mine/index.html'), 'mine');
  check('a folder that is no export is left alone', write(ids[0], 'mine').status !== 0 && fs.readFileSync(path.join(at, 'mine/index.html'), 'utf8') === 'mine', 'overwritten');
  const picture = path.join('app/textures', fs.readdirSync(path.join(at, 'space', ids[0], 'assets/textures/half')).filter((f) => f.endsWith('_d.webp')).sort()[0]);
  fs.appendFileSync(path.join(at, picture), 'x');
  const old = write(ids[0]);
  check('a picture changed without its small copy is not exported', old.status !== 0 && /half_textures\.py/.test(old.stderr), old.stderr || old.stdout);
  fs.copyFileSync(path.join(from, picture), path.join(at, picture));
  fs.appendFileSync(path.join(at, 'app/js/core/mood.js'), '\n// changed\n');
  const stale = write(ids[0]);
  check('an engine older than app/js is not used', stale.status !== 0 && /bundle\.mjs/.test(stale.stderr), stale.stderr || stale.stdout);
} finally {
  await browser.close(); server.close();
  fs.rmSync(at, { recursive: true, force: true });
}
const failed = results.filter((ok) => !ok).length;
console.log(failed ? `FAIL ${failed}` : 'PASS', `${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);
