// Things brought home from a walk, modelled from numbers so that any room has them, one as large as a
// card of its shelf. Each stands on y = 0 with its front to +z and is held at "grip".
import * as THREE from 'three';
import { SHAPES } from './props.js';

// drawn a little larger than its own numbers, so that it reads from across the room
const SIZE = 1.2;
// m: where the paw's point is of a thing held, over its foot and behind its back: the end of a round arm
// is that thick, and hides what is held nearer
const PAW = { up: 0.022, behind: 0.055 };

const mesh = (geo, mat, name) => { const m = new THREE.Mesh(geo, mat); m.name = name; return m; };
const V = (x, y, z) => new THREE.Vector3(x, y, z);

/** Vertex colours of `geo` from where each point is: paint(point, colour) sets the colour. */
function painted(geo, paint) {
  const p = geo.attributes.position, c = new Float32Array(p.count * 4), v = new THREE.Vector3(), col = new THREE.Color();
  for (let i = 0; i < p.count; i++) { paint(v.fromBufferAttribute(p, i), col); c.set([col.r, col.g, col.b, 1], i * 4); }
  geo.setAttribute('color', new THREE.BufferAttribute(c, 4));
  return geo;
}
const turned = (pts, seg = 40) => new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), seg);
const paint = (s) => ({ color: '#ffffff', vertexColor: true, ...s });
const tube = (points, r, seg = 16) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points.map((p) => V(...p))), seg, r, 8);

/** One normal for the vertices a geometry has twice over, along a seam: none shows. */
function weldNormals(geo) {
  const p = geo.attributes.position, n = geo.attributes.normal, sums = new Map();
  const keys = Array.from({ length: p.count }, (_, i) => [p.getX(i), p.getY(i), p.getZ(i)].map((x) => Math.round(x * 1e5)).join());
  keys.forEach((k, i) => sums.set(k, (sums.get(k) ?? new THREE.Vector3()).add(V(n.getX(i), n.getY(i), n.getZ(i)))));
  keys.forEach((k, i) => { const s = sums.get(k).clone().normalize(); n.setXYZ(i, s.x, s.y, s.z); });
}

/** A flat outline given a soft rounded thickness, centred on z = 0. */
function slab(outline, depth, bevel) {
  const shape = new THREE.Shape(outline.map(([x, y]) => new THREE.Vector2(x, y)));
  const geo = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 3, curveSegments: 4 });
  return geo.translate(0, 0, -depth / 2);
}

const MADE = {
  acorn(m) {
    const g = new THREE.Group();
    const nut = turned([[0.0001, 0], [0.006, 0.002], [0.019, 0.008], [0.029, 0.020], [0.033, 0.036], [0.032, 0.050], [0.027, 0.058], [0.0001, 0.060]]);
    g.add(mesh(nut, m({ color: '#b9772f', rough: 0.32 }), 'Acorn_Nut'));
    const cap = turned([[0.030, 0.049], [0.037, 0.051], [0.0385, 0.058], [0.035, 0.068], [0.026, 0.076], [0.013, 0.081], [0.0001, 0.082]], 72);
    const p = cap.attributes.position;
    // the scales of the cup, in rows that are half a step apart
    for (let i = 0; i < p.count; i++) {
      const a = Math.atan2(p.getX(i), p.getZ(i)), k = 1 + 0.05 * Math.sin(a * 18) * Math.sin(p.getY(i) * 520);
      p.setX(i, p.getX(i) * k); p.setZ(i, p.getZ(i) * k);
    }
    cap.computeVertexNormals();
    painted(cap, (v, c) => c.set('#6b4526').multiplyScalar(1 + 0.45 * Math.sin(Math.atan2(v.x, v.z) * 18) * Math.sin(v.y * 520)));
    g.add(mesh(cap, m(paint({ rough: 0.85 })), 'Acorn_Cap'));
    g.add(mesh(tube([[0, 0.078, 0], [0.002, 0.090, 0], [0.011, 0.097, 0]], 0.0038), m({ color: '#5a3a20', rough: 0.85 }), 'Acorn_Stem'));
    return g;
  },

  leaf(m) {
    const g = new THREE.Group(), blade = new THREE.Group();
    // a maple: tips at these angles from upright, notches between them
    const tips = [[0, 0.070], [58, 0.060], [118, 0.042]], notches = [[30, 0.030], [88, 0.026], [155, 0.014]];
    const half = tips.flatMap((t, i) => [t, notches[i]]);
    const ring = [...half, [180, 0.012], ...half.slice(1).reverse().map(([a, r]) => [-a, r])];
    const at = ([a, r]) => [Math.sin(a * Math.PI / 180) * r, Math.cos(a * Math.PI / 180) * r];
    const outline = ring.flatMap((p, i) => {
      const [x, y] = at(p), [u, v] = at(ring[(i + 1) % ring.length]);
      // a small tooth half way along each side
      const mx = (x + u) / 2, my = (y + v) / 2;
      return [[x, y], [mx * 1.09, my * 1.09]];
    });
    const geo = slab(outline, 0.0035, 0.0018);
    painted(geo, (v, c) => c.set('#c8321c').lerp(new THREE.Color('#f09a24'), THREE.MathUtils.clamp(1 - Math.hypot(v.x, v.y) / 0.055, 0, 1)));
    blade.add(mesh(geo, m(paint({ rough: 0.6, translucent: 0.3 })), 'Leaf_Blade'));
    const vein = m({ color: '#e8b34a', rough: 0.6 });
    for (const t of [tips[0], tips[1], [-58, 0.060], tips[2], [-118, 0.042]]) {
      const [x, y] = at(t);
      blade.add(mesh(tube([[0, -0.004, 0.0038], [x * 0.45, y * 0.45, 0.0040], [x * 0.82, y * 0.82, 0.0036]], 0.0012), vein, 'Leaf_Vein'));
    }
    blade.add(mesh(tube([[0, 0, 0], [0.002, -0.020, 0.001], [0.008, -0.033, 0.001]], 0.0024), m({ color: '#8a4a1c', rough: 0.7 }), 'Leaf_Stalk'));
    blade.position.set(0, 0.035, 0); blade.rotation.x = -0.16;
    g.add(blade);
    return g;
  },

  shell(m) {
    const g = new THREE.Group();
    const made = SHAPES.shell({ size: [0.100, 0.042, 0.090], material: { color: '#f2b9a6', rough: 0.35 } }, m).object;
    // on its hinge, the ribs fanning upward and the outside to the front
    const stood = new THREE.Group();
    stood.add(made); made.rotation.set(Math.PI / 2, 0, Math.PI, 'ZYX'); made.position.set(0, 0.043, 0);
    stood.rotation.x = -0.14;
    const hinge = mesh(new THREE.SphereGeometry(0.010, 20, 12), m({ color: '#e39c8a', rough: 0.4 }), 'Shell_Hinge');
    hinge.scale.set(2.1, 0.8, 1); hinge.position.set(0, 0.008, 0.002);
    g.add(stood, hinge);
    return g;
  },

  seaglass(m) {
    const g = new THREE.Group();
    const geo = new THREE.SphereGeometry(1, 64, 48);
    const p = geo.attributes.position, v = new THREE.Vector3();
    // a shard the sea has worn all round: an uneven pebble, no edge or corner left
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i);
      const a = Math.atan2(v.x, v.y), k = 1 + (0.13 * Math.cos(3 * a - 0.9) + 0.06 * Math.sin(2 * a + 1)) * (1 - v.z * v.z);
      p.setXYZ(i, v.x * k * 0.046, v.y * k * 0.034, v.z * k * 0.020);
    }
    geo.computeVertexNormals(); weldNormals(geo); geo.computeBoundingBox();
    geo.translate(0, -geo.boundingBox.min.y, 0);
    // clouded: milky where the eye meets its thin rim, the colour of the glass through its middle
    painted(geo, (q, c) => c.set('#86ccc0').lerp(new THREE.Color('#dcf1ea'), THREE.MathUtils.clamp((Math.hypot(q.x / 0.046, (q.y - 0.034) / 0.034) - 0.35) / 0.65, 0, 1)));
    g.add(mesh(geo, m(paint({ rough: 0.72, spec: 0.35, translucent: 0.9, sheen: 0.5 })), 'Seaglass'));
    return g;
  },

  cookie(m) {
    const g = new THREE.Group(), disc = new THREE.Group();
    const R = 0.047;
    const geo = turned([[0.0001, -0.010], [R * 0.82, -0.010], [R * 0.98, -0.006], [R, 0], [R * 0.95, 0.007], [R * 0.75, 0.011], [R * 0.4, 0.0135], [0.0001, 0.014]], 64);
    const p = geo.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const a = Math.atan2(p.getX(i), p.getZ(i)), k = 1 + 0.035 * Math.sin(a * 5 + 1) + 0.022 * Math.sin(a * 11);
      p.setX(i, p.getX(i) * k); p.setZ(i, p.getZ(i) * k);
    }
    geo.computeVertexNormals();
    painted(geo, (v, c) => c.set('#e2a75a').lerp(new THREE.Color('#b8722e'), THREE.MathUtils.clamp((Math.hypot(v.x, v.z) / R - 0.6) / 0.4, 0, 1)));
    disc.add(mesh(geo, m(paint({ rough: 0.8 })), 'Cookie_Dough'));
    const chip = m({ color: '#4a2716', rough: 0.45 });
    for (const [x, z, s] of [[-0.018, -0.016, 1.1], [0.014, -0.021, 0.85], [0.022, 0.004, 1], [-0.002, 0.002, 0.9], [-0.026, 0.012, 0.8], [0.004, 0.025, 1.05]]) {
      const c = mesh(new THREE.IcosahedronGeometry(0.0072 * s, 1), chip, 'Cookie_Chip');
      c.position.set(x, 0.0125, z); c.scale.y = 0.55; c.rotation.y = x * 90;
      disc.add(c);
    }
    // stood on its edge, its face to the front, leaning back a little
    disc.rotation.x = Math.PI / 2 - 0.2; disc.position.set(0, 0.049, 0);
    g.add(disc);
    return g;
  },

  flower(m) {
    const g = new THREE.Group(), head = new THREE.Group();
    const petal = new THREE.SphereGeometry(1, 24, 14);
    petal.scale(0.0215, 0.027, 0.0055); petal.translate(0, 0.030, 0);
    const p = petal.attributes.position;
    for (let i = 0; i < p.count; i++) p.setZ(i, p.getZ(i) + 7 * p.getX(i) ** 2 + 3 * p.getY(i) ** 2);
    petal.computeVertexNormals();
    painted(petal, (v, c) => c.set('#ffd9e6').lerp(new THREE.Color('#ee6f9e'), THREE.MathUtils.clamp((v.y - 0.012) / 0.04, 0, 1)));
    const pink = m(paint({ rough: 0.6, translucent: 0.4 }));
    for (let i = 0; i < 5; i++) { const q = mesh(petal, pink, 'Flower_Petal'); q.rotation.z = i * Math.PI * 2 / 5; head.add(q); }
    const eye = mesh(new THREE.SphereGeometry(0.0135, 20, 12), m({ color: '#f5b51e', rough: 0.8 }), 'Flower_Eye');
    eye.scale.z = 0.6; eye.position.z = 0.006;
    head.add(eye);
    head.position.set(0, 0.058, 0.004); head.rotation.x = -0.25;
    const green = m({ color: '#5d9440', rough: 0.7 });
    g.add(head, mesh(tube([[0, 0.002, 0.004], [-0.002, 0.026, -0.006], [0, 0.056, -0.004]], 0.0034), green, 'Flower_Stem'));
    for (const s of [-1, 1]) {
      const leaf = mesh(new THREE.SphereGeometry(1, 20, 10), green, 'Flower_Leaf');
      leaf.scale.set(0.024, 0.005, 0.012); leaf.position.set(s * 0.020, 0.008, 0.004); leaf.rotation.z = s * 0.3;
      g.add(leaf);
    }
    return g;
  },
};

/** The shapes there are, by name. */
export const FINDS = Object.keys(MADE);

/**
 * A find, built: { object, grip: Vector3, parts: { turn: (0-1) => void } }; `turn` moves "grip" round its
 * upright axis. Turn and move `object`.
 * @param material  spec of materials.json's kind → material
 */
export function makeFind(shape, material) {
  if (!MADE[shape]) throw new Error(`find "${shape}" is one of ${FINDS.join(', ')}`);
  const model = MADE[shape](material);
  model.scale.setScalar(SIZE);
  model.updateMatrixWorld(true);
  const grip = V(0, PAW.up, new THREE.Box3().setFromObject(model).min.z - PAW.behind), object = new THREE.Group();
  const held = grip.clone(), up = V(0, 1, 0);
  object.add(model);
  object.name = `Find_${shape}`;
  // nothing of it goes into a mouth or a tap
  object.traverse((o) => { if (o.isMesh) o.raycast = () => {}; });
  return {
    object, grip,
    parts: {
      // with a "yaw" of as many half turns: it turns where it is, and the hand stays on the side it was on
      turn: (v) => grip.copy(held).applyAxisAngle(up, -v * Math.PI),
    },
  };
}
