// scripts/check_behavior.mjs passes the rooms as they are and names every slip the page would keep quiet about or stop at.
//   node tests/check_behavior.mjs [INSTANCE ...]      without names: the kit's own rooms
// scripts/verify_memory.mjs is held to the same for the names a memory pack's "people" gives.
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { overlay, presetUnder } from '../app/js/core/overlay.js';
import { fillPeople } from '../app/js/core/people.js';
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
async function own(day, shapes, kit, memory, room, instance) {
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
  if (room) {
    fs.writeFileSync(path.join(dir, 'other-room.json'), JSON.stringify({ id: 'my-other-room', extends: path.relative(dir, path.resolve(ROOT, 'app/instances', I.packs.room)), ...room }));
    packs.room = 'other-room.json';
  }
  if (memory) {
    fs.writeFileSync(path.join(dir, 'memory.json'), JSON.stringify({ id: 'my-diary', memories: [], ...memory }));
    packs.memory = 'memory.json';
  }
  fs.writeFileSync(path.join(dir, 'mine.json'), JSON.stringify({ ...I, ...instance, packs: { ...packs, behavior: 'pack.json' } }));
  return run([path.join(dir, 'mine.json')]);
}
const SHAPE = path.join(ROOT, 'app/packs/rooms/diorama/room.glb');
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
const forest = (find) => ({ outings: { 'places+': [{ id: 'forest', 'finds+': [find] }] } });
const NUT = { id: 'my-nut', shape: 'acorn', name: 'くるみ', text: '拾った。' };
good['a find of its own, and a word more when it comes home'] = { outings: { 'home+': ['もどったよ'], 'places+': [{ id: 'forest', 'finds+': [NUT], 'leave+': ['いってくるね'] }] } };
good['a bird of its own, and another word for one there is'] = { birds: { 'kinds+': [{ id: 'my-tit', shape: 'suzume', lines: ['シジュウカラだ'] }, { id: 'suzume', 'notice+': ['ちゅん'] }] } };
const slips = {
  'a key of the birds, one letter off': [{ birds: { 'kinds+': [{ id: 'suzume', wieght: 2 }] } }, 'wieght'],
  'a shape that no bird has': [{ birds: { 'kinds+': [{ id: 'my-owl', shape: 'owl' }] } }, 'kinds[7].shape', 'owl'],
  'birds at night': [{ birds: { hours: [20, 5] } }, 'birds.hours'],
  'a key of the walk, one letter off': [forest({ id: 'acorn', wieght: 2 }), 'wieght'],
  'a shape that no find has': [forest({ ...NUT, shape: 'acron' }), 'finds[2].shape', 'acron'],
  'a find without its name': [forest({ ...NUT, name: undefined }), 'places[0].finds[2].name'],
  'a season there is not, on a find': [forest({ id: 'acorn', when: { season: ['autum'] } }), 'finds[0].when.season'],
  'a walk longer than nothing': [{ outings: { short: { minutes: 0 } } }, 'outings.short.minutes'],
  'a guess that always names a sender': [{ parcels: { guess: ['{from}だ'] } }, 'parcels.guess'],
  'a sender where nobody guesses': [{ parcels: { 'knock+': ['{from}だ'] } }, '{from}'],
  'a parcel key that nothing reads': [{ parcels: { waits: 5 } }, 'parcels.waits'],
  'a walk of one\'s own, with the outing gone': [{ 'activities-': ['outing'], outings: { minutes: 5 } }, 'outings.activity'],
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
  'a loop as the answer to petting': [{ 'activities+': [{ id: 'window', 'ways+': [{ ...WAY, tap: { pet: 'gazeOut', lines: ['a'] } }] }] }, 'tap.pet', 'gazeOut'],
  'an answer to petting there is not': [{ 'activities+': [{ id: 'window', 'ways+': [{ ...WAY, tap: { pet: 'nodd', lines: ['a'] } }] }] }, 'tap.pet', 'nodd'],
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
  'a clip for the parcel that is not there': [{ parcels: { carry: { pack: 'pck' } } }, 'parcels.carry.pack'],
  'a hand for the finds that is not there': [{ outings: { carry: { slot: 'fnd' } } }, 'outings.carry.slot'],
  'a clip for a shelf out of reach that is not there': [{ outings: { carry: { far: 'tos' } } }, 'outings.carry.far'],
  'the birds taken out, and the tap that calls one left': [{ birds: null }, '鳥を呼ぶ'],
  'a clip to call with that is not there': [{ birds: { call: { clip: 'wav' } } }, 'birds.call.clip'],
  'the walk taken out, and the taps that ask for it left': [{ outings: null }, '散歩に誘う'],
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
const PEOPLE = { people: [{ id: 'user', call: 'みどりさん' }] };
const told = (lines, more) => ({ id: 'a', date: '2026-01-01', text: 't', lines, ...more });
const said = (line) => ({ reactions: { 'character+': [{ id: 'read', 'lines+': [line] }] } });
good['a word of one\'s own in a line'] = { words: { top: 'こま' }, ...said('{top}を回す') };
good['how often older memories come up'] = { memories: { old: 0.5, keep: 2 } };
Object.assign(slips, {
  'a share of older memories over one': [{ memories: { old: 1.5 } }, 'memories.old'],
  'a kept memory made less likely': [{ memories: { keep: 0.5 } }, 'memories.keep'],
  'a name in a room without people': [said('{user}の本'), 'behaviour pack my-day', '{user}の本', 'people'],
});
// [day, memory pack, the words]: passing or not is what the group says
const named = {
  'a name of people, in the day and in a memory': [said('{user}の本'), { ...PEOPLE, memories: [told(['{user}と{date}'])] }],
  'how many times, in a pattern': [said('^Card_\\d{2}_\\d{1,2}_\\d{3,}$'), PEOPLE],
};
const unnamed = {
  'a name nobody has, in the day': [said('{User}の本'), PEOPLE, 'behaviour pack my-day', 'reactions.character', '{User}の本'],
  'a name nobody has, in a memory': [{}, { ...PEOPLE, memories: [told(['{みどり}と'])] }, 'memory pack my-diary', 'memories[0].lines[0]', '{みどり}と'],
  'a word the core keeps, as a name': [{}, { people: [{ id: 'date', call: 'x' }] }, 'people[0]', 'date'],
  'a name that is not in small letters': [{}, { people: [{ id: 'User', call: 'x' }] }, 'people[0]'],
  'a name twice': [{}, { people: [...PEOPLE.people, ...PEOPLE.people] }, 'people[1]', 'user'],
  'a name without what to call': [{}, { people: [{ id: 'user' }] }, 'people[0]', 'call'],
  'two names nobody has are both named': [said('{aaa}'), { memories: [told(['{bbb}'])] }, '{aaa}', '{bbb}'],
};
const SINCE = (more) => ({ people: [{ id: 'user', call: 'x', since: '2026-07-02', ...more }] });
const marked = (anniversary, more) => ({ memories: [told(['a'], { anniversary, ...more })] });
named['anniversaries of a person and of a memory'] = [{}, { ...SINCE({ anniversary: ['{user} {years} {days} {date}', { days: 100, text: '{user} {days}' }] }), memories: [told(['a'], { anniversary: ['{user} {years}'] })] }];
Object.assign(unnamed, {
  'years in a line': [{}, marked([], { lines: ['{years}'] }), 'memories[0].lines[0]', '{years}'],
  'days in a line of the day': [said('{days}'), PEOPLE, 'reactions.character', '{days}'],
  'years in an anniversary of so many days': [{}, marked([{ days: 3, text: '{years}' }]), 'memories[0].anniversary[0].text', '{years}'],
  'an anniversary that is no list': [{}, marked('a'), 'memories[0].anniversary'],
  'an anniversary without its days': [{}, marked([{ text: 'a' }]), 'memories[0].anniversary[0]', 'days'],
  'an anniversary of no days': [{}, SINCE({ anniversary: [{ days: 0, text: 'a' }] }), 'people[0].anniversary[0]'],
  'an anniversary of a person without "since"': [{}, { people: [{ id: 'user', call: 'x', anniversary: ['a'] }] }, 'people[0].since'],
  'a "since" that is no day': [{}, SINCE({ since: '2026-02-30' }), 'people[0].since'],
  '"about" that is no list': [{}, { memories: [told(['a'], { about: 'desk' })] }, 'memories[0].about'],
  'a button without its words': [{ memories: { ask: { label: '' } } }, {}, 'memories.ask'],
  'a button whose move there is not': [{ memories: { ask: { clip: 'nodd' } } }, {}, 'memories.ask', 'nodd'],
});
const unspoken = {
  'furniture the room has not': [{}, { memories: [told(['a'], { about: ['desk', 'tent'] })] }, 'memories\\[0\\]\\.about.*tent'],
  'photos, which show a card when tapped': [{}, { memories: [told(['a'], { about: ['photos'] })] }, 'photos'],
  'the date where nothing is spoken': [{ 'activities+': [{ id: 'read', label: '{date}の本' }] }, {}, 'activities'],
  'the time on the card of a memory': [{}, { memories: [told(['a'], { text: '{time}だった' })] }, 'memories\\[0\\]\\.text'],
};

// what a later kit's day may say, that a body and a room of today have not
const SING = { length: [20, 40], window: ['13:00', '17:00'], once: true };
const later = {
  'a pose': [{ 'activities+': [{ id: 'rest', 'ways+': [{ id: 'floor', label: 'ごろごろ', pose: 'floor', at: ['rest'] }] }] }, 'floor'],
  'a lamp of the room': [{ 'activities+': [{ id: 'read', 'ways+': [{ id: 'seatRead', 'roomState+': ['tentLamp'] }] }] }, 'tentLamp'],
  'a joint': [{ motion: { clips: { nod: { tracks: { 'tail.wag': [[0, 0], [0.2, 1], [0.4, 0]] } } } } }, 'tail.wag'],
  'a piece of furniture to tap': [{ reactions: { targets: { swing: { lines: ['ぶらんこ'] } } }, interactions: { targets: { swing: [{ id: 'in', label: '入る', kind: 'activity', activity: 'rest', minutes: 5 }] } } }, 'reactions.targets.swing', 'interactions.targets.swing'],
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
  async () => { const r = await own({}, null, null, null, { targets: { door: null }, targetsLabel: { door: null } }); check('left out, and the room opens: the door to tap', !r.failed && r.text.includes('interactions.targets.door'), r.text); },
  ...['a pose', 'an activity in a pose, with all that names it', 'a joint', 'a piece of furniture to tap'].map((n) => async () => { const r = await own(later[n][0]); check(`still named in a day of one's own: ${n}`, r.failed, r.text); }),
  async () => { const r = await own({ 'activities+': [{ id: 'relax', 'ways+': [{ id: chill.id, motion: { actions: { every: [5, 9], pick: [[chill.motion.linger[0].clip, 1], ['nod', 1]] } } }] }] }); check('a thing the preset came to hold for longer is held so', !r.failed && r.text.includes(`pick: ${chill.motion.linger[0].clip}`), r.text); },
  async () => { const r = await own({ 'activities-': ['outing'] }); check('a day of one\'s own without the outing opens, and the walk is left out', !r.failed && /^note: outings:/m.test(r.text), r.text); },
  async () => { const r = await own({}, null, null, null, { keepsakes: { board: { at: [9, 0.9, -9], yawDeg: 0 } } }); check('noted: a shelf that no place to stand is near', !r.failed && /^note.*near the shelf/m.test(r.text), r.text); },
  ...Object.entries(named).map(([n, [day, memory]]) => async () => { const r = await own(day, null, null, memory); check(`passes, with nothing to say: ${n}`, !r.failed && !/^note/m.test(r.text), r.text); }),
  ...Object.entries(unnamed).map(([n, [day, memory, ...words]]) => async () => { const r = await own(day, null, null, memory); check(`named: ${n}`, r.failed && words.every((w) => r.text.includes(w)) && !/^\s+at .*\(/m.test(r.text), r.text); }),
  ...Object.entries(unspoken).map(([n, [day, memory, word]]) => async () => { const r = await own(day, null, null, memory); check(`noted: ${n}`, !r.failed && new RegExp(`^note.*${word}`, 'm').test(r.text), r.text); }),
  async () => { const r = await own({}, null, null, { memories: [told(['a'], { photo: 'x.jpg', place: 'p' })] }); check('named: a photo that is not there', r.failed && r.text.includes('x.jpg'), r.text); },
  async () => { const r = await own({}, {}); check('passes, with nothing to say: a shape of its own', !r.failed && !/^note/m.test(r.text), r.text); },
  ...Object.entries({
    'words that look like slips': CAN.replace('const g', "const s = 'map: x // import y', u = `import z`; /* import a */ const g").replace('return { object: g }', 'g.name = s + u; // map: b\n return { object: g }'),
    'a texture in its code': CAN.replace('material(P.body)', "material({ map: 'handknit', color: '#fff' })"),
    'a picture drawn in the code': CAN.replace('material(P.body)', 'new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(face) })').replace('export', "const face = document.createElement('canvas'); face.width = 64; const c = face.getContext('2d'); c.fillRect(0, 0, c.measureText('a').width, 9); c.fill(new Path2D('M0 0h9v9z'));\nexport"),
  }).map(([n, code]) => async () => { const r = await own({}, { code }); check(`passes, with nothing to say: ${n}`, !r.failed && !/^note/m.test(r.text), r.text); }),
  ...Object.entries(made).map(([n, [shapes, ...words]]) => async () => { const r = await own({}, shapes); check(`named: ${n}`, r.failed && words.every((w) => r.text.includes(w)) && !/^\s+at .*\(/m.test(r.text), r.text); }),
  async () => { const r = await own({}, null, null, null, { walk: { about: { nowhere: [0.5, 0.5] } } }, { characterScale: 0.65 }); check('named: a place to fit a small body to that nobody can stand at', r.failed && r.text.includes('walk.about.nowhere needs walk.stand') && !/^\s+at .*\(/m.test(r.text), r.text); },
  async () => { const r = await own({}, null, null, null, { walk: { step: null } }, { characterScale: 0.65 }); check('named: a stool with no step for a small body to stand on', r.failed && r.text.includes('needs walk.about and walk.step'), r.text); },
  async () => { const r = await own({}, null, null, null, {}, { characterScale: 0.95 }); check('noted: a body the quilt of the room is not made for', !r.failed && /^note: characterScale 0\.95 .*0\.65/m.test(r.text), r.text); },
  async () => { const r = await own({}, null, null, null, { glb: SHAPE, bedFor: 0.95 }, { characterScale: 0.95 }); check('passes, with nothing to say: a body the quilt is made for', !r.failed && !/^note/m.test(r.text), r.text); },
  async () => { const r = await own({}, null, null, null, { glb: SHAPE, bedFor: 0.95 }, { characterScale: 0.65 }); check('noted: a small body over a quilt for 0.95', !r.failed && /^note: characterScale 0\.65 .*0\.95/m.test(r.text), r.text); },
  async () => { const r = await own({}, null, null, null, { bedFor: 0.95 }, { characterScale: 0.95 }); check('noted: a "bedFor" of a room without a shape of its own is not its quilt', !r.failed && /^note: characterScale 0\.95 .*0\.65/m.test(r.text), r.text); },
  async () => { const r = await own({}, null, null, null, { glb: SHAPE }, { characterScale: 0.95 }); check('named: the quilt of an earlier kit under a room for a small body, with its folder and what to do', r.failed && /^wrong: app\/packs\/rooms\/day-\w+ still has the quilt .*step 1.*step 2/m.test(r.text) && !/^note: characterScale/m.test(r.text), r.text); },
  async () => { const r = await own({}, null, null, null, {}, { characterScale: undefined }); check('noted: an instance that says no characterScale is 0.95', !r.failed && /^note: characterScale 0\.95 .*0\.65/m.test(r.text), r.text); },
  async () => { const r = await own({}, null, null, null, { roles: { places: { bed: { lie: null } } } }, { characterScale: 0.95 }); check('no word of the quilt where nobody sleeps', !/^note: characterScale/m.test(r.text), r.text); },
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
  // a clip with "stow" only takes back the lean of the pose it starts from, and on the way the body is the walk's: there only the face is left
  const going = behavior.motion.going.pick.map(([n]) => n);
  const bending = Object.entries(behavior.motion.clips).filter(([n, c]) => !c.stow && !going.includes(n) && Object.keys(c.tracks).some((k) => zones.includes(k.split('.')[0]))).map(([n]) => n), now = fit(stiff);
  check('a body that cannot bend still tilts, nods and reads', bending.length > 2 && bending.every((n) => Object.keys(now[n].tracks).some((k) => k.startsWith('body.'))) && now.read.tracks['book.pitch'].length === 6, bending.filter((n) => !Object.keys(now[n].tracks).some((k) => k.startsWith('body.'))).join());
  const alive = Object.entries(behavior.motion.clips).filter(([, c]) => c.alive), stirs = (c) => Object.keys(c.alive).some((k) => zones.includes(k.split('.')[0]));
  check('one that cannot bend holds a thing without what its trunk would do meanwhile', alive.length > 2 && alive.some(([, c]) => stirs(c)) && !alive.some(([n]) => stirs(now[n])), alive.map(([n]) => n).join());
  check('on the way it looks about with the face alone', going.length > 2 && going.every((n) => !Object.keys(now[n].tracks).some((k) => k.startsWith('body.')) && Object.keys(now[n].tracks).some((k) => /^(gaze|eyes|mouth)/.test(k))), going.join());
  // on a stiff body, a lean of one's own in a clip of the kit's: one with "unbent" and one without
  const leaning = (n, tracks) => { const own = { motion: { clips: { [n]: { tracks } } } }; return fitPreset({ behavior: presetUnder(behavior, own, overlay(behavior, own)), character: { ...character, rig: stiff }, room: at('room') }).behavior.motion.clips[n].tracks['body.pitch']; };
  const mine = [[0, 0], [1, -0.25], [2, 0]];
  for (const n of ['nod', 'lookUp']) check(`a lean of one's own in ${n} stays as it is written`, JSON.stringify(leaning(n, { 'body.pitch': mine })) === JSON.stringify(mine), leaning(n, { 'body.pitch': mine }));
  check('and one taken out stays out', leaning('lookUp', { 'body.pitch': null }) === undefined, leaning('lookUp', { 'body.pitch': null }));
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
  // the preset's walk and the taps that begin one are only as good as the activity it is made of
  const walk = { id: 'my-walk', label: '散歩に誘う', kind: 'outing' };
  const kitOwn = { preset: true, interactions: { targets: { 'bed+': [walk] } } }, walking = presetUnder(behavior, kitOwn, overlay(behavior, kitOwn));
  const day = (own) => fitPreset({ behavior: presetUnder(walking, own, overlay(walking, own)), character, room: at('room') }).behavior;
  const taps = (B) => [B.interactions.character, B.interactions.targets.bed].map((l) => l.filter((x) => x.kind === 'outing').length).join();
  const others = (B) => [B.interactions.character, B.interactions.targets.bed].map((l) => l.filter((x) => x.kind !== 'outing').map((x) => x.id).join()).join('/');
  const with_ = day({}), without = day({ 'activities-': ['outing'] });
  const { door, ...targets } = at('room').targets;
  const doorless = fitPreset({ behavior: walking, character, room: { ...at('room'), targets } }).behavior.interactions;
  check('a room without a door to tap keeps the walk on the character, and only there loses it', Boolean(door) && !doorless.targets.door && doorless.character.some((x) => x.kind === 'outing'), Object.keys(doorless.targets));
  check('with the outing there, the walk and its taps stay', Boolean(with_.outings) && taps(with_) === '1,1', taps(with_));
  check('without it, the preset\'s walk and its taps are left out, and only those', !without.outings && taps(without) === '0,0' && others(without) === others(with_), `${Boolean(without.outings)} ${taps(without)} ${others(without)}`);
  const gone = day({ 'activities-': ['outing'], outings: null });
  check('the taps go also where the walk was taken out with the outing', !gone.outings && taps(gone) === '0,0', taps(gone));
  check('a walk written in a pack of one\'s own is not left out', Boolean(day({ 'activities-': ['outing'], outings: { minutes: 5 } }).outings), '');
}
{
  const line = '{guitar}を弾く。{strum}', behavior = { id: 'd', words: { guitar: 'ギター', strum: 'ぽろろん' }, lines: [line] };
  const says = (room) => fillPeople({ behavior, room: { id: 'r', ...room } }).packs.behavior.lines[0];
  check('a word of the day is filled in, and the room has its own for what stands there', says({}) === 'ギターを弾く。ぽろろん' && says({ words: { guitar: '三味線', strum: 'べべん' } }) === '三味線を弾く。べべん', `${says({})} ${says({ words: { guitar: '三味線' } })}`);
}
// verify_memory, in a copy of the app: a change of "people" alone must not leave the day with a name nobody has
{
  const app = fs.mkdtempSync(path.join(top, 'app-'));
  for (const d of ['instances', 'packs']) fs.cpSync(path.join(ROOT, 'app', d), path.join(app, d), { recursive: true, filter: (f) => !/\.(glb|webp|png|ktx2|bin)$/.test(f) });
  const at = (rel) => path.join(app, rel), read = (rel) => JSON.parse(fs.readFileSync(at(rel), 'utf8')), put = (rel, v) => fs.writeFileSync(at(rel), JSON.stringify(v));
  const DIARY = 'packs/memories/sample-diary/pack.json', DAYS = 'packs/behaviors/jolly-day/pack.json', diary = read(DIARY), days = read(DAYS);
  const verify = () => new Promise((done) => execFile('node', [path.join(ROOT, 'scripts/verify_memory.mjs'), at(DIARY)], (err, out, errs) => done({ failed: Boolean(err), text: `${out}${errs}` })));
  put(DAYS, { ...days, screen: { chat: [{ from: 'me', text: '{user}へ' }] } });
  put(DIARY, { ...diary, ...PEOPLE });
  let r = await verify();
  check('verify_memory passes a day that uses a name of people', !r.failed, r.text);
  put(DIARY, diary);
  r = await verify();
  check('verify_memory names a name the day uses and nobody has', r.failed && ['behaviour pack jolly-day', 'screen.chat[0].text', '{user}へ'].every((w) => r.text.includes(w)), r.text);
  put(DAYS, days);
  put(DIARY, { ...diary, memories: [...diary.memories, told(['a'], { id: 'late', text: '{date}' })] });
  r = await verify();
  check('verify_memory notes the date where nothing is spoken, and a memory without a photo passes', !r.failed && /^note.*\.text/m.test(r.text), r.text);
  put(DIARY, { ...diary, memories: [told(['a'], { about: ['desk', 'tent', 'keepsakes'] })] });
  r = await verify();
  check('verify_memory notes furniture that gets no button, and passes', !r.failed && /^note.*tent/m.test(r.text) && /^note.*keepsakes/m.test(r.text) && !/^note.*"desk"/m.test(r.text), r.text);
  const ROOM = path.relative(app, path.resolve(app, 'instances', read('instances/jolly.json').packs.room)), { photos, ...bare } = read(ROOM);
  put(ROOM, bare);
  put(DIARY, diary);
  r = await verify();
  check('verify_memory names a photo in a room without a board', r.failed && r.text.includes('has no "photos"'), r.text);
  const own = await run([at('instances/jolly.json')]);
  check('check_behavior names a photo in a room without a board', own.failed && own.text.includes('has no "photos"'), own.text);
  put(DIARY, { ...diary, memories: [told(['a'])] });
  r = await verify();
  check('verify_memory passes a room without a board when no memory has a photo', !r.failed, r.text);
  const EVERY = 'packs/behaviors/everyday/pack.json', { memories, ...silent } = read(EVERY);
  put(EVERY, silent);
  r = await verify();
  check('verify_memory names a day that recalls nothing', r.failed && r.text.includes('has no "memories"'), r.text);
}
await Promise.all(Array.from({ length: 6 }, async () => { while (jobs.length) await jobs.shift()(); }));
fs.rmSync(top, { recursive: true });
const ok = results.filter(Boolean).length;
console.log(`${ok}/${results.length} passed`);
process.exitCode = ok === results.length ? 0 : 1;
