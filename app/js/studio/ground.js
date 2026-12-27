// The open ground a room stands on, and a plain sky over it: what pack.json calls `ground`. A room without it lies in the sea of cloud (sky.js).
import * as THREE from 'three';
import { HASH } from './glsl.js';
import { Pass } from './lightrig.js';
import { makeGarden } from './garden.js';

const NOISE = 512, CELLS = 16;
const SNOW = new THREE.Color(0.80, 0.86, 0.95);
// what is left of the light under a snow cloud: flakes are white, and so is the ground they fall on
const SNOW_CLOUD = new THREE.Color(0.62, 0.69, 0.79);

// a tile drawn once: r broad drifts, g smaller ones, b blades of grass or grit, a the heads of daisies
const TILE = /* glsl */`
varying vec2 vUv;
${HASH}
float v(vec2 p, vec2 per) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  #define AT(o) hash21(mod(i + o, per) + per * 0.37)
  return mix(mix(AT(vec2(0)), AT(vec2(1, 0)), f.x), mix(AT(vec2(0, 1)), AT(vec2(1)), f.x), f.y);
}
float drifts(vec2 u, float n) { float s = 0.0, a = 0.5; for (int i = 0; i < 5; i++) { s += v(u * n + float(i) * 0.31 * n, vec2(n)) * a; a *= 0.5; n *= 2.0; } return s; }
void main() {
  float bend = v(vUv * 10.0, vec2(10.0)) * 6.0;
  float blades = v(vUv * vec2(128.0, 48.0) + vec2(bend, 0.0), vec2(128.0, 48.0)) * 0.6 + v(vUv * vec2(72.0, 160.0) + vec2(0.0, bend), vec2(72.0, 160.0)) * 0.4;
  vec2 q = vUv * ${CELLS}.0, i = floor(q); vec3 h = hash32(i + 3.0);
  float daisy = smoothstep(0.13, 0.07, length(fract(q) - 0.25 - h.xy * 0.5)) * step(0.87, h.z);
  gl_FragColor = vec4(drifts(vUv, 4.0), drifts(vUv + 0.37, 7.0), blades, daisy);
}`;

const SKY = /* glsl */`
uniform sampler2D tile; uniform vec3 zenith, horizon, sunGlow, sunDirS, cloudLit, cloudShade, air; uniform float time, cover, stars;
${HASH}
vec3 skyAt(vec3 d) {
  // the far ground and the foot of the sky are one haze: no line between them
  vec3 c = mix(air, mix(horizon, zenith, pow(max(d.y, 0.0), 0.45)), smoothstep(0.0, 0.16, d.y));
  if (d.y <= 0.0) return c;
  float s = max(dot(d, sunDirS), 0.0);
  c += sunGlow * (pow(s, 6.0) * 0.25 + pow(s, 60.0) * 0.6 + pow(s, 900.0) * 6.0) * smoothstep(0.0, 0.16, d.y);
  if (stars > 0.0) {
    vec2 q = vec2(atan(d.z, d.x) * 90.0, d.y * 95.0), i = floor(q); vec3 r = hash32(i);
    c += smoothstep(0.10, 0.0, length(fract(q) - 0.2 - r.xy * 0.6)) * step(0.90, r.z) * stars * (0.6 + 0.4 * sin(time * (0.6 + r.x) + r.y * 40.0)) * smoothstep(0.02, 0.2, d.y);
  }
  vec2 p = d.xz / (d.y + 0.12) * 0.16 + vec2(time * 0.0006, 0.0);
  float f = texture2D(tile, p).r * 0.75 + texture2D(tile, p * 2.7).g * 0.25, over = smoothstep(0.60 - cover * 0.24, 0.78 - cover * 0.24, f) * smoothstep(0.02, 0.16, d.y);
  float thin = f - texture2D(tile, p + sunDirS.xz * 0.03).r;
  return mix(c, mix(cloudShade, cloudLit, clamp(0.70 + thin * 2.0, 0.0, 1.0)), over * 0.92);
}`;

const GROUND = /* glsl */`
varying vec3 vW; uniform vec3 toneA, toneB, trail, sunE, skyE, lampE; uniform vec4 rects[RECTS], walls[WALLS]; uniform vec2 path[PATH]; uniform float highs[WALLS], snowLies, daisies; uniform vec2 far;
uniform sampler2D tile; uniform vec3 air, sunDirS;
#ifdef PAVED
${HASH}
#endif
const vec3 SNOW = vec3(${SNOW.r.toFixed(2)}, ${SNOW.g.toFixed(2)}, ${SNOW.b.toFixed(2)});
void main() {
  vec2 p = vW.xz; float r = length(p), near = 1.0 - smoothstep(far.x, mix(far.x, far.y, 0.6), r);
  float broad = texture2D(tile, p / 11.0).r, mid = texture2D(tile, p / 4.1 + 0.3).g, fine = texture2D(tile, p / 1.35).b;
  vec3 c = mix(toneA, toneB, smoothstep(0.32, 0.66, broad * 0.6 + mid * 0.4));
#ifdef PAVED
  vec2 size = vec2(0.78, 0.52), q = p / size; q.x += 0.5 * mod(floor(q.y), 2.0);
  vec2 slab = floor(q), e = (0.5 - abs(fract(q) - 0.5)) * size, w = fwidth(p) * 0.8 + 0.006;
  c *= (0.95 + 0.10 * fine) * (1.0 + (hash21(slab) - 0.5) * 0.05 * near) * (1.0 - 0.05 * near * (1.0 - smoothstep(0.0, 1.0, min(e.x / w.x, e.y / w.y))) * min(1.0, 0.012 / max(w.x, w.y)));
#else
  c *= (0.42 + 0.69 * fine) * (0.86 + 0.14 * smoothstep(0.38, 0.62, broad));
  c = mix(c, vec3(0.85, 0.85, 0.80), texture2D(tile, p / 2.3).a * daisies * near * smoothstep(0.50, 0.58, mid) * (1.0 - snowLies));
#endif
#ifdef TRAIL
  if (p.x < trailBox.z && p.x > trailBox.x && p.y < trailBox.w && p.y > trailBox.y) {
    float to = 9.0; vec2 at = p + (vec2(mid, broad) - 0.5) * 0.4;
    for (int i = 0; i < PATH - 1; i++) { vec2 a = path[i], b = path[i + 1] - a; to = min(to, length(at - a - b * clamp(dot(at - a, b) / dot(b, b), 0.0, 1.0))); }
    c = mix(c, trail * (0.78 + 0.44 * fine), smoothstep(0.52, 0.34, to + (fine - 0.5) * 0.10) * 0.85);
  }
#endif
  float off = 99.0, foot = 1.0;
  for (int i = 0; i < RECTS; i++) off = min(off, length(max(max(rects[i].xy - p, p - rects[i].zw), 0.0)));
#ifndef PAVED
  // the grass is long by the wall, and not all of it goes under the snow
  foot = smoothstep(0.22, 0.34, off + (fine - 0.5) * 0.20); c *= mix(vec3(0.60, 0.78, 0.42), vec3(1.0), foot);
#endif
  float cover = texture2D(tile, p / 3.1).g * 0.65 + fine * 0.35;
  c = mix(c, SNOW, snowLies * mix(0.62, 1.0, smoothstep(0.36, 0.44, cover)) * mix(0.75 * smoothstep(0.66, 0.74, fine), 1.0, foot));

  // the sun is taken by the walls that stand between, the light of the sky by the house close by
  vec3 d = sunDirS; float shade = step(off, 0.0), behind = -9.0;
  for (int i = 0; i < WALLS; i++) {
    vec4 k = walls[i]; bool x = k.x < 0.5;
    float dn = x ? d.x : d.z, t = (k.y - (x ? p.x : p.y)) / (abs(dn) < 1e-4 ? 1e-4 : dn);
    if (highs[i] > 1.0) behind = max(behind, sign(k.y) * ((x ? p.x : p.y) - k.y));
    if (t <= 0.0) continue;
    vec3 h = vW + d * t; float soft = 0.02 + t * 0.018, u = x ? h.z : h.x;
    shade = max(shade, smoothstep(k.z - soft, k.z + soft, u) * smoothstep(k.w + soft, k.w - soft, u) * smoothstep(highs[i] + soft, highs[i] - soft, h.y));
  }
  float open = 1.0 - 0.55 * exp(-off * 2.2) - 0.25 * exp(-off * 0.7) * step(-0.6, behind);
  vec3 E = skyE * open + sunE * max(d.y, 0.0) * (1.0 - shade) + lampE * exp(-off * 0.55) * (1.0 - 0.6 * exp(-off * 2.5)) * mix(1.0, 0.12, smoothstep(-1.2, 1.2, behind));
  gl_FragColor = vec4(mix(c * E, air, smoothstep(far.x, far.y, r)), 1.0);
}`;

const WORLD = 'varying vec3 vW; void main() { vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }';

/** The ground drawn up to the foot of a house, `rise` higher there: rings round the rectangle [x0, z0, x1, z1], out to `wide`. */
function bank([x0, z0, x1, z1], rise, wide = 0.45) {
  const at = [], index = [], offs = [-0.3, 0, ...Array.from({ length: 10 }, (_, i) => wide * (i + 1) / 10)], ARC = 8, n = 4 * (ARC + 1);
  for (const off of offs) for (const [x, z, from] of [[x1, z1, 0], [x0, z1, 1], [x0, z0, 2], [x1, z0, 3]]) for (let i = 0; i <= ARC; i++) {
    const a = (from + i / ARC) * Math.PI / 2, r = Math.max(off, 0), dx = Math.cos(a) * r, dz = Math.sin(a) * r, k = Math.max(off, 0) / wide;
    at.push(x + dx + (off < 0 ? Math.sign(x0 + x1 - 2 * x) * -off : 0), rise * (0.5 + 0.5 * Math.cos(Math.PI * k)), z + dz + (off < 0 ? Math.sign(z0 + z1 - 2 * z) * -off : 0));
  }
  for (let j = 1; j < offs.length; j++) for (let i = 0; i < n; i++) { const a = (j - 1) * n + i, b = (j - 1) * n + (i + 1) % n; index.push(a, b, a + n, b, b + n, a + n); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(at, 3)); g.setIndex(index);
  return g;
}

/**
 * Stands in for makeSky(): the same calls, and `look` `season` `tend` besides.
 * @param {object} spec  pack.json's `ground`; ARCHITECTURE.md has its keys
 * @param {{snowLies: {value: number}}} shared  the room's uniforms
 * @param {MaterialLibrary} lib
 */
export function makeGround(renderer, spec, shared, lib) {
  const { y, rects, walls, tones, grain = 'grass', air, haze = 0.10, far = [5.4, 15], daisies = 0, rise = 0, path = [], trail = '#9d9172' } = spec;
  const colour = () => ({ value: new THREE.Color() });
  const picture = new THREE.WebGLRenderTarget(NOISE, NOISE, { depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, anisotropy: Math.min(8, renderer.capabilities.getMaxAnisotropy()) });
  const painter = new Pass(TILE, {}), paint = () => painter.render(renderer, picture);
  paint();

  const u = {
    zenith: colour(), horizon: colour(), abyss: colour(), cloudLit: colour(), cloudShade: colour(), sunGlow: colour(), sunDirS: { value: new THREE.Vector3(0, 1, 0) }, time: { value: 0 }, cover: { value: 0.5 }, stars: { value: 0 },
    // of the sea of cloud, which every look speaks of
    starFloor: { value: 0 }, relief: { value: 0 }, ramp: { value: new THREE.Vector2(1, 1) },
    air: colour(), sunE: colour(), skyE: colour(), lampE: colour(),
  };
  const lit = { tile: { value: picture.texture }, far: { value: new THREE.Vector2(...far) }, snowLies: shared.snowLies, toneB: { value: new THREE.Color(tones[1]) } };
  const dome = new THREE.Mesh(new THREE.SphereGeometry(60, 32, 16), new THREE.ShaderMaterial({
    uniforms: { ...u, tile: lit.tile }, side: THREE.BackSide, depthWrite: false,
    vertexShader: 'varying vec3 vD; void main() { vD = position; gl_Position = (projectionMatrix * mat4(mat3(viewMatrix)) * vec4(position, 1.0)).xyww; }',
    fragmentShader: `varying vec3 vD; ${SKY} void main() { gl_FragColor = vec4(skyAt(normalize(vD)), 1.0); }`,
  }));
  const reach = [0, 1].map((k) => path.map((p) => p[k])), box = path.length ? [Math.min(...reach[0]) - 1.2, Math.min(...reach[1]) - 1.2, Math.max(...reach[0]) + 1.2, Math.max(...reach[1]) + 1.2] : [0, 0, 0, 0];
  const plane = new THREE.Mesh(new THREE.CircleGeometry(45, 64).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({
    vertexShader: WORLD, fragmentShader: `uniform vec4 trailBox;\n${GROUND}`,
    defines: { RECTS: rects.length, WALLS: walls.length, PATH: Math.max(1, path.length), ...(grain === 'paved' ? { PAVED: 1 } : {}), ...(path.length > 1 ? { TRAIL: 1 } : {}) },
    uniforms: {
      ...u, ...lit, toneA: { value: new THREE.Color(tones[0]) }, trail: { value: new THREE.Color(trail) }, daisies: { value: daisies }, trailBox: { value: new THREE.Vector4(...box) },
      rects: { value: rects.map((r) => new THREE.Vector4(...r)) }, walls: { value: walls.map(([axis, at, from, to]) => new THREE.Vector4(axis === 'x' ? 0 : 1, at, from, to)) }, highs: { value: walls.map((w) => w[4]) },
      path: { value: path.length ? path.map((p) => new THREE.Vector2(...p)) : [new THREE.Vector2()] },
    },
  }));
  const banks = rise ? rects.map((r) => new THREE.Mesh(bank(r, rise), plane.material)) : [];
  // after the room: most of the ground lies behind it
  for (const m of [plane, ...banks]) { m.position.y = y; m.renderOrder = 2; m.name = 'Ground'; }
  dome.renderOrder = 3; dome.name = 'Sky';
  for (const m of [dome, plane, ...banks]) { m.frustumCulled = false; m.raycast = () => {}; }
  const garden = spec.trees || spec.shrubs ? makeGarden(spec, { ...u, ...lit }, lib) : null;
  const object = new THREE.Group();
  object.name = 'Outdoors'; object.add(dome, plane, ...banks, ...(garden ? [garden.object] : []));

  const gain = (look, layer) => { const l = look.light[layer]; return l ? new THREE.Color(l[0]).multiplyScalar(l[1]) : new THREE.Color(0, 0, 0); };
  const ready = Promise.resolve();
  let worn = false;
  return {
    object, uniforms: u, garden,
    prepare: () => ready, renew() {}, restore: paint, moor() {}, picture: () => null, mirror() {}, render() {},
    /** The colours of the light out here for a look of looks.js, each given to `set(uniform, colour)`; snow: how much of it falls, 0 to 1. */
    look(look, set, snow = 0) {
      // a room without a climate has no season to be told
      if (!worn) this.season();
      const dim = new THREE.Color(1, 1, 1).lerp(SNOW_CLOUD, look.sunLayer ? snow : 0);
      const sun = (look.sunLayer ? gain(look, look.sunLayer) : new THREE.Color(0, 0, 0)).multiply(dim), open = gain(look, 'sky').multiply(dim);
      set(u.sunE, sun); set(u.skyE, open);
      set(u.lampE, gain(look, 'lamps').multiplyScalar(0.06).add(gain(look, 'soft').multiplyScalar(0.18)));
      // the haze is ground seen through much air: lit like the ground, with some of the sky's colour, paled
      const all = sun.clone().multiplyScalar(Math.max(0, new THREE.Vector3(...look.sunDir).normalize().y)).add(open);
      const s = new THREE.Color(look.sky.horizon), grey = (s.r + s.g + s.b) / 3;
      s.lerp(new THREE.Color(grey, grey, grey), 0.55).multiplyScalar(look.sky.gain ?? 1).multiply(dim);
      set(u.air, new THREE.Color(air).lerp(SNOW, shared.snowLies.value * 0.85).multiply(all).lerp(s, haze));
    },
    /** Trees by the season; without one they are green. */
    season(name) { worn = true; garden?.season(name); },
    /** A tree that comes between the camera and the room gives way. */
    tend(camera) { garden?.tend(camera); },
    /** Out of the picture, to time a frame without it. */
    away(off) { object.visible = !off; },
  };
}
