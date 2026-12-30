// Whatever scripts/behavior_pack.py leaves out, the room still opens, once what its `see to it:` lines name is put right.
//   node tests/behavior_pack.mjs URL [INSTANCE]      URL = the page with no query
// Every activity, way and errand in turn, on copies of the packs that only the page under test is given.
import { chromium } from './browser.mjs';
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { overlay, resolve } from '../app/js/core/overlay.js';

const [url, instance = 'jolly'] = process.argv.slice(2);
const APP = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../app'), TOOLS = path.join(APP, '../scripts');
const SMALL = { viewport: { width: 200, height: 300 } };
// a day begins with these two
const NEEDED = ['sleep', 'wakeUp'];
const results = [];
const check = (name, ok, detail) => { results.push(Boolean(ok)); console.log(ok ? 'PASS' : 'FAIL', name, ok ? '' : detail); };
const read = (f) => JSON.parse(fs.readFileSync(f, 'utf8'));

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'behavior-pack-'));
const pack = path.basename(path.dirname(read(path.join(APP, 'instances', `${instance}.json`)).packs.behavior));
// a pack that stands by itself is tried as it is and through one that extends it, as every new character has it
const ALONE = !read(path.join(APP, 'packs/behaviors', pack, 'pack.json')).extends;

/** The tool and the packs' JSON, with a room's own shapes, alone in a folder. */
function copy(name, { memory = true, heir = false } = {}) {
  const dir = path.join(root, name);
  for (const part of ['instances', 'packs']) fs.cpSync(path.join(APP, part), path.join(dir, 'app', part), { recursive: true, filter: (f) => fs.statSync(f).isDirectory() || /\.(json|js)$/.test(f) });
  fs.mkdirSync(path.join(dir, 'scripts')); for (const f of ['behavior_pack.py', 'packs.py']) fs.copyFileSync(path.join(TOOLS, f), path.join(dir, 'scripts', f));
  const file = path.join(dir, 'app/instances', `${instance}.json`), { packs, ...rest } = read(file);
  if (!memory) delete packs.memory;
  if (heir) {
    fs.mkdirSync(path.join(dir, 'app/packs/behaviors/heir'));
    fs.writeFileSync(path.join(dir, 'app/packs/behaviors/heir/pack.json'), JSON.stringify({ id: 'heir', extends: `../${pack}/pack.json` }));
    packs.behavior = '../packs/behaviors/heir/pack.json';
  }
  fs.writeFileSync(file, JSON.stringify({ ...rest, packs }));
  return dir;
}
const without = (dir, what, heir) => new Promise((done) => execFile('python3', ['scripts/behavior_pack.py', heir ? 'heir' : pack, 'without', what], { cwd: dir }, (err, out, said) => done({ failed: Boolean(err), text: `${out}${said}` })));

/** A pack as it is once everything it extends is read in. */
function laid(file) {
  const { extends: from, ...own } = read(file);
  return from ? overlay(laid(path.resolve(path.dirname(file), from)), own) : resolve(own);
}

/** What a `see to it: FILE: PATH names what is out; make it LIST` asks for. */
function putRight(dir, text) {
  for (const [, file, at, list] of text.matchAll(/^see to it: (\S+): (\S+) names what is out; make it (\[.*?\])(?:,|$)/gm)) {
    const whole = read(path.join(dir, file)), keys = at.match(/[^.[\]]+/g);
    // a pack that extends another holds the path only once it is written there
    const set = (v, [k, ...more]) => (k === undefined ? JSON.parse(list) : Array.isArray(v) ? v.map((q, i) => (i === +k ? set(q, more) : q)) : { ...v, [k]: set(v?.[k], more) });
    fs.writeFileSync(path.join(dir, file), JSON.stringify(set(whole, keys)));
  }
}

async function opens(browser, dir) {
  const page = await browser.newPage(SMALL);
  let said = '';
  page.on('console', (m) => { if (m.type() === 'error') said ||= m.text().slice(0, 300); });
  await page.route((u) => /\/(packs|instances)\/.*\.json$/.test(u.pathname), (r) => {
    const file = path.join(dir, 'app', new URL(r.request().url()).pathname.match(/\/((?:packs|instances)\/.*)$/)[1]);
    return fs.existsSync(file) ? r.fulfill({ path: file, contentType: 'application/json' }) : r.continue();
  });
  await page.goto(`${url}?instance=${instance}&at=12:00`);
  await page.waitForFunction(() => ['loaded', 'failed'].includes(window.__museStatus), null, { timeout: 120000 }).catch(() => {});
  const status = await page.evaluate(() => window.__museStatus);
  await page.close();
  return { ok: status === 'loaded' && !said, status, said };
}

const { text: list } = await without(copy('list'), '?');
const [ways, errands] = list.match(/there are (.*); errands (.*)/).slice(1).map((s) => s.trim().split(', '));
const all = [...new Set([...ways.map((w) => w.split('/')[0]), ...ways, ...errands])].filter((w) => !NEEDED.includes(w.split('/')[0]));
check(`there are activities, ways and errands to leave out (${all.length})`, ways.length > 20 && errands.length > 0, list);

const browser = await chromium.launch({ args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] });
/** The walk of a pack and the birds, each with the taps that ask for it. */
const askedOf = (dir, heir) => {
  const B = laid(path.join(dir, 'app/packs/behaviors', heir ? 'heir' : pack, 'pack.json'));
  const taps = (kind) => [B.interactions.character, ...Object.values(B.interactions.targets)].flat().filter((x) => x.kind === kind);
  return { walk: { of: B.outings, taps: taps('outing') }, birds: { of: B.birds, taps: taps('bird') } };
};
const jobs = all.flatMap((what) => [{ what }, ...(ALONE ? [{ what, heir: true }] : []), { what, memory: false }]);
await Promise.all([0, 1, 2, 3].map(async () => {
  for (let job; (job = jobs.shift());) {
    const { what, memory = true, heir = false } = job, name = `without ${what}${memory ? '' : ', in a room without memories'}${heir ? ', in a pack that extends' : ''}`;
    const dir = copy(name.replace(/\W+/g, '-'), { memory, heir });
    const before = askedOf(dir, heir);
    const { failed, text } = await without(dir, what, heir);
    if (failed) { check(name, false, text.slice(-300)); continue; }
    putRight(dir, text);
    const after = askedOf(dir, heir);
    for (const [it, gone] of [['walk', 'outing'], ['birds', 'bird']]) {
      if (what === gone) check(`${name}: the ${it} and the taps that ask for it go too`, !after[it].of && !after[it].taps.length, after[it].taps);
      else check(`${name}: the ${it} and the taps that ask for it stay`, before[it].of && before[it].taps.length && isDeepStrictEqual(after[it], before[it]), after[it]);
    }
    // the pack is the same with and without memories: the page is asked once
    if (!memory) { check(`${name}: the tool goes through`, true); continue; }
    const r = await opens(browser, dir);
    check(name, r.ok, r);
  }
}));
await browser.close();
fs.rmSync(root, { recursive: true, force: true });
const bad = results.filter((r) => !r).length;
console.log(bad ? 'FAIL' : 'PASS', `${results.length - bad}/${results.length} passed`);
process.exit(bad ? 1 : 0);
