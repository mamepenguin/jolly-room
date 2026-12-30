// What follows from the size of the body (the instance's "characterScale"): the lengths of the behaviour pack's walk
// and of what it holds, the character pack's reaches, and where the room pack puts its seats, its things to hold and
// its places to stand. Nothing given here is written to; at the size it is all written for, it is returned as it was.
//
// room pack keys (metres; q = characterScale / "size"):
//   size?: the characterScale its places are written for (0.95)
//   places.<seat>.about?: [up, forward] from the seat, a point that stays for a smaller body (what the hands work at,
//           a pillow): the seat moves (1 - q) of that towards it
//   places.<seat>.before?: { node: on } of the room model: things lying on the node "on" before a seat with "about",
//           drawn towards that point, not past the edges of "on"
//   swivel.<seat>.raise?: of the chair's turning part, (1 - q) of it
//   walk.about?: { place: [up, forward, left?] } the same from a place to stand, which moves (1 - q) of "forward" and "left"
//   walk.step?: { place: [x, z] } the floor point before what is stood on there: (1 - q) of walk.about's "up"
//   props.<id>.under?: the place this is stood on at; as high as that, and not there at all when q is 1
//   props.<id>.keeps?: a held thing that is no smaller for a smaller body; only the height of its "grip" is

/** The characterScale that the lengths of the core, the behaviour packs and (unless it says) the room packs are written for. */
export const BODY = 0.95;

/** Times BODY, of a length of the body. */
export const bodyRatio = (scale) => scale / BODY;

const times = (object, keys, k) => Object.fromEntries(keys.filter((key) => object?.[key] !== undefined).map((key) => [key, object[key] * k]));
const part = (walk, key, keys, k) => (walk[key] ? { [key]: { ...walk[key], ...times(walk[key], keys, k) } } : {});

/**
 * "motion.walk" of a behaviour pack for a body `b` times BODY: what is short is stepped more often and slower across
 * the floor. Only the lengths over the floor of the room are written: what the rig takes ("bounce", "sink", "tall",
 * "hop.sink") is in the character's units and is scaled with it.
 * @param planted  the pack has "steps": "lift" is then a length of the room too (feet.js), else of the character (gait.js)
 */
export function fitWalk(walk, b, planted = Boolean(walk.steps)) {
  if (b === 1) return walk;
  const slower = Math.sqrt(b), { steps } = walk;
  return {
    ...walk,
    ...(planted ? times(walk, ['lift'], b) : {}),
    ...times(walk, ['speed'], slower),
    ...times(walk, ['stepRate'], 1 / slower),
    ...(steps ? { steps: { ...steps, ...times(steps, ['lift'], b), ...times(steps, ['time'], slower) } } : {}),
    ...part(walk, 'door', ['speed'], slower),
    ...part(walk, 'hop', ['height'], b),
    ...part(walk, 'quilt', ['step', 'seat', 'back'], b),
    ...(walk.run ? { run: fitWalk(walk.run, b, planted) } : {}),
  };
}

const each = (table, fit) => Object.fromEntries(Object.entries(table).map(([k, v]) => [k, fit(v, k)]));

/**
 * "motion" of a behaviour pack: how far before the hand a thing is held in one hand, how far short of a place an
 * errand stops, and the way a thing is held: its "held" is turned by "turn" (deg for each 1 of the size lost).
 */
export function fitHeld(motion, b) {
  if (b === 1) return motion;
  return {
    ...motion,
    ...(motion.props ? { props: each(motion.props, (p) => ({
      ...p,
      ...(p.single?.grip ? { single: { ...p.single, grip: p.single.grip.map((x) => x * b) } } : {}),
      ...(p.turn ? { held: p.held.map((x, i) => x + p.turn[i] * (1 - b)) } : {}),
    })) } : {}),
    ...(motion.errands ? { errands: each(motion.errands, (e) => (e.back !== undefined ? { ...e, back: e.back * b } : e)) } : {}),
  };
}

export const fitBehavior = (behavior, scale) => {
  const b = bodyRatio(scale);
  return b === 1 ? behavior : { ...behavior, motion: { ...fitHeld(behavior.motion, b), walk: fitWalk(behavior.motion.walk, b) } };
};

/** "reach" of a character pack, its hand points measured at "scale" (BODY) m from the place, for a body of `scale`. */
export function fitReach(reach, scale) {
  const k = scale / (reach?.scale ?? BODY);
  if (!reach || k === 1) return reach;
  return each({ ...reach, scale }, (v, kind) => (['tolerance', 'arms', 'scale'].includes(kind) ? v : each(v, (r) => ({ ...r, hand: each(r.hand, (p) => p.map((x) => x * k)) }))));
}

// what a held thing's shape measures itself by
const LENGTHS = ['radius', 'height', 'length', 'bowl', 'clear'];
const POINTS = ['size', 'grip'];

/** A thing that the hands take, `q` times as large. */
function smaller(prop, q) {
  if (prop.keeps) return { ...prop, grip: [prop.grip[0], prop.grip[1] * q, prop.grip[2]] };
  return { ...prop, ...times(prop, LENGTHS, q), ...Object.fromEntries(POINTS.filter((k) => prop[k]).map((k) => [k, prop[k].map((x) => x * q)])) };
}

/** A point over the floor and yawDeg's way ahead: [x, z] moved `m` along it. */
const ahead = ([x, z], yawDeg, m) => [x + m * Math.sin((yawDeg * Math.PI) / 180), z + m * Math.cos((yawDeg * Math.PI) / 180)];

/** A seat moved (1 - q) of its "about" towards that point; "about" is then where the point is from the seat. */
function seatFor(spec, q) {
  if (!spec?.about) return spec;
  const [up, forward] = spec.about, about = [up * q, forward * q];
  if (spec.at) {
    const [x, z] = ahead([spec.at[0], spec.at[2]], spec.yawDeg, forward * (1 - q));
    return { ...spec, at: [x, spec.at[1] + up * (1 - q), z], about };
  }
  const [x, y, z] = spec.offset ?? [0, 0, 0];
  return { ...spec, offset: [x, y + up * (1 - q), z + forward * (1 - q)], about };
}

/** The places to stand, and "up": how high above the floor one stands at those that are stood on something. */
function standsFor(walk, q, where) {
  if (!walk?.about) return walk;
  const stand = { ...walk.stand }, up = {};
  for (const [place, [high, forward, left = 0]] of Object.entries(walk.about)) {
    const face = walk.face?.[place];
    if (!stand[place] || !Number.isFinite(face)) throw new Error(`${where}: walk.about.${place} needs walk.stand and walk.face`);
    stand[place] = ahead(ahead(stand[place], face, forward * (1 - q)), face + 90, left * (1 - q));
    if (walk.step?.[place] && q < 1) up[place] = high * (1 - q);
  }
  return { ...walk, stand, up };
}

/**
 * A room pack for a body of `scale`. What it adds for the rest: "walk.up" { place: m }, "swivel.<seat>.lift" m,
 * and, for what lies before a seat that moves (see pulledAt()), "props.<id>.pull" and "pulls" { node: pull, with "on" }.
 */
export function fitRoom(room, scale) {
  const q = scale / (room.size ?? BODY), where = `room pack ${room.id}`;
  const props = room.props ?? {};
  if (q === 1) {
    const under = Object.keys(props).filter((k) => props[k].under);
    return under.length ? { ...room, props: Object.fromEntries(Object.entries(props).filter(([k]) => !under.includes(k))) } : room;
  }
  const places = each(room.places ?? {}, (spec) => seatFor(spec, q));
  const walk = standsFor(room.walk, q, where);
  const held = room.roles?.props ?? {};
  const fitted = {};
  for (const [id, prop] of Object.entries(props)) {
    if (prop.under) {
      // at the size the room is written for, or larger, one stands on the floor
      if (q > 1) continue;
      const high = walk?.up?.[prop.under];
      if (high === undefined) throw new Error(`${where}: props.${id}.under "${prop.under}" needs walk.about and walk.step of that place`);
      fitted[id] = { ...prop, height: high };
      continue;
    }
    let p = held[id] ? smaller(prop, q) : prop;
    const on = prop.on;
    if (on?.kind === 'stand' && room.walk?.about?.[on.place]) p = { ...p, on: { ...on, offset: [on.offset[0] * q, on.offset[1], on.offset[2] * q] } };
    if (on?.kind === 'seat' && places[on.place]?.about) p = { ...p, on: { ...on, offset: on.offset.map((x) => x * q) } };
    const near = held[id]?.near;
    if (prop.at && near?.length === 1 && places[near[0]]?.about) p = { ...p, pull: { place: near[0], ahead: places[near[0]].about[1], by: q } };
    fitted[id] = p;
  }
  const pulls = Object.fromEntries(Object.entries(places).flatMap(([place, spec]) => Object.entries((spec.about && spec.before) || {})
    .map(([node, on]) => [node, { place, on, ahead: spec.about[1], by: q }])));
  return {
    ...room, places, walk, pulls,
    ...(room.props ? { props: fitted } : {}),
    ...(room.swivel ? { swivel: each(room.swivel, (S) => (S.raise ? { ...S, lift: S.raise * (1 - q) } : S)) } : {}),
  };
}

/**
 * Where a thing "at" a point of the room lies once the seat before it has moved: drawn over the floor towards what
 * the hands work at, which is `ahead` m before the seat (`frame`: { origin, yawDeg } of the seat, as it is now).
 */
export function pulledAt([x, y, z], { origin, yawDeg }, { ahead: m, by }) {
  const [px, pz] = ahead([origin[0], origin[2]], yawDeg, m);
  return [px + (x - px) * by, y, pz + (z - pz) * by];
}
