// What lies around the island: the sky and the sea of cloud, and what falls from it.
import * as THREE from 'three';
import { HASH } from './glsl.js';
import { Pass } from './lightrig.js';

const NOISE = 96;

// a tiling block of cloud: r the billows, g the fine breaks that eat into them
const NOISE_FRAGMENT = /* glsl */`
varying vec2 vUv; uniform float slice;
vec3 h3(vec3 p) { p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.xxy + p.yxx) * p.zyx); }
float worley(vec3 p, float per) {
  p *= per; vec3 i = floor(p), f = fract(p); float d = 1.0;
  for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) for (int z = -1; z <= 1; z++) {
    vec3 o = vec3(x, y, z), r = o + h3(mod(i + o, per) + per) - f; d = min(d, dot(r, r));
  }
  return 1.0 - sqrt(d);
}
float perlin(vec3 p, float per) {
  p *= per; vec3 i = floor(p), f = fract(p), u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  float s = 0.0;
  for (int k = 0; k < 8; k++) {
    vec3 o = vec3(k & 1, (k >> 1) & 1, (k >> 2) & 1), w = mix(1.0 - u, u, o);
    s += w.x * w.y * w.z * dot(h3(mod(i + o, per) + per * 3.0) * 2.0 - 1.0, f - o);
  }
  return s;
}
void main() {
  vec3 p = vec3(vUv, slice);
  float pn = 0.0, a = 0.6, q = 4.0;
  for (int i = 0; i < 4; i++) { pn += perlin(p, q) * a; a *= 0.5; q *= 2.0; }
  float w = worley(p, 4.0) * 0.625 + worley(p, 8.0) * 0.25 + worley(p, 16.0) * 0.125;
  // both have their mean at 0.5 and fill the range
  float base = clamp(0.5 + pn * 1.1 + (w - 0.4785) * 1.6, 0.0, 1.0);
  float fine = worley(p, 8.0) * 0.6 + worley(p, 16.0) * 0.4;
  gl_FragColor = vec4(base, fine, 0.0, 1.0);
}`;

const COLOURS = /* glsl */`
uniform vec3 zenith, horizon, abyss, cloudLit, cloudShade, sunGlow, sunDirS; uniform float time, cover, stars, starFloor, relief; uniform vec2 ramp, ahead;
${HASH}
vec3 clearSky(vec3 d) {
  vec3 c = d.y > 0.0 ? mix(horizon, zenith, pow(d.y, 0.45)) : mix(horizon, abyss, pow(-d.y, 0.40));
  float s = max(dot(d, sunDirS), 0.0);
  c += sunGlow * (pow(s, 6.0) * 0.25 + pow(s, 60.0) * 0.6 + pow(s, 900.0) * 6.0);
  if (stars > 0.0 && d.y > starFloor - 0.05) {
    vec2 q = vec2(atan(d.z, d.x) * 90.0, d.y * 95.0), i = floor(q); vec3 r = hash32(i);
    float k = smoothstep(0.10, 0.0, length(fract(q) - 0.2 - r.xy * 0.6)) * step(0.90, r.z);
    c += k * stars * (0.6 + 0.4 * sin(time * (0.6 + r.x) + r.y * 40.0)) * smoothstep(starFloor - 0.05, starFloor + 0.2, d.y);
  }
  return c;
}`;

// The sea of cloud, marched at a fraction of the picture's size. Each frame works out one pixel in
// four, all of them side by side in a picture of their own: scattered among pixels with nothing to
// do they cost the GPU nearly as much as the whole.
const MARCH_FRAGMENT = /* glsl */`
precision highp sampler3D;
uniform sampler3D noise; uniform mat4 toWorld; uniform vec3 eye; uniform vec2 size, turn; uniform float frame, topY, billow, banks, thin; uniform vec2 wind, streak; uniform vec3 cloudSun, origin;
${COLOURS}
float density(vec3 p, bool fine) {
  float dist = length(p.xz);
  // the bank lies low by the island and piles up towards the distance
  float top = topY + 5.5 * smoothstep(14.0, 70.0, dist), low = topY - 9.0;
  float h = (p.y - low) / (top - low);
  if (h < 0.0 || h > 1.0) return 0.0;
  // a thin layer is drawn out into streaks
  vec2 g = p.xz - streak * dot(p.xz, streak) * (1.0 - mix(0.30, 0.90, relief));
  vec3 q = vec3(dot(g, wind), p.y * 1.5, dot(g, vec2(-wind.y, wind.x))) + time * vec3(0.14, 0.02, 0.03) + origin;
  float b = texture(noise, q / billow).r;
  // a few great banks with clear air between them
  float bank = texture(noise, vec3(q.x, 7.0, q.z) / (billow * 2.4)).r;
  float shape = smoothstep(0.0, 0.22, h) * smoothstep(1.0, 0.45, h);
  float flat_ = 1.0 - smoothstep(0.1, 0.6, relief);
  float d = (b - 0.5) * (0.50 + 0.50 * flat_) + (bank - 0.5) * banks * (1.0 - 0.25 * flat_) + 0.55 - (0.98 - cover * 0.62) - thin * smoothstep(12.0, 45.0, dist) - (1.0 - shape) * mix(0.55, 0.62, relief);
  // heads the size of a room, before the breaks that eat into them
  float heaped = smoothstep(0.5, 0.85, relief);
  if (heaped > 0.0 && d > -0.3) d += (texture(noise, q / (billow * 1.6)).g - 0.62) * 0.55 * heaped;
  if (d <= 0.0) return 0.0;
  if (fine) {
    d -= (1.0 - texture(noise, q / (billow * 0.25) + vec3(0.0, time * 0.004, 0.0)).g) * mix(mix(0.16, 0.30, relief), 0.32, heaped);
    if (d > 0.0 && d < 0.4) d -= (1.0 - texture(noise, q / (billow * 0.085) - vec3(0.0, time * 0.006, 0.0)).g) * mix(0.20 * relief, 0.16, heaped);
  }
  // crisp where the sun catches the heads, thinning out below: no base ends in a line
  return clamp(d * mix(mix(1.7, 5.0, relief), mix(1.4, 8.0, smoothstep(0.35, 0.85, h)), heaped), 0.0, 1.0) * mix(1.0, smoothstep(0.02, 0.6, h), heaped);
}
vec4 march(vec3 o, vec3 d, float jitter) {
  vec3 sky = clearSky(d);
  float ceil_ = topY + 5.5, floor_ = topY - 9.0;
  float t0 = (ceil_ - o.y) / d.y, t1 = (floor_ - o.y) / d.y;
  if (abs(d.y) < 1e-4) { t0 = 0.0; t1 = 110.0; }
  if (t0 > t1) { float s = t0; t0 = t1; t1 = s; }
  t0 = max(t0, 0.0); t1 = min(t1, 110.0);
  if (t1 <= t0) return vec4(sky, 60.0);
  float T = 1.0, heaped = smoothstep(0.5, 0.85, relief), thick = mix(0.62, 1.9, heaped); vec3 acc = vec3(0.0); float reach = 0.0;
  // long strides through clear air, short ones from where a cloud begins
  float stride = (t1 - t0) / 34.0, near = smoothstep(0.10, 0.40, relief), small = stride / mix(1.0, 4.0, near), t = t0 + stride * jitter, sunlit = 0.0, open = 1.0; int clear = 99, deep = 0;
  for (int i = 0; i < 60; i++) {
    if (t > t1) break;
    vec3 p = o + d * t;
    if (clear > 3 && near > 0.0) {
      if (density(p, true) <= 0.0) { t += stride; continue; }
      t = max(t0, t - stride + small * (0.5 + jitter)); clear = 0; deep = 0; continue;
    }
    float n = density(p, true);
    if (n > 0.002) {
      clear = 0;
      float up = clamp((p.y - topY + 7.0) / 9.0, 0.0, 1.0), lit = 0.0;
      if (heaped < 1.0) {
        float s = density(p + cloudSun * billow * 0.045, false) * 0.65 + density(p + cloudSun * billow * 0.12, false) * 0.5 + density(p + cloudSun * billow * 0.26, false) * 0.55 * relief;
        lit = exp(-s * mix(1.8, 2.6, relief)) * (1.0 - 0.40 * exp(-n * 7.0)) * mix(1.35, 3.0, relief) * (1.0 - heaped);
      }
      // the light changes slower than the depth: one step in three works it out
      if (heaped > 0.0 && deep++ % 3 == 0) {
        float s = density(p + cloudSun * billow * 0.035, true) * 0.6 + density(p + cloudSun * billow * 0.10, false) * 1.0 + density(p + cloudSun * billow * 0.24, false) * 1.3 + density(p + cloudSun * billow * 0.55, false) * 1.6;
        // the more often light has been scattered the weaker it is and the further it gets (Wrenninge),
        // so that a cloud turns into its shade and does not break off at it
        sunlit = (exp(-s * 2.4) * 0.60 + exp(-s * 0.90) * 0.28 + exp(-s * 0.22) * 0.12) * 2.5 * heaped;
        // how much of the sky the cloud above leaves open
        float o = density(p + vec3(0.0, billow * 0.10, 0.0), false);
        open = 0.32 + 0.68 * exp(-o * 2.1);
      }
      lit += sunlit;
      vec3 c = cloudShade * mix(0.35 + 0.75 * up, mix(0.22 + 0.62 * up, (0.4 + 0.8 * up) * open, heaped), relief) + cloudLit * lit * (0.55 + 0.45 * up);
      c *= mix(ramp.x, ramp.y, smoothstep(-7.0, 17.0, dot(p.xz, ahead)));
      // what is far takes the colour of the air between
      c = mix(clearSky(vec3(d.x, d.y * 0.4, d.z)), c, exp(-t * mix(0.014, 0.012, relief)));
      // seen edge-on the bank would end in a ruled line
      float a = (1.0 - exp(-n * small * thick)) * (1.0 - smoothstep(-0.05, 0.035, d.y));
      acc += T * a * c; reach += T * a * t; T *= 1.0 - a;
      if (T < mix(0.02, 0.08, heaped)) break;
    } else clear++;
    t += small;
  }
  return vec4(acc + sky * T, T < 0.98 ? reach / (1.0 - T) : 60.0);
}
void main() {
  vec2 px = floor(gl_FragCoord.xy) * 2.0 + turn;
  vec4 w = toWorld * vec4((px + 0.5) / size * 2.0 - 1.0, 1.0, 1.0);
  // interleaved gradient noise (Jimenez): neighbours start at evenly spread depths, so that the
  // small blur the picture is read with already hides most of the grain after a cut
  float ign = fract(52.9829189 * fract(dot(px + 5.588238 * mod(frame, 61.0), vec2(0.06711056, 0.00583715))));
  gl_FragColor = march(eye, normalize(w.xyz / w.w - eye), ign);
}`;

// puts the new quarter among what the frames before have left, moved along with camera and wind
const GATHER_FRAGMENT = /* glsl */`
uniform sampler2D before, quarter; uniform mat4 toWorld, wasProjection; uniform vec3 eye, drift; uniform vec2 size, turn; uniform float fresh;
// Catmull-Rom in nine reads: what is carried on from frame to frame must not soften on the way
vec4 carried(vec2 uv) {
  vec2 px = uv * size, c = floor(px - 0.5) + 0.5, f = px - c;
  vec2 w0 = f * (-0.5 + f * (1.0 - 0.5 * f)), w1 = 1.0 + f * f * (-2.5 + 1.5 * f), w2 = f * (0.5 + f * (2.0 - 1.5 * f)), w3 = f * f * (-0.5 + 0.5 * f), w12 = w1 + w2;
  vec2 p0 = (c - 1.0) / size, p3 = (c + 2.0) / size, p12 = (c + w2 / w12) / size;
  vec4 r = (texture2D(before, vec2(p0.x, p0.y)) * w0.x + texture2D(before, vec2(p12.x, p0.y)) * w12.x + texture2D(before, vec2(p3.x, p0.y)) * w3.x) * w0.y
    + (texture2D(before, vec2(p0.x, p12.y)) * w0.x + texture2D(before, vec2(p12.x, p12.y)) * w12.x + texture2D(before, vec2(p3.x, p12.y)) * w3.x) * w12.y
    + (texture2D(before, vec2(p0.x, p3.y)) * w0.x + texture2D(before, vec2(p12.x, p3.y)) * w12.x + texture2D(before, vec2(p3.x, p3.y)) * w3.x) * w3.y;
  // the sharp kernel overshoots at an edge, more with every frame it is carried
  ivec2 at = ivec2(c - 0.5), end = ivec2(size) - 1;
  vec4 a = texelFetch(before, clamp(at, ivec2(0), end), 0), b = texelFetch(before, clamp(at + ivec2(1, 0), ivec2(0), end), 0), g = texelFetch(before, clamp(at + ivec2(0, 1), ivec2(0), end), 0), h = texelFetch(before, clamp(at + 1, ivec2(0), end), 0);
  return clamp(r, min(min(a, b), min(g, h)), max(max(a, b), max(g, h)));
}
void main() {
  ivec2 px = ivec2(gl_FragCoord.xy); bool mine = px - px / 2 * 2 == ivec2(turn);
  vec4 now = mine ? texelFetch(quarter, px / 2, 0) : texture2D(quarter, (gl_FragCoord.xy - turn + 0.5) / size);
  if (fresh > 1.5) { gl_FragColor = now; return; }
  vec4 w = toWorld * vec4(gl_FragCoord.xy / size * 2.0 - 1.0, 1.0, 1.0);
  // the picture carries along how far off its cloud is
  float far = clamp(texelFetch(before, px, 0).a, 4.0, 110.0);
  vec4 q = wasProjection * vec4(eye + normalize(w.xyz / w.w - eye) * far + drift, 1.0);
  vec2 uv = q.xy / q.w * 0.5 + 0.5;
  bool lost = q.w <= 0.0 || any(lessThan(uv, vec2(0.0))) || any(greaterThan(uv, vec2(1.0)));
  if (lost || (mine && fresh > 0.5)) { gl_FragColor = now; return; }
  vec4 was = carried(uv);
  // where a turn of the view uncovers what a cloud hid, the cloud's colour is no news of what is there now
  float slid = smoothstep(0.5, 3.0, length(uv * size - gl_FragCoord.xy));
  if (slid > 0.0) {
    ivec2 end = ivec2(size) / 2 - 1; vec4 lo = now, hi = now;
    for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec4 n = texelFetch(quarter, clamp(px / 2 + ivec2(x, y), ivec2(0), end), 0); lo = min(lo, n); hi = max(hi, n); }
    was = mix(was, clamp(was, lo, hi), slid);
  }
  gl_FragColor = mine ? mix(was, now, 0.30) : was;
}`;
const TURNS = [[0, 0], [1, 1], [1, 0], [0, 1]];

/** The sky and its clouds: `object` stands behind the scene, `render` works the clouds out before it; while the camera
 *  stands still only in one frame of `every`, for they drift slower than a pixel a frame. */
export function makeSky(renderer, { share = 0.34, every = 1, topY = -3.2, billow = 34, banks = 1.6, thin = 0.16, windDeg = 0, streakDeg = 0 } = {}) {
  const block = new THREE.WebGL3DRenderTarget(NOISE, NOISE, NOISE, { depthBuffer: false });
  Object.assign(block.texture, { format: THREE.RGBAFormat, type: THREE.UnsignedByteType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, wrapR: THREE.RepeatWrapping });
  const maker = new Pass(NOISE_FRAGMENT, { slice: { value: 0 } });
  const makeNoise = () => { for (let i = 0; i < NOISE; i++) { maker.material.uniforms.slice.value = (i + 0.5) / NOISE; maker.render(renderer, block, i); } };
  makeNoise();

  const u = {
    zenith: { value: new THREE.Color() }, horizon: { value: new THREE.Color() }, abyss: { value: new THREE.Color() }, cloudLit: { value: new THREE.Color() }, cloudShade: { value: new THREE.Color() },
    sunGlow: { value: new THREE.Color() }, sunDirS: { value: new THREE.Vector3(0, 1, 0) }, time: { value: 0 }, cover: { value: 0.5 }, stars: { value: 0 }, starFloor: { value: 0 }, relief: { value: 0 }, ramp: { value: new THREE.Vector2(1, 1) }, ahead: { value: new THREE.Vector2(0, -1) },
  };
  const cloth = () => new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
  const pair = [cloth(), cloth()], quarter = cloth();
  const where = { toWorld: { value: new THREE.Matrix4() }, eye: { value: new THREE.Vector3() }, size: { value: new THREE.Vector2() }, turn: { value: new THREE.Vector2() } };
  const march = new Pass(MARCH_FRAGMENT, {
    ...u, ...where, noise: { value: block.texture }, frame: { value: 0 }, topY: { value: topY }, billow: { value: billow }, banks: { value: banks }, thin: { value: thin }, wind: { value: new THREE.Vector2(Math.cos(windDeg * Math.PI / 180), Math.sin(windDeg * Math.PI / 180)) }, streak: { value: new THREE.Vector2(Math.cos(streakDeg * Math.PI / 180), Math.sin(streakDeg * Math.PI / 180)) }, origin: { value: new THREE.Vector3() }, cloudSun: { value: new THREE.Vector3(0, 1, 0) },
  });
  const gather = new Pass(GATHER_FRAGMENT, { ...where, before: { value: null }, quarter: { value: quarter.texture }, wasProjection: { value: new THREE.Matrix4() }, drift: { value: new THREE.Vector3() }, fresh: { value: 2 } });
  const m = new THREE.Mesh(new THREE.SphereGeometry(60, 32, 16), new THREE.ShaderMaterial({
    uniforms: { ...u, picture: { value: null }, whole: { value: 0 } }, side: THREE.BackSide, depthWrite: false,
    vertexShader: 'varying vec3 vD; varying vec4 vP; void main() { vD = position; vP = projectionMatrix * mat4(mat3(viewMatrix)) * vec4(position, 1.0); gl_Position = vP.xyww; }',
    // the mirror of the room sees the plain sky; the picture itself the clouds
    fragmentShader: `varying vec3 vD; varying vec4 vP; uniform sampler2D picture; uniform float whole; ${COLOURS}
      vec4 seen(vec2 uv) {
        vec2 e = 1.0 / vec2(textureSize(picture, 0)); vec4 c = texture2D(picture, uv) * 0.25;
        for (int i = 0; i < 4; i++) {
          vec2 o = vec2(i & 1, i >> 1) * 2.0 - 1.0;
          c += texture2D(picture, uv + o * e * 0.75) * 0.125 + texture2D(picture, uv + (i < 2 ? vec2(o.x, 0.0) : vec2(0.0, o.x)) * e * 1.6) * 0.0625;
        }
        return vec4(c.rgb, 1.0);
      }
      void main() { gl_FragColor = whole > 0.5 ? seen(vP.xy / vP.w * 0.5 + 0.5) : vec4(mix(clearSky(normalize(vD)), mix(cloudShade, cloudLit, 0.4), cover * smoothstep(0.1, -0.5, normalize(vD).y)), 1.0); }`,
  }));
  m.name = 'Sky'; m.frustumCulled = false; m.renderOrder = -10;
  const size = new THREE.Vector2(), look = new THREE.Vector3(), vp = new THREE.Matrix4(), was = new THREE.Matrix4();
  let n = 0, stale = 4, then = 0, idle = 0;
  const still = () => vp.elements.every((v, i) => Math.abs(v - was.elements[i]) < 1e-4);
  return {
    object: m, uniforms: u, noise: block.texture,
    prepare: () => Promise.all([march.prepare(renderer, quarter), gather.prepare(renderer, pair[0])]),
    /** The colours have changed: work the whole picture out again for some frames. */
    renew() { stale = 4; },
    /** Draws again what was lost with the graphics context. */
    restore() { makeNoise(); stale = 4; },
    /** Where in the endless sea the island lies, so that it is not the same cloud every time. */
    moor(x, z) { march.material.uniforms.origin.value.set(x, 0, z); },
    picture: () => m.material.uniforms.picture.value,
    mirror(on) { m.material.uniforms.whole.value = on || !m.material.uniforms.picture.value ? 0 : 1; },
    render(camera) {
      renderer.getDrawingBufferSize(size).multiplyScalar(share / 2).ceil();
      if (quarter.width !== size.x || quarter.height !== size.y) { quarter.setSize(size.x, size.y); pair.forEach((t) => t.setSize(size.x * 2, size.y * 2)); stale = 4; }
      vp.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
      if (stale === 0 && still() && ++idle < every) return;
      idle = 0;
      const v = march.material.uniforms, g = gather.material.uniforms;
      where.toWorld.value.copy(vp).invert(); where.eye.value.setFromMatrixPosition(camera.matrixWorld); where.size.value.copy(size).multiplyScalar(2); where.turn.value.fromArray(TURNS[n & 3]);
      // a sun overhead lights every billow alike and flattens the sea
      v.cloudSun.value.copy(u.sunDirS.value); v.cloudSun.value.y = Math.min(v.cloudSun.value.y, 0.32); v.cloudSun.value.normalize();
      camera.getWorldDirection(look); u.ahead.value.set(look.x, look.z).normalize();
      v.frame.value = n % 1024;
      march.render(renderer, quarter);
      const past = u.time.value - then, w = v.wind.value, along = past * 0.14, across = past * 0.03; then = u.time.value;
      g.drift.value.set(w.x * along - w.y * across, past * 0.02 / 1.5, w.y * along + w.x * across);
      const e = v.streak.value, longer = (g.drift.value.x * e.x + g.drift.value.z * e.y) * (1 / THREE.MathUtils.lerp(0.30, 0.90, u.relief.value) - 1);
      g.drift.value.x += e.x * longer; g.drift.value.z += e.y * longer;
      g.wasProjection.value.copy(was); g.fresh.value = stale > 3 ? 2 : stale > 0 ? 1 : 0;
      const to = pair[n & 1];
      g.before.value = pair[(n + 1) & 1].texture;
      gather.render(renderer, to);
      m.material.uniforms.picture.value = to.texture; m.material.uniforms.whole.value = 1;
      was.copy(vp); n++; stale = Math.max(0, stale - 1);
    },
  };
}

const FALL_VERTEX = /* glsl */`
attribute vec3 seed;
uniform float time, amount, speed, sway, scale, size, focus, vary; uniform vec3 lo, span, roomLo, roomHi; uniform vec2 near;
varying float vA, vBlur, vSoft;
void main() {
  vec3 p = position * span;
  float s = 0.65 + 0.7 * seed.x;
  p.y -= time * speed * s;
  p.x += sin(time * (0.35 + seed.y * 0.5) + seed.z * 40.0) * sway + time * 0.10;
  p.z += cos(time * (0.30 + seed.x * 0.5) + seed.y * 31.0) * sway;
  p = lo + mod(p, span);
  // none falls through the open room or crosses the view into it
  vec3 a = step(roomLo, p) * step(p, roomHi);
  bool shown = seed.y < amount && a.x * a.y * a.z < 0.5;
  vec3 way = p - cameraPosition, t0 = (roomLo - cameraPosition) / way, t1 = (roomHi - cameraPosition) / way;
  float into = max(max(min(t0.x, t1.x), min(t0.y, t1.y)), min(t0.z, t1.z)), out_ = min(min(max(t0.x, t1.x), max(t0.y, t1.y)), max(t0.z, t1.z));
  float before = into < out_ && into > 1.0 ? smoothstep(0.0, 1.2, (out_ - into) * length(way)) : 0.0;
  vec4 mv = viewMatrix * vec4(p, 1.0);
  float depth = -mv.z;
  vBlur = clamp(abs(depth - focus) / focus * 0.9 - 0.08, 0.0, 0.8);
  float grow = 1.0 + 0.8 * vBlur;
  gl_Position = shown && depth > 0.8 ? projectionMatrix * mv : vec4(2.0, 2.0, 2.0, 1.0);
  // many small, a few large and loose
  gl_PointSize = size * mix(1.0, 0.55 + 1.25 * seed.z * seed.z * seed.z, vary) * grow * scale / depth;
  vSoft = fract(seed.z * 7.3 + seed.x);
  // close to someone, nothing drifts between
  float close = clamp((9.0 - focus) / 4.0, 0.0, 1.0);
  vA = (1.0 - before) * (1.0 - smoothstep(max(12.0, focus * 1.15), max(21.0, focus * 1.9), depth)) * smoothstep(mix(near.x, focus * 0.7, close), mix(near.y, focus * 1.1, close), depth) / (0.55 + 0.45 * grow * grow);
}`;

export function makeFall(count, area, room) {
  let s = 7919;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  const pos = new Float32Array(count * 3), seed = new Float32Array(count * 3);
  for (let i = 0; i < count * 3; i++) { pos[i] = rnd(); seed[i] = rnd(); }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('seed', new THREE.BufferAttribute(seed, 3));
  const make = (o) => {
    const u = {
      time: { value: 0 }, amount: { value: 0 }, speed: { value: o.speed }, sway: { value: o.sway }, scale: { value: 1 }, size: { value: o.size }, vary: { value: o.vary }, focus: { value: 10 }, near: { value: new THREE.Vector2(...o.near) },
      lo: { value: new THREE.Vector3(...area.lo) }, span: { value: new THREE.Vector3(...area.hi).sub(new THREE.Vector3(...area.lo)) },
      roomLo: { value: room.min.clone() }, roomHi: { value: room.max.clone() }, tint: { value: new THREE.Color(1, 1, 1) },
    };
    const m = new THREE.Points(geo, new THREE.ShaderMaterial({ uniforms: u, vertexShader: FALL_VERTEX, fragmentShader: o.fragment, transparent: true, depthWrite: false }));
    m.frustumCulled = false; m.visible = false; m.renderOrder = 5; m.name = o.name;
    return m;
  };
  const snow = make({
    name: 'Snowfall', speed: 0.42, sway: 0.16, size: 0.046, vary: 1, near: [3.6, 7.2],
    fragment: `uniform vec3 tint; varying float vA, vBlur, vSoft;
      void main() { float d = length(gl_PointCoord - 0.5) * 2.0; float a = mix(1.0 - smoothstep(0.35 * vSoft - 0.15, 1.0, d), exp(-d * d * 2.5) * (1.0 - smoothstep(0.7, 1.0, d)), min(1.0, vBlur * 2.2)); if (a < 0.01) discard; gl_FragColor = vec4(tint, a * vA * mix(0.70, 0.98, vSoft)); }`,
  });
  const rain = make({
    name: 'Rainfall', speed: 6.5, sway: 0.0, size: 0.34, vary: 0.35, near: [4.0, 8.5],
    fragment: `uniform vec3 tint; varying float vA, vBlur;
      void main() { vec2 q = gl_PointCoord - 0.5; float a = (1.0 - smoothstep(0.004, 0.016, abs(q.x + q.y * 0.05))) * smoothstep(-0.5, 0.1, q.y) * (1.0 - smoothstep(0.3, 0.5, q.y)); if (a < 0.01) discard; gl_FragColor = vec4(tint, a * vA * 0.42); }`,
  });
  const size = new THREE.Vector2();
  return {
    snow, rain, objects: [snow, rain],
    update(time, camera, renderer, shares, focus) {
      renderer.getDrawingBufferSize(size);
      const scale = size.y / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2));
      for (const [m, k] of [[snow, shares.snow], [rain, shares.rain]]) {
        m.visible = k > 0.01;
        const u = m.material.uniforms;
        u.time.value = time; u.amount.value = Math.min(1, 0.25 + 0.75 * k) * (k > 0.01 ? 1 : 0); u.scale.value = scale; u.focus.value = focus;
      }
    },
  };
}
