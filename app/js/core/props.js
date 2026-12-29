import * as THREE from 'three';

// Props the character picks up. The room pack builds them and says where they rest and where a hand
// holds them; the character pack names its hands; the behaviour pack says which props it uses, in
// which hand and turned how. Clips move them with channels:
//   "<prop>.hold"                 0 at rest .. 1 in the hand (the prop moves between the two, rising
//                                 by the room pack's "clear" on the way so it does not slide over its place)
//   "<prop>.pitch|yaw|roll"       a turn in the hand, rad, on top of "held"
//   "<prop>.<part>"               the room pack's moving parts of the prop (a cover that opens, say)
// character pack rig.hands: { hand: { anchor, offset?: [x, y, z] } }   the point a hand holds, in the
//   character's own axes (m before its scale)
// behaviour pack motion.props: { slot: { role, hand: a key of rig.hands or "both", held: [x, y, z] deg,
//   parts?: [name], single?: { hand, held, grip: [x, y, z] m } } }
//   a slot holds whichever room prop the activity's way binds to it (roles.js): channels are named
//   by the slot ("<slot>.hold"); "parts" are the part channels its clips may write, and one moves the
//   part only if the bound prop has it (a prop without that part ignores it)
//   "held" turns the prop against the character's body, not its arm: a straight arm turns a lot
//   between a reach and a lift, and the prop would tip with it.
//   "single": how one hand has a prop of both alone, as "<slot>.single" goes 0 .. 1: turned against
//   the chest, which it lies on, with the hand "grip" off its middle
//   "<slot>.steady" 0 .. 1: of a prop of both, the first hand keeps it where it is, whatever the second one does

const TURNS = ['pitch', 'yaw', 'roll'];

/** Throws on behaviour-pack props the room or the character does not have. */
export function checkProps({ behavior, character, room }) {
  const where = `behaviour pack ${behavior.id}: motion.props`;
  const hands = character.rig.hands ?? {};
  for (const [h, spec] of Object.entries(hands)) {
    if (!spec || typeof spec.anchor !== 'string') throw new Error(`character pack ${character.id}: rig.hands.${h} needs "anchor"`);
    if (spec.offset !== undefined && !(Array.isArray(spec.offset) && spec.offset.length === 3 && spec.offset.every(Number.isFinite))) {
      throw new Error(`character pack ${character.id}: rig.hands.${h}.offset is [x, y, z]`);
    }
  }
  for (const [name, P] of Object.entries(behavior.motion.props ?? {})) {
    const both = Object.keys(hands).length >= 2;
    if (!(P.hand === 'both' ? both : hands[P.hand])) throw new Error(`${where}.${name}.hand is ${[...Object.keys(hands), ...(both ? ['both'] : [])].join(' or ')}`);
    if (!Array.isArray(P.held) || P.held.length !== 3 || !P.held.every(Number.isFinite)) throw new Error(`${where}.${name}.held is [x, y, z] degrees`);
    if (P.single !== undefined) {
      if (P.hand !== 'both' || !hands[P.single?.hand]) throw new Error(`${where}.${name}.single is for a prop of hand "both", and its hand is ${Object.keys(hands).join(' or ')}`);
      for (const [k, unit] of [['held', 'degrees'], ['grip', 'metres']]) if (P.single[k]?.length !== 3 || !P.single[k].every(Number.isFinite)) throw new Error(`${where}.${name}.single.${k} is [x, y, z] ${unit}`);
    }
    if (P.parts !== undefined && (!Array.isArray(P.parts) || P.parts.some((x) => typeof x !== 'string'))) throw new Error(`${where}.${name}.parts is a list of part names`);
  }
}

/** The channels clips may write for the behaviour pack's prop slots: a part of any prop the slot can take. */
export function propChannels(behavior, roomProps, roles) {
  return Object.entries(behavior.motion.props ?? {}).flatMap(([name, P]) => {
    const takes = Object.entries(roles?.props ?? {}).filter(([, R]) => R.can.includes(P.role)).map(([id]) => id);
    const parts = new Set([...(P.parts ?? []), ...takes.flatMap((id) => Object.keys(roomProps[id]?.parts ?? {}))]);
    return [`${name}.hold`, ...TURNS.map((t) => `${name}.${t}`), ...(P.single ? [`${name}.single`] : []), ...(P.hand === 'both' ? [`${name}.steady`] : []), ...[...parts].map((p) => `${name}.${p}`)];
  });
}

/**
 * @param {{ behavior, character, rig, roomProps, scale: number }} ctx  roomProps from the room module's loadRoom()
 * @returns {{ apply(ch: Record<string, number>): void, bind(map: object): void, give(slot: string, prop: object): void,
 *   setDown(slot: string): void, bound(): object, reach(): Record<string, number> }}
 */
export function makeProps({ behavior, character, rig, roomProps }) {
  const H = character.pack.rig.hands ?? {};
  const hand = (k) => ({
    anchor: character.anchors[H[k].anchor] ?? (() => { throw new Error(`character pack ${character.pack.id}: rig.hands.${k}.anchor ${H[k].anchor} is not in the GLB`); })(),
    offset: new THREE.Vector3(...(H[k].offset ?? [0, 0, 0])),
  });
  const turn = (deg) => new THREE.Quaternion().setFromEuler(new THREE.Euler(...deg.map(THREE.MathUtils.degToRad)));
  const used = Object.entries(behavior.motion.props ?? {}).map(([name, P]) => ({
    name,
    prop: null,
    hands: (P.hand === 'both' ? Object.keys(H).slice(0, 2) : [P.hand]).map(hand),
    single: P.single && { hand: P.single.hand, hands: [hand(P.single.hand)], held: turn(P.single.held), grip: new THREE.Vector3(...P.single.grip) },
    held: new THREE.Quaternion().setFromEuler(new THREE.Euler(...P.held.map(THREE.MathUtils.degToRad))),
  }));
  const p = new THREE.Vector3(), v = new THREE.Vector3(), body = new THREE.Quaternion(), q = new THREE.Quaternion();
  const e = new THREE.Euler(0, 0, 0, 'YXZ');
  const scale = new THREE.Vector3(), first = new THREE.Vector3();
  const clamp01 = (x) => Math.min(1, Math.max(0, x ?? 0));
  // the point a prop's grip goes to: the hand, or the middle of both, in the character's scale
  const handPoint = (u, out) => {
    out.set(0, 0, 0);
    for (const h of u.hands) {
      h.anchor.getWorldPosition(v);
      out.add(v.add(h.offset.clone().multiply(scale).applyQuaternion(body)));
    }
    return out.divideScalar(u.hands.length);
  };
  // held in both, while the second hand does something else: from the first one as far as it was before
  const steadied = (u, ch, out) => {
    const s = u.hands.length > 1 ? clamp01(ch[`${u.name}.steady`]) : 0;
    v.copy(u.hands[0].offset).multiply(scale).applyQuaternion(body).add(u.hands[0].anchor.getWorldPosition(first));
    if (!s || !u.apart) { (u.apart ??= new THREE.Vector3()).copy(out).sub(v).applyQuaternion(q.copy(body).invert()); return; }
    out.lerp(v.add(first.copy(u.apart).applyQuaternion(body)), s);
  };

  return {
    /** Places every used prop for these channel values (call after the rig has posed). */
    apply(ch) {
      rig.motion.updateMatrixWorld(true);
      rig.motion.getWorldQuaternion(body);
      rig.motion.getWorldScale(scale);
      for (const u of used) {
        if (!u.prop) continue;
        const o = u.prop.object;
        for (const [part, set] of Object.entries(u.prop.parts)) set(ch[`${u.name}.${part}`] ?? 0);
        const w = clamp01(ch[`${u.name}.hold`]);
        if (w === 0) {
          o.position.copy(u.prop.rest.position);
          o.quaternion.copy(u.prop.rest.quaternion);
        } else {
          // where the hand (or the middle of both) is, and the prop turned with the body
          handPoint(u, p); steadied(u, ch, p);
          e.set(ch[`${u.name}.pitch`] ?? 0, ch[`${u.name}.yaw`] ?? 0, ch[`${u.name}.roll`] ?? 0);
          q.copy(body).multiply(u.held).multiply(new THREE.Quaternion().setFromEuler(e));
          p.sub(v.copy(u.prop.grip).applyQuaternion(q));
          const s = u.single ? clamp01(ch[`${u.name}.single`]) : 0;
          if (s > 0) {
            const q1 = (character.shoulders ? character.shoulders[u.single.hand].getWorldQuaternion(new THREE.Quaternion()) : body.clone()).multiply(u.single.held);
            const p1 = handPoint(u.single, new THREE.Vector3()).sub(v.copy(u.single.grip).applyQuaternion(q1));
            p.lerp(p1, s);
            q.slerp(q1, s);
          }
          o.position.lerpVectors(u.prop.rest.position, p, w);
          o.position.y += (u.prop.clear ?? 0) * Math.sin(Math.PI * w);
          o.quaternion.slerpQuaternions(u.prop.rest.quaternion, q, w);
        }
        u.prop.tick?.();
      }
    },
    /** Marks what is about to be taken: `soon(channel)` tells whether that channel is to leave 0. */
    seek(soon) { for (const u of used) if (u.prop) u.prop.object.userData.sought = soon(`${u.name}.hold`); },
    /** Which room prop each slot holds now: { slot: room prop id }; a slot not named holds none. */
    bind(map = {}) {
      for (const u of used) {
        if (u.given) continue;
        const next = map[u.name] ? roomProps[map[u.name]] : null;
        if (u.prop && u.prop !== next) {
          u.prop.object.position.copy(u.prop.rest.position);
          u.prop.object.quaternion.copy(u.prop.rest.quaternion);
          for (const set of Object.values(u.prop.parts)) set(0);
          u.prop.object.userData.sought = false;
          u.prop.tick?.();
        }
        u.prop = next;
        u.id = next ? map[u.name] : null;
      }
    },
    /**
     * Puts into a slot a prop that is none of the room's, shaped like one of them ({ object, rest, grip, clear, parts }),
     * until setDown(); bind() leaves the slot alone meanwhile. Where it is put down is its "rest", which may be changed
     * while the hand has it.
     */
    give(slot, prop) {
      const u = used.find((x) => x.name === slot);
      if (!u) throw new Error(`slot "${slot}" is not in motion.props`);
      u.prop = prop; u.id = slot; u.given = true;
    },
    /** Leaves what a slot was given at its "rest" and empties the slot. */
    setDown(slot) {
      const u = used.find((x) => x.name === slot);
      if (!u?.given) return;
      u.prop.object.position.copy(u.prop.rest.position);
      u.prop.object.quaternion.copy(u.prop.rest.quaternion);
      for (const set of Object.values(u.prop.parts)) set(0);
      u.prop = null; u.id = null; u.given = false;
    },
    /** Where each hand of the character is now, and the middle of the first two: { key: [x, y, z], both } (measuring reaches). */
    handsNow() {
      rig.motion.updateMatrixWorld(true);
      rig.motion.getWorldQuaternion(body);
      rig.motion.getWorldScale(scale);
      const keys = Object.keys(H);
      const out = Object.fromEntries(keys.map((k) => [k, handPoint({ hands: [hand(k)] }, new THREE.Vector3()).toArray()]));
      out.both = handPoint({ hands: keys.slice(0, 2).map(hand) }, new THREE.Vector3()).toArray();
      return out;
    },
    /** The room prop each slot holds now: { slot: room prop id }. */
    bound() {
      return Object.fromEntries(used.filter((u) => u.prop).map((u) => [u.name, u.id]));
    },
    /** For each bound slot, where its hand (or the middle of both) holds a prop's grip now, and that grip at rest (checks, fitting a prop's place). */
    grips() {
      rig.motion.updateMatrixWorld(true);
      rig.motion.getWorldQuaternion(body);
      rig.motion.getWorldScale(scale);
      return Object.fromEntries(used.filter((u) => u.prop).map((u) => {
        const g = u.prop.grip.clone().applyQuaternion(u.prop.rest.quaternion).add(u.prop.rest.position);
        return [u.name, { hand: handPoint(u, new THREE.Vector3()).toArray(), rest: g.toArray() }];
      }));
    },
    /** For each used prop, metres from its grip at rest to where the hand holds it now (checks). */
    reach() {
      rig.motion.updateMatrixWorld(true);
      rig.motion.getWorldQuaternion(body);
      rig.motion.getWorldScale(scale);
      const g = new THREE.Vector3();
      return Object.fromEntries(used.filter((u) => u.prop).map((u) => {
        g.copy(u.prop.grip).applyQuaternion(u.prop.rest.quaternion).add(u.prop.rest.position);
        return [u.name, +handPoint(u, p).distanceTo(g).toFixed(3)];
      }));
    },
  };
}
