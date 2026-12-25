// The wisp over a hot drink: one upright card a source, turned to the viewer, on which smoke curls.
import * as THREE from 'three';
import { HASH, LIGHT_PARS } from './glsl.js';

const VERTEX = /* glsl */`
${LIGHT_PARS}
uniform vec3 at; uniform vec2 size; varying vec2 vUv0; varying vec3 vLit;
void main() {
  vUv0 = uv;
  vec3 c[6]; probeCube(at + vec3(0.0, 0.15, 0.0), c);
  vLit = (c[0] + c[1] + c[2] + c[3] + c[4] + c[5]) / 6.0;
  vec3 side = normalize(cross(vec3(0.0, 1.0, 0.0), cameraPosition - at));
  vec3 p = at + side * position.x * size.x + vec3(0.0, uv.y * size.y, 0.0);
  // before the hand that holds the cup, which would cut the card with a straight edge
  p += normalize(cameraPosition - p) * 0.07;
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}`;

const FRAGMENT = /* glsl */`
${HASH}
uniform float time, seed, gain; varying vec2 vUv0; varying vec3 vLit;
float fbm2(vec2 p) { return vnoise(p) * 0.55 + vnoise(p * 2.1 + 7.3) * 0.3 + vnoise(p * 4.3 + 3.1) * 0.15; }
void main() {
  float h = clamp(vUv0.y, 0.0, 1.0), t = time * 0.22 + seed;
  // the column wavers more the higher it is
  float bend = ((fbm2(vec2(h * 2.6 - t * 1.6, seed)) - 0.5) * 2.4 + 0.22 * sin(h * 7.0 - t * 5.0 + seed)) * pow(h, 0.8);
  float x = (vUv0.x - 0.5) * 2.0 - bend;
  float wide = mix(0.40, 0.66, h);
  float body = exp(-x * x / (wide * wide) * 2.2);
  float curl = fbm2(vec2(x * 1.9 + bend * 1.4, h * 1.8 - t * 2.4));
  float thread = 0.70 * smoothstep(0.34, 0.80, curl) + 0.30 * smoothstep(0.10, 0.7, curl);
  float a = body * thread * smoothstep(0.0, 0.06, h) * mix(0.35, 1.0, smoothstep(0.0, 0.35, h)) * pow(1.0 - h, 1.3) * smoothstep(1.0, 0.8, abs(vUv0.x - 0.5) * 2.0);
  // droplets scatter all they get, over and over: near white, whatever the colour of the room
  float l = dot(vLit, vec3(0.2126, 0.7152, 0.0722));
  gl_FragColor = vec4(mix(vLit, vec3(l), 0.7) * 4.6, a * 0.68 * gain);
}`;

/**
 * @param {{node: THREE.Object3D, at: number[], size?: number[]}[]} sources  a point in the node's own axes
 * @param {object} shared  the room's light uniforms
 */
export function makeSteam(sources, shared) {
  const quad = new THREE.PlaneGeometry(1, 1);
  const wisps = sources.map((s, i) => {
    const m = new THREE.Mesh(quad, new THREE.ShaderMaterial({
      vertexShader: VERTEX, fragmentShader: FRAGMENT, transparent: true, depthWrite: false,
      uniforms: { tProbe: shared.tProbe, probeLo: shared.probeLo, probeHi: shared.probeHi, probeN: shared.probeN, time: shared.time, at: { value: new THREE.Vector3() }, size: { value: new THREE.Vector2(...(s.size ?? [0.15, 0.30])) }, seed: { value: i * 3.7 }, gain: { value: 0 } },
    }));
    m.name = 'Steam'; m.frustumCulled = false; m.renderOrder = 6; m.raycast = () => {};
    return { ...s, mesh: m, local: new THREE.Vector3(...s.at) };
  });
  const up = (o) => { for (let p = o; p; p = p.parent) if (!p.visible) return false; return true; };
  return {
    objects: wisps.map((w) => w.mesh),
    origins: () => wisps.map((w) => w.node.localToWorld(w.local.clone())),
    shown: () => wisps.filter((w) => w.mesh.visible).length,
    /** Whether a wisp rises from this node or one under it. */
    under: (root) => wisps.some((w) => { for (let p = w.node; p; p = p.parent) if (p === root) return w.mesh.visible; return false; }),
    update(dt, allow) {
      for (const w of wisps) {
        const u = w.mesh.material.uniforms, goal = allow && up(w.node) ? 0.23 : 0;
        w.mesh.visible = goal > 0;
        u.gain.value = goal ? u.gain.value + (goal - u.gain.value) * (1 - Math.exp(-dt * 1.5)) : 0;
        if (goal) { w.node.updateWorldMatrix(true, false); w.node.localToWorld(u.at.value.copy(w.local)); }
      }
    },
  };
}
