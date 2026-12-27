// Two or three trees and some shrubs on the ground round a room, modelled from numbers. A tree keeps its limbs all year:
// it blossoms, is green, turns and is bare.
import * as THREE from 'three';

const UP = new THREE.Vector3(0, 1, 0);
// the picture of leaves holds three kinds side by side, two of each
const KINDS = 3, ROWS = 2;
// share: how many of the cards; round: leaves all over one round crown besides those at the twigs; tint; pale: how far it is washed out; settle: how far the leaves go over to the colour of the lawn, so that the garden keeps behind the room; even: how much of the side away from the sun is as light as the other
const SEASONS = {
  spring: { kind: 0, share: 0.72, size: 0.48, tint: '#ffffff', pale: 0.55, settle: 0.04, even: 0.6, shade: 0.6 },
  summer: { kind: 1, share: 0.55, size: 0.80, round: 190, tint: '#b3c08e', settle: 0.46, even: 0.5, shade: 1 },
  autumn: { kind: 2, share: 0.50, size: 0.86, tint: '#ffffff', even: 0.6, shade: 0.7 },
  winter: { kind: 1, share: 0, size: 1, tint: '#93a472', settle: 0.46, shade: 0.35 },
};
// m: a tree within this of the line from the camera to the room is in the way
const IN_WAY = [2.6, 4.0];

const VERTEX = /* glsl */`
attribute vec4 plant; attribute vec2 turn; attribute float gone; uniform float middle;
varying vec2 vUv; varying vec3 vN, vW, vBody; varying float vTone, vGone;
#ifdef LEAF
attribute float tone;
#endif
void main() {
  mat2 r = mat2(turn.x, turn.y, -turn.y, turn.x);
  vec3 p = position * plant.w, n = normal; p.xz = r * p.xz; n.xz = r * n.xz;
  vec3 b = position - vec3(0.0, middle, 0.0); b.xz = r * b.xz;
  vUv = uv; vN = n; vBody = b; vGone = gone; vW = plant.xyz + p;
#ifdef LEAF
  vTone = tone;
#else
  vTone = 1.0;
#endif
  gl_Position = projectionMatrix * viewMatrix * vec4(vW, 1.0);
}`;

const FRAGMENT = /* glsl */`
varying vec2 vUv; varying vec3 vN, vW, vBody; varying float vTone, vGone;
uniform sampler2D map, tile; uniform vec3 tint, toneB, sunE, skyE, air, sunDirS; uniform float settle, pale, even, snowLies; uniform vec2 far;
void main() {
  vec4 t = texture2D(map, vUv); vec3 N = normalize(vN); float side = gl_FrontFacing ? 1.0 : -1.0;
  vec3 c = t.rgb * tint * vTone; float a = 1.0;
#ifdef LEAF
  a = clamp((t.a - 0.42) / max(fwidth(t.a), 0.02) + 0.5, 0.0, 1.0);
  // the crown is lit as one round body, not card by card
  vec3 body = normalize(vBody); N = normalize(mix(N * side, body, 0.75));
  float l = dot(c, vec3(0.3, 0.6, 0.1)); c = mix(c, vec3(0.98, 0.76, 0.73) * (0.55 + l), pale); c = mix(c, toneB * (0.42 + l * 3.2), settle);
#endif
  a *= 1.0 - vGone;
  if (a < 0.1) discard;
  float sun = clamp(dot(N, sunDirS) * 0.7 + 0.3, 0.0, 1.0), sky = 0.45 + 0.55 * (N.y * 0.5 + 0.5);
#ifdef LEAF
  float under = mix(0.62 + 0.30 * even, 1.06, smoothstep(-0.5, 0.7, body.y)); sky *= under; sun = mix(sun, 0.66, even) * under;
#endif
  float lies = texture2D(tile, vW.xz * 1.9 + vW.y).b * 0.5 + N.y * 0.5;
#ifdef LEAF
  lies += 0.28;
#endif
  c = mix(c, vec3(0.80, 0.86, 0.95), snowLies * smoothstep(0.38, 0.56, lies) * 0.92);
  gl_FragColor = vec4(mix(c * (skyE * sky + sunE * sun), air, max(0.06, smoothstep(far.x, far.y, length(vW.xz)) * 0.9)), a);
}`;

const SHADE_VERTEX = /* glsl */`
attribute vec4 plant; attribute float gone; uniform vec3 sunDirS; uniform float foot; varying vec2 vQ; varying float vK;
void main() {
  vQ = position.xz * 2.0; vK = 1.0 - gone;
  // the crown's, thrown away from the sun and drawn out, or the dark round the foot
  vec2 way = -sunDirS.xz / max(sunDirS.y, 0.25); float l = length(way); vec2 d = l > 1e-3 ? way / l : vec2(0.0, 1.0);
  vec2 q = position.xz * plant.w * WIDE * (foot > 0.5 ? 0.9 : 2.0); q.y *= foot > 0.5 ? 1.0 : 1.0 + min(l, 2.4) * 0.55;
  vec2 at = plant.xz + vec2(d.y, -d.x) * q.x + d * q.y + (foot > 0.5 ? vec2(0.0) : way * plant.w * MIDDLE * 0.75);
  gl_Position = projectionMatrix * viewMatrix * vec4(at.x, plant.y + 0.012, at.y, 1.0);
}`;
const SHADE_FRAGMENT = 'varying vec2 vQ; varying float vK; uniform float deep; uniform vec3 sunE; void main() { gl_FragColor = vec4(0.0, 0.012, 0.0, deep * vK * mix(0.5, 1.0, smoothstep(0.0, 0.5, sunE.r)) * smoothstep(1.0, 0.3, length(vQ))); }';

function dice(seed) { let s = seed; return (a = 0, b = 1) => { s = (s * 16807) % 2147483647; return a + (b - a) * (s / 2147483647); }; }

/** Collects triangles. */
function heap(extra) {
  const at = { position: [], normal: [], uv: [], ...(extra ? { tone: [] } : {}) }, index = [];
  return {
    at, index,
    done() {
      const g = new THREE.InstancedBufferGeometry();
      for (const [k, v] of Object.entries(at)) g.setAttribute(k, new THREE.Float32BufferAttribute(v, k === 'uv' ? 2 : k === 'tone' ? 1 : 3));
      g.setIndex(index);
      return g;
    },
  };
}

function limb(h, points, from, to, sides) {
  const base = h.at.position.length / 3, n = points.length, t = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3(), v = new THREE.Vector3();
  let run = 0;
  points.forEach((p, i) => {
    t.copy(points[Math.min(i + 1, n - 1)]).sub(points[Math.max(i - 1, 0)]).normalize();
    a.set(t.y, -t.x, 0.3).cross(t).normalize(); b.crossVectors(t, a);
    if (i) run += p.distanceTo(points[i - 1]);
    const r = from + (to - from) * i / (n - 1);
    for (let k = 0; k <= sides; k++) {
      const w = k / sides * Math.PI * 2;
      v.copy(a).multiplyScalar(Math.cos(w)).addScaledVector(b, Math.sin(w));
      h.at.normal.push(v.x, v.y, v.z); h.at.position.push(p.x + v.x * r, p.y + v.y * r, p.z + v.z * r); h.at.uv.push(k / sides * 0.35, run * 1.6);
      if (i && k) { const q = base + i * (sides + 1) + k, o = q - sides - 1; h.index.push(o - 1, o, q - 1, q - 1, o, q); }
    }
  });
}

/** A card with the end of a branch on it, from p along d; bent, so that it shows some face to every side. */
function card(h, p, d, size, roll, kind, row, tone) {
  const across = new THREE.Vector3().crossVectors(d, UP);
  if (across.lengthSq() < 1e-4) across.set(1, 0, 0);
  across.normalize().applyAxisAngle(d, roll);
  const face = new THREE.Vector3().crossVectors(across, d), base = h.at.position.length / 3, v = new THREE.Vector3();
  for (let j = 0; j <= 2; j++) for (let i = 0; i <= 2; i++) {
    const s = i / 2, t = j / 2, x = (s - 0.5) * size;
    v.copy(p).addScaledVector(across, x).addScaledVector(d, t * size).addScaledVector(face, -0.2 * size * t * t - Math.abs(x) * 0.3);
    h.at.position.push(v.x, v.y, v.z); h.at.normal.push(face.x, face.y, face.z); h.at.tone.push(tone);
    h.at.uv.push((kind + 0.02 + 0.96 * s) / KINDS, (row + 0.99 - 0.98 * t) / ROWS);
    if (i && j) { const q = base + j * 3 + i; h.index.push(q - 4, q - 3, q - 1, q - 1, q - 3, q); }
  }
}

/** A tree 1 high: its limbs, and the ends of its twigs [{ p, d }]. */
function limbs(seed) {
  const h = heap(), rnd = dice(seed), ends = [], V = (x, y, z) => new THREE.Vector3(x, y, z);
  const trunk = new THREE.CatmullRomCurve3([V(0, -0.03, 0), V(0.012, 0.18, -0.006), V(-0.016, 0.40, 0.014), V(0.006, 0.66, 0)]);
  limb(h, trunk.getPoints(7), 0.030, 0.010, 7);
  const grow = (p, d, long, wide, depth) => {
    const q = p.clone().addScaledVector(d, long * 0.55).addScaledVector(UP, long * 0.05);
    const e = q.clone().addScaledVector(d.clone().add(V(rnd(-0.35, 0.35), rnd(-0.05, 0.35), rnd(-0.35, 0.35))).normalize(), long * 0.45), out = e.clone().sub(q).normalize();
    limb(h, [p, q, e], wide, wide * 0.5, depth ? 4 : 5);
    ends.push({ p: e, d: out }, { p: q, d: out.clone().add(V(rnd(-1, 1), rnd(-0.1, 0.9), rnd(-1, 1))).normalize() });
    if (depth < 2) for (let k = 0; k < (depth ? 2 : 3); k++) {
      const side = out.clone().applyAxisAngle(k === 2 ? out.clone().cross(UP).normalize() : UP, rnd(0.45, 0.95) * (k % 2 ? -1 : 1));
      grow(k < 2 ? e : q, side.addScaledVector(UP, 0.12).normalize(), long * rnd(0.55, 0.72), wide * 0.55, depth + 1);
    }
  };
  for (let i = 0, n = 7; i < n; i++) {
    const w = i * 2.399 + rnd(-0.2, 0.2), t = (i + 0.4) / n, rise = 0.25 + 0.95 * t;
    grow(trunk.getPoint(0.52 + 0.46 * t), V(Math.cos(w) * Math.cos(rise), Math.sin(rise), Math.sin(w) * Math.cos(rise)), 0.215 * (1.1 - 0.35 * t), 0.0125, 0);
  }
  return { geometry: h.done(), ends };
}

const MIDDLE = { tree: 0.64, shrub: 0.36 }, WIDE = { tree: 0.36, shrub: 0.52 };

// the middle of a leaf of the picture
const LEAF = [1.6523 / KINDS, 1.4883 / ROWS];

/** A body behind the leaves, that nothing is seen through; place: from a direction to a point of it. */
function core(h, place, tone) {
  const base = h.at.position.length / 3, ball = new THREE.SphereGeometry(1, 12, 8), q = ball.attributes.position, d = new THREE.Vector3();
  for (let i = 0; i < q.count; i++) {
    d.fromBufferAttribute(q, i);
    h.at.position.push(...place(d)); h.at.normal.push(d.x, d.y, d.z); h.at.uv.push(...LEAF); h.at.tone.push(tone);
  }
  for (const i of ball.index.array) h.index.push(base + i);
}

function crown(ends, { kind, share, size, round = 0 }, seed) {
  const h = heap(true), rnd = dice(seed), mid = new THREE.Vector3(0, MIDDLE.tree, 0), most = Math.max(...ends.map(({ p }) => p.distanceTo(mid)));
  for (const { p, d } of ends) for (let k = 0; k < 3; k++) {
    // a round crown has no tuft that stands out of it
    if (rnd() > share || (round && p.distanceTo(mid) > 0.30)) continue;
    const out = p.clone().sub(mid).normalize(), way = d.clone().addScaledVector(out, 0.5).add(new THREE.Vector3(rnd(-0.5, 0.5), rnd(-0.2, 0.5), rnd(-0.5, 0.5))).normalize();
    // what lies within the crown is darker
    const deep = 0.62 + 0.38 * Math.min(1, p.distanceTo(mid) / most / 0.8);
    card(h, p.clone().addScaledVector(way, -0.03), way, 0.150 * size * rnd(0.85, 1.2), rnd(0, 6.28), kind, rnd() < 0.5 ? 0 : 1, deep * rnd(0.86, 1.12));
  }
  const lump = ({ x, y, z }) => { const a = Math.atan2(z, x); return 0.27 * (1 + (0.10 * Math.sin(a * 3 + y * 4) + 0.06 * Math.sin(a * 2 - y * 5)) * Math.hypot(x, z)); };
  const at = (d, k) => [d.x * k * 1.08, 0.02 + MIDDLE.tree + Math.max(d.y, -0.55) * k * 0.86, d.z * k * 1.08];
  if (round) core(h, (d) => at(d, lump(d) * 0.97), 1.2);
  for (let i = 0; i < round; i++) {
    const y = 1 - (i + 0.5) / round * 1.6, r = Math.sqrt(Math.max(0, 1 - y * y)), a = i * 2.399963;
    const d = new THREE.Vector3(Math.cos(a) * r, y, Math.sin(a) * r), way = d.clone().add(new THREE.Vector3(rnd(-0.7, 0.7), rnd(-0.3, 0.6), rnd(-0.7, 0.7))).normalize();
    card(h, new THREE.Vector3(...at(d, lump(d))), way, 0.105 * rnd(0.85, 1.2), rnd(0, 6.28), kind, rnd() < 0.5 ? 0 : 1, (0.92 + 0.08 * d.y) * rnd(0.90, 1.08));
  }
  return h.done();
}

/** A shrub 1 high, wider than that. */
function shrub(seed) {
  const h = heap(true), rnd = dice(seed), n = 210;
  for (let i = 0; i < n; i++) {
    const y = 1 - (i + 0.5) / n * 1.05, r = Math.sqrt(Math.max(0, 1 - y * y)), a = i * 2.399963, lump = 1 + 0.07 * Math.sin(a * 2.0 + y * 3.0) * r, d = new THREE.Vector3(Math.cos(a) * r, y, Math.sin(a) * r);
    const p = new THREE.Vector3(d.x * 0.46 * lump, 0.10 + Math.max(d.y, 0) * 0.62, d.z * 0.46 * lump), way = d.clone().add(new THREE.Vector3(rnd(-0.7, 0.7), rnd(0, 0.7), rnd(-0.7, 0.7))).normalize();
    card(h, p, way, 0.19 * rnd(0.85, 1.15), rnd(0, 6.28), 1, rnd() < 0.5 ? 0 : 1, rnd(0.90, 1.06) * (0.90 + 0.10 * Math.max(d.y, 0)));
  }
  core(h, (d) => [d.x * 0.47, 0.09 + Math.max(d.y, -0.1) * 0.63, d.z * 0.47], 1.2);
  return h.done();
}

/**
 * @param {{y: number, trees?: {at: number[][], leaves: object, bark: object}, shrubs?: {at: number[][], leaves: object}}} spec  at: [x, z, height, turn in degrees]
 * @param {object} u  the light out there, as makeGround() has it
 */
export function makeGarden({ y, trees, shrubs }, u, lib) {
  const object = new THREE.Group(), stand = [];
  object.name = 'Garden';
  // through the library, for its small copies and its uploads
  const picture = (s) => lib.surface({ color: '#ffffff', uvTexture: true, normal: 0, ...s }, false).uniforms.map;
  const put = (geometry, at, material, name) => {
    const plant = new Float32Array(at.length * 4), turn = new Float32Array(at.length * 2), gone = new THREE.InstancedBufferAttribute(new Float32Array(at.length), 1);
    at.forEach(([x, z, high, deg = 0], i) => { plant.set([x, y, z, high], i * 4); turn.set([Math.cos(deg * Math.PI / 180), Math.sin(deg * Math.PI / 180)], i * 2); });
    geometry.setAttribute('plant', new THREE.InstancedBufferAttribute(plant, 4)); geometry.setAttribute('turn', new THREE.InstancedBufferAttribute(turn, 2)); geometry.setAttribute('gone', gone);
    geometry.instanceCount = at.length;
    const m = new THREE.Mesh(geometry, material);
    m.name = name; m.frustumCulled = false; m.raycast = () => {}; m.renderOrder = 1;
    object.add(m); stand.push({ at, gone });
    return m;
  };
  const surface = (map, leaf, kind, s) => new THREE.ShaderMaterial({
    vertexShader: VERTEX, fragmentShader: FRAGMENT, defines: leaf ? { LEAF: 1 } : {}, alphaToCoverage: true, side: leaf ? THREE.DoubleSide : THREE.FrontSide,
    uniforms: { ...u, map, middle: { value: MIDDLE[kind] }, tint: { value: new THREE.Color(s.tint ?? '#ffffff') }, settle: { value: s.settle ?? 0 }, pale: { value: s.pale ?? 0 }, even: { value: s.even ?? 0 } },
  });
  const shades = (at, kind) => [0, 1].map((foot) => {
    const m = put(new THREE.InstancedBufferGeometry().copy(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2)), at, new THREE.ShaderMaterial({
      vertexShader: SHADE_VERTEX, fragmentShader: SHADE_FRAGMENT, transparent: true, depthWrite: false, defines: { WIDE: WIDE[kind].toFixed(3), MIDDLE: MIDDLE[kind].toFixed(3) },
      uniforms: { sunDirS: u.sunDirS, sunE: u.sunE, foot: { value: foot }, deep: { value: foot ? 0.42 : 0.5 } },
    }), 'Garden_Shade');
    m.renderOrder = -1;
    return m;
  });

  let wear = () => {}, low = null;
  if (shrubs) { low = put(shrub(77), shrubs.at, surface(picture(shrubs.leaves), true, 'shrub', { settle: 0.46, even: 0.6 }), 'Shrubs').material.uniforms.tint.value; shades(shrubs.at, 'shrub'); }
  if (trees) {
    const { geometry, ends } = limbs(41), leaves = picture(trees.leaves), crowns = {};
    put(geometry, trees.at, surface(picture(trees.bark), false, 'tree', { tint: '#8a6a50' }), 'Tree_Limbs');
    const [thrown] = shades(trees.at, 'tree');
    wear = (name) => {
      const s = SEASONS[name] ?? SEASONS.summer, key = SEASONS[name] ? name : 'summer';
      if (s.share && !crowns[key]) crowns[key] = put(crown(ends, s, 1009), trees.at, surface(leaves, true, 'tree', s), `Tree_${key}`);
      for (const [k, m] of Object.entries(crowns)) m.visible = k === key;
      thrown.material.uniforms.deep.value = 0.5 * s.shade;
    };
  }
  return {
    object,
    season(name) { low?.set(name === 'autumn' ? '#e0a83a' : '#98a882'); wear(name); },
    tend(camera) {
      const { x, z } = camera.position, far = Math.hypot(x, z);
      for (const { at, gone } of stand) {
        let changed = false;
        at.forEach(([px, pz, high], i) => {
          // along the line from the room to the camera, and off it
          const along = (px * x + pz * z) / Math.max(far, 1e-3), off = Math.abs(px * z - pz * x) / Math.max(far, 1e-3);
          const over = camera.position.y * Math.min(1, along / Math.max(far, 1e-3)) > y + high + 1.5;
          const k = along > 0 && along < far + 1 && !over ? 1 - THREE.MathUtils.smoothstep(off, IN_WAY[0], IN_WAY[1]) : 0;
          if (Math.abs(gone.array[i] - k) > 0.004) { gone.array[i] = k; changed = true; }
        });
        if (changed) gone.needsUpdate = true;
      }
    },
  };
}
