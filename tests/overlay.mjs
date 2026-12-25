// What a pack lays on the pack it extends comes out the same from the page and from the Python tools.
//   node tests/overlay.mjs
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { overlay } from '../app/js/core/config.js';
import { diff, text } from '../scripts/signs.mjs';

const ROOT = path.resolve(import.meta.dirname, '..');
const all = JSON.parse(fs.readFileSync(path.join(ROOT, 'tests/overlay_cases.json'), 'utf8'));
// "top" on "below" makes "want"; to have "now", a pack that says "own" on "below" has to say "writes"
const cases = all.filter((c) => c.top), edits = all.filter((c) => c.own);
const python = JSON.parse(execFileSync('python3', ['-c', `
import json, sys
sys.path.insert(0, 'scripts')
import packs
def tried(f):
    try:
        return {'got': f()}
    except ValueError as e:
        return {'error': str(e)}
all = json.load(open('tests/overlay_cases.json', encoding='utf-8'))
print(json.dumps({
    'laid': [tried(lambda: packs.lay(c['below'], c['top'])) for c in all if 'top' in c],
    'again': [tried(lambda: packs.lay(c['below'], packs.diff(c['below'], c['want']))) if 'want' in c else None for c in all if 'top' in c],
    'least': [packs.diff(c['below'], c['want']) if 'want' in c else None for c in all if 'top' in c],
    'text': [packs.text(c) for c in all],
    'edits': [tried(lambda: packs.edited(c['own'], c['below'], c['now'])) for c in all if 'own' in c],
}))`], { cwd: ROOT, encoding: 'utf8' }));

let failed = 0;
const check = (name, c, r) => {
  const ok = c.error ? r.error?.includes(c.error) : isDeepStrictEqual(r.got, c.want);
  if (!ok) { failed++; console.log('FAIL', name, c.name, JSON.stringify(r)); }
};
for (const [i, c] of cases.entries()) {
  const before = JSON.stringify(c.below);
  let js;
  try { js = { got: overlay(c.below, c.top) }; } catch (e) { js = { error: e.message }; }
  check('js', c, js);
  check('python', c, python.laid[i]);
  if (c.want) check('python, from what it came to,', c, python.again[i]);
  if (c.want && !isDeepStrictEqual(diff(c.below, c.want), python.least[i])) { failed++; console.log('FAIL js says otherwise than python:', c.name, JSON.stringify(diff(c.below, c.want)), JSON.stringify(python.least[i])); }
  if (JSON.stringify(c.below) !== before) { failed++; console.log('FAIL the pack below was changed:', c.name); }
}
all.forEach((c, i) => { if (text(c) !== python.text[i]) { failed++; console.log('FAIL js writes it otherwise than python:', c.name); } });
for (const [i, c] of edits.entries()) {
  check('python writes', { ...c, want: c.writes }, python.edits[i]);
  if (!isDeepStrictEqual(overlay(c.below, c.writes), c.now)) { failed++; console.log('FAIL the case itself:', c.name); }
}
console.log(failed ? `${failed} failed` : `PASS ${cases.length} cases, both ways, and ${edits.length} edits`);
process.exitCode = failed ? 1 : 0;
