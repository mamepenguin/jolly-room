// The outline of the fur: single hairs with tapering ends, drawn as ribbons that face the viewer.
// The layers of fur.js run edge-on there and can only show a translucent band.
import * as THREE from 'three';
import { LIGHT_PARS } from './glsl.js';
import { keep } from './keep.js';
import { SKIN_PARS } from './materials.js';
import { SWAY_PARS } from './sway.js';


const vertex = (pile) => /* glsl */`
#define SKINNED
${LIGHT_PARS}
${SKIN_PARS}
${SWAY_PARS}
attribute vec4 _flow; attribute vec4 chance; attribute vec2 along;
uniform float lengthScale, lie, pixel, fill, adapt, lift, wide, share, form; uniform vec3 color, tipColor, shadeColor;
${pile}
varying vec3 vLit; varying float vCover;
void main() {
  mat4 M = skinMatrix();
  vAo = skinShade(); vObj = position;
  vec3 root = (M * vec4(position, 1.0)).xyz, n = normalize(mat3(M) * normal), V = normalize(cameraPosition - root);
  float nv = dot(n, V), out1 = smoothstep(-0.55, -0.25, nv) * (1.0 - smoothstep(0.12 + 0.30 * chance.w, 0.30 + 0.30 * chance.w, nv));
  float px = pixel * distance(cameraPosition, root), far = 1.0 - smoothstep(0.0022, 0.0034, px);
  float front = smoothstep(0.02, 0.30, nv); out1 *= step(fract(chance.w * 7.13), share);
  if (max(out1, front) * far <= 0.01) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); vLit = vec3(0.0); vCover = 0.0; return; }
  float len = _flow.w * 0.05 * lengthScale;
  len *= pressed(position);
  float gap = touchGap(root);
  len *= mix(0.40, 1.0, smoothstep(0.0, 0.036, gap)); vAo *= touchShade(gap);
  len *= mix(0.4, 0.90 + 0.26 * chance.z * chance.z, max(out1, front));
  float h = mix(0.30, 1.0, along.x);
  vec3 stray = (chance.xyz - 0.5) * 0.9;
  vec3 bend = mat3(M) * _flow.xyz * 1.5 * lie + swayed(position, n) + stray - n * dot(stray, n);
  float k = 1.0 / sqrt(1.0 + dot(bend, bend) * 0.45);
  vec3 w = root + (n * h * mix(1.0, k, h) + bend * h * h * 0.72 * k) * len;
  vec3 T = normalize(n * mix(1.0, k, h) + bend * 1.44 * h * k);
  // no thinner than a pixel: what is missing goes into the coverage
  float thick = wide * mix(0.70, 1.0, out1) * (1.0 - 0.80 * along.x * along.x), drawn = max(thick, px);
  vCover = thick / drawn * far;
  w += normalize(cross(T, V)) * along.y * drawn * 0.5;
  vec3 c[6];
  probeCube(w + n * 0.05, c);
  vec3 N = normalize(n + T * 0.35 * h + V * 0.10);
  vec3 E = adapted(cubeLight(c, N) + presence(c, N, V, fill), adapt) * lift * modelled(cubeDir(c), n, form);
  vec3 base = mix(color, tipColor, smoothstep(0.35, 1.0, h) * (0.35 + 0.65 * chance.x)) * (0.80 + 0.40 * chance.x) * 0.94;
  base = mix(base, tipColor * 1.12, front * (1.0 - out1) * smoothstep(0.2, 1.0, h) * chance.y * SHEENY);
  base *= mix(vec3(1.0), shadeColor / max(shadeColor.r, max(shadeColor.g, shadeColor.b)) * 0.80, 0.34 * faceRim(position) * (1.0 - 0.5 * h));
  float edge = pow(1.0 - clamp(nv, 0.0, 1.0), 3.0);
  vLit = (base * E * mix(0.45, 1.0, h) + tipColor * (through(c, n, V) + E * 0.10) * edge * h) * vAo;
  gl_Position = onScreen(w);
}`;

const FRAGMENT = /* glsl */`
varying vec3 vLit; varying float vCover; varying float vAo; varying vec3 vObj;
void main() { gl_FragColor = vec4(vLit, vCover); }`;

/** Roots spread evenly over the skin, each with the pose and the lie of the pile at its spot. */
function plant(skin, count) {
  let s = 7919;
  const rnd = () => ((s = (s * 48271) % 2147483647) / 2147483647);
  const { position, normal, _skin, _flow } = skin.attributes, idx = skin.index, tris = idx.count / 3;
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), upTo = new Float32Array(tris);
  let sum = 0;
  for (let t = 0; t < tris; t++) {
    a.fromBufferAttribute(position, idx.getX(t * 3)); b.fromBufferAttribute(position, idx.getX(t * 3 + 1)).sub(a); c.fromBufferAttribute(position, idx.getX(t * 3 + 2)).sub(a);
    sum += b.cross(c).length() * (_flow.getW(idx.getX(t * 3)) > 0.12 ? 1 : 0); upTo[t] = sum;
  }
  const to = { position: new Float32Array(count * 3), normal: new Float32Array(count * 3), _skin: new Float32Array(count * 4), _flow: new Float32Array(count * 4), chance: new Float32Array(count * 4) };
  for (let i = 0; i < count; i++) {
    const want = rnd() * sum; let lo = 0, hi = tris - 1;
    while (lo < hi) { const m = (lo + hi) >> 1; if (upTo[m] < want) lo = m + 1; else hi = m; }
    let u = rnd(), v = rnd(); if (u + v > 1) { u = 1 - u; v = 1 - v; }
    const at = [0, 1, 2].map((k) => idx.getX(lo * 3 + k)), w = [1 - u - v, u, v];
    const mean = (attr, get) => at.reduce((r, q, k) => r + attr[get](q) * w[k], 0);
    ['getX', 'getY', 'getZ'].forEach((g, k) => { to.position[i * 3 + k] = mean(position, g); to.normal[i * 3 + k] = mean(normal, g); });
    ['getX', 'getY', 'getZ', 'getW'].forEach((g, k) => { to._flow[i * 4 + k] = mean(_flow, g); to.chance[i * 4 + k] = rnd(); });
    const limb = Math.max(...at.map((q) => _skin.getX(q)));
    to._skin.set([limb, mean(_skin, 'getY'), at.reduce((r, q, k) => r + (_skin.getX(q) === limb ? _skin.getZ(q) * w[k] : 0), 0), mean(_skin, 'getW')], i * 4);
  }
  return to;
}

/** plant(), remembered for the next visit. */
function planted(mesh, count) {
  const { attributes, index } = mesh.geometry;
  const read = ['position', 'normal', '_skin', '_flow'].flatMap((n) => {
    const a = attributes[n];
    return [a.isInterleavedBufferAttribute ? a.data.array : a.array, `${n}|${a.itemSize}|${a.normalized}|${a.offset ?? 0}|${a.data?.stride ?? 0}`];
  });
  return keep(`strands:${mesh.name}|${count}`, [String(plant), String(count), index.array, ...read], () => plant(mesh.geometry, count));
}

/**
 * @param {THREE.Mesh} mesh  the skin the fur grows on
 * @param {object} F  pack.json "fur"
 * @param {object} uniforms  those of the fur, shared
 * @param {string} pile  GLSL of pressed() and faceRim()
 */
export function growStrands(mesh, F, uniforms, tier, pile) {
  const phone = tier.name === 'phone', STEPS = phone ? 3 : 4, all = F.strands ?? 32000, outline = Math.min(all, 32000) * (phone ? 0.6 : 1), count = Math.round(phone ? Math.max(Math.min(all * 0.5, 30000), outline) : all);
  // what of the hairs may stand on the outline, so that it is as dense however many there are
  const few = (n) => Math.min(1, outline / n);
  const g = new THREE.InstancedBufferGeometry();
  for (const [k, v] of Object.entries(planted(mesh, count))) g.setAttribute(k, new THREE.InstancedBufferAttribute(v, v.length / count));
  const along = [], index = [];
  for (let i = 0; i <= STEPS; i++) along.push(i / STEPS, -1, i / STEPS, 1);
  for (let i = 0; i < STEPS; i++) index.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 2, i * 2 + 1, i * 2 + 3);
  g.setAttribute('along', new THREE.Float32BufferAttribute(along, 2)); g.setIndex(index); g.instanceCount = count;
  const u = { ...uniforms, pixel: { value: 0.001 }, wide: { value: F.strandWidth ?? 0.0012 }, share: { value: few(count) } };
  const m = new THREE.ShaderMaterial({ vertexShader: vertex(pile), fragmentShader: FRAGMENT, uniforms: u, side: THREE.DoubleSide, defines: { ...mesh.material.defines, SHEENY: (F.sheeny ?? 0.7).toFixed(2) } });
  m.alphaToCoverage = true; m.name = 'Strands';
  const hairs = new THREE.Mesh(g, m);
  hairs.name = 'Fur_Outline'; hairs.frustumCulled = false; hairs.raycast = () => {}; hairs.renderOrder = mesh.renderOrder;
  mesh.parent.add(hairs);
  const size = new THREE.Vector2();
  const at = new THREE.Vector3();
  return {
    /** @param {number} ease  the share of the hairs to draw */
    fit(renderer, camera, ease = 1) {
      g.instanceCount = Math.round(count * ease); u.share.value = few(g.instanceCount);
      renderer.getDrawingBufferSize(size); u.pixel.value = 2 * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2) / size.y;
      // from afar no single hair is drawn
      hairs.visible = u.pixel.value * (mesh.getWorldPosition(at).distanceTo(camera.position) - 0.8) < 0.0034;
    },
  };
}
