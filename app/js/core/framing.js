import * as THREE from 'three';

/**
 * Camera placement that keeps a box fully visible inside the part of the screen the UI
 * leaves free. Returns { position, target, offsetY } — offsetY is the view offset in
 * pixels that centres the box in the free band.
 *
 * @param {THREE.PerspectiveCamera} camera  fov and aspect are read, not changed
 * @param {THREE.Box3} box
 * @param {{azimuthDeg:number, elevationDeg:number, top:number, bottom:number, side:number, centre?:boolean, nearest?:number}} o
 *   top/bottom/side are the screen fractions covered by UI on each edge; centre: look past the middle of the
 *   box, to where it leaves as much room on the left as on the right (its near corner reaches further out);
 *   nearest: m the camera is not to come closer than
 */
export function fitBox(camera, box, o) {
  const middle = box.getCenter(new THREE.Vector3()), target = middle.clone();
  const az = THREE.MathUtils.degToRad(o.azimuthDeg);
  const el = THREE.MathUtils.degToRad(o.elevationDeg);
  const dir = new THREE.Vector3(Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el));
  const corners = [];
  for (const x of [box.min.x, box.max.x]) for (const y of [box.min.y, box.max.y]) for (const z of [box.min.z, box.max.z]) {
    corners.push(new THREE.Vector3(x, y, z));
  }
  const yTop = 1 - 2 * o.top;
  const yBottom = -1 + 2 * o.bottom;
  const xLimit = 1 - 2 * o.side;
  const probe = camera.clone();
  probe.clearViewOffset();
  probe.updateProjectionMatrix();

  const right = new THREE.Vector3(Math.cos(az), 0, -Math.sin(az));
  const project = (d) => {
    probe.position.copy(target).addScaledVector(dir, d);
    probe.lookAt(target);
    probe.updateMatrixWorld();
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    for (const c of corners) {
      const p = c.clone().project(probe);
      minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x);
      minY = Math.min(minY, p.y); maxY = Math.max(maxY, p.y);
    }
    return { minX, maxX, minY, maxY };
  };
  const extent = (d) => {
    target.copy(middle);
    let e = project(d);
    for (let i = 0; o.centre && i < 5; i++) {
      target.addScaledVector(right, (e.minX + e.maxX) / 2 * d / probe.projectionMatrix.elements[0]);
      e = project(d);
    }
    return e;
  };
  const fits = (e) => e.maxX - e.minX <= 2 * xLimit && Math.max(-e.minX, e.maxX) <= xLimit + 0.02
    && e.maxY - e.minY <= yTop - yBottom;

  let lo = o.nearest ?? 0.5, hi = 200;
  for (let i = 0; i < 40; i++) {
    const mid = (lo + hi) / 2;
    if (fits(extent(mid))) hi = mid; else lo = mid;
  }
  const e = extent(hi);
  const shiftNdc = (yTop + yBottom) / 2 - (e.maxY + e.minY) / 2;
  return {
    position: target.clone().addScaledVector(dir, hi),
    target,
    // a positive offset moves the picture up on screen
    offsetNdcY: shiftNdc,
  };
}

/** Apply a vertical NDC shift through the camera's view offset (keeps OrbitControls intact). */
export function applyOffset(camera, offsetNdcY, width, height) {
  if (Math.abs(offsetNdcY) < 1e-4) {
    camera.clearViewOffset();
  } else {
    camera.setViewOffset(width, height, 0, offsetNdcY * height / 2, width, height);
  }
  camera.updateProjectionMatrix();
}
