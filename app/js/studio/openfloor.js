// Finds room on the floor: where nothing stands, where one can walk straight on, and what is seen from the
// camera. A room somebody has made anew says nothing of its bare floor, so it is laid out once as a grid of
// what stands how high, and the grid is asked: rays through every shape of a room take seconds.
import * as THREE from 'three';
import { PARCEL } from './parcel.js';

const CELL = 0.03, LOW = 0.035, HIGH = 0.95;   // m: a square of the grid; a rug is lower than LOW, and what is over HIGH is overhead
const CARRIED = 0.42;                          // m: what a size.js BODY holds in both arms goes over anything lower
const REACH = 6;                               // m from the middle of the room

/**
 * @param body  times size.js BODY: the arms are as much lower, the box in them as deep under them as ever
 * @param beside  what stands on the floor and is no part of the room
 */
export function surveyFloor(root, floorY, body = 1, beside = []) {
  const carried = CARRIED - (1 - body) * (CARRIED + PARCEL.h / 2);
  const n = Math.ceil(2 * REACH / CELL), taken = new Uint8Array(n * n), high = new Uint8Array(n * n), ground = new Uint8Array(n * n), top = new Float32Array(n * n);
  const cell = (v) => Math.min(n - 1, Math.max(0, Math.floor((v + REACH) / CELL))), mid = (i) => (i + 0.5) * CELL - REACH;
  const mark = (x0, x1, y0, y1, z0, z1) => {
    const up = y1 - floorY, stands = up >= LOW && y0 - floorY <= HIGH;
    if (up < LOW) return;
    for (let i = cell(x0); i <= cell(x1); i++) for (let k = i * n + cell(z0), end = i * n + cell(z1); k <= end; k++) {
      if (up > top[k]) top[k] = up;
      if (stands) { taken[k] = 1; if (up > carried) high[k] = 1; }
    }
  };
  const pave = (ax, az, bx, bz, cx, cz) => {
    const side = (px, pz, qx, qz, x, z) => (qx - px) * (z - pz) - (qz - pz) * (x - px);
    ground[cell((ax + bx + cx) / 3) * n + cell((az + bz + cz) / 3)] = 1;
    for (let i = cell(Math.min(ax, bx, cx)); i <= cell(Math.max(ax, bx, cx)); i++) for (let k = cell(Math.min(az, bz, cz)); k <= cell(Math.max(az, bz, cz)); k++) {
      const x = mid(i), z = mid(k), s = [side(ax, az, bx, bz, x, z), side(bx, bz, cx, cz, x, z), side(cx, cz, ax, az, x, z)];
      if (s.every((v) => v >= 0) || s.every((v) => v <= 0)) ground[i * n + k] = 1;
    }
  };
  const things = [root, ...beside];
  things.forEach((o) => o.updateMatrixWorld(true));
  const box = new THREE.Box3(), m = new THREE.Matrix4(), v = new THREE.Vector3();
  const lay = (o) => {
    if (!o.isMesh || o.material?.visible === false) return;
    o.geometry.boundingBox ?? o.geometry.computeBoundingBox();
    if (o.isInstancedMesh) {
      for (let i = 0; i < o.count; i++) {
        o.getMatrixAt(i, m); box.copy(o.geometry.boundingBox).applyMatrix4(m.premultiply(o.matrixWorld));
        mark(box.min.x, box.max.x, box.min.y, box.max.y, box.min.z, box.max.z);
      }
      return;
    }
    box.copy(o.geometry.boundingBox).applyMatrix4(o.matrixWorld);
    if (box.max.y - floorY < -LOW) return;
    const p = o.geometry.attributes.position, index = o.geometry.index, at = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) v.fromBufferAttribute(p, i).applyMatrix4(o.matrixWorld).toArray(at, 3 * i);
    for (let i = 0, count = index?.count ?? p.count; i + 2 < count; i += 3) {
      const a = 3 * (index ? index.getX(i) : i), b = 3 * (index ? index.getX(i + 1) : i + 1), c = 3 * (index ? index.getX(i + 2) : i + 2);
      const y0 = Math.min(at[a + 1], at[b + 1], at[c + 1]), y1 = Math.max(at[a + 1], at[b + 1], at[c + 1]);
      if (y1 - floorY >= LOW) mark(Math.min(at[a], at[b], at[c]), Math.max(at[a], at[b], at[c]), y0, y1, Math.min(at[a + 2], at[b + 2], at[c + 2]), Math.max(at[a + 2], at[b + 2], at[c + 2]));
      else if (y0 - floorY > -LOW) pave(at[a], at[a + 2], at[b], at[b + 2], at[c], at[c + 2]);
    }
  };
  things.forEach((o) => o.traverseVisible(lay));
  /** Nothing stands within r m of a point. */
  const bare = ([x, z], r) => {
    for (let i = cell(x - r); i <= cell(x + r); i++) for (let k = cell(z - r); k <= cell(z + r); k++) {
      if (taken[i * n + k] && Math.hypot(mid(i) - x, mid(k) - z) <= r) return false;
    }
    return true;
  };
  return {
    bare,
    /** A box ({ w, d } m) held `out` m ahead of a point can be turned there from facing `from` to `to`, rad, the short way round. */
    swings([x, z], from, to, out, { w, d }) {
      const by = Math.atan2(Math.sin(to - from), Math.cos(to - from)), steps = Math.ceil(Math.abs(by) / 0.1) || 1, spare = 0.03;
      for (let i = 0; i <= steps; i++) {
        const a = from + by * i / steps, s = Math.sin(a), c = Math.cos(a);
        for (let j = -4; j <= 4; j++) for (let k = -4; k <= 4; k++) {
          const across = j / 8 * (w + 2 * spare), ahead = out + k / 8 * (d + 2 * spare);
          if (high[cell(x + s * ahead + c * across) * n + cell(z + c * ahead - s * across)]) return false;
        }
      }
      return true;
    },
    /** One can go straight from one point to another with r m to either side. */
    clear(a, b, r) {
      const k = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / (2 * CELL)) || 1;
      for (let i = 0; i <= k; i++) if (!bare([a[0] + (b[0] - a[0]) * i / k, a[1] + (b[1] - a[1]) * i / k], r)) return false;
      return true;
    },
    /** A box ({ w, h, d } m) turned `yaw` can stand at a point, on the floor all over. */
    holds([x, z], yaw, { w, d }) {
      const [s, c] = [Math.sin(yaw), Math.cos(yaw)];
      for (let i = -3; i <= 3; i++) for (let k = -3; k <= 3; k++) {
        const at = [x + c * i / 6 * w + s * k / 6 * d, z - s * i / 6 * w + c * k / 6 * d];
        if (!bare(at, 0.04) || !ground[cell(at[0]) * n + cell(at[1])]) return false;
      }
      return true;
    },
    /** Whether all but one of its corners are seen from `eye` over what stands between: the four on top and the two below in front. */
    shows([x, z], yaw, { w, h, d }, eye) {
      const [s, c] = [Math.sin(yaw), Math.cos(yaw)];
      let hidden = 0;
      for (const [i, y, k] of [[-1, h, -1], [1, h, -1], [-1, h, 1], [1, h, 1], [-1, 0.04, 1], [1, 0.04, 1]]) {
        const px = x + c * i * w / 2 + s * k * d / 2, pz = z - s * i * w / 2 + c * k * d / 2, far = Math.hypot(eye.x - px, eye.z - pz);
        for (let t = 2 * CELL; t < far; t += CELL) {
          const qx = px + (eye.x - px) * t / far, qz = pz + (eye.z - pz) * t / far;
          if (Math.max(Math.abs(qx), Math.abs(qz)) > REACH) break;
          if (top[cell(qx) * n + cell(qz)] > y + (eye.y - floorY - y) * t / far) { if (++hidden > 1) return false; break; }
        }
      }
      return true;
    },
  };
}
