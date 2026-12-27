// The room's light: baked layers (one a light source) added up on the GPU into one light map, and the
// same layers' probes into a small volume that lights everything that moves. A look is a colour and a
// gain for each layer, so day turns to evening by changing eight numbers, not by new lights.
import * as THREE from 'three';
import { fetchKept } from '../core/kept.js';

const COMPOSE_MAX = 6;
// the light map is drawn once and then stands: a device short of memory or time may drop that very drawing, and the room stays black.
// Looked at so many seconds after; tried again so often
const LOOK = [0.4, 1, 2, 4, 8, 15], PATCH = 32;

async function loadLayer(url) {
  const res = await fetchKept(url);
  if (!res.ok) throw new Error(`${new URL(url).pathname}: ${res.status} ${res.statusText}`);
  return res.blob();
}

// On some iPads an ImageBitmap arrives on the GPU as black, not every time, while an image element does not; iPadOS names itself a Mac.
const BY_ELEMENT = typeof navigator !== 'undefined' && (/iPhone|iPad|iPod/.test(navigator.userAgent) || navigator.userAgent.includes('Macintosh') && navigator.maxTouchPoints > 1);
export let readAs = BY_ELEMENT ? 'img' : 'bitmap';

function element(blob) {
  const url = URL.createObjectURL(blob), img = new Image();
  return new Promise((ok, no) => {
    img.onload = () => ok(img); img.onerror = () => no(new Error('a picture did not decode'));
    img.src = url;
  }).finally(() => URL.revokeObjectURL(url));
}

const bitmap = (blob) => createImageBitmap(blob, { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });

async function decode(blob, max = 0) {
  // a host may refuse pictures from a blob address: a room that may start black is better than none
  const img = readAs === 'img' ? await element(blob).catch(() => { readAs = 'bitmap'; return bitmap(blob); }) : await bitmap(blob);
  if (!max || img.width <= max) return img;
  const c = document.createElement('canvas');
  c.width = max; c.height = Math.round(img.height * max / img.width);
  const g = c.getContext('2d');
  g.imageSmoothingQuality = 'high';
  g.drawImage(img, 0, 0, c.width, c.height);
  img.close?.();
  return c;
}

/** A picture file as a texture that is not flipped, for glTF uvs. */
export async function loadTexture(url, { srgb = false, max = 0, aniso = 4, repeat = true, mips = true } = {}) {
  const t = new THREE.Texture(await decode(await loadLayer(url), max));
  t.flipY = false;
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.wrapS = t.wrapT = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  t.anisotropy = aniso;
  t.generateMipmaps = mips;
  t.minFilter = mips ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter;
  t.needsUpdate = true; t.userData.url = url;
  return t;
}

/**
 * Has the programs of a scene, hidden things too, made side by side while other things load. One made at its first use stops the page
 * until it is done, and the next begins only then. A program is made for its target: the same scene drawn to another needs others.
 */
export async function prepare(renderer, scene, camera, target, lights = scene) {
  const was = renderer.getRenderTarget();
  renderer.setRenderTarget(target);
  const made = renderer.compileAsync(scene, camera, lights);
  renderer.setRenderTarget(was);
  await made;
}

/** Runs one triangle over a render target with a raw fragment shader. */
export class Pass {
  constructor(fragmentShader, uniforms, extra = {}) {
    this.material = new THREE.ShaderMaterial({
      uniforms, fragmentShader, depthTest: false, depthWrite: false, toneMapped: false, ...extra,
      vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 2, 0, 0, 2], 2));
    this.scene = new THREE.Scene();
    const m = new THREE.Mesh(g, this.material);
    m.frustumCulled = false;
    this.scene.add(m);
    this.camera = new THREE.Camera();
  }

  /** Has its program made for this target; resolves when it can draw without a wait. */
  prepare(renderer, target) { return prepare(renderer, this.scene, this.camera, target); }

  render(renderer, target, layer = 0) {
    const was = renderer.getRenderTarget(), auto = renderer.autoClear;
    renderer.autoClear = false;
    renderer.setRenderTarget(target, layer);
    renderer.render(this.scene, this.camera);
    renderer.setRenderTarget(was);
    renderer.autoClear = auto;
  }
}

export class LightRig {
  /**
   * @param {THREE.WebGLRenderer} renderer
   * @param {object} manifest  light.json of the room
   * @param {(rel: string) => string} file  a path beside light.json as a URL
   * @param {{atlas: number}} tier  the light map's size in texels
   * @param {ReturnType<import('./uploads.js').makeUploads>} uploads
   */
  constructor(renderer, manifest, file, tier, uploads) {
    this.renderer = renderer;
    this.uploads = uploads;
    this.layers = manifest.layers;
    this.file = file;
    this.blobs = new Map();
    this.textures = new Map();
    this.coming = new Map();
    this.weights = {};
    this.goal = {};
    this.atlas = tier.atlas;
    this.target = new THREE.WebGLRenderTarget(tier.atlas, tier.atlas, {
      type: THREE.HalfFloatType, format: THREE.RGBAFormat, depthBuffer: false, generateMipmaps: false,
      minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter,
    });
    const blank = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1); blank.needsUpdate = true;
    this.blank = blank;
    this.pass = new Pass(/* glsl */`
      varying vec2 vUv;
      uniform sampler2D tL[${COMPOSE_MAX}];
      uniform vec3 wL[${COMPOSE_MAX}];
      uniform float sL[${COMPOSE_MAX}];
      uniform vec2 share;
      uniform sampler2D tSun;
      uniform float told;
      vec3 dec(sampler2D t) { return pow(texture2D(t, vUv).rgb, vec3(2.2)); }
      void main() {
        vec3 sum = vec3(0.0), sun = vec3(0.0), c;
        float part = texture2D(tSun, vUv).r;
        ${Array.from({ length: COMPOSE_MAX }, (_, i) => `c = dec(tL[${i}]) * wL[${i}]; sum += c; sun += c * sL[${i}] * mix(smoothstep(share.x, share.y, max(c.r, c.g) / max(max(wL[${i}].r, wL[${i}].g), 1e-5)), part, told);`).join('\n')}
        const vec3 k = vec3(0.2126, 0.7152, 0.0722);
        gl_FragColor = vec4(sum, clamp(dot(sun, k) / max(dot(sum, k), 1e-5), 0.0, 1.0));
      }`, {
      tL: { value: Array(COMPOSE_MAX).fill(blank) },
      wL: { value: Array.from({ length: COMPOSE_MAX }, () => new THREE.Vector3()) },
      sL: { value: Array(COMPOSE_MAX).fill(0) },
      share: { value: new THREE.Vector2(0.10, 0.45) },
      tSun: { value: blank }, told: { value: 0 },
    });
    const P = manifest.probes;
    this.P = P;
    const [nx, ny, nz] = P.n;
    this.probeData = new Uint16Array(nx * ny * nz * 6 * 4);
    this.probeTex = new THREE.Data3DTexture(this.probeData, nx, ny, nz * 6);
    Object.assign(this.probeTex, { type: THREE.HalfFloatType, format: THREE.RGBAFormat, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, unpackAlignment: 1 });
    this.shared = {
      tLight: { value: this.target.texture },
      tProbe: { value: this.probeTex },
      probeLo: { value: new THREE.Vector3(...P.lo) }, probeHi: { value: new THREE.Vector3(...P.hi) },
      probeN: { value: new THREE.Vector3(nx, ny, nz) },
    };
    this.lit = new Promise((resolve) => { this.light = resolve; });
    this.dirty = false;
    this.onChange = null;
    this.redone = 0;
    this.look = null;
  }

  prepare() { return this.pass.prepare(this.renderer, this.target); }

  async loadProbes() {
    const res = await fetchKept(this.file(this.P.file));
    if (!res.ok) throw new Error(`probes: ${res.status}`);
    const raw = new Uint16Array(await res.arrayBuffer());
    this.probeSrc = new Float32Array(raw.length);
    for (let i = 0; i < raw.length; i++) this.probeSrc[i] = THREE.DataUtils.fromHalfFloat(raw[i]);
  }

  /** The picture of how much of a layer is the sun itself, by its name among the pictures; null where the room has none and it is guessed. */
  #sun(name) { return this.layers[name]?.sun ? `${name} sun` : null; }

  #address(name) {
    const layer = name.replace(/ sun$/, '');
    return this.file(layer === name ? this.layers[name].file : this.layers[layer].sun);
  }

  /** A picture of the light; one that did not arrive is forgotten, so that the next to ask fetches it again. */
  #blob(name) {
    if (!this.blobs.has(name)) {
      const b = loadLayer(this.#address(name));
      this.blobs.set(name, b);
      b.catch(() => this.blobs.delete(name));
    }
    return this.blobs.get(name);
  }

  /** The texture of a picture. Asked for again on its way it is the same one: the light is set twice as the page opens. */
  #texture(name) {
    if (this.textures.has(name)) return this.textures.get(name);
    if (!this.coming.has(name)) this.coming.set(name, this.#load(name).finally(() => this.coming.delete(name)));
    return this.coming.get(name);
  }

  async #load(name) {
    const t = new THREE.Texture(await decode(await this.#blob(name)));
    t.flipY = false; t.colorSpace = THREE.NoColorSpace; t.generateMipmaps = false;
    t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true;
    t.userData.url = this.#address(name);
    if (name.endsWith(' sun')) t.format = THREE.RedFormat;
    await this.uploads.put(t);
    this.textures.set(name, t);
    return t;
  }

  /** Fetches the files of all layers without decoding them, so that a change of hour never waits: once the first light
   *  stands, and one after another, or they would hold up what the picture is waiting for. */
  async prefetch() {
    await this.lit;
    for (const n of Object.keys(this.layers).flatMap((l) => [l, this.#sun(l)].filter(Boolean))) await this.#blob(n).catch(() => {});
  }

  /**
   * Sets the light: { layer: [r, g, b] (linear, a gain on the baked layer) }. While a file does not arrive the
   * light stays as it is and the file is asked for again.
   * @param {string | null} sunLayer  the layer that holds the sun
   * @param {boolean} instant  at once, or faded in over about a second
   * @param {number} height  the sine of the sun's height: what level ground gets of it, which tells sun from bounced light
   */
  async set(weights, sunLayer = null, instant = false, height = 0.6) {
    const goal = Object.fromEntries(Object.keys(this.layers).map((n) => [n, weights[n] ?? [0, 0, 0]]));
    const sun = sunLayer && goal[sunLayer]?.some((v) => v > 0) ? this.#sun(sunLayer) : null;
    const need = Object.keys(goal).filter((n) => goal[n].some((v) => v > 0) || (this.weights[n] ?? [0]).some((v) => v > 0));
    if (sun) need.push(sun);
    const ticket = this.ticket = Symbol('light');
    this.wanted = new Set([...Object.keys(goal).filter((n) => goal[n].some((v) => v > 0)), ...(sun ? [sun] : [])]);
    for (let wait = 2; ; wait = Math.min(wait * 2, 60)) {
      try {
        await Promise.all(need.map((n) => this.#texture(n)));
        break;
      } catch (err) {
        console.warn(`light: ${err.message}, trying again in ${wait} s`);
        await new Promise((r) => { setTimeout(r, wait * 1000); });
        if (this.ticket !== ticket) return;
      }
    }
    if (this.ticket !== ticket) return;
    this.goal = goal;
    this.sunLayer = sunLayer;
    const low = Math.min(1, height / 0.6);
    this.pass.material.uniforms.share.value.set(0.10 * low ** 0.6, 0.45 * low);
    this.from = { ...Object.fromEntries(Object.keys(goal).map((n) => [n, this.weights[n] ?? [0, 0, 0]])) };
    this.t = instant || !this.started ? 1 : 0;
    this.started = true;
    this.dirty = true;
    this.light();
    if (this.t === 1) this.tick(0);
  }

  /** Called every frame; recomposes only while the light changes. Returns whether it did. */
  tick(dt) {
    if (!this.dirty) return this.#check(dt);
    this.t = Math.min(1, this.t + dt / 1.2);
    const k = this.t * this.t * (3 - 2 * this.t);
    for (const n of Object.keys(this.goal)) this.weights[n] = this.goal[n].map((v, i) => this.from[n][i] + (v - this.from[n][i]) * k);
    this.#compose();
    if (this.t >= 1) {
      this.dirty = false;
      this.look = { tries: this.look?.again ? this.look.tries : 0, wait: LOOK[this.look?.again ? this.look.tries : 0] };
      for (const [n, t] of this.textures) if (!this.wanted.has(n) && (this.goal[n] ?? []).every((v) => v === 0)) { this.uploads.drop(t); t.image?.close?.(); t.dispose(); this.textures.delete(n); }
    }
    this.onChange?.();
    return true;
  }

  /** Whether the light map holds nothing though some layer shines. */
  #black() {
    if (!Object.entries(this.weights).some(([n, w]) => this.textures.has(n) && w.some((v) => v > 1e-3))) return false;
    const px = new Uint16Array(PATCH * PATCH * 4), size = this.target.width;
    return [[0.5, 0.5], [0.25, 0.25], [0.75, 0.25], [0.25, 0.75], [0.75, 0.75], [0.1, 0.9]].every(([x, y]) => {
      this.renderer.readRenderTargetPixels(this.target, Math.floor(x * size), Math.floor(y * size), PATCH, PATCH, px);
      return px.every((v, i) => i % 4 === 3 || v === 0);
    });
  }

  #check(dt) {
    if (!this.look || (this.look.wait -= dt) > 0) return false;
    if (!this.#black()) { this.look = null; return false; }
    const tries = this.look.tries + 1;
    if (tries >= LOOK.length) { this.look = null; return false; }
    console.warn(`light: the light map is empty, drawn again (${tries})`);
    this.redone++;
    this.look = { tries, again: true, wait: Infinity };
    this.uploads.doubt().then(() => { this.dirty = true; });
    return false;
  }

  #compose() {
    const on = Object.entries(this.weights).filter(([n, w]) => this.textures.has(n) && w.some((v) => v > 1e-5))
      .sort((a, b) => Math.max(...b[1]) * this.layers[b[0]].scale - Math.max(...a[1]) * this.layers[a[0]].scale).slice(0, COMPOSE_MAX);
    const u = this.pass.material.uniforms;
    for (let i = 0; i < COMPOSE_MAX; i++) {
      const [n, w] = on[i] ?? [null, [0, 0, 0]];
      u.tL.value[i] = n ? this.textures.get(n) : this.blank;
      const s = n ? this.layers[n].scale : 0;
      u.wL.value[i].set(w[0] * s, w[1] * s, w[2] * s);
      u.sL.value[i] = n && n === this.sunLayer ? 1 : 0;
    }
    const sun = this.textures.get(this.#sun(this.sunLayer));
    u.tSun.value = sun ?? this.blank; u.told.value = sun ? 1 : 0;
    this.pass.render(this.renderer, this.target);
    // the probes, on the CPU: a few thousand texels
    const [nx, ny, nz] = this.P.n, count = nx * ny * nz * 6;
    const out = new Float32Array(count * 3);
    this.P.layers.forEach((n, l) => {
      const w = this.weights[n];
      if (!w || w.every((v) => v === 0)) return;
      const base = l * count * 3;
      for (let i = 0; i < count; i++) for (let c = 0; c < 3; c++) out[i * 3 + c] += this.probeSrc[base + i * 3 + c] * w[c];
    });
    this.sum = out; this.levels = [];
    const H = THREE.DataUtils.toHalfFloat, one = H(1);
    for (let i = 0; i < count; i++) {
      this.probeData[i * 4] = H(out[i * 3]); this.probeData[i * 4 + 1] = H(out[i * 3 + 1]); this.probeData[i * 4 + 2] = H(out[i * 3 + 2]); this.probeData[i * 4 + 3] = one;
    }
    this.probeTex.needsUpdate = true;
  }

  #cell(i) {
    let s = 0;
    for (let f = 0; f < 6; f++) { const k = (i + f * this.P.n[0] * this.P.n[1] * this.P.n[2]) * 3; s += 0.2126 * this.sum[k] + 0.7152 * this.sum[k + 1] + 0.0722 * this.sum[k + 2]; }
    return s / 6;
  }

  /** The middle brightness of a layer of the grid, its rim left out. */
  #level(y) {
    const { n: [nx, , nz] } = this.P;
    if (this.levels[y] === undefined) {
      const all = [];
      for (let z = 1; z < nz - 1; z++) for (let x = 1; x < nx - 1; x++) all.push(this.#cell(x + nx * (y + this.P.n[1] * z)));
      this.levels[y] = all.sort((a, b) => a - b)[all.length >> 1];
    }
    return this.levels[y];
  }

  /** How bright it is at a point of the room, against the middle of all that is as high above the floor: 1 as bright. */
  standing(p) {
    if (!this.sum) return 1;
    const { n, lo, hi } = this.P;
    const g = [p.x, p.y, p.z].map((v, i) => Math.min(n[i] - 1, Math.max(0, (v - lo[i]) / (hi[i] - lo[i]) * (n[i] - 1)))), low = g.map(Math.floor);
    let here = 0, level = 0;
    for (let k = 0; k < 8; k++) {
      const d = [k & 1, k >> 1 & 1, k >> 2], [x, y, z] = d.map((v, i) => Math.min(n[i] - 1, low[i] + v));
      const w = d.reduce((m, v, i) => m * (v ? g[i] - low[i] : 1 - g[i] + low[i]), 1);
      here += w * this.#cell(x + n[0] * (y + n[1] * z)); level += w * this.#level(y);
    }
    return here / Math.max(level, 1e-6);
  }

  /** Composes the light again: what was drawn into the light map is lost with the graphics context. */
  restore() { this.uploads.restore().then(() => { if (this.started) this.dirty = true; }); }

  /** The gain of a layer now, as a colour (for lamps that glow with it). */
  gain(name) { return this.weights[name] ?? [0, 0, 0]; }
}
