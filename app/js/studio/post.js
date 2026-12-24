// The camera: draws the scene in linear light at several samples a pixel, spreads the glare of what
// is brighter than the film holds, and develops it to the screen.
import * as THREE from 'three';
import { Pass, prepare } from './lightrig.js';
import { HASH } from './glsl.js';
import { makeFocus, SPREAD } from './focus.js';

const LEVELS = 5;

const DOWN = /* glsl */`
varying vec2 vUv; uniform sampler2D t; uniform vec2 px; uniform float first, knee;
vec3 s(vec2 o) {
  vec3 c = texture2D(t, vUv + o * px).rgb; if (any(isnan(c)) || any(isinf(c))) c = vec3(0.0);
  if (first < 0.5) return c;
  // only lamps and the sun on a pane glare: a pale face in the light would lay a veil over its own eyes
  float m = max(c.r, max(c.g, c.b));
  return min(c, 60.0) / (1.0 + m * 0.035) * mix(0.02, 1.0, smoothstep(knee * 3.0, knee * 9.0, m));
}
void main() {
  // 13 taps in overlapping boxes, so that a small bright bulb does not flicker as the camera moves
  vec3 a = s(vec2(-1, -1)) + s(vec2(1, -1)) + s(vec2(-1, 1)) + s(vec2(1, 1));
  vec3 b = s(vec2(-2, -2)) + s(vec2(2, -2)) + s(vec2(-2, 2)) + s(vec2(2, 2));
  vec3 c = s(vec2(0, -2)) + s(vec2(-2, 0)) + s(vec2(2, 0)) + s(vec2(0, 2));
  gl_FragColor = vec4(a * 0.125 + b * 0.03125 + c * 0.0625 + s(vec2(0)) * 0.125, 1.0);
}`;

const UP = /* glsl */`
varying vec2 vUv; uniform sampler2D t, base; uniform vec2 px; uniform float k;
void main() {
  vec3 c = texture2D(t, vUv).rgb * 4.0;
  c += (texture2D(t, vUv + px * vec2(1, 0)).rgb + texture2D(t, vUv - px * vec2(1, 0)).rgb + texture2D(t, vUv + px * vec2(0, 1)).rgb + texture2D(t, vUv - px * vec2(0, 1)).rgb) * 2.0;
  c += texture2D(t, vUv + px).rgb + texture2D(t, vUv - px).rgb + texture2D(t, vUv + px * vec2(1, -1)).rgb + texture2D(t, vUv + px * vec2(-1, 1)).rgb;
  gl_FragColor = vec4(texture2D(base, vUv).rgb + c / 16.0 * k, 1.0);
}`;

const FILM = /* glsl */`
varying vec2 vUv; uniform sampler2D tScene, tBloom; uniform float exposure, bloom, vignette, grain, time, contrast, saturation; uniform vec3 balance, lift; uniform vec2 size; uniform float crisp; uniform sampler2D tSoft;
${HASH}
${SPREAD}
// AgX (Troy Sobotka), the polynomial fit by Benjamin Wrensch: bright colours pale towards white
// as film does, instead of clipping to a primary
vec3 agx(vec3 v) {
  const mat3 inM = mat3(0.842479062253094, 0.0423282422610123, 0.0423756549057051, 0.0784335999999992, 0.878468636469772, 0.0784336, 0.0792237451477643, 0.0791661274605434, 0.879142973793104);
  v = clamp((log2(max(inM * v, 1e-10)) + 12.47393) / (4.026069 + 12.47393), 0.0, 1.0);
  vec3 x2 = v * v, x4 = x2 * x2;
  return 15.5 * x4 * x2 - 40.14 * x4 * v + 31.96 * x4 - 6.868 * x2 * v + 0.4298 * x2 + 0.1191 * v - 0.00232;
}
vec3 agxOut(vec3 v) {
  const mat3 outM = mat3(1.19687900512017, -0.0528968517574562, -0.0529716355144438, -0.0980208811401368, 1.15190312990417, -0.0980434501171241, -0.0990297440797205, -0.0989611768448433, 1.15107367264116);
  return outM * v;
}
void main() {
  vec3 c = texture2D(tScene, vUv).rgb;
  if (crisp > 0.0) {
    // the browser enlarges this picture to the screen: edges get back what that takes, never past their neighbours
    vec2 e = 1.0 / size;
    vec3 n = texture2D(tScene, vUv + vec2(0.0, e.y)).rgb, s = texture2D(tScene, vUv - vec2(0.0, e.y)).rgb, w = texture2D(tScene, vUv - vec2(e.x, 0.0)).rgb, o = texture2D(tScene, vUv + vec2(e.x, 0.0)).rgb;
    c = clamp(c + (c * 4.0 - n - s - w - o) * crisp, min(c, min(min(n, s), min(w, o))), max(c, max(max(n, s), max(w, o))));
  }
  if (spread.x > 0.0) {
    // a pixel at a hair's tip is part wall and has one depth: it goes by how many of its neighbours are behind the focus
    ivec2 p = ivec2(gl_FragCoord.xy), end = ivec2(size) - 1; float far = 0.0;
    for (int i = 0; i < 9; i++) { ivec2 o = ivec2(i % 3, i / 3) - 1; far += smoothstep(0.4, 2.0, spreadAt(clamp(p + o * (o.x * o.y == 0 ? 2 : 1), ivec2(0), end))); }
    c = mix(c, texture2D(tSoft, vUv).rgb, smoothstep(0.12, 0.70, far / 9.0));
  }
  c = mix(c, texture2D(tBloom, vUv).rgb, bloom) * exposure * balance;
  vec2 q = (vUv - 0.5) * vec2(min(size.x / size.y, 1.4), 1.0);
  c *= 1.0 - vignette * smoothstep(0.10, 0.75, dot(q, q));
  c = agx(c);
  c = pow(max(c, 0.0), vec3(contrast));
  float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
  c = max(l + (c - l) * saturation, 0.0) + lift * (1.0 - l);
  // the curve ends short of white; paper does not
  c = clamp(agxOut(c) * (1.0 + 0.075 * smoothstep(0.66, 0.93, l)), 0.0, 1.0);
  c += (hash21(gl_FragCoord.xy + fract(time) * 173.0) + hash21(gl_FragCoord.yx + 41.0 + fract(time) * 97.0) - 1.0) * grain * (0.35 + 0.65 * (1.0 - l));
  gl_FragColor = vec4(c, 1.0);
}`;

export function makeStudioPost(renderer, { samples = 4 } = {}) {
  const hdr = (o = {}) => new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, ...o });
  const main = hdr({ depthBuffer: true, samples });
  const focus = makeFocus(renderer, main, hdr);
  let open = 0, triangles = 0;
  const down = Array.from({ length: LEVELS }, () => hdr()), up = Array.from({ length: LEVELS - 1 }, () => hdr());
  const pDown = new Pass(DOWN, { t: { value: null }, px: { value: new THREE.Vector2() }, first: { value: 0 }, knee: { value: 1 } });
  const pUp = new Pass(UP, { t: { value: null }, base: { value: null }, px: { value: new THREE.Vector2() }, k: { value: 0.9 } });
  const u = {
    tScene: { value: main.texture }, tBloom: { value: up[0].texture }, exposure: { value: 1 }, bloom: { value: 0.1 }, vignette: { value: 0.4 }, grain: { value: 0.012 },
    time: { value: 0 }, contrast: { value: 1.0 }, saturation: { value: 1.0 }, balance: { value: new THREE.Vector3(1, 1, 1) }, lift: { value: new THREE.Vector3() }, size: { value: new THREE.Vector2(1, 1) }, crisp: { value: 0 }, tSoft: { value: focus.picture }, ...focus.uniforms,
  };
  const film = new Pass(FILM, u);
  const size = new THREE.Vector2();

  function fit() {
    renderer.getDrawingBufferSize(size);
    if (main.width === size.x && main.height === size.y) return;
    main.setSize(size.x, size.y);
    let w = size.x, h = size.y;
    for (let i = 0; i < LEVELS; i++) {
      w = Math.max(2, Math.round(w / 2)); h = Math.max(2, Math.round(h / 2));
      down[i].setSize(w, h); if (i < LEVELS - 1) up[i].setSize(w, h);
    }
    u.size.value.copy(size);
  }

  return {
    enabled: true,
    /** Leaves out what is done to the finished picture, for measuring. */
    plain: false,
    /** Samples a pixel; null: as made. */
    setSamples(n) { main.samples = n ?? samples; main.dispose(); },
    uniforms: u,
    resize: fit,
    /** How many triangles the last picture of the scene took. */
    drawn: () => triangles,
    /** Has the programs of the scene and of the film made; resolves when a picture can be drawn without a wait. */
    prepare: (scene, camera, lights) => Promise.all([prepare(renderer, scene, camera, main, lights), focus.prepare(), pDown.prepare(renderer, down[0]), pUp.prepare(renderer, up[0]), film.prepare(renderer, null)]),
    render(scene, camera, { dt = 0, focusDist = 1, closeDist = 3.4, closeUp = false } = {}) {
      fit();
      u.crisp.value = 0.16 * Math.min(1, Math.max(0, window.devicePixelRatio / renderer.getPixelRatio() - 1) / 0.5);
      renderer.setRenderTarget(main);
      renderer.clear();
      renderer.render(scene, camera);
      triangles = renderer.info.render.triangles;
      open = Math.min(1, Math.max(0, open + (closeUp ? dt : -dt) / 0.6));
      // drawn back by hand, the view is a wide one again
      focus.render(camera, focusDist, open * open * (3 - 2 * open) * (1 - THREE.MathUtils.smoothstep(focusDist, closeDist * 1.5, closeDist * 2.3)));
      let src = main;
      for (let i = 0; i < LEVELS && !this.plain; i++) {
        const m = pDown.material.uniforms;
        m.t.value = src.texture; m.px.value.set(1 / src.width, 1 / src.height); m.first.value = i ? 0 : 1; m.knee.value = 1 / u.exposure.value;
        pDown.render(renderer, down[i]);
        src = down[i];
      }
      for (let i = LEVELS - 2; i >= 0 && !this.plain; i--) {
        const m = pUp.material.uniforms;
        m.t.value = src.texture; m.base.value = down[i].texture; m.px.value.set(1 / src.width, 1 / src.height);
        pUp.render(renderer, up[i]);
        src = up[i];
      }
      // the sums of the levels above, back to the brightness of one picture
      u.time.value += dt;
      film.render(renderer, null);
    },
    info: () => ({ calls: renderer.info.render.calls, triangles: renderer.info.render.triangles, width: size.x, height: size.y }),
  };
}
