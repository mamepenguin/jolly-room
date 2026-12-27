// The room pack drawn with baked light: as it stands it passes the start-up check, and each slip of
// the pen stops with a message that names it.   node tests/studio_pack.mjs [ROOM]
import { registerHooks } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { readPack } from '../scripts/packs.mjs';

// the page's import map, for node
registerHooks({ resolve: (name, from, next) => (name === 'three' ? { url: new URL('../app/vendor/three/build/three.module.js', import.meta.url).href, shortCircuit: true } : next(name, from)) });
const { composeLook, expandLooks } = await import('../app/js/studio/looks.js');
const { checkGround, checkRoom, checkMeal } = await import('../app/js/studio/check.js');

const dir = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../app/packs/rooms', process.argv[2] ?? 'diorama');
const pack = readPack(path.join(dir, 'pack.json'));
const glb = fs.readFileSync(path.resolve(dir, pack.glb));
const gltf = JSON.parse(glb.subarray(20, 20 + glb.readUInt32LE(12)).toString('utf8'));
const props = Object.keys(pack.props ?? {}).map((n) => `Prop_${n}`);
const hidden = Object.values(pack.states).flatMap((s) => [...(s.show ?? []), ...(s.hide ?? [])]).filter((n) => props.includes(n));
const room = {
  layers: Object.keys(JSON.parse(fs.readFileSync(path.resolve(dir, pack.light), 'utf8')).layers),
  toggles: [...gltf.nodes.filter((n) => n.extras && 'default_visible' in n.extras).map((n) => n.name), ...hidden],
  seatAt: () => [0, 0], originOf: (name) => (gltf.nodes.some((n) => n.name === name) ? [0, 0] : null),
  nodes: [...gltf.nodes.map((n) => n.name), ...props, 'Snowfall', 'Rainfall', 'Wall_Clock_Hands', pack.photos?.names.board, pack.keepsakes?.names.board],
};
const errorOf = (p) => { try { checkGround(p, (n) => gltf.nodes.some((q) => q.name === n)); checkMeal(p); checkRoom(p, room); return null; } catch (e) { return e.message; } };

const first = Object.keys(pack.looks), like = first.find((k) => pack.looks[k].like), own = first.find((k) => pack.looks[k].film);
const sunny = first.find((k) => pack.looks[k].sunLayer && !pack.looks[k].like), dark = room.layers.find((l) => !(l in (pack.looks[sunny]?.light ?? {})));
const wet = Object.keys(pack.weather ?? {}).find((k) => pack.weather[k]['*']), decor = Object.keys(pack.decorations ?? {})[0], state = Object.keys(pack.states)[0];
const fixed = gltf.nodes.find((n) => n.children && n.name !== 'Room_Root' && !(n.extras && 'default_visible' in n.extras))?.name;
// [what is wrong, whether this pack has the thing to get wrong, the slip, what the message must say]
const slips = [
  ['a look without its film', own, (p) => { delete p.looks[own].film; }, new RegExp(`looks\\.${own} has no film`)],
  ['a look lit by a layer never baked', own, (p) => { p.looks[own].light.candle = ['#ffffff', 1]; }, new RegExp(`looks\\.${own}\\.light names "candle"`)],
  ['a sun layer the look does not light', sunny && dark, (p) => { p.looks[sunny].sunLayer = dark; }, new RegExp(`looks\\.${sunny}\\.sunLayer "${dark}"`)],
  ['a look like one that is not there', like, (p) => { p.looks[like].like = 'midday'; }, new RegExp(`looks\\.${like}\\.like is "midday"`)],
  ['a weather that dims a layer never baked', wet, (p) => { p.weather[wet]['*'].light = { ...p.weather[wet]['*'].light, noonday: { scale: 0.1 } }; }, new RegExp(`weather\\.${wet}\\.\\*\\.light names "noonday"`)],
  ['an hour with an unknown look', true, (p) => { p.lookByHour[0][1] = 'dawn'; }, /lookByHour names "dawn"/],
  ['hours out of order', true, (p) => { p.lookByHour.push([-1, own]); }, /lookByHour hours must go up/],
  ['a season with an unknown look', pack.seasons, (p) => { p.seasons.spring = { ...p.seasons.spring, dusk: {} }; }, /seasons\.spring\.dusk is not a look/],
  ['a weather of an unknown kind', pack.weather, (p) => { p.weather.hail = {}; }, /weather\.hail is not one of/],
  ['a change with an unknown key', wet, (p) => { p.weather[wet]['*'].fog = 1; }, new RegExp(`weather\\.${wet}\\.\\*\\.fog: unknown key`)],
  ['a state that shows a fixed node', state && fixed, (p) => { p.states[state].show = [fixed]; }, new RegExp(`states\\.${state} names ${fixed}`)],
  ['a decoration the room does not hold', decor, (p) => { p.decorations[decor].show.push('Snowman'); }, new RegExp(`decorations\\.${decor} names Snowman`)],
  ['snow on a missing node', pack.snowCover, (p) => { p.snowCover.show = [...(p.snowCover.show ?? []), 'Snow_Roof']; }, /snowCover names Snow_Roof/],
  ['a food of an unknown type', pack.meal, (p) => { Object.values(p.meal.foods)[0].type = 'melt'; }, /meal\.foods\.\w+\.type is one of level, pieces, cut/],
  ['an order for a food that is not there', pack.meal, (p) => { p.meal.order[0][1] = 'rice'; }, /meal\.order\[0\] names "rice"/],
  ['thresholds out of order', pack.meal, (p) => { p.meal.order[1][0] = p.meal.order[0][0]; }, /meal\.order must go up/],
  ['a ground and a sea of cloud at once', pack.ground, (p) => { p.cloudSea = { topY: -2 }; }, /ground and cloudSea: a room has one of them/],
  ['a ground of an unknown grain', pack.ground, (p) => { p.ground.grain = 'sand'; }, /ground\.grain is one of grass, paved/],
  ['a wall of the ground without its height', pack.ground, (p) => { p.ground.walls[0].pop(); }, /ground\.walls is a list of lists of 5/],
  ['a tree without its height', pack.ground?.trees, (p) => { p.ground.trees.at[0] = [1, 2]; }, /ground\.trees is/],
  ['a part taken from under the ground that is not there', pack.ground, (p) => { p.ground.hide = ['Raft']; }, /ground\.hide names Raft/],
  ['a wall that is not there', pack.cutaway?.length, (p) => { p.cutaway[0].nodes.push('Wall_North'); }, /cutaway\[0\] names Wall_North/],
];
let failed = 0, passed = 0;
const skipped = [];
const check = (name, ok, detail) => { if (ok) passed++; else failed++; console.log(ok ? 'PASS' : 'FAIL', name, ok ? '' : JSON.stringify(detail)); };
check('the pack as it stands', errorOf(pack) === null, errorOf(pack));
for (const [name, has, slip, says] of slips) {
  if (!has) { skipped.push(name); continue; }
  const p = structuredClone(pack); slip(p);
  const e = errorOf(p);
  check(name, says.test(e ?? ''), e);
}
// a look that is `like` another has a sun of its own and the other's weather
const looks = expandLooks(pack.looks), rain = { season: 'autumn', shares: { rain: 1 } };
for (const [name, L] of Object.entries(pack.looks).filter(([, l]) => l.like && pack.weather?.rain && room.layers.includes('lamps'))) {
  const wet = composeLook(pack, looks, name, rain), dry = composeLook(pack, looks, name, null);
  if (!L.sunLayer) continue;
  check(`${name} in the rain: its own sun dims, the lamps come on`, wet.light[L.sunLayer][1] < dry.light[L.sunLayer][1] && wet.light.lamps?.[1] > 0, wet.light);
}
if (skipped.length) console.log(`not tried, the pack has nothing of the kind: ${skipped.join('; ')}`);
console.log(`${passed}/${passed + failed} passed`);
process.exit(failed ? 1 : 0);
