// Shader pieces every studio material shares: the probe volume, the soft shadow of the character on
// what is around it, detail normals without tangents, and the room's own reflection.

/** Declares the shared uniforms (see lightrig.js `shared`) for a fragment or vertex shader. */
export const LIGHT_PARS = /* glsl */`
precision highp sampler3D;
uniform sampler3D tProbe;
uniform vec3 probeLo, probeHi, probeN;

vec3 probeTap(vec3 g, float face) {
  // z slices of six faces share one texture: stay half a slice inside this one's
  float z = clamp(g.z * probeN.z, 0.5, probeN.z - 0.5);
  return texture(tProbe, vec3(g.xy, (face * probeN.z + z) / (6.0 * probeN.z))).rgb;
}
vec3 probeCoord(vec3 p) {
  vec3 g = clamp((p - probeLo) / (probeHi - probeLo), 0.0, 1.0);
  return (g * (probeN - 1.0) + 0.5) / probeN;
}
void probeCube(vec3 p, out vec3 c[6]) {
  vec3 g = probeCoord(p);
  for (int i = 0; i < 6; i++) c[i] = probeTap(g, float(i));
}
vec3 cubeLight(vec3 c[6], vec3 n) {
  vec3 q = n * n;
  return q.x * (n.x > 0.0 ? c[0] : c[1]) + q.y * (n.y > 0.0 ? c[2] : c[3]) + q.z * (n.z > 0.0 ? c[4] : c[5]);
}
float lum(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
/** A little of the room's mean light from beside the viewer, so that a face turned from the lamps is still read. */
vec3 presence(vec3 c[6], vec3 n, vec3 v, float gain) {
  vec3 all = (c[0] + c[1] + c[2] + c[3] + c[4] + c[5]) / 6.0;
  float w = clamp(dot(n, normalize(v + vec3(0.0, 0.45, 0.0))) * 0.6 + 0.4, 0.0, 1.0);
  // the more, the darker the side that is looked at is than the room round it: a reflector held up to a face
  float want = clamp(1.7 - lum(cubeLight(c, v)) / max(lum(all), 1e-4), 0.35, 1.5);
  return all * w * w * gain * want;
}
/** Eyes take the light of a room for white: what is lit loses a share of the light's own colour. */
vec3 adapted(vec3 e, float share) { return mix(e, vec3(lum(e)) * vec3(1.06, 1.0, 0.93), share); }
/** What the probes smooth away: a round body has a lit side and a shaded one. 1 in the middle of the two. */
float modelled(vec3 dir, vec3 n, float much) {
  vec3 l = normalize(dir * 1.4 + vec3(0.0, 0.42, 0.0));
  return 1.0 + much * (smoothstep(-0.85, 0.95, dot(n, l)) * 1.5 - 0.92);
}
// what light from behind the thin ends of a pile let through: a lit rim where it is brighter there than on this side
vec3 through(vec3 c[6], vec3 n, vec3 V) {
  vec3 back = cubeLight(c, normalize(n - V));
  vec3 more = max(back - cubeLight(c, normalize(n + V)), 0.0);
  // light bounced to and fro between hairs loses its hue: lamplight on blue would come out green
  return back * 0.14 + mix(more, vec3(lum(more)), 0.8) * 0.7;
}
/** The way most light comes from, its length the share that is directed. */
vec3 cubeDir(vec3 c[6]) {
  vec3 d = vec3(lum(c[0]) - lum(c[1]), lum(c[2]) - lum(c[3]), lum(c[4]) - lum(c[5]));
  float s = lum(c[0] + c[1] + c[2] + c[3] + c[4] + c[5]);
  return d / max(s, 1e-5) * 1.6;
}
`;

/** Shade the character casts on its surroundings, from a few spheres that follow its body. */
export const OCCLUDER_PARS = /* glsl */`
#define OCC 14
uniform vec4 occ[OCC];                                              // a radius below 0: a hand
uniform vec4 occBound;
uniform vec3 sunDir;
/** x: ambient light left, y: directed light left, z: sunlight left. */
vec3 occlusion(vec3 p, vec3 n, vec3 dir, float directed) {
  vec3 b = p - occBound.xyz;
  if (occBound.w <= 0.0) return vec3(1.0);
  float b2 = dot(b, b), away = -dot(b, sunDir), r2 = occBound.w * occBound.w;
  // beyond arm's length only the long shadow of a low sun is left
  if (b2 > r2 * 9.0 && (away < 0.0 || b2 - away * away > r2 * 2.0)) return vec3(1.0);
  float amb = 1.0, dl = 1.0, sl = 1.0;
  vec3 d = normalize(dir + n * 0.35);
  for (int i = 0; i < OCC; i++) {
    vec4 s = occ[i];
    if (s.w == 0.0) continue;
    bool hand = s.w < 0.0; s.w = abs(s.w);
    vec3 v = s.xyz - p;
    float l2 = dot(v, v), l = sqrt(l2);
    float nl = dot(n, v) / max(l, 1e-4);
    float h2 = l2 / (s.w * s.w);
    float o = clamp(nl * 0.75 + 0.25, 0.0, 1.0) / max(h2, 1.0);
    amb *= 1.0 - 0.62 * min(o, 1.0);
    // where a foot meets the floor hardly any light gets in
    amb *= 1.0 - 0.55 * smoothstep(1.9, 0.95, l / s.w) * clamp(nl * 1.5, 0.0, 1.0);
    // a hand is laid on things that face any way: a dark line runs round it
    if (hand) amb *= 1.0 - 0.50 * smoothstep(1.50, 0.98, l / s.w);
    float t = dot(v, d);
    if (t > 0.0) {
      float r = sqrt(max(l2 - t * t, 0.0));
      float w = 0.10 + t * 0.42;
      dl *= 1.0 - (1.0 - smoothstep(s.w - w, s.w + w, r)) * min(1.0, s.w * s.w / (w * w + 1e-4) * 1.2) * smoothstep(0.0, s.w * 0.7, t);
    }
    float q = dot(v, sunDir);
    if (q > 0.0) {
      float r = sqrt(max(l2 - q * q, 0.0));
      float w = 0.012 + q * 0.035;
      sl *= 1.0 - (1.0 - smoothstep(s.w - w, s.w + w, r)) * smoothstep(0.0, s.w * 0.5, q);
    }
  }
  // several limbs side by side: light still comes round them
  return vec3(0.08 + 0.92 * amb, mix(1.0, 0.25 + 0.75 * dl, clamp(directed, 0.0, 1.0)), sl);
}
`;

export const NORMAL_PARS = /* glsl */`
/** A tangent frame from screen derivatives; v of glTF uvs runs down the picture. */
mat3 frameOf(vec3 n, vec3 p, vec2 uv) {
  vec3 q0 = dFdx(p), q1 = dFdy(p);
  vec2 s0 = dFdx(uv), s1 = dFdy(uv);
  vec3 a = cross(q1, n), b = cross(n, q0);
  vec3 T = a * s0.x + b * s1.x, B = a * s0.y + b * s1.y;
  float d = max(dot(T, T), dot(B, B));
  float k = d == 0.0 ? 0.0 : inversesqrt(d);
  return mat3(T * k, -B * k, n);
}
`;

/** The room seen from its middle, as a mirror for everything in it. */
export const ENV_PARS = /* glsl */`
uniform samplerCube tEnv;
uniform vec3 envPos, envLo, envHi;
uniform float envGain;
vec3 envAt(vec3 p, vec3 r, float rough) {
  // the walls of the room are the box the picture is wrapped on
  vec3 a = (envHi - p) / r, b = (envLo - p) / r;
  vec3 m = max(a, b);
  float t = min(min(m.x, m.y), m.z);
  vec3 d = t > 0.0 ? p + r * t - envPos : r;
  return textureLod(tEnv, d, rough * 6.0 * (1.7 - 0.7 * rough)).rgb * envGain;
}
vec3 envBrdf(vec3 f0, float rough, float nv) {
  // Karis, "Physically Based Shading on Mobile"
  vec4 r = rough * vec4(-1.0, -0.0275, -0.572, 0.022) + vec4(1.0, 0.0425, 1.04, -0.04);
  float a = min(r.x * r.x, exp2(-9.28 * nv)) * r.x + r.y;
  vec2 k = vec2(-1.04, 1.04) * a + r.zw;
  return f0 * k.x + k.y;
}
`;

export const HASH = /* glsl */`
float hash11(float p) { p = fract(p * 0.1031); p *= p + 33.33; p *= p + p; return fract(p); }
float hash21(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
vec2 hash22(vec2 p) { vec3 q = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973)); q += dot(q, q.yzx + 33.33); return fract((q.xx + q.yz) * q.zy); }
vec3 hash32(vec2 p) { vec3 q = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973)); q += dot(q, q.yxz + 33.33); return fract((q.xxy + q.yzz) * q.zyx); }
float vnoise(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash21(i), hash21(i + vec2(1, 0)), f.x), mix(hash21(i + vec2(0, 1)), hash21(i + vec2(1, 1)), f.x), f.y);
}
`;
