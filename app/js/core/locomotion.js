import * as THREE from 'three';
import { anchorTransform, standTransform, setPoseParts } from './pose.js';
import { makeFeet, stepsFor } from './steps.js';
import { makeDoorway, SHUT } from './doorway.js';
import { makeBedding } from './bedding.js';

// Walking from place to place. The room pack gives the floor: where to stand beside each place, one
// open point routes pass, and the pairs of places with a clear straight line between them
// ("walk": { "floorY", "stand": { place: [x, z] }, "hub": [x, z], "direct"?: [[place, place]],
// "perch"?: { place: { "at": [x, y, z], "yaw": deg } }, "face"?: { place: deg }, "via"?: { place: [[x, z], ...] } }),
// a perch being a seat on the way in and out. A place can also be stood at (a pose of kind "stand"):
// its floor point, facing "face". "via" are points a route to or from the place passes (in that
// order on the way in), where the straight line or the hub would cross furniture.
// The behaviour pack gives the gait ("walk": { speed m/s, stepRate steps/s, ease s, turnRate rad/s,
// legSwing, armSwing, roll, twist, bounce, sink (rad or m), lift? (m, the foot on its way forward), hop: { time s, height m, sink m, settle s } };
// settle: lying down from a perch or sitting up to it).
// With "walk.run": { min m, odds, and what differs from the walk, lean? rad } some routes are run.
// A route: hop off the seat or bed, turn, walk via the hub, turn, hop on. A new goal while walking
// slows to a stop and turns from there, along the way it was on, ahead or back; a new goal mid-hop
// waits for the landing.
// With "walk.steps": { angle rad, time s, lift m } it turns on the spot step by step, at most `angle`
// to a step of `time`, each foot staying where it is on the floor until it is lifted (steps.js).
// With "walk.join": { lead s, turnRate rad/s, slide s, lean rad, headTurn rad } in the behaviour
// pack, leaving a seat and taking one are each one move with the walk ("leave", "sit"): the eyes,
// head and back go first, and the walk goes on from the landing and is not stopped before sitting.
// A goal with "outside" (at the place before a door that opens, doorway.js) goes on out through it and
// shuts it; the way from there begins with coming in. The leaf's angle follows from the move under way,
// so nothing that cuts one short leaves the door open. Where nobody fits through, "outside" is nothing more.
// A seat on a swivel (room.swivels, from the room pack's "swivel") faces its place while someone sits
// on it and outward while nobody does.

const UP = new THREE.Vector3(0, 1, 0);
const smooth = (x) => x * x * (3 - 2 * x);
const yawTo = (a, b) => Math.atan2(b.x - a.x, b.z - a.z);
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

/** How the parts hang (a pose's "rest") on the way from one pose to the other. */
const restBetween = (a = {}, b = {}, s) =>
  Object.fromEntries(Object.keys({ ...a, ...b }).map((k) => [k, (a[k] ?? 0) * (1 - s) + (b[k] ?? 0) * s]));

/** limbs: the character's rig.walk, { legs: [left, right], arms: [left, right] } channels */
export function makeWalker({ character, group, room, gait: walking, limbs }) {
  const running = walking.run ? { ...walking, ...walking.run } : null;
  let gait = walking;     // or `running`, for a whole route
  let hurry = false;      // the route asked for is to be run, if it is long enough
  let careful = false;   // whether something is in hand
  const W = room.pack.walk;
  const join = gait.join;
  const swivels = room.swivels ?? {};
  const turned = new THREE.Quaternion();
  const scale = group.scale.x;
  const floor = (xz) => new THREE.Vector3(xz[0], W.floorY, xz[1]);
  let segs = [];
  let seg = null;
  let segT = 0;
  let phase = 0;          // gait phase, rad; one step per pi
  let at = null;          // { place, pose, perched? } where the character is placed, null while moving
  let pending = null;     // a goal that waits for a hop to land
  let planned = null;     // the goal that waits for all of what is under way (bedRoute): none of its moves is stopped for it
  let rock = 0, rocking = 0; // the body over the foot that carries it as it steps round, -1..1, and how fast it goes there
  let over = 0;           // the side it is to go to
  let stepped = false;    // the feet have been told where to be in this update
  let landT = Infinity;   // seconds since the last landing
  let onArrive = null;
  let goal = null;        // where the current route ends
  let trail = null;       // the corners of the walk under way, and those past either end of it: { points, before, after }
  let amp = 0;            // gait amplitude, eased toward each segment's
  let speed = 0, heading = null; // of the last walk step, m/s and unit vector
  let crossing = null;    // at the door: { stage, t: s into it, to: the goal outside on the way out, now, from } (doorway.js at())
  let ahead = 0;          // the head's turn toward where the way goes, rad
  const feet = gait.steps ? makeFeet() : null;
  let lowering = null;    // a hand still held over what it left, coming down as the walk goes on

  const yawOf = (q) => new THREE.Euler().setFromQuaternion(q, 'YXZ').y;
  const standing = (pose) => character.pack.poses[pose].kind === 'stand';
  const seated = (pose) => character.pack.poses[pose].kind === 'seat';
  const faceOf = (place) => THREE.MathUtils.degToRad(W.face?.[place] ?? 0);
  // where a pose at a place puts the group
  const restAt = (place, pose) => (standing(pose)
    ? standTransform(character, scale, floor(W.stand[place]), faceOf(place))
    : anchorTransform(character, scale, room.places[place], pose));
  // beside a place on foot, `back` m short of it (for what is held out in front) and `side` m to the right
  // of the way the place faces
  const besideAt = ({ place, back = 0, side = 0 }) => {
    const face = faceOf(place), [s, c] = [Math.sin(face), Math.cos(face)];
    return floor(W.stand[place]).add(new THREE.Vector3(-s * back - c * side, 0, -c * back + s * side));
  };
  const turnedTo = (to) => to.yaw ?? faceOf(to.place);
  // where a goal is once there: a shifted one or one with a way of its own to face is not where its place is
  const shifted = (to) => to.side !== undefined || to.yaw !== undefined;
  const same = (a, b) => a.place === b.place && a.pose === b.pose && Boolean(a.outside) === Boolean(b.outside) && Boolean(a.covered) === Boolean(b.covered)
    && (!(shifted(a) || shifted(b)) || (['back', 'side'].every((k) => (a[k] ?? 0) === (b[k] ?? 0)) && turnedTo(a) === turnedTo(b)));
  const viaOf = (place) => (W.via?.[place] ?? []).map(floor);
  const neighbours = (place) => (W.direct ?? []).filter((pair) => pair.includes(place)).map(([a, b]) => (a === place ? b : a));
  // the corners from beside one place to beside another
  function between(from, to) {
    const leaving = viaOf(from).reverse(), enter = viaOf(to), last = floor(W.stand[to]);
    // the same place in another pose (off the bed to stand beside it) is no walk through the hub
    if (from !== to && !neighbours(to).includes(from)) return [...leaving, floor(W.hub), ...enter, last];
    // between two places behind the same detour, it is not walked out and back
    while (leaving.length && enter.length && leaving.at(-1).distanceTo(enter[0]) < 0.05) { leaving.pop(); enter.shift(); }
    return [...leaving, ...enter, last];
  }
  // the seat of a swivel turned `angle` rad from the way its place faces
  function seatAt(place, pose, angle) {
    const t = restAt(place, pose);
    if (!angle) return t;
    const pivot = room.places[place].getWorldPosition(new THREE.Vector3());
    turned.setFromAxisAngle(UP, angle);
    t.position.sub(pivot).applyQuaternion(turned).add(pivot);
    t.quaternion.premultiply(turned);
    return t;
  }
  // not kept anywhere: a swivel's angle follows from where the character is and the move under way
  const chairAngle = (place) => {
    if (seg?.chair === place) return seg.angle;
    return at && !at.perched && at.place === place && seated(at.pose) ? 0 : swivels[place].out;
  };
  function setChairs() {
    for (const [place, S] of Object.entries(swivels)) {
      S.node.quaternion.setFromAxisAngle(UP, chairAngle(place) - S.drawn).multiply(S.rest);
      S.node.updateMatrixWorld(true);
    }
  }
  const here = () => ({ position: group.position.clone(), quaternion: group.quaternion.clone() });

  // a longer hop takes a little longer: hop.time covers up to HOP_REACH metres across, and the
  // time grows with the square root beyond it (a hop drawn out to its length floats)
  const HOP_REACH = 0.4;
  function hop(from, to, fromPose, toPose, extra = {}) {
    const across = Math.hypot(to.position.x - from.position.x, to.position.z - from.position.z);
    return { type: 'hop', from, to, fromPose, toPose, arc: gait.hop.height, dur: gait.hop.time * Math.sqrt(Math.max(1, across / HOP_REACH)) / (1 - CROUCH), ...extra };
  }
  // slowing from the current walking speed to a stop over `ease` seconds
  function stop() {
    return { type: 'stop', from: group.position.clone(), dir: heading.clone(), v0: speed, k0: amp, dur: gait.ease };
  }
  function turn(fromYaw, toYaw) {
    const d = Math.abs(wrap(toYaw - fromYaw));
    const by = wrap(toYaw - fromYaw), n = feet ? stepsFor(by, gait.steps.angle) : 0;
    return { type: 'turn', fromYaw, toYaw: fromYaw + by, n, dur: n ? n * gait.steps.time : 0.25 + d / gait.turnRate };
  }
  // `running`: under way already, so the start ramp is joined part of the way up; `short`: it stops
  // that far before the end, still moving, for `sit` to take over
  function walk(corners, { running = false, short = 0 } = {}) {
    // the short legs to and from a seat bend over all their length, or the walk would kink there
    const points = rounded(corners, CORNER, { first: running, last: short > 0 });
    const whole = points.slice(1).reduce((s, p, i) => s + p.distanceTo(points[i]), 0);
    const len = whole - short;
    const e = Math.min(gait.ease, len / gait.speed);
    const cut = (on) => (on ? e * RUNNING : 0);
    const t0 = cut(running), t1 = cut(short > 0);
    const done = rampOf(t0, e || 1) * gait.speed, rest = rampOf(t1, e || 1) * gait.speed;
    const full = len + done + rest;
    return { type: 'walk', points, bends: bendsOf(points), len, full, e, t0, t1, done, dur: full / gait.speed + e - t0 - t1 };
  }

  // far: the way off is taken out at the stand point; over: a hand has to be lifted off what is before the seat
  const handsAt = (place, turns) => {
    const far = Boolean(room.narrow?.has(place));
    return { far, over: turns || far || Boolean(room.high?.has(place)) };
  };

  // s of the slide between a seat and `to`: never faster across the floor than the hop from the same
  // seat to the point beside it
  function slideFor(S, seat, to, stand) {
    const reach = Math.hypot(stand.x - seat.x, stand.z - seat.z);
    const hopPeak = 1.5 * reach / (gait.hop.time * Math.sqrt(Math.max(1, reach / HOP_REACH)));
    return Math.max(join.slide * (S ? 1 : 1.2), 1.5 * Math.hypot(to.x - seat.x, to.z - seat.z) / hopPeak);
  }

  // Off a seat: the eyes lead, then the head and the back, the hands stay a moment; the swivel turns,
  // if it is one; and the character is down and walking before the move is over.
  function leave({ place, pose, seatPos, from, to, stand, walks }) {
    const S = !from && swivels[place];
    const start = from ?? restAt(place, pose), fromYaw = yawOf(start.quaternion);
    const out = yawTo(seatPos, stand);
    const by = wrap(out - fromYaw);
    // without a swivel less of the way round is turned in the air, and the walk turns the rest
    const exitYaw = S ? out : fromYaw + by * AIR;
    const turn = S ? 0.55 + Math.abs(S.out) / join.turnRate : 0;
    const slideAt = S ? join.lead + turn * 0.72 : 0.5;
    const slide = slideFor(S, start.position, to, stand) * (careful ? CAREFUL.slide : 1);
    return {
      type: 'leave', place, fromPose: pose, toPose: 'stand', chair: S ? place : undefined, angle: 0, S, start: from, fromYaw, exitYaw,
      by: S ? S.out : by, to: standTransform(character, scale, to, exitYaw), turn, slideAt, slide, walks,
      arc: S ? 0.03 : 0.13, dur: slideAt + slide, ...handsAt(place, Boolean(S)),
    };
  }
  // s of turning its back to a seat, and how much of that before it sits back: with something in hand, which
  // is on an arm's length, one after the other and slower
  const aboutFor = (by) => 0.35 + Math.abs(by) / (join.turnRate * (careful ? CAREFUL.turn : 1));
  const backAt = (about) => about * (careful ? CAREFUL.back : 0.6);
  // Onto a seat, `leave` backwards: still moving, it turns its back to the seat, sits back, and the
  // swivel brings it round, the head first, the hands at work before it is there.
  function sit({ place, pose, to, land, stand, heading, backYaw, seatYaw, v0, S, way }) {
    const dyaw = wrap(backYaw - heading);
    const about = aboutFor(dyaw);
    const slideAt = backAt(about);
    const slide = slideFor(S, (to ?? restAt(place, pose)).position, land, stand) * (careful ? CAREFUL.slide : 1);
    const turn = S ? 0.55 + Math.abs(S.out) / join.turnRate : 0;
    const chairAt = slideAt + slide - turn * 0.28;
    const settleAt = S ? chairAt + turn * 0.4 : slideAt + slide * 0.6;
    // long enough for what is done there to have the hands before the move lets go of them
    const dur = Math.max(about, S ? chairAt + turn : slideAt + slide, settleAt + HANDS_OVER);
    return {
      type: 'sit', place, fromPose: 'stand', toPose: pose, chair: S ? place : undefined, angle: S?.out ?? 0, S, end: to,
      from: standTransform(character, scale, land, backYaw), heading, dyaw, about, slideAt, slide, turn, chairAt, seatYaw, backYaw, v0, way,
      settleAt,
      by: S ? S.out : wrap(backYaw - seatYaw) / AIR, arc: S ? 0.03 : 0.13, dur, ...handsAt(place, Boolean(S)),
    };
  }

  // A perch: where the character sits on the way into a pose it cannot hop straight into (the
  // edge of a bed before lying down), facing `yaw` degrees.
  const perchPose = Object.keys(character.pack.poses).find((n) => character.pack.poses[n].kind === 'seat');
  // where a quilt is turned back it is sat on nearer the pillow, clear of the quilt
  const perchAt = (place) => {
    const at = new THREE.Vector3(...W.perch[place].at);
    return bedding && place === bedPlace ? at.addScaledVector(footWay(), -bedding.seat) : at;
  };
  function perchOf(place) {
    const P = W.perch?.[place];
    if (!P) return null;
    const o = new THREE.Object3D();
    o.position.copy(perchAt(place));
    o.rotation.y = THREE.MathUtils.degToRad(P.yaw);
    o.updateMatrixWorld(true);
    return { yaw: o.rotation.y, at: anchorTransform(character, scale, o, perchPose) };
  }
  const SETTLE = { soft: true, arc: 0.03 }; // lying down from the perch, or sitting up to it
  // sitting on a perch between hops: a new goal then starts from there, not from the floor
  const perched = (place) => () => { at = { place, pose: perchPose, perched: true }; };

  // the floor under a place's seat, or under its perch
  const seatFloor = (place, perch) => (perch
    ? perchAt(place).setY(W.floorY)
    : room.places[place].getWorldPosition(new THREE.Vector3()).setY(W.floorY));
  // near the seat, on the way to the point the room pack stands beside it, which is clear of furniture;
  // a deeper body comes down that much farther out
  const near = join && halfOf('z') + BEHIND;
  function landing(place, seat, stand) {
    const d = seat.distanceTo(stand);
    return d > near + CLOSE && !room.narrow?.has(place) ? seat.clone().lerp(stand, near / d) : stand;
  }
  // m from the middle of the trunk to the front ('z') or the side ('x') of it: the body mesh without what swings with a limb
  function halfOf(axis) {
    const body = character.root.getObjectByName(character.pack.names.body);
    let lo = Infinity, hi = -Infinity;
    for (const { geometry: g } of body.isMesh ? [body] : body.children.filter((o) => o.isMesh)) {
      const skin = g.attributes._skin, pos = g.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        if (skin && skin.getZ(i) >= 128) continue;
        const v = axis === 'x' ? pos.getX(i) : pos.getZ(i);
        lo = Math.min(lo, v); hi = Math.max(hi, v);
      }
    }
    return (hi - lo) / 2 * scale;
  }

  const doorway = makeDoorway({ door: room.door, walking, width: 2 * halfOf('x'), floor, walk, turn });
  // the bed whose quilt it is, and which way it lies seen from beside it
  const bedPlace = Object.keys(W.perch ?? {})[0], bedYaw = bedPlace && THREE.MathUtils.degToRad(W.perch[bedPlace].yaw + 180);
  const footSide = () => {
    const q = room.places[bedPlace].getWorldQuaternion(new THREE.Quaternion()), foot = new THREE.Vector3(0, 0, 1).applyQuaternion(q);
    return Math.sign(foot.x * Math.cos(bedYaw) - foot.z * Math.sin(bedYaw));
  };
  const bedding = bedPlace && join ? makeBedding({ quilt: room.quilt, walking, foot: footSide(), character }) : null;
  // on foot beside the bed: `toFoot` m nearer its foot than the room pack's stand, as far from it as the quilt needs
  const footWay = () => new THREE.Vector3(0, 0, 1).applyQuaternion(room.places[bedPlace].getWorldQuaternion(new THREE.Quaternion())).setY(0).normalize();
  const byBed = (toFoot) => {
    const v = footWay().multiplyScalar(toFoot).addScaledVector(new THREE.Vector3(Math.sin(bedYaw), 0, Math.cos(bedYaw)), -(bedding?.back ?? 0)), f = faceOf(bedPlace);
    return { place: bedPlace, pose: 'stand', yaw: bedYaw, back: -(v.x * Math.sin(f) + v.z * Math.cos(f)), side: -v.x * Math.cos(f) + v.z * Math.sin(f) };
  };
  const beside = bedPlace && byBed(0), backTo = beside && { ...beside, yaw: bedYaw + Math.PI };
  const byFoot = () => byBed(bedding.step);
  let bedOpen = false;    // its quilt is pushed together at the foot
  const goalOf = (to) => {
    const go = to.outside && !doorway?.before(W.stand[to.place]) ? { ...to, outside: false } : to;
    return go.covered && !(bedding && go.place === bedPlace) ? { ...go, covered: false } : go;
  };
  const lastly = (segs, onEnd) => { const end = segs.at(-1), was = end.onEnd; end.last = true; end.onEnd = () => { was?.(); onEnd?.(); }; return segs; };

  /** The way to a goal in the bed, or from it: a part of it at a time, with the goal waiting. */
  function bedRoute(to) {
    const atBed = at?.place === bedPlace, by = bedding && (to.covered ? beside : byFoot()), standsBy = atBed && standing(at.pose) && same(at, by);
    const later = (segs, onEnd) => { pending = planned = to; return lastly(segs, onEnd); };
    gait = walking;
    if (at?.covered) return later([bedding.wait('push')], () => { at = { place: bedPlace, pose: at.pose }; bedOpen = true; });
    if (to.covered && bedOpen) {
      if (atBed && !at.perched && same(at, { ...to, covered: false })) return [{ ...bedding.wait('cover'), onEnd: () => { at = to; bedOpen = false; setPoseParts(character, to.pose); } }];
      return later(plan({ ...to, covered: false }));
    }
    if (standsBy && to.covered) {
      const round = turn(bedYaw, bedYaw + bedding.foot * (Math.PI - 0.01));
      return later([bedding.wait('fold', { last: false }), { ...round, bed: 'tuck' }], () => { bedOpen = true; at = backTo; });
    }
    if (standsBy) return later([bedding.wait('make')], () => { bedOpen = false; at = beside; });
    return later(plan(by));
  }
  const inside = ({ place, pose }) => ({ place, pose });
  const doorAt = () => W.stand[(crossing?.to ?? at).place][1];

  /** The way to a goal; from outside it is the way in first, with the goal waiting. `left`: 'open' with the door open still, 'near' right behind it. */
  function route(to, left = null) {
    if (!at?.outside) return bedding && (to.covered || at?.covered || bedOpen) ? bedRoute(to) : plan(to);
    pending = to;
    gait = walking;
    const home = inside(at), segs = doorway.in(doorAt(), left, to.laden);
    segs.at(-1).onEnd = () => { at = home; };
    return segs;
  }

  /** Builds the segments from where the character is to a place. */
  function plan(to) {
    const out = [];
    const stand = character.pack.poses.stand ? 'stand' : null;
    let pos, yaw, joined = false, off = null;
    if (at?.perched && at.place === to.place && !standing(to.pose)) {
      // on the edge already: lie down
      const p = perchOf(at.place);
      return [hop(p.at, restAt(to.place, to.pose), perchPose, to.pose,
        { ...SETTLE, dur: gait.hop.settle, onEnd: () => { at = to; } })];
    }
    if (at && standing(at.pose)) {
      pos = group.position.clone().setY(W.floorY);
      yaw = yawOf(group.quaternion);
    } else if (at) {
      let from = at.perched ? perchOf(at.place).at : restAt(at.place, at.pose);
      let fromPose = at.pose;
      const perch = (at.perched || character.pack.poses[at.pose].kind !== 'seat') && perchOf(at.place);
      if (perch && !at.perched) {
        out.push(hop(from, perch.at, at.pose, perchPose, { ...SETTLE, dur: gait.hop.settle, onEnd: perched(at.place) }));
        from = perch.at; fromPose = perchPose;
      }
      // clear of the quilt pushed together at the foot
      const wide = bedOpen && at.place === bedPlace, first = wide ? besideAt(beside) : floor(W.stand[at.place]);
      const away = perch ? perch.yaw : yawTo(first, floor(W.hub));
      if (join && seated(fromPose)) {
        const seatPos = seatFloor(at.place, Boolean(perch));
        pos = wide ? first : landing(at.place, seatPos, first);
        joined = true;
        off = { place: at.place, pose: fromPose, seatPos, from: perch ? from : null, to: pos, stand: first };
      } else {
        out.push(hop(from, standTransform(character, scale, first, away), fromPose, stand,
          swivels[at.place] && !at.perched && seated(at.pose) ? { chair: at.place, angle: 0, a0: 0, a1: swivels[at.place].out } : {}));
        pos = first;
      }
      yaw = away;
    } else {
      pos = group.position.clone().setY(W.floorY);
      yaw = yawOf(group.quaternion);
    }
    // into the bed with its quilt pushed together, from clear of that
    const here = bedOpen && to.place === bedPlace && !standing(to.pose), last = !here ? besideAt(to) : at === backTo ? pos : besideAt(beside);
    const perch = !standing(to.pose) && !seated(to.pose) && perchOf(to.place);
    // where `sit` comes down to before it sits, and what it sits on
    const sits = join && !standing(to.pose) && (seated(to.pose) || perch);
    const seatXZ = sits ? seatFloor(to.place, Boolean(perch)) : null;
    const land = sits && !here ? landing(to.place, seatXZ, last) : last;
    const via = joined ? [bedOpen && at.place === bedPlace ? pos : floor(W.stand[at.place])] : [];
    const past = (place) => [...viaOf(place).reverse(), floor(W.hub)];
    const { way, other } = !at && trail
      ? backOnto(pos, trail, [[floor(W.hub), ...viaOf(to.place), last], ...neighbours(to.place).map((p) => [floor(W.stand[p]), ...between(p, to.place)])])
      : { way: at ? [...via, ...between(at.place, to.place)] : [floor(W.hub), ...viaOf(to.place), last], other: at ? past(at.place) : [] };
    if (to.back || to.side || here) way[way.length - 1] = last;
    if (to.way && at) way.splice(0, way.length, ...via, ...to.way.map(floor), last);
    trail = { points: [pos, ...way], before: other, after: past(to.place) };
    const pts = [pos, ...way, ...(sits ? [land] : [])]
      .filter((p, i, a) => i === 0 || p.distanceTo(a[i - 1]) > 0.05);
    const long = pts.slice(1).reduce((s, p, i) => s + p.distanceTo(pts[i]), 0);
    gait = hurry && running && !to.outside && long >= running.min ? running : walking;
    if (joined) {
      out.push(leave({ ...off, walks: pts.length > 1 }));
      yaw = out.at(-1).exitYaw;
    }
    let how = null;
    if (sits) {
      const S = !perch && swivels[to.place];
      const seatYaw = perch ? perch.yaw : yawOf(restAt(to.place, to.pose).quaternion);
      const outYaw = yawTo(seatXZ, last);
      const backYaw = S ? outYaw : seatYaw + wrap(outYaw - seatYaw) * AIR;
      how = { place: to.place, pose: perch ? perchPose : to.pose, to: perch ? perch.at : null, land, stand: last, seatYaw, backYaw, S, v0: 0, heading: yaw };
    }
    if (pts.length > 1) {
      if (!joined) out.push(turn(yaw, yawTo(pts[0], pts[1])));
      let short = 0;
      if (sits) {
        const end = yawTo(pts[pts.length - 2], pts[pts.length - 1]);
        how.v0 = smooth(RUNNING) * gait.speed;
        // the way covered while slowing from that to a stop, as `sit` begins
        short = how.v0 * backAt(aboutFor(wrap(how.backYaw - end))) / 2;
        // a way shorter than that is walked all the same, and the rest of it taken slower
        const most = long * 0.7;
        if (short > most) { how.v0 *= most / short; short = most; }
      }
      const w = walk(pts, { running: joined, short });
      out.push(w);
      if (sits) how.way = w;
      // its first two points may be one
      if (joined) out.at(-2).onward = along(w.points, 0.01).dir;
      yaw = yawTo(pts[pts.length - 2], pts[pts.length - 1]);
      if (sits) how.heading = yaw;
    }
    const landed = { onEnd: () => { at = to; } };
    if (standing(to.pose)) {
      if (!to.outside) return [...out, { ...turn(yaw, turnedTo(to)), ...landed }];
      const leaving = doorway.out(last.z);
      leaving.at(-1).onEnd = landed.onEnd;
      return [...out, { ...turn(yaw, Math.PI), onEnd: () => { at = inside(to); crossing = { to }; } }, ...leaving];
    }
    const target = restAt(to.place, to.pose);
    if (sits) {
      const move = sit(how);
      if (!perch) return [...out, { ...move, final: true, ...landed }];
      return [...out, { ...move, onEnd: perched(to.place) }, hop(perch.at, target, perchPose, to.pose, { ...SETTLE, dur: gait.hop.settle, ...landed })];
    }
    if (perch) {
      // back onto the edge, then lie down
      out.push(turn(yaw, perch.yaw));
      out.push(hop(standTransform(character, scale, last, perch.yaw), perch.at, stand, perchPose, { onEnd: perched(to.place) }));
      out.push(hop(perch.at, target, perchPose, to.pose, { ...SETTLE, dur: gait.hop.settle, ...landed }));
      return out;
    }
    // face the way the pose faces, then hop on
    const seatYaw = yawOf(target.quaternion);
    const facing = character.pack.poses[to.pose].kind === 'lie' ? yawTo(last, target.position) : seatYaw;
    out.push(turn(yaw, facing));
    out.push(hop(standTransform(character, scale, last, facing), target, stand, to.pose,
      { ...landed, ...(seated(to.pose) && swivels[to.place] ? { chair: to.place, angle: swivels[to.place].out, a0: swivels[to.place].out, a1: 0 } : {}) }));
    return out;
  }

  function startSeg() {
    seg = segs.shift() ?? null;
    segT = 0;
    if (!seg?.stage) crossing = null;
    if (!seg) {
      const cb = onArrive;
      onArrive = null;
      cb?.();
      return;
    }
    ahead = 0;
    if (seg.stage && seg.stage !== crossing?.stage) crossing = { stage: seg.stage, t: 0, to: crossing?.to ?? null, now: crossing?.now ?? SHUT, from: crossing?.now ?? SHUT };
    if (seg.put) {
      group.position.copy(standTransform(character, scale, seg.put.at.clone(), seg.put.yaw).position);
      group.quaternion.setFromAxisAngle(UP, seg.put.yaw);
      setPoseParts(character, 'stand');
      amp = 0;
      feet?.reset();
    }
    if (seg.type === 'hop' || seg.type === 'leave' || seg.type === 'sit') {
      if (at) at = null;
      setPoseParts(character, seg.fromPose, bedOpen);
    }
    if (seg.type === 'walk' && !seg.stage) at = null;
    if (seg.type === 'turn' || seg.type === 'walk') setPoseParts(character, 'stand');
    if (seg.bed) setPoseParts(character, at.pose, true);
  }

  setChairs();
  // how far down in the bed it is, by the height of its way there
  const lying = () => {
    if (at) return standing(at.pose) || at.perched ? 0 : 1;
    if (seg?.type !== 'hop' || !seg.soft) return 0;
    const u = smooth(Math.min(1, segT / seg.dur));
    return seated(seg.fromPose) ? u : 1 - u;
  };
  const palms = [new THREE.Vector3(), new THREE.Vector3()];
  const setQuilt = (dt = 0) => {
    if (!bedding) return;
    if (!seg?.bed && !bedOpen) { room.quilt.set(null); return; }
    ['L', 'R'].forEach((side, i) => character.anchors[`Hand_${side}`].getWorldPosition(palms[i]));
    room.quilt.set({ stage: seg?.bed ?? null, t: segT, dt, hands: palms, lying: seg?.bed ? Number(!standing(at.pose)) : lying() });
  };
  const setDoor = () => { if (doorway) room.door.set(crossing?.now?.angle ?? 0); };

  return {
    /** Places the character at once (first load, or a test asking for rest). */
    place(asked) {
      const to = goalOf(asked);
      segs = []; seg = null; pending = null; onArrive = null; trail = null; crossing = null; bedOpen = false;
      const t = shifted(to) && standing(to.pose) ? standTransform(character, scale, besideAt(to), turnedTo(to)) : restAt(to.place, to.pose);
      group.position.copy(t.position);
      group.quaternion.copy(t.quaternion);
      setPoseParts(character, to.pose);
      at = to;
      goal = to;
      landT = Infinity;
      amp = 0; speed = 0;
      lowering = null;
      feet?.reset();
      bedding?.reset();
      rock = 0; rocking = 0; over = 0;
      setChairs();
      setDoor();
      setQuilt();
    },
    /** Walks to a place, or runs with `run` where the pack has one and the way is long enough; `held`: something is in hand; `to.back` and `to.side`: m to stand short of a place to be stood at and to the right of it, `to.way`: [[x, z], ...] the corners to go round, in place of the pack's own, `to.laden`: something large is held in front, `to.yaw`: rad to face there instead of the place's way; `to.outside`: on out through the door there; `arrived` runs on landing there. */
    goTo(asked, arrived, { run = false, held = false } = {}) {
      const to = goalOf(asked);
      hurry = run;
      careful = held;
      goal = to;
      onArrive = arrived;
      if (at && same(at, to) && !seg) { onArrive = null; arrived?.(); return; }
      if (seg?.stage) {
        // out all the same, or not at all while the hand is only at the door
        if (crossing.to && same(crossing.to, to)) { pending = null; return; }
        pending = to;
        if (seg.stage === 'reach') {
          const here = at;
          segs = doorway.back();
          segs.at(-1).onEnd = () => { at = here; };
          crossing.to = null;
          startSeg();
        } else if (seg.stage === 'grab') {
          at = crossing.to;
          segs = route(to, 'open');
          crossing.to = null;
          startSeg();
        }
        return;
      }
      if (MOVES.includes(seg?.type) || seg?.type === 'stop' || seg?.bed) { pending = to; return; }
      if (seg?.type === 'walk' && speed > 0.02) {
        pending = to;
        segs = [];
        seg = stop();
        segT = 0;
        return;
      }
      pending = null;
      segs = route(to);
      startSeg();
      setChairs();
      setQuilt();
    },
    get moving() { return Boolean(seg) || Boolean(pending); },
    /**
     * What the hands may do on the way: 'work' stay at what they were doing, 'settle' begin what is
     * done where the way ends, 'free' neither.
     */
    get hands() {
      if (seg?.type === 'leave' && segT < HANDS_STAY) return 'work';
      if (seg?.type === 'sit' && seg.final && !pending && segT >= seg.settleAt) return 'settle';
      return 'free';
    },
    /** The kind of the current segment: hop, leave, sit, turn, walk, stop, or null when placed. */
    get segment() { return seg?.type ?? null; },
    get running() { return Boolean(seg) && gait === running; },
    get at() { return at?.place ?? null; },
    /** On the other side of the door, shut. */
    get outside() { return Boolean(at?.outside) && !seg; },
    /** Whether a goal at this place with "outside" goes through a door. */
    goesOut: (place) => Boolean(doorway?.before(W.stand[place])),
    /** What is done at the door now (doorway.js), or null. */
    get stage() { return crossing?.stage ?? null; },
    /** What is done with the quilt now (bedding.js), or null. */
    get bedding() { return seg?.bed ?? null; },
    /** Ends the route at once, landed at its goal. */
    finish() {
      if (!seg && !pending) return;
      const cb = onArrive;
      this.place(goal);
      cb?.();
    },
    /** Advances by dt; writes the group's transform and returns gait channels. */
    update(dt) {
      const ch = {};
      landT += dt;
      let k = 0;              // the gait amplitude this segment asks for
      if (seg) {
        if (seg.stage) crossing.t += dt;
        segT += dt * (seg.type === 'walk' ? paceAt(seg, seg.travelled ?? 0) : 1) * (seg.rate ?? 1);
        const u = Math.min(1, segT / seg.dur);
        if (seg.type === 'leave') {
          moveOff(seg, ch);
          k = seg.walks ? smooth(RUNNING) * ramp(segT, seg.slideAt + seg.slide * 0.75, seg.slide * 0.25) : 0;
        } else if (seg.type === 'sit') {
          k = moveOn(seg, ch, dt);
        } else if (seg.type === 'hop') {
          // a crouch first, then the jump: the group leaves once the crouch is half done
          const lead = seg.soft ? 0 : CROUCH;
          const s = smooth(Math.max(0, (u - lead) / (1 - lead)));
          group.position.lerpVectors(seg.from.position, seg.to.position, s);
          // weight: a drop speeds up as it falls, a climb slows as it tops out
          const y0 = seg.from.position.y, dy = seg.to.position.y - y0;
          const f = seg.soft ? s : dy < 0 ? s * s : 1 - (1 - s) ** 1.6;
          group.position.y = y0 + dy * f + Math.sin(Math.PI * s) * seg.arc;
          group.quaternion.slerpQuaternions(seg.from.quaternion, seg.to.quaternion, s);
          if (seg.chair) seg.angle = seg.a0 + (seg.a1 - seg.a0) * s;
          const a = character.pack.poses[seg.fromPose].legPitch, b = character.pack.poses[seg.toPose].legPitch;
          character.poseState.legPitch = a + (b - a) * s;
          character.poseState.rest = restBetween(character.pack.poses[seg.fromPose].rest, character.pack.poses[seg.toPose].rest, s);
          // crouch before leaving the ground
          if (!seg.soft) ch['body.y'] = -gait.hop.sink * Math.sin(Math.PI * Math.min(1, u / (2 * CROUCH))) ** 2;
        } else if (seg.type === 'turn') {
          const yawAt = (x) => seg.fromYaw + (seg.toYaw - seg.fromYaw) * smooth(Math.min(1, x));
          group.quaternion.setFromAxisAngle(UP, yawAt(u));
          if (seg.n) {
            if (!seg.stepping) { seg.stepping = true; feet.begin(seg.n, seg.toYaw - seg.fromYaw, yawAt, walkedUp()); }
            stepRound(feet.at(u, yawAt(u), dt), ch);
          } else {
            phase += dt * gait.stepRate * Math.PI * 0.6 * Math.sin(Math.PI * u);
            k = 0.5 * Math.sin(Math.PI * u);
          }
        } else if (seg.type === 'wait') {
          k = 0;
          const by = seg.bed && bedding.along(seg.bed, segT);
          if (by) {
            seg.way ??= { from: besideAt(beside), foot: footWay() };
            const p = seg.way.from.clone().addScaledVector(seg.way.foot, by.at);
            group.position.set(p.x, group.position.y, p.z);
            phase += dt * gait.stepRate * Math.PI * 1.1 * by.go;
            limbs.legs.forEach((l, i) => { ch[`${l.split('.')[0]}.up`] = (gait.lift ?? gait.steps?.lift ?? 0.03) * Math.max(0, Math.sin(phase + i * Math.PI)) * by.go; });
            ch['body.roll'] = gait.roll * 0.6 * Math.sin(phase) * by.go;
          }
        } else if (seg.type === 'stop') {
          const e = seg.dur, t = Math.min(segT, e);
          const d = seg.v0 * (t - rampOf(t, e));
          const before = seg.travelled ?? 0;
          seg.travelled = d;
          phase += ((d - before) / (gait.speed / gait.stepRate)) * Math.PI;
          const p = seg.from.clone().addScaledVector(seg.dir, d);
          group.position.set(p.x, standTransform(character, scale, p.setY(W.floorY), 0).position.y, p.z);
          k = seg.k0 * (1 - smooth(u));
        } else {
          k = walkOn(dt, ch);
        }
        if (u >= 1) {
          const done = seg;
          if (MOVES.includes(done.type)) {
            setPoseParts(character, done.toPose, bedOpen);
            // `sit` is down before it is over, and has settled by then
            if (!done.soft && done.type !== 'sit') landT = 0;
          }
          const over = segT - done.dur;
          done.onEnd?.();
          if (done.type !== 'walk') speed = 0;
          if (((MOVES.includes(done.type) && pending !== planned) || done.type === 'stop' || done.last) && pending) {
            const next = pending;
            pending = null;
            segs = at && same(at, next) ? [] : route(next, 'near');
          } else if (done.outside && pending) {
            at = crossing.to;
            segs = route(pending, 'open');
            crossing.to = null;
          }
          startSeg();
          // one move with the next: the rest of the step goes into it, or the speed dips for a frame
          if (over > 0 && done.type === 'leave' && seg?.type === 'walk') { segT = over; k = walkOn(over, ch); }
          if (over > 0 && done.type === 'walk' && seg?.type === 'sit') { segT = over; k = moveOn(seg, ch, over); }
        }
      }
      if (feet && !stepped) { const left = feet.ease(dt, yawOf(group.quaternion)); over = 0; if (left) stepRound(left, ch); }
      const own = stepped;    // the feet go where the turn puts them, not up with the walk as it fades
      stepped = false;
      if (feet) rockOver(dt, ch);
      // the gait fades in and out instead of switching with the segment
      amp += (k - amp) * (1 - Math.exp(-dt / 0.15));
      if (amp > 1e-3) {
        for (const [c, v] of Object.entries(gaitChannels(phase, amp))) if (!own || !c.endsWith('.up')) ch[c] = (ch[c] ?? 0) + v;
      }
      // `leave` has set the arm itself in its last step
      if (lowering?.fresh) lowering.fresh = false;
      else if (lowering) {
        lowering.t += dt;
        const side = overSide(lowering.by), held = 1 - ramp(lowering.t, 0, LOWER);
        if (side >= 0) {
          const lift = limbs.arms[side];
          ch[lift] = (ch[lift] ?? 0) + OVER.lift * held;
          ch[lift.replace('.lift', '.out')] = OVER.out * held;
        }
        if (lowering.t >= LOWER) lowering = null;
      }
      setChairs();
      if (crossing && seg?.stage) {
        crossing.now = doorway.at(crossing.stage, crossing.t, group.position.z, crossing.now, crossing.from);
        doorway.pose(crossing.now, ch, limbs.arms);
      }
      if (seg?.bed) bedding.pose(seg.bed, segT, ch, limbs.arms, limbs.legs, character.pack.poses[at.pose].legPitch);
      else if (at?.covered) bedding?.sleep(ch, limbs.arms);
      if (bedding && (bedOpen || at?.covered || seg?.bed)) bedding.aside(dt, ch, limbs.arms, seg?.bed ? Number(!standing(at.pose)) : lying());
      const by = bedOpen && W.stand[bedPlace], moving = seg && !seg.bed && (seg.type === 'leave' ? segT > seg.dur * 0.1 : seg.type !== 'sit' && seg.type !== 'hop');
      bedding?.past(dt, ch, limbs.arms, by && moving && Math.hypot(group.position.x - by[0], group.position.z - by[1]) < PAST);
      // a move sets the legs anew every frame, at rest nothing does
      bedding?.rise(seg?.bed, dt, ch, (!seg && at ? character.pack.poses[at.pose] : character.poseState).legPitch);
      setDoor();
      setQuilt(dt);
      // settle after landing: sink and come back up, softly
      if (join && landT < 0.7) ch['spine.pitch'] = (ch['spine.pitch'] ?? 0) + join.lean * 0.8 * Math.sin(Math.PI * landT / 0.7) ** 2;
      if (landT < 0.8) ch['body.y'] = (ch['body.y'] ?? 0) - gait.hop.sink * Math.sin(Math.PI * landT / 0.8) ** 2;
      return ch;
    },
  };

  // along the way for this step of dt: the gait amplitude it asks for
  // slower round a bend that is too tight for the speed, eased in and out along the way
  function paceAt(s, d) {
    let pace = 1;
    for (const b of s.bends) {
      const fit = Math.min(1, Math.sqrt(SIDEWAYS * b.r) / gait.speed);
      const off = Math.max(0, b.from - d, d - b.to) / BRAKE;
      pace = Math.min(pace, fit + (1 - fit) * smooth(Math.min(1, off)));
    }
    return Math.max(0.2, pace);
  }

  function walkOn(dt, ch) {
    // eased start and stop: speed ramps over `ease` seconds at each end
    const e = seg.e, T = seg.dur + seg.t0 + seg.t1, t = segT + seg.t0;
    const v = (x) => (x < e ? smooth(x / e) : x > T - e ? smooth(Math.max(0, (T - x) / e)) : 1);
    const d = Math.max(0, Math.min(seg.len, distanceAt(t, T, e) * seg.full - seg.done));
    const before = seg.travelled ?? 0;
    seg.travelled = d;
    phase += (seg.backward ? -1 : 1) * ((d - before) / (gait.speed / gait.stepRate)) * Math.PI;
    const { p, dir } = along(seg.points, d);
    speed = dt > 0 ? (d - before) / dt : 0;
    heading = dir ?? heading;
    group.position.set(p.x, group.position.y, p.z);
    group.position.y = standTransform(character, scale, p, 0).position.y;
    if (dir && !seg.backward) {
      const target = Math.atan2(dir.x, dir.z);
      const cur = yawOf(group.quaternion);
      group.quaternion.setFromAxisAngle(UP, cur + wrap(target - cur) * Math.min(1, dt * gait.turnRate * 2 * (careful ? ramp(segT, 0, CAREFUL.round) : 1)));
      if (join) {
        const next = along(seg.points, d + AHEAD).dir ?? dir;
        const left = clampTo(wrap(Math.atan2(next.x, next.z) - yawOf(group.quaternion)), join.headTurn);
        ahead += (left - ahead) * (1 - Math.exp(-dt / 0.25));
        ch['head.yaw'] = ahead; ch['gaze.x'] = clampTo(ahead * 1.5, 1);
      }
    }
    return v(t) * (seg.backward ? BACKWARD : 1);
  }

  // the arm left behind by a turn of `by` rad, to the left or right; -1 when it hardly turns
  function overSide(by) {
    return Math.abs(by) > 0.5 ? (by > 0 ? 1 : 0) : -1;
  }

  function moveOff(q, ch) {
    const near = (a, d) => ramp(segT, a, d);
    const round = near(join.lead, q.turn || 1);
    if (q.S) q.angle = q.S.out * round;
    const seat = q.S ? seatAt(q.place, q.fromPose, q.angle) : q.start ?? restAt(q.place, q.fromPose);
    const w = Math.min(1, Math.max(0, (segT - q.slideAt) / q.slide)), s = smooth(w);
    group.position.lerpVectors(seat.position, q.to.position, s);
    // still moving on landing, the way and at the speed the walk goes on with
    if (q.onward) group.position.addScaledVector(q.onward, (w * w * w - w * w) * smooth(RUNNING) * gait.speed * q.slide);
    group.position.y = seat.position.y + (q.to.position.y - seat.position.y) * w ** 2.2 + Math.sin(Math.PI * s) * q.arc;
    // on a swivel the body goes round with it, and finds the way out as it slides off
    const yaw = q.S
      ? q.fromYaw + q.angle + wrap(q.exitYaw - q.fromYaw - q.S.out) * s
      : q.fromYaw + wrap(q.exitYaw - q.fromYaw) * smooth(Math.min(1, w * 1.15));
    group.quaternion.setFromAxisAngle(UP, yaw);
    legs(q.fromPose, q.toPose, smooth(Math.min(1, w * 1.2)));
    const left = wrap(q.exitYaw - yaw), done = 1 - near(q.slideAt + q.slide * 0.6, q.slide * 0.4);
    ch['gaze.x'] = clampTo(left * 1.5, 1) * near(0, join.lead * 0.6) * done;
    ch['head.yaw'] = clampTo(left, join.headTurn) * near(join.lead * 0.3, join.lead * 1.25) * done;
    ch['spine.yaw'] = clampTo(left * 0.6, join.headTurn * 0.85) * near(join.lead * 0.7, join.lead * 1.7) * done;
    const off = 1 - near(q.slideAt + q.slide * 0.45, q.slide * 0.55);
    // beside furniture that does not turn away, the hand comes down only once the walk has taken it on
    // landing out at the stand point, it has left the table behind in the air
    const held = q.S ? near(0.5, 0.8) * off : near(0.1, q.slideAt) * (q.far ? nearness(seat) : 1);
    push(q.over ? overSide(q.by) : -1, near(q.slideAt - 0.3, 0.45) * off, held, ch);
    if (q.over && !q.S && !q.far && segT >= q.dur) lowering = { by: q.by, t: 0, fresh: true };
  }

  function moveOn(q, ch, dt) {
    const near = (a, d) => ramp(segT, a, d);
    const t = Math.min(segT, q.slideAt);
    // the rest of the way, which may still be bending, slowing as it turns its back to the seat
    const floorAt = q.from.position.clone();
    if (q.way) {
      const { p } = along(q.way.points, q.way.len + q.v0 * (t - t * t / (2 * q.slideAt)));
      floorAt.x = p.x; floorAt.z = p.z;
    }
    if (q.S) q.angle = q.S.out * (1 - near(q.chairAt, q.turn));
    const seat = q.S ? seatAt(q.place, q.toPose, q.angle) : q.end ?? restAt(q.place, q.toPose);
    const w = Math.min(1, Math.max(0, (segT - q.slideAt) / q.slide)), s = smooth(w);
    group.position.lerpVectors(floorAt, seat.position, s);
    // off the floor gently: `leave` played backwards would spring up
    group.position.y = seat.position.y + (q.from.position.y - seat.position.y) * (1 - s) ** 1.6 + Math.sin(Math.PI * s) * q.arc;
    const round = near(0, q.about);
    // from where the body faces as the walk leaves off, which lags the way on a bend; the same way round
    q.yaw0 ??= yawOf(group.quaternion);
    const back = q.yaw0 + (q.dyaw + wrap(q.heading - q.yaw0)) * round;
    const yaw = back + wrap(yawOf(seat.quaternion) - q.backYaw) * s;
    group.quaternion.setFromAxisAngle(UP, yaw);
    legs(q.fromPose, q.toPose, smooth(Math.max(0, (w - 1 / 6) * 1.2)));
    const going = q.v0 > 0 ? smooth(RUNNING) * (1 - near(0, q.slideAt)) : 0;
    if (feet && w < 1) {
      const by = q.dyaw + wrap(q.heading - q.yaw0);
      q.steps ??= Math.min(stepsFor(by, gait.steps.angle), Math.max(2, Math.floor(q.about / QUICK)));
      if (q.steps && !q.stepping) { q.stepping = true; feet.begin(q.steps, by, (x) => q.yaw0 + by * smooth(Math.min(1, x)), walkedUp()); }
      if (q.stepping) {
        const onFloor = 1 - ramp(w, 0, 0.35);
        stepRound(feet.at(segT / q.about, back, dt).map((f) => ({ turn: f.turn * onFloor, up: f.up * onFloor })), ch);
      }
    } else feet?.reset();
    if (!q.stepping) phase += dt * gait.stepRate * Math.PI * 0.6 * Math.sin(Math.PI * round);
    // the head stays on the seat as the body turns from it, then goes ahead of it to the way it sits
    const behind = clampTo(-q.dyaw * round, join.headTurn) * (1 - s);
    const front = clampTo(wrap(q.seatYaw - yaw), join.headTurn) * s;
    const head = behind + front;
    ch['head.yaw'] = head;
    ch['gaze.x'] = clampTo(head * 1.5, 1);
    ch['spine.yaw'] = clampTo(head * 0.6, join.headTurn * 0.85);
    const lean = near(q.slideAt - 0.2, 0.45) * (1 - near(q.slideAt + q.slide * 0.55, q.slide * 0.45));
    const held = near(0.1, q.slideAt) * (q.far ? nearness(seat) : 1) * (1 - near(q.settleAt + 0.3, q.dur - q.settleAt - 0.3));
    // a swivel sweeps both arms round to the desk, so both come to it from above
    push(q.over ? overSide(q.by) : -1, lean, held, ch, Boolean(q.S));
    // it sinks as it is down, while the swivel still turns
    if (w >= 1 && !q.down) { q.down = true; landT = 0; }
    return Math.max(going, q.stepping ? 0 : 0.5 * Math.sin(Math.PI * round) * (1 - s));
  }

  /** 1 by the seat, 0 well away from it, across the floor. */
  function nearness(seat) {
    return 1 - ramp(Math.hypot(group.position.x - seat.position.x, group.position.z - seat.position.z), BY_SEAT, BY_SEAT);
  }

  function legs(fromPose, toPose, s) {
    const a = character.pack.poses[fromPose], b = character.pack.poses[toPose];
    character.poseState.legPitch = a.legPitch + (b.legPitch - a.legPitch) * s;
    character.poseState.rest = restBetween(a.rest, b.rest, s);
  }

  // Leaning into the move as the arms push off; the hand on the side left behind by the turn (the
  // desk's) stays over the top until the body is clear of it. `over`: that arm (overSide), -1 for none.
  function push(over, lean, held, ch, both = false) {
    ch['spine.pitch'] = join.lean * lean;
    limbs.arms.forEach((lift, i) => {
      const out = lift.replace('.lift', '.out');
      if (i !== over && !(both && over >= 0)) ch[out] = 0.3 * lean;
      else { ch[lift] = OVER.lift * held; ch[out] = OVER.out * held; }
    });
  }

  function stepRound(two, ch) {
    stepped = true;
    two.forEach((f, i) => {
      const leg = limbs.legs[i].split('.')[0];
      ch[`${leg}.turn`] = f.turn;
      ch[`${leg}.up`] = gait.steps.lift * f.up;
    });
    over = two[0].up - two[1].up;
  }

  // how high the walk has each foot, as a share of a step's height
  function walkedUp() {
    const up = gaitChannels(phase, amp);
    return limbs.legs.map((l) => (gait.steps.lift ? up[`${l.split('.')[0]}.up`] / gait.steps.lift : 0));
  }

  // the body leans over the foot that carries it: after it, as a weight does, so quick steps rock it less
  function rockOver(dt, ch) {
    for (let left = dt; left > 1e-9; left -= 1 / 120) {
      const h = Math.min(left, 1 / 120);
      rocking += (ROCK * ROCK * (over - rock) - 2 * ROCK * rocking) * h;
      rock += rocking * h;
    }
    const add = (c, v) => { ch[c] = (ch[c] ?? 0) + v; };
    add('body.roll', gait.roll * rock);
    add('body.y', gait.bounce * rock * rock);
    limbs.arms.forEach((lift, i) => add(lift, gait.armSwing * 0.35 * (i ? rock : -rock)));
  }

  function gaitChannels(ph, k) {
    const s = Math.sin(ph), c = Math.cos(ph);
    return {
      // each leg forward as the arm on its side goes back
      [limbs.legs[0]]: gait.legSwing * s * k,
      [limbs.legs[1]]: -gait.legSwing * s * k,
      // the leg on its way forward is off the floor
      [`${limbs.legs[0].split('.')[0]}.up`]: (gait.lift ?? 0) * Math.max(0, c) ** 2 * k,
      [`${limbs.legs[1].split('.')[0]}.up`]: (gait.lift ?? 0) * Math.max(0, -c) ** 2 * k,
      [limbs.arms[0]]: -gait.armSwing * s * k,
      [limbs.arms[1]]: gait.armSwing * s * k,
      'body.roll': gait.roll * c * k,
      'body.yaw': gait.twist * s * k,
      'body.pitch': (gait.lean ?? 0) * k,
      // the legs are furthest apart at |s| = 1 (a foot lands) and pass at s = 0 (one leg carries
      // the body): up and leaning over that leg as they pass, down a little as the foot lands
      'body.y': (gait.bounce * c * c - gait.sink * s ** 6) * k,
    };
  }
}

// Fraction of the way travelled at t of T, with the speed ramping up and down over e at each end.
function distanceAt(t, T, e) {
  if (e <= 0) return 1;
  const cruise = T - e;          // the ramps together cover e seconds of cruise distance
  const ramp = (x) => rampOf(x, e);
  let d;
  if (t <= e) d = ramp(t);
  else if (t <= T - e) d = ramp(e) + (t - e);
  else d = ramp(e) + (T - 2 * e) + (ramp(e) - ramp(Math.max(0, T - t)));
  return Math.min(1, d / cruise);
}

const CAREFUL = { turn: 0.7, back: 0.9, slide: 1.5, round: 1 };  // with something in hand: onto and off a seat, and s of easing into the way as the walk begins
const BACKWARD = 0.7;    // of a step forward
const CROUCH = 0.18; // of a hop's time, before it leaves the ground
const MOVES = ['hop', 'leave', 'sit']; // on or off a seat or bed
const HANDS_STAY = 0.5; // s: how long the hands stay at what they do as the character turns away
const BY_SEAT = 0.35;      // m: a hand held over what is before a seat stays up this near it, and is down at twice as far
const HANDS_OVER = 0.9;  // s: the activity's loop is in (animator.js's crossfade) by then
const OVER = { lift: 1.15, out: -0.35 }; // rad: an arm held over a desk
const LOWER = 0.9;    // s: coming down from there, on the way
const RUNNING = 0.55;   // how far up its ramp the walk is joined, or left
const BEHIND = 0.137;   // m: between the back of the body and the middle of the seat where the feet come down
/**
 * The way from a point of a walk to another goal, along that walk, so that it is as clear of the furniture.
 * @param pos  where the walk was left
 * @param trail  { points, before, after } of that walk: its corners, and the way on to the open floor past its start and its end
 * @param homes  the ways to the new goal, each the corners from where it can be joined
 * @returns {{ way: THREE.Vector3[], other: THREE.Vector3[] }}  the corners after pos, ahead or back, whichever is shorter; and what lies the other way
 */
function backOnto(pos, { points, before, after }, homes) {
  const near = new THREE.Vector3(), leg = new THREE.Line3(), same = (a, b) => a.distanceTo(b) < 0.05;
  let k = 0, least = Infinity;
  for (let i = 0; i < points.length - 1; i++) {
    const d = leg.set(points[i], points[i + 1]).closestPointToPoint(pos, true, near).distanceTo(pos);
    if (d < least - 1e-6) { least = d; k = i; }
  }
  const ahead = [...points.slice(k + 1), ...after], back = [...points.slice(0, k + 1).reverse(), ...before];
  const ways = [[ahead, back], [back, ahead]].flatMap(([line, other]) => line.flatMap((p, i) => homes.flatMap((home) => {
    const j = home.findLastIndex((h) => same(h, p));
    return j < 0 ? [] : [{ way: [...line.slice(0, i), ...home.slice(j)], other }];
  })));
  const long = ({ way }) => way.reduce((s, p, i) => s + p.distanceTo(i ? way[i - 1] : pos), 0);
  return ways.sort((a, b) => long(a) - long(b))[0] ?? { way: homes[0], other: back };
}

const ROCK = 10;         // 1/s: how soon the body is over the foot that carries it
const QUICK = 0.2;      // s: no step is quicker, when the time for a turn is given
const PAST = 1;         // m: from where it stands beside the bed, so far it keeps its hands out of the quilt at the foot
const CLOSE = 0.05;     // m: no nearer than this to the point beside the seat is another point (the route drops it)
const AHEAD = 0.45;     // m: how far on along the way the head looks
const AIR = 0.65;       // of the turn away from a seat without a swivel, made in the air
const clampTo = (x, m) => Math.max(-m, Math.min(m, x));
// 0 before a, 1 after a + d, eased between
const ramp = (t, a, d) => smooth(Math.min(1, Math.max(0, (t - a) / d)));
const SIDEWAYS = 1.6;   // m/s²: the most a bend pushes to the side
const BRAKE = 0.35;     // m: how far before a bend the slowing begins
// Where a way of short straight pieces bends, and how tightly: from, to and radius, m.
function bendsOf(points) {
  const out = [];
  let d = 0;
  for (let i = 1; i < points.length - 1; i++) {
    const a = points[i].clone().sub(points[i - 1]), b = points[i + 1].clone().sub(points[i]);
    const la = a.length(), lb = b.length();
    d += la;
    if (la < 1e-6 || lb < 1e-6) continue;
    const by = a.angleTo(b);
    if (by > 0.01) out.push({ from: d - la / 2, to: d + lb / 2, r: Math.min(la, lb) / by });
  }
  return out;
}
const CORNER = 0.35; // m: how far before and after a turn of the route it bends

// The polyline with each inner corner replaced by a quadratic curve that starts `r` before it and
// ends `r` after it (less where a leg is short: half of it, or with `whole.first` and `whole.last` all of that leg),
// in short straight pieces.
function rounded(points, r, whole = {}) {
  if (points.length < 3) return points;
  const out = [points[0]];
  for (let i = 1; i < points.length - 1; i++) {
    const a = points[i - 1], b = points[i], c = points[i + 1];
    const ra = Math.min(r, a.distanceTo(b) / (whole.first && i === 1 ? 1 : 2));
    const rc = Math.min(r, b.distanceTo(c) / (whole.last && i === points.length - 2 ? 1 : 2));
    const p0 = b.clone().lerp(a, ra / a.distanceTo(b)), p2 = b.clone().lerp(c, rc / b.distanceTo(c));
    for (let k = 0; k <= 12; k++) {
      const t = k / 12;
      out.push(p0.clone().multiplyScalar((1 - t) ** 2).addScaledVector(b, 2 * t * (1 - t)).addScaledVector(p2, t * t));
    }
  }
  out.push(points[points.length - 1]);
  return out;
}

// the integral of smoothstep(x / e) from 0 to x
function rampOf(x, e) {
  return x * x * x / (e * e) - x * x * x * x / (2 * e * e * e);
}

function along(points, d) {
  let left = d;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1], b = points[i];
    const len = a.distanceTo(b);
    if (left <= len || i === points.length - 1) {
      const dir = b.clone().sub(a).normalize();
      return { p: a.clone().addScaledVector(dir, Math.min(left, len)), dir };
    }
    left -= len;
  }
  return { p: points[points.length - 1].clone(), dir: null };
}
