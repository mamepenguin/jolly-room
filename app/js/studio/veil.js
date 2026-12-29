// Things the scene brings or takes away come into sight and leave it in a fine grain, over a moment.
import * as THREE from 'three';

const SECONDS = 0.55;
const OPAQUE = /* glsl */`
  // interleaved gradient noise (Jimenez 2014): even at every share, without a pattern the eye picks out
  if (seen < 0.999 && fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) >= seen) discard;
}`;
const CLEAR = '\n  gl_FragColor.a *= seen;\n}';

/** The material `m` with a share of it seen; the uniforms it has are the same ones, so that light and pictures go on in both. */
function veiled(m, seen) {
  const v = new THREE.ShaderMaterial({
    name: m.name, vertexShader: m.vertexShader, defines: { ...m.defines }, uniforms: { ...m.uniforms, seen },
    fragmentShader: `uniform float seen;\n${m.fragmentShader.trimEnd().slice(0, -1)}${m.transparent ? CLEAR : OPAQUE}`,
  });
  for (const k of ['side', 'transparent', 'depthWrite', 'depthTest', 'alphaToCoverage', 'polygonOffset', 'polygonOffsetFactor', 'polygonOffsetUnits', 'blending', 'forceSinglePass']) v[k] = m[k];
  return v;
}

/**
 * @returns {{ put(o: THREE.Object3D, on: boolean, gently?: boolean): void, renew(o): void, wanted(o): boolean, share(o): number, tick(dt: number): void,
 *   ready(objects: THREE.Object3D[], prepare: () => Promise<void>): Promise<void> }}
 */
export function makeVeil() {
  const own = new Map(), moving = new Map();
  const of = (o) => {
    if (!own.has(o)) own.set(o, { seen: { value: o.visible ? 1 : 0 }, on: o.visible, made: new Map() });
    return own.get(o);
  };
  // only a material that has a place for it: the others change at once
  const each = (o, act) => o.traverse((n) => { if (n.isMesh && n.material?.isShaderMaterial) act(n); });
  function cover(o, V) {
    const worn = [];
    each(o, (n) => {
      if (n.material.uniforms.seen === V.seen) return;
      if (!V.made.has(n.material)) V.made.set(n.material, veiled(n.material, V.seen));
      worn.push([n, n.material]); n.material = V.made.get(n.material);
    });
    return worn;
  }
  const bare = (worn) => { for (const [n, m] of worn) n.material = m; };

  return {
    /** Shows or hides `o`: at once, or little by little. */
    put(o, on, gently = false) {
      const V = of(o);
      if (V.on === on && (moving.has(o) || o.visible === on)) return;
      V.on = on;
      if (!gently) { bare(moving.get(o) ?? []); moving.delete(o); V.seen.value = on ? 1 : 0; o.visible = on; return; }
      if (!moving.has(o)) { V.seen.value = o.visible ? 1 : 0; moving.set(o, cover(o, V)); }
      if (on) o.visible = true;
    },
    /** After meshes of `o` were made anew: they are on their way as the rest of it is. */
    renew(o) { if (moving.has(o)) moving.get(o).push(...cover(o, own.get(o))); },
    /** Whether `o` is to be seen, also while it is on its way. */
    wanted: (o) => (own.has(o) && moving.has(o) ? own.get(o).on : o.visible),
    /** 0-1, how much of `o` is seen. */
    share: (o) => (moving.has(o) ? own.get(o).seen.value : 1),
    tick(dt) {
      for (const [o, worn] of moving) {
        const V = own.get(o), s = Math.min(1, Math.max(0, V.seen.value + (V.on ? dt : -dt) / SECONDS));
        V.seen.value = s;
        if (s === (V.on ? 1 : 0)) { bare(worn); moving.delete(o); o.visible = V.on; }
      }
    },
    /** Has the programs made ahead: the first time one is used would stop the page. */
    ready(objects, prepare) {
      const worn = objects.filter((o) => !moving.has(o)).flatMap((o) => cover(o, of(o)));
      const made = prepare();
      bare(worn);
      return made;
    },
  };
}
