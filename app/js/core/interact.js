import * as THREE from 'three';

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

/**
 * Calls onPet() when the user gently rubs back and forth horizontally over the character
 * (>= 2 direction reversals within PET_MS starting on the character). Normal single-direction
 * camera drags and taps are left untouched.
 */
export function listenPet(dom, hitTest, onPet) {
  const MIN_LEG_PX = 16;
  const PET_MS = 850;
  const COOLDOWN_MS = 1800;
  let active = null;
  let lastPet = -Infinity;
  dom.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    if (active) { active = null; return; }
    const hit = hitTest(e.clientX, e.clientY);
    if (hit?.kind !== 'character') return;
    active = { id: e.pointerId, startX: e.clientX, anchorX: e.clientX, dir: 0, flips: 0, t0: performance.now(), fired: false };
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
 * @returns {{ kind: 'character' } | { kind: 'target', id: string, point: THREE.Vector3, node: THREE.Object3D } | null}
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

  return (x, y) => {
    ndc.set((x / window.innerWidth) * 2 - 1, -(y / window.innerHeight) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    let charDist = Infinity;
    characterGroup.updateMatrixWorld(true);
    inv.copy(characterGroup.matrixWorld).invert();
    local.copy(ray.ray).applyMatrix4(inv);
    if (local.intersectBox(box, hit)) charDist = hit.applyMatrix4(characterGroup.matrixWorld).distanceTo(ray.ray.origin);
    let best = null;
    for (const h of ray.intersectObject(roomRoot, true)) {
      if (h.distance >= charDist) break;
      // the raycaster does not skip hidden parts (those a room state hides)
      if (!shown(h.object)) continue;
      for (let o = h.object; o && o !== roomRoot; o = o.parent) {
        const rule = rules.find(([, re]) => re.test(o.name));
        if (rule) { best = { kind: 'target', id: rule[0], point: h.point.clone(), node: h.object }; break; }
      }
      break;
    }
    if (best) return best;
    return Number.isFinite(charDist) ? { kind: 'character' } : null;
  };
}

/** The bubble: shows a line above a world point that `at()` gives, for `seconds`. */
export function makeBubble(el, camera) {
  let at = null, until = 0;
  const v = new THREE.Vector3();
  return {
    show(text, atFn, seconds, now) {
      el.textContent = text;
      el.classList.add('on');
      at = atFn;
      until = now + seconds;
    },
    hide() { el.classList.remove('on'); at = null; },
    get text() { return at ? el.textContent : null; },
    update(now) {
      if (!at) return;
      if (now > until) { this.hide(); return; }
      at(v).project(camera);
      const w = el.offsetWidth, h = el.offsetHeight;
      const x = Math.min(window.innerWidth - w / 2 - 8, Math.max(w / 2 + 8, (v.x + 1) / 2 * window.innerWidth));
      const y = Math.max(h + 8, (1 - v.y) / 2 * window.innerHeight - 12);
      el.style.transform = `translate(${Math.round(x - w / 2)}px, ${Math.round(y - h)}px)`;
    },
  };
}
