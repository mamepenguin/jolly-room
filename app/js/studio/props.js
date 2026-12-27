// Things the character picks up (pack.json "props"), modelled in code because their parts move.
//   { shape, at: [x, y, z] (world, at rest) | on: { place, kind: "seat"|"stand", offset: [right, up, forward] },
//     rot: [x, y, z]°, grip: [x, y, z] the point a hand holds, clear?: m it rises on the way to the hand,
//     ...the shape's own keys }
// A shape is one of SHAPES, or of the pack's own "shapes": "shapes.js", a file beside pack.json that imports nothing:
//   export const shapes = { name(P, { THREE, mesh(geometry, material, name), turned([[r, y], ...]), roundBox(w, h, d, r?), material }) {
//     return { object, parts?: { name: (0-1) => void }, tick?: () => void, steam?: [x, y, z] }; } };
// A material is a name of materials.json or an inline spec of the same form.
import * as THREE from 'three';
import { ownBox } from './contact.js';

const deg = (v) => v.map(THREE.MathUtils.degToRad);
const DROP = 0.4;
const DOWN = new THREE.Vector3(0, -1, 0);

/** Is it drawn, that is, is nothing above it in the tree hidden? */
const shown = (o) => { for (let p = o; p; p = p.parent) if (!p.visible) return false; return true; };

/**
 * The triangles of these meshes that reach into a box in the world, as meshes a ray meets exactly as it meets the whole ones there.
 * A ray tries every triangle of a mesh, and a room has hundreds of thousands of them.
 */
export function within(meshes, box) {
  const local = new THREE.Box3(), inv = new THREE.Matrix4(), v = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()], tri = new THREE.Box3();
  return meshes.flatMap((o) => {
    if (o.isInstancedMesh || o.isSkinnedMesh || o.morphTargetInfluences?.length || Array.isArray(o.material)) return [o];
    const g = o.geometry, pos = g.attributes.position;
    if (!g.boundingBox) g.computeBoundingBox();
    local.copy(box).applyMatrix4(inv.copy(o.matrixWorld).invert());
    if (!local.intersectsBox(g.boundingBox)) return [];
    const index = [], n = g.index?.count ?? pos.count;
    for (let i = 0; i + 2 < n; i += 3) {
      const abc = [0, 1, 2].map((k) => (g.index ? g.index.getX(i + k) : i + k));
      abc.forEach((a, k) => v[k].fromBufferAttribute(pos, a));
      if (tri.setFromPoints(v).intersectsBox(local)) index.push(...abc);
    }
    if (!index.length) return [];
    const part = new THREE.Mesh(new THREE.BufferGeometry().setAttribute('position', pos).setIndex(index), o.material);
    part.geometry.boundingSphere = g.boundingSphere ?? (g.computeBoundingSphere(), g.boundingSphere);
    part.matrixWorld.copy(o.matrixWorld);
    return [part];
  });
}

/**
 * Lays an object on what is under it: turned to the slope of the ground beneath its footprint and let into
 * it as far as a soft thing gives. Flat ground leaves it level.
 */
function settle(o, solid) {
  const box = ownBox(o);
  const ray = new THREE.Raycaster(), p = new THREE.Vector3(), hits = [];
  const near = box.clone().applyMatrix4(o.matrixWorld);
  near.min.y = o.position.y - 0.10; near.max.y = o.position.y + 0.08;
  const under = within(solid, near);
  for (let i = 0; i <= 4; i++) for (let j = 0; j <= 4; j++) {
    p.set(THREE.MathUtils.lerp(box.min.x, box.max.x, i / 4), 0, THREE.MathUtils.lerp(box.min.z, box.max.z, j / 4)).applyMatrix4(o.matrixWorld);
    ray.set(p.setY(o.position.y + 0.06), DOWN); ray.far = 0.14;
    const h = ray.intersectObjects(under, false)[0];
    if (h) hits.push(h.point);
  }
  if (hits.length < 12) return;                                       // it overhangs: leave it as it was put
  // the plane of least squares, y = a + b dx + c dz
  const m = hits.reduce((s, h) => s.add(h), new THREE.Vector3()).divideScalar(hits.length);
  let xx = 0, xz = 0, zz = 0, xy = 0, zy = 0;
  for (const h of hits) { const x = h.x - m.x, y = h.y - m.y, z = h.z - m.z; xx += x * x; xz += x * z; zz += z * z; xy += x * y; zy += z * y; }
  const det = xx * zz - xz * xz, sx = (xy * zz - zy * xz) / det, sz = (zy * xx - xy * xz) / det;
  const up = new THREE.Vector3(-sx, 1, -sz).normalize();
  o.quaternion.premultiply(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), up));
  const bumps = hits.map((h) => h.y - (m.y + sx * (h.x - m.x) + sz * (h.z - m.z))).sort((a, c) => a - c);
  o.position.y = m.y + sx * (o.position.x - m.x) + sz * (o.position.z - m.z) + bumps[Math.floor(bumps.length * 0.7)];
}

const mesh = (geo, mat, name) => { const m = new THREE.Mesh(geo, mat); m.name = name; return m; };
const turned = (pts, seg = 32) => new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), seg);

/** A box with rounded edges; `r` is limited by the thinnest side. */
function roundBox(w, h, d, r = 0.004, seg = 3) {
  const rr = Math.min(r, w / 2, h / 2, d / 2) * 0.999;
  const g = new THREE.BoxGeometry(1, 1, 1, seg * 2 + 1, seg * 2 + 1, seg * 2 + 1);
  const p = g.attributes.position, n = g.attributes.normal, v = new THREE.Vector3(), c = new THREE.Vector3(), half = new THREE.Vector3(w / 2, h / 2, d / 2);
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    // the outer rows of the lattice make the round, the one middle span the flat
    const place = (t, hf) => { const k = Math.round((t + 0.5) * (seg * 2 + 1)); return k <= seg ? -hf + rr * (1 - Math.cos((k / seg) * Math.PI / 2)) : hf - rr * (1 - Math.cos(((seg * 2 + 1 - k) / seg) * Math.PI / 2)); };
    v.set(place(v.x, half.x), place(v.y, half.y), place(v.z, half.z));
    c.set(THREE.MathUtils.clamp(v.x, -half.x + rr, half.x - rr), THREE.MathUtils.clamp(v.y, -half.y + rr, half.y - rr), THREE.MathUtils.clamp(v.z, -half.z + rr, half.z - rr));
    const o = v.clone().sub(c);
    if (o.lengthSq() < 1e-14) o.fromBufferAttribute(n, i);
    o.normalize();
    p.setXYZ(i, c.x + o.x * rr, c.y + o.y * rr, c.z + o.z * rr); n.setXYZ(i, o.x, o.y, o.z);
  }
  return g;
}

export const SHAPES = {
  // along +z, the bowl at the far end, its back on y = 0
  spoon(P, m) {
    const L = P.length, r = P.bowl, mat = m(P.material);
    const g = new THREE.Group();
    const path = new THREE.CatmullRomCurve3([[0, 0.004, 0], [0, 0.005, L * 0.25], [0, 0.007, L * 0.55], [0, 0.009, L - r * 2.2], [0, 0.003, L - r * 1.7]].map((p) => new THREE.Vector3(...p)));
    const handle = mesh(new THREE.TubeGeometry(path, 28, 0.0046, 10), mat, 'Spoon_Handle');
    const hp = handle.geometry.attributes.position;
    for (let i = 0; i < hp.count; i++) { const k = 1 + 1.1 * Math.max(0, 1 - hp.getZ(i) / (L * 0.35)); hp.setX(i, hp.getX(i) * k); hp.setY(i, 0.005 + (hp.getY(i) - 0.005) * 0.62); }
    handle.geometry.computeVertexNormals();
    const bowl = mesh(turned([[0.0001, 0], [r * 0.45, r * 0.05], [r * 0.80, r * 0.20], [r, r * 0.42], [r * 0.97, r * 0.44], [r * 0.76, r * 0.24], [r * 0.42, r * 0.10], [0.0001, r * 0.06]], 28), mat, 'Spoon_Bowl');
    bowl.scale.set(0.78, 1, 1.18); bowl.position.set(0, 0, L - r);
    g.add(handle, bowl);
    return { object: g };
  },

  // the spine along z at x = 0: the left half on x < 0; the right half lies on it (open 0) or beside
  // it (open 1); page 0..1 turns one leaf across
  book(P, m) {
    const [w, d, t] = P.size;
    const cover = m(P.cover), paper = m({ ...P.paper, twoSided: true });
    const g = new THREE.Group();
    const half = (s, name) => {
      const h = new THREE.Group(); h.name = name;
      const c = mesh(roundBox(w, 0.004, d, 0.0016, 2), cover, `${name}_Cover`); c.position.set(s * w / 2, 0.002, 0);
      const pg = new THREE.BoxGeometry(w - 0.008, t - 0.004, d - 0.012, 12, 1, 1);
      const pp = pg.attributes.position;
      // the block swells towards the gutter, as an open book's pages do
      for (let i = 0; i < pp.count; i++) if (pp.getY(i) > 0) { const u = (s * pp.getX(i) + (w - 0.008) / 2) / (w - 0.008); pp.setY(i, pp.getY(i) + 0.007 * Math.sin(Math.min(1, u * 2.4) * Math.PI) * (u < 0.42 ? 1 : 0)); }
      pg.computeVertexNormals();
      const p = mesh(pg, paper, `${name}_Pages`); p.position.set(s * (w / 2 - 0.002), 0.004 + (t - 0.004) / 2, 0);
      h.add(c, p);
      return h;
    };
    const hinge = new THREE.Group(); hinge.name = 'Book_Hinge'; hinge.add(half(1, 'Book_Right'));
    const leaf = new THREE.Group(); leaf.name = 'Book_Leaf'; leaf.position.y = t + 0.001;
    const sg = new THREE.PlaneGeometry(w - 0.01, d - 0.014, 14, 1); sg.rotateX(-Math.PI / 2); sg.translate((w - 0.01) / 2, 0, 0);
    const sheet = mesh(sg, paper, 'Book_Sheet'); sheet.userData.thin = true; leaf.add(sheet);
    const rest = sg.attributes.position.array.slice();
    g.add(half(-1, 'Book_Left'), hinge, leaf);
    let open = 0, page = 0;
    const pose = () => {
      hinge.rotation.z = Math.PI * (1 - open); hinge.position.y = (1 - open) * 2 * t;
      leaf.visible = open > 0.6;
      leaf.rotation.z = Math.PI * page;
      const p = sg.attributes.position, k = Math.sin(Math.PI * page) * 0.22;
      for (let i = 0; i < p.count; i++) { const x = rest[i * 3] / w; p.setY(i, rest[i * 3 + 1] - k * w * x * x); }
      p.needsUpdate = true;
    };
    pose();
    const clamp01 = (v) => Math.min(1, Math.max(0, v));
    return { object: g, parts: { open: (v) => { open = clamp01(v); pose(); }, page: (v) => { page = clamp01(v); pose(); } } };
  },

  // along +y from its butt; the line and its float hang plumb from the tip whatever the rod's angle
  rod(P, m) {
    const L = P.length, G = 0.60, M = P.materials;
    const g = new THREE.Group();
    const grip = mesh(turned([[0.0001, 0], [0.017, 0.002], [0.019, 0.02], [0.016, 0.05], [0.0155, 0.26], [0.018, 0.29], [0.018, 0.36], [0.0145, 0.39], [0.0150, G - 0.08], [0.0110, G - 0.01], [0.0001, G]], 20), m(M.grip), 'Rod_Grip');
    const reel = new THREE.Group(); reel.position.set(0.040, 0.325, 0); reel.rotation.z = Math.PI / 2;
    reel.add(mesh(turned([[0.0001, -0.014], [0.034, -0.014], [0.036, -0.010], [0.036, -0.006], [0.020, -0.004], [0.020, 0.004], [0.036, 0.006], [0.036, 0.010], [0.034, 0.014], [0.0001, 0.014]], 28), m(M.reel), 'Rod_Reel'));
    const arm = mesh(new THREE.CylinderGeometry(0.003, 0.003, 0.036, 8), m(M.reel), 'Rod_Crank'); arm.position.set(0.010, 0.022, 0); arm.rotation.z = Math.PI / 2;
    const knob = mesh(new THREE.SphereGeometry(0.007, 12, 8), m(M.grip), 'Rod_Crank_Knob'); knob.position.set(0.028, 0.028, 0);
    reel.add(arm, knob);
    const shaft = mesh(new THREE.CylinderGeometry(0.0028, 0.0088, L - G, 10), m(M.shaft), 'Rod_Shaft'); shaft.position.y = G + (L - G) / 2;
    for (let i = 0; i < 5; i++) {
      const y = G + (L - G) * (0.12 + 0.86 * i / 4), r = 0.011 - 0.0013 * i;
      const ring = mesh(new THREE.TorusGeometry(r, 0.0013, 6, 16), m(M.reel), 'Rod_Eye'); ring.position.set(0.006 + r, y, 0); ring.rotation.x = Math.PI / 2; g.add(ring);
    }
    const tip = new THREE.Group(); tip.name = 'Rod_Tip'; tip.position.y = L;
    const hang = new THREE.Group();
    const line = mesh(new THREE.CylinderGeometry(0.0009, 0.0009, P.line, 4), m(M.line), 'Rod_Line'); line.position.y = -P.line / 2;
    const fl = new THREE.Group(); fl.position.y = -P.line;
    fl.add(mesh(new THREE.SphereGeometry(0.027, 20, 8, 0, Math.PI * 2, 0, Math.PI / 2), m(M.floatTop), 'Rod_Float_Top'), mesh(new THREE.SphereGeometry(0.027, 20, 8, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), m(M.floatBottom), 'Rod_Float_Bottom'));
    const stem = mesh(new THREE.CylinderGeometry(0.0022, 0.0022, 0.085, 6), m(M.floatTop), 'Rod_Float_Stem'); fl.add(stem);
    hang.add(line, fl); tip.add(hang); g.add(grip, reel, shaft, tip);
    const q = new THREE.Quaternion();
    return { object: g, tick: () => { g.updateMatrixWorld(true); tip.getWorldQuaternion(q); hang.quaternion.copy(q.invert()); } };
  },

  // standing on its foot, the handle on +x
  mug(P, m) {
    const r = P.radius, h = P.height, body = m(P.body);
    const g = new THREE.Group();
    g.add(mesh(turned([[0.0001, 0.002], [r * 0.72, 0.002], [r * 0.76, 0], [r * 0.86, 0.002], [r * 0.95, h * 0.10], [r, h * 0.24], [r, h * 0.96], [r * 0.98, h * 0.995], [r * 0.94, h], [r * 0.90, h * 0.985], [r * 0.89, h * 0.20], [r * 0.7, h * 0.08], [0.0001, h * 0.08]], 40), body, 'Mug_Wall'));
    const tea = mesh(new THREE.CircleGeometry(r * 0.90, 32), m(P.drink), 'Mug_Drink'); tea.rotation.x = -Math.PI / 2; tea.position.y = h * 0.80; g.add(tea);
    const c = new THREE.CatmullRomCurve3([[r * 0.93, h * 0.80, 0], [r * 1.30, h * 0.84, 0], [r * 1.58, h * 0.62, 0], [r * 1.48, h * 0.34, 0], [r * 1.18, h * 0.20, 0], [r * 0.93, h * 0.22, 0]].map((p) => new THREE.Vector3(...p)));
    const handle = mesh(new THREE.TubeGeometry(c, 28, r * 0.13, 10), body, 'Mug_Handle'); handle.scale.z = 1.35; g.add(handle);
    return { object: g, steam: P.steam ? [0, h * 0.82, 0] : null };
  },

  tablet(P, m) {
    const [w, d, t] = P.size;
    const g = new THREE.Group();
    const b = mesh(roundBox(w, t, d, t * 0.45), m(P.body), 'Tablet_Body'); b.position.y = t / 2;
    const s = mesh(new THREE.PlaneGeometry(w - 0.016, d - 0.02), m(P.screen), 'Tablet_Screen'); s.rotation.x = -Math.PI / 2; s.position.y = t + 0.0006;
    g.add(b, s);
    return { object: g };
  },

  // a scallop on its flat side: ribs fanning from the hinge
  shell(P, m) {
    const [x, y, z] = P.size;
    const geo = new THREE.SphereGeometry(0.5, 72, 20, 0, Math.PI * 2, 0, Math.PI / 2);
    const p = geo.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const a = Math.atan2(p.getX(i), p.getZ(i) + 0.42), r = Math.hypot(p.getX(i), p.getZ(i) + 0.42);
      p.setY(i, p.getY(i) * (1 + 0.10 * Math.cos(a * 22) * Math.min(1, r)));
      p.setX(i, p.getX(i) * (0.62 + 0.38 * Math.min(1, r * 1.15)));
    }
    geo.scale(x, y * 2, z); geo.computeVertexNormals();
    const g = new THREE.Group(); g.add(mesh(geo, m(P.material), 'Shell'));
    return { object: g };
  },
};

// m: from this height on a thing may stand on something narrower than itself, and how much of its height counts as the foot
const TALL = 0.15, FOOT = 0.03;

/** The part of a tall thing that stands on the ground: { box, round } in its own axes; round: it has no corners, seen from above. */
function footOf(o, whole) {
  const box = new THREE.Box3(), at = [], m = new THREE.Matrix4(), back = o.matrixWorld.clone().invert();
  o.traverseVisible((c) => {
    if (!c.isMesh || c.userData.thin) return;
    m.multiplyMatrices(back, c.matrixWorld);
    const { position } = c.geometry.attributes;
    for (let i = 0; i < position.count; i++) {
      const v = new THREE.Vector3().fromBufferAttribute(position, i).applyMatrix4(m);
      if (v.y < whole.min.y + FOOT) { at.push(v); box.expandByPoint(v); }
    }
  });
  const c = box.getCenter(new THREE.Vector3()), h = box.getSize(new THREE.Vector3()).multiplyScalar(0.5);
  if (!(h.x > 0.005 && h.z > 0.005)) return { box: whole, round: false };
  // the corner of a box reaches 2, the rim of a disc 1.41
  return { box, round: at.every((v) => Math.abs(v.x - c.x) / h.x + Math.abs(v.z - c.z) / h.z < 1.5) };
}

/** The soft dark a thing at rest leaves on what it stands on; it goes as the thing is lifted. */
function restShade(o) {
  const whole = ownBox(o), high = whole.max.y - whole.min.y, tall = high > TALL;
  const { box, round } = tall ? footOf(o, whole) : { box: whole, round: false };
  const reach = 0.012 + (tall ? Math.min(0.09, 0.03 + (high - TALL) * 0.12) : Math.min(0.03, high * 0.35));
  const half = new THREE.Vector2((box.max.x - box.min.x) / 2, (box.max.z - box.min.z) / 2);
  const geo = new THREE.PlaneGeometry(2 * (half.x + reach), 2 * (half.y + reach)); geo.rotateX(-Math.PI / 2);
  const m = new THREE.Mesh(geo, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    uniforms: { half_: { value: half }, reach: { value: reach }, soft: { value: round ? 1 : 0.6 }, gain: { value: 1 } },
    vertexShader: 'varying vec2 q; void main() { q = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `uniform vec2 half_; uniform float reach, soft, gain; varying vec2 q;
      void main() {
        float r = min(half_.x, half_.y) * soft; vec2 d = abs(q) - half_ + r;
        float s = length(max(d, 0.0)) + min(max(d.x, d.y), 0.0) - r;
        float k = 1.0 - smoothstep(-reach * 0.6, reach, s);
        gl_FragColor = vec4(0.0, 0.0, 0.0, 0.62 * k * k * gain);
      }`,
  }));
  m.name = `${o.name}_Shade`;
  m.position.copy(new THREE.Vector3((box.max.x + box.min.x) / 2, box.min.y + 0.0012, (box.max.z + box.min.z) / 2).applyMatrix4(o.matrixWorld));
  m.quaternion.copy(o.quaternion);
  return m;
}

/** The shapes of the pack's own files ("shapes"), by name; of one name, the last pack's. */
export async function ownShapes(pack, load = (url) => import(url)) {
  const all = {};
  for (const url of pack.shapes ?? []) {
    const file = url.split('/').slice(-2).join('/');
    const { shapes } = await load(url).catch((e) => { throw new Error(`room pack ${pack.id}: ${file}: ${e.message}`); });
    if (!shapes || typeof shapes !== 'object') throw new Error(`room pack ${pack.id}: ${file} has no "export const shapes = { name(P, kit) { … } }"`);
    Object.assign(all, shapes);
  }
  return all;
}

/** A prop of the pack, built: { object, parts?, tick?, steam? }. `own`: ownShapes() */
export function makeShape(P, material, own, where) {
  if (own[P.shape]) {
    let made;
    try { made = own[P.shape](P, { THREE, mesh, turned, roundBox, material }); } catch (e) { throw new Error(`${where}: shape "${P.shape}": ${e.message}`); }
    if (!made?.object?.isObject3D) throw new Error(`${where}: shape "${P.shape}" returns { object: a THREE.Object3D }`);
    if (made.steam && !(Array.isArray(made.steam) && made.steam.length === 3)) throw new Error(`${where}: shape "${P.shape}": steam is [x, y, z], the point it rises from`);
    // the room moves and turns the object itself: where the code put it is kept one level down
    const object = new THREE.Group(); object.add(made.object);
    return { ...made, object };
  }
  if (!SHAPES[P.shape]) throw new Error(`${where}.shape is one of ${[...Object.keys(own), ...Object.keys(SHAPES)].join(', ')}`);
  return SHAPES[P.shape](P, material);
}

export function buildProps(pack, { root, scene, lib, frameOf, own = {} }) {
  const out = {};
  const seen = new Map();
  const material = (s) => {
    const key = typeof s === 'string' ? s : JSON.stringify(s);
    if (!seen.has(key)) seen.set(key, typeof s === 'string' ? lib.get(s, false) : lib.surface(s, false));
    return seen.get(key);
  };
  for (const [name, P] of Object.entries(pack.props ?? {})) {
    const where = `room pack ${pack.id}: props.${name}`;
    if ((P.at === undefined) === (P.on === undefined)) throw new Error(`${where}: "at" or "on", one of them`);
    let at = P.at, rot = P.rot ?? [0, 0, 0];
    const solid = [];
    if (P.on) {
      // the offset is in the frame of the character at that place; then it is let down onto what is there
      const f = frameOf(P.on.place, P.on.kind), yaw = THREE.MathUtils.degToRad(f.yawDeg);
      const fwd = new THREE.Vector3(Math.sin(yaw), 0, Math.cos(yaw)), right = new THREE.Vector3(-fwd.z, 0, fwd.x);
      const p = new THREE.Vector3(...f.origin).addScaledVector(right, P.on.offset[0]).addScaledVector(fwd, P.on.offset[2]);
      p.y += P.on.offset[1];
      root.traverse((o) => { if (o.isMesh && shown(o)) solid.push(o); });
      const column = new THREE.Box3(new THREE.Vector3(p.x, p.y - DROP, p.z), new THREE.Vector3(p.x, p.y + DROP, p.z)).expandByScalar(0.001);
      const hit = new THREE.Raycaster(p.clone().setY(p.y + DROP), DOWN, 0, 2 * DROP).intersectObjects(within(solid, column), false)[0];
      if (!hit) throw new Error(`${where}.on: nothing to put it on within ${DROP} m of ${P.on.offset.join(', ')} from ${P.on.kind} place ${P.on.place}`);
      at = [p.x, hit.point.y, p.z]; rot = [rot[0], rot[1] + f.yawDeg, rot[2]];
    }
    const made = makeShape(P, material, own, where);
    const o = made.object;
    o.name = `Prop_${name}`;
    o.position.set(...at);
    o.quaternion.setFromEuler(new THREE.Euler(...deg(rot)));
    scene.add(o);
    if (P.on) { o.updateMatrixWorld(true); settle(o, solid); }
    let shade = null;
    if (P.shape !== 'rod') { o.updateMatrixWorld(true); shade = restShade(o); scene.add(shade); }
    out[name] = { object: o, rest: { position: o.position.clone(), quaternion: o.quaternion.clone() }, grip: new THREE.Vector3(...P.grip), clear: P.clear ?? 0, parts: made.parts ?? {}, shade, tick: made.tick ?? null, steam: made.steam ?? null };
    made.tick?.();
  }
  return out;
}
