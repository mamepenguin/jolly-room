// The parcel that is brought in: a card box with a ribbon round it, modelled from numbers so that any room has it.
// It stands on y = 0 with its front to +z and is held by its sides, a little behind their middle.
import * as THREE from 'three';

/** m: across, up and through, with the lid on. */
export const PARCEL = { w: 0.32, h: 0.23, d: 0.22 };
const { w: W, h: H, d: D } = PARCEL;
const WALL = 0.008, RIM = 0.05, BAND = 0.042, GAP = 0.0015;
const WIDE = 1.8;   // rad: the lid open

const clamp01 = (x) => Math.min(1, Math.max(0, x));
const ease = (a, b, x) => { const u = clamp01((x - a) / (b - a)); return u * u * (3 - 2 * u); };

function rounded(w, h, d, r = 0.006) {
  const s = new THREE.Shape(), x = w / 2 - r, y = d / 2 - r;
  s.moveTo(-x, -d / 2); s.lineTo(x, -d / 2); s.absarc(x, -y, r, -Math.PI / 2, 0); s.lineTo(w / 2, y); s.absarc(x, y, r, 0, Math.PI / 2);
  s.lineTo(-x, d / 2); s.absarc(-x, y, r, Math.PI / 2, Math.PI); s.lineTo(-w / 2, -y); s.absarc(-x, -y, r, Math.PI, Math.PI * 1.5);
  const b = Math.min(r, h / 3) * 0.6;
  return new THREE.ExtrudeGeometry(s, { depth: h - 2 * b, bevelEnabled: true, bevelThickness: b, bevelSize: b, bevelOffset: -b, bevelSegments: 2, curveSegments: 5 }).translate(0, 0, b).rotateX(-Math.PI / 2);
}

/** A loop of the bow: a band that leaves the knot, turns round and comes back to it. */
function loop(side) {
  const path = new THREE.CatmullRomCurve3([[0.004, 0.006, 0], [0.034, 0.040, 0.004], [0.072, 0.050, 0.008], [0.088, 0.030, 0.010], [0.066, 0.010, 0.008], [0.030, 0.004, 0.003], [0.004, 0.004, 0]].map(([x, y, z]) => new THREE.Vector3(side * x, y, z)));
  const n = 40, half = 0.019, p = [], idx = [];
  for (let i = 0; i <= n; i++) {
    const a = path.getPoint(i / n), wide = half * (0.45 + 0.55 * Math.sin(Math.PI * i / n) ** 0.6);
    p.push(a.x, a.y, a.z - wide, a.x, a.y, a.z + wide);
    if (i) { const k = 2 * i; idx.push(k - 2, k - 1, k, k - 1, k + 1, k); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setIndex(idx); g.computeVertexNormals();
  return g;
}

/**
 * @param material  spec of materials.json's kind → material
 * @returns {{ object, grip: Vector3, parts: {}, open: (0-1) => void, fold: (0-1) => void }}
 *   open: the bow comes undone, then the lid goes up and over to the side; fold: it shuts, flattens and is gone
 */
export function makeParcel(material) {
  const object = new THREE.Group(), box = new THREE.Group(), lid = new THREE.Group(), bow = new THREE.Group();
  const card = material({ color: '#c89a66', rough: 0.86 }), inside = material({ color: '#a97c4c', rough: 0.95 });
  const red = material({ color: '#c8323c', rough: 0.42, twoSided: true }), paper = material({ color: '#f6f0e2', rough: 0.8 });
  const add = (to, geo, mat, name, at = [0, 0, 0]) => { const m = new THREE.Mesh(geo, mat); m.name = name; m.position.set(...at); m.castShadow = m.receiveShadow = true; to.add(m); return m; };
  const slab = (w, h, d) => new THREE.BoxGeometry(w, h, d);
  const top = H - WALL;

  add(box, rounded(W, WALL, D), card, 'Parcel_Bottom');
  add(box, slab(W - 2 * WALL, 0.001, D - 2 * WALL), inside, 'Parcel_Floor', [0, WALL + 0.0008, 0]);
  for (const s of [-1, 1]) {
    add(box, slab(W, top, WALL), card, 'Parcel_Wall', [0, top / 2, s * (D - WALL) / 2]);
    add(box, slab(WALL, top, D - 2 * WALL), card, 'Parcel_Wall', [s * (W - WALL) / 2, top / 2, 0]);
    add(box, slab(W - 2 * WALL, top - 0.004, 0.001), inside, 'Parcel_Lining', [0, top / 2, s * (D / 2 - WALL - 0.0008)]);
    add(box, slab(0.001, top - 0.004, D - 2 * WALL), inside, 'Parcel_Lining', [s * (W / 2 - WALL - 0.0008), top / 2, 0]);
    add(box, slab(BAND, top, 0.0016), red, 'Parcel_Ribbon', [0, top / 2, s * (D / 2 + GAP)]);
    add(box, slab(0.0016, top, BAND), red, 'Parcel_Ribbon', [s * (W / 2 + GAP), top / 2, 0]);
  }
  const label = add(box, slab(0.088, 0.056, 0.0012), paper, 'Parcel_Label', [0.1, 0.07, D / 2 + GAP]);
  label.rotation.z = -0.06;

  // it turns on its lower edge at one side: behind it is the belly of whoever opens it
  const over = 0.005, [lw, ld] = [W + 2 * over, D + 2 * over], pivot = [lw / 2, H - RIM, 0];
  lid.position.set(...pivot);
  const plate = new THREE.Group(); plate.position.set(-lw / 2, 0, 0); lid.add(plate);
  add(plate, rounded(lw, WALL, ld), card, 'Parcel_Lid', [0, RIM - WALL + 0.002, 0]);
  for (const s of [-1, 1]) {
    add(plate, slab(lw, RIM - 0.004, 0.004), card, 'Parcel_Rim', [0, RIM / 2, s * (ld / 2 - 0.002)]);
    add(plate, slab(0.004, RIM - 0.004, ld - 0.008), card, 'Parcel_Rim', [s * (lw / 2 - 0.002), RIM / 2, 0]);
    add(plate, slab(BAND, RIM, 0.0016), red, 'Parcel_Ribbon', [0, RIM / 2 + 0.002, s * (ld / 2 + GAP)]);
    add(plate, slab(0.0016, RIM, BAND), red, 'Parcel_Ribbon', [s * (lw / 2 + GAP), RIM / 2 + 0.002, 0]);
  }
  const deck = RIM + 0.002;
  add(plate, slab(lw + 2 * GAP, 0.0016, BAND), red, 'Parcel_Ribbon', [0, deck + 0.0012, 0]);
  add(plate, slab(BAND, 0.0016, ld + 2 * GAP), red, 'Parcel_Ribbon', [0, deck + 0.0016, 0]);
  bow.position.set(0, deck + 0.002, 0); bow.scale.setScalar(1.05);
  const loops = [-1, 1].map((s) => add(bow, loop(s), red, 'Parcel_Bow'));
  const tails = [-1, 1].map((s) => {
    const t = add(bow, slab(0.026, 0.0016, 0.085), red, 'Parcel_Tail', [s * 0.026, 0.002, 0.048]);
    t.rotation.set(0.05, s * 0.5, 0);
    return t;
  });
  const knot = add(bow, new THREE.SphereGeometry(0.014, 18, 12), red, 'Parcel_Knot', [0, 0.011, 0]);
  knot.scale.set(1.05, 0.85, 1.25);
  plate.add(bow);

  object.add(box, lid);
  object.name = 'Parcel';
  object.traverse((o) => { if (o.isMesh) o.raycast = () => {}; });

  let opened = 0;
  const open = (u) => {
    opened = u;
    const undone = ease(0, 0.4, u), up = ease(0.42, 1, u);
    loops.forEach((l, i) => { l.scale.set(1 - 0.75 * undone, 1 - 0.93 * undone, 1); l.rotation.y = (i ? -1 : 1) * 0.5 * undone; });
    tails.forEach((t, i) => { t.scale.z = 1 + 0.35 * undone; t.rotation.y = (i ? 1 : -1) * (0.5 + 0.35 * undone); });
    knot.scale.y = 0.85 * (1 - 0.75 * undone);
    lid.rotation.z = -WIDE * up;
    lid.position.set(...pivot);
  };
  const fold = (u) => {
    const flat = ease(0, 0.55, u), gone = ease(0.6, 1, u);
    open(opened);
    box.scale.set(1 + 0.12 * flat, 1 - 0.93 * flat, 1 + 0.12 * flat);
    lid.rotation.z = -WIDE * (1 - ease(0, 0.4, u));
    lid.position.y = pivot[1] * (1 - 0.93 * flat);
    lid.scale.y = 1 - 0.7 * flat;
    object.scale.setScalar(Math.max(0.001, 1 - gone));
  };
  open(0);
  return { object, grip: new THREE.Vector3(0, H * 0.5, -0.045), parts: {}, open, fold };
}
