import * as THREE from 'three';
import { clearSpot } from './cardspot.js';

// Taps on the scene and the line bubble. A tap is one pointer that goes down and up within a few
// pixels and a short time; anything longer is left to the camera controls, which see every event
// too (nothing here stops or cancels one).

const TAP_PX = 8;
const TAP_MS = 450;

/** Calls onTap(clientX, clientY) for taps on `dom`. */
export function listenTaps(dom, onTap) {
  const down = new Map();
  dom.addEventListener('pointerdown', (e) => down.set(e.pointerId, { x: e.clientX, y: e.clientY, t: performance.now(), multi: down.size > 0 }));
  const end = (e) => {
    const d = down.get(e.pointerId);
    down.delete(e.pointerId);
    if (!d || d.multi || down.size) return;
    if (Math.hypot(e.clientX - d.x, e.clientY - d.y) > TAP_PX || performance.now() - d.t > TAP_MS) return;
    onTap(e.clientX, e.clientY);
  };
  dom.addEventListener('pointerup', end);
  dom.addEventListener('pointercancel', (e) => down.delete(e.pointerId));
}

/** Whether a tap at (x, y) is on a rectangle of the window, or as near its middle as a finger needs. */
export const touches = ({ left, top, right, bottom }, x, y, least = 24) =>
  Math.abs(x - (left + right) / 2) <= Math.max(least, (right - left) / 2) && Math.abs(y - (top + bottom) / 2) <= Math.max(least, (bottom - top) / 2);

/**
 * Calls onPet() when the user gently rubs back and forth horizontally over the character
 * (>= 2 direction reversals within PET_MS starting on the character). Normal single-direction
 * camera drags and taps are left untouched.
 */
export function listenPet(dom, onBody, onPet) {
  const MIN_LEG_PX = 16;
  const PET_MS = 850;
  const COOLDOWN_MS = 1800;
  let active = null;
  let lastPet = -Infinity;
  dom.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    if (active) { active = null; return; }
    // every turn of the view starts here: the room is not tested until the strokes make a rub
    const stillThere = onBody(e.clientX, e.clientY);
    if (!stillThere) return;
    active = { id: e.pointerId, startX: e.clientX, anchorX: e.clientX, dir: 0, flips: 0, t0: performance.now(), fired: false, stillThere };
  });
  dom.addEventListener('pointermove', (e) => {
    if (!active || e.pointerId !== active.id || active.fired) return;
    const now = performance.now();
    if (now - active.t0 > PET_MS) { active = null; return; }
    const dx = e.clientX - active.anchorX;
    if (Math.abs(dx) < MIN_LEG_PX) return;
    const dir = Math.sign(dx);
    if (active.dir !== 0 && dir !== active.dir) active.flips += 1;
    active.dir = dir;
    active.anchorX = e.clientX;
    if (active.flips >= 2 && now - lastPet > COOLDOWN_MS) {
      active.fired = true;
      if (!active.stillThere()) return;
      lastPet = now;
      onPet();
    }
  });
  const clear = (e) => { if (active && e.pointerId === active.id) active = null; };
  dom.addEventListener('pointerup', clear);
  dom.addEventListener('pointercancel', clear);
}

/**
 * What a tap at (x, y) hits: the character (tested against a box in its placed group, not its
 * fur) or a room part named by the room pack's "targets" ({ id: regex on a node name }; the hit
 * mesh or its nearest ancestor that matches one).
 * `onBody` tests the character's box alone and returns null off it, else a check of the same ray
 * against the room, false when a target stands in front.
 * @returns {((x: number, y: number) => { kind: 'character' } | { kind: 'target', id: string, point: THREE.Vector3, node: THREE.Object3D } | null)
 *   & { onBody: (x: number, y: number) => (() => boolean) | null }}
 */
export function makeHitTest({ camera, characterGroup, bodyBox, roomRoot, targets }) {
  const ray = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  const box = new THREE.Box3(new THREE.Vector3(...bodyBox[0]), new THREE.Vector3(...bodyBox[1]));
  const local = new THREE.Ray();
  const inv = new THREE.Matrix4();
  const hit = new THREE.Vector3();
  const rules = Object.entries(targets).map(([id, re]) => [id, new RegExp(re)]);
  const shown = (o) => { for (; o; o = o.parent) if (!o.visible) return false; return true; };

  const aim = (x, y) => {
    ndc.set((x / window.innerWidth) * 2 - 1, -(y / window.innerHeight) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    let charDist = Infinity;
    characterGroup.updateMatrixWorld(true);
    inv.copy(characterGroup.matrixWorld).invert();
    local.copy(ray.ray).applyMatrix4(inv);
    if (local.intersectBox(box, hit)) charDist = hit.applyMatrix4(characterGroup.matrixWorld).distanceTo(ray.ray.origin);
    return charDist;
  };
  const ruleOf = (name) => rules.find(([, re]) => re.test(name));
  const targetNodes = () => {
    const found = [];
    roomRoot.traverse((o) => { if (o !== roomRoot && ruleOf(o.name)) found.push(o); });
    return found;
  };
  // the raycaster does not skip hidden parts (those a room state hides)
  const firstShown = (hits) => hits.find((h) => shown(h.object));
  // The room is many times the targets, and testing all of it costs several frames on a phone:
  // it is tested only when a target is under the ray, up to that target, to see what covers it.
  const along = (charDist) => {
    ray.far = charDist;
    const aimed = firstShown(ray.intersectObjects(targetNodes(), true));
    let best = null;
    if (aimed && aimed.distance < charDist) {
      ray.far = aimed.distance + 1e-3;
      const h = firstShown(ray.intersectObject(roomRoot, true));
      for (let o = h?.object; o && o !== roomRoot; o = o.parent) {
        const rule = ruleOf(o.name);
        if (rule) { best = { kind: 'target', id: rule[0], point: h.point.clone(), node: h.object }; break; }
      }
    }
    if (best) return best;
    return Number.isFinite(charDist) ? { kind: 'character' } : null;
  };
  const test = (x, y) => along(aim(x, y));
  test.onBody = (x, y) => {
    const charDist = aim(x, y);
    if (!Number.isFinite(charDist)) return null;
    const held = ray.ray.clone();
    return () => { ray.ray.copy(held); return along(charDist)?.kind === 'character'; };
  };
  return test;
}

/**
 * The bubble: shows a line above a world point that `at()` gives, for `seconds`.
 * taken(anew): the rectangles of the window it is not to be under; anew: measure them again, do not recall.
 * besides(): those it is not to land on either when it has to move, where there is room for that.
 */
export function makeBubble(el, camera, taken = () => [], besides = () => []) {
  let at = null, until = 0, held = null;
  const v = new THREE.Vector3();
  return {
    show(text, atFn, seconds, now) {
      el.textContent = text;
      el.classList.add('on');
      at = atFn;
      until = now + seconds;
      held = null;
      // placed at once: what is laid beside it in the same turn has to know where it is
      this.update(now, true);
    },
    hide() { el.classList.remove('on'); at = null; },
    get text() { return at ? el.textContent : null; },
    update(now, anew = false) {
      if (!at) return;
      if (now > until) { this.hide(); return; }
      at(v).project(camera);
      // a point behind the camera projects mirrored: it is turned back, and sent to the edge it is over or under
      if (v.z > 1) v.set(-v.x, v.y > 0 ? -1e3 : 1e3, v.z);
      const w = el.offsetWidth, h = el.offsetHeight;
      const x = Math.min(window.innerWidth - w / 2 - 8, Math.max(w / 2 + 8, (v.x + 1) / 2 * window.innerWidth));
      const y = Math.max(h + 8, (1 - v.y) / 2 * window.innerHeight - 12);
      const placed = clearSpot([x - w / 2, y - h], { w, h }, taken(anew), { width: window.innerWidth, height: window.innerHeight }, held, besides());
      held = placed.held;
      el.style.transform = `translate(${Math.round(placed.spot[0])}px, ${Math.round(placed.spot[1])}px)`;
    },
  };
}
