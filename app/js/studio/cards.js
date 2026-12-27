// Pictures the core hangs in the room: instant photos pinned to a board (pack.json "photos") and
// small cards standing on a shelf ("keepsakes"). Slots are named nodes, so taps can find them.
import * as THREE from 'three';

const deg = THREE.MathUtils.degToRad;

function iconTexture(icon) {
  const c = document.createElement('canvas'); c.width = 320; c.height = 240;
  const g = c.getContext('2d');
  g.fillStyle = '#d9d3c4'; g.fillRect(0, 0, 320, 240);
  g.font = '104px -apple-system, "Apple Color Emoji", "Segoe UI Emoji", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(icon, 160, 126);
  return new THREE.CanvasTexture(c);
}

async function pictureTexture(url) {
  const t = await new THREE.TextureLoader().loadAsync(url);
  t.anisotropy = 4;
  return t;
}

/** A print on card stock that curls a little, its picture replaced by `show`. */
function makeCard(lib, [w, h], m, reach, curl) {
  const g = new THREE.Group();
  const bend = (geo, z) => { const p = geo.attributes.position; for (let i = 0; i < p.count; i++) p.setZ(i, z + curl * (p.getY(i) / h) ** 2 * (p.getY(i) < 0 ? 1.6 : 0.3)); geo.computeVertexNormals(); return geo; };
  const card = new THREE.Mesh(bend(new THREE.PlaneGeometry(w + 2 * m, h + 3 * m, 1, 8), 0), lib.surface({ color: '#f4f0e6', rough: 0.7, twoSided: true }, false));
  card.geometry.translate(0, -m / 2, 0);
  const blank = lib.surface({ color: '#bdb9ae', rough: 0.45 }, false), print = lib.picture();
  const pic = new THREE.Mesh(bend(new THREE.PlaneGeometry(w, h, 1, 8), 0.0009), blank);
  const pad = new THREE.Mesh(new THREE.PlaneGeometry(w + 2 * m + 2 * reach, h + 3 * m + 2 * reach), new THREE.MeshBasicMaterial({ visible: false }));
  const home = new THREE.Vector3(0, -m / 2, 0.012);
  pad.position.copy(home);
  g.add(card, pic, pad);
  g.visible = false;
  return {
    group: g, pic, key: null, on: false, get picture() { return this.on ? print.uniforms.map.value : null; },
    thing: null,
    face(v) { card.visible = pic.visible = v; if (v) { this.thing = null; pad.position.copy(home); pad.scale.set(1, 1, 1); } },
    /** Lays what takes the tap over the front of a box of the world. */
    cover(box) {
      this.thing = box;
      g.updateWorldMatrix(true, false);
      const local = new THREE.Box3().setFromPoints([0, 1, 2, 3, 4, 5, 6, 7].map((i) =>
        g.worldToLocal(new THREE.Vector3(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z))));
      const size = local.getSize(new THREE.Vector3()), { width, height } = pad.geometry.parameters;
      local.getCenter(pad.position).setZ(local.max.z);
      pad.scale.set((size.x + 2 * reach) / width, (size.y + 2 * reach) / height, 1);
    },
    async show(key, load) {
      if (key === this.key) return;
      this.key = key; this.on = false;
      print.uniforms.map.value?.dispose(); print.uniforms.map.value = null; pic.material = blank;
      if (!key) return;
      const t = await load();
      if (this.key !== key) { t.dispose(); return; }
      t.colorSpace = THREE.SRGBColorSpace;
      print.uniforms.map.value = t; pic.material = print; this.on = true;
    },
  };
}

function slotFinder(slots, board) {
  return (node) => { for (let o = node; o && o !== board; o = o.parent) { const i = slots.findIndex((s) => s.group === o); if (i >= 0) return i; } return -1; };
}
const pointOf = (slots) => (i) => slots[i].pic.getWorldPosition(new THREE.Vector3());

export function makePhotos(pack, root, lib) {
  const P = pack.photos;
  const board = new THREE.Group();
  board.name = P.names.board; board.position.set(...P.board.at); board.rotation.y = deg(P.board.yawDeg);
  const [pw, ph] = P.photo.size, m = P.photo.border;
  const pinGeo = new THREE.LatheGeometry([[0.0001, 0.016], [0.006, 0.0155], [0.0072, 0.013], [0.0045, 0.010], [0.004, 0.005], [0.008, 0.002], [0.0082, 0], [0.0001, 0]].map(([r, y]) => new THREE.Vector2(r, y)), 18);
  pinGeo.rotateX(Math.PI / 2);
  const slots = P.slots.map((s, i) => {
    const c = makeCard(lib, P.photo.size, m, P.photo.reach ?? 0, 0.010);
    c.group.name = P.names.slot.replace('#', i);
    c.group.position.set(s.at[0], s.at[1], 0.008 + i * 0.0006); c.group.rotation.z = deg(s.tiltDeg ?? 0);
    const pin = new THREE.Mesh(pinGeo, lib.surface({ color: P.photo.pin[i % P.photo.pin.length], rough: 0.25 }, false));
    pin.position.set(0, ph / 2 + m * 0.6, 0.002);
    c.group.add(pin); board.add(c.group);
    return c;
  });
  root.add(board);
  return {
    count: slots.length, board, slotOf: slotFinder(slots, board), pointOf: pointOf(slots),
    set: (list) => Promise.all(slots.map((s, i) => {
      const url = list[i] ?? null;
      s.group.visible = Boolean(url);
      return s.show(url, () => pictureTexture(url).catch(() => { throw new Error(`photo ${new URL(url).pathname} did not load`); }));
    })),
    loaded: (i) => slots[i].on,
  };
}

/** How far a card of the shelf leans back, rad. */
const LEAN = deg(-8);
/** As large as a card is in the hand, to be made out from across the room, for its size on the shelf. */
const SHOWN = 1.7;

const clamp01 = (x) => Math.min(1, Math.max(0, x));
// m from the middle of the hand to the card: nearer, and the fur comes through the picture. In the hand, as it is set
// on the shelf, and what is added while the card turns, whose edge sweeps past the hand
const HELD = 0.07, BEFORE = 0.08, ASIDE = 0.07;

/** A held card's grip as it is set on the shelf, from the middle of the card there. */
export const shelfGrip = ({ keepsakes: { item: { size: [, h] } } }) => new THREE.Vector3(0, -h / 2 + 0.016, BEFORE);

/**
 * A card as the shelf has them, to be held: { object, grip, parts: { turn }, ready, picture }. It is held as a find is
 * (finds.js), behind its lower edge, larger until it is turned to the shelf. `ready`: once its picture is on it; `picture`(): that, or null.
 */
export function makeHeldCard(pack, lib, { icon, photo }) {
  const K = pack.keepsakes, [, h] = K.item.size, c = makeCard(lib, K.item.size, K.item.border, 0, 0.004), object = new THREE.Group();
  c.group.visible = true;
  object.name = 'Held_Card'; object.add(c.group);
  const grip = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
  // once small it stays so: the hand turns back when it has let go
  let k = SHOWN;
  const turn = (v) => {
    const u = clamp01(v);   // the clip's curve runs a little under 0 and over 1
    k = Math.max(1, Math.min(k, SHOWN + (1 - SHOWN) * v));
    c.group.scale.setScalar(k);
    grip.set(0, (-h / 2 + 0.016) * k, -HELD - (BEFORE - HELD) * u - ASIDE * 4 * u * (1 - u)).applyAxisAngle(up, -v * Math.PI);
  };
  turn(0);
  object.traverse((o) => { if (o.isMesh) { o.raycast = () => {}; o.castShadow = true; } });
  return {
    object, grip, parts: { turn }, picture: () => c.picture,
    ready: c.show(photo ?? icon, () => (photo ? pictureTexture(photo) : Promise.resolve(iconTexture(icon)))),
  };
}

export function makeKeepsakes(pack, root, lib) {
  const K = pack.keepsakes;
  const board = new THREE.Group();
  board.name = K.names.board ?? ''; board.position.set(...K.board.at); board.rotation.y = deg(K.board.yawDeg);
  const slots = K.slots.map((s, i) => {
    const c = makeCard(lib, K.item.size, K.item.border, K.item.reach ?? 0, 0.004);
    c.group.name = K.names.slot.replace('#', i); c.group.position.set(s.at[0], s.at[1], i * 0.0004); c.group.rotation.x = LEAN;
    board.add(c.group);
    return c;
  });
  root.add(board);
  const [, h] = K.item.size, border = K.item.border;
  return {
    count: slots.length, board, slotOf: slotFinder(slots, board), pointOf: pointOf(slots),
    /** Where something set down in place of slot i's card stands: on the middle of its lower edge, facing as the board does. */
    baseOf(i) {
      board.updateMatrixWorld(true);
      const position = board.localToWorld(new THREE.Vector3(K.slots[i].at[0], K.slots[i].at[1] - h / 2 - 2 * border, 0));
      return { position, quaternion: board.getWorldQuaternion(new THREE.Quaternion()) };
    },
    /** Where the card of slot i is, leaning as it does: { position, quaternion } of the world. */
    cardAt(i) {
      slots[i].group.updateWorldMatrix(true, false);
      return { position: slots[i].group.getWorldPosition(new THREE.Vector3()), quaternion: slots[i].group.getWorldQuaternion(new THREE.Quaternion()) };
    },
    /** The box of the world of what stands in slot i in place of a card, or null. */
    thingAt: (i) => slots[i].thing,
    /**
     * Leaves of slot i only what takes a tap, over `object` as it stands at `at` ({ position, quaternion }): it takes
     * the place of a card, and may rest higher and further back than one.
     */
    stand(i, object, at) {
      const there = object.clone();
      there.position.copy(at.position); there.quaternion.copy(at.quaternion); there.updateMatrixWorld(true);
      slots[i].show(null); slots[i].face(false); slots[i].cover(new THREE.Box3().setFromObject(there)); slots[i].group.visible = true;
    },
    /** Takes the card of slot i away, until it is set again. */
    empty(i) { slots[i].group.visible = false; slots[i].show(null); },
    /** The cards by slot: { photo: url } or { icon }, with { picture } where that is loaded already, or null. */
    set: (list) => Promise.all(slots.map((s, i) => {
      const item = list[i] ?? null;
      s.group.visible = Boolean(item);
      s.face(true);
      const key = item ? item.photo ?? item.icon : null;
      return s.show(key, () => (item.picture ? Promise.resolve(item.picture) : item.photo ? pictureTexture(item.photo).catch(() => { throw new Error(`keepsake photo ${new URL(item.photo).pathname} did not load`); }) : Promise.resolve(iconTexture(item.icon))));
    })),
    loaded: (i) => slots[i].on,
  };
}
