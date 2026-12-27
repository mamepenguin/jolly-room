// Birds that come to the window, made from the measures of bird-kinds.js: a body covered feather by feather, wings that fold, a tail that fans.
import * as THREE from 'three';
import { makeBody, makeSheet, plumage, quill, step } from './plumage.js';
import { REAL, coats, hue } from './bird-kinds.js';
import { seededRandom } from '../core/random.js';

const { lerp } = THREE.MathUtils;
const mesh = (geo, mat, name) => { const m = new THREE.Mesh(geo, mat); m.name = name; m.raycast = () => {}; return m; };

/** A tube through points [x, y, z][] with a radius at each. */
function tube(points, radii, around = 10) {
  const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p))), n = points.length * 5, geo = new THREE.TubeGeometry(curve, n, 1, around), p = geo.attributes.position, c = new THREE.Vector3();
  for (let i = 0; i <= n; i++) {
    const x = i / n * (radii.length - 1), k = Math.min(radii.length - 2, Math.floor(x)), r = lerp(radii[k], radii[k + 1], x - k);
    curve.getPointAt(i / n, c);
    for (let j = 0; j <= around; j++) { const q = i * (around + 1) + j; p.setXYZ(q, c.x + (p.getX(q) - c.x) * r, c.y + (p.getY(q) - c.y) * r, c.z + (p.getZ(q) - c.z) * r); }
  }
  geo.computeVertexNormals();
  return geo;
}

/** One geometry of several, each in a colour of its own: [geometry, colour][]. */
function joined(parts) {
  const all = { position: [], normal: [], uv: [], color: [] }, index = [];
  for (const [g, color] of parts) {
    const from = all.position.length / 3, c = hue(color);
    for (const k of ['position', 'normal', 'uv']) for (const x of g.attributes[k].array) all[k].push(x);
    for (let i = 0; i < g.attributes.position.count; i++) all.color.push(c.r, c.g, c.b, 1);
    for (const x of g.index.array) index.push(from + x);
  }
  const out = new THREE.BufferGeometry();
  for (const [k, size] of [['position', 3], ['normal', 3], ['uv', 2], ['color', 4]]) out.setAttribute(k, new THREE.Float32BufferAttribute(all[k], size));
  return out.setIndex(index);
}

export const BIRDS = Object.keys(REAL);

/**
 * A bird of `kind` standing on y = 0 with its beak to +z; material(spec) gives a surface.
 * pose({ spread, flap, fan, nod, turn, tilt, pitch, squash, tuck }): spread 0-1 opens the wings, tuck 0-1 draws the legs up and
 * lays the body level as in flight, the rest in rad or shares. over(up): how far (m) under its feet the wall is.
 */
export function makeBird(kind, material) {
  const K = REAL[kind], random = seededRandom(11), body = makeBody(K.line, K.throat, K.dents);
  const object = new THREE.Group(), model = new THREE.Group(), trunk = new THREE.Group(), turn = new THREE.Group();
  object.name = `Bird_${kind}`;
  const paint = (s) => ({ color: '#ffffff', vertexColor: true, ...s });
  const vane = material(paint({ rough: K.gloss ? 0.5 : 0.7, spec: K.gloss ? K.gloss + 0.1 : 0.25, twoSided: true }));
  const V = (x, y, z) => new THREE.Vector3(x, y, z), h = V(0, 0, 0);
  const look = (t, a, p) => K.look(t, a, p, h.set(p.x, p.y - K.head.at[1], p.z - K.head.at[0]).divideScalar(K.head.r));

  // ---- body and small feathers; those of the neck go with the head by their share
  const coat = makeSheet();
  plumage(coat, body, { size: K.size, look, random });
  const skin = mesh(coat.build(), material(paint({ rough: 0.9, ...(K.gloss ? { rough: 0.55, spec: K.gloss, sheen: 0 } : { spec: 0.06, sheen: 0.12 }), twoSided: true })), 'Bird_Body');
  const P = skin.geometry.attributes.position, N = skin.geometry.attributes.normal, rest = { p: P.array.slice(), n: N.array.slice() };
  const neckAt = V(0, K.head.pivot[1], K.head.pivot[0]), lo = body.at(K.head.from, 0), hi = body.at(K.head.to, 0), lo2 = body.at(K.head.from, Math.PI), hi2 = body.at(K.head.to, Math.PI);
  const axisLo = lo.add(lo2).multiplyScalar(0.5), axisHi = hi.add(hi2).multiplyScalar(0.5), up = axisHi.clone().sub(axisLo), span = up.length(); up.divideScalar(span);
  const share = [], q = V(0, 0, 0);
  for (let i = 0; i < P.count; i++) { q.fromArray(rest.p, i * 3).sub(axisLo); const w = step(0, 1, q.dot(up) / span); if (w > 0.001) share.push([i, w]); }
  const turned = new THREE.Quaternion(), had = new THREE.Quaternion(9, 9, 9, 9), m = V(0, 0, 0);
  function bend() {
    if (had.equals(turned)) return;
    had.copy(turned);
    for (const [i, w] of share) {
      q.fromArray(rest.p, i * 3); m.copy(q).sub(neckAt).applyQuaternion(turned).add(neckAt); q.lerp(m, w); P.setXYZ(i, q.x, q.y, q.z);
      q.fromArray(rest.n, i * 3); m.copy(q).applyQuaternion(turned); q.lerp(m, w).normalize(); N.setXYZ(i, q.x, q.y, q.z);
    }
    P.needsUpdate = N.needsUpdate = true;
  }
  trunk.add(skin);

  // ---- head: eyes and beak
  const head = new THREE.Group(); head.position.copy(neckAt);
  const inHead = new THREE.Group(); inHead.position.copy(neckAt).negate(); head.add(inHead); trunk.add(head);
  for (const s of [-1, 1]) {
    const x = body.side(...K.eye.at), at = V(s * (x - K.eye.r * 0.72), K.eye.at[1], K.eye.at[0]), out = V(s, 0.12, 0.42).normalize();
    const eye = mesh(new THREE.SphereGeometry(K.eye.r, 24, 18), material({ color: K.eye.color, rough: 0.4, spec: 0.12 }), 'Bird_Eye'); eye.position.copy(at);
    const lid = mesh(new THREE.TorusGeometry(K.eye.r * 0.82, K.eye.r * 0.17, 8, 28), material({ color: K.eye.lid ?? '#2a211d', rough: 0.8 }), 'Bird_Lid'); lid.position.copy(at).addScaledVector(out, K.eye.r * 0.6); lid.lookAt(lid.position.clone().add(out));
    const light = mesh(new THREE.SphereGeometry(K.eye.r * 0.2, 10, 8), material({ color: '#ffffff', rough: 0.4 }), 'Bird_Eye_Light'); light.position.copy(at).add(V(s * 0.62, 0.6, 0.5).normalize().multiplyScalar(K.eye.r * 0.88));
    inHead.add(eye, lid, light);
    if (K.eye.long) {
      // longer from front to back than it is high, and the rim goes with it: it lies on the eye, square to the skin
      const { t, a } = body.find(...K.eye.at), n = body.normal(t, a), frame = new THREE.Group();
      frame.position.copy(body.at(t, a)).addScaledVector(n, -K.eye.r * K.eye.deep); n.x *= s; frame.position.x *= s;
      frame.lookAt(frame.position.clone().add(n)); frame.scale.x = K.eye.long;
      light.position.copy(frame.position).add(V(s * 0.62, 0.6, 0.5).normalize().multiplyScalar(K.eye.r * 0.9)); eye.position.set(0, 0, 0); inHead.remove(lid);
      // only what the rim holds of the eye: the rest would show behind it where the head curves away
      eye.geometry = new THREE.SphereGeometry(K.eye.r, 28, 14, 0, 2 * Math.PI, 0, Math.asin(K.eye.ring.r) + 0.08).rotateX(Math.PI / 2);
      const { color, r, thick, out: far } = K.eye.ring, ring = mesh(new THREE.TorusGeometry(K.eye.r * r, K.eye.r * thick, 10, 36), material({ color, rough: 0.9, spec: 0.05 }), 'Bird_Eye_Ring');
      ring.position.z = K.eye.r * far; ring.scale.z = 2.2; frame.add(eye, ring); inHead.add(frame);
    } else if (K.eye.ring) {
      // laid on the skin all the way round, as it is of small feathers
      const { color, r, thick } = K.eye.ring, [ez, ey] = K.eye.at;
      const round = Array.from({ length: 17 }, (_, i) => { const w = i / 16 * 2 * Math.PI, z = ez + Math.cos(w) * K.eye.r * r, y = ey + Math.sin(w) * K.eye.r * r; return [s * (body.side(z, y) + 0.015), y, z]; });
      inHead.add(mesh(tube(round, [K.eye.r * thick, K.eye.r * thick], 8), material({ color, rough: 0.9, spec: 0.05 }), 'Bird_Eye_Ring'));
    }
  }
  const B = K.beak, bill = makeSheet();
  // an upper and a lower half that meet in a line; the ridge above curves down to the tip
  for (const over of [true, false]) {
    const long = B.long * (over ? 1 : 0.93), deep = B.deep * (over ? 1 : 0.72);
    bill.grid(16, 12, (i, j, p, n) => {
      const u = i / 16, a = (j / 12 - 0.5) * Math.PI, r = Math.pow(1 - u, B.full ?? 0.8), hook = (B.hook ?? 0.12) * B.deep * (u * long / B.long) ** 3 * 2;
      p.set(Math.sin(a) * B.wide * r * (over ? 1 : 0.86), (over ? 1 : -1) * Math.cos(a) * deep * r - hook + (over ? 0.012 : -0.012) * (1 - u), u * long - 0.25);
      n.set(Math.sin(a), (over ? 1 : -1) * Math.cos(a), 0.3).normalize();
    }, (i, j) => coats(over ? B.color : B.under ?? B.color, [B.pale ?? '#6a5f58', (over ? 0 : 0.35) + step(0.3, 0, i / 16) * 0.2], [B.cere ?? '#000000', B.cere ? step(0.58, 0.52, i / 16) : 0]));
  }
  const beak = mesh(bill.build(true), material(paint({ rough: 0.5, spec: 0.25, twoSided: true })), 'Bird_Beak');
  beak.position.set(0, B.at[1], B.at[0]); beak.rotation.x = B.drop; inHead.add(beak);

  // ---- folded wings, laid along the side: placed by how far along the wing and across it
  const W = K.wing, az = W.to[0] - W.from[0], ay = W.to[1] - W.from[1], al = Math.hypot(az, ay), A = [az / al, ay / al], C = [A[1], -A[0]];
  const wings = makeSheet();
  const lay = (s, a, b, lift, p) => {
    const z = W.from[0] + A[0] * a + C[0] * b, y = W.from[1] + A[1] * a + C[1] * b + (W.rise ?? 0) * Math.max(0, a - 4), over = Math.max(0, a - 3.2);
    const least = Math.max(0.28, 1.2 - over * 0.22 - Math.max(0, b) * 0.35), sk = body.hug(z, y, W.rise ? step(3.6, 6.4, a) : 0);
    p.set(s * (Math.sqrt(sk.x * sk.x + least * least * step(1.6, 3.6, a)) - 0.1 + (0.12 + lift) * step(-0.35, 0.75, a) * sk.out), sk.y + (0.06 + lift * 0.5) * step(0, 1.2, a) * (1 - sk.out) * -A[0], sk.z + (0.06 + lift * 0.5) * step(0, 1.2, a) * (1 - sk.out) * A[1]);
  };
  for (const s of [-1, 1]) {
    const feather = (r, t, lift, width, colour, more = {}) => {
      const j = more.loose ?? 0.05, da = t[0] - r[0] + (random() - 0.5) * j * 4, db = t[1] - r[1] + (random() - 0.5) * j * 2, l = Math.hypot(da, db), tone = 0.94 + random() * 0.12;
      quill(wings, { width, colour: (u, v) => colour(u, v).multiplyScalar(tone * (Math.abs(v) < 0.1 ? 0.8 : 1)), ...more, place: (u, v, p, dip) => lay(s, r[0] + da * u - db / l * v, r[1] + db * u + da / l * v, lift + dip + 0.05 * Math.sin(u * Math.PI), p) });
    };
    const fan = (F, lift, each) => { for (let i = 0; i < F.n; i++) feather([F.a[0] - i * 0.05, F.a[1] + i * 0.08], [F.b[0] + F.step[0] * i, F.b[1] + F.step[1] * i], lift + i * each, F.width, F.colour, { lead: 0.42, point: F.point ?? 0.3 }); };
    fan(W.primary, 0.01, 0.012); fan(W.secondary, 0.09, 0.012); fan(W.tertial, 0.16, 0.022);
    const row = (F, lift, a0 = F.a[0], shift = 0) => { for (let i = 0; i < F.n; i++) { const f = (i + shift) / (F.n - 1), b = F.a[1] + F.across * f, a = a0 + Math.sin(f * Math.PI) * 0.18 + f * 0.12; feather([a, b], [a + F.long, b + 0.1 * (0.5 - f)], lift + i * 0.012, F.width, F.colour, { lead: 0.5, point: 0.3 }); } };
    row(W.greater, 0.22); row(W.median, 0.27);
    for (let k = W.lesser.rows - 1; k >= 0; k--) row(W.lesser, 0.29 + (W.lesser.rows - k) * 0.02, W.lesser.a[0] + k * 0.36, (k % 2) * 0.5);
    // the feathers of the shoulder lie over the top of the wing
    if (W.scapular) for (let k = 3; k >= 0; k--) for (let i = 0; i < 5; i++) feather([W.scapular.a[0] + k * 0.6 + i * 0.2, W.scapular.a[1] - i * 0.3], [W.scapular.a[0] + k * 0.6 + i * 0.2 + W.scapular.long, W.scapular.a[1] - i * 0.32], 0.3 + (2 - k) * 0.03 - i * 0.02, W.scapular.width, random() < 0.45 ? W.scapular.colour : W.scapular.plain, { lead: 0.5, point: 0.45, loose: 0.12 });
  }
  const folded = mesh(wings.build(true), vane, 'Bird_Wing'); trunk.add(folded);

  // ---- open wings: an arm that is drawn in, and a hand that folds back at the wrist
  const O = W.open, back = Math.PI / 2;
  const opened = [-1, 1].map((s) => {
    const shoulder = new THREE.Group(), arm = new THREE.Group(), hand = new THREE.Group(), near = makeSheet(), far = makeSheet();
    shoulder.position.set(s * O.out, W.from[1] - 0.1, W.from[0] - 0.7);
    const put = (sheet, x, z, ang, long, width, lift, F, point) => {
      const c = Math.cos(ang), n = Math.sin(ang);
      quill(sheet, { width, point, lead: 0.4, colour: (u, v) => F.colour(u, v).multiplyScalar(Math.abs(v) < 0.1 ? 0.8 : 1), place: (u, v, p, dip) => p.set(s * (x + c * u * long - n * v), lift + dip + 0.2 * Math.sin(u * Math.PI), z - n * u * long - c * v) }, 8);
    };
    for (let i = 0; i < 6; i++) put(near, 0.2 + i * O.arm / 6, 0.5, back - 0.02 - i * 0.03, O.secondary * (0.92 + i * 0.015), O.width, i * 0.012, W.secondary, 0.2);
    for (let i = 0; i < 9; i++) put(near, 0.1 + i * O.arm / 8, 0.7, back - 0.05 - i * 0.03, O.secondary * 0.48, O.width * 0.75, 0.24 + i * 0.01, W.greater, 0.3);
    for (let i = 0; i < 9; i++) put(near, i * O.arm / 8, 0.85, back - 0.05 - i * 0.03, O.secondary * 0.3, O.width * 0.7, 0.32 + i * 0.01, W.median, 0.3);
    for (const [row, z] of [[0, 1.05], [1, 1.3]]) for (let i = 0; i < 10; i++) put(near, -0.1 + i * O.arm / 9, z, back - 0.05 - i * 0.03, O.secondary * 0.24, O.width * 0.6, 0.38 + row * 0.04 + i * 0.008, W.lesser, 0.3);
    for (let i = 0; i < 9; i++) { const f = i / 8; put(far, i * 0.13, 0.5, lerp(back - 0.24, O.pointed ? 0.38 : 0.16, f), O.primary * (O.pointed ? lerp(0.38, 1, f ** 1.2) : 0.7 + 0.3 * Math.sin((0.22 + f * 0.55) * Math.PI)), O.width * 0.95, 0.09 + i * 0.012, W.primary, 0.35); }
    for (let i = 0; i < 6; i++) put(far, i * 0.2, 0.75, lerp(back - 0.3, 0.25, i / 5), O.secondary * 0.5, O.width * 0.6, 0.26 + i * 0.01, W.greater, 0.3);
    const lead = `#${W.lesser.colour(0, 0).getHexString()}`, bone = (pts, r) => joined([[tube(pts, r), lead]]), fluff = material(paint({ rough: 0.9, spec: 0.06 }));
    arm.add(mesh(near.build(true), vane, 'Bird_Wing_Arm'), mesh(bone([[0, 0.1, 0.9], [s * O.arm * 0.5, 0.18, 1.2], [s * O.arm, 0.14, 1.0]], [0.42, 0.34, 0.26]), fluff, 'Bird_Arm'));
    hand.add(mesh(far.build(true), vane, 'Bird_Wing_Hand'), mesh(bone([[-s * 0.1, 0.14, 1.0], [s * 0.9, 0.16, 0.85], [s * 2.2, 0.14, 0.45]], [0.26, 0.2, 0.04]), fluff, 'Bird_Hand'));
    shoulder.add(arm, hand); trunk.add(shoulder);
    return { s, shoulder, arm, hand };
  });

  // ---- tail
  const T = K.tail, tail = new THREE.Group(); tail.position.set(0, T.at[1], T.at[0]); tail.rotation.x = Math.PI - T.drop;
  const quills = [];
  for (let i = 0; i < 6; i++) for (const s of [-1, 1]) {
    const out = s * (5 - i + 0.5) / 5.5, sheet = makeSheet(), long = T.long * (1 - T.notch * 0.2 * (1 - Math.abs(out))) + (T.streamer && i === 0 ? T.streamer : 0);
    quill(sheet, { width: T.width, lead: s > 0 ? 0.6 : 0.4, point: T.streamer && i === 0 ? 0.6 : 0.16, colour: (u, v) => T.colour(out, u, v).multiplyScalar(Math.abs(v) < 0.1 ? 0.75 : 1), place: (u, v, p, dip) => p.set(v, -dip + i * 0.022 + 0.04 * u, u * long) });
    const f = mesh(sheet.build(true), vane, 'Bird_Tail'); f.userData.out = out; f.position.x = out * 0.3; tail.add(f); quills.push(f);
  }
  trunk.add(tail);

  // ---- legs
  const G = K.leg, limbs = [], x0 = G.apart;
  for (const s of [-1, 1]) {
    const x = s * x0, foot = V(s * (x0 + 0.1), G.foot[1], G.foot[0]), k = G.thick;
    limbs.push([tube([[x * 0.95, G.hip[1] + 0.5, G.hip[0] + 0.4], [x, G.hip[1] - 0.1, G.hip[0]], [x, G.heel[1], G.heel[0]]], [0.8, 0.55, k * 1.6]), G.thigh]);
    limbs.push([tube([[x, G.heel[1] + 0.1, G.heel[0]], [x * 1.03, (G.heel[1] + foot.y) / 2, (G.heel[0] + foot.z) / 2 - 0.03], foot.toArray()], [k * 1.2, k * 0.85, k]), G.color]);
    // three toes before and one behind, thicker at the joints
    for (const [a, l] of [[-0.5, 0.85], [0, 1.08], [0.5, 0.9], [Math.PI, 0.72]]) {
      const c = Math.cos(a + s * 0.12), n = Math.sin(a + s * 0.12), t = G.toe * l, pt = (d, y) => [foot.x + n * d, y, foot.z + c * d];
      limbs.push([tube([pt(0, foot.y), pt(t * 0.3, k * 1.15), pt(t * 0.55, k * 0.95), pt(t * 0.8, k * 0.85), pt(t, k * 0.7)], [k * 0.95, k * 0.72, k * 0.85, k * 0.66, k * 0.6], 7), G.color]);
      limbs.push([tube([pt(t * 0.96, k * 0.85), pt(t * 1.16, k * 0.95), pt(t * 1.32, k * 0.15)], [k * 0.5, k * 0.36, k * 0.04], 5), G.nail ?? '#2b2320']);
    }
  }
  const legs = mesh(joined(limbs), material(paint({ rough: 0.6, spec: 0.3 })), 'Bird_Legs');

  turn.position.set(0, K.centre[1] - K.low, K.centre[0]); trunk.position.set(0, -K.centre[1], -K.centre[0]); turn.add(trunk);
  model.add(turn, legs); model.scale.setScalar(K.scale);
  const dark = new THREE.CircleGeometry(1, 40).rotateX(-Math.PI / 2), c = new Float32Array(dark.attributes.position.count * 4); c[0] = 0.8;
  dark.setAttribute('color', new THREE.BufferAttribute(c, 4));
  const shade = mesh(dark, material({ color: '#0d0908', vertexColor: true, fade: true, rough: 1, spec: 0 }), 'Bird_Shade');
  object.add(model, shade);

  function pose({ spread = 0, flap = 0, fan = 0, nod = 0, turn: yaw = 0, tilt = 0, pitch = 0, squash = 0, tuck = 0 }) {
    head.rotation.set(nod + K.up * (1 - tuck) - K.lean * 0.6 * tuck, yaw, tilt, 'YXZ'); turned.copy(head.quaternion); bend();
    turn.rotation.x = K.lean * tuck - K.up * (1 - tuck) - pitch;
    tail.rotation.x = Math.PI - T.drop - K.up * 1.25 * (1 - tuck);
    // laid on the back the two are as large as each other
    folded.visible = spread < 0.34;
    // the last of the way the open wing sinks into the side, over the folded one, so that neither is seen to come or go
    const sunk = 1 - step(0, 0.34, spread);
    for (const { s, shoulder, arm, hand } of opened) {
      const k = lerp(0.42, 1, spread);
      shoulder.visible = spread > 0.015; shoulder.position.x = s * O.out * (1 - 0.45 * sunk); shoulder.scale.setScalar(1 - 0.55 * sunk);
      arm.scale.x = k; hand.position.x = s * O.arm * k; hand.rotation.y = s * (1 - spread) * 1.2; hand.scale.setScalar(lerp(0.75, 1, spread));
      shoulder.rotation.set(-K.lean * spread, 0, s * (flap * spread - (1 - spread) * 0.95 - 0.5 * sunk), 'YXZ');
    }
    for (const f of quills) f.rotation.y = f.userData.out * (0.045 + fan * 0.42);
    legs.position.y = 1.6 * tuck; legs.visible = tuck < 0.7;
    // the feathers lie flat in flight
    const slim = 1 - 0.2 * tuck;
    turn.scale.set((1 + squash * 0.5) * slim, (1 - squash) * slim, 1 + squash * 0.5);
  }
  const top = K.head.at[1] + K.head.r - K.low;
  function over(up) {
    const k = Math.max(0, 1 - up / 0.25);
    shade.visible = k > 0; shade.position.y = 0.002 - up; shade.scale.set((2.3 + 1.2 * k) * K.scale, 1, (2.2 + 2.6 * k) * K.scale);
  }
  pose({}); over(0);
  return { object, height: top * K.scale, pose, over };
}
