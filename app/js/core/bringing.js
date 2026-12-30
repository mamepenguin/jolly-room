// A walk coming home, put together for director.bring(): where one comes in, which shelf slot a find takes,
// where one stands to set it there and which way one faces meanwhile.
import * as THREE from 'three';
import { placeNear, slotFor, standFor } from './reach.js';
import { INSIDE } from './doorway.js';
import { PARCEL } from '../studio/parcel.js';
import { BODY, bodyRatio } from './size.js';
import { shelfGrip } from '../studio/cards.js';

/** What standFor() needs of the packs to get the find's hand to the shelf. */
const armOf = (packs, slot) => ({
  walk: packs.room.walk,
  reaches: packs.character.reach.stand,
  tolerance: packs.character.reach.tolerance,
  hand: packs.behavior.motion.props[slot].hand,
  yaw: THREE.MathUtils.degToRad(packs.room.keepsakes.board.yawDeg + 180),
});

/** The shelf slot a hand gets to most easily, with a thing held as `held` (motion.props) is. It follows from the shelf and the body alone, so it is the same every day. */
export const easiestSlot = (packs, shelf, held) => slotFor({ ...armOf(packs, held), points: packs.room.keepsakes.slots.map((_, i) => shelf.baseOf(i).position.toArray()) });

/** Whether there is a place to stand near some slot of the shelf, going by the room pack alone. */
export function shelfHasPlace({ walk, keepsakes: { board, slots } }) {
  const yaw = THREE.MathUtils.degToRad(board.yawDeg);
  return slots.some(({ at: [along] }) => Boolean(placeNear(walk, board.at[0] + Math.cos(yaw) * along, board.at[2] - Math.sin(yaw) * along)));
}

// facing whoever is looking, at a stand place
function facing(walk, camera, place) {
  const [x, z] = walk.stand[place];
  return Math.atan2(camera.position.x - x, camera.position.z - z);
}

/** Where one comes in, as director.bring() takes it. */
export const comingIn = (packs, camera, place) => ({ place, pose: 'stand', yaw: facing(packs.room.walk, camera, place) });

/**
 * Brings a find in and sets it on a shelf slot. null when something else is under way.
 * @param {{ packs: { instance: object, room: object, character: object, behavior: object }, room: object, director: object,
 *   camera: object, from: string, slot: number, shape: string, lines: (string|null)[], then?: () => void }} how
 *   packs: the packs as loaded; room: the room as built; from: the place one comes in at
 * @returns {{ prop: object, info: object } | null}  prop: the find, at rest on the shelf once director is done
 */
export function bringFind({ packs, room, director, camera, from, slot, shape, lines, then }) {
  const { carry } = packs.behavior.outings;
  const prop = room.find(shape), rest = room.onShelf(prop, room.keepsakes.baseOf(slot));
  // where the hand has it as it sets it down: turned to face out of the shelf
  prop.parts.turn(1);
  const point = prop.grip.clone().applyQuaternion(rest.quaternion).add(rest.position);
  prop.parts.turn(0);
  const stand = standFor({ ...armOf(packs, carry.slot), point: point.toArray() });
  const near = Boolean(stand.reach) || !stand.place;
  const clip = near || carry.far === undefined ? carry.clip : carry.far;
  const to = stand.place
    ? {
      place: stand.place, pose: 'stand', back: stand.back, side: stand.side, yaw: stand.yaw, reach: stand.reach,
      show: { side: stand.before, yaw: facing(packs.room.walk, camera, stand.place) },
      rest, clear: stand.reach ? 0.02 : 0.16,
      // out of reach and no clip that tosses it: it is on the shelf once it has been shown
      pop: !near && carry.far === undefined,
    }
    : { place: null, rest };
  if (!director.bring({ from: comingIn(packs, camera, from), to, slot: carry.slot, prop, clip, show: carry.show, lines, then })) {
    prop.remove();
    return null;
  }
  return { prop, info: { clip, slot, from, place: stand.place, back: stand.back, side: stand.side, miss: stand.miss, rest: rest.position.toArray() } };
}

// m: how far before the feet both hands set a box down, and how far from the shelf that may be
const AHEAD = 0.66, AROUND = 3;
// for a body of size.js BODY, m to every side: the body with its arms, and the body on its way; and how far ahead a box is held in both arms
const STAND = 0.45, PASS = 0.47, HELD = 0.5;
// m: the same on the first steps from the door, whose posts are nearer, and on the last to the shelf
const OFF = 0.35, NEAR = 0.3;
// m: the first steps where one does not come through the door but appears before it, right beside the wall
const BESIDE = 0.6;
// m: how far the open lid stands out, to both sides taken together
const LID = 0.16;
const GRID = 0.1;

/** The room wanted about a body `b` times BODY: never less than the box in its arms takes, which does not shrink with it. */
function roomFor(b) {
  const of = (m) => Math.max(PARCEL.w / 2, m * b);
  return { stand: of(STAND), pass: of(PASS), held: of(HELD), off: of(OFF), near: of(NEAR), beside: of(BESIDE) };
}

const shiftedFrom = (walk, { place, back = 0, side = 0, at }) => {
  if (at) return at;
  const face = THREE.MathUtils.degToRad(walk.face?.[place] ?? 0), [s, c] = [Math.sin(face), Math.cos(face)], [x, z] = walk.stand[place];
  return [x - s * back - c * side, z - c * back + s * side];
};
/** A point of the floor as a goal of the walk has it: a place to stand on that floor (not up on a stool) and how far off it. */
function standAt(walk, [x, z]) {
  const place = Object.keys(walk.stand).filter((p) => !walk.up?.[p]).sort((a, b) => Math.hypot(walk.stand[a][0] - x, walk.stand[a][1] - z) - Math.hypot(walk.stand[b][0] - x, walk.stand[b][1] - z))[0];
  const face = THREE.MathUtils.degToRad(walk.face?.[place] ?? 0), [s, c] = [Math.sin(face), Math.cos(face)], [dx, dz] = [x - walk.stand[place][0], z - walk.stand[place][1]];
  return { place, back: -s * dx - c * dz, side: -c * dx + s * dz };
}

/** A way without its last corner where that lies beyond the goal, which is passed on the way there. */
function overshot(way, from, [x, z]) {
  if (!way?.length) return way;
  const [cx, cz] = way.at(-1), [px, pz] = way.at(-2) ?? from, long = Math.hypot(cx - px, cz - pz) || 1, [dx, dz] = [(cx - px) / long, (cz - pz) / long];
  const on = (x - px) * dx + (z - pz) * dz, off = Math.abs((x - px) * dz - (z - pz) * dx);
  return on > 0 && on < long && off < 0.12 ? way.slice(0, -1) : way;
}

/**
 * Where a parcel is set down: as near the shelf as there is room to turn round with it, on bare floor, where whoever
 * looks from `eye` sees it. The character stands behind it and faces them. null where there is no such floor.
 * @param body  size.js bodyRatio() of who carries it
 * @param from, shelf  the goals of the walk before and after it, each to be got to
 * @returns {{ place, back, side, yaw, at: [x, z], ways: [[x, z][], [x, z][]] } | null}
 */
export function parcelSpot({ walk, board, floor, eye, from, shelf, body }) {
  const far = ([x, z]) => Math.hypot(x - board.at[0], z - board.at[2]), n = Math.ceil(AROUND / GRID), spots = [], about = roomFor(body);
  for (let i = -n; i <= n; i++) for (let k = -n; k <= n; k++) spots.push([board.at[0] + i * GRID, board.at[2] + k * GRID]);
  for (const stand of spots.filter((p) => far(p) <= AROUND).sort((a, b) => far(a) - far(b))) {
    if (!floor.bare(stand, about.stand)) continue;
    const coming = overshot(shortWay(walk, floor, about, from, standAt(walk, stand)), shiftedFrom(walk, from), stand);
    if (!coming) continue;
    const last = coming.at(-1) ?? shiftedFrom(walk, from), heading = Math.atan2(stand[0] - last[0], stand[1] - last[1]);
    for (const turn of [0, 0.3, -0.3, 0.6, -0.6]) {
      const yaw = Math.atan2(eye.x - stand[0], eye.z - stand[1]) + turn, at = [stand[0] + Math.sin(yaw) * AHEAD, stand[1] + Math.cos(yaw) * AHEAD];
      if (!floor.swings(stand, heading, yaw, about.held, PARCEL) || !floor.holds(at, yaw, { ...PARCEL, w: PARCEL.w + LID }) || !floor.shows(at, yaw, PARCEL, eye)) continue;
      const goal = { ...standAt(walk, stand), yaw }, leaving = shortWay(walk, floor, about, goal, shelf);
      if (leaving) return { ...goal, at, ways: [coming, leaving] };
    }
  }
  return null;
}

/**
 * The corners of a way between two goals that is shorter than the one through the hub, as a goal's "way"; undefined
 * without one. It leaves the pack's own way out at some corner and takes up the way in at another: what lies between is
 * measured, for the pack's own may be narrower than the room asked for here.
 */
function shortWay(walk, floor, about, from, to) {
  const own = (g) => (g.back || g.side ? [] : walk.via?.[g.place] ?? []);
  const out = [shiftedFrom(walk, from), ...(from.at ? [walk.stand[from.place]] : []), ...[...own(from)].reverse()], into = [...(to.via ?? own(to)), shiftedFrom(walk, to)];
  const open = (a, b, entering, ending) => {
    const part = (near) => Math.min(0.5, near / (Math.hypot(b[0] - a[0], b[1] - a[1]) || 1)), on = (u) => [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u];
    const [u, v] = [entering ? part(from.at ? about.near : about.beside) : 0, ending ? 1 - part(about.near) : 1];
    return floor.clear(a, on(u), entering ? about.off : about.pass) && floor.clear(on(u), on(v), about.pass) && floor.clear(on(v), b, ending ? about.off : about.pass);
  };
  const long = (p) => p.slice(1).reduce((s, q, i) => s + Math.hypot(q[0] - p[i][0], q[1] - p[i][1]), 0);
  return out.flatMap((a, i) => into.map((b, j) => ({ a, b, i, j, way: [...out.slice(0, i + 1), ...into.slice(j)] })))
    .sort((p, q) => long(p.way) - long(q.way)).find(({ a, b, i, j }) => open(a, b, from.door && i === 0, to.via && j === into.length - 1))?.way.slice(1, -1);
}

/**
 * Where a parcel is set down and one stands to set what was in it on a slot of the shelf: { near, stand, spot }, or
 * null where there is no floor for it or no hand gets to the slot.
 * @param {{ packs, room, eye: Vector3, from: string, slot: number, carry: object, outside: boolean }} how
 *   eye: where the room is looked at from at home; outside: one comes in through the door; the rest as bringParcel() has it
 */
export function planParcel({ packs, room, eye, from, slot, carry, outside }) {
  const { walk, keepsakes: { board } } = packs.room, there = room.keepsakes.cardAt(slot);
  const point = shelfGrip(packs.room).applyQuaternion(there.quaternion).add(there.position);
  const stand = standFor({ ...armOf(packs, carry.slot), point: point.toArray() }), near = Boolean(stand.reach);
  if (!stand.place || (!near && carry.far === undefined)) return null;
  // the pack's way to the place before the shelf holds for a step beside it too
  const shelf = { place: stand.place, back: stand.back, side: stand.side, via: walk.via?.[stand.place] ?? [] };
  const D = outside && room.door?.opening, entry = D && [(D.x0 + D.x1) / 2, D.z + INSIDE];
  const body = bodyRatio(packs.instance.characterScale ?? BODY);
  const spot = parcelSpot({ walk, board, floor: room.floorNow(body), eye, from: { place: from, at: entry, door: true }, shelf, body });
  return spot && { near, stand, spot };
}

/**
 * Brings a parcel in, to be opened with director.openParcel(). null when something else is under way.
 * @param {{ packs, room, director, from: string, slot: number, item: { icon } | { photo }, plan: object,
 *   carry: { box, bring, tuck, loop, open, pack, slot, clip, far, show }, lines: { guess, open }, wait: number, opens?, then? }} how
 *   plan: planParcel(); lines, wait, opens, then: as director.deliver() has them; the rest as bringFind() has it
 */
export function bringParcel({ packs, room, director, from, slot, item, carry, plan: { near, stand, spot }, lines, wait, opens, then }) {
  const { floorY } = packs.room.walk, there = room.keepsakes.cardAt(slot), turned = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), spot.yaw);
  const box = room.parcel(), card = room.card(item), low = packs.character.reach.stand.low;
  card.rest = { position: new THREE.Vector3(spot.at[0], floorY + 0.075, spot.at[1]), quaternion: turned };
  card.clear = 0.1;
  const goal = ({ place, back, side, yaw }, way) => ({ place, pose: 'stand', back, side, yaw, way });
  // appearing before a door, as it sets off: the box would turn through the door and what stands beside it
  const [x, z] = packs.room.walk.stand[from], next = spot.ways[0][0] ?? shiftedFrom(packs.room.walk, spot);
  const entry = director.outside ? {} : { yaw: Math.atan2(next[0] - x, next[1] - z) };
  const began = director.deliver({
    from: { place: from, pose: 'stand', laden: true, ...entry }, lines, wait, opens, then,
    box: { slot: carry.box, prop: box, clip: carry.bring, tuck: carry.tuck, loop: carry.loop, open: carry.open, pack: carry.pack, to: { ...goal(spot, spot.ways[0]), rest: { position: new THREE.Vector3(spot.at[0], floorY, spot.at[1]), quaternion: turned } } },
    card: {
      slot: carry.slot, prop: card, clip: near ? carry.clip : carry.far, show: carry.show,
      // turned until the hand, which is beside the middle, is before it
      reach: { lift: low.lift, out: low.out, pitch: low.pitch, yaw: Math.atan2(low.hand.R[0], low.hand.R[2]) },
      to: { ...goal(stand, spot.ways[1]), reach: stand.reach, rest: there, clear: near ? 0.02 : 0.16 },
    },
  });
  if (!began) { box.remove(); card.remove(); return null; }
  return { box, card, info: { spot, shelf: { place: stand.place, back: stand.back, side: stand.side, near } } };
}
