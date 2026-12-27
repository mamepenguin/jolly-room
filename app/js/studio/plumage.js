// What a bird is covered with: a body drawn along a line from the root of the tail to the beak, feathers laid on it
// row over row, and the larger feathers of wings and tail. Lengths in cm; the beak is to +z, the back up.
import * as THREE from 'three';

const { clamp, lerp } = THREE.MathUtils;
/** From 0 at a to 1 at b, whichever of them is larger. */
export const step = (a, b, x) => { const u = clamp((x - a) / (b - a), 0, 1); return u * u * (3 - 2 * u); };
const catmull = (p0, p1, p2, p3, f) => 0.5 * (2 * p1 + (p2 - p0) * f + (2 * p0 - 5 * p1 + 4 * p2 - p3) * f * f + (3 * p1 - p0 - 3 * p2 + p3) * f ** 3);

/**
 * The body. line: [z, y, half width, half height to the back, half height to the belly][] from the tail to the beak.
 * throat: { from: [z, y], to: [z, y], wide: [at from, at to], full, run } fills the front between the breast and the under side of the beak; run: how far it goes on along the beak.
 * dents: { at: [z, y], r: [across, up], by }[]: where the skin of both sides goes in (by < 0) or stands out, by at most so much.
 * at(t, a): a point of the skin; t: 0 tail - 1 beak, a: rad round it from the middle of the back, + to its left
 */
export function makeBody(line, throat, dents = []) {
  const n = line.length - 1;
  const along = (t) => {
    const x = clamp(t, 0, 1) * n, i = Math.min(n - 1, Math.floor(x)), g = (k) => line[clamp(i + k, 0, n)];
    return g(0).map((_, c) => catmull(g(-1)[c], g(0)[c], g(1)[c], g(2)[c], x - i));
  };
  const rows = Array.from({ length: 401 }, (_, i) => {
    const t = i / 400, v = along(t), a = along(t - 0.004), b = along(t + 0.004), l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    // both ends are rounded off
    const end = Math.sqrt(Math.max(0, 1 - Math.max(0, (t - 0.93) / 0.07) ** 2)) * Math.sqrt(Math.max(0, 1 - Math.max(0, (0.05 - t) / 0.05) ** 2));
    return { v, tz: (b[0] - a[0]) / l, ty: (b[1] - a[1]) / l, end };
  });
  const bare = (t, a, out = new THREE.Vector3()) => {
    const x = clamp(t, 0, 1) * 400, i = Math.min(399, Math.floor(x)), f = x - i, p = rows[i], q = rows[i + 1], m = (c) => lerp(p.v[c], q.v[c], f);
    const end = lerp(p.end, q.end, f), h = Math.cos(a) * (Math.cos(a) > 0 ? m(3) : m(4)) * end, tz = lerp(p.tz, q.tz, f), ty = lerp(p.ty, q.ty, f);
    return out.set(Math.sin(a) * m(2) * end, m(1) + tz * h, m(0) - ty * h);
  };
  // how far the skin goes forward for the throat, by height
  const fill = [], F = throat, low = F?.from[1], high = F && F.to[1] + 0.3;
  if (F) {
    const front = new Array(61).fill(-Infinity), p = new THREE.Vector3();
    for (let i = 0; i <= 1600; i++) { bare(i / 1600, Math.PI, p); const k = Math.round((p.y - low) / (high - low) * 60); if (k >= 0 && k <= 60) front[k] = Math.max(front[k], p.z); }
    for (let k = 0; k <= 60; k++) {
      const y = lerp(low, high, k / 60), u = Math.min(1, (y - low) / (F.to[1] - low));
      fill.push(front[k] > -Infinity ? Math.max(0, lerp(F.from[0], F.to[0], u) + F.full * 4 * u * (1 - u) + F.run * u ** 6 - front[k]) * step(high, F.to[1], y) : fill[k - 1] ?? 0);
    }
    for (let r = 0; r < 2; r++) { const was = fill.slice(); for (let k = 1; k < 60; k++) fill[k] = (was[k - 1] + 2 * was[k] + was[k + 1]) / 4; }
  }
  const throated = (t, a, out) => {
    const p = bare(t, a, out);
    if (!F || t < 0.4 || Math.cos(a) > 0 || p.y <= low || p.y >= high) return p;
    const x = (p.y - low) / (high - low) * 60, i = Math.min(59, Math.floor(x)), wide = lerp(F.wide[0], F.wide[1], Math.min(1, (p.y - low) / (F.to[1] - low)));
    p.z += lerp(fill[i], fill[i + 1], x - i) * Math.exp(-((p.x / wide) ** 2)) * step(0, -0.5, Math.cos(a));
    return p;
  };
  const pressed = [], at = (t, a, out) => {
    const p = throated(t, a, out), s = p.x < 0 ? -1 : 1;
    let x = 0, y = 0, z = 0;
    for (const { c, n, r, by } of pressed) {
      const dx = p.x * s - c.x, dy = p.y - c.y, dz = p.z - c.z, l = Math.hypot(n.x, n.z);
      const push = by * Math.exp(-(((dx * n.z - dz * n.x) / l / r[0]) ** 2) - (dy / r[1]) ** 2 - ((dx * n.x + dz * n.z) / l / 0.8) ** 2);
      x += n.x * push; y += n.y * push; z += n.z * push;
    }
    p.x += x * s; p.y += y; p.z += z;
    return p;
  };
  const e1 = new THREE.Vector3(), e2 = new THREE.Vector3(), e3 = new THREE.Vector3(), e4 = new THREE.Vector3();
  const normal = (t, a, out = new THREE.Vector3()) => {
    const u = clamp(t, 0.012, 0.988);
    at(u - 0.008, a, e1); at(u + 0.008, a, e2); at(u, a - 0.03, e3); at(u, a + 0.03, e4);
    return out.crossVectors(e4.sub(e3), e2.sub(e1)).normalize().negate();
  };
  /** How far out the skin is at (z, y) seen from the side, or null beside it. */
  const side = (z, y) => {
    let best = null, d = Infinity;
    for (const r of rows) { const k = (z - r.v[0]) ** 2 + (y - r.v[1]) ** 2; if (k < d) { d = k; best = r; } }
    const h = -(z - best.v[0]) * best.ty + (y - best.v[1]) * best.tz, k = h / (h > 0 ? best.v[3] : best.v[4]);
    return best.v[2] * best.end * Math.sqrt(Math.max(0, 1 - k * k));
  };
  /** The point of the skin at (z, y) seen from the side, one past the back's edge drawn in to it; out: 1 where it looks sideways, 0 upwards. free: 0-1, how far it is left where it is, as towards the end of the body. */
  const hug = (z, y, free = 0) => {
    let r = rows[0], d = Infinity;
    for (const o of rows) { const k = (z - o.v[0]) ** 2 + (y - o.v[1]) ** 2; if (k < d) { d = k; r = o; } }
    const h = -(z - r.v[0]) * r.ty + (y - r.v[1]) * r.tz, half = Math.max(0.05, (h > 0 ? r.v[3] : r.v[4]) * r.end), held = clamp(h, -half * 0.97, half * 0.97), k = held / half, to = lerp(held, h, free);
    return { x: r.v[2] * r.end * Math.sqrt(1 - k * k), z: z + r.ty * (h - to), y: y - r.tz * (h - to), out: lerp(k > 0 ? Math.sqrt(1 - k * k) : 1, 1, free) };
  };
  /** The point of the left side that is at (z, y) seen from the side: { t, a }. */
  const find = (z, y) => {
    const p = new THREE.Vector3(); let best = null, d = Infinity;
    for (let i = 0; i <= 200; i++) for (let j = 1; j < 60; j++) { at(i / 200, j / 60 * Math.PI, p); const k = (p.z - z) ** 2 + (p.y - y) ** 2; if (k < d) { d = k; best = { t: i / 200, a: j / 60 * Math.PI }; } }
    return best;
  };
  pressed.push(...dents.map((d) => { const { t, a } = find(...d.at); return { ...d, c: at(t, a), n: normal(t, a) }; }));
  const girth = (t) => { const v = along(t); return Math.PI * (v[2] + (v[3] + v[4]) / 2); };
  let length = 0; for (let i = 1; i < 401; i++) length += Math.hypot(rows[i].v[0] - rows[i - 1].v[0], rows[i].v[1] - rows[i - 1].v[1]);
  return { at, normal, side, hug, find, girth, length };
}

/** Collects triangles with a colour at every point. */
export function makeSheet() {
  const pos = [], nor = [], col = [], idx = [];
  return {
    /** A grid of (m + 1) x (n + 1) points: point(i, j, p, q) sets where and which way out, colour(i, j) gives the colour. */
    grid(m, n, point, colour) {
      const from = pos.length / 3, p = new THREE.Vector3(), q = new THREE.Vector3();
      for (let i = 0; i <= m; i++) for (let j = 0; j <= n; j++) { point(i, j, p, q); const c = colour(i, j); pos.push(p.x, p.y, p.z); nor.push(q.x, q.y, q.z); col.push(c.r, c.g, c.b, 1); }
      for (let i = 0; i < m; i++) for (let j = 0; j < n; j++) { const a = from + i * (n + 1) + j, b = a + n + 1; idx.push(a, b, a + 1, b, b + 1, a + 1); }
    },
    get points() { return pos.length / 3; },
    /** normals: true to work them out from the shape instead. */
    build(normals = false) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(pos.length / 3 * 2), 2));
      g.setAttribute('color', new THREE.Float32BufferAttribute(col, 4));
      g.setIndex(idx);
      if (normals) g.computeVertexNormals();
      return g;
    },
  };
}

/**
 * The skin and the small feathers over it, each pointing to the tail and over the one behind it.
 * look(t, a, point): { color, tip?, streak?, spot?: at its end, soft?: 0-1, from a feather with an edge to a wisp of down, loose?: how far its tip stands off }
 */
export function plumage(sheet, body, { size, look, random }) {
  const c = new THREE.Color();
  const p0 = new THREE.Vector3();
  sheet.grid(72, 40, (i, j, p, q) => { const a = (j / 40 - 0.5) * 2 * Math.PI; body.at(i / 72, a, p); body.normal(i / 72, a, q); p.addScaledVector(q, -0.02); },
    (i, j) => { const a = (j / 40 - 0.5) * 2 * Math.PI; const L0 = look(i / 72, a, body.at(i / 72, a, p0)); return L0.color.clone().multiplyScalar(0.72 + 0.2 * (L0.soft ?? 0)); });
  const side = new THREE.Vector3(), n0 = new THREE.Vector3();
  for (let t = 0.02, row = 0; t < 0.985; row++) {
    const s = size(t), n = Math.max(6, Math.round(body.girth(t) / (s * 0.62)));
    for (let k = 0; k < n; k++) {
      const a = ((k + (row % 2) * 0.5 + (random() - 0.5) * 0.5) / n - 0.5) * 2 * Math.PI, tt = clamp(t + (random() - 0.5) * s * 0.35 / body.length, 0, 0.99);
      const L = look(tt, a, body.at(tt, a, p0)), soft = L.soft ?? 0, long = s * (0.9 + random() * 0.3) * (1.7 + 0.9 * soft) / body.length, wide = s * (0.62 - 0.3 * soft) / Math.max(0.15, body.girth(tt) / (2 * Math.PI));
      const shade = 0.93 + random() * 0.14, root = 0.18 - 0.1 * soft, skew = (random() - 0.5) * 0.25, loose = (L.loose ?? 0.06) * s * (0.6 + random() * 0.8);
      sheet.grid(4, 2, (i, j, p, q) => {
        // v from + to -: the feather is drawn towards the tail, the skin towards the head, and both are to face outwards
        const u = i / 4, v = 1 - j, w = wide * Math.sqrt(Math.max(0, 1 - (Math.max(0, u - 0.35) / 0.65) ** 2.4)) * (0.55 + 0.45 * Math.min(1, u * 3));
        const ta = tt + long * (0.28 - u), aa = a + v * w + skew * wide * u;
        body.at(ta, aa, p); body.normal(ta, aa, n0);
        p.addScaledVector(n0, 0.012 + loose * u * u + (v === 0 ? 0.022 * s : 0));
        side.set(Math.cos(aa), 0, 0);
        q.copy(n0).addScaledVector(side, v * 0.22).normalize();
      }, (i, j) => {
        c.copy(L.color); const u = i / 4;
        if (L.streak && j === 1) c.lerp(L.streak, 0.85 * (u > 0.1 ? 1 : 0));
        if (L.spot && (j === 1 ? u > 0.4 : i === 3)) c.lerp(L.spot, 0.95);
        if (L.tip && u > 0.7) c.lerp(L.tip, step(0.7, 1, u));
        return c.multiplyScalar(shade * (1 - root + root * step(0, 0.7, u)) * (j === 1 ? 1 - 0.07 * soft : 0.97));
      });
    }
    t += s * 0.62 / body.length;
  }
}

/**
 * One large feather. place(u, v, p): the point u 0-1 along it and v cm to the side of its shaft.
 * colour(u, v) with v -1 to 1 across; lead: how much of its width is before the shaft
 */
export function quill(sheet, { width, point = 0.35, lead = 0.4, place, colour, bow = 0.12 }, cuts = 10) {
  const across = [-1, -0.55, -0.06, 0.06, 0.55, 1];
  sheet.grid(cuts, across.length - 1, (i, j, p) => {
    const u = i / cuts, v = across[j], full = Math.min(1, 0.45 + u * 2.2) * Math.pow(Math.max(0, 1 - Math.max(0, (u - (1 - point)) / point) ** 2.2), 0.5);
    place(u, v * full * width * (v < 0 ? lead : 1 - lead) * 1, p, -bow * width * v * v * full);
  }, (i, j) => colour(i / cuts, across[j]));
}
