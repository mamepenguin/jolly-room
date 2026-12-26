// A trunk that bends: where each height of the body goes, as one table that the skin's shader (BENDS in
// materials.js) and the parts drawn on their own both read.
import * as THREE from 'three';

export const BEND_STEPS = 17;
// pieces of the curve walked between two rows of the table
const FINE = 8;
const AXES = ['pitch', 'roll', 'yaw'];

/**
 * @param spec  rig.bends of the character pack: { <zone>: { from, to, ... }, arms }
 * @returns {{ top: number, arms: number, uniforms: object, set(angles): void, frame(y: number, out: THREE.Matrix4): THREE.Matrix4, straighten(p: THREE.Vector3): THREE.Vector3 }}
 *   top: the height above which the body is carried whole; set takes { <zone>: { pitch, roll, yaw } } (rad);
 *   frame is where the rest height y, and what hangs on the body there, now goes; straighten takes a point
 *   in or by the bent body (in place) to where it is on the body at rest
 */
export function makeBends(spec) {
  const zones = Object.entries(spec).filter(([name]) => name !== 'arms');
  const lo = Math.min(...zones.map(([, z]) => z.from)), top = Math.max(...zones.map(([, z]) => z.to)), span = top - lo;
  const rows = Array.from({ length: BEND_STEPS }, (_, i) => lo + span * i / (BEND_STEPS - 1));
  const uniforms = {
    bendOn: { value: 0 },
    bendTurn: { value: rows.map(() => new THREE.Quaternion()) },
    bendAt: { value: rows.map((y) => new THREE.Vector3(0, y, 0)) },
    bendSpan: { value: new THREE.Vector2(lo, span) },
  };
  const euler = new THREE.Euler(), q = new THREE.Quaternion(), up = new THREE.Vector3(), at = new THREE.Vector3(), from = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1), back = new THREE.Matrix4(), rest = new THREE.Vector3();

  function turnAt(y, angles, out) {
    euler.set(0, 0, 0, 'YXZ');
    for (const [name, z] of zones) {
      const k = THREE.MathUtils.smoothstep(y, z.from, z.to);
      euler.x += k * angles[name].pitch; euler.y += k * angles[name].yaw; euler.z += k * angles[name].roll;
    }
    return out.setFromEuler(euler);
  }

  function frame(y, out) {
    if (!uniforms.bendOn.value) return out.identity();
    const u = THREE.MathUtils.clamp((y - lo) / span, 0, 1) * (BEND_STEPS - 1), i = Math.min(Math.floor(u), BEND_STEPS - 2), f = u - i;
    const a = uniforms.bendTurn.value[i], b = uniforms.bendTurn.value[i + 1];
    // the shader's mix and normalize, so that a part and the skin under it are turned alike
    q.set(a.x + (b.x - a.x) * f, a.y + (b.y - a.y) * f, a.z + (b.z - a.z) * f, a.w + (b.w - a.w) * f).normalize();
    at.lerpVectors(uniforms.bendAt.value[i], uniforms.bendAt.value[i + 1], f);
    from.set(0, lo + span * u / (BEND_STEPS - 1), 0).applyQuaternion(q);
    return out.compose(at.sub(from), q, one);
  }

  return {
    top,
    arms: spec.arms,
    uniforms,
    set(angles) {
      uniforms.bendOn.value = zones.some(([name]) => AXES.some((a) => angles[name][a] !== 0)) ? 1 : 0;
      if (!uniforms.bendOn.value) return;
      const step = span / (BEND_STEPS - 1) / FINE;
      at.set(0, lo, 0);
      rows.forEach((y, i) => {
        turnAt(y, angles, uniforms.bendTurn.value[i]);
        uniforms.bendAt.value[i].copy(at);
        for (let j = 0; j < FINE; j++) at.addScaledVector(up.set(0, 1, 0).applyQuaternion(turnAt(y + (j + 0.5) * step, angles, q)), step);
      });
    },
    frame,
    straighten(p) {
      if (!uniforms.bendOn.value) return p;
      const over = (y) => rest.copy(p).applyMatrix4(frame(y, back).invert()).y - y;
      if (over(lo) <= 0) return p;
      let a = lo, b = top;
      if (over(top) < 0) for (let i = 0; i < 9; i++) { const y = (a + b) / 2; if (over(y) > 0) a = y; else b = y; }
      over(b);
      return p.copy(rest);
    },
  };
}
