// Brings a room made with an earlier kit up to this kit's engine, guides, textures and sample days (app/packs/behaviors). Characters,
// memories, the days of one's own and everything else in it stay; a day of one's own that gives a list whole is made to say only what it
// changes in the sample below, so that what the kit adds there comes in.
//   node NEW_KIT/scripts/update_room.mjs PROJECT [--dry] [--over]
// PROJECT = the folder the room was made in. --dry only says what would be done. Needs only Node.
// A room of the kit that the project has not comes in whole. One that it has is renewed only if nobody lives in it and nothing in it was
// changed; else it stays, and looks as it did.
// It stops, with nothing written, at a file of the kit's that was changed by hand; --over replaces those too.
// What it replaces is kept in PROJECT/before-update-N. kit/known.json holds the git hash of every such file this kit ever had.
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { overlay, resolve } from '../app/js/core/overlay.js';
import { bySigns, text, unordered } from './signs.mjs';

const KIT = path.resolve(import.meta.dirname, '..'), KNOWN = 'kit/known.json', PAGE = 'app/index.html';
const args = process.argv.slice(2), dry = args.includes('--dry'), over = args.includes('--over'), [dir] = args.filter((a) => !a.startsWith('--'));
const stop = (why) => { console.error(why); process.exit(1); };
if (!dir || args.some((a) => a.startsWith('--') && !['--dry', '--over'].includes(a))) stop('usage: node NEW_KIT/scripts/update_room.mjs PROJECT [--dry] [--over]');
const TO = path.resolve(dir);
if (!fs.existsSync(path.join(KIT, KNOWN))) stop(`${KNOWN} is not there: run this from a copy of the shipped kit`);
if (!fs.existsSync(path.join(TO, PAGE)) || !fs.existsSync(path.join(TO, 'app/instances'))) stop(`${TO} is no project of this kit`);
if (fs.realpathSync(TO) === fs.realpathSync(KIT)) stop('PROJECT is this kit itself: unpack the new kit in a folder of its own and run it from there');

const OPENS = /(<meta name="muse-instance" content=")([^"]*)/;
const read = (root, n) => { const p = path.join(root, n); return fs.existsSync(p) ? fs.readFileSync(p) : null; };
const hash = (b) => createHash('sha1').update(`blob ${b.length}\0`).update(b).digest('hex');
/** The page as it ships: which room it opens is the owner's to choose. */
const plain = (n, b) => (n === PAGE ? Buffer.from(b.toString('utf8').replace(OPENS, '$1jolly')) : b);
const walk = (rel) => (fs.existsSync(path.join(TO, rel)) ? fs.readdirSync(path.join(TO, rel), { recursive: true, withFileTypes: true }) : [])
  .filter((e) => e.isFile() && e.name !== '.DS_Store').map((e) => path.relative(TO, path.join(e.parentPath, e.name)).split(path.sep).join('/'));

// a room may still stand on a texture, a sample day or a shape that the kit has no more
const ENGINE = /^(app\/(js|vendor)\/|kit\/|scripts\/|tests\/)/;
// tables that a texture of one's own is added to
const TABLES = ['app/textures/textures.json', 'app/textures/half/made.json'];
const both = (was, now) => { const next = { ...JSON.parse(was), ...JSON.parse(now) }; return isDeepStrictEqual(next, JSON.parse(was)) ? was : Buffer.from(`${JSON.stringify(next, null, 1)}\n`); };

const known = JSON.parse(read(KIT, KNOWN)), plan = [], edited = [];
// known too, but not to be replaced like the engine: the rooms, below, and who lives in them
const LIVED = /^app\/(packs\/rooms|instances)\//;
const ROOMS = 'app/packs/rooms/', roomOf = (n) => (n.startsWith(ROOMS) ? n.split('/')[3] : null);
for (const [n, hashes] of Object.entries(known)) {
  if (LIVED.test(n)) continue;
  const was = read(TO, n), now = read(KIT, n);
  if (!now && !(was && ENGINE.test(n))) continue;
  if (was && TABLES.includes(n)) { const next = both(was, now); if (next !== was) plan.push({ n, was, next }); continue; }
  // the small copies come out a little otherwise with another Pillow; they are made anew from the pictures
  if (was && !n.startsWith('app/textures/half/') && !hashes.includes(hash(plain(n, was)))) edited.push(n);
  const opens = n === PAGE && was?.toString('utf8').match(OPENS)?.[2];
  const next = now && opens ? Buffer.from(now.toString('utf8').replace(OPENS, (_, a) => a + opens)) : now;
  if (!was || !next || !was.equals(next)) plan.push({ n, was, next });
}
// kit/engine.js is made from everything in app/js: a file more there and it no longer fits
const added = walk('app/js').filter((n) => !known[n]);
if ((edited.length || added.length) && !over) stop([...edited.map((n) => `changed by hand: ${n}`), ...added.map((n) => `not from the kit: ${n}`), 'nothing written. --over replaces what was changed (a copy is kept) and leaves what is not from the kit'].join('\n'));

/** A pack with what it extends laid under it; `get`: the bytes of a file. */
const laid = (n, get) => { const { extends: from, preset: _, ...own } = JSON.parse(get(n)); return from ? overlay(laid(path.posix.join(path.posix.dirname(n), from), get), own) : resolve(own); };
/** The packs under one's own, down to the last. */
const under = (n) => { const { extends: from } = JSON.parse(read(TO, n)); if (!from) return []; const b = path.posix.join(path.posix.dirname(n), from); return [b, ...under(b)]; };
// what is said over a thing in the hand: since version 16 it is said over a gesture with it, and no more as it is picked up
const SAID = { eat: 'bite', read: 'turnPage', rodPractice: 'cast', touchKeepsake: 'turnKeepsake', drink: 'sip' };
function withWords(own, below, then) {
  const mine = own.reactions?.actions, had = below.reactions?.actions ?? {}, has = then.reactions?.actions ?? {}, out = { ...mine };
  for (const [from, to] of Object.entries(SAID)) {
    if (!mine || !(from in mine) || !(from in had)) continue;
    if (to in has && !(to in had) && !(to in mine)) {
      const { chance, ...said } = mine[from] ?? {};
      // the gesture comes at another pace than the pick-up did: as much more or less often than the sample as before
      const often = Number.isFinite(chance) && chance !== had[from].chance && { chance: +Math.min(1, (has[to].chance * chance) / had[from].chance).toFixed(3) };
      if (mine[from] === null) out[to] = null; else if (often || Object.keys(said).length) out[to] = { ...often, ...said };
    }
    if (!(from in has)) { if (mine[from] === null) delete out[from]; else out[from] = overlay(had[from], mine[from], ['reactions', 'actions', from]); }
  }
  return mine && !isDeepStrictEqual(out, mine) ? { ...own, reactions: { ...own.reactions, actions: out } } : own;
}
// lines of the sample that name the instrument by its word since version 23: one taken out by its old text is still taken out
const REWORDED = { 'ぽろろん♪': '{strum}♪', '静かな曲、ぽろんって弾こう': '静かな曲、{strum}って弾こう', 'ぽろん、って弾いてみよ': '{strum}、って弾いてみよ' };
const stillOut = (v, key = '') => (Array.isArray(v) ? v.map((x) => (key.endsWith('-') && Object.hasOwn(REWORDED, x) ? REWORDED[x] : stillOut(x)))
  : v !== null && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, stillOut(x, k)])) : v);
const json = (n) => JSON.parse(read(TO, n)), samples = new Set(Object.keys(known).map(roomOf).filter(Boolean));
/** A room of the project with those it lies on. */
const downFrom = (n, to) => { const b = to && path.posix.join(path.posix.dirname(n), to); return !b ? [] : [roomOf(b), ...(read(TO, b) ? downFrom(b, json(b).extends) : [])]; };
const opens = `app/instances/${read(TO, PAGE).toString('utf8').match(OPENS)?.[2]}.json`;
const before = JSON.parse(read(TO, KNOWN) ?? '{}'), ofKit = (n) => [...(known[n] ?? []), ...(before[n] ?? [])].includes(hash(read(TO, n)));
// a sample that is as it came lives there for nobody, unless the page opens it
const lived = new Set([
  ...walk('app/instances').filter((n) => n.endsWith('.json') && (n === opens || !ofKit(n))).flatMap((n) => downFrom(n, json(n).packs?.room)),
  ...walk('app/packs/rooms').filter((n) => n.endsWith('/pack.json') && !samples.has(roomOf(n))).flatMap((n) => downFrom(n, json(n).extends)),
]);
// the state of the rooms that were brought whole is in no release: the project's own list keeps it
const whole = Object.fromEntries(Object.keys({ ...before, ...known }).filter(roomOf).map((n) => [n, [...new Set([...(known[n] ?? []), ...(before[n] ?? [])])]])), stay = [];
/** The folders of the rooms of the kit that one of them lies on. */
const below = (n) => { const { extends: from } = JSON.parse(read(KIT, n)); if (!from) return []; const b = path.posix.join(path.posix.dirname(n), from); return [`${path.posix.dirname(b)}/`, ...below(b)]; };
for (const r of samples) {
  const has = walk(ROOMS + r), files = Object.keys(known).filter((n) => roomOf(n) === r && read(KIT, n));
  if (!files.includes(`${ROOMS}${r}/room.glb`)) continue;
  // a flattened pack names files as if they lay beside it: those that only a room below has come in with it
  const pack = `${ROOMS}${r}/pack.json`, borrowed = new Map();
  if (!read(TO, pack)?.equals(read(KIT, pack))) {
    for (const low of below(pack)) {
      for (const n of Object.keys(known).filter((f) => f.startsWith(low) && !f.endsWith('/pack.json') && read(KIT, f))) {
        const to = `${ROOMS}${r}/${n.slice(low.length)}`;
        if (!files.includes(to) && !borrowed.has(to)) borrowed.set(to, n);
      }
    }
  }
  const swaps = [...new Set([...files, ...borrowed.keys(), ...has])].map((n) => {
    const was = read(TO, n), raw = read(KIT, borrowed.get(n) ?? n);
    if (!raw || was?.equals(raw) || !n.endsWith('/pack.json') || !JSON.parse(raw).extends) return { n, was, next: raw };
    // the room below it may stay as it was in an earlier kit: this one comes with all it takes from there
    return { n, was, next: Buffer.from(`${text(laid(n, (f) => read(KIT, f)))}\n`) };
  }).filter((p) => !p.next || !p.was?.equals(p.next));
  if (!swaps.length) continue;
  if (has.length && (lived.has(r) || !has.every(ofKit))) { stay.push(r); continue; }
  plan.push(...swaps);
  for (const { n, next } of swaps) if (next && !whole[n]?.includes(hash(next))) whole[n] = [...(whole[n] ?? []), hash(next)];
}
const days = [], untold = [], after = (n) => plan.find((p) => p.n === n)?.next ?? read(TO, n);
for (const n of walk('app/packs/behaviors').filter((f) => f.endsWith('/pack.json') && !known[f])) {
  try {
    const was = read(TO, n), pack = JSON.parse(was);
    if (!pack.extends) continue;
    const { extends: from, ...own } = pack, low = path.posix.join(path.posix.dirname(n), from), below = laid(low, (f) => read(TO, f));
    // told against a sample that was changed by hand, what one's own day shares with it would be gone with the change
    const by = under(n).find((f) => edited.includes(f)), signs = by ? own : bySigns(own, below), next = stillOut(withWords(signs, below, laid(low, after)));
    if (by) untold.push(`${n}: it stands on ${by}, which was changed by hand; what of that is still wanted goes into this file`);
    if (!isDeepStrictEqual(unordered(overlay(below, signs)), unordered(overlay(below, own)))) throw new Error('it would not come to the same');
    if (isDeepStrictEqual(next, own)) { laid(n, after); continue; }
    const bytes = Buffer.from(`${text({ id: pack.id, extends: from, ...next })}\n`);
    laid(n, (f) => (f === n ? bytes : after(f)));
    days.push({ n, was, next: bytes });
  } catch (e) { untold.push(`${n}: ${e.message}`); }
}

const versions = (b) => [...(b?.toString('utf8') ?? '').matchAll(/^## (\d+)[^\n]*\n[\s\S]*?(?=^## |$(?![\s\S]))/gm)].map((m) => ({ v: Number(m[1]), text: m[0].trim() }));
const all = versions(read(KIT, 'CHANGES.md')), from = versions(read(TO, 'CHANGES.md'))[0]?.v ?? 1, to = all[0].v;
if (from > to) stop(`the project has version ${from}, this kit is ${to}: this kit is the older one`);
if (!plan.length) { console.log(`version ${to}: nothing to do`); process.exit(0); }

plan.push(...days);
const olds = plan.filter((p) => p.was);
let k = 1;
while (fs.existsSync(path.join(TO, `before-update-${k}`))) k++;
const KEEP = `before-update-${k}`;
if (!dry) {
  const put = (rel, b) => { const p = path.join(TO, rel); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, b); };
  for (const { n, was } of olds) put(`${KEEP}/${n}`, was);
  for (const { n, next } of plan) if (next) put(n, next); else fs.rmSync(path.join(TO, n));
  put(KNOWN, Buffer.from(`${JSON.stringify({ ...known, ...whole }, null, 0)}\n`));
  // to go back: the old files to their places, and these away
  put(`${KEEP}/new-files.txt`, plan.filter((p) => !p.was).map((p) => `${p.n}\n`).join(''));
}
for (const p of plan) console.log(days.includes(p) ? 'retold  ' : p.next ? (p.was ? 'replaced' : 'new     ') : 'removed ', p.n);
for (const r of stay) console.log(`stays as it was, as somebody lives in it or it was changed: ${ROOMS}${r}`);
for (const w of untold) console.log(`left as it is, look at it: ${w}`);
console.log(`${dry ? 'would go' : 'went'} from version ${from} to ${to}, ${plan.length} files${olds.length ? `; the old ones ${dry ? 'would be' : 'are'} in ${KEEP}/` : ''}\n`);
console.log(all.filter((c) => c.v > from).map((c) => c.text).join('\n\n'));
