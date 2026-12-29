import * as THREE from 'three';
import { BEND_AXES, channelsOf, checkBends, zonesOf, ridesOf } from './channels.js';
import { repivot } from './pose.js';

// Motion channels of a character, as offsets from its pose. The character pack's "rig" says which
// node each channel turns, about which axis and with which sign, and how far:
//   "parts": { part: { "node": node name, "axes": { axis: [node axis x|y|z, 1 or -1, min, max] } } }
//              "with": a part whose moving ends this one's rest too (an elbow and its arm)
//   "gaze": [x, y]        how far the eyes slide in the face (m) at gaze ±1
//   "mouthOpen": n        the mouth's height scale at mouth.open 1
//   "mouthSad": [x, y]    the mouth's width and curve at mouth.sad, as shares of its own
//   "lidYaw": rad, "lidDepth": n   how the lines of shut eyes lie on the face: turned to its side, and
//                         how far before the middle of the eye, as a share of the eye's depth
//   "pivots": { "seat": anchor name, "stand": anchor name, "lie": anchor name }   where the body turns
//   "head": anchor name   where lines are shown
//   "walk": { "legs": [left, right], "arms": [left, right] }   channels that swing with each step
//   "absent": [channel, ...]   channels a behaviour pack may write though this body has no such part (ears)
//   "twitch": [channel, ...]   small parts that twitch now and then, one or all at a time (ears)
//   "bends": { <zone>: { "from": y, "to": y, "pitch": [min, max], "roll": [...], "yaw": [...] }, "arms": y }
//              a trunk that bends: each zone comes in smoothly between two heights (m, before the
//              character's scale) and everything above goes with it. "arms": the height whose bend the
//              arms follow. The signs are body.*'s. A character module that can bend has bend(angles).
// Channels behaviour packs write: "<part>.<axis>", body.x/y/z (m), body.roll/pitch/yaw (rad),
// eyes.open (0-1, multiplies the pose's), eyes.lid (0-1: a flat upper lid, at 1 down to the middle of the eye), eyes.wink (-1..1: shuts the eye on the side of its sign), gaze.x/y (-1..1), mouth.open (0-1),
// eyes.happy (0-1), eyes.serious (0-1), mouth.sad (0-1), mouth.grin (0-1), blush.boost (0-1),
// "<zone>.pitch|roll|yaw" of bends (rad), "<arm>.ride" for each arm of "walk" (0-1: how far it goes with the top of a trunk that bends, as a hand held to the head
// does, and not with the height "arms").
// Standing, the legs of "walk" are placed on the floor and not on the body, which leans and turns over them, as far as
// "<leg>.plant" (0-1) says: "<leg>.x|z" m out and ahead of where the foot stands at rest, "<leg>.up" m, "<leg>.turn" rad about
// the middle of the foot, "<leg>.tip" rad, up at the toes, "<leg>.rise" m the hips go up without it. locomotion.js writes them; a clip may add to all but "plant".

const UP = new THREE.Vector3(0, 1, 0);
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

const STRETCH = 0.03;   // m the hips rise off a foot before it leaves the floor with them
const SWINGS = 0.03;    // m off the floor, where a leg is free to swing
const KICK = 0.2;       // rad a clip swings one leg further than the other, which takes that foot off the floor
const IN_BACK = 0.8;    // of a turn is made in the back when it sits
const ROUNDED = 0.8;     // of the sole's length lies flat, the rest is round

/**
 * @returns {{ channels: string[], motion: THREE.Group, apply(ch: Record<string, number>, dt?: number): void, rest(): void,
 *   restOf(channel: string): number, tied: { of: string[], are: string[] }[], walk: object, twitch: string[] }}  restOf: a channel's value when nothing sets it
 *   `motion` sits between the placed group and the character's root; put it in the placed group
 */
export function makeRig(character) {
  const R = character.pack.rig;
  const root = character.root;
  const motion = new THREE.Group();
  motion.name = 'Motion';
  const byName = (n) => {
    const o = root.getObjectByName(n);
    if (!o) throw new Error(`character pack ${character.pack.id}: rig node ${n} is not in the GLB`);
    return o;
  };

  const where = `character pack ${character.pack.id}: rig`;
  for (const [kind, name] of Object.entries(R.pivots ?? {})) {
    if (!character.anchors[name]) throw new Error(`${where}.pivots.${kind} names anchor ${name}, not in the GLB`);
  }
  for (const pose of Object.values(character.pack.poses)) {
    if (!R.pivots?.[pose.kind]) throw new Error(`${where}.pivots has no "${pose.kind}" (a pose kind)`);
  }
  if (!character.anchors[R.head]) throw new Error(`${where}.head names anchor ${R.head}, not in the GLB`);
  const partChannels = Object.entries(R.parts).flatMap(([part, spec]) => Object.keys(spec.axes).map((axis) => `${part}.${axis}`));
  for (const [k, pair] of Object.entries({ 'walk.legs': R.walk?.legs, 'walk.arms': R.walk?.arms })) {
    if (!Array.isArray(pair) || pair.length !== 2 || pair.some((c) => !partChannels.includes(c))) throw new Error(`${where}.${k} is [left, right] of its parts' channels`);
  }
  if (!Array.isArray(R.twitch) || R.twitch.some((c) => !partChannels.includes(c))) throw new Error(`${where}.twitch is a list of its parts' channels`);
  for (const [part, spec] of Object.entries(R.parts)) {
    for (const [axis, a] of Object.entries(spec.axes)) {
      const ok = Array.isArray(a) && a.length === 4 && ['x', 'y', 'z'].includes(a[0]) && Math.abs(a[1]) === 1 && a[2] < a[3];
      if (!ok) throw new Error(`${where}.parts.${part}.axes.${axis} is [node axis x|y|z, 1 or -1, min, max]`);
    }
  }
  checkBends(R, where);
  if (R.bends && !character.bend) throw new Error(`${where}.bends: the character module cannot bend this body`);
  const zones = zonesOf(R);
  const parts = Object.entries(R.parts).map(([part, spec]) => {
    const node = byName(spec.node);
    return { part, node, restQ: node.quaternion.clone(), restP: node.position.clone(), axes: Object.entries(spec.axes),
      moved: [part, spec.with].flatMap((q) => Object.keys(R.parts[q]?.axes ?? {}).map((axis) => `${q}.${axis}`)) };
  });
  const blushGlow = new THREE.Color(0xe86878);
  const blushTint = new THREE.Color();
  const eyes = [], highlights = [], blushes = [];
  root.traverse((o) => {
    if (!o.isMesh) return;
    if (character.match.eyeHighlights.test(o.name)) highlights.push({ o, rest: null });
    else if (character.match.eyes.test(o.name)) eyes.push({ o, rest: null, size: new THREE.Vector3() });
    else {
      for (const m of [o.material].flat()) {
        if (character.match.decal.test(m.name) && !blushes.some((b) => b.mat === m)) {
          blushes.push({
            mat: m,
            restColor: m.color ? m.color.clone() : new THREE.Color(0xffffff),
            restEmissive: m.emissive ? m.emissive.clone() : new THREE.Color(0x000000),
            restEmissiveIntensity: m.emissiveIntensity ?? 0,
          });
        }
      }
    }
  });
  // Measure each eye/mouth box in parent-local space before repivoting for scale-independent overlays.
  const makeArcMesh = (w, archY, tubeR, mat, name) => {
    const curve = new THREE.QuadraticBezierCurve3(
      new THREE.Vector3(-w * 0.5, 0, 0),
      new THREE.Vector3(0, archY, 0),
      new THREE.Vector3(w * 0.5, 0, 0),
    );
    const geo = new THREE.TubeGeometry(curve, 14, tubeR, 8, false);
    if (R.stroke) taper(geo, curve, 14, 8, R.stroke);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.name = name;
    mesh.visible = false;
    mesh.renderOrder = 3;
    return mesh;
  };
  // a drawn stroke: full in the middle, running out to a point at both ends
  function taper(geo, curve, along, round, weight) {
    const pos = geo.attributes.position, c = new THREE.Vector3(), w = new THREE.Vector3();
    for (let i = 0; i <= along; i++) {
      curve.getPointAt(i / along, c);
      const k = weight * Math.sqrt(Math.max(0, 1 - Math.abs(2 * i / along - 1) ** 3));
      for (let j = 0; j <= round; j++) {
        const n = i * (round + 1) + j;
        w.fromBufferAttribute(pos, n).sub(c).multiplyScalar(k).add(c); pos.setXYZ(n, w.x, w.y, w.z);
      }
    }
    geo.computeVertexNormals();
  }
  const eyeBox = new THREE.Box3();
  const faceCenterX = 0;
  for (const e of eyes) {
    e.o.geometry.computeBoundingBox();
    eyeBox.copy(e.o.geometry.boundingBox);
    eyeBox.getSize(e.size);
    repivot(e.o);
    e.rest = e.o.position.clone();
    const arcColor = ([e.o.material].flat()[0]?.color ?? new THREE.Color(0x0b0b0b)).clone();
    const arcMat = new THREE.MeshStandardMaterial({
      color: arcColor, roughness: 0.35, metalness: 0, polygonOffset: true, polygonOffsetFactor: -3,
    });
    const w = e.size.x * 1.15;
    const r = Math.max(0.0025, e.size.y * 0.115);
    const side = Math.sign(e.rest.x - faceCenterX) || 1;
    const yaw = side * (R.lidYaw ?? 0.22);
    const depth = e.size.z * (R.lidDepth ?? 0.54);
    e.happyArc = makeArcMesh(w, e.size.y * 0.58, r, arcMat, `${e.o.name}_HappyArc`);
    e.closedArc = makeArcMesh(w * 0.96, -e.size.y * 0.42, r * 0.92, arcMat, `${e.o.name}_ClosedArc`);
    e.brow = makeArcMesh(w * 0.98, 0, r * 0.85, arcMat, `${e.o.name}_Brow`);
    for (const ov of [e.happyArc, e.closedArc, e.brow]) {
      ov.rotation.y = yaw;
      e.o.parent.add(ov);
    }
    e.brow.rotation.z = side * 0.24;
    e.lid = makeArcMesh(e.size.x * 1.3, e.size.y * 0.08, r * 1.05, arcMat, `${e.o.name}_Lid`);
    e.lid.rotation.set(0, yaw, -side * 0.06); e.o.parent.add(e.lid);
    const { position } = e.o.geometry.attributes;
    e.tops = Array.from({ length: position.count }, (_, i) => position.getY(i)); e.cut = 0;
    e.depth = depth;
    e.side = side;
  }
  // what is over the lid is folded down to it
  function lower(e, lid) {
    if (lid === e.cut) return;
    e.cut = lid;
    const pos = e.o.geometry.attributes.position, top = lidOver(e, lid);
    for (let i = 0; i < pos.count; i++) pos.setY(i, Math.min(e.tops[i], top));
    pos.needsUpdate = true;
  }
  const lidOver = (e, lid) => e.size.y * 0.5 * (1 - lid);
  for (const h of highlights) {
    repivot(h.o); h.rest = h.o.position.clone();
    h.o.geometry.computeBoundingBox();
    const eye = eyes.find((e) => e.side === (Math.sign(h.rest.x - faceCenterX) || 1));
    h.under = eye ? Math.max(0, h.rest.y + h.o.geometry.boundingBox.max.y - eye.rest.y) : 0;
  }
  const mouth = byName(R.mouth);
  mouth.geometry.computeBoundingBox();
  const mouthSize = mouth.geometry.boundingBox.getSize(new THREE.Vector3());
  repivot(mouth);
  const mouthRest = mouth.scale.clone();
  const mouthRestPos = mouth.position.clone();
  const mouthRestRotZ = mouth.rotation.z;
  const mouthColor = ([mouth.material].flat()[0]?.color ?? new THREE.Color(0x0b0b0b)).clone();
  const grinGroup = new THREE.Group();
  grinGroup.name = `${mouth.name}_Grin`;
  grinGroup.visible = false;
  const grinShape = new THREE.Shape();
  const gw = mouthSize.x * 1.38;
  const gh = Math.max(mouthSize.y * 2.2, mouthSize.x * 0.58);
  grinShape.moveTo(-gw * 0.5, gh * 0.22);
  grinShape.quadraticCurveTo(0, gh * 0.34, gw * 0.5, gh * 0.22);
  grinShape.quadraticCurveTo(gw * 0.48, -gh * 0.72, 0, -gh * 0.72);
  grinShape.quadraticCurveTo(-gw * 0.48, -gh * 0.72, -gw * 0.5, gh * 0.22);
  const grinBase = new THREE.Mesh(
    new THREE.ShapeGeometry(grinShape, 16),
    new THREE.MeshStandardMaterial({ color: mouthColor, roughness: 0.45, polygonOffset: true, polygonOffsetFactor: -3, side: THREE.DoubleSide }),
  );
  const tongueShape = new THREE.Shape();
  const tw = gw * 0.6;
  const th = gh * 0.42;
  tongueShape.moveTo(-tw * 0.5, -gh * 0.42);
  tongueShape.quadraticCurveTo(0, -gh * 0.42 + th * 0.85, tw * 0.5, -gh * 0.42);
  tongueShape.quadraticCurveTo(0, -gh * 0.72, -tw * 0.5, -gh * 0.42);
  const tongue = new THREE.Mesh(
    new THREE.ShapeGeometry(tongueShape, 12),
    new THREE.MeshStandardMaterial({ color: 0xe38a86, roughness: 0.6, polygonOffset: true, polygonOffsetFactor: -4, side: THREE.DoubleSide }),
  );
  tongue.position.z = 0.0015;
  grinGroup.add(grinBase, tongue);
  grinGroup.position.set(mouthRestPos.x, mouthRestPos.y + mouthSize.y * 0.15, mouthRestPos.z + mouthSize.z * 0.35);
  mouth.parent.add(grinGroup);

  const channels = channelsOf(R), rides = ridesOf(R);

  // the legs that stand on the floor, and where their soles are: the lowest of the body
  const floorY = character.anchors[R.pivots.stand]?.position.y ?? 0;
  const sole = { heel: 0, toe: 0 };
  root.updateMatrixWorld(true);
  const inRoot = new THREE.Matrix4().copy(root.matrixWorld).invert(), toRoot = new THREE.Matrix4(), spot = new THREE.Vector3();
  root.getObjectByName(character.pack.names.body)?.traverse((o) => {
    if (!o.isMesh) return;
    const at = o.geometry.attributes.position;
    toRoot.multiplyMatrices(inRoot, o.matrixWorld);
    for (let i = 0; i < at.count; i++) {
      spot.fromBufferAttribute(at, i).applyMatrix4(toRoot);
      if (spot.y > floorY + 0.03) continue;
      sole.heel = Math.min(sole.heel, spot.z * ROUNDED); sole.toe = Math.max(sole.toe, spot.z * ROUNDED);
    }
  });
  const legs = parts.filter((p) => R.walk.legs.some((c) => c.split('.')[0] === p.part));

  const euler = new THREE.Euler();
  const q = new THREE.Quaternion();
  const pivot = new THREE.Vector3();
  const v = new THREE.Vector3();

  // how far a part is left to itself: 1 at rest, 0 once a clip moves it in earnest
  const idle = (ch, p) => {
    const k = Math.min(1, Math.max(...p.moved.map((c) => Math.abs(ch[c] ?? 0))) / 0.55);
    return 1 - k * k * (3 - 2 * k);
  };

  const on = new THREE.Matrix4(), step = new THREE.Matrix4(), own = new THREE.Matrix4(), one = new THREE.Vector3(1, 1, 1);
  const legAt = new THREE.Vector3(), legTurn = new THREE.Quaternion(), legScale = new THREE.Vector3();
  const move = (x, y, z) => step.makeTranslation(x, y, z), move2 = new THREE.Matrix4();

  // m a foot is off the floor for a leg that a clip only swings
  function kicked(part, ch) {
    const swung = (leg) => Math.abs(ch[`${leg}.swing`] ?? 0), others = legs.filter((l) => l.part !== part).map((l) => swung(l.part)), k = clamp((swung(part) - Math.max(0, ...others)) / KICK, 0, 1);
    return SWINGS * k * k * (3 - 2 * k);
  }

  /** Puts a leg on the floor under a body that has been moved: from where the pose and the clip have it on the body. */
  function plant({ part, node, restP, restQ }, ch) {
    const k = clamp(ch[`${part}.plant`] ?? 0, 0, 1);
    if (!k) return;
    const at = (c) => ch[`${part}.${c}`] ?? 0, tip = at('tip'), x = node.position.x, edge = tip > 0 ? sole.heel : sole.toe;
    // the pose has raised it with the body: here it is raised off the floor
    const raised = Math.max(0, at('up')), up = Math.max(raised, kicked(part, ch));
    legAt.copy(node.position).setY(node.position.y - raised);
    // a foot that is down does not swing
    const aloft = Math.max(0, (ch['body.y'] ?? 0) - at('rise') - STRETCH);
    own.compose(legAt, legTurn.copy(restQ).slerp(node.quaternion, Math.min(1, (up + aloft) / SWINGS)), one);
    let low = 0;
    for (const z of [sole.heel, sole.toe]) low = Math.min(low, v.set(x, floorY, z).applyMatrix4(step.copy(own).multiply(move2.makeTranslation(-restP.x, -restP.y, -restP.z))).y - floorY);
    on.makeTranslation(x + at('x'), floorY + up - low + aloft, at('z'));
    on.multiply(step.makeRotationY(at('turn'))).multiply(move(0, 0, edge)).multiply(step.makeRotationX(-tip)).multiply(move(-x, -floorY, -edge)).multiply(own);
    on.premultiply(step.compose(motion.position, motion.quaternion, one).invert());
    on.decompose(legAt, legTurn, legScale);
    node.position.lerp(legAt, k);
    node.quaternion.slerp(legTurn, k);
  }
  const pivotAt = new THREE.Vector3();
  let pivotSet = false;
  // Secondary damped-spring state for soft ear/body follow-through (organic plush feel)
  let prevRoll = 0, prevY = 0, prevPitch = 0;
  let earLagRoll = 0, earVelRoll = 0;
  let earLagBounce = 0, earVelBounce = 0;
  let earLagPitch = 0, earVelPitch = 0;

  // seated, the hips and the legs stay in the chair: it turns above them
  const inTheBack = (ch) => ({ ...ch, 'body.yaw': (ch['body.yaw'] ?? 0) * (1 - IN_BACK), 'spine.yaw': (ch['spine.yaw'] ?? 0) + (ch['body.yaw'] ?? 0) * IN_BACK });

  // dt: seconds since the last call. With it a change of pivot (a new pose) is eased in, so that
  // a body turn does not jump; without it (rest, a held pose) the pivot is the pose's at once.
  function apply(told, dt) {
    const pose = character.poseState ?? { legPitch: 0, eyesClosed: false, kind: 'stand' };
    const ch = pose.kind === 'seat' && R.bends?.spine ? inTheBack(told) : told;
    const angles = Object.fromEntries(zones.map(([zone, spec]) => [zone, Object.fromEntries(BEND_AXES.map((axis) => {
      const name = `${zone}.${axis}`;
      return [axis, clamp((ch[name] ?? 0) + (pose.rest?.[name] ?? 0), ...spec[axis])];
    }))]));
    // the ears swing after the head, however it is tipped
    const tipped = (axis) => Object.values(angles).reduce((sum, a) => sum + a[axis], ch[`body.${axis}`] ?? 0);
    const curRoll = tipped('roll');
    const curPitch = tipped('pitch');
    const curY = ch['body.y'] ?? 0;
    if (dt !== undefined && dt > 0 && dt < 0.12) {
      const targetLagR = clamp((prevRoll - curRoll) / dt * 0.09, -0.22, 0.22);
      const targetLagB = clamp((prevY - curY) / dt * 0.22, -0.2, 0.2);
      const targetLagP = clamp((prevPitch - curPitch) / dt * 0.08, -0.18, 0.18);
      const k = 120, damp = 14;
      earVelRoll += (k * (targetLagR - earLagRoll) - damp * earVelRoll) * dt;
      earLagRoll += earVelRoll * dt;
      earVelBounce += (k * (targetLagB - earLagBounce) - damp * earVelBounce) * dt;
      earLagBounce += earVelBounce * dt;
      earVelPitch += (k * (targetLagP - earLagPitch) - damp * earVelPitch) * dt;
      earLagPitch += earVelPitch * dt;
      prevRoll = curRoll;
      prevY = curY;
      prevPitch = curPitch;
    } else if (dt === undefined) {
      earLagRoll = earVelRoll = earLagBounce = earVelBounce = earLagPitch = earVelPitch = 0;
      prevRoll = curRoll; prevY = curY; prevPitch = curPitch;
    }
    for (const p of parts) {
      euler.set(0, 0, 0);
      for (const [axis, [nodeAxis, sign, lo, hi]] of p.axes) {
        const rest = pose.rest?.[`${p.part}.${axis}`] ?? 0;
        euler[nodeAxis] += sign * clamp((ch[`${p.part}.${axis}`] ?? 0) + rest * idle(ch, p), lo, hi);
      }
      if (p.part === 'earL') { euler.z += -earLagRoll * 0.65 - earLagBounce * 0.45; euler.x += earLagPitch * 0.55; }
      else if (p.part === 'earR') { euler.z += earLagRoll * 0.65 + earLagBounce * 0.45; euler.x += earLagPitch * 0.55; }
      if (character.match.legs.test(p.node.name)) {
        euler.x += pose.legPitch;
        // short legs turned about the hip stay under the belly: the hip itself comes forward and up
        const bent = -pose.legPitch / (Math.PI / 2), [up, ahead] = R.hipCarry ?? [0, 0];
        p.node.position.set(p.restP.x, p.restP.y + up * bent + Math.max(0, ch[`${p.part}.up`] ?? 0), p.restP.z + ahead * bent);
      }
      p.node.quaternion.copy(p.restQ).multiply(q.setFromEuler(euler));
    }
    const closed = pose.eyesClosed ? 0 : 1;
    const open = clamp((ch['eyes.open'] ?? 1) * closed, 0, 1);
    const happy = clamp(ch['eyes.happy'] ?? 0, 0, 1);
    const serious = clamp(ch['eyes.serious'] ?? 0, 0, 1);
    const lid = clamp(ch['eyes.lid'] ?? 0, 0, 1);
    // a round eye pressed flat reads as a squint: with lidAt it goes over to the closed line early
    const lidAt = R.lidAt ?? 0.05;
    // the line of a shut eye lies in the face, which bulges: carried far to the side it would sink in
    const wink = clamp(ch['eyes.wink'] ?? 0, -1, 1);
    const openOn = (side) => open * (1 - Math.max(0, wink * side));
    const near = R.lidAt ? Math.max(1 - clamp((Math.min(openOn(-1), openOn(1)) - R.lidAt) / 0.35, 0, 1), clamp(happy / 0.35, 0, 1)) : 0;
    const roam = pose.eyesClosed ? 0.3 : 1 - 0.7 * near;
    const gx = clamp(ch['gaze.x'] ?? 0, -1, 1) * R.gaze[0] * roam;
    const gy = clamp(ch['gaze.y'] ?? 0, -1, 1) * R.gaze[1] * roam;
    const showHappyArc = happy > 0.35 && closed === 1;
    const happyPop = Math.min(1, Math.max(0, (happy - 0.3) / 0.45));
    const happyEase = happyPop * happyPop * (3 - 2 * happyPop);
    const browPop = Math.min(1, Math.max(0, (serious - 0.25) / 0.45));
    const browEase = browPop * browPop * (3 - 2 * browPop);
    const shut = (o) => !showHappyArc && (pose.eyesClosed || o <= lidAt);
    for (const e of eyes) {
      const o = openOn(e.side), showClosedArc = shut(o);
      const sy = R.lidAt ? 0.62 + 0.38 * clamp((o - lidAt) / (1 - lidAt), 0, 1) : character.pack.eyesClosedScale + (1 - character.pack.eyesClosedScale) * o;
      const closedWeight = pose.eyesClosed ? 1 : Math.min(1, Math.max(0, (0.08 - o) / 0.08), R.lidAt ? 1 : 0);
      e.o.visible = !showHappyArc && !showClosedArc;
      e.o.scale.y = sy;
      e.o.position.set(e.rest.x + gx, e.rest.y + gy, e.rest.z);
      const ax = e.rest.x + gx;
      const ay = e.rest.y + gy;
      const az = e.rest.z + e.depth;
      e.happyArc.visible = showHappyArc;
      e.happyArc.position.set(ax, ay - e.size.y * (0.18 - 0.05 * happyEase), az);
      e.happyArc.scale.set(0.88 + 0.16 * happyEase, 0.55 + 0.5 * happyEase, 1);
      e.closedArc.visible = showClosedArc;
      e.closedArc.position.set(ax, ay + e.size.y * 0.08, az);
      e.closedArc.scale.set(0.92 + 0.1 * closedWeight, 0.72 + 0.28 * closedWeight, 1);
      if (e.o.visible) lower(e, lid);
      e.lid.visible = e.o.visible && lid > 0.1;
      e.lid.position.set(ax, ay + lidOver(e, lid) * sy, az + 0.001);
      e.lid.scale.set(0.8 + 0.2 * Math.min(1, lid * 2), 1, 1);
      e.brow.visible = serious > 0.35 && !showHappyArc && !showClosedArc;
      e.brow.position.set(ax, ay + e.size.y * 0.56 - serious * e.size.y * 0.06, az + 0.002);
      e.brow.scale.set(0.8 + 0.22 * browEase, 1, 1);
    }
    for (const h of highlights) {
      const o = openOn(Math.sign(h.rest.x - faceCenterX) || 1);
      h.o.visible = !showHappyArc && !shut(o) && o > 0.5;
      h.o.position.set(h.rest.x + gx, h.rest.y + gy - lid * h.under, h.rest.z);
    }
    const grin = clamp(ch['mouth.grin'] ?? 0, 0, 1);
    const sad = clamp(ch['mouth.sad'] ?? 0, 0, 1);
    const m = clamp(ch['mouth.open'] ?? 0, 0, 1);
    const showGrin = grin > 0.35;
    const grinPop = Math.min(1, Math.max(0, (grin - 0.3) / 0.45));
    const grinEase = grinPop * grinPop * (3 - 2 * grinPop);
    mouth.visible = !showGrin;
    mouth.rotation.z = mouthRestRotZ + Math.PI * (sad > 0.35 ? 1 : 0);
    mouth.position.set(mouthRestPos.x, mouthRestPos.y - (sad > 0.35 ? mouthSize.y * 0.25 : 0), mouthRestPos.z);
    const [wide, deep] = sad > 0.35 ? R.mouthSad ?? [1, 1] : [1, 1];
    mouth.scale.set(mouthRest.x * (1 - 0.15 * m) * wide, mouthRest.y * (1 + (R.mouthOpen - 1) * m) * deep, mouthRest.z);
    grinGroup.visible = showGrin;
    grinGroup.scale.set(0.76 + 0.3 * grinEase, 0.52 + 0.54 * grinEase, 1);
    const blushBoost = clamp(ch['blush.boost'] ?? 0, 0, 1);
    for (const b of blushes) {
      if (b.mat.color) b.mat.color.copy(b.restColor).lerp(blushTint.setRGB(b.restColor.r * 1.15, b.restColor.g * 0.72, b.restColor.b * 0.76), blushBoost);
      if (b.mat.emissive) {
        b.mat.emissive.copy(b.restEmissive).lerp(blushGlow, blushBoost);
        b.mat.emissiveIntensity = b.restEmissiveIntensity + blushBoost * 0.42;
      }
    }

    if (zones.length) character.bend(angles, rides.map((c) => clamp(ch[c] ?? 0, 0, 1)));

    // body: turn about the pose's pivot, then shift
    const pivotNode = character.anchors[R.pivots[pose.kind]];
    pivot.copy(pivotNode ? pivotNode.position : v.set(0, 0, 0));
    if (dt === undefined || !pivotSet) pivotAt.copy(pivot);
    else pivotAt.lerp(pivot, 1 - Math.exp(-dt / 0.3));
    pivotSet = true;
    pivot.copy(pivotAt);
    motion.quaternion.setFromEuler(euler.set(ch['body.pitch'] ?? 0, ch['body.yaw'] ?? 0, ch['body.roll'] ?? 0, 'YXZ'));
    motion.position.copy(pivot).sub(v.copy(pivot).applyQuaternion(motion.quaternion))
      .add(v.set(ch['body.x'] ?? 0, ch['body.y'] ?? 0, ch['body.z'] ?? 0));
    if (pose.kind === 'stand') for (const p of legs) plant(p, ch);
  }

  const axesOf = (p) => Object.keys(R.parts[p]?.axes ?? {}).map((axis) => `${p}.${axis}`);
  const tied = [...Object.entries(R.parts).filter(([, s]) => s.with).map(([p, s]) => ({ of: axesOf(s.with), are: axesOf(p) })),
    ...rides.map((c) => ({ of: axesOf(c.split('.')[0]), are: [c] }))];
  return { channels, motion, apply, rest: () => apply({}), restOf: (ch) => (ch === 'eyes.open' ? 1 : 0), tied, walk: R.walk, twitch: R.twitch };
}
