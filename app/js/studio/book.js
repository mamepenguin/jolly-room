// A bound book that opens in the hands: boards on a spine, two blocks of pages that arch out of the gutter, and one leaf
// that bends as it is turned. The spine runs along z at x = 0 and the front board is on top when it is shut. Whoever reads
// it is at -z: its left page is at +x.
import * as THREE from 'three';
import { INKED, drawPages } from './pages.js';

const BOARD = 0.0028;     // m thick
const EDGE = 0.004;       // m the boards stand out round the pages
const FAN = 0.011;        // m the uppermost page falls short of the lowest at the outer edge of an open book
const SUNK = 0.4;         // of the height of the pages, what is left of it in the gutter
const TAIL = 0.045;       // m of the ribbon below the pages
const FOIL = 0.0008;      // m the gilt stands off the cloth
const LAP = 0.0035;       // m the cloth of the spine laps over the boards
const GAPE = 0.7;         // rad the boards lean towards the reader, both together, when it is open in the hands
const clamp01 = (v) => Math.min(1, Math.max(0, v));
const smooth = (t) => t * t * (3 - 2 * t);
const mix = (a, b, k) => a + (b - a) * k;

/** Flat grids in one geometry, each its own side of a thing: [{ nu, nv, uv(u, v) → [s, t] }], moved by set(i, (u, v) → [x, y, z]). */
function patches(list) {
  const uv = [], index = [], from = [];
  let n = 0;
  for (const { nu, nv, uv: at, back } of list) {
    from.push(n);
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) uv.push(...at(i / nu, j / nv));
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
      const a = n + j * (nu + 1) + i, b = a + 1, c = a + nu + 1, d = c + 1;
      index.push(...(back ? [a, c, b, b, c, d] : [a, b, c, b, d, c]));
    }
    n += (nu + 1) * (nv + 1);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(uv), 2));
  geo.setIndex(index);
  return {
    geo,
    set(k, at) {
      const { nu, nv } = list[k], p = geo.attributes.position;
      for (let j = 0, i = from[k]; j <= nv; j++) for (let h = 0; h <= nu; h++, i++) p.setXYZ(i, ...at(h / nu, j / nv));
    },
    /** What a grid shows: the same grid of another part of the picture. */
    show(k, at) {
      const { nu, nv } = list[k], t = geo.attributes.uv;
      for (let j = 0, i = from[k]; j <= nv; j++) for (let h = 0; h <= nu; h++, i++) t.setXY(i, ...at(h / nu, j / nv));
      t.needsUpdate = true;
    },
    done() { geo.attributes.position.needsUpdate = true; geo.computeVertexNormals(); geo.computeBoundingBox(); geo.computeBoundingSphere(); },
  };
}

/** Gilt lines and a crescent with its star on the outside of a board, `w` by `d` m, its middle at 0 and its foot at -z. */
function gilding(w, d, front) {
  const shapes = [], line = Math.max(0.0016, w * 0.009), rim = (x, z, t) => {
    const s = new THREE.Shape([[-x, -z], [x, -z], [x, z], [-x, z]].map((p) => new THREE.Vector2(...p)));
    s.holes.push(new THREE.Path([[-x + t, -z + t], [-x + t, z - t], [x - t, z - t], [x - t, -z + t]].map((p) => new THREE.Vector2(...p)))); shapes.push(s);
  };
  rim(w * 0.42, d * 0.43, line); rim(w * 0.39, d * 0.405, line * 0.6);
  if (front) {
    const r = w * 0.15, y = d * 0.08, moon = new THREE.Shape();
    moon.absarc(0, y, r, 0.6, Math.PI * 2 - 0.6 + 0.35, false); moon.absarc(r * 0.52, y + r * 0.1, r * 0.78, Math.PI * 2 - 0.95, 0.88, true); shapes.push(moon);
    const star = (x, z, a) => shapes.push(new THREE.Shape(Array.from({ length: 10 }, (_, i) => { const q = i * Math.PI / 5 + Math.PI / 2, k = i % 2 ? a * 0.42 : a; return new THREE.Vector2(x + Math.cos(q) * k, z + Math.sin(q) * k); })));
    star(r * 0.62, y + r * 0.12, r * 0.34); star(-w * 0.2, d * 0.27, r * 0.16); star(w * 0.23, d * 0.3, r * 0.12); star(w * 0.18, -d * 0.06, r * 0.12);
    // the title, and who wrote it
    for (const [x, z, h] of [[0.2, -0.17, 0.011], [0.13, -0.215, 0.011], [0.08, -0.31, 0.007]]) shapes.push(new THREE.Shape([[-x * w, z * d], [x * w, z * d], [x * w, (z + h) * d], [-x * w, (z + h) * d]].map((p) => new THREE.Vector2(...p))));
  }
  return new THREE.ShapeGeometry(shapes, 20);
}

/**
 * @param P  { size: [w, d, t] m: a half of it open, cover, paper: looks, gilt?, ribbon?: colours }
 * @param m  (look) → material;  m.drawn(name, draw, look) → material of a picture drawn once
 */
export function makeBook(P, m, { mesh, roundBox }) {
  const [w, d, t] = P.size, S = 2 * t, bw = w - S / 2, T = t - BOARD, W = bw - EDGE, Z = d / 2 - EDGE;
  const cover = m(P.cover), paper = m.drawn('pages', drawPages, P.paper);
  const gold = m({ color: P.gilt ?? '#c99b46', metal: 0.55, rough: 0.38, twoSided: true });
  const g = new THREE.Group(), whole = new THREE.Group(), left = new THREE.Group(), hinge = new THREE.Group();
  left.name = 'Book_Left'; hinge.name = 'Book_Hinge';
  left.position.x = -S / 2;
  let open = -1, page = 0, spread = 0, landed = false;
  // between the boards: flat on each other shut
  const angle = () => mix(Math.PI, GAPE, open);

  for (const [half, s, name] of [[left, -1, 'Book_Left'], [hinge, 1, 'Book_Right']]) {
    const board = roundBox(bw, BOARD, d, 0.0013, 2), p = board.attributes.position, uv = board.attributes.uv;
    // the weave is as large on every board
    for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) + p.getY(i), p.getZ(i));
    const b = mesh(board, cover, `${name}_Cover`); b.position.set(s * bw / 2, BOARD / 2, 0);
    const foil = mesh(gilding(bw, d, s > 0), gold, `${name}_Gilt`);
    foil.rotation.x = Math.PI / 2; foil.position.set(s * bw / 2, -FOIL, 0);
    half.add(b, foil);
  }

  // the cloth over the back of the pages, rounder while it is shut
  const back = patches([{ nu: 8, nv: 1, uv: (u, v) => [u * S, v * d] }, { nu: 8, nv: 1, uv: (u, v) => [u * S, v * d], back: true }, ...[0, 1].map((k) => ({ nu: 8, nv: 1, uv: (u, v) => [u * S, v * BOARD], back: Boolean(k) }))]);
  const spine = mesh(back.geo, cover, 'Book_Spine');
  const bands = patches([0, 1, 2, 3].map(() => ({ nu: 8, nv: 1, uv: (u, v) => [u, v], back: true }))), bandsAt = [-0.4, -0.27, 0.27, 0.4];
  const band = mesh(bands.geo, gold, 'Book_Bands');
  function setSpine() {
    const B = angle() / 2, [c, s] = [Math.cos(B), Math.sin(B)], bulge = 0.2 * S * (1 - 0.4 * open);
    const at = (u, off, z) => { const x = u * (S + 2 * LAP) - LAP, y = -bulge * Math.max(0, Math.sin(Math.PI * x / S)) - off; return [-S / 2 + x * c - y * s, x * s + y * c, z]; };
    const inner = -BOARD * 0.7;
    back.set(0, (u, v) => at(u, FOIL / 2, (v - 0.5) * d)); back.set(1, (u, v) => at(u, inner, (v - 0.5) * d));
    back.set(2, (u, v) => at(u, inner * v, d / 2)); back.set(3, (u, v) => at(u, inner * v, -d / 2));
    back.done();
    bandsAt.forEach((z, k) => bands.set(k, (u, v) => at(0.14 + u * 0.72, FOIL * 1.5, z * d + (v - 0.5) * 0.0032))); bands.done();
  }

  // a point of a block of pages on its own board, x outward: u 0-1 from the binding, v 0-1 up through it
  const height = (u) => SUNK + (0.94 - SUNK) * (1 - Math.exp(-((u / 0.06) ** 1.3))) + 0.2 * Math.exp(-(((u - 0.17) / 0.13) ** 2));
  // how far in over the spine the uppermost page of a side meets that of the other
  const meet = S / 2 / Math.cos(GAPE / 2) - (BOARD + T * SUNK) * Math.tan(GAPE / 2);
  function layer(u, v) {
    const o = smooth(clamp01(open)), x0 = -meet * v ** 0.8, x1 = W - FAN * v;
    return [mix(u * W, mix(x0, x1, u), o), BOARD + T * v * mix(1, height(u), o)];
  }
  const shut = { nu: 24, nv: 1 }, { edge, of } = INKED, closer = (u) => u ** 1.7; // more of a grid where the pages arch
  const blocks = [[left, -1, 'Book_Left'], [hinge, 1, 'Book_Right']].map(([half, s, name]) => {
    const flip = s > 0, grid = patches([
      { ...shut, uv: () => [0, 0], back: !flip },                                                   // the page on top
      { nu: 1, nv: 1, uv: (u, v) => edge(u, v), back: flip },                                        // the outer edge
      { ...shut, uv: (u, v) => edge(u, v), back: !flip }, { ...shut, uv: (u, v) => edge(u, v), back: flip },   // foot and head
    ]);
    half.add(mesh(grid.geo, paper, `${name}_Pages`));
    return { s, set() {
      const put = (u, v, z) => { const [x, y] = layer(u, v); return [s * x, y, z]; };
      grid.set(0, (u, v) => put(closer(u), 1, (0.5 - v) * 2 * Z));
      grid.set(1, (u, v) => put(1, v, (0.5 - u) * 2 * Z));
      grid.set(2, (u, v) => put(closer(u), v, -Z)); grid.set(3, (u, v) => put(closer(u), v, Z));
      grid.done();
    }, show: (n) => grid.show(0, (u, v) => of(n, s > 0 ? 1 - closer(u) : closer(u), 1 - v)) };
  });

  // the leaf that is turned: its near side and its far side
  const LEAF = { nu: 24, nv: 4 }, near = patches([{ ...LEAF, uv: () => [0, 0], back: true }]), far = patches([{ ...LEAF, uv: () => [0, 0] }]);
  const leaf = new THREE.Group(); leaf.name = 'Book_Leaf';
  for (const [side, name] of [[near, 'Book_Sheet'], [far, 'Book_Sheet_Back']]) { const s = mesh(side.geo, paper, name); s.userData.thin = true; leaf.add(s); }
  const long = W - FAN + meet - 0.0015;
  // the top of a block where the leaf lies on it, in the book's own axes
  const lying = (s, u) => {
    const [x, y] = layer(u * 0.995, 1), a = s > 0 ? angle() : 0, X = s * x, Y = y + 0.0007;
    return [X * Math.cos(a) - Y * Math.sin(a) + (s > 0 ? hinge.position.x : left.position.x), X * Math.sin(a) + Y * Math.cos(a) + (s > 0 ? hinge.position.y : 0)];
  };
  // how high the pages are at x, on the side that x is on
  function top(x) {
    const from = lying(1, 0)[0], s = x < from ? -1 : 1, slope = s > 0 ? Math.cos(angle()) : 1;
    let u = clamp01(s * (x - from) / (long * slope));
    // an arched page that leans is not where a flat one would be
    for (let i = 0; i < 3; i++) u = clamp01(u + s * (x - lying(s, u)[0]) / (long * slope));
    return lying(s, u)[1];
  }
  function setLeaf() {
    const rows = Array.from({ length: LEAF.nv + 1 }, (_, j) => {
      const z = 1 - 2 * j / LEAF.nv, q = clamp01(page + 0.07 * Math.sin(Math.PI * page) * z);
      const lift = smooth(clamp01(Math.min(q, 1 - q) / 0.16)), rest = q < 0.5 ? -1 : 1, start = lying(-1, 0);
      // led by its outer edge, the upper corner first, and trailing it as it falls; the lower corner, which is by the belly, bends most
      const curl = 1.05 * Math.sin(2 * Math.PI * q) + (2.4 + 0.8 * (1 - z)) * Math.sin(Math.PI * q);
      const row = []; let x = start[0], y = start[1];
      for (let i = 0; i <= LEAF.nu; i++) {
        const u = closer(i / LEAF.nu), l = lying(rest, u), X = mix(l[0], x, lift);
        // over the arch of the page it comes down on
        row.push([X, Math.max(mix(l[1], y, lift), open > 0.98 ? top(X) : -1), z * Z]);
        const a = mix(Math.PI, angle(), q) - curl * (u - 0.25), by = (closer((i + 1) / LEAF.nu) - u) * long;
        x += Math.cos(a) * by; y += Math.sin(a) * by;
      }
      return row;
    });
    const at = (u, v) => rows[Math.round(v * LEAF.nv)][Math.round(u * LEAF.nu)];
    for (const side of [near, far]) { side.set(0, at); side.done(); }
  }
  function showPages() {
    blocks[1].show(2 * spread); blocks[0].show(2 * spread + 3);
    near.show(0, (u, v) => of(2 * spread + 1, closer(u), 1 - v)); far.show(0, (u, v) => of(2 * spread + 2, 1 - closer(u), 1 - v));
  }

  // a ribbon between the pages
  const ribbon = patches([{ nu: 1, nv: 8, uv: (u, v) => [u, v] }]);
  ribbon.set(0, (u, v) => [-S / 2 - w * 0.16 + (u - 0.5) * 0.006 + 0.006 * v * v, mix(t * 0.7, 0.0012, smooth(v)), 0.01 - Z - TAIL * v]); ribbon.done();
  const mark = mesh(ribbon.geo, m({ color: P.ribbon ?? '#c8a052', rough: 0.45, sheen: 0.4, twoSided: true }), 'Book_Ribbon'); mark.userData.thin = true;

  whole.add(left, hinge, spine, band, leaf, mark); g.add(whole);
  function setOpen() {
    const B = angle() / 2;
    hinge.rotation.z = 2 * B; hinge.position.set(-S / 2 + S * Math.cos(B), S * Math.sin(B), 0);
    // both boards lean alike, and the hands stay at the middle of them
    whole.rotation.z = -GAPE / 2 * open; whole.position.y = -Math.sin(GAPE / 2) * bw * 0.5 * open;
    leaf.visible = open > 0.02;
    setSpine(); for (const b of blocks) b.set();
    if (leaf.visible) setLeaf();
  }
  open = 0; showPages(); setOpen(); setLeaf();
  return { object: g, parts: {
    open(v) { const o = clamp01(v); if (o === open) return; open = o; setOpen(); },
    // turned over, the leaf stays there: the next one is under the hand as `page` goes back
    page(v) {
      let q = clamp01(v);
      if (page > 0.9 && q < page - 1e-6 && !landed) { landed = true; spread += 1; showPages(); }
      if (landed) { if (q < 0.05) landed = false; q = 0; }
      if (q === page) return;
      page = q; setLeaf();
    },
  } };
}
