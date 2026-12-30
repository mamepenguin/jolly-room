import * as THREE from 'three';
import { anchorTransform, standTransform, setPoseParts } from './pose.js';
import { CROSS } from './animator.js';
import { makeFeet } from './feet.js';
import { bodyRatio } from './size.js';
import { carriedChannels, gaitChannels } from './gait.js';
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
// settle: lying down from a perch or sitting up to it; elbow? rad, the arm bending as it swings forward).
// With "walk.run": { min m, odds, and what differs from the walk, lean? rad } some routes are run.
// A route: hop off the seat or bed, turn, walk via the hub, turn, hop on. A new goal while walking
// slows to a stop and turns from there, along the way it was on, ahead or back; a new goal mid-hop
// waits for the landing.
// With "walk.steps": { angle rad, time s, lift m } the feet stay where they are on the floor until they are lifted
// (feet.js): it twists over them, steps once its hips are `angle` round from a foot, and sets off and arrives turning.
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
  let W = room.pack.walk;
  const join = gait.join;
  const swivels = room.swivels ?? {};
  const turned = new THREE.Quaternion();
  const scale = group.scale.x;
  const body = bodyRatio(scale);   // the lengths of the body below are written for a body of 1
  const floor = (xz) => new THREE.Vector3(xz[0], W.floorY, xz[1]);
  let segs = [];
  let seg = null;
  let segT = 0;
  let phase = 0;          // gait phase, rad; one step per pi
  let at = null;          // { place, pose, perched? } where the character is placed, null while moving
  let pending = null;     // a goal that waits for a hop to land
  let planned = null;     // the goal that waits for all of what is under way (bedRoute): none of its moves is stopped for it
  let veering = 0;        // rad/s, of the body as it turns (veer)
  let drag = 0;           // rad/s, the same as the arms feel it
  let setting = 1;        // 0-1, how much of its pace it has as it faces about (setOff)
  let twisted = 0;        // rad, the back on the way round after the head
  let swayed = null, swaying = 0; // the turn a gesture gives the body: rad, and rad/s
  let landT = Infinity;   // seconds since the last landing
  let onArrive = null;
  let goal = null;        // where the current route ends
  let trail = null;       // the corners of the walk under way, and those past either end of it: { points, before, after }
  let amp = 0;            // gait amplitude, eased toward each segment's
  let swung = 0;          // steps, where the arms are in their swing: feet.down, or behind it
  let speed = 0, heading = null; // of the last walk step, m/s and unit vector
  let crossing = null;    // at the door: { stage, t: s into it, to: the goal outside on the way out, now, from } (doorway.js at())
  let ahead = 0;          // the head's turn toward where the way goes, rad
  let looks = null;       // { of: segment, at, over }: how it looked round in the last frame, and what a new segment left of that
  // m from the middle of the body to each foot, before the character's scale
  const apart = Math.abs(character.root.getObjectByName(character.pack.rig.parts[limbs.legs[0].split('.')[0]].node).position.x);
  const feet = gait.steps ? makeFeet({ side: apart * scale, steps: gait.steps, body }) : null;
  let raised = 0;         // 0-1, how far both arms are up before it for the way round onto a swivel
  let wide = 1;           // 0-1, how far the arms swing
  let felt = null;        // what those arms feel of the move: { yaw, y } of the last step, { round: rad/s, fall: m/s }
  let lowering = null;    // a hand still held over what it left, coming down as the walk goes on

  const yawOf = (q) => new THREE.Euler().setFromQuaternion(q, 'YXZ').y;
  const standing = (pose) => character.pack.poses[pose].kind === 'stand';
  const seated = (pose) => character.pack.poses[pose].kind === 'seat';
  const faceOf = (place) => THREE.MathUtils.degToRad(W.face?.[place] ?? 0);
  // m above the floor that one stands at a place (room.walk.up: a stool, size.js)
  const upAt = (place) => W.up?.[place] ?? 0;
  const stood = (place) => floor(W.stand[place]).setY(W.floorY + upAt(place));
  // m the soles are above the floor
  const soles = () => group.position.y - standTransform(character, scale, floor([0, 0]), 0).position.y;
  // the place whose stool it is up on, or undefined
  const upOn = () => Object.keys(W.up ?? {}).find((p) => Math.hypot(group.position.x - W.stand[p][0], group.position.z - W.stand[p][1]) < OVER_STEP && soles() > upAt(p) - OFF_FLOOR * body);
  const under = () => W.floorY + upAt(upOn());
  const stepOf = (place) => floor(W.step[place]);
  // where a pose at a place puts the group
  const restAt = (place, pose) => (standing(pose)
    ? standTransform(character, scale, stood(place), faceOf(place))
    : anchorTransform(character, scale, room.places[place], pose));
  // beside a place on foot, `back` m short of it (for what is held out in front) and `side` m to the right
  // of the way the place faces
  const besideAt = ({ place, back = 0, side = 0 }) => {
    const face = faceOf(place), [s, c] = [Math.sin(face), Math.cos(face)];
    // on a stool it goes no nearer the edge than this
    const on = (m) => (upAt(place) ? clampTo(m, ON_STEP) : m);
    return stood(place).add(new THREE.Vector3(-s * on(back) - c * on(side), 0, -c * on(back) + s * on(side)));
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
    const pivot = swivels[place].node.getWorldPosition(new THREE.Vector3());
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
    return { type: 'hop', from, to, fromPose, toPose, arc: gait.hop.height, dur: gait.hop.time * Math.sqrt(Math.max(1, across / (HOP_REACH * body))) / (1 - CROUCH), ...extra };
  }
  // slowing from the current walking speed to a stop over `ease` seconds
  function stop() {
    return { type: 'stop', from: group.position.clone(), dir: heading.clone(), v0: speed, k0: amp, dur: gait.ease };
  }
  // `free`: from wherever it faces by then, as fast as it is turning already
  function turn(fromYaw, toYaw, free = false) {
    const by = wrap(toYaw - fromYaw), d = Math.abs(by);
    return { type: 'turn', fromYaw, toYaw: fromYaw + by, free: free && Boolean(feet), dur: 0.25 + d / gait.turnRate };
  }
  // `running`: under way already, so the start ramp is joined part of the way up; `short`: it stops
  // that far before the end, still moving, for `sit` to take over
  function walk(corners, { running = false, short = 0, rate = 1 } = {}) {
    // the short legs to and from a seat bend over all their length, or the walk would kink there
    const points = rounded(corners, CORNER * body, { first: running, last: short > 0 });
    const whole = lengthOf(points);
    const len = whole - short;
    const e = Math.min(gait.ease, len / gait.speed);
    const cut = (on) => (on ? e * RUNNING : 0);
    const t0 = cut(running), t1 = cut(short > 0);
    const done = rampOf(t0, e || 1) * gait.speed, rest = rampOf(t1, e || 1) * gait.speed;
    const full = len + done + rest;
    return { type: 'walk', points, bends: bendsOf(points), gaps: gapsOn(points), len, full, e, t0, t1, done, dur: full / gait.speed + e - t0 - t1, rate };
  }

  // m along a way to each gap of the room pack that is too narrow for the arms to hang in
  function gapsOn(points) {
    const wide = 2 * (halfOf('x') + HANGS * scale), leg = new THREE.Line3(), on = new THREE.Vector3();
    return (W.gaps ?? []).filter((g) => g.wide < wide).flatMap((g) => {
      const at = floor(g.at);
      let s = 0, least = GAP_ON, found = [];
      for (let i = 0; i < points.length - 1; i++) {
        const d = leg.set(points[i], points[i + 1]).closestPointToPoint(at, true, on).distanceTo(at);
        if (d < least) { least = d; found = [s + on.distanceTo(points[i])]; }
        s += points[i].distanceTo(points[i + 1]);
      }
      return found;
    });
  }

  // far: the way off is taken out at the stand point; over: a hand has to be lifted off what is before the seat
  const handsAt = (place, turns) => {
    const far = Boolean(room.narrow?.has(place));
    return { far, over: turns || far || Boolean(room.high?.has(place)), arm: armOf(place) };
  };
  // the arm of the chair between a seat and the point beside it (room.narrow), or null
  const armOf = (place) => (!swivels[place] && room.narrow?.get(place)) || null;

  // s of the slide between a seat and `to`: never faster across the floor than the hop from the same
  // seat to the point beside it
  function slideFor(S, seat, to, stand) {
    const reach = Math.hypot(stand.x - seat.x, stand.z - seat.z);
    const hopPeak = 1.5 * reach / (gait.hop.time * Math.sqrt(Math.max(1, reach / (HOP_REACH * body))));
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
    const slide = slideFor(S, start.position, to, stand) * (careful ? CAREFUL.slide : 1) * (!from && armOf(place) ? CLIMB.slower : 1);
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
    const slide = slideFor(S, (to ?? restAt(place, pose)).position, land, stand) * (careful ? CAREFUL.slide : 1) * (!to && armOf(place) ? CLIMB.slower : 1);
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
  const SETTLE = { soft: true, arc: 0.03 * body }; // lying down from the perch, or sitting up to it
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
    // the furniture is as large for any body: what a smaller one lacks in depth is added, or its feet come down in the seat
    const d = seat.distanceTo(stand), out = near + (swivels[place] ? PAD : 0) + halfOf('z') * (1 / body - 1);
    return d > out + CLOSE && !room.narrow?.has(place) ? seat.clone().lerp(stand, out / d) : stand;
  }
  // beside a seat on foot: the room pack's point, or as far out past the arm of the chair as the arms that hang need
  function besideSeat(place) {
    const stand = floor(W.stand[place]), arm = armOf(place);
    if (!arm) return stand;
    const seat = seatFloor(place, false), d = seat.distanceTo(stand);
    return stand.lerp(seat, -Math.min(arm.out, Math.max(0, arm.to + CLIMB.clear * body - d)) / d);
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

  const doorway = makeDoorway({ door: room.door, walking, width: 2 * halfOf('x'), floor, walk, turn, body });
  if (doorway) W = { ...W, stand: doorway.stands(W.stand) };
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
      return later([bedding.wait('fold', { last: false }), { ...round, bed: 'tuck', dur: Math.max(round.dur, TUCK) }], () => { bedOpen = true; at = backTo; });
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
    // places that share a stool: upOn() names one of them, and the way to another stays up there
    const top = upOn(), stays = top !== undefined && standing(to.pose) && upAt(to.place) === upAt(top) && stood(to.place).distanceTo(stood(top)) < OVER_STEP;
    const upon = standing(to.pose) && upAt(to.place) && !stays ? to.place : null;
    if (at?.perched && at.place === to.place && !standing(to.pose)) {
      // on the edge already: lie down
      const p = perchOf(at.place);
      return [hop(p.at, restAt(to.place, to.pose), perchPose, to.pose,
        { ...SETTLE, dur: gait.hop.settle, onEnd: () => { at = to; } })];
    }
    if (top !== undefined) {
      pos = group.position.clone().setY(W.floorY + upAt(top));
      yaw = yawOf(group.quaternion);
      if (!stays) {
        // it turns round up there and jumps down the way it came
        const low = stepOf(top), down = yawTo(pos, low);
        out.push(turn(yaw, down, true));
        out.push(hop(standTransform(character, scale, pos, down), standTransform(character, scale, low, down), stand, stand));
        pos = low; yaw = down;
      }
    } else if (at && standing(at.pose)) {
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
      const wide = bedOpen && at.place === bedPlace, first = wide ? besideAt(beside) : besideSeat(at.place);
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
    const here = bedOpen && to.place === bedPlace && !standing(to.pose), last = !here ? (seated(to.pose) ? besideSeat(to.place) : upon ? stepOf(upon) : besideAt(to)) : at === backTo ? pos : besideAt(beside);
    const perch = !standing(to.pose) && !seated(to.pose) && perchOf(to.place);
    // where `sit` comes down to before it sits, and what it sits on
    const sits = join && !standing(to.pose) && (seated(to.pose) || perch);
    const seatXZ = sits ? seatFloor(to.place, Boolean(perch)) : null;
    const land = sits && !here ? landing(to.place, seatXZ, last) : last;
    const via = joined ? [bedOpen && at.place === bedPlace ? pos : besideSeat(at.place)] : [];
    const past = (place) => [...viaOf(place).reverse(), floor(W.hub)];
    const { way, other } = stays ? { way: [last], other: past(top) } : !at && trail
      ? backOnto(pos, trail, [[floor(W.hub), ...viaOf(to.place), last], ...neighbours(to.place).map((p) => [besideSeat(p), ...between(p, to.place)])])
      : { way: at ? [...via, ...between(at.place, to.place)] : [floor(W.hub), ...viaOf(to.place), last], other: at ? past(at.place) : [] };
    if (upon || to.back || to.side || here || seated(to.pose)) way[way.length - 1] = last;
    if (to.way && at) way.splice(0, way.length, ...via, ...to.way.map(floor), last);
    trail = { points: [pos, ...way], before: other, after: past(to.place) };
    const pts = [pos, ...way, ...(sits ? [land] : [])]
      .filter((p, i, a) => i === 0 || p.distanceTo(a[i - 1]) > 0.05);
    const long = lengthOf(pts);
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
      if (!joined && !feet) out.push(turn(yaw, yawTo(pts[0], pts[1])));
      // too short a way to get up to speed on is taken slower as a whole
      let short = 0, rate = Math.min(1, Math.sqrt(long / (gait.speed * gait.ease)));
      if (sits) {
        const end = yawTo(pts[pts.length - 2], pts[pts.length - 1]);
        how.v0 = smooth(RUNNING) * gait.speed * rate;
        // the way covered while slowing from that to a stop, as `sit` begins
        short = how.v0 * backAt(aboutFor(wrap(how.backYaw - end))) / 2;
        // a way shorter than that is walked all the same, and the rest of it taken slower. There and back in a few cm,
        // the bend takes most of the way off: what is left of it counts, or the walk would have no length and no end
        const most = lengthOf(rounded(pts, CORNER * body, { first: joined, last: true })) * 0.7;
        if (short > most) { how.v0 *= most / short; rate *= most / short; short = most; }
      }
      const w = walk(pts, { running: joined, short, rate });
      if (feet && standing(to.pose)) w.face = to.outside ? Math.PI : upon ? yawTo(last, stood(upon)) : turnedTo(to);
      out.push(w);
      if (sits) how.way = w;
      // its first two points may be one
      if (joined) out.at(-2).onward = along(w.points, 0.01).dir.clone().multiplyScalar(smooth(RUNNING) * gait.speed * rate);
      yaw = yawTo(pts[pts.length - 2], pts[pts.length - 1]);
      if (sits) how.heading = yaw;
    }
    const landed = { onEnd: () => { at = to; } };
    if (standing(to.pose)) {
      if (upon) {
        const on = besideAt(to), face = yawTo(last, on);
        return [...out, turn(yaw, face, true), hop(standTransform(character, scale, last, face), standTransform(character, scale, on, turnedTo(to)), stand, stand, landed)];
      }
      if (!to.outside) return [...out, { ...turn(yaw, turnedTo(to), true), ...landed }];
      const leaving = doorway.out(last.z);
      leaving.at(-1).onEnd = landed.onEnd;
      return [...out, { ...turn(yaw, Math.PI, true), onEnd: () => { at = inside(to); crossing = { to }; } }, ...leaving];
    }
    const target = restAt(to.place, to.pose);
    if (sits) {
      const move = sit(how);
      if (!perch) return [...out, { ...move, final: true, ...landed }];
      return [...out, { ...move, onEnd: perched(to.place) }, hop(perch.at, target, perchPose, to.pose, { ...SETTLE, dur: gait.hop.settle, ...landed })];
    }
    if (perch) {
      // back onto the edge, then lie down
      out.push(turn(yaw, perch.yaw, true));
      out.push(hop(standTransform(character, scale, last, perch.yaw), perch.at, stand, perchPose, { onEnd: perched(to.place) }));
      out.push(hop(perch.at, target, perchPose, to.pose, { ...SETTLE, dur: gait.hop.settle, ...landed }));
      return out;
    }
    // face the way the pose faces, then hop on
    const seatYaw = yawOf(target.quaternion);
    const facing = character.pack.poses[to.pose].kind === 'lie' ? yawTo(last, target.position) : seatYaw;
    out.push(turn(yaw, facing, true));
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
      feet?.drop();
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
      raised = 0; felt = null; wide = 1;
      feet?.drop();
      bedding?.reset();
      veering = 0; drag = 0; setting = 1; twisted = 0; looks = null; swayed = null; swaying = 0;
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
    /** [x, z] where it turns round on its way in, or null where nobody goes through the door. */
    get sill() { return doorway?.sill ?? null; },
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
    /** Stands the feet on the floor under a body moved by these channels, and adds the legs to them: the last thing before they are posed. */
    stand(ch, dt) { if (feet && dt > 0) standOn(ch, dt); },
    /** Advances by dt; writes the group's transform and returns gait channels. */
    update(dt) {
      const ch = {};
      landT += dt;
      let k = 0;              // the gait amplitude this segment asks for
      let from = seg;         // the segment `ch` is of
      if (seg) {
        if (seg.stage) crossing.t += dt;
        segT += dt * (seg.type === 'walk' ? heldTo(seg, paceAt(seg, seg.travelled ?? 0)) * setOff(seg, dt) : 1) * (seg.rate ?? 1);
        let u = Math.min(1, segT / seg.dur);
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
          if (seg.free) {
            const left = veer(seg.toYaw, dt);
            lookRound(left, dt, ch);
            // it is over when it faces there, however long that takes
            segT = Math.abs(left) < THERE && Math.abs(veering) < 0.1 ? seg.dur : Math.min(segT, seg.dur * 0.999);
            u = segT / seg.dur;
          } else {
            group.quaternion.setFromAxisAngle(UP, turnedAt(seg, segT));
            if (!feet) {
              phase += dt * gait.stepRate * Math.PI * 0.6 * Math.sin(Math.PI * u);
              k = 0.5 * Math.sin(Math.PI * u);
            }
          }
        } else if (seg.type === 'wait') {
          k = 0;
          const by = seg.bed && bedding.along(seg.bed, segT);
          if (by) {
            seg.way ??= { from: besideAt(beside), foot: footWay() };
            const p = seg.way.from.clone().addScaledVector(seg.way.foot, by.at);
            group.position.set(p.x, group.position.y, p.z);
            if (!feet) {
              phase += dt * gait.stepRate * Math.PI * 1.1 * by.go;
              limbs.legs.forEach((l, i) => { ch[`${l.split('.')[0]}.up`] = (gait.lift ?? 0.03) * Math.max(0, Math.sin(phase + i * Math.PI)) * by.go; });
              ch['body.roll'] = gait.roll * 0.6 * Math.sin(phase) * by.go;
            }
          }
        } else if (seg.type === 'stop') {
          const e = seg.dur, t = Math.min(segT, e);
          const d = seg.v0 * (t - rampOf(t, e));
          const before = seg.travelled ?? 0;
          seg.travelled = d;
          phase += ((d - before) / (gait.speed / gait.stepRate)) * Math.PI;
          const p = seg.from.clone().addScaledVector(seg.dir, d);
          group.position.set(p.x, standTransform(character, scale, p.setY(under()), 0).position.y, p.z);
          speed = seg.v0 * (1 - smooth(u));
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
          if (over > 0 && done.type === 'leave' && seg?.type === 'walk') { segT = over; seg.rolling = true; setting = 1; k = walkOn(over, ch); from = seg; }
          if (over > 0 && done.type === 'walk' && seg?.type === 'sit') { segT = over; k = moveOn(seg, ch, over); from = seg; }
        }
      }
      // the gait fades in and out instead of switching with the segment
      amp += (k - amp) * (1 - Math.exp(-dt / 0.15));
      if (seg?.type !== 'turn' && seg?.type !== 'walk') veering *= Math.exp(-dt / 0.1);
      if (!feet && amp > 1e-3) {
        for (const [c, v] of Object.entries(gaitChannels(gait, limbs, phase, amp))) ch[c] = (ch[c] ?? 0) + v;
      }
      drag += (veering - drag) * (1 - Math.exp(-dt / 0.18));
      if (feet && amp < 0.05) swung = feet.down;
      else if (feet) {
        const left = (feet.down - swung + 2) % 2, off = Math.min(1, left > HELD_BACK ? 2 - left : left);
        // out of time with the feet they swing less, so that they can catch up fast without being thrown
        wide += (1 - LESS * smooth(off) - wide) * (1 - Math.exp(-dt / 0.12));
        swung = (swung + (left > HELD_BACK ? WAITING * gait.stepRate * dt : Math.min(left, (1 + (HURRY - 1) * Math.min(1, left / NEARLY)) * gait.stepRate * dt))) % 2;
      }
      if (feet && (amp > 1e-3 || Math.abs(drag) > 1e-3)) {
        for (const [c, v] of Object.entries(carriedChannels(gait, limbs, feet.down, amp, drag, swung, wide))) ch[c] = (ch[c] ?? 0) + v;
      }
      raiseArms(ch, dt);
      // `leave` has set the arm itself in its last step
      if (lowering?.fresh) lowering.fresh = false;
      else if (lowering) {
        lowering.t += dt;
        const side = overSide(lowering.by), held = lowering.from * (1 - ramp(lowering.t, 0, LOWER));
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
      bedding?.past(dt, ch, limbs.arms, by && moving && Math.hypot(group.position.x - by[0], group.position.z - by[1]) < PAST * body);
      // a move sets the legs anew every frame, at rest nothing does
      bedding?.rise(seg?.bed, dt, ch, (!seg && at ? character.pack.poses[at.pose] : character.poseState).legPitch);
      setDoor();
      setQuilt(dt);
      if (feet) handOver(ch, dt, from);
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
      const off = Math.max(0, b.from - d, d - b.to) / (BRAKE * body);
      pace = Math.min(pace, fit + (1 - fit) * smooth(Math.min(1, off)));
    }
    return Math.max(0.2, pace);
  }

  // how fast its time goes so that it keeps to `pace`. Time itself times the pace would draw out the start of a walk beside a bend, which is slow as it is
  function heldTo(s, pace) {
    const v = (walked(s, segT + SOON) - walked(s, segT)) / SOON, most = pace * gait.speed;
    return v > most ? most / v : 1;
  }

  // rad, the way it goes next. At a sharp corner it has to be the same for the feet that wait and the body that turns, or neither goes on
  function onward(s) {
    const { dir } = along(s.points, Math.min(s.len, (s.travelled ?? 0) + NEXT));
    return dir && dir.lengthSq() > 0.5 ? Math.atan2(dir.x, dir.z) : null;
  }

  // setting off: hardly any way is made until it faces about where it goes
  function setOff(s, dt) {
    const free = faced(s);
    // it gathers pace again as it comes round, and landing at a walk it does not stop dead
    if (free > setting || (s.rolling && setting - free > 0.02)) setting += (free - setting) * (1 - Math.exp(-dt / (free > setting ? 0.12 : 0.2)));
    else { s.rolling = false; setting = free; }
    return setting;
  }
  function faced(s) {
    if (!feet || s.backward || s.stage || s.arriving) return 1;
    const to = onward(s);
    if (to === null) return 1;
    const off = Math.abs(wrap(to - yawOf(group.quaternion)));
    return 1 - smooth(Math.min(1, Math.max(0, (off - SIDELONG[0]) / (SIDELONG[1] - SIDELONG[0]))));
  }

  /** Turns the body towards a way to face, no faster than the gait turns; returns what is left. */
  function veer(to, dt, k = 1) {
    const yaw = yawOf(group.quaternion), left = wrap(to - yaw), most = Math.min(2 * gait.turnRate, careful ? CAREFUL.spin : Infinity) * k;
    veering += (clampTo(left * VEER, most) - veering) * (1 - Math.exp(-dt / 0.1));
    if (feet) veering *= 1 - smooth(Math.min(1, Math.max(0, (feet.twist(yaw, Math.sign(veering)) - TWIST[0]) / (TWIST[1] - TWIST[0]))));
    group.quaternion.setFromAxisAngle(UP, yaw + veering * dt);
    return wrap(to - yaw - veering * dt);
  }

  // the eyes and the head are on the way round before the back, and the back before the hips
  function lookRound(left, dt, ch) {
    if (!join) return;
    const by = clampTo(left, join.headTurn);
    ahead += (by - ahead) * (1 - Math.exp(-dt / 0.12));
    twisted += (by - twisted) * (1 - Math.exp(-dt / 0.2));
    ch['head.yaw'] = ahead; ch['spine.yaw'] = twisted * 0.8; ch['gaze.x'] = clampTo(left * 1.5, 1);
  }

  /** Each segment looks round in its own way: from one to the next the head and the back go over, and do not jump. */
  function handOver(ch, dt, of) {
    const now = LOOKS.map((c) => ch[c] ?? 0);
    const over = looks && looks.of !== of ? now.map((v, i) => looks.at[i] - v) : (looks?.over ?? now.map(() => 0)).map((v) => v * Math.exp(-dt / 0.16));
    const at = now.map((v, i) => v + over[i]);
    LOOKS.forEach((c, i) => { if (at[i] || ch[c]) ch[c] = at[i]; });
    looks = { of, at, over };
  }

  function turnedAt(s, t) { return s.fromYaw + (s.toYaw - s.fromYaw) * smooth(Math.min(1, t / s.dur)); }
  // m along a walk, t s into it
  function walked(s, t) {
    const T = s.dur + s.t0 + s.t1;
    return Math.max(0, Math.min(s.len, distanceAt(t + s.t0, T, s.e) * s.full - s.done));
  }

  /** Where the hips will be in `s` seconds, by the move under way. */
  function soon(s) {
    const { x, z } = group.position, yaw = yawOf(group.quaternion), t = segT + s * (seg?.rate ?? 1);
    const round = (to) => yaw + wrap(to - yaw) * (1 - Math.exp(-s * VEER * 0.7));
    if (seg?.type === 'walk') {
      // while it is still facing about it goes nowhere: a foot put down where it would have been holds the turn
      const from = seg.travelled ?? 0, far = from + (walked(seg, t) - from) * (seg.backward ? 1 : setting), way = (d) => { const { dir } = along(seg.points, Math.min(seg.len, d + NEXT)); return dir && dir.lengthSq() > 0.5 ? Math.atan2(dir.x, dir.z) : yaw; };
      if (seg.backward || seg.aside) { const { p } = along(seg.points, far); return { x: p.x, z: p.z, yaw }; }
      // it gets no further than a corner that it has to turn round for first
      let d = from;
      while (d < far && (seg.arriving || Math.abs(wrap(way(d) - way(from))) < SIDELONG[1])) d = Math.min(far, d + 0.03);
      const { p } = along(seg.points, d);
      return { x: p.x, z: p.z, yaw: round(seg.arriving ? seg.face : way(d < far && d - from > 0.06 ? Math.max(from, d - 0.06) : d)) };
    }
    if (seg?.type === 'turn') return { x, z, yaw: seg.free ? round(seg.toYaw) : turnedAt(seg, t) };
    if (seg?.type === 'stop') {
      const e = seg.dur, u = Math.min(t, e), d = seg.v0 * (u - rampOf(u, e)) - (seg.travelled ?? 0);
      return { x: x + seg.dir.x * d, z: z + seg.dir.z * d, yaw };
    }
    if (seg?.type === 'sit' && seg.yaw0 !== undefined) return backing(seg, t);
    if (seg?.way?.foot) {
      const p = seg.way.from.clone().addScaledVector(seg.way.foot, bedding.along(seg.bed, t).at);
      return { x: p.x, z: p.z, yaw };
    }
    return { x, z, yaw };
  }

  // 0-1: how far the feet are on the floor, and not carried through the air with the body
  function grounded() {
    const { kind, legPitch } = character.poseState;
    if (kind !== 'stand') return 0;
    const high = soles() - upAt(upOn());
    return (1 - smooth(Math.min(1, Math.max(0, high / (OFF_FLOOR * body))))) * (1 - smooth(Math.min(1, Math.abs(legPitch) / 0.3)));
  }

  /** Puts the feet under the body as it is moved in `ch`, on the channels of the legs. */
  function standOn(ch, dt) {
    const k = grounded();
    if (!k) { feet.drop(); swayed = null; return; }
    const { x, z } = group.position, yaw = yawOf(group.quaternion), [s, c] = [Math.sin(yaw), Math.cos(yaw)];
    // what a gesture adds, and how fast that goes round
    const by = { x: (ch['body.x'] ?? 0) * scale, z: (ch['body.z'] ?? 0) * scale, yaw: ch['body.yaw'] ?? 0 };
    const rate = swayed === null ? 0 : clampTo(wrap(by.yaw - swayed) / dt, 6);
    swayed = by.yaw; swaying += (rate - swaying) * (1 - Math.exp(-dt / 0.08));
    const moved = (at, more = 0) => ({ x: at.x + by.x * c + by.z * s, z: at.z - by.x * s + by.z * c, yaw: at.yaw + by.yaw + more });
    const going = (seg?.type === 'walk' || seg?.type === 'stop') && speed > 0.04, run = gait === running;
    const base = { x, z, yaw };
    const on = feet.update(dt, {
      base, now: moved(base), where: (t) => moved(soon(t), clampTo(swaying * t, gait.steps.angle)),
      rate: going ? cadence() : 0, lift: gait.lift ?? gait.steps.lift, flight: run ? FLIGHT : 1,
    });
    on.forEach((f, i) => {
      const leg = limbs.legs[i].split('.')[0], dx = f.x - x, dz = f.z - z, add = (a, v) => { ch[`${leg}.${a}`] = (ch[`${leg}.${a}`] ?? 0) + v; };
      add('x', (dx * c - dz * s) / scale - (i ? -apart : apart)); add('z', (dx * s + dz * c) / scale);
      add('up', f.height / scale); add('turn', wrap(f.yaw - yaw)); add('tip', f.tip);
      ch[`${leg}.plant`] = k;
    });
  }
  // steps a second at the speed it goes
  function cadence() { return gait.stepRate * (0.6 + 0.4 * Math.min(1, speed / gait.speed)); }

  function walkOn(dt, ch) {
    // eased start and stop: speed ramps over `ease` seconds at each end
    const e = seg.e, T = seg.dur + seg.t0 + seg.t1, t = segT + seg.t0;
    const v = (x) => (x < e ? smooth(x / e) : x > T - e ? smooth(Math.max(0, (T - x) / e)) : 1);
    const d = walked(seg, segT);
    const before = seg.travelled ?? 0;
    seg.travelled = d;
    phase += (seg.backward ? -1 : 1) * ((d - before) / (gait.speed / gait.stepRate)) * Math.PI;
    const { p, dir } = along(seg.points, d);
    speed = dt > 0 ? (d - before) / dt : 0;
    heading = dir ?? heading;
    group.position.set(p.x, group.position.y, p.z);
    group.position.y = standTransform(character, scale, p, 0).position.y;
    // by the clock: it may turn on the spot before it goes any way at all
    const round = careful ? ramp(seg.begun = (seg.begun ?? 0) + dt, -0.2, CAREFUL.round) : 1;
    if (feet && dir && !seg.backward && !seg.aside) {
      const target = onward(seg) ?? Math.atan2(dir.x, dir.z);
      // it is on the way round to where it is to face before it is there
      if (seg.face !== undefined && T - t < Math.abs(wrap(seg.face - yawOf(group.quaternion))) / (2 * gait.turnRate) * 0.8 + 0.15) seg.arriving = true;
      const left = veer(seg.arriving ? seg.face : target, dt, round);
      const next = along(seg.points, d + AHEAD * body).dir ?? dir;
      // counted on from where the body turns to: by itself the way ahead may be nearer the other way round, and the head would whip over
      lookRound(seg.arriving ? left : left + wrap(Math.atan2(next.x, next.z) - target), dt, ch);
    } else if (dir && !seg.backward && !seg.aside) {
      const target = Math.atan2(dir.x, dir.z);
      const cur = yawOf(group.quaternion);
      group.quaternion.setFromAxisAngle(UP, cur + wrap(target - cur) * Math.min(1, dt * gait.turnRate * 2 * (careful ? ramp(segT, 0, CAREFUL.round) : 1)));
      if (join) {
        const next = along(seg.points, d + AHEAD * body).dir ?? dir;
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
    if (q.onward) group.position.addScaledVector(q.onward, (w * w * w - w * w) * q.slide);
    group.position.y = seat.position.y + (q.to.position.y - seat.position.y) * w ** (q.S ? 3.4 : 2.2) + Math.sin(Math.PI * s) * q.arc;
    const over = q.arm && climb(q.arm, q.to.position, seat, 1 - w);
    if (over) {
      group.position.copy(over.at);
      if (q.onward) group.position.addScaledVector(q.onward, (w * w * w - w * w) * q.slide * w);
    }
    // on a swivel the body goes round with it, and finds the way out as it slides off
    const yaw = q.S
      ? q.fromYaw + q.angle + wrap(q.exitYaw - q.fromYaw - q.S.out) * s
      : q.fromYaw + wrap(q.exitYaw - q.fromYaw) * (over ? 1 - over.round : smooth(Math.min(1, w * 1.15)));
    group.quaternion.setFromAxisAngle(UP, yaw);
    legs(q.fromPose, q.toPose, over ? 1 - over.sat : smooth(Math.min(1, w * 1.2)), over?.knees);
    const left = wrap(q.exitYaw - yaw), done = 1 - near(q.slideAt + q.slide * 0.6, q.slide * 0.4);
    ch['gaze.x'] = clampTo(left * 1.5, 1) * near(0, join.lead * 0.6) * done;
    ch['head.yaw'] = clampTo(left, join.headTurn) * near(join.lead * 0.3, join.lead * 1.25) * done;
    ch['spine.yaw'] = clampTo(left * 0.6, join.headTurn * 0.85) * near(join.lead * 0.7, join.lead * 1.7) * done;
    const off = 1 - near(q.slideAt + q.slide * 0.45, q.slide * 0.55);
    // beside furniture that does not turn away, the hand comes down only once the walk has taken it on
    // landing out at the stand point, it has left the table behind in the air
    const still = q.far ? nearness(seat) : 1, held = q.S ? near(0.5, 0.8) * off : near(0.1, q.slideAt) * still;
    push(q.over ? overSide(q.by) : -1, near(q.slideAt - 0.3, 0.45) * off, held, ch);
    // the other hand goes up over the arm of the chair, not through it
    if (over) ch[limbs.arms[1 - overSide(q.by)]] = CLIMB.hand * near(0, 0.4) * (1 - near(q.slideAt + q.slide * 0.3, 0.5));
    if (q.over && !q.S && still > 0 && segT >= q.dur) lowering = { by: q.by, t: 0, fresh: true, from: still };
  }

  /** Turning its back to a seat, still on the floor: the rest of the way, which may be bending, slowing. */
  function backing(q, t) {
    const at = q.way ? along(q.way.points, q.way.len + q.v0 * (Math.min(t, q.slideAt) - Math.min(t, q.slideAt) ** 2 / (2 * q.slideAt))).p : q.from.position;
    return { x: at.x, z: at.z, yaw: q.yaw0 + (q.dyaw + wrap(q.heading - q.yaw0)) * ramp(t, 0, q.about) };
  }

  function moveOn(q, ch, dt) {
    const near = (a, d) => ramp(segT, a, d);
    // from where the body faces as the walk leaves off, which lags the way on a bend; the same way round
    q.yaw0 ??= yawOf(group.quaternion);
    const floorAt = q.from.position.clone(), { x, z, yaw: back } = backing(q, segT);
    floorAt.x = x; floorAt.z = z;
    if (q.S) q.angle = q.S.out * (1 - near(q.chairAt, q.turn));
    const seat = q.S ? seatAt(q.place, q.toPose, q.angle) : q.end ?? restAt(q.place, q.toPose);
    const w = Math.min(1, Math.max(0, (segT - q.slideAt) / q.slide)), s = smooth(w);
    group.position.lerpVectors(floorAt, seat.position, s);
    // off the floor gently: `leave` played backwards would spring up
    group.position.y = seat.position.y + (q.from.position.y - seat.position.y) * (1 - s) ** (q.S ? 2.6 : 1.6) + Math.sin(Math.PI * s) * q.arc;
    const over = q.arm && climb(q.arm, floorAt, seat, w);
    if (over) group.position.copy(over.at);
    const round = near(0, q.about);
    const yaw = back + wrap(yawOf(seat.quaternion) - q.backYaw) * (over?.round ?? s);
    group.quaternion.setFromAxisAngle(UP, yaw);
    legs(q.fromPose, q.toPose, over?.sat ?? smooth(Math.max(0, (w - 1 / 6) * 1.2)), over?.knees);
    const going = q.v0 > 0 ? smooth(RUNNING) * (1 - near(0, q.slideAt)) : 0;
    if (!feet) phase += dt * gait.stepRate * Math.PI * 0.6 * Math.sin(Math.PI * round);
    // the head stays on the seat as the body turns from it, then goes ahead of it to the way it sits
    const behind = clampTo(-q.dyaw * round, join.headTurn) * (1 - s);
    const front = clampTo(wrap(q.seatYaw - yaw), join.headTurn) * s;
    const head = behind + front;
    ch['head.yaw'] = head;
    ch['gaze.x'] = clampTo(head * 1.5, 1);
    ch['spine.yaw'] = clampTo(head * 0.6, join.headTurn * 0.85);
    const lean = near(q.slideAt - 0.2, 0.45) * (1 - near(q.slideAt + q.slide * 0.55, q.slide * 0.45));
    if (q.S) ch['spine.pitch'] = join.lean * lean;
    else push(q.over ? overSide(q.by) : -1, lean, near(0.1, q.slideAt) * (q.far ? nearness(seat) : 1) * (1 - near(q.settleAt + 0.3, q.dur - q.settleAt - 0.3)), ch);
    // it sinks as it is down, while the swivel still turns
    if (w >= 1 && !q.down) { q.down = true; landT = 0; }
    return Math.max(going, feet ? 0 : 0.5 * Math.sin(Math.PI * round) * (1 - s));
  }

  /**
   * From the floor to a seat over the arm of its chair, in one go: up and back, over it and down, turning all the while.
   * @param arm  room.narrow's
   * @param w  0 on the floor, 1 in the seat
   * @returns {{ at: THREE.Vector3, sat: number, round: number, knees: number }}  sat: 0-1, how far the legs are in the seat's pose; round: 0-1, how far it faces the seat's way; knees: rad, the legs up past that pose
   */
  function climb(arm, floorAt, { position, quaternion }, w) {
    const part = ([a, b]) => Math.min(1, Math.max(0, (w - a) / (b - a)));
    const far = Math.hypot(floorAt.x - position.x, floorAt.z - position.z), high = position.y + arm.top + CLIMB.over * body;
    const f = smooth(part([CLIMB.off, 1]) ** 0.85), inner = arm.from - CLIMB.past * body;
    const at = floorAt.clone().lerp(position, f);
    at.y = floorAt.y + (high - floorAt.y) * smooth(part(CLIMB.rise)) + (position.y - high) * smooth(Math.min(1, Math.max(0, 1 - far * (1 - f) / inner)))
      + CLIMB.arc * body * Math.sin(Math.PI * part(CLIMB.hop)) ** 2;
    // held back in the seat until the feet are below what is before it
    at.addScaledVector(new THREE.Vector3(0, 0, -1).applyQuaternion(quaternion), CLIMB.back * body * smooth(part([0, 0.6])) * (1 - smooth(part([0.78, 1]))));
    return { at, sat: smooth(part([0.1, 0.42])), round: smooth(part(CLIMB.turn)), knees: CLIMB.knees * Math.sin(Math.PI * part([0.25, 0.78])) ** 2 };
  }

  // Onto a swivel both arms go round over its seat and then over the desk. An arm that hangs would pass through the seat as
  // the body turns beside it, so they are up before that, in the last steps, with the elbows bent. What holds them there goes
  // as the loop comes: the two are added. Through a gap as narrow as the body they are up as well.
  function raiseArms(ch, dt) {
    const onto = seg?.type === 'sit' && seg.S, coming = seg?.type === 'walk' && !careful && segs[0]?.type === 'sit' && segs[0].S && seg.len - (seg.travelled ?? 0) < (RAISE.from / body ** 2) * gait.speed;
    const through = seg?.type === 'walk' && !careful && seg.gaps.some((s) => { const past = (seg.travelled ?? 0) - s; return past > -GAP_LONG - RAISE.up * gait.speed && past < GAP_LONG; });
    raised = Math.min(1, Math.max(0, raised + dt / (onto || coming || through ? RAISE.up : -RAISE.down)));
    const yaw = yawOf(group.quaternion), { y } = group.position, soon = 1 - Math.exp(-dt / 0.12);
    if (!raised) { felt = null; return; }
    felt ??= { yaw, y, round: 0, fall: 0 };
    if (dt > 0) felt = { yaw, y, round: felt.round + (wrap(yaw - felt.yaw) / dt - felt.round) * soon, fall: felt.fall + ((y - felt.y) / dt - felt.fall) * soon };
    const up = smooth(raised), stays = up * (onto ? 1 - ramp(segT, seg.settleAt, CROSS) : 1);
    // they come after the body: to the side as it turns, up and down as it gets onto the seat
    const after = (axis, i) => (axis === 'arm.out' ? (i ? 1 : -1) * RAISE.round : axis === 'elbow.in' ? (i ? -1 : 1) * RAISE.round * 0.6 : 0) * felt.round - (axis === 'arm.lift' ? RAISE.fall : 0) * felt.fall;
    limbs.arms.forEach((lift, i) => { for (const [axis, v] of Object.entries(RAISE.at)) {
      const c = axis.replace('arm', lift.split('.')[0]).replace('elbow', lift.split('.')[0].replace('arm', 'elbow'));
      const angle = axis === 'arm.lift' ? v / body : v;
      ch[c] = (ch[c] ?? 0) * (1 - up) + (angle + after(axis, i)) * stays;
    } });
    if (onto && segT >= seg.settleAt + CROSS) raised = 0;
  }

  /** 1 by the seat, 0 well away from it, across the floor. */
  function nearness(seat) {
    return 1 - ramp(Math.hypot(group.position.x - seat.position.x, group.position.z - seat.position.z), BY_SEAT, BY_SEAT * 1.6);
  }

  function legs(fromPose, toPose, s, up = 0) {
    const a = character.pack.poses[fromPose], b = character.pack.poses[toPose];
    character.poseState.legPitch = a.legPitch + (b.legPitch - a.legPitch) * s - up;
    character.poseState.rest = restBetween(a.rest, b.rest, s);
  }

  // Leaning into the move as the arms push off; the hand on the side left behind by the turn (the
  // desk's) stays over the top until the body is clear of it. `over`: that arm (overSide), -1 for none.
  function push(over, lean, held, ch) {
    ch['spine.pitch'] = join.lean * lean;
    limbs.arms.forEach((lift, i) => {
      const out = lift.replace('.lift', '.out');
      if (i !== over) ch[out] = 0.3 * lean;
      else { ch[lift] = OVER.lift * held; ch[out] = OVER.out * held; }
    });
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

const CAREFUL = { turn: 0.7, back: 0.9, slide: 1.5, round: 1, spin: 2.2 };  // with something in hand: onto and off a seat, s of easing into the way as the walk begins, and rad/s it turns at the most
const BACKWARD = 0.7;    // of a step forward
const CROUCH = 0.18; // of a hop's time, before it leaves the ground
const MOVES = ['hop', 'leave', 'sit']; // on or off a seat or bed
const HANDS_STAY = 0.5; // s: how long the hands stay at what they do as the character turns away
const BY_SEAT = 0.35;      // m: a hand held over what is before a seat stays up this near it
const HANDS_OVER = 0.9;  // s: the activity's loop is in (animator.js's crossfade) by then
const OVER = { lift: 1.15, out: -0.35 }; // rad: an arm held over a desk
const LOWER = 0.9;    // s: coming down from there, on the way
// both arms up before the belly: from how many s of walking before the seat, how long that takes, and going back when it turns away; how far they come after
// the body, rad for each rad/s it turns and each m/s it rises; rad. A smaller body is lower against the same chair: its
// arms go higher, and set out sooner by more than its slower steps make up.
const RAISE = { from: 0.6, up: 0.75, down: 0.75, round: 0.08, fall: 0.35, at: { 'arm.lift': 1.05, 'arm.out': -0.3, 'elbow.bend': 0.9, 'elbow.in': 0.5 } };
const HANGS = 0.12;     // m, before the character's scale: as much wider than the trunk is it on each side with its arms hanging
const GAP_ON = 0.3;     // m: a way this near the middle of a gap goes through it
const GAP_LONG = 0.35;  // m before and after its middle that the arms are up
const HURRY = 1.6;      // times the pace of the steps: the fastest the arms swing to be where the feet are
const NEARLY = 0.5;     // steps: from this far off they slow down to the pace of the feet, for their swing is wide again by then
const LESS = 0.6;       // times their swing: what they lose of it a whole step out of time
const HELD_BACK = 1.7;  // steps: this far off, the arms are ahead of the feet
const WAITING = 0.45;   // times the pace of the steps: how they swing until the feet have caught up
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

const TUCK = 2.45;       // s: no quicker than this it goes round with the quilt in its hand
const LOOKS = ['head.yaw', 'spine.yaw', 'gaze.x'];
const VEER = 6;         // 1/s: how hard the body turns to the way it is to face
const THERE = 0.012;    // rad: as good as facing it
const NEXT = 0.01;       // m
const TWIST = [1.0, 1.6]; // rad the hips have turned over a foot that is down: it begins to hold them, and holds them
const SIDELONG = [0.6, 1.5]; // rad off the way it goes: it walks as fast as ever, and not at all
const OFF_FLOOR = 0.05; // m: the feet are carried by the body from there on
const FLIGHT = 1.15;    // of a step a foot is in the air at a run
const PAST = 1;         // m: from where it stands beside the bed, so far it keeps its hands out of the quilt at the foot
// Over the arm of a chair (climb): of a slide without one; where in it (0-1) the body leaves the spot, rises, hops and turns; m over
// the arm and past it before it comes down; m kept back from what is before the seat; rad the knees and
// the hand on that side go up; and m from the far side of the arm that it comes down at.
const CLIMB = { slower: 1.25, off: 0.06, rise: [0, 0.4], hop: [0, 0.62], turn: [0.14, 0.8], over: 0.04, arc: 0.03, past: 0.14, back: 0.04, knees: 0.3, hand: 0.7, clear: 0.56 };
const ON_STEP = 0.12;  // m: how far off the middle of a stool it stands, back or to the side
const OVER_STEP = 0.25; // m: so near the middle of a stool's place, and as high, it is on it
const PAD = 0.12;      // m: as much farther out by a chair that turns, whose seat reaches out in front of it
const CLOSE = 0.05;     // m: no nearer than this to the point beside the seat is another point (the route drops it)
const AHEAD = 0.45;     // m: how far on along the way the head looks
const AIR = 0.65;       // of the turn away from a seat without a swivel, made in the air
const clampTo = (x, m) => Math.max(-m, Math.min(m, x));
// 0 before a, 1 after a + d, eased between
const ramp = (t, a, d) => smooth(Math.min(1, Math.max(0, (t - a) / d)));
const SOON = 1 / 60;    // s: over which the speed of a walk is taken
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
const PIECES = 48;    // to a bend: with fewer, each joint of them is felt at a walk

// The polyline with each inner corner replaced by a quadratic curve that starts `r` before it and
// ends `r` after it (less where a leg is short: half of it, or with `whole.first` and `whole.last` all of that leg),
// in short straight pieces.
const lengthOf = (points) => points.slice(1).reduce((s, p, i) => s + p.distanceTo(points[i]), 0);
function rounded(points, r, whole = {}) {
  if (points.length < 3) return points;
  // a bend may end where the next one begins, or where the way does: twice the same point has no direction to look in
  const out = [points[0]], add = (p) => { if (p.distanceTo(out.at(-1)) > 1e-6) out.push(p); };
  for (let i = 1; i < points.length - 1; i++) {
    const a = points[i - 1], b = points[i], c = points[i + 1];
    const ra = Math.min(r, a.distanceTo(b) / (whole.first && i === 1 ? 1 : 2));
    const rc = Math.min(r, b.distanceTo(c) / (whole.last && i === points.length - 2 ? 1 : 2));
    const p0 = b.clone().lerp(a, ra / a.distanceTo(b)), p2 = b.clone().lerp(c, rc / b.distanceTo(c));
    for (let k = 0; k <= PIECES; k++) {
      const t = k / PIECES;
      add(p0.clone().multiplyScalar((1 - t) ** 2).addScaledVector(b, 2 * t * (1 - t)).addScaledVector(p2, t * t));
    }
  }
  add(points[points.length - 1]);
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
