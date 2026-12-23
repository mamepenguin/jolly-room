// Checks a memory pack, its memories and its keepsakes, with the rules the page has, and that every photo is there.
//   node scripts/verify_memory.mjs app/packs/memories/<id>/pack.json
// The gestures, activities and needs it may name are those of the behaviour pack of the first instance that uses it.
import fs from 'node:fs';
import path from 'node:path';
import { checkKeepsakeItems } from '../app/js/core/keepsake.js';
import { checkMemories } from '../app/js/core/memory.js';
import { readPack, userOf } from './packs.mjs';

const given = process.argv[2];
if (!given) { console.error('usage: node scripts/verify_memory.mjs app/packs/memories/<id>/pack.json'); process.exit(2); }
const file = path.resolve(given), dir = path.dirname(file), app = path.resolve(dir, '../../..');
const pack = readPack(file), user = userOf(app, 'memory', file);
if (!user) { console.error(`no instance uses ${given}: name it in packs.memory of app/instances/<id>.json`); process.exit(1); }
const day = readPack(path.resolve(app, 'instances', user.instance.packs.behavior));
const known = { ids: day.activities.map((a) => a.id), needs: Object.keys(day.day?.needs ?? {}), gestures: Object.keys(day.memories?.gestures ?? {}) };

const wrong = [];
for (const check of [checkMemories, checkKeepsakeItems]) try { check(pack, known); } catch (e) { wrong.push(e.message); }
for (const kind of ['memories', 'keepsakes']) for (const m of pack[kind] ?? []) {
  if (m.photo && !fs.existsSync(path.join(dir, m.photo))) wrong.push(`${kind} ${m.id}: ${m.photo} is not there`);
}
for (const w of wrong) console.log('FAIL', w);
if (!wrong.length) console.log(`PASS ${pack.id}, as ${user.name} has it: ${pack.memories.length} memories, ${pack.keepsakes?.length ?? 0} keepsakes`);
process.exit(wrong.length ? 1 : 0);
