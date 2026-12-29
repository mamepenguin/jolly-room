// What a room pack may get wrong, said at the start and by name instead of a room that is quietly off.
import { expandLooks } from './looks.js';

const KINDS = ['sunny', 'cloudy', 'rain', 'snow'];
const PARTS = ['light', 'glow', 'sky', 'film'];
const FOODS = ['level', 'pieces', 'cut'];
const GRAINS = ['grass', 'paved'];
const SWIVEL_OFF = 0.02; // m, across the floor

function hours(pack, where, table, bad) {
  if (!Array.isArray(table) || !table.length) return bad(`${where} is [[hour, look], …]`);
  table.forEach(([h, name], i) => {
    if (!pack.looks[name]) bad(`${where} names "${name}", not one of the looks ${Object.keys(pack.looks).join(', ')}`);
    if (i && h <= table[i - 1][0]) bad(`${where} hours must go up`);
  });
}

function looks(pack, layers, bad) {
  for (const [name, L] of Object.entries(pack.looks)) if (L.like && (!pack.looks[L.like] || pack.looks[L.like].like)) bad(`looks.${name}.like is "${L.like}", not a look that stands by itself`);
  for (const [name, L] of Object.entries(expandLooks(pack.looks))) {
    const where = `looks.${name}`;
    for (const k of ['light', 'glow', 'sky', 'film', 'sunDir', 'fallColor', 'screen']) if (L[k] === undefined) return bad(`${where} has no ${k}`);
    for (const n of Object.keys(L.light)) if (!layers.includes(n)) bad(`${where}.light names "${n}", not one of the baked layers ${layers.join(', ')}`);
    if (L.sunLayer && !L.light[L.sunLayer]) bad(`${where}.sunLayer "${L.sunLayer}" is not in its light`);
  }
}

/** Changes a season or a weather makes to the looks. */
function changes(pack, key, names, layers, bad) {
  for (const [what, by] of Object.entries(pack[key] ?? {})) {
    if (names && !names.includes(what)) bad(`${key}.${what} is not one of ${names.join(', ')}`);
    for (const [look, mods] of Object.entries(by)) {
      const where = `${key}.${what}.${look}`;
      if (look !== '*' && !pack.looks[look]) bad(`${where} is not a look`);
      for (const k of Object.keys(mods)) if (!PARTS.includes(k)) bad(`${where}.${k}: unknown key, use ${PARTS.join(', ')}`);
      for (const n of Object.keys(mods.light ?? {})) if (n !== 'sun' && !layers.includes(n)) bad(`${where}.light names "${n}", not "sun" or one of the baked layers ${layers.join(', ')}`);
    }
  }
}

/**
 * Throws an Error that names the first thing wrong in the pack.
 * @param {{layers: string[], toggles: Iterable<string>, nodes: Iterable<string>}} room  the baked layers, the nodes
 *   that can be shown and hidden, and all nodes; with a "swivel" also seatAt(place) and originOf(node), [x, z] or null
 */
export function checkRoom(pack, room) {
  const bad = (text) => { throw new Error(`room pack ${pack.id}: ${text}`); };
  const toggles = new Set(room.toggles), nodes = new Set(room.nodes);
  looks(pack, room.layers, bad);
  hours(pack, 'lookByHour', pack.lookByHour, bad);
  for (const [season, table] of Object.entries(pack.lookBySeason ?? {})) hours(pack, `lookBySeason.${season}`, table, bad);
  changes(pack, 'seasons', null, room.layers, bad);
  changes(pack, 'weather', KINDS, room.layers, bad);
  for (const [name, s] of Object.entries(pack.states)) for (const n of [...(s.show ?? []), ...(s.hide ?? [])]) {
    if (!toggles.has(n)) bad(`states.${name} names ${n}, not a node that can be shown and hidden (default_visible)`);
  }
  for (const [name, d] of Object.entries(pack.decorations ?? {})) for (const n of d.show ?? []) if (!nodes.has(n)) bad(`decorations.${name} names ${n}, not in the GLB`);
  for (const [place, S] of Object.entries(pack.swivel ?? {})) {
    const where = `swivel.${place}`;
    const seat = room.seatAt(place), origin = room.originOf(S.node);
    if (!seat || !pack.walk?.stand?.[place]) bad(`${where} is not a place of places with a walk.stand`);
    if (!origin) bad(`${where}.node names ${S.node}, not in the GLB`);
    if (S.drawn !== 'out' && S.drawn !== 'seat') bad(`${where}.drawn is "out" or "seat"`);
    if (S.outDeg !== undefined && !Number.isFinite(S.outDeg)) bad(`${where}.outDeg is a number of degrees`);
    const off = Math.hypot(origin[0] - seat[0], origin[1] - seat[1]);
    if (off > SWIVEL_OFF) bad(`${where}: the origin of ${S.node} is ${off.toFixed(2)} m from under the anchor of the seat; it turns about its origin`);
  }
  for (const n of [...(pack.snowCover?.show ?? []), ...(pack.snowCover?.hide ?? [])]) if (!nodes.has(n)) bad(`snowCover names ${n}, not in the GLB`);
  (pack.cutaway ?? []).forEach((c, i) => { for (const n of c.nodes) if (!nodes.has(n)) bad(`cutaway[${i}] names ${n}, not in the GLB or the props`); });
}

/** Throws on a slip in pack.ground. Apart from checkRoom: what lies under the room is chosen by it before anything is built. */
export function checkGround(pack, nodeOf) {
  const G = pack.ground;
  if (!G) return;
  const bad = (text) => { throw new Error(`room pack ${pack.id}: ${text}`); };
  if (pack.cloudSea) bad('ground and cloudSea: a room has one of them; over a sea of cloud write "ground": null');
  if (!Number.isFinite(G.y)) bad('ground.y is the height of the ground in m');
  if (!GRAINS.includes(G.grain)) bad(`ground.grain is one of ${GRAINS.join(', ')}`);
  if (G.tones?.length !== 2) bad('ground.tones is two colours');
  if (!G.air) bad('ground.air is the colour of the haze far off');
  for (const [k, n] of [['rects', 4], ['walls', 5]]) if (!G[k]?.length || G[k].some((q) => q.length !== n)) bad(`ground.${k} is a list of lists of ${n}`);
  for (const [k, n] of [['trees', 3], ['shrubs', 3]]) if (G[k] && (!G[k].at?.length || G[k].at.some((q) => q.length < n || !q.every(Number.isFinite)) || !G[k].leaves?.map)) bad(`ground.${k} is { "at": [[x, z, height, turn], …], "leaves": { "map": … } }`);
  if (G.trees && !G.trees.bark?.map) bad('ground.trees.bark is { "map": … }');
  for (const n of G.hide ?? []) if (!nodeOf(n)) bad(`ground.hide names ${n}, not in the GLB`);
}

/** Throws on a slip in pack.meal. Apart from checkRoom: the meal is built from it, and checkRoom looks at the built room. */
export function checkMeal(pack) {
  const M = pack.meal;
  if (!M) return;
  const bad = (text) => { throw new Error(`room pack ${pack.id}: ${text}`); };
  for (const [name, f] of Object.entries(M.foods)) if (!FOODS.includes(f.type)) bad(`meal.foods.${name}.type is one of ${FOODS.join(', ')}`);
  M.order.forEach(([from, name], i) => {
    if (!M.foods[name]) bad(`meal.order[${i}] names "${name}", not one of the foods ${Object.keys(M.foods).join(', ')}`);
    if (i && from <= M.order[i - 1][0]) bad('meal.order must go up');
  });
}
