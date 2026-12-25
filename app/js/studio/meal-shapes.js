// The dishes and foods of a meal. The numbers are those of meal() in assets/studio/rooms/diorama/
// furniture.py. A food is worked out in Blender's axes (z up) about its own origin and turned upright at
// the end; a dish is turned about y as it stands.
//   part: { geo, material } | { shade: { at: [x, y, z], size: [x, z], alpha } }
import * as THREE from 'three';

// The room's things have their light baked in; drawn by the probes alone the same colour comes out
// darker, by about these factors.
const GAIN = {
  ceramic: [1.3, 1.29, 1.24], bowl: [1.43, 1.9, 2.05], bowlInside: [1.75, 2.0, 2.05], soup: [3.25, 3.85, 4.3], crouton: [1.1, 0.9, 0.75],
  egg: [1.74, 1.9, 2.15], ketchup: [3.0, 3.6, 2.8], broccoli: [0.95, 1.0, 0.92], tomato: [1.75, 2.35, 1.95], stem: [1.7, 1.65, 1.4], glint: [2.4, 2.4, 2.4],
  crust: [1.75, 2.3, 2.6], rind: [0.19, 0.14, 0.07], nearEdge: [1.45, 1.9, 2.15], crumb: [3.2, 5.3, 6.6], butter: [1.35, 1.3, 1.3], pool: [1.0, 0.91, 0.76],
};

const clamp = (v, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v));
const mix = (a, b, k) => a.map((v, i) => v * (1 - k) + b[i] * k);
const hash = (x, y, z) => { const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453; return s - Math.floor(s); };

/** Smooth noise in -1..1. */
function noise(x, y, z) {
  const i = [x, y, z].map(Math.floor), f = [x, y, z].map((v, k) => { const t = v - i[k]; return t * t * (3 - 2 * t); });
  const at = (a, b, c) => hash(i[0] + a, i[1] + b, i[2] + c);
  const lerp = (a, b, t) => a + (b - a) * t;
  const face = (c) => lerp(lerp(at(0, 0, c), at(1, 0, c), f[0]), lerp(at(0, 1, c), at(1, 1, c), f[0]), f[1]);
  return lerp(face(0), face(1), f[2]) * 2 - 1;
}
const fbm = (x, y, z, octaves) => Array.from({ length: octaves }, (_, i) => noise(x * 2 ** i, y * 2 ** i, z * 2 ** i) / 2 ** i).reduce((a, b) => a + b, 0) * 0.6;

/** Colours every point by `colour` (a value or a function of the point) and lays the grain by metres. */
function paint(geo, colour, gain) {
  const p = geo.attributes.position, c = new Float32Array(p.count * 3), uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) {
    const at = [p.getX(i), p.getY(i), p.getZ(i)];
    (typeof colour === 'function' ? colour(...at) : colour).forEach((v, k) => { c[i * 3 + k] = v * gain[k]; });
    uv[i * 2] = at[0]; uv[i * 2 + 1] = at[1] + at[2];
  }
  geo.setAttribute('color', new THREE.BufferAttribute(c, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return geo;
}
const upright = (geo) => geo.rotateX(-Math.PI / 2);
const part = (geo, material, colour, gain) => ({ geo: upright(paint(geo, colour, gain)), material });

/** A surface fn(s, t) for s, t in 0..1. */
function grid(nu, nv, fn) {
  const p = [], idx = [];
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) p.push(...fn(i / nu, j / nv));
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
    const a = j * (nu + 1) + i;
    idx.push(a, a + 1, a + nu + 2, a, a + nu + 2, a + nu + 1);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}

const turned = (profile, segments) => new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(r, y)), segments);
const ball = (rx, ry, rz, w = 18, h = 11) => new THREE.SphereGeometry(1, w, h).rotateX(Math.PI / 2).scale(rx, ry, rz);

/** A round stick from a to b. */
function stick(a, b, ra, rb, segments = 8) {
  const from = new THREE.Vector3(...a), along = new THREE.Vector3(...b).sub(from), length = along.length();
  const geo = new THREE.CylinderGeometry(rb, ra, length, segments);
  geo.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), along.normalize()));
  return geo.translate(...from.addScaledVector(along, length / 2).toArray());
}

/** What of a convex solid lies at x <= edge, closed by a flat face there; null when nothing does. */
function before(solid, edge) {
  const geo = solid.index ? solid.toNonIndexed() : solid, at = geo.attributes.position, normal = geo.attributes.normal;
  const points = [], normals = [], rim = [];
  const vertex = (i) => [0, 1, 2].map((k) => at.getComponent(i, k)).concat([0, 1, 2].map((k) => normal.getComponent(i, k)));
  const push = (v) => { points.push(v[0], v[1], v[2]); normals.push(v[3], v[4], v[5]); };
  for (let i = 0; i < at.count; i += 3) {
    const corners = [vertex(i), vertex(i + 1), vertex(i + 2)];
    const kept = corners.flatMap((a, j) => {
      const b = corners[(j + 1) % 3], keep = a[0] <= edge;
      if (keep === (b[0] <= edge)) return keep ? [a] : [];
      const cross = a.map((v, k) => v + (b[k] - v) * (edge - a[0]) / (b[0] - a[0]));
      rim.push(cross);
      return keep ? [a, cross] : [cross];
    });
    for (let j = 2; j < kept.length; j++) [kept[0], kept[j - 1], kept[j]].forEach(push);
  }
  if (!points.length) return null;
  if (rim.length) {
    const mid = [edge, ...[1, 2].map((k) => rim.reduce((sum, v) => sum + v[k], 0) / rim.length), 1, 0, 0];
    const round = [...rim].sort((a, b) => Math.atan2(a[2] - mid[2], a[1] - mid[1]) - Math.atan2(b[2] - mid[2], b[1] - mid[1]));
    round.forEach((a, i) => [mid, a, round[(i + 1) % round.length]].forEach((v) => push([v[0], v[1], v[2], 1, 0, 0])));
  }
  const cut = new THREE.BufferGeometry();
  cut.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
  cut.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  return cut;
}

// ---- dishes: turned about y -------------------------------------------------------------------------

const PLATE = [[0, 0.002], [0.055, 0.002], [0.060, 0.0], [0.064, 0.003], [0.100, 0.014], [0.103, 0.017], [0.100, 0.019], [0.096, 0.0179], [0.066, 0.0092], [0.062, 0.008], [0.035, 0.0075], [0, 0.007]];
const TOP = PLATE.slice(5).reverse();

/** Height of the upper side of a plate at r from its middle; scale as for DISHES.plate. */
export function plateTop(r, [across, up] = [1, 1]) {
  const at = r / across, i = TOP.findIndex(([far]) => far >= at);
  if (i <= 0) return (i === 0 ? TOP[0][1] : TOP.at(-1)[1]) * up;
  const [r0, y0] = TOP[i - 1], [r1, y1] = TOP[i];
  return (y0 + (y1 - y0) * (at - r0) / (r1 - r0)) * up;
}
// the light that is baked on a plate: a hollow that dims towards its middle, a shaded foot of the wall, a pale rim
function glazed(r, y) {
  if (r > 0.094) return y < 0.0175 ? [1.1, 1.18, 1.27] : [1.12, 1.15, 1.19];
  const k = 0.95 + 0.05 * clamp(r / 0.062);
  return [k, k, k];
}
const BOWL_IN = [[0.0580, 0.052], [0.0565, 0.046], [0.051, 0.028], [0.038, 0.016], [0, 0.012]];
const BOWL = [[0, 0.004], [0.022, 0.004], [0.025, 0], [0.029, 0], [0.031, 0.004], [0.032, 0.008], [0.044, 0.016], [0.054, 0.030], [0.0595, 0.048],
  [0.0605, 0.0515], [0.0595, 0.0530], ...BOWL_IN];

/** { radius, parts } of a dish; scale: [across, up]. */
export const DISHES = {
  plate: ([across, up]) => ({ radius: 0.103 * across, parts: [{ geo: paint(turned(PLATE.map(([r, y]) => [r * across, y * up]), 48), (x, y, z) => { const k = glazed(Math.hypot(x, z) / across, y / up); return [0.93, 0.90, 0.84].map((v, i) => v * k[i]); }, GAIN.ceramic), material: 'ceramic' }] }),
  bowl: () => {
    // the glazed hollow is warmed by what it holds, which the probes do not know
    const gain = (x, y, z) => (y > FLOOR - 0.001 && Math.hypot(x, z) < inside(y) + 0.001 ? GAIN.bowlInside : GAIN.bowl);
    // the lip catches the probes' sky
    const colour = (x, y, z) => [0.86, 0.60, 0.42].map((v, k) => v * gain(x, y, z)[k] * (y > 0.049 ? [0.9, 0.87, 0.85][k] : 1));
    return { radius: 0.0605, parts: [{ geo: paint(turned(BOWL, 56), colour, [1, 1, 1]), material: 'ceramic' }] };
  },
};

// ---- soup -------------------------------------------------------------------------------------------

const FLOOR = 0.012, BRIM = 0.040;

/** How wide the bowl is inside at this height over its foot. */
function inside(z) {
  const i = BOWL_IN.findIndex(([, h]) => h <= z);
  if (i <= 0) return i === 0 ? BOWL_IN[0][0] : 0;
  const [r0, z0] = BOWL_IN[i], [r1, z1] = BOWL_IN[i - 1];
  return r0 + (r1 - r0) * (z - z0) / (z1 - z0);
}

/** `left` of the soup, its croutons floating on it; the origin is the bowl's. */
function soup(left) {
  const z = FLOOR + (BRIM - FLOOR) * left, r = inside(z) - 0.0004, narrower = r / (inside(BRIM) - 0.0004);
  const rings = [0, 0.001, 0.15, 0.3, 0.45, 0.6, 0.73, 0.85, 0.96, 1];
  const top = grid(56, rings.length - 1, (s, t) => {
    const a = 2 * Math.PI * s, k = rings[Math.round(t * (rings.length - 1))];
    return [r * k * Math.cos(a), r * k * Math.sin(a), z + (t === 1 ? 0.0012 : 0)];
  });
  const broth = (x, y) => {
    const deep = clamp(0.45 + 1.3 * fbm(x * 45, y * 45, 4, 3) - 5 * x);
    return mix([0.90, 0.51, 0.18], [0.87, 0.45, 0.14], deep);
  };
  const croutons = Array.from({ length: 5 }, (_, i) => {
    const a = i * 2.399 + 1, far = (0.010 + 0.0065 * i) * narrower;
    const geo = new THREE.BoxGeometry(0.0085, 0.0085, 0.0070).rotateX((hash(i, 1, 0) - 0.5) * 0.48).rotateZ(hash(i, 2, 0) * 1.57);
    const tone = [0.95, 0.72, 0.8, 1.12, 0.68][i];
    return part(geo.translate(far * Math.cos(a), far * Math.sin(a), z), 'food', (px, py, pz) => [0.80, 0.52, 0.22].map((v) => v * tone * (pz > z + 0.002 ? 1 : 0.55)), GAIN.crouton);
  });
  return [part(top, 'food', broth, GAIN.soup), ...croutons];
}

// ---- omelette ---------------------------------------------------------------------------------------

const L = 0.066, W = 0.036;

/** Height of the top of the omelette over the plate at (x, y). */
function egg(x, y) {
  const bow = y + 0.010 * (x / L) ** 2 - 0.002;
  const q = (Math.abs(x) / L) ** 2.3 + (Math.abs(bow) / W) ** 2.1;
  const h = 0.031 * Math.max(0, 1 - q) ** 0.42 * (1 - 0.13 / (1 + Math.exp((bow + 0.014 - 0.003 * Math.sin(x * 70)) / 0.0013)));
  return Math.max(-0.002, h + (q < 1 ? 0.0011 * fbm(x * 90, y * 90, 2, 3) : 0));
}
/** The two sides of the omelette at x. */
function sides(x) {
  const half = W * Math.max(0, 1 - (Math.abs(x) / L) ** 2.3) ** (1 / 2.1), mid = 0.002 - 0.010 * (x / L) ** 2;
  return [mid - half, mid + half];
}
/** 0..1 with the steps close together at both ends, where the sides fall away. */
const ends = (t) => (1 - Math.cos(Math.PI * t)) / 2;
const fried = (x, y, z) => {
  const k = clamp(0.5 + 1.5 * fbm(x * 42, y * 60, 1, 3) * 1.7) * clamp((z - 0.012) / 0.016);
  const bow = y + 0.010 * (x / L) ** 2 - 0.002;
  // browned behind the ketchup, and shaded in the crease of the fold
  const brown = Math.exp(-(((bow - 0.012) / 0.011) ** 2)) * clamp((z - 0.014) / 0.012) * clamp(0.75 + fbm(x * 90, y * 90, 6, 2));
  const fold = Math.exp(-(((bow + 0.0145 - 0.003 * Math.sin(x * 70)) / 0.0024) ** 2));
  return mix(mix([0.95, 0.67, 0.19], [0.70, 0.33, 0.07], 0.62 * k), [0.52, 0.27, 0.05], 0.85 * brown).map((v) => v * (1 - 0.14 * fold));
};
const KETCHUP = new THREE.CatmullRomCurve3([[-0.047, -0.012], [-0.036, 0.014], [-0.022, -0.014], [-0.006, 0.016], [0.010, -0.013], [0.026, 0.013], [0.040, -0.009]]
  .map(([x, y]) => new THREE.Vector3(x, y, 0)), false, 'catmullrom', 0.5).getPoints(54);

/** `left` of the omelette, eaten from its +x end. */
function omelette(left) {
  if (left <= 0) return [];
  const x1 = -L + 2 * L * left;
  const at = (s) => -L + (x1 + L) * ends(s);
  const top = grid(64, 40, (s, t) => {
    const x = at(s), [a, b] = sides(x), y = a + (b - a) * ends(t);
    return [x, y, egg(x, y)];
  });
  const parts = [{ shade: { at: [(x1 - L) / 2, 0.0004, -0.002], size: [x1 + L + 0.036, 2 * W + 0.036], alpha: 0.65 } }, part(top, 'food', fried, GAIN.egg)];
  if (left < 1) {
    const face = grid(40, 8, (s, t) => {
      const [a, b] = sides(x1), y = a + (b - a) * ends(s);
      return [x1, y, -0.002 + (egg(x1, y) + 0.002) * t];
    });
    parts.push(part(face, 'food', (x, y, z) => mix([0.98, 0.80, 0.36], [0.93, 0.58, 0.14], clamp(Math.abs(fbm(y * 260, z * 420, 7, 2)))), GAIN.egg));
  }
  const line = KETCHUP.filter((p) => p.x <= x1 - 0.004), n = line.length - 1;
  if (n > 3) {
    const ribbon = grid(n, 8, (s, t) => {
      const i = Math.round(s * n), d = line[Math.min(i + 1, n)].clone().sub(line[Math.max(i - 1, 0)]).normalize();
      const w = 0.0042 * Math.min(1, 5 * s + 0.15, 5 * (1 - s) + 0.10) * (1 + 0.22 * Math.sin(i * 0.9));
      const x = line[i].x - d.y * w * Math.cos(Math.PI * t), y = line[i].y + d.x * w * Math.cos(Math.PI * t);
      return [x, y, egg(x, y) + 0.0032 * Math.sin(Math.PI * t) ** 0.7 * Math.min(1, w / 0.003) - 0.0002];
    });
    parts.push(part(ribbon, 'sauce', [1, 1, 1], GAIN.ketchup));
  }
  return parts;
}

// ---- pieces -----------------------------------------------------------------------------------------

/** A floret of broccoli: a pale stalk that forks, crowned with heads of tiny buds. */
function broccoli({ at: [x], size: s = 1 }) {
  const parts = [
    { shade: { at: [0, 0.0032, 0], size: [0.040 * s, 0.040 * s], alpha: 0.55 } },
    part(stick([0, -0.004 * s, 0], [0, 0, 0.010 * s], 0.0052 * s, 0.0062 * s, 9), 'food', [0.40, 0.50, 0.20], GAIN.broccoli),
  ];
  for (let j = 0; j < 7; j++) {
    const a = j * 2.399 + x * 90, q = Math.sqrt(j / 7);
    const head = [0.0125 * s * q * Math.cos(a), 0.0125 * s * q * Math.sin(a), (0.021 - 0.007 * q * q) * s];
    parts.push(part(stick([0, 0, 0.008 * s], head, 0.0026 * s, 0.0026 * s, 6), 'food', [0.30, 0.40, 0.14], GAIN.broccoli));
    // unshared corners give each face a flat shade
    const geo = ball(0.0078 * s, 0.0078 * s, 0.0062 * s, 11, 7).toNonIndexed();
    const p = geo.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const v = [p.getX(i), p.getY(i), p.getZ(i)];
      const k = 1 + 0.16 * fbm(v[0] * 420 + j * 7, v[1] * 420, v[2] * 420, 2) + 0.07 * Math.sin(v[0] * 2600) * Math.sin(v[1] * 2600 + j);
      p.setXYZ(i, v[0] * k, v[1] * k, v[2] * k);
    }
    geo.computeVertexNormals();
    geo.translate(...head);
    parts.push(part(geo, 'food', (px, py, pz) => [0.135, 0.285, 0.075].map((v) => v * (0.68 + 0.55 * clamp((pz - head[2]) / (0.006 * s), -0.8, 1))), GAIN.broccoli));
  }
  return parts;
}

/** Half of a small tomato. */
function tomato({ turn: a = 0 }) {
  const tilt = (geo) => geo.rotateX(THREE.MathUtils.degToRad(24)).rotateZ(THREE.MathUtils.degToRad(a));
  // where the baked light glints
  const glint = new THREE.Vector3(0.25, -0.5, 0.83).normalize().multiplyScalar(0.0124);
  return [
    { shade: { at: [0, -0.0062, 0], size: [0.040, 0.040], alpha: 0.6 } },
    part(tilt(ball(0.0130, 0.0130, 0.0118, 20, 12)), 'sauce', [1, 1, 1], GAIN.tomato),
    part(tilt(ball(0.0054, 0.0043, 0.0010, 10, 4)).translate(0.0008, -0.0008, 0.0115), 'stem', [0.50, 0.04, 0.02], [1, 1, 1]),
    part(tilt(ball(0.0046, 0.0046, 0.0010, 8, 4)).translate(0, 0, 0.0121), 'stem', [1, 1, 1], GAIN.stem),
    part(ball(0.0013, 0.0013, 0.0009, 8, 6).translate(glint.x, glint.y, glint.z), 'food', [1, 0.70, 0.68], GAIN.glint),
  ];
}

// ---- toast ------------------------------------------------------------------------------------------

// the slice seen from above: [x, y]
const SLICE = [[-0.030, 0], [0.030, 0], [0.0325, 0.004], [0.0325, 0.036], [0.0385, 0.044], [0.0375, 0.054], [0.028, 0.0605], [0.012, 0.0625], [0, 0.0615],
  [-0.012, 0.0625], [-0.028, 0.0605], [-0.0375, 0.054], [-0.0385, 0.044], [-0.0325, 0.036], [-0.0325, 0.004]].map(([x, y]) => [x, y - 0.031]);
const HALF = 0.0385, THICK = 0.013, BEVEL = 0.003;

/** The part of a closed outline with x <= edge. */
function cutAt(outline, edge) {
  return outline.flatMap((a, i) => {
    const b = outline[(i + 1) % outline.length], keep = a[0] <= edge;
    const cross = keep !== (b[0] <= edge) ? [[edge, a[1] + (b[1] - a[1]) * (edge - a[0]) / (b[0] - a[0])]] : [];
    return keep ? [a, ...cross] : cross;
  });
}
const toasted = (x, y) => mix([0.93, 0.68, 0.36], [0.66, 0.34, 0.11], clamp(0.35 + 1.1 * fbm(x * 60, y * 60, 3, 3)));

// [x, y, half length, turn] of the dark crumbs on the slice
const SPECKS = [[0.005, 0.017, 0.0022, 0.3], [-0.013, 0.006, 0.0009, 1.2], [0.024, 0.018, 0.0013, -0.6], [-0.012, -0.013, 0.0016, 0.1], [0.012, 0.010, 0.0009, 0.8]];

/** `left` of the slice and of the butter on it, eaten from its +x side. */
function toast(left) {
  if (left <= 0) return [];
  const edge = -HALF + 2 * HALF * left, outline = left >= 1 ? SLICE : cutAt(SLICE, edge);
  const shape = new THREE.Shape(outline.map(([x, y]) => new THREE.Vector2(x, y)));
  const crust = new THREE.ExtrudeGeometry(shape, { depth: THICK - 2 * BEVEL, bevelThickness: BEVEL, bevelSize: BEVEL, bevelOffset: -BEVEL, bevelSegments: 3 }).translate(0, 0, BEVEL);
  // the crumb: the outline drawn in, filled from its middle
  const inner = outline.map(([x, y]) => [x * 0.9, y * 0.9]);
  const points = inner.flatMap((a, i) => { const b = inner[(i + 1) % inner.length]; return Array.from({ length: 10 }, (_, k) => [a[0] + (b[0] - a[0]) * k / 10, a[1] + (b[1] - a[1]) * k / 10]); });
  const mid = [0, 1].map((k) => (Math.max(...inner.map((p) => p[k])) + Math.min(...inner.map((p) => p[k]))) / 2);
  const crumb = grid(points.length, 24, (s, q) => {
    const p = points[Math.round(s * points.length) % points.length];
    const x = mid[0] + (p[0] - mid[0]) * q, y = mid[1] + (p[1] - mid[1]) * q;
    return [x, y, THICK + 0.0006 + 0.0002 * fbm(x * 260, y * 260, 5, 2) * Math.min(1, (1 - q) * 6)];
  });
  const xs = outline.map((p) => p[0]), ys = outline.map((p) => p[1]);
  const size = [Math.max(...xs) - Math.min(...xs) + 0.016, Math.max(...ys) - Math.min(...ys) + 0.016];
  const parts = [
    { shade: { at: [(Math.max(...xs) + Math.min(...xs)) / 2, -0.0017, 0], size, alpha: 0.55 } },
    // seen from above the crust is the dark frame of the crumb
    part(crust, 'food', (x, y, z) => [0.60, 0.29, 0.09].map((v, k) => v * (z <= THICK - BEVEL ? GAIN.crust : y < -0.028 ? GAIN.nearEdge : GAIN.rind)[k]), [1, 1, 1]),
    part(crumb, 'food', toasted, GAIN.crumb),
  ];
  if (left < 1) {
    const at = outline.filter((p) => Math.abs(p[0] - edge) < 1e-6).map((p) => p[1]);
    const a = Math.min(...at) + 0.002, b = Math.max(...at) - 0.002;
    const face = grid(16, 4, (s, t) => [edge + 0.0002, a + (b - a) * s, 0.0015 + (THICK - 0.0025) * t]);
    parts.push(part(face, 'food', (x, y, z) => mix([0.97, 0.84, 0.56], [0.90, 0.70, 0.40], clamp(Math.abs(fbm(y * 300, z * 500, 9, 2)))), GAIN.crumb));
  }
  const butter = new THREE.ExtrudeGeometry(new THREE.Shape([[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([x, y]) => new THREE.Vector2(x * 0.0064, y * 0.0064))),
    { depth: 0.0021, bevelThickness: 0.0022, bevelSize: 0.0022, bevelSegments: 4 }).rotateZ(THREE.MathUtils.degToRad(18)).translate(0.003, 0.002, THICK + 0.0022);
  const pool = ball(0.0150, 0.0130, 0.0011, 22, 6).translate(0.004, -0.001, THICK + 0.0005);
  for (const [x, y, long, turn] of SPECKS) {
    if (x + long <= edge) parts.push(part(ball(long, long * 0.45, 0.0004, 8, 4).rotateZ(turn).translate(x, y, THICK + 0.0008), 'food', [0.14, 0.045, 0.01], [1, 1, 1]));
  }
  for (const [solid, colour, gain] of [[butter, [0.98, 0.86, 0.46], GAIN.butter], [pool, [0.98, 0.78, 0.34], GAIN.pool]]) {
    const geo = left < 1 ? before(solid, edge) : solid;
    if (geo) parts.push(part(geo, 'food', colour, gain));
  }
  return parts;
}

/** level and cut: shape(left) → parts. pieces: shape({ at, size, turn }) → the parts of one piece. */
export const FOODS = { soup, omelette, broccoli, tomato, toast };
