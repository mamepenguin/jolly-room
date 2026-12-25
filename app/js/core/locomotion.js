import * as THREE from 'three';
import { anchorTransform, standTransform, setPoseParts } from './pose.js';

// Walking from place to place. The room pack gives the floor: where to stand beside each place, one
// open point routes pass, and the pairs of places with a clear straight line between them
// ("walk": { "floorY", "stand": { place: [x, z] }, "hub": [x, z], "direct"?: [[place, place]],
// "perch"?: { place: { "at": [x, y, z], "yaw": deg } }, "face"?: { place: deg }, "via"?: { place: [[x, z], ...] } }),
// a perch being a seat on the way in and out. A place can also be stood at (a pose of kind "stand"):
// its floor point, facing "face". "via" are points a route to or from the place passes (in that
// order on the way in), where the straight line or the hub would cross furniture.
// The behaviour pack gives the gait ("walk": { speed m/s, stepRate steps/s, ease s, turnRate rad/s,
// legSwing, armSwing, roll, twist, bounce, sink (rad or m), hop: { time s, height m, sink m, settle s } };
// settle: lying down from a perch or sitting up to it).
// A route: hop off the seat or bed, turn, walk via the hub, turn, hop on. A new goal while walking
// slows to a stop and turns from there; a new goal mid-hop waits for the landing.

const UP = new THREE.Vector3(0, 1, 0);
const smooth = (x) => x * x * (3 - 2 * x);
const yawTo = (a, b) => Math.atan2(b.x - a.x, b.z - a.z);
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

/** limbs: the character's rig.walk, { legs: [left, right], arms: [left, right] } channels */
export function makeWalker({ character, group, room, gait, limbs }) {
  const W = room.pack.walk;
  const scale = group.scale.x;
  const floor = (xz) => new THREE.Vector3(xz[0], W.floorY, xz[1]);
  const stride = gait.speed / gait.stepRate;
  let segs = [];
  let seg = null;
  let segT = 0;
  let phase = 0;          // gait phase, rad; one step per pi
  let at = null;          // { place, pose, perched? } where the character is placed, null while moving
  let pending = null;     // a goal that waits for a hop to land
  let landT = Infinity;   // seconds since the last landing
  let onArrive = null;
  let goal = null;        // where the current route ends
  let amp = 0;            // gait amplitude, eased toward each segment's
  let speed = 0, heading = null; // of the last walk step, m/s and unit vector

  const yawOf = (q) => new THREE.Euler().setFromQuaternion(q, 'YXZ').y;
  const standing = (pose) => character.pack.poses[pose].kind === 'stand';
  const faceOf = (place) => THREE.MathUtils.degToRad(W.face?.[place] ?? 0);
  // where a pose at a place puts the group
  const restAt = (place, pose) => (standing(pose)
    ? standTransform(character, scale, floor(W.stand[place]), faceOf(place))
    : anchorTransform(character, scale, room.places[place], pose));
  const viaOf = (place) => (W.via?.[place] ?? []).map(floor);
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
    return { type: 'turn', fromYaw, toYaw: fromYaw + wrap(toYaw - fromYaw), dur: 0.25 + d / gait.turnRate };
  }
  function walk(corners) {
    const points = rounded(corners, CORNER);
    const len = points.slice(1).reduce((s, p, i) => s + p.distanceTo(points[i]), 0);
    const e = Math.min(gait.ease, len / gait.speed);
    return { type: 'walk', points, len, e, dur: len / gait.speed + e };
  }

  // A perch: where the character sits on the way into a pose it cannot hop straight into (the
  // edge of a bed before lying down), facing `yaw` degrees.
  const perchPose = Object.keys(character.pack.poses).find((n) => character.pack.poses[n].kind === 'seat');
  function perchOf(place) {
    const P = W.perch?.[place];
    if (!P) return null;
    const o = new THREE.Object3D();
    o.position.set(...P.at);
    o.rotation.y = THREE.MathUtils.degToRad(P.yaw);
    o.updateMatrixWorld(true);
    return { yaw: o.rotation.y, at: anchorTransform(character, scale, o, perchPose) };
  }
  const SETTLE = { soft: true, arc: 0.03 }; // lying down from the perch, or sitting up to it
  // sitting on a perch between hops: a new goal then starts from there, not from the floor
  const perched = (place) => () => { at = { place, pose: perchPose, perched: true }; };

  /** Builds the segments from where the character is to a place. */
  function plan(to) {
    const out = [];
    const stand = character.pack.poses.stand ? 'stand' : null;
    let pos, yaw;
    if (at?.perched && at.place === to.place) {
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
      const first = floor(W.stand[at.place]);
      const away = perch ? perch.yaw : yawTo(first, floor(W.hub));
      out.push(hop(from, standTransform(character, scale, first, away), fromPose, stand));
      pos = first; yaw = away;
    } else {
      pos = group.position.clone().setY(W.floorY);
      yaw = yawOf(group.quaternion);
    }
    const last = floor(W.stand[to.place]);
    // close to the hub is in its open floor already; a detour to it would be a tight turn
    // the same place in another pose (off the bed to stand beside it) is no walk through the hub
    const straight = (at && (at.place === to.place || (W.direct ?? []).some((pair) => pair.includes(at.place) && pair.includes(to.place))))
      || (!at && pos.distanceTo(floor(W.hub)) < 2 * CORNER);
    const leave = at ? viaOf(at.place).reverse() : [];
    const enter = viaOf(to.place);
    // between two places behind the same detour, it is not walked out and back
    if (straight) while (leave.length && enter.length && leave.at(-1).distanceTo(enter[0]) < 0.05) { leave.pop(); enter.shift(); }
    const pts = [pos, ...leave, ...(straight ? [] : [floor(W.hub)]), ...enter, last]
      .filter((p, i, a) => i === 0 || p.distanceTo(a[i - 1]) > 0.05);
    if (pts.length > 1) {
      out.push(turn(yaw, yawTo(pts[0], pts[1])));
      out.push(walk(pts));
      yaw = yawTo(pts[pts.length - 2], pts[pts.length - 1]);
    }
    const landed = { onEnd: () => { at = to; } };
    if (standing(to.pose)) {
      out.push({ ...turn(yaw, faceOf(to.place)), ...landed });
      return out;
    }
    const target = restAt(to.place, to.pose);
    const perch = character.pack.poses[to.pose].kind !== 'seat' && perchOf(to.place);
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
    out.push(hop(standTransform(character, scale, last, facing), target, stand, to.pose, landed));
    return out;
  }

  function startSeg() {
    seg = segs.shift() ?? null;
    segT = 0;
    if (!seg) {
      const cb = onArrive;
      onArrive = null;
      cb?.();
      return;
    }
    if (seg.type === 'hop') {
      if (at) at = null;
      setPoseParts(character, seg.fromPose);
    }
    if (seg.type === 'turn' || seg.type === 'walk') setPoseParts(character, 'stand');
  }

  return {
    /** Places the character at once (first load, or a test asking for rest). */
    place(to) {
      segs = []; seg = null; pending = null; onArrive = null;
      const t = restAt(to.place, to.pose);
      group.position.copy(t.position);
      group.quaternion.copy(t.quaternion);
      setPoseParts(character, to.pose);
      at = to;
      goal = to;
      landT = Infinity;
      amp = 0; speed = 0;
    },
    /** Walks to a place; `arrived` runs on landing there. */
    goTo(to, arrived) {
      goal = to;
      onArrive = arrived;
      if (at && at.place === to.place && at.pose === to.pose && !seg) { onArrive = null; arrived?.(); return; }
      if (seg?.type === 'hop' || seg?.type === 'stop') { pending = to; return; }
      if (seg?.type === 'walk' && speed > 0.02) {
        pending = to;
        segs = [];
        seg = stop();
        segT = 0;
        return;
      }
      segs = plan(to);
      startSeg();
    },
    get moving() { return Boolean(seg) || Boolean(pending); },
    /** The kind of the current segment: hop, turn, walk, stop, or null when placed. */
    get segment() { return seg?.type ?? null; },
    get at() { return at?.place ?? null; },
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
        segT += dt;
        const u = Math.min(1, segT / seg.dur);
        if (seg.type === 'hop') {
          // a crouch first, then the jump: the group leaves once the crouch is half done
          const lead = seg.soft ? 0 : CROUCH;
          const s = smooth(Math.max(0, (u - lead) / (1 - lead)));
          group.position.lerpVectors(seg.from.position, seg.to.position, s);
          // weight: a drop speeds up as it falls, a climb slows as it tops out
          const y0 = seg.from.position.y, dy = seg.to.position.y - y0;
          const f = seg.soft ? s : dy < 0 ? s * s : 1 - (1 - s) ** 1.6;
          group.position.y = y0 + dy * f + Math.sin(Math.PI * s) * seg.arc;
          group.quaternion.slerpQuaternions(seg.from.quaternion, seg.to.quaternion, s);
          const a = character.pack.poses[seg.fromPose].legPitch, b = character.pack.poses[seg.toPose].legPitch;
          character.poseState.legPitch = a + (b - a) * s;
          // crouch before leaving the ground
          if (!seg.soft) ch['body.y'] = -gait.hop.sink * Math.sin(Math.PI * Math.min(1, u / (2 * CROUCH))) ** 2;
        } else if (seg.type === 'turn') {
          const s = smooth(u);
          group.quaternion.setFromAxisAngle(UP, seg.fromYaw + (seg.toYaw - seg.fromYaw) * s);
          phase += dt * gait.stepRate * Math.PI * 0.6 * Math.sin(Math.PI * u);
          k = 0.5 * Math.sin(Math.PI * u);
        } else if (seg.type === 'stop') {
          const e = seg.dur, t = Math.min(segT, e);
          const d = seg.v0 * (t - rampOf(t, e));
          const before = seg.travelled ?? 0;
          seg.travelled = d;
          phase += ((d - before) / stride) * Math.PI;
          const p = seg.from.clone().addScaledVector(seg.dir, d);
          group.position.set(p.x, standTransform(character, scale, p.setY(W.floorY), 0).position.y, p.z);
          k = seg.k0 * (1 - smooth(u));
        } else {
          // eased start and stop: speed ramps over `ease` seconds at each end
          const e = seg.e, T = seg.dur, t = segT;
          const v = (x) => (x < e ? smooth(x / e) : x > T - e ? smooth(Math.max(0, (T - x) / e)) : 1);
          const d = Math.min(seg.len, distanceAt(t, T, e) * seg.len);
          const before = seg.travelled ?? 0;
          seg.travelled = d;
          phase += ((d - before) / stride) * Math.PI;
          const { p, dir } = along(seg.points, d);
          speed = dt > 0 ? (d - before) / dt : 0;
          heading = dir ?? heading;
          group.position.set(p.x, group.position.y, p.z);
          group.position.y = standTransform(character, scale, p, 0).position.y;
          if (dir) {
            const target = Math.atan2(dir.x, dir.z);
            const cur = yawOf(group.quaternion);
            group.quaternion.setFromAxisAngle(UP, cur + wrap(target - cur) * Math.min(1, dt * gait.turnRate * 2));
          }
          k = v(t);
        }
        if (u >= 1) {
          const done = seg;
          if (done.type === 'hop') {
            setPoseParts(character, done.toPose);
            if (!done.soft) landT = 0;
          }
          done.onEnd?.();
          if (done.type !== 'walk') speed = 0;
          if ((done.type === 'hop' || done.type === 'stop') && pending) {
            const goal = pending;
            pending = null;
            segs = plan(goal);
          }
          startSeg();
        }
      }
      // the gait fades in and out instead of switching with the segment
      amp += (k - amp) * (1 - Math.exp(-dt / 0.15));
      if (amp > 1e-3) {
        for (const [c, v] of Object.entries(gaitChannels(phase, amp))) ch[c] = (ch[c] ?? 0) + v;
      }
      // settle after landing: sink and come back up, softly
      if (landT < 0.8) ch['body.y'] = (ch['body.y'] ?? 0) - gait.hop.sink * Math.sin(Math.PI * landT / 0.8) ** 2;
      return ch;
    },
  };

  function gaitChannels(ph, k) {
    const s = Math.sin(ph), c = Math.cos(ph);
    return {
      // each leg forward as the arm on its side goes back
      [limbs.legs[0]]: gait.legSwing * s * k,
      [limbs.legs[1]]: -gait.legSwing * s * k,
      [limbs.arms[0]]: -gait.armSwing * s * k,
      [limbs.arms[1]]: gait.armSwing * s * k,
      'body.roll': gait.roll * c * k,
      'body.yaw': gait.twist * s * k,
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

const CROUCH = 0.18; // of a hop's time, before it leaves the ground
const CORNER = 0.35; // m: how far before and after a turn of the route it bends

// The polyline with each inner corner replaced by a quadratic curve that starts `r` before it and
// ends `r` after it (less where a leg is short), in short straight pieces.
function rounded(points, r) {
  if (points.length < 3) return points;
  const out = [points[0]];
  for (let i = 1; i < points.length - 1; i++) {
    const a = points[i - 1], b = points[i], c = points[i + 1];
    const ra = Math.min(r, a.distanceTo(b) / 2), rc = Math.min(r, b.distanceTo(c) / 2);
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
