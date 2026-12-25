// Fur: the skin is drawn again and again, each time a little further out along the hairs, and every
// layer keeps only the spots where a hair still reaches that high.
import * as THREE from 'three';
import { HASH, LIGHT_PARS } from './glsl.js';
import { keep } from './keep.js';
import { SKIN_PARS } from './materials.js';
import { growStrands } from './strands.js';

const TILE = 0.10;                                                   // metres one hair texture covers

const PRESS = 4;                                                     // places something worn can press on

const PILE = /* glsl */`
uniform vec4 faceBox, press[${PRESS}]; uniform vec3 pressTo[${PRESS}];
/** The share of its length left to a hair under something worn: a ball, or a rod from press to pressTo, where it sinks into the pile. */
float pressed(vec3 p) {
  float k = 1.0;
  for (int i = 0; i < ${PRESS}; i++) if (press[i].w > 0.0) {
    vec3 a = p - press[i].xyz, b = pressTo[i] - press[i].xyz; float t = clamp(dot(a, b) / max(dot(b, b), 1e-6), 0.0, 1.0);
    k *= mix(mix(0.14, 1.0, smoothstep(0.3, 1.0, t)), 1.0, smoothstep(press[i].w * 0.92, press[i].w * 1.45, length(a - b * t)));
  }
  return k;
}
/** 1 where the pile meets the face: it lies in its own shade there. */
float faceRim(vec3 p) {
  float y = (p.y - faceBox.x) / faceBox.z, x = p.x / (faceBox.y * (1.0 - faceBox.w * clamp(y, -1.2, 1.2)));
  return (1.0 - smoothstep(1.00, 1.24, pow(pow(abs(x), 2.7) + pow(abs(y), 2.7), 1.0 / 2.7))) * smoothstep(0.02, 0.10, p.z);
}`;

const lin = (hex) => { const c = new THREE.Color(hex); return new THREE.Vector3(c.r, c.g, c.b); };

/**
 * The plan of the hairs: r how high a hair stands at this spot, g its own tone, and the way to the
 * middle of the lock it leans into (b, a). Repeats every TILE.
 */
function hairPlan(size, across, locks, long = 1) {
  const spec = `${size}|${across}|${locks}|${long}`;
  const t = new THREE.DataTexture(keep(`plan:${spec}`, [spec, String(drawPlan)], () => drawPlan(size, across, locks, long)), size, size, THREE.RGBAFormat, THREE.UnsignedByteType);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = 4;
  t.needsUpdate = true;
  return t;
}

/** The pixels of a plan, from its four numbers alone. */
function drawPlan(size, across, locks, long) {
  let s = 20011;
  const rnd = () => ((s = (s * 48271) % 2147483647) / 2147483647);
  const n = across, m = locks, my = Math.max(1, Math.round(locks / long));
  const hx = new Float32Array(n * n), hy = new Float32Array(n * n), hh = new Float32Array(n * n), ht = new Float32Array(n * n), hr = new Float32Array(n * n);
  for (let i = 0; i < n * n; i++) { hx[i] = (i % n) + 0.12 + rnd() * 0.76; hy[i] = Math.floor(i / n) + 0.12 + rnd() * 0.76; hh[i] = 0.55 + 0.45 * Math.sqrt(rnd()); ht[i] = rnd(); hr[i] = 0.62 + rnd() * 0.30; }
  const lx = new Float32Array(m * my), ly = new Float32Array(m * my);
  for (let i = 0; i < m * my; i++) { lx[i] = (i % m) + rnd(); ly[i] = Math.floor(i / m) + rnd(); }
  // long locks side by side would end in rows: every column of them starts at a height of its own
  const start = Float32Array.from({ length: m }, () => (long > 1 ? rnd() * my : 0));
  const out = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const u = (x + 0.5) / size, v = (y + 0.5) / size;
    let top = 0, tone = 0.5;
    const gx = u * n, gy = v * n, ix = Math.floor(gx), iy = Math.floor(gy);
    for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) {
      const cx = ix + a, cy = iy + b, k = ((cy + n) % n) * n + ((cx + n) % n);
      const dx = hx[k] + (cx - ((cx + n) % n)) - gx, dy = hy[k] + (cy - ((cy + n) % n)) - gy;
      const d = Math.sqrt(dx * dx + dy * dy) / hr[k];
      const h = d < 1 ? hh[k] * (1 - d * d) ** 0.8 : 0;
      if (h > top) { top = h; tone = ht[k]; }
    }
    let bd = 9, bx = 0, by = 0;
    const qx = u * m, jx = Math.floor(qx);
    for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) {
      const cx = jx + a, qy = v * my + start[(cx + m) % m], cy = Math.floor(qy) + b, k = ((cy + my) % my) * m + ((cx + m) % m);
      const dx = lx[k] + (cx - ((cx + m) % m)) - qx, dy = ly[k] + (cy - ((cy + my) % my)) - qy, d = dx * dx + dy * dy;
      if (d < bd) { bd = d; bx = dx; by = dy; }
    }
    const o = (y * size + x) * 4;
    out[o] = top * 255; out[o + 1] = tone * 255; out[o + 2] = Math.max(0, Math.min(255, 127.5 + bx * 85)); out[o + 3] = Math.max(0, Math.min(255, 127.5 + by * 85));
  }
  return out;
}

const VERTEX = /* glsl */`
#define SKINNED
${LIGHT_PARS}
${SKIN_PARS}
attribute vec4 _flow;
uniform float layers, lengthScale, lie; uniform vec3 drag;
${PILE}
varying float vRim;
varying vec3 vW, vN, vT; varying vec2 vUv0; varying vec3 vC0, vC1, vC2, vC3, vC4, vC5; varying vec2 vH;
void main() {
  mat4 M = skinMatrix();
  vAo = skinShade();
  vObj = position; vRim = faceRim(position);
  // the outermost layer first: what it covers need not be shaded again
  float h = 1.0 - float(gl_InstanceID) / max(layers - 1.0, 1.0);
  vec3 n = normalize(mat3(M) * normal), f = mat3(M) * _flow.xyz * 1.5 * lie;
  float len = _flow.w * 0.05 * lengthScale;
  // flattened under something worn on the head
  len *= pressed(position);
  vec3 w = (M * vec4(position, 1.0)).xyz;
  // and under whatever touches it
  float gap = touchGap(w);
  len *= mix(0.40, 1.0, smoothstep(0.0, 0.036, gap)); vAo *= touchShade(gap);
  // a hair leaves the skin upright and bends over the way the pile lies, never longer than it is
  vec3 bend = f + drag;
  float k = 1.0 / sqrt(1.0 + dot(bend, bend) * 0.45);
  w += (n * h * mix(1.0, k, h) + bend * h * h * 0.72 * k) * len;
  vT = normalize(n * (1.0 - 0.4 * h) + bend * 1.44 * h);
  vW = w; vN = n; vUv0 = uv / ${TILE.toFixed(3)}; vH = vec2(h, len);
  vec3 c[6];
  probeCube(w + n * 0.05, c);
  vC0 = c[0]; vC1 = c[1]; vC2 = c[2]; vC3 = c[3]; vC4 = c[4]; vC5 = c[5];
  gl_Position = onScreen(w);
}`;

const FRAGMENT = /* glsl */`
#define SKINNED
${LIGHT_PARS}
${HASH}
varying vec3 vW, vN, vT; varying vec2 vUv0; varying vec3 vC0, vC1, vC2, vC3, vC4, vC5; varying vec2 vH;
varying float vAo, vRim; varying vec3 vObj;
uniform sampler2D plan; uniform vec3 color, tipColor, shadeColor; uniform float layers, lock, shine, density, hairs, fill, adapt, lift, form;
#ifdef TUFT
/** Which way on the skin the two axes of the plan run, per TILE. */
mat2x3 across(vec3 n) {
  vec3 a = cross(dFdy(vW), n), b = cross(n, dFdx(vW));
  vec2 s = dFdx(vUv0), t = dFdy(vUv0);
  vec3 T = a * s.x + b * t.x, B = a * s.y + b * t.y;
  float d = max(dot(T, T), dot(B, B)), k = d == 0.0 ? 0.0 : inversesqrt(d);
  return mat2x3(T * k, B * k);
}
#endif
void main() {
  float h = clamp(vH.x, 0.0, 1.0);
  // Seen aslant or from far a hair is thinner than a pixel. The mean over the pixel would be a smooth
  // skin, so the plan grows by octaves instead, and hairs stay about two pixels wide at any distance.
  vec2 dx = dFdx(vUv0), dy = dFdy(vUv0);
  float lx = length(dx) + 1e-6, ly = length(dy) + 1e-6, px = max(min(lx, ly), max(lx, ly) * 0.28);
  float oct = clamp(log2(px * hairs * 1.7), 0.0, 3.2), o0 = floor(oct), s0 = exp2(-o0);
  dx *= min(1.0, px / lx) * s0; dy *= min(1.0, px / ly) * s0;
  vec2 q = vUv0 * s0;
  vec2 lean = textureGrad(plan, q, dx, dy).ba * 2.0 - 1.0;
  // locks: towards the tip the hairs of a tuft close up, and between tufts the pile parts
#ifdef TUFT
  // a short pile has no locks to close: drawn together as far as a long one it would curl
  float tuft = TUFT * smoothstep(0.012, 0.030, vH.y);
  vec2 pull = lean * lock * h * h * smoothstep(0.004, 0.028, vH.y);
#else
  vec2 pull = lean * lock * h * h;
#endif
  vec4 p = mix(textureGrad(plan, q - pull, dx, dy), textureGrad(plan, (q - pull) * 0.5, dx * 0.5, dy * 0.5), oct - o0);
  // the coarser the stand-in, the less a single hair of it may show
  p = mix(p, vec4(0.66, 0.5, 0.5, 0.5), min(oct * 0.17, 0.5));
  float part = smoothstep(0.16, 0.46, length(lean));
#ifdef TUFT
  // tufts stand as rounded heaps: lower where they meet, and lit on one side
  vec3 heap = across(normalize(vN)) * lean;
  float dip = tuft * 0.12 * smoothstep(0.10, 0.62, length(lean));
#else
  const float dip = 0.0;
#endif
  float w = min(px * s0 * hairs * 0.55 + 0.03, 0.45);
  // edge-on the layers are a haze: there the single hairs of strands.js carry the outline
  float rim = 1.0 - smoothstep(0.05, 0.40, abs(dot(normalize(vN), normalize(cameraPosition - vW))));
  w *= 1.0 - 0.6 * rim;
  float a = h < 0.02 ? 1.0 : smoothstep(h - w, h + w, p.r * density * (1.0 - 0.16 * part - dip) + 0.02 - 0.22 * rim * h);
  // whole samples of the four a pixel has: between two steps some GPUs lay a pattern of dots
  a = floor(a * 4.0 + 0.5) * 0.25;
  if (a < 0.2) discard;
  // Partial coverage is a pattern of dots on some GPUs. The layers take the light of the pile at the spot
  // rather than their own, or the pattern shows as a weave: most of all from afar, where every spot is partly covered.
  h = mix(h, clamp(p.r * 0.95 + 0.08, 0.0, 1.0), mix(0.7, 0.92, smoothstep(0.2, 1.6, oct)));

  vec3 V = normalize(cameraPosition - vW), N = normalize(vN), T = normalize(vT);
  float tone = p.g;
  float patchy = vnoise(vUv0 * 2.6);
  vec3 base = mix(color, tipColor, smoothstep(0.35, 1.0, h) * (0.35 + 0.65 * tone));
  base *= (0.80 + 0.40 * tone) * (0.95 + 0.14 * patchy);
  // between the tufts, long and narrow as the hair lies, one looks further down into its colour
  float streak = vnoise(vUv0 * vec2(21.0, 4.4));
  float hollow = clamp((0.30 + dip) * part + STREAK * (0.52 - streak) + 0.34 * vRim, 0.0, 0.70);
  base *= mix(vec3(1.0), shadeColor / max(shadeColor.r, max(shadeColor.g, shadeColor.b)) * 0.72, hollow);

  vec3 c[6]; c[0] = vC0; c[1] = vC1; c[2] = vC2; c[3] = vC3; c[4] = vC4; c[5] = vC5;
  // the pile as a whole faces outwards; a single hair adds a little of its own lie
  vec3 Ns = normalize(N + T * 0.35 * h + V * 0.10);
#ifdef TUFT
  Ns = normalize(Ns - heap * tuft * 2.2);
#endif
  vec3 D = cubeDir(c);
  vec3 E = adapted(cubeLight(c, Ns) + presence(c, Ns, V, fill), adapt) * lift * modelled(D, N, form);
  // down among the roots only light that has been from hair to hair arrives, and it has taken their colour
  float deep = mix(0.07, 1.0, pow(h, 1.25));
  vec3 lit = E * vAo * mix(shadeColor * deep, vec3(1.0), deep);
  vec3 col = base * lit;

  float dl = min(length(D), 1.0);
  vec3 L = normalize(D + vec3(0.0, 0.25, 0.0)), Hv = normalize(L + V);
  vec3 Ed = cubeLight(c, L) * dl;
  float shift = (tone - 0.5) * 0.35;
  float t1 = dot(normalize(T + N * (0.10 + shift)), Hv), t2 = dot(normalize(T - N * (0.18 - shift)), Hv);
  float s1 = pow(max(1.0 - t1 * t1, 0.0), 42.0), s2 = pow(max(1.0 - t2 * t2, 0.0), 12.0);
  float face = smoothstep(-0.35, 0.5, dot(N, L));
  col += (vec3(0.10) * s1 + base * 0.30 * s2) * Ed * shine * face * h * vAo;
  // the outline: thin hair ends let through the light behind them
  float nv = clamp(dot(N, V), 0.0, 1.0);
  float edge = pow(1.0 - nv, 3.0);
  col += tipColor * (through(c, N, V) + E * 0.10) * edge * h * vAo;
  gl_FragColor = vec4(col, a);
}`;

/**
 * @param {THREE.Mesh} mesh  the skin, with _skin and _flow
 * @param {object} F  pack.json "fur": { color, tip, shade, layers, length, lie, lock, shine, density, hairs,
 *   lockLong: how many times longer than wide a lock is; tuft: how far the locks stand out as heaps, 0 not at all; streak: how strongly the hair's own colour varies in streaks }
 */
export function growFur(mesh, F, shared, tier) {
  const most = Math.round((F.layers ?? 30) * (tier.name === 'phone' ? 0.45 : 1));
  const u = {
    ...shared, plan: { value: hairPlan(512, F.hairs ?? 34, F.locks ?? 11, F.lockLong) },
    color: { value: lin(F.color) }, tipColor: { value: lin(F.tip) }, shadeColor: { value: lin(F.shade) },
    layers: { value: most }, lengthScale: { value: F.length ?? 1 }, lie: { value: F.lie ?? 1 }, drag: { value: new THREE.Vector3() }, press: { value: Array.from({ length: PRESS }, () => new THREE.Vector4()) }, pressTo: { value: Array.from({ length: PRESS }, () => new THREE.Vector3()) },
    lock: { value: F.lock ?? 0.05 }, shine: { value: F.shine ?? 1 }, density: { value: F.density ?? 1 }, form: { value: F.form ?? 0.45 }, hairs: { value: F.hairs ?? 34 },
  };
  const g = new THREE.InstancedBufferGeometry();
  g.index = mesh.geometry.index; for (const k in mesh.geometry.attributes) g.setAttribute(k, mesh.geometry.attributes[k]);
  g.instanceCount = most;
  mesh.geometry = g;
  mesh.material = new THREE.ShaderMaterial({ vertexShader: VERTEX, fragmentShader: FRAGMENT, uniforms: u, defines: { BONES: shared.bones.value.length, ...(shared.elbowTurn && { ELBOWS: 1 }), ...(shared.bendTurn && { BENDS: 1 }), STREAK: (F.streak ?? 0.95).toFixed(2), ...(F.tuft && { TUFT: F.tuft.toFixed(2) }) } });
  mesh.material.alphaToCoverage = true;
  mesh.material.name = 'Fur';
  const outline = growStrands(mesh, F, u, tier, PILE);
  const size = new THREE.Vector2(), at = new THREE.Vector3();
  return {
    uniforms: u,
    /** As many layers as the pile is pixels deep, within the device's means. */
    fit(renderer, camera) {
      const ease = tier.share?.() ?? 1, top = Math.round(most * (0.5 + 0.5 * ease));
      outline.fit(renderer, camera, ease);
      renderer.getDrawingBufferSize(size);
      mesh.getWorldPosition(at);
      const px = size.y / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2)) / Math.max(0.3, at.distanceTo(camera.position)) * 0.034;
      const n = Math.round(THREE.MathUtils.clamp(8 + px * 1.1, Math.min(10, top), top));
      if (Math.abs(n - g.instanceCount) >= 2 || n === top) { g.instanceCount = n; u.layers.value = n; }
    },
  };
}
