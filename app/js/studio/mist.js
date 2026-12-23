// Loose shreds of the cloud sea that drift past the foot of the island, so that it lies in the
// clouds and not before them.
import * as THREE from 'three';

const VERTEX = /* glsl */`
attribute vec4 place; attribute vec3 shape; varying vec2 vQ; varying float vSeed, vNear, vY; varying vec3 vSeen;
void main() {
  vQ = position.xy * 2.0; vSeed = place.w;
  vec4 mv = viewMatrix * vec4(place.xyz, 1.0);
  vNear = smoothstep(3.0, 7.0, -mv.z);
  vY = place.y + position.y * shape.y * viewMatrix[1][1];
  // out towards the eye, clear of the rock it passes, but no larger for it
  float k = 1.0 - 1.3 / max(-mv.z, 2.6);
  mv.xyz *= k;
  mv.xy += position.xy * shape.xy * k;
  vSeen = (mv.xyz * mat3(viewMatrix));
  gl_Position = projectionMatrix * mv;
}`;

const FRAGMENT = /* glsl */`
precision highp sampler3D;
uniform sampler3D noise; uniform vec3 cloudLit, cloudShade; uniform float time, share; uniform vec2 deck; varying vec2 vQ; varying float vSeed, vNear, vY; varying vec3 vSeen;
void main() {
  float r = dot(vQ, vQ);
  if (r >= 1.0) discard;
  vec3 p = vec3(vQ * vec2(0.34, 0.15) + vSeed * 3.7, vSeed + time * 0.004) + vec3(time * 0.006, 0.0, 0.0);
  float n = texture(noise, p).r * 0.68 + texture(noise, p * 2.3 + 0.4).r * 0.32;
  float a = smoothstep(0.30, 0.78, n * (1.0 - r * 0.55) + (1.0 - r) * 0.16) * (1.0 - r);
  vec3 c = mix(cloudShade, cloudLit, clamp(0.42 + 0.30 * vQ.y + 0.5 * (n - 0.5), 0.0, 1.0));
  // it stays under the lawn, and out of the way of whoever looks down at the floor
  vec2 hit = abs(cameraPosition.xz - vSeen.xz * cameraPosition.y / min(vSeen.y, -1e-3)) - deck;
  float off = vSeen.y < 0.0 ? smoothstep(0.0, 0.35, max(hit.x, hit.y)) : 1.0;
  gl_FragColor = vec4(c, a * share * vNear * off * smoothstep(-0.40, -1.0, vY));
}`;

/**
 * @param {{ring: number[], y: number, count: number, size: number[], share: number}} spec  the half axes of the rounded
 *   rectangle the shreds lie on (x, z), its height, their number and size in metres, how thick they are; deck: the half axes of the
 *   floor they keep clear of
 * @param {{uniforms: object, noise: THREE.Data3DTexture}} sky
 */
export function makeMist({ ring = [3.6, 4.1], y = -1.7, count = 9, size = [4.4, 1.7], share = 0.7, deck = [2.8, 3.2] }, sky) {
  const card = new THREE.PlaneGeometry(1, 1), geo = new THREE.InstancedBufferGeometry();
  geo.setIndex(card.index); geo.setAttribute('position', card.getAttribute('position')); geo.instanceCount = count;
  const place = new Float32Array(count * 4), shape = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    const a = (i + 0.35 * Math.sin(i * 5.1)) / count * Math.PI * 2, k = (1 + 0.08 * Math.sin(i * 2.7)) / (Math.cos(a) ** 4 + Math.sin(a) ** 4) ** 0.25, s = 0.8 + 0.35 * Math.abs(Math.sin(i * 1.9));
    place.set([Math.cos(a) * ring[0] * k, y + 0.35 * Math.sin(i * 3.3), Math.sin(a) * ring[1] * k, i * 0.37], i * 4);
    shape.set([size[0] * s, size[1] * s, 0], i * 3);
  }
  geo.setAttribute('place', new THREE.InstancedBufferAttribute(place, 4));
  geo.setAttribute('shape', new THREE.InstancedBufferAttribute(shape, 3));
  const { cloudLit, cloudShade, time } = sky.uniforms;
  const m = new THREE.Mesh(geo, new THREE.ShaderMaterial({ vertexShader: VERTEX, fragmentShader: FRAGMENT, transparent: true, depthWrite: false, uniforms: { noise: { value: sky.noise }, cloudLit, cloudShade, time, share: { value: share }, deck: { value: new THREE.Vector2(...deck) } } }));
  m.name = 'Mist'; m.frustumCulled = false; m.renderOrder = 4; m.raycast = () => {};
  return m;
}
