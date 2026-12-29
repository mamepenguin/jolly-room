// Loads a figure made by assets/studio/figure.py: one skin carried by a few joints, fur, face,
// clothes and gear, all lit by the light of the room it stands in.
//   pack.json: { glb, materialsFile, fur, face, occluders: [[joint, x, y, z, radius, 1 for a hand], ...], accessories, ... }
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { materialsOf, packFile } from '../core/config.js';
import { loadModel } from '../core/kept.js';
import { makeBends } from './bend.js';
import { growFur } from './fur.js';
import { recall } from './keep.js';
import { MaterialLibrary } from './materials.js';
import { makeSway } from './sway.js';

const JOINTS = ['Character_Root', 'Joint_Arm_L', 'Joint_Arm_R', 'Leg_L', 'Leg_R', 'Ear_L', 'Ear_R', 'Joint_Elbow_L', 'Joint_Elbow_R'];
const TEXTURES = new URL('../../textures/', import.meta.url).href;
const MATCHERS = ['legs', 'eyes', 'eyeHighlights', 'decal'];

async function json(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${new URL(url).pathname}: ${res.status} ${res.statusText}`);
  return res.json();
}

/** What the core asks of a character, plus `light`, which the room calls once. */
export async function loadCharacter(pack) {
  const names = pack.names;
  const match = Object.fromEntries(MATCHERS.map((k) => [k, new RegExp(names[k])]));
  const [gltf, listed, sets] = await Promise.all([
    loadModel(new GLTFLoader().setMeshoptDecoder(MeshoptDecoder), packFile(pack, pack.glb)), json(packFile(pack, pack.materialsFile)), json(`${TEXTURES}textures.json`), recall(),
  ]);
  const drawn = new Set();
  gltf.scene.traverse((o) => { if (o.isMesh) drawn.add(o.material.name); });
  const spec = materialsOf(pack, listed, drawn);
  const root = gltf.scene.getObjectByName('Character_Root');
  root.removeFromParent();
  root.updateMatrixWorld(true);

  const anchors = {}, accessories = {};
  root.traverse((o) => {
    // the rig copies these colours into the strokes it draws
    if (o.isMesh && spec[o.material.name]) o.material.color.set(spec[o.material.name].color);
    if (o.name.startsWith(names.anchorPrefix)) anchors[o.name.slice(names.anchorPrefix.length)] = o;
    if (o.name.startsWith(names.accessoryPrefix)) { accessories[o.name.slice(names.accessoryPrefix.length)] = o; o.visible = Boolean(o.userData.default_visible); }
  });
  for (const name of Object.keys(pack.accessories ?? {})) if (!accessories[name]) throw new Error(`${pack.glb}: no accessory ${names.accessoryPrefix}${name}`);

  // each joint as it stood when the skin was made
  const joints = JOINTS.map((n) => root.getObjectByName(n) ?? root);
  joints[0] = root;
  const undo = joints.map((j) => j.matrixWorld.clone().invert());
  const bones = { value: joints.map(() => new THREE.Matrix4()) };
  const perLimb = (make) => ({ value: joints.map(make) });
  const limbs = {
    limbTurn: perLimb(() => new THREE.Quaternion()), limbScale: perLimb(() => new THREE.Vector3(1, 1, 1)),
    limbFrom: perLimb((_, i) => new THREE.Vector3().setFromMatrixPosition(joints[i].matrixWorld)), limbTo: perLimb(() => new THREE.Vector3()),
  };
  // an arm that bends has a joint half way to the hand; where the bend begins and ends goes by the hand's distance
  const elbows = ['L', 'R'].map((k) => root.getObjectByName(`Joint_Elbow_${k}`)).filter(Boolean);
  if (elbows.length === 2) {
    const at = (o) => new THREE.Vector3().setFromMatrixPosition(o.matrixWorld);
    const runs = elbows.map((e, i) => at(anchors[`Hand_${'LR'[i]}`]).sub(at(e)));
    limbs.elbowAt = { value: elbows.map((e, i) => new THREE.Vector4(...at(e), runs[i].length() * 0.5)) };
    limbs.elbowRun = { value: runs.map((r) => r.normalize()) };
    limbs.elbowTurn = { value: elbows.map(() => new THREE.Quaternion()) };
  }
  // what is drawn on its own rides on two nodes: the head with all it wears, and the arms
  const bends = pack.rig.bends ? makeBends(pack.rig.bends) : null;
  const arm = (i) => /^Joint_(Arm|Elbow)_/.test(JOINTS[i]);
  let nodes = [];
  if (bends) {
    limbs.bendY = perLimb((_, i) => (arm(i) ? bends.arms : limbs.limbFrom.value[i].y));
    Object.assign(limbs, bends.uniforms);
    const top = new THREE.Group(), arms = ['L', 'R'].map(() => new THREE.Group());
    top.name = 'Bend_Top'; arms.forEach((o, i) => { o.name = `Bend_Arm_${'LR'[i]}`; });
    const carried = (o) => match.eyes.test(o.name) || match.eyeHighlights.test(o.name) || o.name === pack.rig.mouth || o.name.startsWith(names.accessoryPrefix)
      || /^Ear_/.test(o.name) || (o.name.startsWith(names.anchorPrefix) && o.position.y >= bends.top);
    for (const o of [...root.children]) {
      if (/^Joint_Arm_/.test(o.name)) arms['LR'.indexOf(o.name.at(-1))].add(o);
      else if (carried(o)) top.add(o);
    }
    root.add(top, ...arms);
    root.updateMatrixWorld(true);
    nodes = [[top, bends.top], ...arms.map((o) => [o, bends.arms])];
  }
  const own = new THREE.Matrix4(), far = new THREE.Vector3(), m = new THREE.Matrix4();
  // from the root's frame to the frame of the bent trunk each joint hangs on
  const unbent = joints.map(() => new THREE.Matrix4()), back = new THREE.Matrix4();
  const armsUp = { value: new THREE.Vector2() }, armAhead = { value: new THREE.Vector2() }, under = [], turn = new THREE.Matrix4(), hang = new THREE.Vector3();
  function pose() {
    joints.forEach((j, i) => bones.value[i].multiplyMatrices(j.matrixWorld, undo[i]));
    turn.copy(bones.value[0]).invert();
    armAhead.value.set(0, 0);
    for (const [o, L, R] of under) if (o.visible) armAhead.value.set(L, R);
    for (let i = 1; i < joints.length; i++) {
      const q = limbs.limbTurn.value[i];
      own.multiplyMatrices(back.multiplyMatrices(unbent[i], turn), bones.value[i]).decompose(far, q, limbs.limbScale.value[i]);
      if (q.w < 0) q.set(-q.x, -q.y, -q.z, -q.w);
      limbs.limbTo.value[i].copy(limbs.limbFrom.value[i]).applyMatrix4(own);
    }
    for (const [i, k] of [[1, 'x'], [2, 'y']]) {
      // how far the arm has left the side: the cosine between where it hangs and where it points
      hang.set(0, -1, 0).transformDirection(bones.value[i]).transformDirection(back.multiplyMatrices(unbent[i], turn));
      armsUp.value[k] = 1 - THREE.MathUtils.smoothstep(-hang.y, 0.74, 0.985);
      if (!limbs.elbowTurn) continue;
      const q = limbs.elbowTurn.value[i - 1].copy(elbows[i - 1].quaternion);
      if (q.w < 0) q.set(-q.x, -q.y, -q.z, -q.w);
      armsUp.value[k] = Math.max(armsUp.value[k], 0.7 * (1 - THREE.MathUtils.smoothstep(q.w, 0.9, 0.99)));
    }
  }

  // the rig warms the cheeks through a material's colour; the face's shader reads that colour
  const blush = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial({ color: pack.face.blush }));
  blush.geometry.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 0, 0, 0, 0, 0, 0], 3));
  blush.material.name = 'Mat_Blush'; blush.name = 'Blush'; blush.visible = false;
  root.add(blush);

  const skinned = [];
  root.traverse((o) => { if (o.isMesh && !o.parent.name.startsWith(names.accessoryPrefix) && !match.eyes.test(o.name) && !match.eyeHighlights.test(o.name) && o.name !== pack.rig.mouth && o !== blush) skinned.push(o); });
  for (const o of skinned) { o.frustumCulled = false; o.onBeforeRender = pose; }

  const coats = [];
  let lib = null;
  const lift = { value: 1 };
  let lifted = false, sway = null;

  /** The pile of material `fur` is pack.fur; that of `fur_<name>`, a plush garment's say, differs from it by pack.furs.<name>. */
  function coat(material) {
    if (material === 'fur') return pack.fur;
    const own = pack.furs?.[material.slice(4)];
    if (!own) throw new Error(`${pack.glb}: material ${material} needs furs.${material.slice(4)} in the character pack`);
    return { ...pack.fur, strands: 12000, ...own };
  }

  /** Takes a spot at the end of a limb, or of the trunk (0), from rest to where it is in the world now. */
  function carry(limb, q) {
    if (limb === 0) return (bends ? q.applyMatrix4(bends.frame(q.y, m)) : q).applyMatrix4(bones.value[0]);
    // an arm that bends ends beyond its elbow
    return q.applyMatrix4(bones.value[limbs.elbowTurn && limb <= 2 ? JOINTS.indexOf('Joint_Elbow_L') + limb - 1 : limb]);
  }

  /** Dresses the figure in the room's light. */
  function light(shared, roomLib, tier) {
    const mine = { ...shared, bones, ...limbs, armsUp, armAhead, fill: { value: pack.fill ?? 0.5 }, adapt: { value: pack.adapt ?? 0.4 }, lift, occBound: { value: new THREE.Vector4() } };
    lib = new MaterialLibrary(spec, mine, { ...roomLib.tex, sets });
    const skin = { defines: { SKINNED: 1, BONES: joints.length, ...(limbs.elbowTurn && { ELBOWS: 1 }), ...(bends && { BENDS: 1 }) } };
    const F = pack.face, furry = skinned.filter((o) => /^fur(_|$)/.test(o.material.name));
    if (furry.length) sway = makeSway(furry, limbs.limbFrom.value, carry);
    for (const o of skinned) {
      const name = o.material.name;
      if (name === 'fur' || name.startsWith('fur_')) { coats.push(growFur(o, coat(name), { ...mine, ...sway.uniforms, faceBox: { value: new THREE.Vector4(F.y, F.hx, F.hy, F.narrow) } }, tier)); continue; }
      const extra = name === 'face'
        ? { defines: { ...skin.defines, FACE: 1 }, uniforms: { faceBox: { value: new THREE.Vector4(F.y, F.hx, F.hy, F.narrow) }, blushAt: { value: new THREE.Vector3(...F.blushAt) }, blushColor: { value: blush.material.color }, hood: { value: new THREE.Color(pack.fur.shade) } } }
        : skin;
      o.material = lib.surface(name === 'hem' ? { color: pack.fur.color, rough: 1 } : spec[name], false, extra);
    }
    const dressed = new Set(skinned);
    root.traverse((o) => {
      if (!o.isMesh || dressed.has(o) || o === blush) return;
      const m = o.material;
      if (spec[m.name]) o.material = lib.get(m.name, false);
      // strokes the rig draws for closed eyes, brows and a grin
      else if (m.isMeshStandardMaterial) o.material = lib.surface({ color: `#${m.color.getHexString()}`, rough: m.roughness, stroke: 0.004, twoSided: m.side === THREE.DoubleSide }, false);
    });
    flatten();
    return lib.loaded();
  }

  let worn = new Set(Object.keys(accessories).filter((n) => accessories[n].visible));
  /** Lays the pile flat where something worn presses on it: fur.pressedBy.<name>, [[x, y, z, radius], ...] at most four worn at a time, a rod with its other end behind: [..., x, y, z]. */
  function flatten() {
    const flat = [...worn].flatMap((n) => pack.fur.pressedBy?.[n] ?? []);
    for (const { uniforms: u } of coats) u.press.value.forEach((v, i) => {
      const [x, y, z, r, ...to] = flat[i] ?? [0, 0, 0, 0];
      v.set(x, y, z, r); u.pressTo.value[i].set(...(to.length ? to : [x, y, z]));
    });
  }

  /** Bends the trunk: { <zone of rig.bends>: { pitch, roll, yaw } } in rad; `rides`: 0-1, how far each arm (left, right) goes with the top of it. */
  function bend(angles, rides = [0, 0]) {
    bends.set(angles);
    rides.forEach((ride, side) => {
      const y = THREE.MathUtils.lerp(bends.arms, bends.top, ride);
      nodes[1 + side][1] = y;
      JOINTS.forEach((name, i) => { if (arm(i) && name.endsWith('LR'[side])) limbs.bendY.value[i] = y; });
    });
    for (const [node, y] of nodes) bends.frame(y, m).decompose(node.position, node.quaternion, node.scale);
    unbent.forEach((u, i) => bends.frame(limbs.bendY.value[i], u).invert());
  }

  const p = new THREE.Vector3();
  return {
    root, anchors, accessories, pack, match, light, bones,
    ...(bends && { bend, straighten: bends.straighten, shoulders: { L: nodes[1][0], R: nodes[2][0] } }),
    /** What is worn, by name; `put(node, on)` shows or hides each. */
    setAccessories(on, put = (node, is) => { node.visible = is; }) {
      worn = new Set(Object.keys(accessories).filter((n) => on[n]));
      for (const [name, node] of Object.entries(accessories)) put(node, worn.has(name));
      flatten();
    },
    setLook() {},
    /** While `o` is worn the arms lie over it: how much nearer than they are they are drawn (m, left and right). */
    layArmsOver(o, [L, R]) { under.push([o, L, R]); },
    /** Writes the body as spheres (world) for the shade it casts, and tells what it touches where it is. */
    touch(contact, list, bound) {
      root.updateMatrixWorld(true); pose();
      const scale = root.getWorldScale(p).x;
      pack.occluders.forEach(([j, x, y, z, r, hand], i) => {
        p.set(x, y, z);
        // a ball of the trunk goes where the skin at its height goes; one on a joint is carried by the joint
        if (bends && j === JOINTS[0]) p.applyMatrix4(bends.frame(y, m));
        p.applyMatrix4(bones.value[JOINTS.indexOf(j)]);
        list[i].set(p.x, p.y, p.z, r * scale * (hand ? -1 : 1));
      });
      p.set(0, 0, 0).applyMatrix4(bones.value[0]);
      bound.set(p.x, p.y, p.z, 0.9 * scale);
      contact(bound, list.slice(0, pack.occluders.length).filter((s, i) => pack.occluders[i][0] === JOINTS[0]).reduce((a, s) => (s.y - s.w < a.y - a.w ? s : a)), bones.value[0].elements[5] / scale);
    },
    /** The pile trails behind a moving body and swings back. */
    tick(dt, renderer, camera, rig) {
      if (!coats.length) return;
      // in a dim corner one opens the lens a little for who sits there
      const want = Math.min(1.6, Math.max(1, rig.standing(anchors.Face.getWorldPosition(p)) ** -0.5));
      lift.value = lifted ? lift.value + (want - lift.value) * (1 - Math.exp(-dt * 1.5)) : want;
      lifted = true;
      sway.tick(dt);
      for (const c of coats) c.fit(renderer, camera);
    },
  };
}
