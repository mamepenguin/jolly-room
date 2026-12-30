// Loads a room made by assets/studio: geometry, materials.json, baked light and the numbers of
// pack.json. Nothing here knows a particular room; a new one brings its own files.
import { makeDoor } from './door.js';
import { makeQuilt } from './quilt.js';
import { makeVeil } from './veil.js';
import * as THREE from 'three';
import { materialsOf } from '../core/config.js';
import { MaterialLibrary } from './materials.js';
import { LightRig, readAs } from './lightrig.js';
import { makeStudioPost } from './post.js';
import { makeGround } from './ground.js';
import { makeMist } from './mist.js';
import { makeFall, makeSky } from './sky.js';
import { buildProps, ownShapes, within } from './props.js';
import { makeBird } from './birds.js';
import { makeFind } from './finds.js';
import { keptLine } from './keep.js';
import { makePhotos, makeKeepsakes, makeHeldCard } from './cards.js';
import { makeParcel } from './parcel.js';
import { pulledAt } from '../core/size.js';
import { surveyFloor } from './openfloor.js';
import { makeClockFace, makeCalendarPage } from './dials.js';
import { checkGround, checkMeal, checkRoom } from './check.js';
import { makeMeal } from './meal.js';
import { composeLook, expandLooks } from './looks.js';
import { makeSteam } from './steam.js';
import { makeDesktop } from './desktop.js';
import { makePace, paceNotes, LEAST } from './pace.js';
import { makeParts } from './parts.js';
import { makeEase } from './ease.js';
import { makeStall } from './stall.js';
import { makeUploads } from './uploads.js';
import { contactUniforms, makeContact } from './contact.js';

const TEXTURES = new URL('../../textures/', import.meta.url).href;
const OCC = 14;
// m: how far behind a shelf card something to set a find on is looked for, how much higher than the card's foot,
// and from how high above the foot it is looked at
const BEHIND_CARD = 0.16, ABOVE_CARD = 0.13, LOOK_FROM = 0.28;

async function json(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${new URL(url).pathname}: ${res.status} ${res.statusText}`);
  return res.json();
}

// m: where ahead of a seat its table is, and the height over the floor from which hands have to be lifted off it:
// a seated body's hang about level with a low table
const AHEAD = { along: [0.3, 0.4, 0.5, 0.6], across: [-0.2, 0, 0.2], high: 0.65, from: 1.2 };
// m: where along the way off a seat, how high over the floor and how far to each side a body passes
const BESIDE = { along: [0.35, 0.45, 0.6], up: [0.2, 0.35, 0.5, 0.65], far: 0.42 };
// m: where along that way the arm of a chair is looked for, and how high over the seat it is, at the least and to be got over;
// past the stand point, how far it may be stood at the most, how far that has to be from what comes next, and how wide
const ARM = { along: [0.2, 0.72], step: 0.04, over: [0.05, 0.4], out: 0.25, clear: 0.42, wide: [-0.36, 0, 0.36] };

/** The faces of `root` round these [x, z], as meshes to send rays at: a ray goes through every face of a mesh it may meet, and the room is few large ones. */
function piecesNear(root, spots, floorY, wanted) {
  const reach = Math.max(Math.hypot(Math.max(...AHEAD.along), Math.max(...AHEAD.across.map(Math.abs))), Math.hypot(Math.max(...BESIDE.along), BESIDE.far)) + 0.01;
  const regions = spots.map(([x, z]) => new THREE.Box3(new THREE.Vector3(x - reach, floorY, z - reach), new THREE.Vector3(x + reach, floorY + AHEAD.from, z + reach)));
  const out = [], a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), face = new THREE.Box3();
  root.updateMatrixWorld(true);
  root.traverse((o) => {
    if (!o.isMesh || !wanted(o)) return;
    if (o.isInstancedMesh || o.isSkinnedMesh || Array.isArray(o.material)) { out.push(o); return; }
    const { geometry } = o, { index, attributes: { position } } = geometry;
    if (!geometry.boundingBox) geometry.computeBoundingBox();
    if (!geometry.boundingSphere) geometry.computeBoundingSphere();
    const world = geometry.boundingBox.clone().applyMatrix4(o.matrixWorld), back = o.matrixWorld.clone().invert();
    const boxes = regions.filter((r) => r.intersectsBox(world)).map((r) => r.clone().applyMatrix4(back));
    if (!boxes.length) return;
    const kept = [], count = index ? index.count : position.count, at = index ? (i) => index.getX(i) : (i) => i;
    for (let i = 0; i + 2 < count; i += 3) {
      const [i0, i1, i2] = [at(i), at(i + 1), at(i + 2)];
      face.makeEmpty().expandByPoint(a.fromBufferAttribute(position, i0)).expandByPoint(b.fromBufferAttribute(position, i1)).expandByPoint(c.fromBufferAttribute(position, i2));
      if (boxes.some((r) => r.intersectsBox(face))) kept.push(i0, i1, i2);
    }
    if (!kept.length) return;
    const part = new THREE.BufferGeometry();
    part.setAttribute('position', position); part.setIndex(kept);
    part.boundingBox = geometry.boundingBox; part.boundingSphere = geometry.boundingSphere;
    const mesh = new THREE.Mesh(part, o.material);
    mesh.matrixWorld.copy(o.matrixWorld);
    out.push(mesh);
  });
  return out;
}

// the page opens without its light after this long: the light goes on being asked for
const LIGHT_MS = 20000;
const EDGE = 0.005;   // m: a thing drawn towards a seat stays this far in from the edges of what it lies on

/** What the device can carry: a phone or tablet draws the same picture with fewer hairs and textures of half the size, and no more pixels than its battery is worth; a tablet's larger screen would show the lack, so it may draw more.
 * pile: the most layers of fur, before `hairs` takes its part;
 * pixels: the most it draws; base: the usual budget for a page of this size, which the hairs and the fewest pixels go by. */
export function pickTier() {
  const q = new URLSearchParams(location.search).get('quality');
  const touch = matchMedia('(pointer: coarse)').matches;
  const name = q === 'phone' || q === 'desk' ? q : touch ? 'phone' : 'desk';
  const base = Math.min(1.6e6, Math.max(0.9e6, window.innerWidth * window.innerHeight * 1.2));
  // the screen, not the page: a tablet's page may be as narrow as a phone's
  const tablet = Math.min(screen.width, screen.height) >= 600;
  return name === 'phone'
    ? { name, max: 1024, atlas: 2048, shells: 0.5, samples: 4, env: 128, pile: tablet ? 21 : 16, pixels: tablet ? 1.6e6 : base, base, hairs: 0.56, ratio: 2.5, sky: 0.34, skyEvery: 3 }
    : { name, max: 2048, atlas: 2048, shells: 1, samples: 4, env: 256, pixels: 3.7e6, base: 3.7e6, ratio: 2, sky: 0.45 };
}

/**
 * @param {{scene, renderer, pack, loadGLB, file}} ctx  as every room module gets
 * @returns the contract main.js expects of a room, plus `postfx` and `setCharacter`
 */
export async function loadRoom({ scene, camera, renderer, pack, loadGLB, file, words }) {
  const own = pickTier(), more = own.pixels / own.base;
  // the getter of localStorage itself throws where storage is refused
  const store = { getItem: (k) => localStorage.getItem(k), setItem: (k, v) => localStorage.setItem(k, v) };
  const notes = new URLSearchParams(location.search).has('quality') ? null : paceNotes({ ...own, store });
  const pace = notes && makePace({ ...notes, least: LEAST / more });
  const tier = { ...own, share: () => Math.min(1, (pace?.share ?? 1) * more) * (own.hairs ?? 1) };
  renderer.toneMapping = THREE.NoToneMapping;
  renderer.shadowMap.enabled = false;
  const [gltf, listed, manifest, sets] = await Promise.all([
    loadGLB(file(pack.glb)), json(file(pack.materialsFile)), json(file(pack.light)), json(`${TEXTURES}textures.json`),
  ]);
  const drawn = new Set();
  gltf.scene.traverse((o) => { if (o.isMesh) drawn.add(o.material.name); });
  const spec = materialsOf(pack, listed, drawn);
  const lightFile = (rel) => new URL(rel, file(pack.light)).href;
  const uploads = makeUploads(renderer), rig = new LightRig(renderer, manifest, lightFile, tier, uploads);
  await rig.loadProbes();

  const root = gltf.scene;
  checkGround(pack, (n) => root.getObjectByName(n));
  for (const n of pack.ground?.hide ?? []) root.getObjectByName(n).removeFromParent();
  root.updateMatrixWorld(true);
  const anchors = {}, toggles = {}, places = {};
  root.traverse((o) => {
    if (o.name.startsWith(pack.anchors.prefix)) anchors[o.name] = o;
    if ('default_visible' in o.userData) { toggles[o.name] = o; o.visible = Boolean(o.userData.default_visible); }
  });
  const at = (n) => { if (!anchors[n]) throw new Error(`room pack ${pack.id}: anchor ${n} is not in the GLB`); return anchors[n].getWorldPosition(new THREE.Vector3()); };
  const frameBox = new THREE.Box3().setFromPoints([at(pack.anchors.frameMin), at(pack.anchors.frameMax)]);
  if (frameBox.min.y < -0.25) frameBox.min.y = -0.25;

  const box = pack.interior;
  const shared = {
    ...rig.shared, ...contactUniforms(),
    occ: { value: Array.from({ length: OCC }, () => new THREE.Vector4(0, 0, 0, 0)) }, occBound: { value: new THREE.Vector4(0, 0, 0, 0) },
    sunDir: { value: new THREE.Vector3(0, 1, 0) }, sunColor: { value: new THREE.Vector3() },
    tEnv: { value: null }, envPos: { value: new THREE.Vector3(...box.eye) }, envLo: { value: new THREE.Vector3(...box.lo) }, envHi: { value: new THREE.Vector3(...box.hi) }, envGain: { value: 0 }, cutSide: { value: new THREE.Vector2() },
    time: { value: 0 }, mistTop: { value: pack.mistTop ?? -99 }, tCloud: { value: null }, snowLies: { value: 0 }, framePx: { value: new THREE.Vector2(1, 1) },
  };
  const lib = new MaterialLibrary(spec, shared, { base: TEXTURES, sets, small: tier.name === 'phone', max: tier.max, aniso: Math.min(8, renderer.capabilities.getMaxAnisotropy()), put: (t) => uploads.put(t) });

  const unbaked = new Set(pack.unbaked ?? []);
  // the light baked on a turning part is right only the way it was drawn: turned, a back seen in the sun would be black
  const turns = new Set();
  for (const { node } of Object.values(pack.swivel ?? {})) root.getObjectByName(node)?.traverse((o) => turns.add(o));
  const fine = Object.keys(spec).filter((k) => spec[k].fine);
  const shells = [];
  root.traverse((o) => {
    if (!o.isMesh) return;
    const name = o.material.name;
    o.material = lib.get(name, 'uv1' in o.geometry.attributes && !unbaked.has(name) && !turns.has(o));
    if (spec[name].glass || spec[name].crystal) o.renderOrder = 4;
    // half-clear wires still keep what is behind them from being drawn later: those listed first lie deeper
    if (spec[name].fine) o.renderOrder = 1 + fine.indexOf(name) / fine.length;
    if (spec[name].shell) shells.push(o);
  });
  const turf = [];
  for (const o of shells) {
    const { material, layers } = lib.shell(o.material.name, tier.shells);
    const g = new THREE.InstancedBufferGeometry();
    g.index = o.geometry.index; for (const k in o.geometry.attributes) g.setAttribute(k, o.geometry.attributes[k]);
    g.instanceCount = layers;
    const m = new THREE.Mesh(g, material);
    m.name = `${o.name}_Pile`; m.frustumCulled = false; m.raycast = () => {};
    o.add(m);
    if (spec[o.material.name].shell === 'grass') turf.push(m);
  }
  const strip = () => { for (const m of turf) m.visible = false; };
  if (notes?.bare) strip(); else notes?.onBare(strip);
  scene.add(root);

  // places: an anchor name, { anchor, offset } in the anchor's axes, or { at, yawDeg }
  for (const [place, spec0] of Object.entries(pack.places)) {
    const s = typeof spec0 === 'string' ? { anchor: spec0 } : spec0;
    const o = new THREE.Object3D();
    if (s.at) { o.name = `Place_${place}`; o.position.set(...s.at); o.rotation.y = THREE.MathUtils.degToRad(s.yawDeg); root.add(o); }
    else {
      const a = anchors[s.anchor];
      if (!a) throw new Error(`room pack ${pack.id}: place "${place}" names a missing anchor ${s.anchor}`);
      o.name = `${a.name}+`; o.position.set(...(s.offset ?? [0, 0, 0])); a.add(o);
    }
    places[place] = o;
  }
  // turning parts of a chair that rise with their seat (size.js)
  for (const { node, lift } of Object.values(pack.swivel ?? {})) {
    const o = lift && root.getObjectByName(node);
    if (o) o.position.y += lift;
  }
  root.updateMatrixWorld(true);

  function frameOf(place, kind) {
    if (kind === 'stand') {
      const s = pack.walk?.stand?.[place], face = pack.walk?.face?.[place];
      if (!s || !Number.isFinite(face)) throw new Error(`room pack ${pack.id}: stand place ${place} needs walk.stand and walk.face`);
      return { origin: [s[0], 0, s[1]], yawDeg: face };
    }
    const o = places[place];
    if (!o) throw new Error(`room pack ${pack.id}: seat place ${place} is not in places`);
    const z = new THREE.Vector3(0, 0, 1).transformDirection(o.matrixWorld);
    return { origin: o.getWorldPosition(new THREE.Vector3()).toArray(), yawDeg: THREE.MathUtils.radToDeg(Math.atan2(z.x, z.z)) };
  }

  for (const [name, pull] of Object.entries(pack.pulls ?? {})) {
    const o = root.getObjectByName(name), on = root.getObjectByName(pull.on);
    if (!o || !on) throw new Error(`room pack ${pack.id}: places.${pull.place}.before names a missing node, ${o ? pull.on : name}`);
    // the model's nodes need not have their origin where the thing is
    const box = new THREE.Box3().setFromObject(o), under = new THREE.Box3().setFromObject(on), at = box.getCenter(new THREE.Vector3());
    const by = new THREE.Vector3(...pulledAt(at.toArray(), frameOf(pull.place, 'seat'), pull)).sub(at);
    for (const k of ['x', 'z']) by[k] = THREE.MathUtils.clamp(by[k], under.min[k] - box.min[k] + EDGE, under.max[k] - box.max[k] - EDGE);
    const from = o.getWorldPosition(new THREE.Vector3());
    o.position.copy(o.parent.worldToLocal(from.add(by)));
    o.updateMatrixWorld(true);
  }

  const door = makeDoor(root, lib);

  const props = buildProps(pack, { root, scene, lib, frameOf, own: await ownShapes(pack) });
  for (const s of Object.values(pack.states)) for (const [list, usual] of [[s.show, false], [s.hide, true]]) for (const n of list ?? []) {
    const p = props[n.replace(/^Prop_/, '')]?.object;
    if (p) { p.userData.default_visible = p.visible = usual; toggles[n] = p; }
  }
  const veil = makeVeil();
  const quilt = makeQuilt(root, lib, toggles.Prop_bookBed, veil.put);
  const photos = pack.photos ? makePhotos(pack, root, lib) : null;
  const keepsakes = pack.keepsakes ? makeKeepsakes(pack, root, lib) : null;
  const clock = makeClockFace(root, lib, pack.clockFace ?? {});
  const calendar = makeCalendarPage(root, lib, pack.calendarFace ?? {});

  const sky = pack.ground ? makeGround(renderer, pack.ground, shared, lib) : makeSky(renderer, { share: tier.sky, every: tier.skyEvery, ...pack.cloudSea });
  scene.add(sky.object);
  const mist = pack.mist ? makeMist(pack.mist, sky) : null;
  if (mist) scene.add(mist);
  const fall = makeFall(tier.name === 'phone' ? 1300 : 1900, pack.fall.area, new THREE.Box3(new THREE.Vector3(...pack.fall.shelter.lo), new THREE.Vector3(...pack.fall.shelter.hi)));
  scene.add(...fall.objects);

  // before the steam: it may rise from a food
  checkMeal(pack);
  const meal = pack.meal ? makeMeal(pack, { root, lib }) : null;

  // hot drinks among the props, and what pack.json names besides
  const contact = makeContact(pack, { root, shared, props: Object.values(props).map((q) => q.object), seats: Object.values(places) });
  const steam = makeSteam([
    ...Object.values(props).filter((p) => p.steam).map((p) => ({ node: p.object, at: p.steam })),
    ...(pack.steam ?? []).map((s) => ({ ...s, node: root.getObjectByName(s.node) ?? (() => { throw new Error(`room pack ${pack.id}: steam names ${s.node}, not in the GLB`); })() })),
  ], shared);
  scene.add(...steam.objects);
  if (lib.screenUniforms) lib.screenUniforms.screenTex.value = makeDesktop(words?.chat);

  // the room's reflection of itself, taken again when the light has changed
  const envTarget = new THREE.WebGLCubeRenderTarget(tier.env, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
  const envCam = new THREE.CubeCamera(0.05, 80, envTarget);
  envCam.position.set(...box.eye);
  scene.add(envCam);
  let character = null, envDue = false;
  function takeEnv() {
    const hide = [character?.group, mist, ...fall.objects, ...steam.objects, ...shells.map((o) => o.children.at(-1))].filter((o) => o?.visible);
    hide.forEach((o) => { o.visible = false; });
    shared.tEnv.value = null; shared.envGain.value = 0;
    // bulbs a few texels wide would come back as blotches
    lib.setGlow((l) => (glowNow[l] ?? 0) * (pack.sparks?.includes(l) ? 0.12 : 1));
    sky.mirror(true); shared.mistTop.value = -99;
    envCam.update(renderer, scene);
    sky.mirror(false); shared.mistTop.value = pack.mistTop ?? -99;
    lib.setGlow((l) => glowNow[l] ?? 0);
    shared.tEnv.value = envTarget.texture; shared.envGain.value = 1;
    hide.forEach((o) => { o.visible = true; });
  }

  const postfx = makeStudioPost(renderer, { samples: tier.samples });
  const film = postfx.uniforms;

  // ---- looks, weather, states ----
  const nodes = new Set(['Snowfall', 'Rainfall']);
  scene.traverse((o) => nodes.add(o.name));
  const floorOf = (o) => { if (!o) return null; const p = o.getWorldPosition(new THREE.Vector3()); return [p.x, p.z]; };
  checkRoom(pack, {
    layers: Object.keys(manifest.layers), toggles: Object.keys(toggles), nodes,
    // the anchor of the GLB: an offset from it is on purpose
    seatAt: (place) => floorOf(pack.places[place]?.offset ? places[place].parent : places[place]), originOf: (name) => floorOf(root.getObjectByName(name)),
  });
  // taken once, as drawn: the walker turns these nodes (locomotion.js); `out`: rad from facing the place
  const swivels = Object.fromEntries(Object.entries(pack.swivel ?? {}).map(([place, S]) => {
    const node = root.getObjectByName(S.node), at = floorOf(node), [x, z] = pack.walk.stand[place];
    const toStand = Math.atan2(x - at[0], z - at[1]) - THREE.MathUtils.degToRad(frameOf(place).yawDeg);
    const out = S.outDeg !== undefined ? THREE.MathUtils.degToRad(S.outDeg) : Math.atan2(Math.sin(toStand), Math.cos(toStand));
    return [place, { node, rest: node.quaternion.clone(), out, drawn: S.drawn === 'out' ? out : 0 }];
  }));
  const loose = (o) => { for (let q = o; q; q = q.parent) if (!q.visible || q.name.startsWith('Prop_') || toggles[q.name]) return true; return false; };
  const near = piecesNear(root, Object.keys(pack.walk.stand).filter((place) => places[place]).map((place) => floorOf(places[place])), pack.walk.floorY, (o) => !loose(o));
  // seats at a desk
  const high = new Set(Object.keys(pack.walk.stand).filter((place) => places[place] && highAhead(place)));
  function highAhead(place) {
    const [x, z] = floorOf(places[place]), yaw = THREE.MathUtils.degToRad(frameOf(place).yawDeg), [s, c] = [Math.sin(yaw), Math.cos(yaw)];
    const ray = new THREE.Raycaster();
    ray.far = AHEAD.from - AHEAD.high;
    return AHEAD.along.some((d) => AHEAD.across.some((a) => {
      ray.set(new THREE.Vector3(x + s * d + c * a, pack.walk.floorY + AHEAD.from, z + c * d - s * a), new THREE.Vector3(0, -1, 0));
      return ray.intersectObjects(near, false).length > 0;
    }));
  }
  // seats that cannot be left close by: something beside the way to the stand point, such as an arm of the chair
  // (an arm the way goes straight through has nothing beside it: it is asked for first; what is lain on has none)
  const narrow = new Map(Object.keys(pack.walk.stand).filter((place) => places[place] && !swivels[place])
    .map((place) => [place, pack.walk.perch?.[place] ? null : armBeside(place)]).filter(([place, arm]) => arm || !clearBeside(place)));
  /** The arm of the chair on the way off a seat: { top: m over the seat, from, to: m from the middle of it, out: m free to stand farther out than the stand point }; null where there is none that can be got over. */
  function armBeside(place) {
    const [x, z] = floorOf(places[place]), [sx, sz] = pack.walk.stand[place], d = Math.hypot(sx - x, sz - z), [u, v] = [(sx - x) / d, (sz - z) / d];
    const seat = places[place].getWorldPosition(new THREE.Vector3()).y, ray = new THREE.Raycaster(), down = new THREE.Vector3(0, -1, 0);
    const here = piecesNear(root, [[x, z], [sx, sz]], pack.walk.floorY, (o) => !loose(o));
    ray.far = AHEAD.from;
    let top = 0, from = Infinity, to = 0;
    for (let r = ARM.along[0]; r < Math.min(d, ARM.along[1]); r += ARM.step) {
      ray.set(new THREE.Vector3(x + u * r, pack.walk.floorY + AHEAD.from, z + v * r), down);
      const y = ray.intersectObjects(here, false)[0]?.point.y ?? 0;
      if (y < seat + ARM.over[0]) continue;
      top = Math.max(top, y - seat); from = Math.min(from, r); to = r;
    }
    if (!to || top > ARM.over[1]) return null;
    const ahead = new THREE.Vector3(u, 0, v);
    ray.far = ARM.out + ARM.clear;
    const free = Math.min(ray.far, ...ARM.wide.flatMap((a) => BESIDE.up.map((h) => {
      ray.set(new THREE.Vector3(sx - v * a, pack.walk.floorY + h, sz + u * a), ahead);
      return ray.intersectObjects(here, false)[0]?.distance ?? ray.far;
    })));
    return { top, from, to, out: Math.max(0, free - ARM.clear) };
  }
  function clearBeside(place) {
    const [x, z] = floorOf(places[place]), [sx, sz] = pack.walk.stand[place], d = Math.hypot(sx - x, sz - z), [u, v] = [(sx - x) / d, (sz - z) / d];
    const ray = new THREE.Raycaster();
    ray.far = BESIDE.far;
    return !BESIDE.along.filter((r) => r < d).some((r) => BESIDE.up.some((h) => [-1, 1].some((side) => {
      ray.set(new THREE.Vector3(x + u * r, pack.walk.floorY + h, z + v * r), new THREE.Vector3(-v * side, 0, u * side));
      return ray.intersectObjects(near, false).length > 0;
    })));
  }
  const looks = expandLooks(pack.looks);
  let look = null, lookName = null, skyNow = null, stateFlags = [], glowFrom = {}, glowNow = {}, first = true;
  const v3 = (c) => [c.r, c.g, c.b];
  // colours and numbers on the way to those of the new look, at the pace of the light
  const glides = new Map();
  function glide(slot, goal, instant) {
    const v = slot.value;
    if (instant) { if (typeof v === 'number') slot.value = goal; else v.copy(goal); glides.delete(slot); } else glides.set(slot, goal);
  }
  function tickGlides(dt) {
    const k = 1 - Math.exp(-dt * 3.2);
    for (const [slot, goal] of glides) {
      const v = slot.value;
      if (typeof v === 'number') { slot.value = v + (goal - v) * k; if (Math.abs(goal - slot.value) < 1e-3) { slot.value = goal; glides.delete(slot); } continue; }
      v.lerp(goal, k);
      const off = v.isColor ? Math.abs(v.r - goal.r) + Math.abs(v.g - goal.g) + Math.abs(v.b - goal.b) : v.distanceTo(goal);
      if (off < 1e-3) { v.copy(goal); glides.delete(slot); }
    }
  }
  // a layer whose lamps hang on something is out while that is put away
  const lit = (layer) => { const n = pack.layerNeeds?.[layer]; return !n || root.getObjectByName(n).visible; };

  function applyLight(instant = false) {
    if (!look) return;
    const w = {};
    for (const [n, [hex, k]] of Object.entries(look.light)) w[n] = v3(new THREE.Color(hex)).map((v) => v * k);
    const on = Object.assign({}, ...stateFlags.map((f) => pack.states[f].light ?? {}));
    for (const [n, [hex, k]] of Object.entries(on)) w[n] = v3(new THREE.Color(hex)).map((v) => v * k);
    for (const n of Object.keys(w)) if (!lit(n)) delete w[n];
    glowFrom = { ...glowNow };
    rig.set(w, look.sunLayer ?? null, instant || first, new THREE.Vector3(...look.sunDir).normalize().y).then(() => { first = false; });
    if (lib.screenUniforms) lib.screenUniforms.power.value = on.monitor ? look.screen : 0;
  }
  rig.onChange = () => {
    const g = look.glow;
    // a group this look does not name is out
    for (const k of Object.keys({ ...glowFrom, ...g })) glowNow[k] = (glowFrom[k] ?? g[k]) + ((g[k] ?? 0) - (glowFrom[k] ?? g[k])) * rig.t;
    for (const n of Object.keys(glowNow)) if (!lit(n)) glowNow[n] = 0;
    lib.setGlow((l) => glowNow[l] ?? 0);
    envDue = true;
  };

  function setLook(name, instant = false) {
    if (!pack.looks[name]) throw new Error(`room pack ${pack.id}: no look "${name}"`);
    lookName = name;
    look = composeLook(pack, looks, name, skyNow);
    const now = instant || first;
    if (first) { const [x, z] = look.sky.moor ?? [0, 0]; sky.moor(x, z); }
    const u = sky.uniforms, s = look.sky;
    for (const k of ['zenith', 'horizon', 'abyss', 'cloudLit', 'cloudShade', 'sunGlow']) glide(u[k], new THREE.Color(s[k]).multiplyScalar(s.gain ?? 1), now);
    glide(u.cover, s.cover, now); glide(u.stars, s.stars ?? 0, now); glide(u.starFloor, s.starFloor ?? 0, now); glide(u.relief, s.relief ?? 0, now); glide(u.ramp, new THREE.Vector2(...(s.ramp ?? [1, 1])), now);
    sky.look?.(look, (uniform, colour) => glide(uniform, colour, now), skyNow?.shares.snow);
    if (now) sky.renew();
    const sun = new THREE.Vector3(...look.sunDir).normalize();
    glide(u.sunDirS, sun, now);
    shared.sunDir.value.copy(sun);
    const sl = look.sunLayer && look.light[look.sunLayer];
    if (sl) shared.sunColor.value.set(...v3(new THREE.Color(sl[0]))).multiplyScalar(sl[1]); else shared.sunColor.value.set(0, 0, 0);
    for (const m of fall.objects) m.material.uniforms.tint.value.set(look.fallColor).multiplyScalar(look.fallGain ?? 1);
    if (lib.glassUniforms) { lib.glassUniforms.mist.value.set(...v3(new THREE.Color(s.horizon))).multiplyScalar((s.gain ?? 1) * 0.8); lib.glassUniforms.snow.value = skyNow?.shares.snow ?? 0; lib.glassUniforms.wet.value = skyNow?.shares.rain ?? 0; }
    const f = look.film;
    for (const k of ['exposure', 'bloom', 'vignette', 'contrast', 'saturation']) glide(film[k], f[k], now);
    glide(film.balance, new THREE.Vector3(...(f.balance ?? [1, 1, 1])), now); glide(film.lift, new THREE.Vector3(...(f.lift ?? [0, 0, 0])), now);
    applyLight(instant);
    return look;
  }

  // a node whose wall is cut away learns of it now and shows it when the wall is back
  const show = (o, on, gently = false) => { if (quilt?.want(o.name, on, gently)) return; if ('cutWas' in o.userData) o.userData.cutWas = on; else veil.put(o, on, gently); };

  /** Puts the room in these states, little by little if `gently`, and gives back those it was in. */
  function setState(flags, gently = false) {
    const was = stateFlags;
    const vis = {};
    for (const f of flags) {
      const s = pack.states[f];
      if (!s) throw new Error(`room pack ${pack.id}: no state "${f}"`);
      for (const n of s.show ?? []) vis[n] = true;
      for (const n of s.hide ?? []) vis[n] = false;
    }
    for (const s of Object.values(pack.states)) {
      for (const n of [...(s.show ?? []), ...(s.hide ?? [])]) if (toggles[n]) show(toggles[n], vis[n] ?? Boolean(toggles[n].userData.default_visible), gently);
    }
    const key = flags.join();
    if (key !== stateFlags.join()) { stateFlags = [...flags]; applyLight(); }
    return was;
  }

  let decorOn = [];
  function applyDecor(names) {
    decorOn = [...names];
    const on = new Set(names.flatMap((n) => pack.decorations[n].show ?? []));
    for (const d of Object.values(pack.decorations ?? {})) for (const n of d.show ?? []) {
      const o = root.getObjectByName(n);
      if (!o) throw new Error(`room pack ${pack.id}: decorations name ${n}, not in the GLB`);
      show(o, on.has(n));
    }
  }
  function setSky(next, refreshLook = true) {
    skyNow = next;
    applyDecor(next.decorations);
    sky.season?.(next.season);
    const S = pack.snowCover;
    if (S) {
      const lies = (S.season?.[next.season] ?? 0) + (next.shares.snow ?? 0) >= S.from;
      shared.snowLies.value = lies ? 1 : 0;
      for (const n of S.show) show(root.getObjectByName(n), lies);
      // what has a season of its own is only taken away here
      for (const n of S.hide ?? []) if (lies || !Object.values(pack.decorations ?? {}).some((d) => d.show?.includes(n))) show(root.getObjectByName(n), !lies);
    }
    if (refreshLook && lookName) setLook(lookName);
  }

  // ---- walls give way when the camera goes round behind them ----
  const cut = (pack.cutaway ?? []).map((c) => ({ ...c, nodes: c.nodes.map((n) => root.getObjectByName(n) ?? scene.getObjectByName(n)).filter(Boolean), off: false }));
  // a cup taken off the sill stays in sight when the wall goes; a held prop keeps its parent, only its place changes
  const rests = new Map(Object.values(props).map((q) => [q.object, q.rest?.position]));
  const carried = (n) => { const at = rests.get(n); return Boolean(at) && n.position.distanceToSquared(at) > 1e-6; };
  const cutNodes = [...new Set(cut.flatMap((c) => c.nodes))];
  const past = (c, p) => (c.axis === 'x' ? p.x > c.beyond : p.z < c.beyond);
  function cutaway(camera) {
    for (const c of cut) {
      c.off = past(c, camera.position);
      shared.cutSide.value[c.axis === 'x' ? 'x' : 'y'] = c.off ? 1 : 0;
    }
    for (const n of cutNodes) {
      const gone = cut.some((c) => c.off && c.nodes.includes(n)), off = gone && !carried(n) && !n.userData.sought;
      // with the wall at once; by itself, as it is taken or put back, little by little
      const gently = gone && Boolean(n.userData.wallGone);
      n.userData.wallGone = gone;
      if (off === 'cutWas' in n.userData) continue;
      if (off) { n.userData.cutWas = veil.wanted(n); veil.put(n, false, gently); }
      else { veil.put(n, n.userData.cutWas, gently); delete n.userData.cutWas; }
    }
  }

  let time = 0, held = null, fallShown = true;
  const NONE = { rain: 0, snow: 0 };
  const eye = new THREE.Vector3(...box.eye);
  function update(dt, camera) {
    if (held === null) time += dt;
    shared.time.value = time;
    sky.uniforms.time.value = time;
    camera.updateMatrixWorld();
    cutaway(camera);
    veil.tick(dt);
    sky.tend?.(camera);
    rig.tick(dt);
    tickGlides(dt);
    for (const { object: o, rest, shade } of Object.values(props)) {
      if (!shade) continue;
      const left = 1 - Math.min(1, o.position.distanceTo(rest.position) / 0.05);
      // what it lay on is gone with the wall
      shade.visible = o.visible && o.parent === scene && left > 0 && !o.userData.wallGone;
      shade.material.uniforms.gain.value = left * veil.share(o);
    }
    if (character) {
      const on = character.group.visible;
      if (on) { character.touch?.(contact, shared.occ.value, shared.occBound.value); character.tick?.(dt, renderer, camera, rig); } else shared.occBound.value.w = shared.sink.value.w = 0;
    }
    steam.update(dt, !stateFlags.includes('sleeping'));
    fall.update(time, camera, renderer, (fallShown && skyNow?.shares) || NONE, camera.position.distanceTo(eye));
    if (envDue && !rig.dirty && !glides.size) { envDue = false; takeEnv(); }
    uploads.tick();
    sky.render(camera);
    shared.tCloud.value = sky.picture();
    renderer.getDrawingBufferSize(shared.framePx.value);
  }

  // three uploads pictures and shapes again by itself; what was drawn once into a target is gone
  renderer.domElement.addEventListener('webglcontextrestored', () => { sky.restore(); rig.restore(); envDue = true; });

  const pictures = lib.loaded(), programs = Promise.all([postfx.prepare(scene, camera), sky.prepare(), rig.prepare()]), scenery = Promise.all([pictures, programs, Promise.race([rig.lit, new Promise((r) => { setTimeout(r, LIGHT_MS); })])]);
  scenery.catch(() => {});
  scenery.then(() => veil.ready([...new Set([...Object.values(toggles), ...cutNodes.filter((n) => rests.has(n)), ...(character?.worn ?? [])])], () => postfx.prepare(scene, camera))).catch(() => {});
  rig.prefetch();

  // for measuring and for trying values from the console
  window.__studio = { door, quilt, rig, lib, film, shared, sky, fall, tier, renderer, camera, look: () => look, glow: () => ({ ...glowNow }), toggles, scene, get character() { return character; } };

  const table = () => (skyNow?.season && pack.lookBySeason?.[skyNow.season]) || pack.lookByHour;
  const findMaterials = new Map();
  const findMaterial = (spec) => {
    const key = JSON.stringify(spec);
    if (!findMaterials.has(key)) findMaterials.set(key, lib.surface(spec, false));
    return findMaterials.get(key);
  };
  // out of sight until it is placed: a prop a slot can be given (core/props.js)
  function unplaced(made) {
    made.object.visible = false;
    scene.add(made.object);
    return { ...made, rest: { position: new THREE.Vector3(), quaternion: new THREE.Quaternion() }, clear: 0, remove: () => scene.remove(made.object) };
  }
  /** A find of finds.js. */
  const find = (shape) => unplaced(makeFind(shape, findMaterial));
  /** The parcel of parcel.js. */
  const parcel = () => unplaced(makeParcel(findMaterial));
  /** A card of the shelf, to be held: { icon } or { photo: url }. */
  const card = (item) => unplaced(makeHeldCard(pack, lib, item));

  /** What is on the floor now, to find room on it: openfloor.js. */
  const floorNow = (body) => surveyFloor(root, pack.walk.floorY, body,
    Object.entries(pack.props ?? {}).filter(([, p]) => p.under).map(([name]) => props[name].object));

  /**
   * Where a find put in place of a shelf card rests: a card is thin and may stand clear of the board, so
   * the find goes back from it to where something is under it and nothing is in its way. Without such a
   * spot it stays where the card stood.
   */
  function onShelf(prop, { position, quaternion }) {
    const size = new THREE.Box3().setFromObject(prop.object.clone()).getSize(new THREE.Vector3());
    const back = new THREE.Vector3(0, 0, -1).applyQuaternion(quaternion), across = new THREE.Vector3(1, 0, 0).applyQuaternion(quaternion);
    const solid = [];
    root.updateMatrixWorld(true);
    root.traverseVisible((o) => { if (o.isMesh && !o.isInstancedMesh && !keepsakes?.board.getObjectById(o.id)) solid.push(o); });
    const column = new THREE.Box3().setFromPoints([position, position.clone().addScaledVector(back, BEHIND_CARD + size.z)]).expandByScalar(size.x);
    column.min.y = position.y - 0.06; column.max.y = position.y + LOOK_FROM;
    const near = within(solid, column), ray = new THREE.Raycaster();
    ray.far = LOOK_FROM + 0.06;
    // from high up: a ray that starts inside a book does not see it
    const under = (x, d) => {
      ray.set(position.clone().addScaledVector(across, x).addScaledVector(back, d).setY(position.y + LOOK_FROM), new THREE.Vector3(0, -1, 0));
      return ray.intersectObjects(near, false)[0]?.point.y ?? -Infinity;
    };
    for (let d = 0; d <= BEHIND_CARD; d += 0.01) {
      const floor = under(0, d);
      if (floor < position.y - 0.06 || floor > position.y + ABOVE_CARD) continue;
      const clear = [-0.35, 0, 0.35].every((i) => [-0.35, 0, 0.35].every((k) => under(i * size.x, d + k * size.z) < floor + 0.006));
      if (clear) return { position: position.clone().addScaledVector(back, d).setY(floor), quaternion };
    }
    return { position, quaternion };
  }

  /**
   * The top of the wall that has the window, over the window: { at, out, along } as makeVisit() takes them, or null.
   * It is over the window, not at it: from across the room curtains and the season's tree stand before the glass.
   */
  function perch() {
    const c = cut.find((q) => q.nodes.some((n) => n.name === 'Window')), glass = root.getObjectByName('Window');
    const walls = c?.nodes.filter((n) => /^Walls_/.test(n.name)) ?? [];
    if (!glass || !walls.length) return null;
    root.updateMatrixWorld(true);
    const wide = new THREE.Box3().setFromObject(glass), mid = wide.getCenter(new THREE.Vector3()), wall = new THREE.Box3();
    for (const w of walls) wall.expandByObject(w);
    const [k, l] = c.axis === 'x' ? ['x', 'z'] : ['z', 'x'], ray = new THREE.Raycaster(), tops = [];
    for (let v = wide.min[k] - 0.3; v <= wide.max[k] + 0.3; v += 0.02) {
      ray.set(new THREE.Vector3().copy(mid).setY(wall.max.y + 1).setComponent(k === 'x' ? 0 : 2, v), new THREE.Vector3(0, -1, 0));
      const hit = ray.intersectObjects(walls, true)[0];
      if (hit) tops.push([v, hit.point.y]);
    }
    if (!tops.length) return null;
    const y = Math.max(...tops.map((q) => q[1])), flat = tops.filter((q) => q[1] > y - 0.01).map((q) => q[0]);
    const out = new THREE.Vector3(), along = new THREE.Vector3();
    out[k] = Math.sign(c.beyond); along[l] = 1;
    // clear of the curtain, on the side of whoever looks at the room: straight over the window a roof may stand behind it
    mid[l] = Math.min(wide.max[l] + 0.3, wall.max[l] - 0.35);
    return { at: mid.clone().setY(y).setComponent(k === 'x' ? 0 : 2, (Math.min(...flat) + Math.max(...flat)) / 2).toArray(), out: out.toArray(), along: along.toArray() };
  }
  const birds = new Map();   // shape → made once: another of its kind is the same one again
  /** A bird of birds.js, out of sight until it is shown: { ...makeBird(), shown, remove }. It goes with the wall it sits on. */
  function bird(kind) {
    const had = birds.get(kind);
    if (had) { scene.add(had.held); return had; }
    const made = makeBird(kind, findMaterial), held = new THREE.Group();
    held.name = 'Bird'; held.add(made.object); made.object.visible = false;
    scene.add(held);
    cut.find((q) => q.nodes.some((n) => n.name === 'Window'))?.nodes.push(held); cutNodes.push(held);
    const it = { ...made, held, shown: () => held.visible && made.object.visible, remove: () => { scene.remove(held); made.object.visible = false; } };
    birds.set(kind, it);
    return it;
  }

  return {
    onShelf,
    find, parcel, card, floorNow,
    perch,
    bird,
    /** Until then it can be furnished but not drawn. */
    ready: scenery, pictures, programs,
    /** How often the light map had to be drawn again, and pictures handed to the GPU another way. */
    redone: () => [rig.redone, uploads.again, uploads.tried.join(' ')],
    kept: () => `画像の読み方 ${readAs}\n${keptLine()}${turf.length ? `\n芝の立体: ${turf[0].visible ? 'あり' : 'なし（画素が少ないため）'}` : ''}`,
    root, door, quilt, anchors, places, swivels, narrow, high, frameOf, frameBox, props, photos, keepsakes, postfx, tier,
    // on its way out it is served no more: another plan would fill the plates again
    meal: meal && { ...meal, set: (left) => { meal.set(left); veil.renew(meal.node); }, shown: () => meal.shown() && veil.wanted(meal.node), steaming: () => steam.under(meal.node) },
    pace, ease: pace && tier.name === 'phone' ? makeEase() : null, stall: pace && tier.name === 'phone' ? makeStall() : null, parts: pace && makeParts({ scene, sky, postfx, pace }),
    lookForHour(h) { const t = table(); let hit = t.at(-1); for (const e of t) if (h >= e[0]) hit = e; return hit[1]; },
    hourForLook: (name) => table().find(([, l]) => l === name)?.[0] ?? null,
    setLook, setState, setSky, update,
    /** Shows or hides an object: at once, or little by little. */
    put: veil.put,
    /** The nodes that are away for a camera standing at p. */
    goneFrom: (p) => new Set(cut.filter((c) => past(c, p)).flatMap((c) => c.nodes)),
    applyFog() {},
    showFall(on) { fallShown = on; },
    holdSky(t) { held = t; if (t !== null) time = t; },
    skyState: () => skyNow && { season: skyNow.season, shares: skyNow.shares, decorations: decorOn, shown: { rain: fall.rain.visible, snow: fall.snow.visible, window: fall.rain.visible || fall.snow.visible } },
    setTime({ hour, minute, year, month, day, weekday }) { clock?.set(hour, minute); calendar?.set(year, month, day, weekday); },
    steamOrigins: steam.origins, steamVisibleCount: steam.shown,
    /** The light uniforms for a character's materials, and its body as occluders of the room's light. */
    lighting: { shared, lib, tier },
    setCharacter(c, group) {
      character = { group, touch: c.touch, tick: c.tick, worn: Object.values(c.accessories ?? {}) };
      for (const [n, w] of Object.entries(pack.worn ?? {})) {
        const o = root.getObjectByName(n), a = c.anchors[w.anchor];
        if (!o || !a) throw new Error(`room pack ${pack.id}: worn.${n} needs a node of that name and the character's anchor ${w.anchor}`);
        a.add(o); o.position.set(...w.at); o.rotation.set(...(w.rot ?? [0, 0, 0]).map(THREE.MathUtils.degToRad));
        if (w.armsOver) c.layArmsOver?.(o, w.armsOver);
      }
      if (c.light) { const worn = c.light(shared, lib, tier); return Promise.all([worn, postfx.prepare(group, camera, scene)]); }
      // a figure of the older kind brings materials lit by lamps
      scene.add(new THREE.HemisphereLight('#ffe6c8', '#8a6a50', 1.6));
      return null;
    },
  };
}
