// Brings the engine of a room made with an earlier kit up to this kit's. Characters, rooms, days, memories and everything else in it stay.
//   node NEW_KIT/scripts/update_room.mjs PROJECT [--dry] [--over]
// PROJECT = the folder the room was made in. --dry only says what would be done. Needs only Node.
// It stops, with nothing written, at an engine file that was changed by hand; --over replaces those too.
// What it replaces is kept in PROJECT/before-update-N. kit/known.json holds the git hash of every engine file this kit ever had.
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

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

const known = JSON.parse(read(KIT, KNOWN)), plan = [], edited = [];
for (const [n, hashes] of Object.entries(known)) {
  const was = read(TO, n), now = read(KIT, n);
  if (was && !hashes.includes(hash(plain(n, was)))) edited.push(n);
  if (!was && !now) continue;
  const opens = n === PAGE && was?.toString('utf8').match(OPENS)?.[2];
  const next = now && opens ? Buffer.from(now.toString('utf8').replace(OPENS, (_, a) => a + opens)) : now;
  if (!was || !next || !was.equals(next)) plan.push({ n, was, next });
}
// kit/engine.js is made from everything in app/js: a file more there and it no longer fits
const added = walk('app/js').filter((n) => !known[n]);
if ((edited.length || added.length) && !over) stop([...edited.map((n) => `changed by hand: ${n}`), ...added.map((n) => `not from the kit: ${n}`), 'nothing written. --over replaces what was changed (a copy is kept) and leaves what is not from the kit'].join('\n'));

const versions = (b) => [...(b?.toString('utf8') ?? '').matchAll(/^## (\d+)[^\n]*\n[\s\S]*?(?=^## |$(?![\s\S]))/gm)].map((m) => ({ v: Number(m[1]), text: m[0].trim() }));
const all = versions(read(KIT, 'CHANGES.md')), from = versions(read(TO, 'CHANGES.md'))[0]?.v ?? 1, to = all[0].v;
if (from > to) stop(`the project has version ${from}, this kit is ${to}: this kit is the older one`);
if (!plan.length) { console.log(`version ${to}: nothing to do`); process.exit(0); }

const olds = plan.filter((p) => p.was);
let k = 1;
while (fs.existsSync(path.join(TO, `before-update-${k}`))) k++;
const KEEP = `before-update-${k}`;
if (!dry) {
  const put = (rel, b) => { const p = path.join(TO, rel); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, b); };
  for (const { n, was } of olds) put(`${KEEP}/${n}`, was);
  for (const { n, next } of plan) if (next) put(n, next); else fs.rmSync(path.join(TO, n));
  put(KNOWN, read(KIT, KNOWN));
}
for (const p of plan) console.log(p.next ? (p.was ? 'replaced' : 'new     ') : 'removed ', p.n);
console.log(`${dry ? 'would go' : 'went'} from version ${from} to ${to}, ${plan.length} files${olds.length ? `; the old ones ${dry ? 'would be' : 'are'} in ${KEEP}/` : ''}\n`);
console.log(all.filter((c) => c.v > from).map((c) => c.text).join('\n\n'));
