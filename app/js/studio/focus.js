// A lens held close: what lies behind the character goes soft, the character and all before it stay sharp.
import * as THREE from 'three';
import { Pass } from './lightrig.js';

/** How far a point of the picture is spread (pixels of the whole picture), from its depth. */
export const SPREAD = /* glsl */`
uniform sampler2D tDepth; uniform vec4 lens; uniform vec2 spread;
float spreadAt(ivec2 p) {
  float z = texelFetch(tDepth, p, 0).r, d = lens.x * lens.y / (lens.y - z * (lens.y - lens.x));
  return min(spread.x * max(0.0, 1.0 - lens.z / d), spread.y);
}`;

// half the size; each pixel counts by how far it is out of focus, so that no fur is smeared into the wall behind it
const TAKE = /* glsl */`
uniform sampler2D t;
${SPREAD}
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy) * 2, end = textureSize(t, 0) - 1; vec4 s = vec4(0.0); float w = 0.0;
  for (int i = 0; i < 4; i++) {
    ivec2 q = min(p + ivec2(i & 1, i >> 1), end); float r = spreadAt(q), k = min(r, 1.0) + 1e-4;
    s += vec4(min(texelFetch(t, q, 0).rgb, 12.0) * k, r); w += k;
  }
  gl_FragColor = vec4(s.rgb / w, s.a * 0.125);
}`;

const DISC = /* glsl */`
varying vec2 vUv; uniform sampler2D t; uniform vec2 px;
void main() {
  vec4 c = texture2D(t, vUv); vec3 s = c.rgb * (min(c.a, 1.0) + 1e-3); float w = min(c.a, 1.0) + 1e-3;
  // a sunflower's rings; a sharp neighbour lends nothing, a soft one as far as it is spread
  for (int i = 0; i < 28 && c.a > 0.3; i++) {
    float r = sqrt((float(i) + 0.5) / 28.0) * c.a, a = float(i) * 2.39996;
    vec4 n = texture2D(t, vUv + vec2(cos(a), sin(a)) * r * px); float k = clamp(n.a - r + 1.0, 0.0, 1.0) * min(n.a, 1.0);
    s += n.rgb * k; w += k;
  }
  gl_FragColor = vec4(s / w, 1.0);
}`;

/** `on` 0 to 1 opens the lens; `picture` holds what is behind the focus, `uniforms` what the film needs to lay it in. */
export function makeFocus(renderer, main, hdr) {
  main.depthTexture = new THREE.DepthTexture(4, 4, THREE.UnsignedIntType);
  const taken = hdr(), soft = hdr();
  const uniforms = { tDepth: { value: main.depthTexture }, lens: { value: new THREE.Vector4(0.1, 100, 1, 0) }, spread: { value: new THREE.Vector2() } };
  const take = new Pass(TAKE, { t: { value: main.texture }, ...uniforms }), disc = new Pass(DISC, { t: { value: taken.texture }, px: { value: new THREE.Vector2() } });
  return {
    uniforms, picture: soft.texture,
    prepare: () => Promise.all([take.prepare(renderer, taken), disc.prepare(renderer, soft)]),
    render(camera, distance, on) {
      const { width, height } = main, w = Math.ceil(width / 2), h = Math.ceil(height / 2);
      // a body's depth behind the point looked at is in focus too
      uniforms.lens.value.set(camera.near, camera.far, distance + 0.22, 0);
      uniforms.spread.value.set(0.016, 0.0072).multiplyScalar(height * on);
      if (on <= 0) return;
      if (taken.width !== w || taken.height !== h) { taken.setSize(w, h); soft.setSize(w, h); disc.material.uniforms.px.value.set(1 / w, 1 / h); }
      take.render(renderer, taken); disc.render(renderer, soft);
    },
  };
}
