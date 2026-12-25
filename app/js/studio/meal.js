// The meal of a room pack ("meal"), drawn under its node so that it is shown and put away with it:
//   { node, keep: [materials of the node still drawn as baked], dishes: [{ shape, at, scale? }],
//     foods: { name: { type, shape, at, turn? | at: [point, …], sizes?, turns? } }, order: [[t, name, left]] }
// A food's group is named Meal_<name>; set() takes what is left of each.
import * as THREE from 'three';
import { DISHES, FOODS, plateTop } from './meal-shapes.js';

const SHADE_VERTEX = /* glsl */`
varying vec2 q; varying vec3 p;
void main() { q = uv * 2.0 - 1.0; p = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
// outside "mat" only: what is baked there has the shade already
const SHADE_FRAGMENT = /* glsl */`
uniform float alpha; uniform vec4 mat; varying vec2 q; varying vec3 p;
void main() {
  if (p.x > mat.x && p.z > mat.y && p.x < mat.z && p.z < mat.w) discard;
  gl_FragColor = vec4(0.12, 0.06, 0.02, alpha * (1.0 - smoothstep(0.62, 1.0, length(q))));
}`;
const NOWHERE = new THREE.Vector4(1, 1, -1, -1);

/** A soft dark lying at `at`, or on `ground` where that gives a height; its points are already where they are drawn. */
function shade({ at, size, alpha }, turn, mat = NOWHERE, ground = null) {
  const cells = ground ? 12 : 1;
  const geo = new THREE.PlaneGeometry(...size, cells, cells).rotateX(-Math.PI / 2).rotateY(turn).translate(...at);
  const p = geo.attributes.position;
  if (ground) for (let i = 0; i < p.count; i++) p.setY(i, ground(p.getX(i), p.getZ(i)) ?? p.getY(i));
  const m = new THREE.Mesh(geo, new THREE.ShaderMaterial({
    vertexShader: SHADE_VERTEX, fragmentShader: SHADE_FRAGMENT, uniforms: { alpha: { value: alpha }, mat: { value: mat } },
    transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
  }));
  m.name = 'Meal_Shade';
  m.raycast = () => {};
  return m;
}

/**
 * Takes what is not kept out of the node's baked mesh and puts the drawn meal in its place, all of it full.
 * @returns {{ node, set(left), left(), shown() }}
 */
export function makeMeal(pack, { root, lib }) {
  const M = pack.meal;
  const fail = (what) => { throw new Error(`room pack ${pack.id}: meal.${what}`); };
  const node = root.getObjectByName(M.node);
  if (!node) fail(`node "${M.node}" is not in the GLB`);

  const baked = [];
  node.traverse((o) => { if (o.isMesh) baked.push(o); });
  const kept = baked.filter((o) => M.keep.includes(o.material.name));
  for (const o of baked) if (!kept.includes(o)) o.removeFromParent();

  node.updateWorldMatrix(true, true);
  const under = new THREE.Box3();
  const back = node.matrixWorld.clone().invert();
  for (const o of kept) {
    o.geometry.computeBoundingBox();
    under.union(o.geometry.boundingBox.clone().applyMatrix4(back.clone().multiply(o.matrixWorld)));
  }
  const mat = under.isEmpty() ? NOWHERE : new THREE.Vector4(under.min.x, under.min.z, under.max.x, under.max.z);

  const materials = new Map();
  const material = (name) => {
    if (!materials.has(name)) materials.set(name, lib.surface({ ...lib.spec[name], vertexColor: true, twoSided: true }, false));
    return materials.get(name);
  };
  // a plate's side slopes up, and a level shade there would be under it
  const ground = (x, z) => {
    const d = M.dishes.find((o) => o.shape === 'plate' && Math.hypot(x - o.at[0], z - o.at[2]) <= 0.103 * (o.scale?.[0] ?? 1));
    return d ? d.at[1] + plateTop(Math.hypot(x - d.at[0], z - d.at[2]), d.scale) + 0.0005 : null;
  };
  const meshOf = (name, p, at, turn) => {
    if (p.shade) return shade({ ...p.shade, at: new THREE.Vector3(...p.shade.at).applyAxisAngle(new THREE.Vector3(0, 1, 0), turn).add(new THREE.Vector3(...at)).toArray() }, turn, NOWHERE, ground);
    const m = new THREE.Mesh(p.geo, material(p.material));
    m.name = name;
    m.position.set(...at);
    m.rotation.y = turn;
    return m;
  };

  M.dishes.forEach((d, i) => {
    if (!DISHES[d.shape]) fail(`dishes[${i}].shape is one of ${Object.keys(DISHES).join(', ')}`);
    const made = DISHES[d.shape](d.scale ?? [1, 1]);
    for (const p of made.parts) node.add(meshOf(`Meal_Dish_${i}`, p, d.at, 0));
    const wide = 2 * (made.radius + 0.012);
    node.add(shade({ at: [d.at[0], 0.0004, d.at[2]], size: [wide, wide], alpha: 0.3 }, 0, mat));
  });

  const clear = (group) => {
    for (const m of [...group.children]) {
      m.geometry.dispose();
      if (m.name === 'Meal_Shade') m.material.dispose();
      group.remove(m);
    }
  };
  const foods = Object.entries(M.foods).map(([name, f]) => {
    const shape = FOODS[f.shape];
    if (!shape) fail(`foods.${name}.shape is one of ${Object.keys(FOODS).join(', ')}`);
    const group = new THREE.Group();
    group.name = `Meal_${name}`;
    node.add(group);
    const add = (parts, at, turn) => group.add(...parts.map((p) => meshOf(group.name, p, at, THREE.MathUtils.degToRad(turn))));
    const draw = f.type === 'pieces'
      ? (n) => f.at.slice(0, n).forEach((at, i) => add(shape({ at, size: f.sizes?.[i], turn: f.turns?.[i] }), at, 0))
      : (share) => { const parts = shape(share); if (parts.length) add(parts, f.at, f.turn ?? 0); };
    return { name, group, draw, full: f.type === 'pieces' ? f.at.length : 1, left: null };
  });

  const set = (left) => {
    for (const food of foods) {
      const next = left?.[food.name] ?? food.full;
      if (next === food.left) continue;
      food.left = next;
      clear(food.group);
      if (next > 0) food.draw(next);
      food.group.visible = next > 0;
    }
  };
  set(null);

  return {
    node,
    set,
    left: () => Object.fromEntries(foods.map((f) => [f.name, f.left])),
    shown: () => { for (let o = node; o; o = o.parent) if (!o.visible) return false; return true; },
  };
}
