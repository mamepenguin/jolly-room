// What is wrong in the packs of an instance, without a browser: what the page would stop at, and what it would pass over in silence.
//   node scripts/check_behavior.mjs INSTANCE        a name of app/instances, or the path of an instance file
// "wrong" lines have to be put right (the exit code says so too); "note" lines are worth a look. Whether hands and
// furniture meet is seen only in a browser (check_instance.mjs, tests/studio_ui.mjs).
import './three_in_node.mjs';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { unknownKeys } from './behavior_keys.mjs';
import { quiltOf, readPack, slipsInShapes } from './packs.mjs';

const core = (name) => import(`../app/js/core/${name}.js`);
const [{ checkMotion }, { checkProps, propChannels }, { channelsOf, checkBends }, { checkContracts }, { checkDay, makeLife }, { resolveRoles }, { checkInteractions }, { checkAutonomy }, { checkMoodConfig },
  { aboutNotes, checkMemories, checkRecall }, { checkKeepsakeItems }, { checkPeople, fillPeople }, { checkClimate, makeWeather }, { overlay, rule }, { checkMeal }, { ownShapes, makeShape }, { ShaderMaterial }, { fitPreset }, { checkOutings, canCarry }, { shelfHasPlace }, { checkBirds }, { checkParcels, missingMoves }, { BODY, fitBehavior, fitReach, fitRoom }] = await Promise.all([
  core('director'), core('props'), core('channels'), core('contracts'), core('life'), core('roles'), core('actions'), core('autonomy'), core('mood'),
  core('memory'), core('keepsake'), core('people'), core('weather'), core('overlay'), import('../app/js/studio/check.js'), import('../app/js/studio/props.js'), import('three'), core('preset'), core('outing'), core('bringing'), core('birds'), core('parcel'), core('size')]);

const APP = path.resolve(import.meta.dirname, '../app'), [name] = process.argv.slice(2);
if (!name) { console.error('usage: node scripts/check_behavior.mjs INSTANCE'); process.exit(2); }
const file = name.endsWith('.json') ? path.resolve(name) : path.join(APP, 'instances', `${name}.json`);
const wrong = [], notes = [];
const attempt = (f) => { try { return f(); } catch (e) { if (!wrong.includes(e.message)) wrong.push(e.message); return undefined; } };
const read = (f) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch (e) { throw new Error(`${path.relative(process.cwd(), f)}: ${e.code === 'ENOENT' ? 'is not there' : e.message}`); } };
const finish = () => {
  for (const n of notes) console.log(`note: ${n}`);
  for (const w of wrong) console.log(`wrong: ${w}`);
  console.log(wrong.length ? `FAIL ${name}: ${wrong.length} to put right` : `PASS ${name}${notes.length ? `, ${notes.length} to look at` : ''}`);
  process.exit(wrong.length ? 1 : 0);
};

const I = attempt(() => read(file));
if (!I) finish();
const packAt = (kind) => path.resolve(path.dirname(file), I.packs[kind]);

/** The files a pack is made of, its own first. */
function layers(f) {
  const own = read(f);
  return [{ file: f, own }, ...(own.extends ? layers(path.resolve(path.dirname(f), own.extends)) : [])];
}

const isTable = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
/** What a layer says of things the layers below it do not have. */
function strays(own, below, say, at = []) {
  for (const [k, v] of Object.entries(own)) {
    const name = k.replace(/(?<=.)[+-]$/, ''), where = [...at, name], what = where.join('.');
    if (v === null && !(k in below)) say.note(`${what} is null, though there is none below to take away`);
    else if (k !== name && Array.isArray(v)) {
      const list = [below[name] ?? []].flat(), how = rule(where, [...list, ...v]);
      if (!how?.of) continue;
      const names = new Set(list.map(how.of));
      if (k.endsWith('-')) { for (const n of v) if (!names.has(n)) say.note(`${what}: takes out "${n}", which is not below`); continue; }
      for (const x of v) {
        const id = how.of(x), there = list.find((y) => how.of(y) === id);
        if (id === undefined) continue;                  // laying the packs says so
        if (isTable(x) && there) strays(x, there, say, where);
        else if (!there && list.length && at[0] === 'reactions' && how.front && !x.when) say.wrong(`${what}: "${id}" is not below, and as a new entry without "when" it answers before all the others`);
        else if (!there && (what === 'activities' || what === 'activities.ways') && !id.startsWith('my-')) say.named(`${what}: "${id}" is new; begin its name with "my-", which the kit never uses`);
      }
    } else if (what === 'activities' && Array.isArray(v) && Array.isArray(below[k])) {
      const lost = below[k].map((a) => a.id).filter((id) => !v.some((a) => a.id === id));
      if (lost.length) say.note(`"activities" is written whole, so ${lost.join(', ')} are gone; to add or change some, write "activities+"`);
    } else if (isTable(v)) {
      if (isTable(below[k])) strays(v, below[k], say, where);
      if (what === 'motion.clips') for (const n of Object.keys(v)) if (v[n] && !below[k]?.[n] && !n.startsWith('my-')) say.named(`${what}: "${n}" is new; begin its name with "my-", which the kit never uses`);
    }
  }
}

const chain = attempt(() => layers(packAt('behavior')));
if (!chain) finish();
for (const [i, { file: f, own }] of chain.entries()) {
  const from = path.relative(process.cwd(), f);
  for (const { at, like } of unknownKeys(own)) wrong.push(`${from}: nothing reads "${at}"${like ? `; is it "${like}"?` : ''}`);
  const below = chain[i + 1] && attempt(() => readPack(chain[i + 1].file));
  const note = (t) => notes.push(`${from}: ${t}`);
  if (below) strays(own, below, { wrong: (t) => wrong.push(`${from}: ${t}`), note, named: own.preset ? () => {} : note });
}

// a thing of the packs below that this pack has no use for any more does no harm; what is looked at for slips is its own writing
const kitAt = chain.findIndex(({ own }) => own.preset), written = kitAt > 0 ? chain.slice(0, kitAt) : kitAt === 0 || chain.length === 1 ? chain : chain.slice(0, -1);
const [laid, character, writtenRoom, memory] = ['behavior', 'character', 'room', 'memory'].map((kind) => (I.packs[kind] ? attempt(() => readPack(packAt(kind))) : null));
if (!laid || !character || !writtenRoom) finish();
// sized for the body as config.js does it, in that order; what cannot be sized is looked at as it is written
const scale = I.characterScale ?? BODY;
const room = attempt(() => fitRoom(writtenRoom, scale)) ?? writtenRoom;
const C = character.reach ? { ...character, reach: attempt(() => fitReach(character.reach, scale)) ?? character.reach } : character;
const { behavior: preset, left } = attempt(() => fitPreset({ behavior: laid, character: C, room })) ?? {};
if (!preset) finish();
const fitted = attempt(() => fitBehavior(preset, scale)) ?? preset;
if (memory) attempt(() => checkPeople(memory));
const { packs: { instance: named, room: R, behavior: B, memory: M }, unknown, unspoken } = fillPeople({ instance: I, room, behavior: fitted, memory });
wrong.push(...unknown);
notes.push(...unspoken);
const { size: quilt, left: behind } = quiltOf(packAt('room'));
if (behind) wrong.push(`app/packs/rooms/${behind} still has the quilt of an earlier kit, under a room that is now for a smaller body: a room of the kit is copied from the new kit (step 1), one of your own is rebuilt (step 2); see 前の版の部屋で暮らす子を小さくする in .claude/skills/new-room/references/room.md`);
if (!behind && scale !== quilt && Object.values(R.roles?.places ?? {}).some((p) => p?.lie?.includes('sleep'))) notes.push(`characterScale ${scale} is not the ${quilt} that the quilt of room pack ${R.id} is made for: asleep, the body and the quilt will not fit`);
// the kit's day speaks of all the furniture there is to choose from, of which a room has a part, and of the tree that rooms of version 21 and before have
const shops = path.join(APP, 'packs/furniture'), choice = new Set(['tree', ...(fs.existsSync(shops) ? fs.readdirSync(shops) : []).flatMap((r) => {
  const index = path.join(shops, r, 'index.json');
  return fs.existsSync(index) ? Object.entries(JSON.parse(fs.readFileSync(index, 'utf8')).slots).flatMap(([slot, { pieces }]) => [slot, ...Object.keys(pieces)]) : [];
})]);
for (const l of left) if (!choice.has(/^(?:reactions|interactions)\.targets\.([\w-]+)$/.exec(l)?.[1])) notes.push(`${l}: this body or room has not what the kit's day says there, so it is left out`);

/** The names of a GLB's nodes, as three gives them. */
function nodesOf(pack, kind) {
  const d = fs.readFileSync(path.resolve(path.dirname(packAt(kind)), pack.glb));
  return JSON.parse(d.toString('utf8', 20, 20 + d.readUInt32LE(12))).nodes.map((n) => (n.name ?? '').replace(/\s/g, '_').replace(/[[\].:/]/g, ''));
}

/** The names of the parts that the page builds. */
const madeByCode = (room) => ['Snowfall', 'Rainfall', 'Wall_Clock_Hands', ...Object.keys(room.props ?? {}).map((n) => `Prop_${n}`),
  ...(room.photos?.names ? [room.photos.names.board, room.photos.names.slot.replace('#', '1')] : []), ...Object.values(room.keepsakes?.names ?? {}).map((n) => n.replace('#', '1'))];

// the props, built as the page builds them, on a canvas that takes every stroke and shows none
const roomProps = {}, textures = read(path.join(APP, 'textures/textures.json'));
const looks = { ...(R.materialsFile ? attempt(() => read(path.resolve(path.dirname(packAt('room')), R.materialsFile))) : {}), ...R.materials };
const look = (s) => {
  if (typeof s === 'string' ? !Object.hasOwn(looks, s) : !isTable(s)) throw new Error(typeof s === 'string' ? `material "${s}" is not in the room's materials` : `material(${s}): not the name of a material, nor a look { color, map, rough }; is it a key the prop has?`);
  if (s.map && !Object.hasOwn(textures, s.map)) throw new Error(`texture "${s.map}" is not in app/textures/textures.json`);
  return new ShaderMaterial();
};
look.drawn = (name, draw, s) => { draw(); return look(s); };
const blank = new Proxy(function () {}, { get: (_, k) => (k === Symbol.toPrimitive ? () => 0 : k === Symbol.iterator ? function* () {} : k === 'then' ? undefined : blank), set: () => true, apply: () => blank, construct: () => blank });
for (const f of R.shapes ?? []) for (const slip of attempt(() => slipsInShapes(fs.readFileSync(f, 'utf8'))) ?? []) wrong.push(`${path.relative(process.cwd(), f)} ${slip}`);
const page = ['document', 'window', 'Path2D', 'OffscreenCanvas'];
for (const k of page) globalThis[k] = blank;
const shapes = await ownShapes(R, (f) => import(pathToFileURL(f).href)).catch((e) => { wrong.push(e.message); });
if (R.module?.endsWith('studio/room.js') && shapes) for (const [n, P] of Object.entries(R.props ?? {})) attempt(() => {
  const where = `room pack ${R.id}: props.${n}`, made = roomProps[n] = makeShape(P, look, shapes, where);
  for (const [part, set] of [...Object.entries(made.parts ?? {}), ...(made.tick ? [['tick', made.tick]] : [])]) {
    try { set(0.5); } catch (e) { throw new Error(`${where}: ${part}: ${e.message}`); }
  }
  if (!Array.isArray(P.grip) || P.grip.length !== 3) wrong.push(`${where}.grip is [x, y, z], the point a hand holds`);
  if ((P.at === undefined) === (P.on === undefined)) wrong.push(`${where}: "at" or "on", one of them`);
});
for (const k of page) delete globalThis[k];

if (I.climate) attempt(() => checkClimate(I.climate));
const ids = attempt(() => B.activities.map((a) => a.id));
attempt(() => checkDay(B));
attempt(() => checkMoodConfig(B.moods));
attempt(() => checkInteractions(B, R.stage ? null : R));
attempt(() => checkAutonomy(B));
attempt(() => checkOutings(B));
attempt(() => checkBirds(B));
attempt(() => checkParcels(B));
if (isTable(B.parcels?.carry)) for (const [key, name] of missingMoves(B)) notes.push(`behaviour pack ${B.id}: parcels.carry.${key} "${name}" is not there, so no parcel comes and what they bring is on the shelf from the start`);
if (!B.parcels && Array.isArray(M?.keepsakes) && M.keepsakes.some((k) => k?.parcel)) notes.push(`behaviour pack ${B.id}: there are no "parcels", so the keepsakes with a "parcel" are on the shelf from the start`);
for (const [key, name, there] of [['errand', B.birds?.errand, B.motion?.errands], ['bye', B.birds?.bye, B.motion?.clips], ['call.clip', B.birds?.call?.clip, B.motion?.clips]]) {
  if (name !== undefined && !there?.[name]) notes.push(`behaviour pack ${B.id}: birds.${key} "${name}" is not there, so it is left out when a bird comes`);
}
if (!B.birds) {
  const taps = Object.values(B.interactions?.targets ?? {}).concat([B.interactions?.character]).flatMap((list) => list ?? []).filter((x) => x.kind === 'bird');
  if (taps.length) notes.push(`behaviour pack ${B.id}: there are no "birds", so ${[...new Set(taps.map((x) => `"${x.label}"`))].join(', ')} is never offered`);
}
if (!B.outings) {
  const taps = [B.interactions?.character, ...Object.values(B.interactions?.targets ?? {})].flatMap((list) => list ?? []).filter((x) => x.kind === 'outing');
  if (taps.length) notes.push(`behaviour pack ${B.id}: there are no "outings", so ${[...new Set(taps.map((x) => `"${x.label}"`))].join(', ')} is never offered`);
}
if (B.outings?.carry) {
  const { slot, clip, show, far } = B.outings.carry;
  for (const [key, name, there] of [['slot', slot, B.motion?.props], ['clip', clip, B.motion?.clips], ['show', show, B.motion?.clips], ['far', far, B.motion?.clips]]) {
    if (name !== undefined && !there?.[name]) notes.push(`behaviour pack ${B.id}: outings.carry.${key} "${name}" is not there, so every walk comes home empty-handed`);
  }
}
attempt(() => {
  if (B.outings && R.walk?.stand && canCarry(B, R) && !shelfHasPlace(R)) notes.push(`room pack ${R.id}: no place to stand is near the shelf, so what a walk brings is shown at the door and put on the shelf from there`);
});
attempt(() => checkProps({ behavior: B, character: C, room: R }));
attempt(() => checkBends(C.rig, `character pack ${C.id}: rig`));
const bendsTop = Math.max(...Object.entries(C.rig.bends ?? {}).filter(([k]) => k !== 'arms').map(([, z]) => z.to));
if (C.face && bendsTop > C.face.y - C.face.hy) notes.push(`character pack ${C.id}: rig.bends reaches ${bendsTop} m, above the lower edge of the face (${+(C.face.y - C.face.hy).toFixed(3)} m): the face would be bent`);
attempt(() => checkMeal(R));
const roles = attempt(() => resolveRoles({ behavior: B, room: R, character: C }));
if (roles && ids) {
  const day = { ...B, motion: { ...B.motion, errands: roles.errands } };
  const needs = Object.keys(B.day?.needs ?? {});
  attempt(() => makeLife(day, I.climate ? makeWeather(I.climate) : null, roles.ways));
  // a room made by code alone (no "glb") has no names to look up
  const channels = [...channelsOf(C.rig), ...propChannels(day, roomProps, R.roles)];
  const nodes = R.glb ? attempt(() => [...nodesOf(R, 'room'), ...madeByCode(R)]) ?? [] : null;
  attempt(() => checkContracts({ instance: named, character: C, room: R, behavior: day, roles, needs, places: Object.keys(R.places ?? {}), decorates: true, hasPart: (rx) => !nodes || nodes.some((n) => rx.test(n)) }));
  const moves = (motion, activities = B.activities) => checkMotion({ behavior: { ...day, motion, activities }, character: C, room: R, channels, places: [...roles.ways.values()].flat().map((a) => a.place) });
  if (attempt(() => moves(day.motion) ?? true)) {
    // the page looks at the moves of a way only when it plays them
    const still = B.activities.map((a) => ({ ...a, ways: a.ways?.map(({ motion, ...w }) => w) }));
    for (const a of B.activities) for (const w of a.ways ?? []) if (w.motion) attempt(() => {
      try { moves({ ...day.motion, activities: { ...day.motion.activities, [a.id]: { ...day.motion.activities[a.id], ...w.motion } } }, still); } catch (e) {
        throw new Error(`the way "${a.id}/${w.id}": ${e.message.replace(`motion.activities.${a.id}`, 'motion')}`);
      }
    });
  }
  // of a pack that stands by itself, everything is its own
  const kit = kitAt >= 0 ? laid.preset : chain.length > 1 && attempt(() => readPack(chain.at(-1).file)), known = new Set(((kit || {}).activities ?? []).flatMap((a) => [a.id, ...(a.ways ?? []).map((w) => `${a.id}/${w.id}`)]));
  for (const id of new Set([...roles.skipped, ...roles.dropped])) {
    if (known.has(id)) continue;
    const why = roles.unreached.filter((u) => u.startsWith(`${id}@`));
    notes.push(`"${id}" can be done nowhere in room pack ${R.id}, so it never comes up: ${why.length ? why.join('; ') : 'no place there offers all the words of its "at" for its pose (room pack roles.places)'}`);
  }
  for (const [id, m] of Object.entries(B.moods?.moods ?? {})) for (const ch of Object.keys(m.expr ?? {})) if (!channels.includes(ch)) wrong.push(`moods.moods.${id}.expr: "${ch}" is not one of ${channels.join(', ')}`);
  const ways = new Set(B.activities.flatMap((a) => (a.ways ?? [{ id: a.id }]).map((w) => w.id)));
  for (const [k, buff] of written.flatMap(({ own }) => Object.entries(own.moods?.activityBuffs ?? {}))) {
    if (buff === null || !(k in (B.moods.activityBuffs ?? {}))) continue;
    const [a, w] = k.split('/'), at = B.activities.find((x) => x.id === a);
    if (!at || (w !== undefined && !(at.ways ?? [{ id: a }]).some((x) => x.id === w))) wrong.push(`moods.activityBuffs.${k} is neither an activity nor "activity/way"`);
  }
  const conditions = (v, at) => {
    if (!v || typeof v !== 'object') return;
    // a condition's "ways" are names, an activity's are tables
    if (Array.isArray(v.ways)) for (const w of v.ways) if (typeof w === 'string' && !ways.has(w)) notes.push(`${at}: a condition names the way "${w}", which no activity has, so it does not hold for that`);
    for (const [k, x] of Object.entries(v)) conditions(x, Array.isArray(v) ? `${at}[${x?.id ?? k}]` : `${at}.${k}`);
  };
  for (const { file: f, own } of written) for (const [k, v] of Object.entries(own)) conditions(v, `${path.relative(process.cwd(), f)}: ${k}`);
  for (const a of B.activities) for (const w of a.ways ?? []) for (const n of [w.tap?.clip ?? []].flat()) if (B.motion.clips[n]?.loop) wrong.push(`the way "${a.id}/${w.id}": tap.clip "${n}" is a loop; an answer needs a length`);
  if (M) notes.push(...aboutNotes(M, R));
  if (M) attempt(() => {
    checkRecall(M, B, R);
    const known = { ids, needs, gestures: Object.keys(B.memories.gestures ?? {}) };
    checkMemories(M, known); checkKeepsakeItems(M, known);
  });
}

const mine = new Set(written.flatMap(({ own }) => Object.keys(own.motion?.clips ?? {})));
const TILT = 1.6;                                      // rad; nobody leans further than lying flat
for (const clip of mine) for (const [ch, track] of Object.entries(B.motion?.clips?.[clip]?.tracks ?? {})) {
  const [part, axis] = ch.split('.'), bend = C.rig.bends?.[part]?.[axis], limits = C.rig.parts[part]?.axes?.[axis] ?? (bend && [null, 1, ...bend]), values = Array.isArray(track) ? track.map(([, v]) => v) : [track].filter(Number.isFinite);
  if (['body.pitch', 'body.roll'].includes(ch) && values.some((v) => Math.abs(v) > TILT)) notes.push(`motion.clips.${clip}: ${ch} goes to ${values.find((v) => Math.abs(v) > TILT)} rad; angles are not in degrees`);
  if (!limits) continue;
  // the body stops a joint at its limit: the move would look cut off
  const [, , lo, hi] = limits, out = values.find((v) => v < lo || v > hi);
  if (out !== undefined) notes.push(`motion.clips.${clip}: ${ch} goes to ${out}, and the body stops at ${out < lo ? lo : hi}`);
}
if (M) for (const { id, photo } of [...(M.memories ?? []), ...(M.keepsakes ?? [])]) {
  if (typeof photo === 'string' && !fs.existsSync(path.resolve(path.dirname(packAt('memory')), photo))) wrong.push(`memory pack ${M.id}: "${id}": ${photo} is not there`);
}
finish();
