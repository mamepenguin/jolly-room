// One character's room as a page of plain files: index.html and assets/, nothing to build or to run on a server.
//   node scripts/export_space.mjs INSTANCE [DIR]        DIR = space/INSTANCE; an earlier export there is replaced
// Says which files differ from the earlier export: only those have to be put up again.
// Needs only Node. Of the packs it takes what this instance reads, so nothing of the other rooms goes along.
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { gzipSync } from 'node:zlib';
import { ENGINE, MODULES, bundle, firstLine } from './bundle.mjs';
import { overlay, shapeFiles } from '../app/js/core/overlay.js';
import { slipsInShapes, stringsOf } from './packs.mjs';

const ROOT = path.resolve(import.meta.dirname, '..'), APP = path.join(ROOT, 'app');
const [id, dir] = process.argv.slice(2);
const stop = (why) => { console.error(why); process.exit(1); };
if (!/^[a-z0-9][a-z0-9-]*$/.test(id ?? '')) stop('usage: node scripts/export_space.mjs INSTANCE [DIR]');
const OUT = path.resolve(dir ?? path.join(ROOT, 'space', id)), MAIN = 'js/core/main.js';

const take = new Set();                                  // paths under app/ that go as they are
const read = (rel) => {
  try { return JSON.parse(fs.readFileSync(path.join(APP, rel), 'utf8')); } catch (e) { return stop(`app/${rel}: ${e.code === 'ENOENT' ? 'is not there' : e.message}`); }
};
const beside = (rel, name) => path.posix.normalize(path.posix.join(path.posix.dirname(rel), name));
const FILES = ['glb', 'materialsFile', 'light', 'module'];

/** A pack with what it extends under it, as app/js/core/config.js reads it; the files it names as paths under app/. */
function pack(rel) {
  take.add(rel);
  const { extends: from, ...own } = read(rel);
  const base = from ? pack(beside(rel, from)) : {};
  return { ...overlay(base, { ...own, ...Object.fromEntries(FILES.filter((k) => typeof own[k] === 'string').map((k) => [k, beside(rel, own[k])])) }), ...shapeFiles(base, own, (name) => beside(rel, name)) };
}
function* strings(v) {
  if (typeof v === 'string') yield v;
  else if (v && typeof v === 'object') for (const w of Object.values(v)) yield* strings(w);
}
function* maps(v) {
  if (v && typeof v === 'object') for (const [k, w] of Object.entries(v)) if (k === 'map' && typeof w === 'string') yield w; else yield* maps(w);
}

const instance = `instances/${id}.json`, I = read(instance);
take.add(instance);
const table = read('textures/textures.json'), used = new Set();
for (const [kind, name] of Object.entries(I.packs)) {
  const at = beside(instance, name), P = pack(at);
  if (P.module && !MODULES.includes(P.module)) stop(`${at}: ${P.module} is not in the bundle; scripts/bundle.mjs lists what is`);
  for (const k of ['glb', 'materialsFile', 'light']) if (P[k]) take.add(P[k]);
  for (const f of P.shapes ?? []) {
    if (!fs.existsSync(path.join(APP, f))) stop(`app/${f}: is not there`);
    const code = fs.readFileSync(path.join(APP, f), 'utf8');
    for (const slip of slipsInShapes(code)) stop(`app/${f} ${slip}`);
    for (const s of [...stringsOf(code), ...strings(P.props)]) if (Object.hasOwn(table, s)) used.add(s);
    take.add(f);
  }
  if (P.light) for (const s of strings(read(P.light))) if (/\.(webp|bin|png|jpg)$/.test(s)) take.add(beside(P.light, s));
  if (kind === 'memory') for (const s of strings(P)) if (/^[\w./-]+\.(jpe?g|png|webp)$/i.test(s)) take.add(beside(at, s));
  for (const m of [...maps(P), ...(P.materialsFile ? maps(read(P.materialsFile)) : [])]) used.add(m);
}
for (const m of used) if (!table[m]) stop(`the texture ${m} is not in app/textures/textures.json`);
for (const n of fs.readdirSync(path.join(APP, 'textures'))) if (used.has(n.match(/^(\w+)_[a-z]+\.webp$/)?.[1])) take.add(`textures/${n}`);
// phones read small copies of the large pictures; an old copy would show them what was there before
const sets = [...take].flatMap((rel) => rel.match(/^textures\/((\w+)_[a-z]+\.webp)$/) ? [rel.match(/^textures\/((\w+)_[a-z]+\.webp)$/)] : []).filter(([, , m]) => table[m].half);
const made = sets.length ? read('textures/half/made.json') : {};
for (const [, file] of sets) {
  if (made[file] !== createHash('sha1').update(fs.readFileSync(path.join(APP, 'textures', file))).digest('hex')) stop(`app/textures/half/${file} is not made from app/textures/${file}: python3 scripts/half_textures.py`);
  take.add(`textures/half/${file}`);
}
for (const rel of take) if (!fs.existsSync(path.join(APP, rel))) stop(`app/${rel}: is not there`);

let engine = fs.existsSync(ENGINE) ? fs.readFileSync(ENGINE, 'utf8') : '';
if (engine.split('\n', 1)[0] !== firstLine()) engine = await bundle().catch((e) => stop(e.code === 'ERR_MODULE_NOT_FOUND' ? 'app/js is not what kit/engine.js was made from: undo the change there, or npm i and node scripts/bundle.mjs' : e.message));

const swap = (s, what, to) => (what.test(s) ? s.replace(what, () => to) : stop(`app/index.html has no ${what}`));
const text = (s) => s.replaceAll('&', '&amp;').replaceAll('<', '&lt;');
let page = fs.readFileSync(path.join(APP, 'index.html'), 'utf8');
page = swap(page, /<meta name="muse-instance" content="[^"]*">/, `<meta name="muse-instance" content="${id}">`);
page = swap(page, /<title>[^<]*<\/title>/, `<title>${text(I.title ?? I.name ?? id)}</title>`);
page = swap(page, /<script type="importmap">[\s\S]*?<\/script>\n/, '');
// a phone may hold on to a file of the same address for days: the page asks for this very text
page = swap(page, /'\.\/js\/core\/main\.js'/, `'./assets/${MAIN}?v=${createHash('sha1').update(engine).digest('hex').slice(0, 10)}'`);

const written = () => Object.fromEntries(['index.html', 'assets'].flatMap((n) => {
  const p = path.join(OUT, n);
  return !fs.existsSync(p) ? [] : n === 'assets' ? fs.readdirSync(p, { recursive: true, withFileTypes: true }).filter((e) => e.isFile() && e.name !== '.DS_Store').map((e) => path.join(e.parentPath, e.name)) : [p];
}).map((p) => [path.relative(OUT, p).split(path.sep).join('/'), createHash('sha1').update(fs.readFileSync(p)).digest('hex')]));
const before = written();
if (fs.existsSync(OUT) && fs.readdirSync(OUT).length) {
  if (!fs.existsSync(path.join(OUT, 'assets', MAIN))) stop(`${OUT} holds something that is no export`);
  for (const n of ['index.html', 'assets']) fs.rmSync(path.join(OUT, n), { recursive: true, force: true });
}
const put = (rel, data) => { const to = path.join(OUT, rel); fs.mkdirSync(path.dirname(to), { recursive: true }); fs.writeFileSync(to, data); return Buffer.byteLength(data); };
// a host may send shapes as they are, though they pack to half: the page unpacks them
const packed = (rel, data) => (rel.endsWith('.glb') ? gzipSync(data, { level: 9 }) : data);
const sizes = [...take].map((rel) => [rel, put(`assets/${rel}`, packed(rel, fs.readFileSync(path.join(APP, rel))))]);
sizes.push(['index.html', put('index.html', page)], [MAIN, put(`assets/${MAIN}`, engine)]);
sizes.push(['textures/textures.json', put('assets/textures/textures.json', `${JSON.stringify(Object.fromEntries(Object.entries(table).filter(([k]) => used.has(k))), null, 1)}\n`)]);
const mb = (n) => `${(n / 1e6).toFixed(1)} MB`;
const [big, size] = sizes.reduce((a, b) => (b[1] > a[1] ? b : a));
console.log(`${path.relative(process.cwd(), OUT) || '.'}: ${sizes.length} files, ${mb(sizes.reduce((n, [, s]) => n + s, 0))}; the largest is ${big}, ${mb(size)}`);
if (Object.keys(before).length) {
  const after = written(), fresh = Object.keys(after).filter((n) => after[n] !== before[n]), gone = Object.keys(before).filter((n) => !after[n]);
  console.log(fresh.length + gone.length ? 'since the earlier export:' : 'the same as the earlier export');
  for (const n of fresh) console.log(`  ${before[n] ? 'changed' : 'new    '} ${n}`);
  for (const n of gone) console.log(`  gone    ${n}`);
}
if (I.realWeather?.lat != null) console.log('realWeather holds a place: whoever can open the page can read it');
