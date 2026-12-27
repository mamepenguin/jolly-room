import * as THREE from 'three';

// Poses built from parts the character pack names (legs, eyes, seat anchor) and the numbers of its
// "poses" table, so any Muse whose GLB follows its own names can sit, lie and close its eyes.
//   { "kind": "seat", "legPitch": rad, "eyesClosed": bool }   the seat anchor on the room's anchor
//   { "kind": "lie", "backDepth": m, "legPitch": rad, "eyesClosed": bool }   on its back
//   { "kind": "stand", "legPitch": rad, "eyesClosed": bool }   the feet anchor on a floor point
// "rest": { channel: value } is how a part hangs in that pose while no clip moves it.

/** Moves a mesh's origin to the centre of its geometry, keeping it in place, so it scales about it. */
export function repivot(mesh) {
  if (mesh.userData.__pivot) return;
  mesh.geometry.computeBoundingBox();
  const c = mesh.geometry.boundingBox.getCenter(new THREE.Vector3());
  mesh.geometry.translate(-c.x, -c.y, -c.z);
  mesh.position.add(c);
  mesh.userData.__pivot = true;
}

function setEyesClosed(character, closed) {
  const { eyes, eyeHighlights } = character.match;
  const scale = character.pack.eyesClosedScale;
  character.root.traverse((o) => {
    if (eyeHighlights.test(o.name)) {
      o.visible = !closed;
      return;
    }
    if (!eyes.test(o.name)) return;
    const meshes = o.isMesh ? [o] : o.children.filter((c) => c.isMesh);
    for (const m of meshes) {
      repivot(m);
      m.scale.y = closed ? scale : 1;
    }
  });
}

function setLegs(character, pitch) {
  character.root.traverse((o) => {
    if (character.match.legs.test(o.name)) o.rotation.x = pitch;
  });
}

/**
 * Put the character on a room anchor. `group` carries scale; the anchor gives the world
 * position and facing (+z of the anchor is the character's front).
 * @param {string} poseName  a key of the character pack's "poses"
 */
export function placeOnAnchor(group, character, anchor, poseName) {
  const pose = character.pack.poses[poseName];
  if (!pose) throw new Error(`pose "${poseName}": not in the character pack`);
  const scale = group.scale.x;
  const p = anchor.getWorldPosition(new THREE.Vector3());
  const q = anchor.getWorldQuaternion(new THREE.Quaternion());
  if (pose.kind === 'lie') {
    group.quaternion.copy(q).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -Math.PI / 2));
    group.position.copy(p).add(new THREE.Vector3(0, pose.backDepth * scale, 0));
  } else if (pose.kind === 'seat') {
    const seat = character.anchors[character.pack.names.seatAnchor]?.position
      ?? new THREE.Vector3(...character.pack.body.seatFallback);
    group.quaternion.copy(q);
    group.position.copy(p).sub(seat.clone().multiplyScalar(scale).applyQuaternion(q));
  } else {
    throw new Error(`pose "${poseName}": kind "${pose.kind}" is not seat or lie`);
  }
  setLegs(character, pose.legPitch);
  setEyesClosed(character, pose.eyesClosed);
  character.poseState = { kind: pose.kind, legPitch: pose.legPitch, eyesClosed: pose.eyesClosed, rest: pose.rest };
  return group.position.clone();
}

/**
 * The group's transform for standing on a floor point facing `yaw` (rad about +y; 0 faces +z).
 * @returns {{ position: THREE.Vector3, quaternion: THREE.Quaternion }}
 */
export function standTransform(character, scale, floor, yaw) {
  const feet = character.anchors[character.pack.rig.pivots.stand].position;
  return {
    position: new THREE.Vector3(floor.x, floor.y - feet.y * scale, floor.z),
    quaternion: new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw),
  };
}

/** The group's transform for a pose on an anchor, without moving anything. */
export function anchorTransform(character, scale, anchor, poseName) {
  const pose = character.pack.poses[poseName];
  const p = anchor.getWorldPosition(new THREE.Vector3());
  const q = anchor.getWorldQuaternion(new THREE.Quaternion());
  if (pose.kind === 'lie') {
    return {
      quaternion: q.clone().multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -Math.PI / 2)),
      position: p.clone().add(new THREE.Vector3(0, pose.backDepth * scale, 0)),
    };
  }
  const seat = character.anchors[character.pack.names.seatAnchor]?.position
    ?? new THREE.Vector3(...character.pack.body.seatFallback);
  return { quaternion: q.clone(), position: p.clone().sub(seat.clone().multiplyScalar(scale).applyQuaternion(q)) };
}

/** Sets the pose's legs and eyes and records it for the rig, without placing the group; `awake`: the eyes open in any pose. */
export function setPoseParts(character, poseName, awake = false) {
  const own = character.pack.poses[poseName], pose = awake ? { ...own, eyesClosed: false } : own;
  setLegs(character, pose.legPitch);
  setEyesClosed(character, pose.eyesClosed);
  character.poseState = { kind: pose.kind, legPitch: pose.legPitch, eyesClosed: pose.eyesClosed, rest: pose.rest };
}
