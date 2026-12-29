// Builds every material of a room from its materials.json: scanned or drawn textures tinted to a
// colour, lit by the light map (still things) or the probes (things that move).
import * as THREE from 'three';
import { ENV_PARS, HASH, LIGHT_PARS, NORMAL_PARS, OCCLUDER_PARS } from './glsl.js';
import { SOFT_PARS, TOUCH_PARS } from './contact.js';
import { loadTexture } from './lightrig.js';
import { BEND_STEPS } from './bend.js';

const lin = (hex) => { const c = new THREE.Color(hex); return new THREE.Vector3(c.r, c.g, c.b); };

/** A point carried by its limb's joint and the body's; see assets/studio/kit/figure.py. */
export const SKIN_PARS = /* glsl */`
#ifdef SKINNED
${TOUCH_PARS}
attribute vec4 _skin; uniform mat4 bones[1]; uniform vec4 limbTurn[BONES]; uniform vec3 limbFrom[BONES], limbTo[BONES], limbScale[BONES];
uniform vec2 armsUp, armAhead; varying float vAo; varying vec3 vObj;
#ifdef ELBOWS
uniform vec4 elbowAt[2], elbowTurn[2]; uniform vec3 elbowRun[2];
#endif
mat3 turned(vec4 q) {
  vec3 a = q.xyz * 2.0;
  float xx = q.x * a.x, yy = q.y * a.y, zz = q.z * a.z, xy = q.x * a.y, xz = q.x * a.z, yz = q.y * a.z, wx = q.w * a.x, wy = q.w * a.y, wz = q.w * a.z;
  return mat3(1.0 - yy - zz, xy + wz, xz - wy, xy - wz, 1.0 - xx - zz, yz + wx, xz + wy, yz - wx, 1.0 - xx - yy);
}
#ifdef BENDS
// bend.js makes the table and reads it the same way
uniform float bendOn, bendY[BONES]; uniform vec4 bendTurn[${BEND_STEPS}]; uniform vec3 bendAt[${BEND_STEPS}]; uniform vec2 bendSpan;
mat4 bent(float y) {
  float u = clamp((y - bendSpan.x) / bendSpan.y, 0.0, 1.0) * ${BEND_STEPS - 1}.0;
  int i = int(min(floor(u), ${BEND_STEPS - 2}.0)); float f = u - float(i);
  mat3 R = turned(normalize(mix(bendTurn[i], bendTurn[i + 1], f)));
  vec3 from = vec3(0.0, bendSpan.x + bendSpan.y * u / ${BEND_STEPS - 1}.0, 0.0);
  return mat4(vec4(R[0], 0.0), vec4(R[1], 0.0), vec4(R[2], 0.0), vec4(mix(bendAt[i], bendAt[i + 1], f) - R * from, 1.0));
}
#endif
// Half carried by a limb is turned half as far about its joint. The mean of two matrices would
// draw the shoulder together to a thread when the arm goes up.
mat4 skinMatrix() {
  float k = _skin.z / 255.0; int i = int(_skin.x + 0.5);
  if (k == 0.0 || i == 0) {
#ifdef BENDS
    if (bendOn > 0.5) return bones[0] * bent(position.y);
#endif
    return bones[0];
  }
  vec4 q = normalize(mix(vec4(0.0, 0.0, 0.0, 1.0), limbTurn[i], k));
  vec3 s = mix(vec3(1.0), limbScale[i], k);
  mat3 R = turned(q); R[0] *= s.x; R[1] *= s.y; R[2] *= s.z;
  vec3 t = mix(limbFrom[i], limbTo[i], k) - R * limbFrom[i];
#ifdef ELBOWS
  // a stuffed arm has no hinge: it curves over a stretch, along the parabola between the lines of its two halves
  if (i <= 2) {
    vec4 e = elbowAt[i - 1]; vec3 run = elbowRun[i - 1];
    float along = dot(position - e.xyz, run), u = clamp(along / (2.0 * e.w) + 0.5, 0.0, 1.0) * smoothstep(0.5, 1.0, k);
    if (u > 0.0) {
      mat3 B = turned(normalize(mix(vec4(0.0, 0.0, 0.0, 1.0), elbowTurn[i - 1], u)));
      vec3 on = run * clamp(along, -e.w, e.w);
      vec3 mid = e.xyz + e.w * (u * u * (turned(elbowTurn[i - 1]) * run) - (1.0 - u) * (1.0 - u) * run);
      t += R * (mid - B * (e.xyz + on)); R = R * B;
    }
  }
#endif
  mat4 limb = mat4(vec4(R[0], 0.0), vec4(R[1], 0.0), vec4(R[2], 0.0), vec4(t, 1.0));
#ifdef BENDS
  // a limb rides on the trunk at the height of its root, not of its own points, or the paw would be bent as the hip is
  if (bendOn > 0.5) return bones[0] * bent(mix(position.y, bendY[i], k)) * limb;
#endif
  return bones[0] * limb;
}
/** Where a point of the skin is on the screen. An arm laid over something it is too short to reach round is
    drawn as if it were nearer than that thing, by armAhead metres (left, right). */
vec4 onScreen(vec3 w) {
  vec4 p = projectionMatrix * viewMatrix * vec4(w, 1.0);
  int i = int(_skin.x + 0.5);
  float d = i == 1 ? armAhead.x : i == 2 ? armAhead.y : 0.0;
  if (d > 0.0) {
    vec4 q = projectionMatrix * viewMatrix * vec4(w + normalize(cameraPosition - w) * d * smoothstep(0.2, 0.7, _skin.z / 255.0), 1.0);
    p.z = q.z / q.w * p.w;
  }
  return p;
}
// the shade in the folds was baked with the arms down (w) and held out in front (y)
float skinShade() {
  float open = mix(_skin.w, _skin.y, mix(armsUp.y, armsUp.x, smoothstep(-0.06, 0.06, position.x))) / 255.0;
  return 0.18 + 0.82 * open;
}
#endif
`;

const VERTEX = /* glsl */`
${LIGHT_PARS}
varying vec3 vW, vN; varying vec2 vUv0; varying vec3 vC0, vC1, vC2, vC3, vC4, vC5;
#ifdef BAKED
attribute vec2 uv1; varying vec2 vLm;
#endif
#ifdef VCOLOR
attribute vec4 color; varying vec3 vCol;
#endif
uniform float uvScale;
#ifdef SHELL
uniform float shellLen; varying float vH;
#endif
#if defined(STROKE) || defined(FINE)
uniform vec2 framePx;
#endif
#ifdef FINE
varying float vFine;
#endif
${SKIN_PARS}
#ifdef SOFT
${SOFT_PARS}
varying vec4 vDent;
#endif
void main() {
#ifdef SKINNED
  mat4 M = skinMatrix();
  vAo = skinShade();
  vObj = position;
#else
  mat4 M = modelMatrix;
#endif
  vec4 w = M * vec4(position, 1.0);
  vec3 n = normalize(mat3(M) * normal);
#ifdef SKINNED
  vAo *= touchShade(touchGap(w.xyz));
#endif
#ifdef SOFT
  w.xyz = dented(w.xyz, n, vDent);
#endif
#ifdef SHELL
  // the outermost layer first: what it covers need not be shaded again
  vH = (float(SHELLS) - float(gl_InstanceID)) / float(SHELLS);
  w.xyz += (n * 0.86 + vec3(0.0, 0.14, 0.0)) * shellLen * vH;
#endif
  vW = w.xyz; vN = n; vUv0 = uv * uvScale;
#ifdef STROKE
  // a drawn line is never thinner than the eye can follow, however far off
  float px = 2.0 * -(viewMatrix * w).z / (projectionMatrix[1][1] * framePx.y);
  w.xyz += n * max(0.0, px * 1.15 - STROKE);
  vW = w.xyz;
#endif
#ifdef FINE
  // a wire thinner than a pixel would break into dots: it stays a pixel wide and grows fainter
  float px = 2.0 * -(viewMatrix * w).z / (projectionMatrix[1][1] * framePx.y);
  w.xyz += n * max(0.0, px * 0.5 - FINE);
  vFine = 2.0 * FINE / px; vW = w.xyz;
#endif
#ifdef BAKED
  vLm = uv1;
#endif
#ifdef VCOLOR
  vCol = color.rgb;
#endif
  vec3 c[6];
  // off the surface: the volume is coarser than a wall is thick
  probeCube(w.xyz + n * 0.14, c);
  vC0 = c[0]; vC1 = c[1]; vC2 = c[2]; vC3 = c[3]; vC4 = c[4]; vC5 = c[5];
#ifdef SKINNED
  gl_Position = onScreen(w.xyz);
#else
  gl_Position = projectionMatrix * viewMatrix * w;
#endif
}`;

const FRAGMENT = /* glsl */`
${LIGHT_PARS}
${OCCLUDER_PARS}
${NORMAL_PARS}
${ENV_PARS}
${HASH}
varying vec3 vW, vN; varying vec2 vUv0; varying vec3 vC0, vC1, vC2, vC3, vC4, vC5;
#ifdef BAKED
varying vec2 vLm; uniform sampler2D tLight;
#ifdef BARED
uniform float bare;
#endif
#endif
#ifdef VCOLOR
varying vec3 vCol;
#endif
#ifdef MAP
uniform sampler2D map; uniform vec3 mapGain;
#endif
#ifdef NMAP
uniform sampler2D nmap; uniform float nScale;
#endif
#ifdef FOIL
uniform sampler2D foil;
#endif
#ifdef SHELL
varying float vH; uniform float shellCells;
#endif
#ifdef SKINNED
varying float vAo; varying vec3 vObj; uniform float fill, adapt, lift;
#endif
#ifdef SOFT
varying vec4 vDent;
#endif
#ifdef FACE
uniform vec4 faceBox; uniform vec3 blushAt, blushColor, hood;
#endif
uniform vec3 color, glow, sunColor; uniform float rough, metal, spec, sheen, translucent, time;
#ifdef FINE
varying float vFine;
#endif
uniform float mistTop; uniform sampler2D tCloud; uniform vec2 framePx, cutSide;
#if defined(TURF) || defined(FACE)
float swell(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash21(i), hash21(i + vec2(1.0, 0.0)), f.x), mix(hash21(i + vec2(0.0, 1.0)), hash21(i + 1.0), f.x), f.y);
}
#endif
#ifdef TURF
uniform float snowLies;
float snowField(vec2 p) { return swell(p * 1.3 + 3.0) * 0.30 + swell(p * 4.6) * 0.42 + swell(p * 10.5 + 7.0) * 0.28; }
/** Clumps of snow caught on the tips of the blades. */
float snowDust(vec2 p) { return smoothstep(0.51, 0.62, snowField(p) * 0.62 + swell(p * 33.0 + 11.0) * 0.38 + (swell(p * 71.0) - 0.5) * 0.16) * snowLies; }
#endif

void main() {
  vec3 base = color;
  float a = 1.0;
#ifdef MAP
  vec4 tx = texture2D(map, vUv0);
  base = tx.rgb * mapGain;
  a = tx.a;
#endif
#ifdef FADE
  a = vCol.r;
#elif defined(VCOLOR)
  base *= vCol;
#endif
#ifdef CLIP
  // sharpen the edge to about one pixel, for the multisampled coverage mask
  a = clamp((a - 0.42) / max(fwidth(a), 0.02) + 0.5, 0.0, 1.0);
  if (a < 0.02) discard;
#endif
#ifdef FINE
  a = smoothstep(0.25, 0.95, vFine);
  if (a < 0.02) discard;
#endif
#ifdef SHELL
  // tufts: each cell of a jittered lattice is one loop of pile or blade of grass, thinning upwards
  vec2 g = vUv0 / uvScaleInv * shellCells;
  vec2 id = floor(g), f = fract(g);
  float best = 9.0; vec2 bid = id;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec2 o = vec2(x, y); vec2 h = hash22(id + o);
    vec2 d = o + 0.5 + (h - 0.5) * 0.75 - f;
    float hh = 0.55 + 0.45 * hash21(id + o + 7.7);
  #ifdef GRASS
    d += (hash22(id + o + 3.1) - 0.5) * vH * vH * 2.6;
  #else
    d += (hash22(id + o + 3.1) - 0.5) * vH * 1.1;
  #endif
    float q = dot(d, d) / (hh * hh);
    if (q < best) { best = q; bid = id + o; }
  }
  float tall = 0.45 + 0.55 * hash21(bid + 1.3);
  #ifdef TURF
  // it has not been mown: thick clumps and thin places
  vec2 lawn = vW.xz - normalize(vN).xz * vW.y * 1.2;
  float lush = swell(lawn * 2.7 + 1.0) * 0.6 + swell(lawn * 7.5 + 4.0) * 0.4;
  tall *= mix(0.42, 1.0, smoothstep(0.30, 0.66, lush));
  #endif
  float hh = vH / tall;
  #ifdef GRASS
  float w = 0.40 * (1.0 - hh);
  #else
  float w = 0.62 * sqrt(max(1.0 - hh * hh, 0.0));
  #endif
  float cover = clamp((w - sqrt(best)) / max(fwidth(sqrt(best)), 0.04) + 0.5, 0.0, 1.0);
  cover = floor(cover * 4.0 + 0.5) * 0.25;
  // before the light is worked out: most of a layer is gaps
  if (cover < 0.2) discard;
#endif
#ifdef FACE
  // where on the plate: 1 on the edge of the hood
  float fy = (vObj.y - faceBox.x) / faceBox.z, fx = vObj.x / (faceBox.y * (1.0 - faceBox.w * clamp(fy, -1.2, 1.2)));
  float fr = pow(pow(abs(fx), 2.7) + pow(abs(fy), 2.7), 1.0 / 2.7);
  vec2 bl = vec2(abs(vObj.x) - blushAt.x, vObj.y - blushAt.y) / blushAt.z;
  base = mix(base, base * blushColor, exp(-dot(bl, bl)));
  base = mix(base, base * vec3(0.88, 0.66, 0.57), smoothstep(0.86, 1.04, fr) * 0.55);
  // past the edge of the opening the plate is seen between the roots of the pile
  base = mix(base, hood, smoothstep(0.88, 0.925, fr));
  // pressed wool: cloudy where it is thick and thin, short fibres lying every way as long as they can be told apart
  vec2 wool = vObj.xy;
  float cloudy = swell(wool * 42.0 + 3.0) * 0.55 + swell(wool * 110.0) * 0.45 - 0.5;
  float hair = swell(mat2(0.80, 0.60, -0.60, 0.80) * wool * vec2(760.0, 190.0)) + swell(mat2(0.70, -0.71, 0.71, 0.70) * wool * vec2(690.0, 170.0) + 9.0) - 1.0;
  base *= vec3(1.0) + cloudy * vec3(0.09, 0.17, 0.20) + hair * vec3(0.16, 0.20, 0.22) * clamp(1.6 - length(fwidth(wool)) * 700.0, 0.0, 1.0);
#endif
  vec3 V = normalize(cameraPosition - vW);
  vec3 Ng = normalize(vN);
#ifdef FACE
  // the plate is all but flat, a face is not: it is lit as if it turned away towards its rim
  vec3 wx = dFdx(vW), wy = dFdy(vW); vec2 ax = dFdx(vec2(fx, fy)), ay = dFdy(vec2(fx, fy));
  float turn = sign(ax.x * ay.y - ax.y * ay.x);
  vec3 across = (wx * ay.y - wy * ax.y) * turn, along = (wy * ax.x - wx * ay.x) * turn;
  Ng = normalize(Ng + (across * fx / max(length(across), 1e-15) + along * fy / max(length(along), 1e-15)) * 0.75);
#endif
#ifdef TWOSIDED
  if (!gl_FrontFacing) Ng = -Ng;
#endif
  vec3 N = Ng;
  float rg = rough, ao = 1.0;
#ifdef NMAP
  vec3 nt = texture2D(nmap, vUv0).xyz;
  rg = clamp(rough * (0.55 + 0.75 * nt.z), 0.04, 1.0);
  vec2 nxy = (nt.xy * 2.0 - 1.0) * nScale;
  N = normalize(frameOf(Ng, vW, vUv0) * vec3(nxy, sqrt(max(1.0 - dot(nxy, nxy), 0.1))));
#endif
  float mt = metal;
#ifndef SHELL
  // a highlight narrower than a pixel is widened to it, or it breaks into dots (Tokuyoshi, Kaplanyan 2019)
  vec3 nx = dFdx(N), ny = dFdy(N);
  rg = sqrt(sqrt(rg * rg * rg * rg + min(0.5 * (dot(nx, nx) + dot(ny, ny)), 0.18)));
#endif
#ifdef FOIL
  float fo = texture2D(foil, vUv0).r;
  base = mix(base, vec3(0.80, 0.58, 0.26), fo); mt = fo * 0.8; rg = mix(rg, 0.35, fo);
#endif
  vec3 c[6]; c[0] = vC0; c[1] = vC1; c[2] = vC2; c[3] = vC3; c[4] = vC4; c[5] = vC5;
  vec3 dir = cubeDir(c);
  float directed = min(length(dir), 1.0);
  vec3 occl = occlusion(vW, Ng, dir / max(length(dir), 1e-4), directed);
  vec3 eg = cubeLight(c, Ng), en = cubeLight(c, N);
#ifdef SOFT
  // the light map knows the thing undented
  eg = cubeLight(c, normalize(Ng + vDent.xyz)); occl.x *= 1.0 - min(vDent.w * 6.0, 0.30);
#endif
#ifdef BAKED
  vec4 lm = texture2D(tLight, vLm);
  // the light map knows how much, the probes know from where: relief leans on both
  float rel = clamp(lum(en) / max(lum(eg), 1e-4), 0.35, 2.2);
  float sunRel = clamp(max(dot(N, sunDir), 0.0) / max(dot(Ng, sunDir), 0.12), 0.3, 1.8);
  vec3 E = lm.rgb * mix(rel, sunRel, lm.a) * occl.x * mix(occl.y, occl.z, lm.a);
  // a crevice the bake saw no light in is dark, not a hole
  E = max(E, en * 0.10 * occl.x);
  // what stood against a wall was baked black; it gets the light of the room once the wall gives way
  E = max(E, en * 0.7 * smoothstep(0.3, 0.8, max(cutSide.x * Ng.x, -cutSide.y * Ng.z)));
  #ifdef TWOSIDED
  // the light map holds the light of the front; the back of a leaf or a curtain has its own,
  // and so has a leaf that was baked touching a wall now gone
  E = max(E, en * 0.62 * occl.x * (gl_FrontFacing ? max(abs(cutSide.x), abs(cutSide.y)) : 1.0));
  #endif
  float so = clamp(lum(lm.rgb) / max(lum(eg), 1e-4), 0.0, 1.15);
  #ifdef BARED
  E = mix(E, en * occl.x * occl.y, bare); so = mix(so, 1.0, bare); lm.a *= 1.0 - bare;
  // what lay under another part of it was baked black, and is seen as soon as that part moves
  E = max(E, en * occl.x * occl.y * 0.6 * min(1.0, bare * 12.0));
  #endif
#else
  vec3 E = en * occl.x * occl.y;
  float so = 1.0;
#endif
#ifdef SNOW
  // light wanders about inside it: pale towards the moon, blue and never black away from it
  E *= mix(mix(vec3(0.66, 0.86, 1.36), vec3(2.70, 2.66, 2.62), smoothstep(-0.30, 0.95, dot(N, sunDir))), vec3(1.0), lm.a);
#endif
#ifdef SKINNED
  E = adapted(E + presence(c, N, V, fill), adapt) * lift * vAo; so *= vAo;
#endif
#ifdef FACE
  // light goes a little way into the soft plate and comes out warmer, and the hood keeps some off its edge
  vec3 all = (c[0] + c[1] + c[2] + c[3] + c[4] + c[5]) / 6.0 * lift;
  E = mix(E, all * vec3(1.08, 0.97, 0.90), 0.25) * 1.30 * (1.0 - vec3(0.34, 0.50, 0.56) * smoothstep(0.72, 1.05, fr)) * (1.0 - vec3(0.22, 0.32, 0.37) * smoothstep(0.40, 1.05, fy));
  float open = 1.0 - smoothstep(0.70, 0.94, fr); so *= open;
#endif
#ifdef SHELL
  a = cover;
  #ifdef TURF
  vec2 at = vW.xz - Ng.xz * vW.y * 1.2;      // down a bank as well as across the top
  #endif
  float tone = 0.72 + 0.56 * hash21(bid + 5.5);
  base *= tone;
  #ifdef TURF
  base *= mix(vec3(1.22, 1.06, 0.80), vec3(0.80, 0.98, 0.94), smoothstep(0.35, 0.62, lush));
  #endif
  #ifdef GRASS
  base = mix(base * 0.60, base * 1.25 + vec3(0.02, 0.03, 0.0) * hash21(bid + 9.0), vH);
  E *= 0.46 + 0.70 * vH;
  #ifdef TURF
  // grass under snow has lost its green
  base = mix(base, lum(base) * vec3(1.16, 1.22, 0.98) + vec3(0.012), 0.52 * snowLies);
  float dust = snowDust(at) * smoothstep(0.30, 0.70, vH + 0.20 * hash21(bid + 2.7));
  base = mix(base, vec3(0.80, 0.84, 0.90), dust); E *= 1.0 + 0.7 * dust * (1.0 - lm.a);
  #endif
  #else
  E *= mix(0.42, 1.12, vH * vH * 0.5 + vH * 0.5);
  #endif
  rg = 1.0;
#endif
  float nv = clamp(dot(N, V), 0.02, 1.0);
  vec3 f0 = mix(vec3(0.04 * spec), base, mt);
  vec3 col = base * (1.0 - mt) * E;
#ifdef TRANSLUCENT
  #ifdef BAKED
  col *= 1.0 + 0.8 * translucent;
  #ifdef MOST
  // a shade round its bulb: past what the film can hold it gives way slowly, its own colour stays
  col *= MOST / (MOST + lum(col));
  #endif
  #else
  col += base * translucent * cubeLight(c, -N) * 0.6;
  #endif
#endif
  vec3 R = reflect(-V, N);
  float hor = clamp(1.0 + dot(R, Ng), 0.0, 1.0);
  // cloth and plaster gather from half the room: a blurred picture of it still shows where the floor ends
  float broad = smoothstep(0.45, 0.85, rg);
  vec3 envc = (broad < 1.0 ? envAt(vW, R, rg) * (1.0 - broad) : vec3(0.0)) + cubeLight(c, R) * broad;
  envc *= envBrdf(f0, rg, nv) * so * hor * occl.x;
  // a glint is dimmed towards what the film holds, or the few samples that catch it stand out as dots
  envc /= 1.0 + 0.45 * lum(envc);
  col += envc;
#ifdef COAT
  // short of a full mirror at the very rim, where one pixel in two would catch it
  float fc = 0.04 + 0.56 * pow(1.0 - clamp(dot(Ng, V), 0.0, 1.0), 5.0);
  vec3 clear = envAt(vW, reflect(-V, Ng), 0.24);
  col = mix(col, clear / (1.0 + 0.45 * lum(clear)), fc * so);
#endif
#ifdef BAKED
  if (lm.a > 0.02) {
    vec3 H = normalize(V + sunDir);
    float nh = max(dot(N, H), 0.0), al = rg * rg, a2 = al * al;
    float dd = nh * nh * (a2 - 1.0) + 1.0;
    col += sunColor * f0 * min(a2 / (dd * dd), 60.0) * 0.25 * max(dot(N, sunDir), 0.0) * lm.a * occl.z;
  }
#endif
  // the down of cloth: it scatters light towards the eye where the surface turns away
#ifdef FACE
  float down = sheen * open;
#else
  float down = sheen;
#endif
  if (down > 0.0) col += mix(base, vec3(lum(base)) + 0.05, 0.35) * E * down * pow(1.0 - nv, 2.2) * 2.4;
  col += glow * base;
  // what hangs low goes into the cloud behind it
  float sunk = mistTop - vW.y;
  if (sunk > -0.4) {
    // cloud has no hard edge: it is let through where the surface turns away from the eye
    float thin = 1.0 - clamp(abs(dot(Ng, V)), 0.0, 1.0);
    float puff = sin(vW.x * 1.9 + time * 0.23) * 0.5 + sin(vW.z * 2.3 - time * 0.17 + vW.x) * 0.5 + sin((vW.x - vW.z) * 4.1 + time * 0.31) * 0.25;
    col = mix(col, texture2D(tCloud, gl_FragCoord.xy / framePx).rgb, smoothstep(0.0, 1.2, sunk + puff * 0.35 + 2.6 * thin * thin * smoothstep(0.0, 0.35, sunk)));
  }
  gl_FragColor = vec4(col, a);
}`;

const GLASS_FRAGMENT = /* glsl */`
${ENV_PARS}
varying vec3 vW, vN; varying vec2 vUv0;
uniform float time, wet, snow; uniform vec3 mist;
${HASH}
/** Rain on the pane: xy the slope of the water, z how much of it there is. Drops that sit, and drops that run and leave a trail. */
vec3 rainOn(vec2 p) {
  vec3 o = vec3(0.0);
  vec2 g = p * 46.0, i = floor(g), f = fract(g) - 0.5;
  vec3 h = hash32(i);
  float life = fract(h.z * 7.0 + time * 0.05);
  vec2 d = f - (h.xy - 0.5) * 0.6;
  float r = 0.10 + 0.20 * fract(h.x * 9.7), s = smoothstep(r, r * 0.45, length(d)) * smoothstep(1.0, 0.7, life) * step(0.45, h.y);
  o += vec3(d / r * s, s);
  for (int k = 0; k < 2; k++) {
    float n = 9.0 + 5.0 * float(k);
    vec2 q = vec2(p.x * n + 3.7 * float(k), p.y * 1.7);
    float c = floor(q.x), z = hash11(c + 17.0 * float(k));
    float fall = fract(q.y + time * (0.10 + 0.12 * z) + z * 5.0);
    float x = fract(q.x) - 0.5 - (z - 0.5) * 0.5 - 0.10 * sin(p.y * 24.0 + z * 9.0);
    vec2 e = vec2(x / n, (fall - 0.10) / 1.7) * 90.0;
    float head = smoothstep(1.0, 0.35, length(e * vec2(1.0, 0.75)));
    float trail = smoothstep(0.55, 0.0, abs(e.x)) * smoothstep(0.75, 0.10, fall) * step(0.10, fall) * 0.55;
    o += vec3(e * head + vec2(e.x * trail, 0.0), head + trail) * step(0.35, z);
  }
  return o;
}
void main() {
  vec3 V = normalize(cameraPosition - vW), N = normalize(vN);
  if (dot(N, V) < 0.0) N = -N;
  float f = 0.04 + 0.96 * pow(1.0 - clamp(dot(N, V), 0.0, 1.0), 5.0);
  // the mirror is a coarse picture: read soft, or a lamp in it is a block
  vec3 r = envAt(vW, reflect(-V, N), 0.30);
  if (wet > 0.01) {
    vec3 side = normalize(cross(vec3(0.0, 1.0, 0.0), N));
    vec3 w = rainOn(vec2(dot(vW, side), vW.y)) * wet;
    // a drop shows the scene upside down: sky below, ground above
    vec3 through = mist * (1.15 - 0.9 * clamp(w.y, -1.0, 1.0)) + envAt(vW, reflect(-V, normalize(N + side * w.x * 0.7 + vec3(0.0, w.y * 0.7, 0.0))), 0.05) * 0.35;
    float a = clamp(w.z, 0.0, 1.0) * 0.55;
    float fog = 0.16 * wet;
    float all = clamp(max(f, a) + fog, 0.0, 0.9);
    gl_FragColor = vec4((r * f + through * a + mist * fog) / max(f + a + fog, 1e-3), all);
    return;
  }
  // breath of the warm room in the corners of the panes
  vec2 q = abs(vUv0 - 0.5) * 2.0;
  float fog = smoothstep(0.55, 1.25, length(q * vec2(0.9, 1.0))) * (0.10 + 0.55 * snow);
  float a = clamp(f + fog, 0.0, 0.85);
  gl_FragColor = vec4((r * f + mist * fog) / max(a, 1e-3), a);
}`;

/** A solid ball of clear crystal: what is in it and behind it shows, the rim mirrors the room, and it may glow. */
const CRYSTAL_FRAGMENT = /* glsl */`
${ENV_PARS}
varying vec3 vW, vN; varying vec2 vUv0;
uniform vec3 color, glow;
void main() {
  vec3 V = normalize(cameraPosition - vW), N = normalize(vN);
  float nv = clamp(dot(N, V), 0.0, 1.0);
  float f = 0.04 + 0.96 * pow(1.0 - nv, 5.0);
  float rim = pow(1.0 - nv, 2.0);
  vec3 r = envAt(vW, reflect(-V, N), 0.04);
  // the light gathered on the far side, as a ball does
  vec3 through = envAt(vW, normalize(vec3(-N.x, -N.y, N.z)), 0.35) * pow(max(dot(N, normalize(vec3(0.25, -0.8, 0.45))), 0.0), 6.0);
  float a = clamp(0.07 + f + 0.42 * rim, 0.0, 0.9);
  vec3 c = r * (f * 1.6 + 0.04) + through * color * 0.5 + color * rim * envAt(vW, N, 0.7) * 0.6 + glow * (0.16 + 0.9 * rim + 0.55 * pow(nv, 4.0));
  gl_FragColor = vec4(c / a, a);
}`;

const SCREEN_FRAGMENT = /* glsl */`
${ENV_PARS}
varying vec3 vW, vN; varying vec2 vUv0;
uniform float time, power; uniform sampler2D screenTex;
void main() {
  vec3 V = normalize(cameraPosition - vW), N = normalize(vN);
  float f = 0.04 + 0.96 * pow(1.0 - clamp(dot(N, V), 0.0, 1.0), 5.0);
  vec3 c = texture2D(screenTex, vUv0).rgb * power;
  gl_FragColor = vec4(c + vec3(0.004, 0.005, 0.007) + envAt(vW, reflect(-V, N), 0.12) * f, 1.0);
}`;

const SHELL_KINDS = {
  grass: { layers: 14, length: 0.052, cells: 95, defines: { GRASS: 1, TURF: 1 } },
  shag: { layers: 12, length: 0.026, cells: 82, defines: {} },
  plush: { layers: 10, length: 0.011, cells: 230, defines: {} },
};

export class MaterialLibrary {
  /**
   * @param {object} spec  materials.json
   * @param {object} shared  uniforms common to all (light, probes, occluders, environment, sun)
   * @param {{base: string, sets: object, max: number, aniso: number, put?: (t: THREE.Texture) => Promise<void>}} tex  the texture library; put hands a picture to the GPU as it comes in, or the first frame has all of them to wait for
   */
  constructor(spec, shared, tex) {
    this.spec = spec;
    this.shared = shared;
    this.tex = tex;
    this.made = new Map();
    this.textures = new Map();
    this.waits = [];
    this.glows = [];
  }

  #map(file, opts) {
    if (!this.textures.has(file)) {
      const slot = { value: null };
      this.textures.set(file, slot);
      // scripts/half_textures.py made the small copy
      const small = this.tex.small && this.tex.sets[file.slice(0, file.lastIndexOf('_'))]?.half;
      this.waits.push(loadTexture(new URL(`${small ? 'half/' : ''}${file}.webp`, this.tex.base).href, { max: this.tex.max, aniso: this.tex.aniso, ...opts }).then((t) => { slot.value = t; return this.tex.put?.(t); }));
    }
    return this.textures.get(file);
  }

  /** All textures asked for so far are on. */
  async loaded() { await Promise.all(this.waits); }

  /** The material `name`; baked: the mesh has a chart in the light map. */
  get(name, baked = true) {
    const key = `${name}|${baked}`;
    if (this.made.has(key)) return this.made.get(key);
    const s = this.spec[name];
    if (!s) throw new Error(`material "${name}" is not in materials.json`);
    const m = s.glass ? this.#glass() : s.crystal ? this.#crystal(s) : s.screen ? this.#screen() : s.spot ? this.#spot() : this.surface(s, baked);
    m.name = name;
    this.made.set(key, m);
    return m;
  }

  /** The baked material `name` with a way out of its baked light: at `bare` 1 the probes light it. */
  bared(name, bare, shaded = false) {
    const key = `${name}|bared|${shaded}`;
    if (!this.made.has(key)) {
      const m = this.surface({ ...this.spec[name], vertexColor: shaded || this.spec[name].vertexColor }, true, { defines: { BARED: 1 }, uniforms: { bare } });
      m.name = name;
      this.made.set(key, m);
    }
    return this.made.get(key);
  }

  /** A surface from a spec of materials.json's kind; also for props made in code. */
  surface(s, baked, extra = {}) {
    const set = s.map ? this.tex.sets[s.map] : null;
    if (s.map && !set) throw new Error(`texture set "${s.map}" is not in textures.json`);
    const size = s.uvTexture ? 1 : s.size ?? set?.size ?? 1;
    const col = lin(s.color);
    const u = {
      ...this.shared,
      color: { value: col }, uvScale: { value: 1 / size }, rough: { value: s.rough ?? 0.8 }, metal: { value: s.metal ?? 0 }, spec: { value: s.spec ?? 0.8 },
      sheen: { value: s.sheen ?? 0 }, translucent: { value: s.translucent ?? 0 }, glow: { value: new THREE.Vector3() },
    };
    const d = { ...(baked ? { BAKED: 1 } : {}), ...(s.vertexColor ? { VCOLOR: 1 } : {}), ...(s.fade ? { FADE: 1 } : {}), ...(s.twoSided ? { TWOSIDED: 1 } : {}),
      ...(s.translucent ? { TRANSLUCENT: 1 } : {}), ...(s.snow ? { SNOW: 1 } : {}), ...(s.soft && baked ? { SOFT: 1 } : {}), ...(s.alpha === 'clip' ? { CLIP: 1 } : {}), ...(s.coat ? { COAT: 1 } : {}), ...(s.stroke ? { STROKE: s.stroke.toFixed(4) } : {}), ...(s.fine ? { FINE: s.fine.toFixed(4) } : {}), ...(s.most ? { MOST: s.most.toFixed(4) } : {}) };
    if (set) {
      d.MAP = 1;
      u.map = this.#map(`${s.map}_d`, { srgb: true });
      u.mapGain = { value: s.raw ? new THREE.Vector3(1, 1, 1) : new THREE.Vector3(col.x / set.mean[0], col.y / set.mean[1], col.z / set.mean[2]) };
      if (set.normal && s.normal !== 0) { d.NMAP = 1; u.nmap = this.#map(`${s.map}_n`, {}); u.nScale = { value: s.normal ?? 1 }; }
      if (s.foil) { d.FOIL = 1; u.foil = this.#map('books_foil', {}); }
    }
    Object.assign(u, extra.uniforms ?? {}); Object.assign(d, extra.defines ?? {});
    const m = new THREE.ShaderMaterial({ vertexShader: VERTEX, fragmentShader: FRAGMENT, uniforms: u, defines: d, side: s.twoSided ? THREE.DoubleSide : THREE.FrontSide });
    if (s.alpha === 'clip') m.alphaToCoverage = true;
    // blended, not a share of the samples: on a line one pixel wide that would be dashes
    if (s.fine) m.transparent = true;
    // a copy of what it lies on, clear towards its rim (the vertex colour): the ground under a thing that is not always there
    if (s.fade) Object.assign(m, { transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 });
    if (s.glow) this.glows.push({ layer: s.glow, uniform: u.glow, color: lin(s.glowColor), gain: s.glowGain });
    return m;
  }

  /** A surface showing one picture of its own (a print, a dial); set `uniforms.map.value` to change it. */
  picture(texture = null, s = {}) {
    return this.surface({ color: '#ffffff', rough: 0.45, ...s }, false, { defines: { MAP: 1 }, uniforms: { map: { value: texture }, mapGain: { value: new THREE.Vector3(1, 1, 1) } } });
  }

  /** The pile or turf standing on a mesh whose material says `shell`; draws `layers` copies of it. */
  shell(name, scale = 1) {
    const s = this.spec[name], k = SHELL_KINDS[s.shell];
    if (!k) throw new Error(`material "${name}": shell "${s.shell}" is not one of ${Object.keys(SHELL_KINDS).join(', ')}`);
    const layers = Math.max(5, Math.round(k.layers * scale));
    const set = this.tex.sets[s.map];
    const size = s.size ?? set.size;
    const m = this.surface({ ...s, normal: 0 }, true, {
      defines: { SHELL: 1, SHELLS: layers, uvScaleInv: `float(${(1 / size).toFixed(6)})`, ...k.defines },
      uniforms: { shellLen: { value: s.shellLength ?? k.length }, shellCells: { value: k.cells } },
    });
    m.alphaToCoverage = true;
    m.name = `${name}_Shell`;
    return { material: m, layers };
  }

  #glass() {
    this.glassUniforms = { ...this.shared, uvScale: { value: 1 }, wet: { value: 0 }, snow: { value: 0 }, mist: { value: new THREE.Vector3(0.2, 0.24, 0.3) } };
    return new THREE.ShaderMaterial({ vertexShader: VERTEX, fragmentShader: GLASS_FRAGMENT, uniforms: this.glassUniforms, transparent: true, depthWrite: false, side: THREE.DoubleSide });
  }

  #crystal(s) {
    const u = { ...this.shared, uvScale: { value: 1 }, color: { value: lin(s.color) }, glow: { value: new THREE.Vector3() } };
    if (s.glow) this.glows.push({ layer: s.glow, uniform: u.glow, color: lin(s.glowColor), gain: s.glowGain });
    return new THREE.ShaderMaterial({ vertexShader: VERTEX, fragmentShader: CRYSTAL_FRAGMENT, uniforms: u, transparent: true, depthWrite: false });
  }

  #screen() {
    this.screenUniforms = { ...this.shared, uvScale: { value: 1 }, power: { value: 0 }, screenTex: { value: null } };
    return new THREE.ShaderMaterial({ vertexShader: VERTEX, fragmentShader: SCREEN_FRAGMENT, uniforms: this.screenUniforms });
  }

  /** The window an eye reflects: soft-edged, as bright as the light that falls on it, gone from an eye seen from its side. */
  #spot() {
    return new THREE.ShaderMaterial({
      vertexShader: VERTEX, uniforms: { ...this.shared, uvScale: { value: 1 } }, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2,
      fragmentShader: `varying vec2 vUv0; varying vec3 vW, vN, vC0, vC1, vC2, vC3, vC4, vC5; void main() { vec3 e = max(max(max(vC0, vC1), max(vC2, vC3)), max(vC4, vC5)); gl_FragColor = vec4(e * 0.9 + 0.12, 0.65 * (1.0 - smoothstep(0.1, 1.0, vUv0.x)) * smoothstep(0.12, 0.40, dot(normalize(vN), normalize(cameraPosition - vW)))); }`,
    });
  }

  /** Lamps, bulbs and shades glow by gainOf(their `glow` group), a number. */
  setGlow(gainOf) {
    for (const g of this.glows) g.uniform.value.copy(g.color).multiplyScalar(gainOf(g.layer) * g.gain);
  }
}
