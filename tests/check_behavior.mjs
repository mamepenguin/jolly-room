// scripts/check_behavior.mjs passes the rooms as they are and names every slip the page would keep quiet about or stop at.
//   node tests/check_behavior.mjs [INSTANCE ...]      without names: the kit's own rooms
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { overlay, presetUnder } from '../app/js/core/overlay.js';
import { fitPreset } from '../app/js/core/preset.js';
import { readPack } from '../scripts/packs.mjs';

const ROOT = path.resolve(import.meta.dirname, '..'), top = fs.mkdtempSync(path.join(os.tmpdir(), 'check-behavior-'));
const KIT = ['jolly', 'mint', 'cat', 'bear'].filter((n) => fs.existsSync(path.join(ROOT, `app/instances/${n}.json`)));
const names = process.argv.slice(2);
const run = (args) => new Promise((done) => execFile('node', [path.join(ROOT, 'scripts/check_behavior.mjs'), ...args], (err, out, said) => done({ failed: Boolean(err), text: `${out}${said}` })));
const results = [];
const check = (name, ok, detail) => { results.push(ok); console.log(ok ? 'PASS' : 'FAIL', name, ok ? '' : detail); };

// a room of one's own: jolly's, with a day that says only this
const EVERYDAY = path.join(ROOT, 'app/packs/behaviors/everyday/pack.json');
async function own(day, shapes, kit) {
  const dir = fs.mkdtempSync(path.join(top, 'day-')), I = JSON.parse(fs.readFileSync(path.join(ROOT, 'app/instances/jolly.json'), 'utf8'));
  const packs = Object.fromEntries(Object.entries(I.packs).map(([k, v]) => [k, path.relative(dir, path.resolve(ROOT, 'app/instances', v))]));
  fs.writeFileSync(path.join(dir, 'pack.json'), JSON.stringify({ id: 'my-day', extends: kit ? 'kit.json' : path.relative(dir, EVERYDAY), ...day }));
  if (kit) fs.writeFileSync(path.join(dir, 'kit.json'), JSON.stringify({ id: 'next-day', preset: true, extends: path.relative(dir, EVERYDAY), ...kit }));
  if (shapes) {
    fs.mkdirSync(path.join(dir, 'room'));
    fs.writeFileSync(path.join(dir, 'room/shapes.js'), shapes.code ?? CAN);
    fs.writeFileSync(path.join(dir, 'room/pack.json'), JSON.stringify({ id: 'my-room', extends: path.relative(path.join(dir, 'room'), path.resolve(ROOT, 'app/instances', I.packs.room)), shapes: 'shapes.js', props: { can: { shape: 'can', at: [1, 0, 1], grip: [0, 0.1, 0], body: 'wood_table', ...shapes.prop } } }));
    packs.room = 'room/pack.json';
  }
  fs.writeFileSync(path.join(dir, 'mine.json'), JSON.stringify({ ...I, packs: { ...packs, behavior: 'pack.json' } }));
  return run([path.join(dir, 'mine.json')]);
}
const CAN = `export const shapes = { can(P, { THREE, mesh, turned, material }) { const g = new THREE.Group(); g.add(mesh(turned([[0.0001, 0], [0.07, 0], [0.07, 0.1]]), material(P.body), 'Can')); return { object: g }; } };`;
const WAY = { id: 'my-orbGaze', label: '水晶玉をのぞく', pose: 'stand', at: ['gaze'], motion: { loop: 'gazeOut' } };
const good = {
  'nothing of its own': {},
  'a new way': { 'activities+': [{ id: 'window', 'ways+': [WAY] }] },
  'a walk, a pick and a line': { motion: { walk: { speed: 0.255, stepRate: 1.445 }, random: { 'pick+': [['curious', 3]] } }, reactions: { 'character+': [{ id: 'read', 'lines+': ['この絵、すき'] }] } },
  'an answer of its own for an hour': { reactions: { 'character+': [{ id: 'my-noon', when: { hours: [12, 13] }, lines: ['おなかすいた'] }] } },
};
good['the first answer of a piece of furniture'] = { reactions: { targets: { 'photos+': [{ id: 'my-ph', lines: ['いい写真'] }] } } };
good['a way that sips now and then, beside one that holds its cup'] = { 'activities+': [{ id: 'relax', 'ways+': [{ ...WAY, id: 'my-sip', pose: 'sit', at: ['drink'], uses: ['cup'], motion: { actions: { every: [5, 9], pick: [['holdCup', 1]] } } }] }] };
const slips = {
  'a key one letter off': [{ motion: { walk: { sped: 0.2 } } }, 'motion.walk.sped'],
  'a key off in an entry': [{ 'activities+': [{ id: 'relax', 'ways+': [{ id: 'guitar', liek: 2 }] }] }, 'liek'],
  'a table at the wrong place': [{ walk: { speed: 0.2 } }, 'walk'],
  'a list with a sign, one letter off': [{ motion: { random: { 'pik+': [['curious', 3]] } } }, 'motion.random.pik+'],
  'a sign on a list that takes none': [{ screen: { 'chat+': [{ from: 'a', text: 'b' }] } }, 'screen.chat'],
  'a move there is not': [{ motion: { random: { 'pick+': [['curios', 3]] } } }, 'curios'],
  'an activity there is not': [{ 'activities+': [{ id: 'raed', label: '絵本を読む' }] }, 'raed'],
  'a way there is not': [{ 'activities+': [{ id: 'relax', 'ways+': [{ id: 'guiter', like: 2 }] }] }, 'guiter'],
  'an answer there is not, which would come before all others': [{ reactions: { 'character+': [{ id: 'raed', lines: ['a'] }] } }, 'raed'],
  'a plan for an activity there is not': [{ day: { choices: { raed: { base: 1 } } } }, 'raed'],
  'a new activity without its "next" text': [{ 'activities+': [{ id: 'my-hum', label: '鼻歌', ways: [{ ...WAY, id: 'my-hum' }] }], day: { choices: { 'my-hum': { window: ['10:00', '18:00'], length: [10, 20], base: 1 } } }, motion: { activities: { 'my-hum': { loop: 'gazeOut' } } } }, 'soon'],
  'a room state there is not': [{ 'activities+': [{ id: 'read', roomState: ['lampp'] }] }, 'lampp'],
  'a part of the body there is not': [{ motion: { clips: { 'my-wag': { length: 1, fade: 0.2, tracks: { 'tail.wag': [[0, 0], [1, 0]] } } } } }, 'tail.wag'],
  'the whole list where one entry was meant': [{ activities: [{ id: 'read', label: '絵本を読む' }] }, '"activities+"'],
  'two slips are both named': [{ motion: { walk: { sped: 1 } }, day: { nois: 1 } }, 'motion.walk.sped', 'day.nois'],
};
const wayMoves = (motion) => ({ 'activities+': [{ id: 'window', 'ways+': [{ ...WAY, motion: { loop: 'gazeOut', ...motion } }] }] });
Object.assign(slips, {
  'a move of a way there is not': [wayMoves({ actions: { every: [6, 12], pick: [['nodd', 1]] } }), 'nodd', 'my-orbGaze'],
  'a loop of a way there is not': [wayMoves({ loop: 'gazeout' }), 'gazeout', 'my-orbGaze'],
  'a way that does not say how often': [wayMoves({ actions: { pick: [['nod', 1]] } }), 'every', 'my-orbGaze'],
  'a condition of a way, one letter off': [wayMoves({ actions: { every: [6, 12], pick: [['nod', 1, { hour: [5, 9] }]] } }), 'hour', 'my-orbGaze'],
  'a taste given to an activity': [{ 'activities+': [{ id: 'read', like: 3 }] }, 'like'],
  'going away given to a way': [{ 'activities+': [{ id: 'window', 'ways+': [{ ...WAY, away: true }] }] }, 'away'],
  'a mood for a way by half its name': [{ moods: { activityBuffs: { guitar: 'mealHappy' } } }, 'guitar'],
  'a mood for a weather there is not': [{ moods: { weatherBuffs: { rainy: 'rainyDay' } } }, 'rainy'],
  'a mood for an event there is not': [{ moods: { eventBuffs: { petted: 'petted' } } }, 'petted'],
  'a face with a part there is not': [{ moods: { moods: { happy: { expr: { 'mouth.smile': 0.5 } } } } }, 'mouth.smile'],
  'a loop as the answer to a tap': [{ 'activities+': [{ id: 'window', 'ways+': [{ ...WAY, tap: { clip: 'gazeOut', lines: ['a'] } }] }] }, 'tap.clip', 'gazeOut'],
  'a thing carried off that is not held': [{ motion: { errands: { teaWindow: { carry: 'spoon' } } } }, 'teaWindow', 'holdCup'],
  'a book carried in one hand': [{ motion: { errands: { teaWindow: { carry: 'book' } } } }, 'teaWindow.carry'],
  'a book put away by a clip that does not': [{ motion: { errands: { readWindow: { stow: 'turnPage' } } } }, 'readWindow.stow', 'turnPage'],
  'a stop past the end of its clip': [{ motion: { clips: { tuckBook: { stow: 9 } } } }, 'readWindow.stow', 'tuckBook'],
  'a book held alone by a hand there is not': [{ motion: { props: { book: { single: { hand: 'M' } } } } }, 'props.book.single'],
  'an errand with a cup from nowhere': [wayMoves({ actions: { every: [6, 12], pick: [['teaWindow', 1]] } }), 'teaWindow', 'linger'],
  'a gesture there that swings the cup': [{ motion: { errands: { teaWindow: { pick: [['stretch', 1]] } } } }, 'errands.teaWindow.pick', 'stretch'],
  'a stay without its length': [{ motion: { errands: { teaWindow: { stay: 20 } } } }, 'teaWindow.stay'],
  'an entry without its name': [{ 'activities+': [{ label: 'x' }] }, 'activities+', 'no id'],
});
const notes = {
  'a book in one hand, which is not put in the other arm': [{ motion: { props: { book: { hand: 'R' } } } }, 'motion.errands.readWindow'],
  'a cup in both hands, which is not carried': [{ motion: { props: { cup: { hand: 'both' } } } }, 'motion.errands.teaWindow'],
  'a condition on a way there is not': [{ reactions: { 'character+': [{ id: 'my-g', when: { ways: ['gutar'] }, lines: ['a'] }] } }, 'gutar'],
  'a pick for a way there is not': [{ motion: { random: { 'pick+': [['nod', 1, { ways: ['gutar'] }]] } } }, 'gutar'],
  'a way that this room has no place for': [{ roles: { orb: '水晶玉をのぞける' }, 'activities+': [{ id: 'window', 'ways+': [{ ...WAY, at: ['orb'] }] }] }, 'window/my-orbGaze'],
  'a turn of the body in degrees': [{ motion: { clips: { 'my-bow': { length: 2, fade: 0.2, tracks: { 'body.pitch': [[0, 0], [1, 20], [2, 0]] } } } } }, 'body.pitch'],
  'a name to take out that is not below': [{ 'activities-': ['fishin'] }, 'fishin'],
  'an arm lifted past its reach': [{ motion: { clips: { 'my-up': { length: 1, fade: 0.2, tracks: { 'armR.lift': [[0, 0.05], [0.5, 9], [1, 0.05]] } } } } }, 'armR.lift'],
  'a new name the kit may come to use': [{ 'activities+': [{ id: 'window', 'ways+': [{ ...WAY, id: 'orbGaze' }] }] }, 'my-'],
};

const made = {
  'a file that cannot be read': [{ code: 'export const shapes = {' }, 'shapes.js'],
  'an import': [{ code: `import * as THREE from 'three';\n${CAN}` }, 'shapes.js', 'import'],
  'code in a file of its own': [{ code: `export * from '${'./parts.js'}';\n${CAN}` }, 'shapes.js', 'import'],
  'a picture of its own': [{ code: CAN.replace('material(P.body)', "new THREE.MeshBasicMaterial({ map: new THREE.TextureLoader().load(new URL('a.png', import.meta.url).href) })") }, 'shapes.js', 'import.meta'],
  'a key the pack has not': [{ code: CAN.replace('P.body', 'P.bdy') }, 'props.can', 'material'],
  'a material there is not': [{ prop: { body: 'wood_tabel' } }, 'props.can', 'wood_tabel'],
  'a texture there is not': [{ prop: { body: { map: 'ceramik', color: '#fff' } } }, 'props.can', 'ceramik'],
  'a tick that breaks': [{ code: CAN.replace('return { object: g }', 'return { object: g, tick: () => g.lid.rotate() }') }, 'props.can', 'tick'],
  'a look that is no plain material of three': [{ code: CAN.replace("material(P.body), 'Can')", "(() => { const m = material(P.body); m.color.set('#fff'); return m; })(), 'Can')") }, 'props.can', 'set'],
  'a picture beside it': [{ code: CAN.replace('const g', "const i = document.createElement('img'); i.src = 'a.png'; const g") }, 'shapes.js', 'src'],
  'a part that breaks': [{ code: CAN.replace('return { object: g }', 'return { object: g, parts: { lid: (v) => { g.lid.y = v; } } }') }, 'props.can', 'lid'],
  'steam from nowhere': [{ code: CAN.replace('return { object: g }', 'return { object: g, steam: true }') }, 'props.can', 'steam'],
  'a shape there is not': [{ prop: { shape: 'cann' } }, 'cann'.slice(0, 3), 'props.can'],
  'a shape that breaks': [{ code: CAN.replace('turned(', 'turnd(') }, 'props.can', 'turnd'],
  'a shape that gives nothing': [{ code: CAN.replace('return { object: g }', 'return g') }, 'props.can', 'object'],
  'a prop that no hand can hold': [{ prop: { grip: undefined } }, 'props.can.grip'],
};
// what a later kit's day may say, that a body and a room of today have not
const SING = { length: [20, 40], window: ['13:00', '17:00'], once: true };
const later = {
  'a pose': [{ 'activities+': [{ id: 'rest', 'ways+': [{ id: 'floor', label: 'ごろごろ', pose: 'floor', at: ['rest'] }] }] }, 'floor'],
  'a lamp of the room': [{ 'activities+': [{ id: 'read', 'ways+': [{ id: 'seatRead', 'roomState+': ['tentLamp'] }] }] }, 'tentLamp'],
  'a joint': [{ motion: { clips: { nod: { tracks: { 'tail.wag': [[0, 0], [0.2, 1], [0.4, 0]] } } } } }, 'tail.wag'],
  'a piece of furniture to tap': [{ reactions: { targets: { tent: { lines: ['テント'] } } }, interactions: { targets: { tent: [{ id: 'in', label: '入る', kind: 'activity', activity: 'rest', minutes: 5 }] } } }, 'reactions.targets.tent', 'interactions.targets.tent'],
  'an errand': [{ roles: { water: '泳げる' }, motion: { errands: { pond: { at: ['water'], pose: 'stand', clip: 'nod' } }, random: { 'pick+': [['pond', 1]] } }, memories: { visit: { errand: 'pond' } } }, 'errands.pond', 'memories.visit', 'pick: pond'],
  'an errand with a cup': [{ roles: { water: '泳げる' }, motion: { errands: { teaWindow: { at: ['water'] } } } }, 'errands.teaWindow', 'pick: teaWindow'],
  'an activity in a pose, with all that names it': [{
    'activities+': [{ id: 'sing', label: '歌う', soon: '歌う', ways: [{ id: 'floorSing', pose: 'floor', at: ['rest'] }] }],
    day: { choices: { sing: SING, rest: { requires: ['sing'] }, relax: { after: ['sing', 'lunch'] } } },
    motion: { activities: { sing: { loop: 'standIdle' } }, random: { 'skip+': ['sing'], 'pick+': [['wave', 1, { activities: ['sing'] }]] } },
    reactions: { arrive: { sing: { lines: ['ららら'] } }, 'character+': [{ id: 'sing', when: { activities: ['sing', 'rest'] }, lines: ['ら'] }] },
    autonomy: { 'protected+': ['sing'], 'choices+': [{ activity: 'sing', way: 'floorSing', weight: 1, label: '歌う' }] },
    interactions: { 'character+': [{ id: 'sing', label: '歌って', kind: 'activity', activity: 'sing', minutes: 5 }] }, memories: { talk: { 'activities+': ['sing'] } },
  }, 'day.choices.rest.requires: sing', 'day.choices.sing', 'autonomy.choices: sing/floorSing'],
  'a place for an activity': [{
    roles: { water: '泳げる' }, 'activities+': [{ id: 'swim', label: '泳ぐ', soon: '泳ぐ', pose: 'stand', at: ['water'] }], motion: { activities: { swim: { loop: 'standIdle' } } },
    day: { choices: { swim: SING, rest: { requires: ['swim'] } }, 'must+': [{ activity: 'swim', window: ['13:00', '14:00'] }] },
  }, 'day.choices.rest.requires: swim', 'day.must: swim'],
};
const { ways: LINGERS } = JSON.parse(fs.readFileSync(EVERYDAY, 'utf8')).activities.find((a) => a.id === 'relax'), chill = LINGERS.find((w) => w.motion?.linger);
const jobs = [
  ...Object.entries(later).map(([n, [kit, ...words]]) => async () => { const r = await own({}, null, kit); check(`left out, and the room opens: ${n}`, !r.failed && words.every((w) => r.text.includes(w)), r.text); }),
  ...['a pose', 'an activity in a pose, with all that names it', 'a joint', 'a piece of furniture to tap'].map((n) => async () => { const r = await own(later[n][0]); check(`still named in a day of one's own: ${n}`, r.failed, r.text); }),
  async () => { const r = await own({ 'activities+': [{ id: 'relax', 'ways+': [{ id: chill.id, motion: { actions: { every: [5, 9], pick: [[chill.motion.linger[0].clip, 1], ['nod', 1]] } } }] }] }); check('a thing the preset came to hold for longer is held so', !r.failed && r.text.includes(`pick: ${chill.motion.linger[0].clip}`), r.text); },
  async () => { const r = await own({}, {}); check('passes, with nothing to say: a shape of its own', !r.failed && !/^note/m.test(r.text), r.text); },
  ...Object.entries({
    'words that look like slips': CAN.replace('const g', "const s = 'map: x // import y', u = `import z`; /* import a */ const g").replace('return { object: g }', 'g.name = s + u; // map: b\n return { object: g }'),
    'a texture in its code': CAN.replace('material(P.body)', "material({ map: 'handknit', color: '#fff' })"),
    'a picture drawn in the code': CAN.replace('material(P.body)', 'new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(face) })').replace('export', "const face = document.createElement('canvas'); face.width = 64; const c = face.getContext('2d'); c.fillRect(0, 0, c.measureText('a').width, 9); c.fill(new Path2D('M0 0h9v9z'));\nexport"),
  }).map(([n, code]) => async () => { const r = await own({}, { code }); check(`passes, with nothing to say: ${n}`, !r.failed && !/^note/m.test(r.text), r.text); }),
  ...Object.entries(made).map(([n, [shapes, ...words]]) => async () => { const r = await own({}, shapes); check(`named: ${n}`, r.failed && words.every((w) => r.text.includes(w)) && !/^\s+at .*\(/m.test(r.text), r.text); }),
  ...(names.length ? names : KIT).map((n) => async () => { const r = await run([n]); check(`${n} passes`, !r.failed, r.text); }),
  ...Object.entries(good).map(([n, day]) => async () => { const r = await own(day); check(`passes, with nothing to say: ${n}`, !r.failed && !/^note/m.test(r.text), r.text); }),
  ...Object.entries(slips).map(([n, [day, ...words]]) => async () => { const r = await own(day); check(`named: ${n}`, r.failed && words.every((w) => r.text.includes(w)) && !/^\s+at .*\(/m.test(r.text), r.text); }),
  ...Object.entries(notes).map(([n, [day, word]]) => async () => { const r = await own(day); check(`noted: ${n}`, !r.failed && new RegExp(`^note.*${word}`, 'm').test(r.text), r.text); }),
];
{
  // the packs of characters are not renewed with the kit's days: the body of an earlier copy has no trunk that bends
  const { packs } = JSON.parse(fs.readFileSync(path.join(ROOT, 'app/instances/jolly.json'), 'utf8')), at = (k) => readPack(path.resolve(ROOT, 'app/instances', packs[k]));
  const character = at('character'), behavior = at('behavior'), { bends, ...stiff } = character.rig, zones = Object.keys(bends).filter((k) => k !== 'arms');
  const fit = (rig) => fitPreset({ behavior, character: { ...character, rig }, room: at('room') }).behavior.motion.clips;
  // a clip with "stow" only takes back the lean of the pose it starts from
  const bending = Object.entries(behavior.motion.clips).filter(([, c]) => !c.stow && Object.keys(c.tracks).some((k) => zones.includes(k.split('.')[0]))).map(([n]) => n), now = fit(stiff);
  check('a body that cannot bend still tilts, nods and reads', bending.length > 2 && bending.every((n) => Object.keys(now[n].tracks).some((k) => k.startsWith('body.'))) && now.read.tracks['book.pitch'].length === 6, bending.filter((n) => !Object.keys(now[n].tracks).some((k) => k.startsWith('body.'))).join());
  // arms measured for another body bring the hand to a face that stays where it was
  const arm = [[0, 1], [1, 1.1], [3, 1]], kit = behavior.preset.motion.clips.bite.tracks, leans = (c) => Object.keys(c.tracks).some((k) => zones.includes(k.split('.')[0]));
  const biting = (tracks) => {
    const own = { motion: { clips: { bite: { tracks } } } };
    return fitPreset({ behavior: presetUnder(behavior, own, overlay(behavior, own)), character, room: at('room') }).behavior.motion.clips;
  };
  const upright = biting({ 'armR.lift': arm }), copied = biting({ ...kit, 'armR.lift': arm });
  check('a bite with arms of one\'s own is taken upright, with those arms; the rest lean as they did', !leans(upright.bite) && JSON.stringify(upright.bite.tracks['armR.lift']) === JSON.stringify(arm) && leans(upright.sip), Object.keys(upright.bite.tracks));
  check('a lean written beside them stays, though it is the kit\'s own', JSON.stringify(copied.bite.tracks['head.pitch']) === JSON.stringify(kit['head.pitch']) && leans(copied.bite), Object.keys(copied.bite.tracks));
  check('one that bends moves nothing of what stands in for it', !('body.roll' in fit(character.rig).tilt.tracks), '');
}
await Promise.all(Array.from({ length: 6 }, async () => { while (jobs.length) await jobs.shift()(); }));
fs.rmSync(top, { recursive: true });
const ok = results.filter(Boolean).length;
console.log(`${ok}/${results.length} passed`);
process.exitCode = ok === results.length ? 0 : 1;
