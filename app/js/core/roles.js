// What the room can be used for, and the ways an activity can be done there. Nothing here knows a
// role word: the behaviour pack names them, the room pack offers them, and this file only matches
// the two.
//
// behaviour pack:
//   roles: { word: "what it means" }   every role word either pack uses (another word is a typo)
//   activities[]: an activity is done one of its "ways"; one with "at" and "pose" instead is one way
//     ways: [{
//       id, label?: line or lines (else the activity's), pose: character pose name,
//       at: [word]           the place offers every one of these for the pose's kind
//       uses?: [prop slot]   the way needs these props within reach (motion.props names the slots)
//       like?: weight        the character's taste for it (1)
//       prefer?: [{ when: condition, times: factor }]   like x factor while the condition holds at
//                            the start (hours, weather, season, dates, needs of the day plan)
//       motion?: { loop?, gaze?, sway?, actions? }   on top of motion.activities[activity]
//       arrive?: { chance?, lines }  said on arriving, in place of reactions.arrive[activity]
//       tap?: { clip?, lines }  a tap on the character, in place of reactions.character (a nap mumbles)
//       effects?: { need: per hour }  on top of the activity's day.choices effects
//       close?: the close-up angle, in place of the activity's
//     }]
//   motion.props: { slot: { role: word, hand, held } }   a slot holds a room prop offering that role
//   motion.errands: { name: { at: [word], pose, ... } }   an errand goes to a place offering these
// room pack roles:
//   places: { place: { name?: text, "seat" | "lie" | "stand": [word], close?: { kind: { azimuthDeg,
//           elevationDeg } } } }   what each pose kind can do there; a seat or lie is a place of
//           "places", a stand one of walk.stand; "{place}" in a way's label is the name; "close" is the
//           close-up angle that sees the character there (walls and furniture allowing), used by a
//           way that gives none of its own (then the activity's);
//           "closeFor" ({ way: { azimuthDeg, elevationDeg } }) the same for one way of doing things, with "ways" or without;
//           "arms" ({ way: { "<arm>.<axis>" | "spine.<axis>" | "head.<axis>" | "gaze.<axis>" | "eyes.wink": value or { base, waves } } })
//           how it holds itself there while the way's loop runs, for hands that rest on something of this room
//   props: { prop: { can: [word], near: [place] } }   a prop of "props", and where a hand reaches it
//   a room prop put by a place (props.<prop>.on: { place, kind, offset }) is near that place only
// character pack:
//   reach: { tolerance: m, scale?: the characterScale the hands were measured at (0.95), arms: { R: part, L: part }, seat | lie | stand: { name: { lift, out, pitch,
//           yaw, hand: { R, L, both: [right, up, forward] } } } }   the character's reaches: the arm
//           part (rig.parts, with axes lift and out) of the slot's hand, both for "both", at lift and out,
//           the body at pitch and yaw, and where the hand gets to then, in the frame of the character
//           at a place (scripts/measure_reach.mjs)
// A prop put by a place is taken with the reach whose hand point is nearest its offset there; when
// none is within the tolerance the prop is out of reach, and a way that uses it is not done there.
// The clips that hold it are bent toward that reach while they pick it up and put it back (reach.js).
// A prop at a point of the room ("at") is taken as the clips were made.
//
// A way can be done at every place that offers its words and has its props near; each such place is
// one choice. Props are not carried: a way that uses a slot at a place needs a prop with the slot's role near that place.
// An activity with no choice in the room is dropped (not planned); one the day cannot do without
// (must, after, requires) stops the load.

import { channelsOf } from './channels.js';

const KINDS = ['seat', 'lie', 'stand'];
const POSED = /^((arm|elbow)\w+\.\w+|(spine|head|gaze)\.\w+|eyes\.wink)$/;
const fail = (msg) => { throw new Error(msg); };

/** The clips' hold slots: { clip: [slot] } for the clips that hold a prop. */
export function holdsOf(motion) {
  const slots = Object.keys(motion.props ?? {});
  const out = {};
  for (const [name, c] of Object.entries(motion.clips)) {
    const held = slots.filter((s) => c.tracks?.[`${s}.hold`]);
    if (held.length) out[name] = held;
  }
  return out;
}

/**
 * Matches the behaviour pack's ways to the room pack's roles.
 * @returns {{ ways: Map<string, object[]>, errands: object, dropped: string[], skipped: string[], unreached: string[] }}
 *   ways: activity id → its choices (the activity with place, pose, way, motion, bind filled in)
 *   errands: motion.errands with "place" filled in; dropped: activities with no choice;
 *   skipped: "activity/way" that no place of the room can take; unreached: "activity/way@place: why"
 *   for a place that has the way's props near it, none of them within the character's reach
 */
export function resolveRoles({ behavior: B, room: R, character: C }) {
  // a body without bends keeps to the arms
  const moves = new Set(channelsOf(C.rig)), posed = (set) => set && Object.fromEntries(Object.entries(set).filter(([ch]) => moves.has(ch)));
  const where = `behaviour pack ${B.id}`;
  const roomWhere = `room pack ${R.id}: roles`;
  const M = B.motion;
  const words = B.roles ?? fail(`${where}: "roles" lists the role words`);
  const word = (w, at) => { if (typeof w !== 'string' || !(w in words)) fail(`${at}: "${w}" is not a word of behaviour pack ${B.id} roles`); };
  const wordList = (list, at) => { if (!Array.isArray(list) || !list.length) fail(`${at} is a list of role words`); list.forEach((w) => word(w, at)); };
  const RR = R.roles ?? fail(`${roomWhere} is needed (what its places and props can be used for)`);
  for (const [place, kinds] of Object.entries(RR.places ?? fail(`${roomWhere}.places is needed`))) {
    for (const [kind, list] of Object.entries(kinds)) {
      if (kind === 'name') { if (typeof list !== 'string' || !list) fail(`${roomWhere}.places.${place}.name is a text`); continue; }
      if (kind === 'close') {
        for (const [k, c] of Object.entries(list)) {
          if (!kinds[k] || !KINDS.includes(k)) fail(`${roomWhere}.places.${place}.close.${k} is a pose kind the place offers`);
          if (!Number.isFinite(c?.azimuthDeg) || !Number.isFinite(c?.elevationDeg)) fail(`${roomWhere}.places.${place}.close.${k} needs azimuthDeg and elevationDeg`);
        }
        continue;
      }
      if (kind === 'closeFor') {
        for (const [way, c] of Object.entries(list)) if (!Number.isFinite(c?.azimuthDeg) || !Number.isFinite(c?.elevationDeg)) fail(`${roomWhere}.places.${place}.closeFor.${way} needs azimuthDeg and elevationDeg`);
        continue;
      }
      if (kind === 'arms') {
        for (const [way, set] of Object.entries(list)) for (const [ch, v] of Object.entries(set)) if (!POSED.test(ch) || !(Number.isFinite(v) || (Number.isFinite(v?.base) && Array.isArray(v.waves)))) fail(`${roomWhere}.places.${place}.arms.${way} is { "<arm>.<axis>" | "spine.<axis>" | "head.<axis>" | "gaze.<axis>" | "eyes.wink": number or { base, waves } }`);
        continue;
      }
      if (!KINDS.includes(kind)) fail(`${roomWhere}.places.${place}.${kind}: a pose kind is ${KINDS.join(', ')}`);
      wordList(list, `${roomWhere}.places.${place}.${kind}`);
      if (kind === 'stand' ? !R.walk?.stand?.[place] : !R.places?.[place]) fail(`${roomWhere}.places.${place}.${kind}: "${place}" is not in the room pack's ${kind === 'stand' ? 'walk.stand' : 'places'}`);
    }
    if (!R.walk?.stand?.[place]) fail(`${roomWhere}.places.${place}: walk.stand has no "${place}" (where it is reached from)`);
  }
  for (const [prop, P] of Object.entries(RR.props ?? {})) {
    if (!R.props?.[prop]) fail(`${roomWhere}.props.${prop} is not a prop of the room pack`);
    wordList(P.can, `${roomWhere}.props.${prop}.can`);
    if (!Array.isArray(P.near) || P.near.some((p) => !RR.places[p])) fail(`${roomWhere}.props.${prop}.near is a list of places of roles.places`);
  }
  for (const [slot, P] of Object.entries(M.props ?? {})) word(P.role, `${where}: motion.props.${slot}.role`);
  for (const [prop, P] of Object.entries(R.props ?? {})) {
    if (!P.on) continue;
    const at = `room pack ${R.id}: props.${prop}.on`;
    if (!RR.places[P.on.place]?.[P.on.kind]) fail(`${at}: "${P.on.place}" is not a ${P.on.kind} place of roles.places`);
    if (!Array.isArray(P.on.offset) || P.on.offset.length !== 3 || !P.on.offset.every(Number.isFinite)) fail(`${at}.offset is [right, up, forward]`);
    const near = RR.props?.[prop]?.near;
    if (near && (near.length !== 1 || near[0] !== P.on.place)) fail(`${roomWhere}.props.${prop}.near: a prop put by place ${P.on.place} is near it only`);
  }
  for (const [name, p] of Object.entries(C.poses ?? {})) {
    if (!KINDS.includes(p.kind)) fail(`character pack ${C.id}: poses.${name}.kind is ${KINDS.join(', ')}`);
  }
  const CR = C.reach;
  if (CR !== undefined) {
    const at = `character pack ${C.id}: reach`;
    if (!(CR.tolerance > 0)) fail(`${at}.tolerance is a distance in m`);
    if (!CR.arms) fail(`${at}.arms names the arm part of each hand`);
    if (CR.scale !== undefined && !(CR.scale > 0)) fail(`${at}.scale is the characterScale the hand points were measured at`);
    for (const [kind, list] of Object.entries(CR)) {
      if (kind === 'tolerance' || kind === 'scale') continue;
      if (kind === 'arms') {
        for (const h of ['R', 'L']) {
          const axes = C.rig?.parts?.[list[h]]?.axes;
          if (!axes?.lift || !axes?.out) fail(`${at}.arms.${h}: a part of rig.parts with axes lift and out`);
        }
        continue;
      }
      if (!KINDS.includes(kind)) fail(`${at}.${kind}: a pose kind is ${KINDS.join(', ')}`);
      for (const [name, r] of Object.entries(list)) {
        if (!['lift', 'out', 'pitch', 'yaw'].every((k) => Number.isFinite(r[k]))) fail(`${at}.${kind}.${name} needs lift, out, pitch and yaw`);
        for (const [h, p] of Object.entries(r.hand ?? fail(`${at}.${kind}.${name}.hand is needed`))) {
          if (!Array.isArray(p) || p.length !== 3 || !p.every(Number.isFinite)) fail(`${at}.${kind}.${name}.hand.${h} is [right, up, forward]`);
        }
      }
    }
  }

  const offers = (place, kind, list) => list.every((w) => RR.places[place]?.[kind]?.includes(w));
  const kindOf = (pose, at) => C.poses[pose]?.kind ?? fail(`${at}.pose "${pose}" is not a pose of character pack ${C.id}`);
  // how a slot's hand takes a prop at a place: { reach } (null: as the clips were made), or { miss: m }
  const reachFor = (slot, prop, place, kind) => {
    const on = R.props[prop]?.on;
    if (!on) return { reach: null };
    if (on.place !== place || on.kind !== kind) return { miss: Infinity };
    const hand = M.props[slot].hand;
    let best = null;
    // the offset is from the floor, the hand from what is stood on
    const up = kind === 'stand' ? R.walk?.up?.[place] ?? 0 : 0;
    for (const [name, r] of Object.entries(CR?.[kind] ?? {})) {
      const h = r.hand[hand];
      if (!h) continue;
      const d = Math.hypot(...h.map((x, i) => x + (i === 1 ? up : 0) - on.offset[i]));
      if (!best || d < best.d) best = { name, d, lift: r.lift, out: r.out, pitch: r.pitch, yaw: r.yaw };
    }
    return best && best.d <= CR.tolerance ? { reach: { name: best.name, lift: best.lift, out: best.out, pitch: best.pitch, yaw: best.yaw } } : { miss: best?.d ?? Infinity };
  };
  // the room prop a slot takes at a place: the first one (room pack order) with the slot's role near
  // it that a hand reaches there; misses: the ones near it out of reach
  const propFor = (slot, place, kind) => {
    const misses = [];
    for (const [prop, P] of Object.entries(RR.props ?? {})) {
      if (!P.can.includes(M.props[slot].role) || !P.near.includes(place)) continue;
      const r = reachFor(slot, prop, place, kind);
      if (!r.miss) return { prop, reach: r.reach, misses };
      misses.push(`${prop} ${r.miss === Infinity ? 'no reach' : `${r.miss.toFixed(2)} m`}`);
    }
    return { prop: null, misses };
  };
  const holds = holdsOf(M);
  const playable = (clip, bind) => (holds[clip] ?? []).every((s) => bind[s]);

  const ways = new Map();
  const skipped = [];
  const unreached = [];
  for (const a of B.activities) {
    const list = a.ways ?? [{ id: a.id, pose: a.pose, at: a.at }];
    if (a.ways && (a.at || a.pose || a.place)) fail(`${where}: activity "${a.id}": "ways", or "at" and "pose", not both`);
    if (a.place) fail(`${where}: activity "${a.id}": "place" is not a role; "at" names what the place can do`);
    if (!Array.isArray(list) || !list.length) fail(`${where}: activity "${a.id}".ways is a list`);
    const ids = new Set();
    const out = [];
    list.forEach((w, i) => {
      const at = `${where}: activity "${a.id}"${a.ways ? `.ways[${i}]` : ''}`;
      if (typeof w.id !== 'string' || ids.has(w.id)) fail(`${at}.id is a name not used twice`);
      ids.add(w.id);
      const kind = kindOf(w.pose, at);
      wordList(w.at, `${at}.at`);
      for (const s of w.uses ?? []) if (!M.props?.[s]) fail(`${at}.uses "${s}" is not a slot of motion.props`);
      if (w.like !== undefined && !(w.like > 0)) fail(`${at}.like is a number > 0`);
      for (const [k, p] of (w.prefer ?? []).entries()) if (!(p.times >= 0) || !p.when) fail(`${at}.prefer[${k}] is { when, times ≥ 0 }`);
      const base = M.activities[a.id] ?? fail(`${where}: motion.activities has no "${a.id}"`);
      const motion = { ...base, ...(w.motion ?? {}) };
      let found = false;
      for (const place of Object.keys(RR.places)) {
        if (!offers(place, kind, w.at)) continue;
        const taken = Object.keys(M.props ?? {}).map((s) => [s, propFor(s, place, kind)]);
        const bind = Object.fromEntries(taken.filter(([, t]) => t.prop).map(([s, t]) => [s, t.prop]));
        const reach = Object.fromEntries(taken.filter(([, t]) => t.reach).map(([s, t]) => [s, t.reach]));
        const lost = (w.uses ?? []).filter((s) => !bind[s]);
        if (lost.length) {
          const why = lost.flatMap((s) => taken.find(([x]) => x === s)[1].misses);
          if (why.length) unreached.push(`${a.id}/${w.id}@${place}: ${why.join(', ')} out of reach`);
          continue;
        }
        // actions that hold a prop not within reach here are left out
        const pick = motion.actions?.pick.filter(([clip]) => playable(clip, bind) || !M.clips[clip]);
        const linger = Array.isArray(motion.linger) ? motion.linger.filter((e) => playable(e?.clip, bind)) : undefined;
        const named = (l) => (typeof l === 'string' ? l.replaceAll('{place}', RR.places[place].name ?? place) : { ...l, text: named(l.text) });
        if (w.label !== undefined && [w.label].flat().some((l) => (l.text ?? l).includes('{place}')) && !RR.places[place].name) fail(`${roomWhere}.places.${place}.name is needed by ${at}.label`);
        out.push({
          ...a, ...(w.label !== undefined ? { label: Array.isArray(w.label) ? w.label.map(named) : named(w.label) } : {}),
          ...(w.soon !== undefined ? { soon: w.soon } : {}),
          close: RR.places[place].closeFor?.[w.id] ?? (a.ways ? w.close ?? RR.places[place].close?.[kind] : undefined) ?? a.close,
          way: w.id, place, pose: w.pose, at: w.at, bind, reach, arms: posed(RR.places[place].arms?.[w.id]),
          ...(w.roomState !== undefined ? { roomState: w.roomState } : {}),
          motion: { ...motion, ...(motion.actions ? { actions: pick.length ? { ...motion.actions, pick } : undefined } : {}), ...(linger ? { linger: linger.length ? linger : undefined } : {}) },
          arrive: w.arrive, tap: w.tap, like: w.like ?? 1, prefer: w.prefer ?? [], effects: w.effects ?? {},
        });
        found = true;
      }
      if (!found) skipped.push(`${a.id}/${w.id}`);
    });
    if (out.length) ways.set(a.id, out.map(({ ways: _, ...x }) => Object.freeze(x)));
  }
  const dropped = B.activities.map((a) => a.id).filter((id) => !ways.has(id));
  const D = B.day;
  for (const m of D.must) if (dropped.includes(m.activity)) fail(`${where}: day.must "${m.activity}" has no place in room pack ${R.id} (${skipped.filter((s) => s.startsWith(`${m.activity}/`)).join(', ')})`);
  for (const [id, c] of Object.entries(D.choices)) {
    if (dropped.includes(id)) continue;
    for (const r of [...(c.after ?? []), ...(c.requires ?? [])]) if (dropped.includes(r)) fail(`${where}: day.choices.${id} needs "${r}", which has no place in room pack ${R.id}`);
  }

  const errands = {};
  for (const [name, E] of Object.entries(M.errands ?? {})) {
    const at = `${where}: motion.errands.${name}`;
    if (E.place) fail(`${at}: "place" is not a role; "at" names what the place can do`);
    wordList(E.at, `${at}.at`);
    const kind = kindOf(E.pose, at);
    const places = Object.keys(RR.places).filter((p) => offers(p, kind, E.at));
    if (!places.length) fail(`${at}: no place of room pack ${R.id} offers ${E.at.join(', ')}`);
    errands[name] = { ...E, place: places[0], places };
  }
  return { ways, errands, dropped, skipped, unreached };
}
