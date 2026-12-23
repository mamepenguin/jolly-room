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
  pad.position.set(0, -m / 2, 0.012);
  g.add(card, pic, pad);
  g.visible = false;
  return {
    group: g, pic, key: null, on: false,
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

export function makeKeepsakes(pack, root, lib) {
  const K = pack.keepsakes;
  const board = new THREE.Group();
  board.name = K.names.board ?? ''; board.position.set(...K.board.at); board.rotation.y = deg(K.board.yawDeg);
  const slots = K.slots.map((s, i) => {
    const c = makeCard(lib, K.item.size, K.item.border, K.item.reach ?? 0, 0.004);
    c.group.name = K.names.slot.replace('#', i); c.group.position.set(s.at[0], s.at[1], i * 0.0004); c.group.rotation.x = deg(-8);
    board.add(c.group);
    return c;
  });
  root.add(board);
  return {
    count: slots.length, board, slotOf: slotFinder(slots, board), pointOf: pointOf(slots),
    set: (list) => Promise.all(slots.map((s, i) => {
      const item = list[i] ?? null;
      s.group.visible = Boolean(item);
      const key = item ? item.photo ?? item.icon : null;
      return s.show(key, () => (item.photo ? pictureTexture(item.photo).catch(() => { throw new Error(`keepsake photo ${new URL(item.photo).pathname} did not load`); }) : Promise.resolve(iconTexture(item.icon))));
    })),
    loaded: (i) => slots[i].on,
  };
}
