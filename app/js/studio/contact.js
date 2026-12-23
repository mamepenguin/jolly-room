// Where a body meets things: the pile lies flat under what touches it and little light gets in between;
// a soft seat gives way under who sits on it.
import * as THREE from 'three';

const SLOTS = 5;

/** Things are boxes, round when seen from above by `w`: enough for a hand on a neck or a belly at a table. */
export const TOUCH_PARS = /* glsl */`
#define TOUCH ${SLOTS}
uniform mat4 touchAt[TOUCH]; uniform vec4 touchHalf[TOUCH];
/** Metres from p to the nearest thing, below 0 inside it. */
float touchGap(vec3 p) {
  float g = 1.0;
  for (int i = 0; i < TOUCH; i++) if (touchHalf[i].x > 0.0) {
    vec3 q = abs((touchAt[i] * vec4(p, 1.0)).xyz); vec4 h = touchHalf[i];
    vec2 d = q.xz - h.xz + h.w;
    vec2 k = vec2(length(max(d, 0.0)) + min(max(d.x, d.y), 0.0) - h.w, q.y - h.y);
    g = min(g, length(max(k, 0.0)) + min(max(k.x, k.y), 0.0));
  }
  return g;
}
float touchShade(float gap) { return mix(0.40, 1.0, smoothstep(-0.004, 0.055, gap)); }
`;

/** Of a soft thing: the dent around a sitter at sink.xyz, sink.w deep. */
export const SOFT_PARS = /* glsl */`
uniform vec4 sink; uniform float sinkWide;
vec3 dented(vec3 p, inout vec3 n, out vec4 dent) {
  vec2 r = p.xz - sink.xz; float d = length(r), k = exp(-max(d - sinkWide, 0.0) / 0.10) * smoothstep(-0.20, -0.02, p.y - sink.y);
  float slope = d > sinkWide ? sink.w * k / 0.10 : 0.0;
  dent = vec4(r.x / max(d, 1e-4) * slope, 0.0, r.y / max(d, 1e-4) * slope, sink.w * k) * max(n.y, 0.0);
  n = normalize(n - dent.xyz);
  return p - vec3(0.0, sink.w * k, 0.0);
}`;

export function contactUniforms() {
  return {
    touchAt: { value: Array.from({ length: SLOTS }, () => new THREE.Matrix4()) }, touchHalf: { value: Array.from({ length: SLOTS }, () => new THREE.Vector4()) },
    sink: { value: new THREE.Vector4() }, sinkWide: { value: 0.3 },
  };
}

/** The box round what is shown of a thing, along its own axes; loose leaves (userData.thin) do not count. */
export function ownBox(o, box = new THREE.Box3()) {
  o.updateMatrixWorld(true); const back = o.matrixWorld.clone().invert(), m = new THREE.Matrix4(), b = new THREE.Box3();
  box.makeEmpty();
  o.traverseVisible((c) => {
    if (!c.isMesh || c.userData.thin) return;
    if (!c.geometry.boundingBox) c.geometry.computeBoundingBox();
    box.union(b.copy(c.geometry.boundingBox).applyMatrix4(m.multiplyMatrices(back, c.matrixWorld)));
  });
  return box;
}

const shown = (o) => { for (; o; o = o.parent) if (!o.visible) return false; return true; };

/**
 * @param {object} pack  the room's pack.json: touch [{ at, half, round, yawDeg }], worn.<node>.solid [{ at, half, round }]
 * @param {object} shared  the uniforms of contactUniforms()
 * @param {THREE.Object3D[]} props  things that may be picked up
 * @param {THREE.Object3D[]} seats  the places one sits on
 */
export function makeContact(pack, { root, shared, props, seats }) {
  const things = [];
  const add = (object, { at, half, round = 0, yawDeg = 0 }) => {
    const local = new THREE.Matrix4().makeRotationY(THREE.MathUtils.degToRad(yawDeg)).setPosition(...at);
    things.push({ object, back: local.invert(), half: new THREE.Vector4(...half, round), world: new THREE.Matrix4(), gap: 0 });
  };
  for (const t of pack.touch ?? []) add(root, t);
  for (const [n, w] of Object.entries(pack.worn ?? {})) for (const t of w.solid ?? []) add(root.getObjectByName(n), t);
  const box = new THREE.Box3(), inv = new THREE.Matrix4(), p = new THREE.Vector3(), q = new THREE.Vector3();
  // a book opens and a thing comes and goes: what can be picked up is measured as it is at the time
  for (const o of props) { add(o, { at: [0, 0, 0], half: [0, 0, 0] }); things.at(-1).loose = true; }
  const seat = seats.map((o) => o.getWorldPosition(new THREE.Vector3()));

  /** body: a sphere round the character; hips: the lowest of its own spheres; up: 1 when it is upright. */
  return function update(body, hips, up) {
    for (const t of things) {
      t.gap = Infinity;
      if (!shown(t.object)) continue;
      if (t.loose) {
        if (ownBox(t.object, box).isEmpty()) continue;
        box.getCenter(p); t.back.makeTranslation(-p.x, -p.y, -p.z); box.getSize(q).multiplyScalar(0.5); t.half.set(q.x, q.y, q.z, 0);
      }
      t.world.multiplyMatrices(t.back, inv.copy(t.object.matrixWorld).invert());
      p.set(body.x, body.y, body.z).applyMatrix4(t.world);
      q.set(Math.max(0, Math.abs(p.x) - t.half.x), Math.max(0, Math.abs(p.y) - t.half.y), Math.max(0, Math.abs(p.z) - t.half.z));
      t.gap = q.length();
    }
    const near = things.filter((t) => t.gap < body.w).sort((a, c) => a.gap - c.gap);
    for (let i = 0; i < SLOTS; i++) {
      if (near[i]) { shared.touchAt.value[i].copy(near[i].world); shared.touchHalf.value[i].copy(near[i].half); } else shared.touchHalf.value[i].set(0, 0, 0, 0);
    }
    let depth = 0;
    for (const s of seat) {
      const k = (1 - THREE.MathUtils.smoothstep(Math.hypot(hips.x - s.x, hips.z - s.z), 0.12, 0.35)) * THREE.MathUtils.smoothstep(hips.y - hips.w, s.y - 0.26, s.y - 0.12) * THREE.MathUtils.smoothstep(up, 0.7, 0.95);
      if (k > depth) { depth = k; shared.sink.value.set(hips.x, s.y, hips.z, 0); }
    }
    shared.sink.value.w = depth * (pack.sink ?? 0.05);
    shared.sinkWide.value = hips.w * 0.82;
  };
}
