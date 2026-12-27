// The pile lags behind what the body does and swings past before it rests: a spring at the end of each
// limb and at the head and the foot of the trunk. The shader takes from them what a spot on the skin moves by.
import * as THREE from 'three';

const GAIN = 1.1, FASTEST = 1.5;                                    // lean per m/s, and the speed it grows to
const PULL = 130, HOLD = 8;                                          // of the spring: about 1.8 swings a second, gone after two or three
const STEP = 1 / 120, JUMP = 0.5;                                    // s; m in one frame that is no movement but a new place

export const SWAY_PARS = /* glsl */`
uniform vec4 sway[BONES + 1]; uniform vec2 swaySpan;
vec3 left(vec3 p) {
  vec3 d = mix(sway[0].xyz, sway[BONES].xyz, smoothstep(swaySpan.x, swaySpan.y, p.y));
  int i = int(_skin.x + 0.5);
  if (i == 0) return d;
  return mix(d, sway[i].xyz, _skin.z / 255.0 * clamp(distance(p, limbFrom[i]) / sway[i].w, 0.0, 1.0));
}
/** How far the pile leans at a spot, n its normal in the world, for having been left behind: hardly into the skin, where it would look shorn, and never quite flat. */
vec3 swayed(vec3 p, vec3 n) {
  vec3 d = left(p);
  d -= n * min(dot(d, n), 0.0) * 0.8;
  return d / sqrt(1.0 + dot(d, d) * 0.3);
}`;

/** The spot of the skin farthest out on each limb, and how high the trunk reaches. */
function ends(meshes, from) {
  const far = from.map((o) => ({ at: o.clone(), d: 0 })), p = new THREE.Vector3();
  let lo = Infinity, hi = -Infinity;
  for (const { geometry: { attributes: { position, _skin } } } of meshes) {
    for (let i = 0; i < position.count; i++) {
      const limb = Math.round(_skin.getX(i));
      p.fromBufferAttribute(position, i);
      if (limb === 0 || _skin.getZ(i) < 1) { lo = Math.min(lo, p.y); hi = Math.max(hi, p.y); continue; }
      const d = p.distanceTo(from[limb]);
      if (_skin.getZ(i) > 200 && d > far[limb].d) far[limb] = { at: p.clone(), d };
    }
  }
  return { far, lo, hi };
}

/**
 * @param {THREE.Mesh[]} meshes  the skins with fur
 * @param {THREE.Vector3[]} from  where each limb begins, 0 is the trunk
 * @param {(limb: number, p: THREE.Vector3) => THREE.Vector3} carry  takes a spot of the skin at rest (in place) to where it is in the world now
 * @returns {{uniforms: object, tick(dt: number): void}}
 */
export function makeSway(meshes, from, carry) {
  const { far, lo, hi } = ends(meshes, from);
  const spots = [{ limb: 0, at: new THREE.Vector3(0, lo, 0) }, ...far.slice(1).map((f, i) => ({ limb: i + 1, at: f.at })), { limb: 0, at: new THREE.Vector3(0, hi, 0) }];
  const springs = spots.map((s) => ({ ...s, was: new THREE.Vector3(), lean: new THREE.Vector3(), rate: new THREE.Vector3() }));
  const uniforms = { sway: { value: spots.map((s, i) => new THREE.Vector4(0, 0, 0, Math.max(far[i]?.d ?? 0, 1e-3))) }, swaySpan: { value: new THREE.Vector2(lo, hi) } };
  const now = spots.map(() => new THREE.Vector3()), want = new THREE.Vector3(), push = new THREE.Vector3();
  let placed = false;
  return {
    uniforms,
    tick(dt) {
      if (dt <= 0) return;
      springs.forEach((s, i) => carry(s.limb, now[i].copy(s.at)));
      const there = placed && springs.every((s, i) => s.was.distanceTo(now[i]) < JUMP);
      placed = true;
      const steps = Math.ceil(dt / STEP), h = dt / steps;
      springs.forEach((s, i) => {
        want.set(0, 0, 0);
        if (there) want.copy(now[i]).sub(s.was).divideScalar(dt).clampLength(0, FASTEST).multiplyScalar(-GAIN);
        s.was.copy(now[i]);
        for (let k = 0; k < steps; k++) {
          s.rate.addScaledVector(push.copy(want).sub(s.lean), PULL * h).multiplyScalar(Math.exp(-HOLD * h));
          s.lean.addScaledVector(s.rate, h);
        }
        const { x, y, z } = s.lean;
        uniforms.sway.value[i].set(x, y, z, uniforms.sway.value[i].w);
      });
    },
  };
}
