// The door of the back wall, made to open: the leaf is taken from the frame it was modelled with and
// turns outwards on its hinges, and while it is open the wall behind has a hole of its size.
import * as THREE from 'three';

const THICK = 0.17;                 // m: the wall
const STEP = { out: 2.1, side: -0.02, high: 0.1 };   // m: the doorstep outside
const ATTRS = ['position', 'normal', 'uv', 'uv1', 'color'];

const meshesOf = (node) => { const out = []; node?.traverse((o) => { if (o.isMesh) out.push(o); }); return out; };

/** The triangles of a mesh in world space as float attributes, `keep(triangle of vertices)` giving the polygons left of each. */
function rebuilt(mesh, keep) {
  const g = mesh.geometry, names = ATTRS.filter((n) => g.attributes[n]), index = g.index, count = index ? index.count : g.attributes.position.count;
  const toWorld = mesh.matrixWorld, toLocal = toWorld.clone().invert(), v = new THREE.Vector3();
  const read = (i) => {
    const o = {};
    for (const n of names) { const a = g.attributes[n]; o[n] = Array.from({ length: a.itemSize }, (_, k) => a.getComponent(i, k)); }
    o.at = v.fromArray(o.position).applyMatrix4(toWorld).toArray();
    return o;
  };
  const out = Object.fromEntries(names.map((n) => [n, []]));
  const put = (p) => { for (const n of names) out[n].push(...(n === 'position' ? v.fromArray(p.at).applyMatrix4(toLocal).toArray() : p[n])); };
  for (let t = 0; t < count; t += 3) {
    const tri = [0, 1, 2].map((k) => read(index ? index.getX(t + k) : t + k));
    for (const poly of keep(tri)) for (let k = 2; k < poly.length; k++) { put(poly[0]); put(poly[k - 1]); put(poly[k]); }
  }
  const made = new THREE.BufferGeometry();
  for (const n of names) made.setAttribute(n, new THREE.Float32BufferAttribute(out[n], g.attributes[n].itemSize));
  made.boundingBox = null; made.computeBoundingSphere();
  return made;
}

const blend = (a, b, t) => Object.fromEntries(Object.keys(a).map((n) => [n, a[n].map((x, k) => x + (b[n][k] - x) * t)]));

/** A polygon cut by the plane axis = at: [the side below, the side above]. */
function cut(poly, axis, at) {
  const lo = [], hi = [];
  poly.forEach((p, i) => {
    const q = poly[(i + 1) % poly.length], d = p.at[axis] - at, e = q.at[axis] - at;
    if (d <= 0) lo.push(p);
    if (d >= 0) hi.push(p);
    if (d * e < 0) { const m = blend(p, q, d / (d - e)); lo.push(m); hi.push(m); }
  });
  return [lo, hi].map((l) => (l.length > 2 ? l : null));
}

/** What is left of a triangle outside the opening [x0, x1] by [0, top]. */
function outside(tri, { x0, x1, top }) {
  const [left, a] = cut(tri, 0, x0), [mid, right] = a ? cut(a, 0, x1) : [null, null], [, above] = mid ? cut(mid, 1, top) : [null, null];
  return [left, right, above].filter(Boolean);
}

const boxOf = (o) => new THREE.Box3().setFromObject(o, true);

/**
 * null in a room without a wooden "Door" in "Walls_Back", a wall that faces +z.
 * @returns {{ opening: { x0, x1, top, z }, angle: number, set: (rad: number) => void } | null}  opening: m, z the face of the leaf in the room
 */
export function makeDoor(root, lib) {
  const door = root.getObjectByName('Door'), wall = root.getObjectByName('Walls_Back');
  if (!door || !wall) return null;
  root.updateMatrixWorld(true);
  const parts = meshesOf(door), wood = parts.find((m) => /^(wood_door|door_paint)$/.test(m.material.name));
  if (!wood) return null;
  const b = boxOf(wood), opening = { x0: b.min.x, x1: b.max.x, top: b.max.y };

  // hinges on the side away from the knob, on the outer face so that the leaf clears the frame
  const hinge = new THREE.Group();
  hinge.name = 'Door_Leaf';
  hinge.position.set(b.max.x, 0, b.min.z);
  root.add(hinge); door.attach(hinge); hinge.updateMatrixWorld(true);
  for (const m of parts) {
    if (/paint_white/.test(m.material.name)) continue;
    const pin = (tri) => tri.reduce((s, p) => s + p.at[0], 0) / 3 > b.max.x - 0.012;
    if (/brass/.test(m.material.name)) {
      const pins = new THREE.Mesh(rebuilt(m, (t) => (pin(t) ? [t] : [])), m.material);
      m.parent.add(pins); pins.position.copy(m.position); pins.quaternion.copy(m.quaternion); pins.scale.copy(m.scale);
      m.geometry = rebuilt(m, (t) => (pin(t) ? [] : [t]));
    }
    hinge.attach(m);
  }
  const wreath = root.getObjectByName('Door_Wreath');
  if (wreath) hinge.attach(wreath);
  // the same leaf from outside
  const back = new THREE.Mesh(new THREE.BoxGeometry(b.max.x - b.min.x, b.max.y - b.min.y, 0.006), lib.get(wood.material.name, false));
  back.position.set((b.min.x - b.max.x) / 2, (b.min.y + b.max.y) / 2, 0.002);
  hinge.add(back);

  const walls = meshesOf(wall).map((m) => ({ m, whole: m.geometry, holed: rebuilt(m, (t) => outside(t, opening)) }));

  const beyond = new THREE.Group();
  const white = lib.get('paint_white', false), w = opening.x1 - opening.x0, mid = (opening.x0 + opening.x1) / 2, z = b.min.z - THICK / 2;
  const slab = (sx, sy, sz, x, y, zz, mat) => { const m = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), mat); m.position.set(x, y, zz); beyond.add(m); };
  slab(0.02, opening.top, THICK, opening.x0 - 0.01, opening.top / 2, z, white);
  slab(0.02, opening.top, THICK, opening.x1 + 0.01, opening.top / 2, z, white);
  slab(w + 0.04, 0.02, THICK, mid, opening.top + 0.01, z, white);
  slab(w + STEP.side * 2, STEP.high, STEP.out + THICK, mid, 0.004 - STEP.high / 2, b.max.z - (STEP.out + THICK) / 2, lib.get('wood_dark', false));
  beyond.name = 'Door_Beyond'; beyond.visible = false;
  root.add(beyond); door.attach(beyond);

  let angle = 0;
  return {
    opening: { ...opening, z: b.max.z },
    get angle() { return angle; },
    /** 0 shut, rad outwards. */
    set(a) {
      const was = angle > 0, now = a > 0;
      angle = a;
      hinge.rotation.y = -a;
      if (was === now) return;
      beyond.visible = now;
      for (const { m, whole, holed } of walls) m.geometry = now ? holed : whole;
    },
  };
}
