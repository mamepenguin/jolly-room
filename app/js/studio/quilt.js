// The quilt of the bed, made to move: it is folded down to the foot of the bed and drawn up again.
// The made bed and the sleeper's quilt are cloths simulated at rest; their texture coordinates are
// metres along the cloth. On its way the quilt lies along one of the two shapes as far as the fold, is
// laid once under itself there, and has its end turned back on top. Where the fold is is all its shape
// depends on: what it has not come to does not stir, nor does any of it while no hand moves it.
import * as THREE from 'three';

const V = () => new THREE.Vector3();

const groups = (values) => {
  const out = [];
  for (const v of [...values].sort((a, b) => a - b)) if (!out.length || v - out.at(-1) > 0.004) out.push(v);
  return out;
};
const nearestOf = (list, v) => { let a = 0, b = list.length - 1; while (b - a > 1) { const m = (a + b) >> 1; if (list[m] > v) b = m; else a = m; } return v - list[a] < list[b] - v ? a : b; };

/** Meshes under a node with their vertices as floats in the node's own frame. */
function unpacked(node) {
  node.updateWorldMatrix(true, true);
  const back = node.matrixWorld.clone().invert(), meshes = [];
  node.traverse((m) => { if (m.isMesh) meshes.push(m); });
  return meshes.map((m) => {
    const to = back.clone().multiply(m.matrixWorld), turn = new THREE.Matrix3().getNormalMatrix(to), g = m.geometry.clone(), v = V();
    for (const [name, put] of [['position', () => v.applyMatrix4(to)], ['normal', () => v.applyMatrix3(turn).normalize()]]) {
      const a = m.geometry.attributes[name], out = new Float32Array(a.count * 3);
      for (let i = 0; i < a.count; i++) { v.fromBufferAttribute(a, i); put(); v.toArray(out, i * 3); }
      g.setAttribute(name, new THREE.BufferAttribute(out, 3).setUsage(THREE.DynamicDrawUsage));
    }
    g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 3).fill(1), 3).setUsage(THREE.DynamicDrawUsage));
    m.geometry = g; m.frustumCulled = false;
    node.add(m); m.position.set(0, 0, 0); m.quaternion.identity(); m.scale.set(1, 1, 1);
    return m;
  });
}

function normalsOf(P, nu, nv, out = new Float32Array(P.length)) {
  const w = nu + 1;
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
    const a = 3 * (j * w + Math.max(0, i - 1)), b = 3 * (j * w + Math.min(nu, i + 1)), c = 3 * (Math.max(0, j - 1) * w + i), d = 3 * (Math.min(nv, j + 1) * w + i), k = 3 * (j * w + i);
    const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], vx = P[d] - P[c], vy = P[d + 1] - P[c + 1], vz = P[d + 2] - P[c + 2];
    const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx, l = Math.hypot(x, y, z) || 1;
    out[k] = x / l; out[k + 1] = y / l; out[k + 2] = z / l;
  }
  return out;
}

function smoothed(P, nu, nv, times) {
  let A = P;
  for (let t = 0; t < times; t++) {
    const B = new Float32Array(A), w = nu + 1;
    for (let j = 1; j < nv; j++) for (let i = 0; i <= nu; i++) for (let k = 0; k < 3; k++) {
      const q = 3 * (j * w + i) + k, l = 3 * (j * w + Math.max(0, i - 1)) + k, r = 3 * (j * w + Math.min(nu, i + 1)) + k;
      B[q] = (A[q] * 2 + A[l] + A[r] + A[q - 3 * w] + A[q + 3 * w]) / 6;
    }
    A = B;
  }
  return A;
}

// the picture of the piping runs round its tube, a few centimetres
const PIPING = 0.12;
/** The cloth of a node as a grid at rest, and every vertex of its meshes (and of `riders`) tied to a point of it. */
function cloth(node, riders = []) {
  const meshes = unpacked(node), face = meshes.reduce((a, b) => (b.geometry.attributes.position.count > a.geometry.attributes.position.count ? b : a));
  const uv = face.geometry.attributes.uv, pos = face.geometry.attributes.position, n = uv.count;
  const us = Array.from({ length: n }, (_, i) => uv.getX(i)), vs = Array.from({ length: n }, (_, i) => 1 - uv.getY(i));
  const U = groups(us), W = groups(vs), nu = U.length - 1, nv = W.length - 1, w = nu + 1;
  const P = new Float32Array((nv + 1) * w * 3), seen = new Uint8Array((nv + 1) * w);
  for (let i = 0; i < n; i++) { const k = nearestOf(W, vs[i]) * w + nearestOf(U, us[i]); P.set([pos.getX(i), pos.getY(i), pos.getZ(i)], 3 * k); seen[k] = 1; }
  if (seen.some((s) => !s)) return null;
  const length = W.at(-1), mid = nu >> 1;
  // where it is turned back: the point farthest from the foot
  let top = 0;
  const along = (j) => Math.abs(P[3 * (j * w + mid) + 2] - P[3 * mid + 2]);
  for (let j = 0; j <= nv; j++) if (along(j) > along(top)) top = j;
  const N = normalsOf(P, nu, nv), up = N[3 * ((nv >> 1) * w + mid) + 1] > 0 ? 1 : -1;
  for (let k = 0; k < N.length; k++) N[k] *= up;
  const soft4 = smoothed(P, nu, nv, 3), soft = smoothed(P, nu, nv, 14), softN = normalsOf(soft, nu, nv);
  for (let k = 0; k < softN.length; k++) softN[k] *= up;

  // a cell of the grid's points, for finding the nearest
  const cells = new Map(), CELL = 0.05, at = (v) => Math.floor(v / CELL), key = (a, b, c) => ((a + 512) * 1024 + b + 512) * 1024 + c + 512;
  for (let k = 0; k < seen.length; k++) { const c = key(at(P[3 * k]), at(P[3 * k + 1]), at(P[3 * k + 2])); if (!cells.has(c)) cells.set(c, []); cells.get(c).push(k); }
  const nearest = (x, y, z) => {
    const X = at(x), Y = at(y), Z = at(z); let best = 0, least = Infinity;
    for (let r = 1; r < 5 && least === Infinity; r++) for (let a = -r; a <= r; a++) for (let b = -r; b <= r; b++) for (let c = -r; c <= r; c++) {
      // the cells within were empty the time before
      if (r > 1 && Math.max(Math.abs(a), Math.abs(b), Math.abs(c)) < r) continue;
      const cell = cells.get(key(X + a, Y + b, Z + c));
      if (cell) for (const k of cell) { const d = (P[3 * k] - x) ** 2 + (P[3 * k + 1] - y) ** 2 + (P[3 * k + 2] - z) ** 2; if (d < least) { least = d; best = k; } }
    }
    return best;
  };
  // the piping goes by how far along the rim it is, which is what its picture has: beside it lie other layers
  const rim = [];
  for (let i = 0; i < nu; i++) rim.push(i);
  for (let j = 0; j < nv; j++) rim.push(j * w + nu);
  for (let i = nu; i > 0; i--) rim.push(nv * w + i);
  for (let j = nv; j > 0; j--) rim.push(j * w);
  const gone = [0], gap = (a, b) => Math.hypot(P[3 * a] - P[3 * b], P[3 * a + 1] - P[3 * b + 1], P[3 * a + 2] - P[3 * b + 2]);
  for (let k = 0; k < rim.length; k++) gone.push(gone[k] + gap(rim[k], rim[(k + 1) % rim.length]));
  const onRim = (far, x, y, z) => {
    const whole = gone[rim.length]; let best = 0, least = Infinity;
    for (let k = 0; k < rim.length; k++) {
      const a = Math.abs(gone[k] - far * whole); if (Math.min(a, whole - a) > 0.12) continue;
      const d = Math.hypot(P[3 * rim[k]] - x, P[3 * rim[k] + 1] - y, P[3 * rim[k] + 2] - z); if (d < least) { least = d; best = rim[k]; }
    }
    return best;
  };
  // by where its picture says it is on the cloth, where that is near: the layers of the part turned back lie close together
  const tie = (m, i, p, round) => {
    const t = m.geometry.attributes.uv, u = t.getX(i), v = 1 - t.getY(i), x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    if (round && v < PIPING) return onRim(u / round, x, y, z);
    if (meshes.includes(m) && u <= U.at(-1) + 0.01 && v >= -0.01 && v <= length + 0.01) {
      const k = nearestOf(W, v) * w + nearestOf(U, u);
      if (m === face || Math.hypot(P[3 * k] - x, P[3 * k + 1] - y, P[3 * k + 2] - z) < 0.04) return k;
    }
    return nearest(x, y, z);
  };
  const tied = [...meshes, ...riders].map((m) => {
    const p = m.geometry.attributes.position, q = m.geometry.attributes.normal, t = m.geometry.attributes.uv; let round = 0;
    if (meshes.includes(m) && m !== face) for (let i = 0; i < p.count; i++) if (1 - t.getY(i) < PIPING) round = Math.max(round, t.getX(i));
    return { m, p, q, face: m === face, lining: meshes.includes(m) && m !== face, c: m.geometry.attributes.color, p0: p.array.slice(), n0: q.array.slice(),
      to: Uint32Array.from({ length: p.count }, (_, i) => tie(m, i, p, round)) };
  });
  return { nu, nv, w, W, U, P, N, up, soft4, soft, softN, top, length, width: U.at(-1), main: W[top], tied, dirty: false, at: new Float32Array(P.length), atN: new Float32Array(P.length), shade: new Float32Array(seen.length) };
}

const T = new THREE.Matrix3(), I = new THREE.Matrix3();
// every vertex keeps its place beside the point of the grid it is tied to, in the frame of the cloth there
function drape(C) {
  const { w, nu, nv, P, N, at, atN } = C, turns = new Float32Array(9 * (nv + 1) * w), basis = (A, M, i, j, k, m) => {
    const l = 3 * (j * w + Math.max(0, i - 1)), r = 3 * (j * w + Math.min(nu, i + 1));
    let x = A[r] - A[l], y = A[r + 1] - A[l + 1], z = A[r + 2] - A[l + 2]; const nx = M[3 * k], ny = M[3 * k + 1], nz = M[3 * k + 2], d = x * nx + y * ny + z * nz;
    x -= d * nx; y -= d * ny; z -= d * nz; const q = Math.hypot(x, y, z) || 1; x /= q; y /= q; z /= q;
    return m.set(x, nx, y * nz - z * ny, y, ny, z * nx - x * nz, z, nz, x * ny - y * nx);
  };
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) { const k = j * w + i; basis(at, atN, i, j, k, T).multiply(basis(P, N, i, j, k, I).transpose()).toArray(turns, 9 * k); }
  for (const { p, q, c, p0, n0, to, face } of C.tied) {
    const a = p.array, b = q.array;
    for (let i = 0; i < to.length; i++) {
      const k = to[i], e = 9 * k, o = 3 * i, x = p0[o] - P[3 * k], y = p0[o + 1] - P[3 * k + 1], z = p0[o + 2] - P[3 * k + 2], n = [n0[o], n0[o + 1], n0[o + 2]];
      for (let r = 0; r < 3; r++) {
        a[o + r] = at[3 * k + r] + turns[e + r] * x + turns[e + 3 + r] * y + turns[e + 6 + r] * z;
        b[o + r] = turns[e + r] * n[0] + turns[e + 3 + r] * n[1] + turns[e + 6 + r] * n[2];
        c.array[o + r] = C.shade[k];
      }
      // the bottom of a crease faces its side; drawn flat it would be a black line on the cloth
      const off = face ? FACES - (b[o] * atN[3 * k] + b[o + 1] * atN[3 * k + 1] + b[o + 2] * atN[3 * k + 2]) : 0;
      if (off > 0) for (let r = 0; r < 3; r++) b[o + r] += atN[3 * k + r] * off;
    }
    p.needsUpdate = q.needsUpdate = c.needsUpdate = true;
  }
  C.dirty = true;
}

function restore(C) {
  if (!C.dirty) return;
  for (const { p, q, c, p0, n0 } of C.tied) { p.array.set(p0); q.array.set(n0); c.array.fill(1); p.needsUpdate = q.needsUpdate = c.needsUpdate = true; }
  C.dirty = false;
}

// ---- the quilt on its way ----
const sm = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const ease = (x) => { const u = Math.min(1, Math.max(0, x)); return u * u * u * (u * (6 * u - 15) + 10); };
const mix = (a, b, k) => a + (b - a) * k;
const MODELLED = 0.18;                 // m short of the top from where the lining it was modelled with fits again: the plain one lets its padding through
const FACES = 0.6;                     // how much the upper side of the cloth faces out at the least, 0-1
const HANGING = 0.55;                   // how high its layers lie on one another where it hangs, 1 as on the bed
const INSIDE = 0.1;                    // m from the edge of the part turned back to the turn below it
const LAYER = 0.015, EDGE = 0.012;    // m: how round it is folded under itself, and where it is turned back
const PILE = 0.47, BACK = 0.40;       // m from the foot to the fold with it folded down, and how much is turned back then
const ASKEW = 0.07;                   // m its open side is farther down than the side at the wall

/** Where a point `s` along the cloth is: [m along the shape it lies on, m above it]. fold, back: m; length: of the cloth. */
function laid(s, fold, back, length, out) {
  const spare = Math.max(0, length - fold - back), r = Math.max(1e-4, LAYER * sm(0, 0.2, spare)), e = EDGE * sm(0, 0.2, spare) + 0.016;
  // the turn below keeps within the part turned back, or it would be seen past its edge; nobody sees that it is drawn together for that
  const loose = Math.max(0, (spare - Math.PI * (2 * r + e)) / 2), under = Math.min(loose, Math.max(0, back - INSIDE)), a = fold - 2 * r;
  // up to the first turn, back under, forward again, and over the top
  let t = s;
  if (t <= a) { out[0] = t; out[1] = 0; return out; } t -= a;
  const drawn = 2 * (loose - under), way = Math.PI * (2 * r + e) + 2 * under + 2 * r - e;
  t = t < way + drawn ? t * way / (way + drawn) : t - drawn;
  if (t <= Math.PI * r) { out[0] = a + r * Math.sin(t / r); out[1] = r * (1 - Math.cos(t / r)); return out; } t -= Math.PI * r;
  if (t <= under) { out[0] = a - t; out[1] = 2 * r; return out; } t -= under;
  if (t <= Math.PI * r) { out[0] = a - under - r * Math.sin(t / r); out[1] = 3 * r - r * Math.cos(t / r); return out; } t -= Math.PI * r;
  const on = under + (fold - e - a);
  if (t <= on) { out[0] = a - under + t; out[1] = 4 * r; return out; } t -= on;
  const top = a - under + on;
  if (t <= Math.PI * e) { out[0] = top + e * Math.sin(t / e); out[1] = 4 * r + e * (1 - Math.cos(t / e)); return out; } t -= Math.PI * e;
  // past what is folded under it it lies on the rest of the quilt
  out[0] = top - t; out[1] = mix(4 * r + 2 * e, 0.032 + 2 * r, sm(under, under + 0.14, t));
  return out;
}

function makeFolds(D, S, lining) {
  // a cloth's shape at rest without its small creases, by the share across it and metres from the foot
  const sampler = (C, A) => {
    const row = Float32Array.from({ length: C.top + 1 }, (_, j) => C.W[j]);
    return (u, s, out) => {
      const a = Math.min(C.nu - 1e-3, Math.max(0, u * C.nu)), p = a | 0, x = a - p;
      let q = Math.min(C.top - 1, Math.max(0, (s / C.main * C.top) | 0));
      while (q > 0 && row[q] > s) q--; while (q < C.top - 1 && row[q + 1] < s) q++;
      const v = (s - row[q]) / (row[q + 1] - row[q]), k = 3 * (q * C.w + p), l = k + 3 * C.w;
      for (let c = 0; c < 3; c++) out[c] = mix(mix(A[k + c], A[k + 3 + c], x), mix(A[l + c], A[l + 3 + c], x), v);
      return out;
    };
  };
  // over the sleeper it hangs in waves its layers would turn over in
  const even = smoothed(S.P, S.nu, S.nv, 90), evenN = normalsOf(smoothed(even, S.nu, S.nv, 60), S.nu, S.nv).map((v) => v * S.up);
  const flat = sampler(D, D.soft4), flatN = sampler(D, D.softN), high = sampler(S, even), highN = sampler(S, evenN);
  const q = [0, 0, 0], n = [0, 0, 0], h = [0, 0, 0], g = [0, 0];
  const now = { cloth: null, fold: 0, risen: 0, hands: [] };
  // m the cloth is held up at a place: at the fold most, between the hands and round each of them
  const heldUp = (u, s, on) => {
    const H = now.hands; if (!H.length) return 0;
    let v = 0, w = 0;
    const lo = H.reduce((a, b) => (a.u < b.u ? a : b)), hi = H.reduce((a, b) => (a.u > b.u ? a : b));
    if (lo !== hi && u > lo.u && u < hi.u) { const t = (u - lo.u) / (hi.u - lo.u); v = mix(lo.up, hi.up, t) * (1 - 0.35 * Math.sin(Math.PI * t)); w = 1; }
    else { const e = u <= lo.u ? lo : hi; v = e.up; w = Math.exp(-(((u - e.u) / 0.4) ** 2)); }
    return v * w * Math.exp(-(((s - now.fold) / 0.3) ** 2)) * Math.max(on, sm(0.3, 0, now.fold - s) * sm(PILE, PILE + 0.25, s));
  };
  /** The shape it lies on, m in the bed's frame, at the share across and m from the foot; how it faces goes to n. on: 0-1 how far up in the layers. */
  const under = (C, u, s, on = 1) => {
    flat(u, s, q); flatN(u, s, n);
    const k = C === S ? now.risen : 0;
    if (k) { high(u, s, h); for (let c = 0; c < 3; c++) q[c] = mix(q[c], h[c], k); highN(u, s, h); for (let c = 0; c < 3; c++) n[c] = mix(n[c], h[c], k); }
    const l = Math.hypot(n[0], n[1], n[2]) || 1; n[0] /= l; n[1] /= l; n[2] /= l;
    q[1] += heldUp(u, s, on);
    return q;
  };
  const backOf = (C, fold) => mix(BACK, C.length - C.main, sm(PILE, C.main, fold));
  const foldAt = (C, u) => Math.max(0.2, now.fold - ASKEW * (u - 0.4) * sm(0, 0.35, C.main - now.fold));
  const lay = (C, out, crease) => {
    const { nu, nv, w, W, U, width, main } = C, up = main - now.fold, settled = crease ? sm(0.35, 0, up) : 0;
    // folded down both quilts are of one size, or one would show when it takes the other's place
    const size = mix(D.length / C.length, 1, C === S ? now.risen : 1), length = C.length * size, high = 4 * LAYER + 2 * EDGE;
    for (let i = 0; i <= nu; i++) {
      const u = U[i] / width, fold = foldAt(C, u), back = backOf(C, fold);
      for (let j = 0; j <= nv; j++) {
        const o = 3 * (j * w + i), s = W[j] * size; laid(s, fold, back, length, g); under(C, u, g[0], Math.min(1, g[1] / high));
        // hanging down the side of the bed its layers lie closer
        const high1 = g[1] * mix(HANGING, 1, Math.abs(n[1]));
        for (let c = 0; c < 3; c++) out[o + c] = q[c] + n[c] * high1;
        if (!crease) continue;
        // the creases it was modelled with, but not where they would come through the part turned back
        const keep = sm(0, 0.3, fold - back - s) * (C === S ? now.risen : 1);
        for (let c = 0; c < 3; c++) out[o + c] += crease[o + c] * keep;
        // it is dark under the part turned back
        C.shade[j * w + i] = 1 - 0.45 * sm(-0.05, 0.03, s - (fold - back)) * sm(0, 0.12, fold - s) * sm(0.02, 0.3, up);
        // on the way from the one shape to the other the part turned back would pass through what it lies on
        const clear = 0.24 * settled * (1 - settled) * sm(0, 0.04, s - fold);
        for (let c = 0; c < 3; c++) out[o + c] = mix(out[o + c], C.P[o + c], settled) + n[c] * clear;
      }
    }
    return out;
  };
  for (const [C, risen] of [[D, 0], [S, 1]]) {
    now.fold = C.main; now.risen = risen;
    const plain = lay(C, new Float32Array(C.P.length)); C.crease = C.P.map((v, k) => v - plain[k]);
  }
  // the lining is modelled only where it is turned back; on its way more of it is seen
  for (const C of [D, S]) {
    const count = C.w * (C.nv + 1), geo = new THREE.BufferGeometry(), at = new THREE.BufferAttribute(new Float32Array(3 * count), 3), nor = new THREE.BufferAttribute(new Float32Array(3 * count), 3), uv = new Float32Array(2 * count), index = [];
    for (let j = 0; j <= C.nv; j++) for (let i = 0; i <= C.nu; i++) {
      const k = j * C.w + i; uv.set([C.U[i], 1 - C.W[j]], 2 * k);
      if (i < C.nu && j < C.nv) index.push(...(C.up < 0 ? [k, k + 1, k + C.w, k + 1, k + C.w + 1, k + C.w] : [k, k + C.w, k + 1, k + 1, k + C.w, k + C.w + 1]));
    }
    geo.setAttribute('position', at); geo.setAttribute('normal', nor); geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); geo.setIndex(index);
    C.back = new THREE.Mesh(geo, lining(C)); C.back.frustumCulled = false; C.back.visible = false; C.back.raycast = () => {};
    C.tied[0].m.parent.add(C.back);
    // of the modelled lining only the piping round the rim stays
    C.rims = C.tied.filter((t) => t.lining).map(({ m }) => {
      const whole = m.geometry.index, t = m.geometry.attributes.uv, piping = [];
      for (let i = 0; i < whole.count; i += 3) if ([0, 1, 2].every((c) => 1 - t.getY(whole.getX(i + c)) < PIPING)) piping.push(whole.getX(i), whole.getX(i + 1), whole.getX(i + 2));
      return { m, whole, piping: new THREE.BufferAttribute(new Uint32Array(piping), 1) };
    });
    C.line = () => {
      // where it is not folded only its upper side is seen, and its creases are sharper than the lining is far from it
      let from = 0; while (from < C.nv && C.W[from] < now.fold - 2 * ASKEW) from++;
      geo.setDrawRange(6 * C.nu * from, Infinity);
      for (let k = 0; k < count; k++) {
        const j = (k / C.w) | 0, i = k % C.w, rim = Math.min(1, Math.min(i, C.nu - i, j, C.nv - j) / 5);
        for (let c = 0; c < 3; c++) { at.array[3 * k + c] = C.at[3 * k + c] - C.atN[3 * k + c] * (0.002 + 0.008 * rim); nor.array[3 * k + c] = -C.atN[3 * k + c]; }
      }
      at.needsUpdate = nor.needsUpdate = true;
    };
  }
  const seen = (C, moving) => { C.back.visible = moving; for (const { m, whole, piping } of C.rims) m.geometry.index = moving ? piping : whole; };
  return {
    now, under, foldAt,
    /** How far a thing lying on the foot of the quilt is moved as the sleeper is under it, at m from the side at the wall and from the foot. */
    lifted(x, s, out) {
      flat(x / D.width, s, h); const [a, b, c] = h; under(S, (x + (S.width - D.width) * now.risen) / mix(D.width, S.width, now.risen), s, 0);
      out[0] = q[0] - a; out[1] = q[1] - b + 0.022 * now.risen; out[2] = q[2] - c;
      return out;
    },
    /** m from the foot to where the fold is with its edge at a place of the bed. */
    foldBy(C, u, z) { let a = 0.2, b = C.main; for (let k = 0; k < 14; k++) { const m = (a + b) / 2; if (under(C, u, m)[2] > z) a = m; else b = m; } return (a + b) / 2; },
    show(C) {
      for (const o of [D, S]) seen(o, o === C && C.main - now.fold > MODELLED);
      lay(C, C.at, C.crease);
      normalsOf(C.at, C.nu, C.nv, C.atN); for (let k = 0; k < C.atN.length; k++) C.atN[k] *= C.up;
      drape(C); C.line();
    },
    end() { for (const o of [D, S]) seen(o, false); },
  };
}

// s into each move: when the hands have hold of the quilt and let it go. to: m from the foot to the fold then, 'up' all the way up.
// hands: 'both', or 'near': only the one towards the head of the bed
export const STAGES = {
  fold: { cloth: 'day', hands: 'both', grab: 0.75, free: 2.15, to: 0.95, dur: 2.7 },
  tuck: { cloth: 'day', hands: 'near', grab: 0.72, free: 1.45, to: PILE },
  make: { cloth: 'day', hands: 'both', grab: 0.75, free: 2.5, to: 'up', dur: 3.2 },
  cover: { cloth: 'sleep', hands: 'both', grab: 0.8, free: 2.3, to: 'up', dur: 3.1 },
  push: { cloth: 'sleep', hands: 'both', grab: 0.7, free: 1.9, to: PILE, dur: 2.5 },
};

/**
 * The bed under the quilt as one lies down on it. The night's has a pillow of its own, larger than the day's: nobody
 * changes it, so the day's stays and is pressed in as far as the night's is, and the mattress gives way as it does there.
 */
function makeBed(day, sleep) {
  const nights = unpacked(sleep), parts = [], CELL = 0.03;
  const heights = (g, low) => {
    const top = new Map(), p = g.attributes.position, key = (x, z) => `${Math.round(x / CELL)} ${Math.round(z / CELL)}`;
    for (let i = 0; i < p.count; i++) { const k = key(p.getX(i), p.getZ(i)), y = p.getY(i); if (!top.has(k) || y > top.get(k)) top.set(k, y); }
    return (x, z) => {
      let sum = 0, n = 0;
      for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) { const y = top.get(key(x + i * CELL, z + j * CELL)); if (y !== undefined) { sum += y; n++; } }
      return n ? sum / n : low;
    };
  };
  for (const m of unpacked(day)) {
    const night = nights.find((o) => o.material.name === m.material.name), g = m.geometry, p = g.attributes.position;
    if (!night) continue;
    const from = p.array.slice(), n = night.geometry.attributes.position; let to;
    if (n.count === p.count) to = n.array;
    else {
      const top = heights(night.geometry, Infinity), own = heights(g, 0);
      let low = Infinity; for (let i = 1; i < from.length; i += 3) low = Math.min(low, from[i]);
      to = from.slice();
      for (let i = 0; i < from.length; i += 3) {
        const [x, y, z] = [from[i], from[i + 1], from[i + 2]], k = Math.min(1, Math.max(0.15, (top(x, z) - low) / Math.max(0.02, own(x, z) - low)));
        to[i + 1] = low + (y - low) * k;
      }
    }
    // vertices at one place, split by a seam of its texture, face one way
    const at = new Map(), one = Int32Array.from({ length: p.count }, (_, i) => { const k = [0, 1, 2].map((c) => from[3 * i + c].toFixed(5)).join(); if (!at.has(k)) at.set(k, i); return at.get(k); });
    parts.push({ g, p, from, to, one, facing: g.attributes.normal.array.slice(), plain: n.count === p.count });
  }
  let was = 0;
  return {
    /** k: 0-1 how far it is lain on. */
    press(k) {
      if (k === was) return;
      was = k;
      for (const { g, p, from, to, one, facing, plain } of parts) {
        for (let i = 0; i < from.length; i++) p.array[i] = mix(from[i], to[i], k);
        p.needsUpdate = true;
        if (plain) continue;
        const n = g.attributes.normal;
        if (!k) n.array.set(facing);
        else {
          const a = p.array, sum = new Float32Array(n.array.length), I = g.index.array;
          for (let t = 0; t < I.length; t += 3) {
            const [i, j, l] = [3 * I[t], 3 * I[t + 1], 3 * I[t + 2]], [ux, uy, uz] = [a[j] - a[i], a[j + 1] - a[i + 1], a[j + 2] - a[i + 2]], [vx, vy, vz] = [a[l] - a[i], a[l + 1] - a[i + 1], a[l + 2] - a[i + 2]];
            const f = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
            for (const e of [i, j, l]) { const o = 3 * one[e / 3]; for (let c = 0; c < 3; c++) sum[o + c] += f[c]; }
          }
          for (let i = 0; i < one.length; i++) { const o = 3 * one[i], q = Math.hypot(sum[o], sum[o + 1], sum[o + 2]) || 1; for (let c = 0; c < 3; c++) n.array[3 * i + c] = sum[o + c] / q; }
        }
        n.needsUpdate = true;
      }
    },
  };
}

/**
 * book: one lying on the made bed, if any. put(o, on, gently): shows or hides it, or the blanket over the foot of the bed.
 * null in a room whose bed has not the two quilts and the two sheets of assets/studio's bedding.
 * @returns {{ want: (name: string, on: boolean, gently?: boolean) => boolean, set: (now: object | null) => void } | null}
 *   want: tells it whether a thing of the bed is to be seen at rest; true if it takes care of that.
 *   set: { stage: a key of STAGES, null for folded down, t: s into it, hands: [left, right] in the world,
 *   lying: 0-1 } while it is on its way; null at rest
 */
export function makeQuilt(root, lib, book = null, put = (o, on) => { o.visible = on; }) {
  const node = (n) => root.getObjectByName(`Prop_${n}`);
  const day = node('Duvet_Day'), sleep = node('Duvet_Sleep'), sheets = { day: node('Sheet_Day'), sleep: node('Sheet_Sleep') }, throwOver = node('Blanket_Folded');
  // where the bed is made before one's eyes they stay in their place of the day, asleep or not: nobody is seen
  // carrying them, and beside the bed they lie where it stands to make it
  const slippers = { day: node('Slippers_Day'), sleep: node('Slippers_Sleep') };
  let stay = false;
  if (!day || !sleep || !sheets.day || !sheets.sleep) return null;
  const bare = { value: 0 }, bareBed = { value: 0 };
  const bed = makeBed(sheets.day, sheets.sleep);
  const riders = throwOver ? unpacked(throwOver) : [];
  const D = cloth(day, riders), S = cloth(sleep);
  if (!D || !S) return null;
  for (const o of [day, sleep, sheets.day, sheets.sleep, throwOver].filter(Boolean)) o.traverse((m) => { if (m.isMesh) m.material = lib.bared(m.material.name, o === sheets.day || o === sheets.sleep ? bareBed : bare, 'color' in m.geometry.attributes); });
  const nodes = [day, sleep, sheets.day, sheets.sleep, throwOver, book, slippers.day, slippers.sleep].filter(Boolean), wanted = new Map(nodes.map((o) => [o, o.visible]));
  // the throw lies on the foot of either quilt, and hangs over the end of the bed as it did
  const over = { ...D, tied: D.tied.filter((t) => riders.includes(t.m)), at: D.P.slice(), atN: new Float32Array(D.P.length), shade: new Float32Array(D.shade.length).fill(1), dirty: false };
  D.tied = D.tied.filter((t) => !riders.includes(t.m));
  const folds = makeFolds(D, S, (C) => lib.get(C.tied.find((t) => t.lining).m.material.name, false)), F = folds.now;
  const moved = [0, 0, 0];
  const layOver = (C) => {
    if (!riders.length) return;
    const flat = C === D || !F.risen;
    if (flat && !over.dirty && F.fold > 0.7) return;
    for (let i = 0; i <= D.nu; i++) {
      const u = D.U[i] / D.width, fold = folds.foldAt(C, u), back = mix(BACK, C.length - C.main, sm(PILE, C.main, F.fold));
      for (let j = 0; j <= D.nv; j++) {
        const o = 3 * (j * D.w + i), s = Math.min(D.W[j], D.main), loose = ease(j / 4);
        for (let c = 0; c < 3; c++) over.at[o + c] = D.P[o + c];
        if (!flat && loose) { folds.lifted(D.U[i], s, moved); for (let c = 0; c < 3; c++) over.at[o + c] += moved[c] * loose; }
        over.shade[j * D.w + i] = 1 - 0.45 * sm(-0.05, 0.03, s - (fold - back)) * sm(0.02, 0.3, C.main - F.fold);
      }
    }
    normalsOf(over.at, D.nu, D.nv, over.atN); for (let k = 0; k < over.atN.length; k++) over.atN[k] *= D.up;
    drape(over);
  };
  let held = false;
  const rest = (gently = false) => {
    const asleep = Boolean(wanted.get(sleep)) && !wanted.get(day);
    for (const [o, on] of wanted) if (o === throwOver) put(o, on || asleep, gently); else if (o === book) put(o, on, gently); else o.visible = on;
    if (stay && slippers.day && slippers.sleep) { slippers.day.visible = wanted.get(slippers.day) || wanted.get(slippers.sleep); slippers.sleep.visible = false; }
    if (stay) { sheets.day.visible = true; sheets.sleep.visible = false; bed.press(Number(asleep)); bareBed.value = Number(asleep); }
    if (asleep === over.asleep) return;
    over.asleep = asleep;
    if (asleep) { Object.assign(F, { fold: S.main, risen: 1, hands: [] }); layOver(S); } else restore(over);
  };
  const back = new THREE.Matrix4();
  let last = null, grip = null, was = '';
  const across = (C, x, s) => { let best = 0, least = Infinity; for (let i = 0; i <= 24; i++) { const d = Math.abs(folds.under(C, i / 24, s)[0] - x); if (d < least) { least = d; best = i / 24; } } return best; };
  return {
    want(name, on, gently = false) { const o = nodes.find((x) => x.name === name); if (!o) return false; wanted.set(o, on); if (!held) rest(gently); return true; },
    get now() { return held; },
    /** What is seen of it on its way: { fold: m from the foot to its fold, grip: the hands on it, or null }. */
    get state() { return { fold: F.fold, grip, points: held ? (F.cloth === 'day' ? D : S).at : null }; },
    set(now) {
      if (!stay) { stay = true; if (!held) rest(); }
      if (!now) {
        if (!held) return;
        held = false; bare.value = 0; over.asleep = null; last = grip = null;
        rest(); restore(D); restore(S); folds.end();
        return;
      }
      const { stage, t, hands, lying } = now, plan = STAGES[stage], inverse = back.copy(day.matrixWorld).invert().clone();
      const inBed = (h) => V().copy(h).applyMatrix4(inverse);
      if (stage !== last) {
        last = stage; grip = null; F.hands = [];
        if (stage && F.cloth !== plan.cloth || !held) {
          F.cloth = plan ? plan.cloth : lying < 0.5 ? 'day' : 'sleep';
          if (!held) F.fold = !stage || plan.to === 'up' ? PILE : (F.cloth === 'day' ? D : S).main;
        }
      }
      held = now;
      const C = F.cloth === 'day' ? D : S, end = plan && (plan.to === 'up' ? C.main : plan.to);
      F.risen = C === S ? sm(PILE, PILE + 0.4, F.fold) : 0;
      if (stage && t >= plan.grab && !grip && t < plan.free) {
        const own = hands.map(inBed), near = own[0].z < own[1].z ? 0 : 1;
        grip = { from: F.fold, near, by: plan.hands === 'near' ? [near] : [0, 1], short: own[near].z - folds.under(C, 0.6, F.fold)[2] };
      }
      if (grip && t < plan.free + 0.3) {
        const own = hands.map(inBed), k = (t - plan.grab) / (plan.free - plan.grab), on = sm(0, 0.18, k) * (1 - sm(plan.free, plan.free + 0.3, t));
        // the fold goes with the hands, and is laid down where it belongs
        const z = own[grip.near].z, u = across(C, own[grip.near].x, F.fold);
        F.hands = [];
        // over who lies there one step of the hand is a long way along the quilt: it goes evenly there
        const led = C === S ? mix(grip.from, end, sm(0, 1, k)) : folds.foldBy(C, u, z - grip.short * (1 - ease(k * 2)));
        const want = C === S ? led : mix(mix(grip.from, led, ease(k * 3)), end, ease((k - 0.45) / 0.55));
        F.fold = end > grip.from ? Math.min(C.main, Math.max(F.fold, want)) : Math.max(end, Math.min(F.fold, want));
        if (k >= 1) F.fold = end;
        F.hands = grip.by.map((i) => { const v = across(C, own[i].x, F.fold), y = folds.under(C, v, F.fold)[1] + 0.09; return { u: v, up: Math.max(0, Math.min(0.45, own[i].y - y)) }; }).map((h) => ({ ...h, up: h.up * on }));
      } else if (grip) { grip = null; F.hands = []; F.fold = end; }
      const top = C.main - F.fold;
      // the light baked into it fits it only where it lies at rest: it goes before the hands take the quilt and is back after they let go
      const rests = !stage ? 0 : plan.to === 'up' ? sm(plan.free + 0.1, plan.dur, t) : stage === 'fold' || stage === 'push' ? 1 - sm(0, plan.grab, t) : 0;
      bare.value = 1 - rests;
      const same = `${F.cloth} ${F.fold} ${F.risen}`;
      // folded down it lies still, whoever moves beside it
      if (stage || same !== was) { folds.show(C); layOver(C); }
      was = same;
      // it has time to go before the hands take the quilt: one that moves would come up through it
      if (book) put(book, C === D && Boolean(wanted.get(book)) && top < 0.02 && stage !== 'fold', true);
      day.visible = C === D; sleep.visible = C === S;
      if (throwOver) put(throwOver, true);
      bed.press(sm(0.55, 1, lying));
      bareBed.value = C === S ? 1 : bare.value;
    },
  };
}
