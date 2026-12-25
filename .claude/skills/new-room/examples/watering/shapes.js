export const shapes = {
  // 小さな鉢植え。飾るだけで、手には取らない
  'my-flowerPot'(P, { THREE, mesh, turned, material }) {
    const g = new THREE.Group(), r = P.radius, h = P.height, leaf = material(P.leaf), petal = material(P.petal);
    g.add(mesh(turned([[0.0001, 0], [r * 0.7, 0], [r * 0.92, h * 0.76], [r, h * 0.78], [r, h - 0.002], [r * 0.97, h], [r * 0.88, h - 0.002], [r * 0.86, h * 0.8]]), material(P.pot), 'Pot'));
    const soil = mesh(new THREE.CylinderGeometry(r * 0.87, r * 0.87, 0.004, 24), material(P.soil), 'Pot_Soil'); soil.position.y = h * 0.86; g.add(soil);
    for (const [turn, lean, tall] of [[0.4, 0.16, 1], [2.5, 0.24, 0.82], [4.6, 0.3, 0.7]]) {
      const plant = new THREE.Group(), l = P.stem * tall;
      const stem = mesh(new THREE.CylinderGeometry(0.0022, 0.003, l, 8), leaf, 'Pot_Stem'); stem.position.y = l / 2; plant.add(stem);
      for (const side of [-1, 1]) {
        const blade = mesh(new THREE.SphereGeometry(1, 14, 10), leaf, 'Pot_Leaf');
        blade.scale.set(0.009, l * 0.34, 0.0025); blade.position.set(side * 0.013, l * 0.36, 0); blade.rotation.z = -side * 0.4; plant.add(blade);
      }
      for (let k = 0; k < 5; k++) {
        const a = (k / 5) * Math.PI * 2, p = mesh(new THREE.SphereGeometry(1, 14, 10), petal, 'Pot_Petal');
        p.scale.set(0.009, 0.017, 0.005); p.position.set(Math.sin(a) * 0.0075, l + 0.01, Math.cos(a) * 0.0075); p.rotation.set(Math.cos(a) * 0.16, a, 0, 'YXZ'); plant.add(p);
      }
      plant.position.set(Math.sin(turn) * r * 0.3, h * 0.86, Math.cos(turn) * r * 0.3); plant.rotation.set(Math.cos(turn) * lean, 0, -Math.sin(turn) * lean); g.add(plant);
    }
    return { object: g };
  },

  // 注ぎ口は +z、取っ手は -z。底は y = 0
  'my-wateringCan'(P, { THREE, mesh, turned, material }) {
    const g = new THREE.Group(), body = material(P.body), r = P.radius, h = P.height;
    g.add(mesh(turned([[0.0001, 0], [r * 0.97, 0], [r, 0.004], [r * 0.9, h - 0.002], [r * 0.87, h], [r * 0.83, h - 0.002], [r * 0.92, 0.01], [0.0001, 0.008]]), body, 'Can_Body'));   // 外側、縁、内側の順

    const handle = mesh(new THREE.TorusGeometry(h * 0.34, 0.006, 10, 24, Math.PI), body, 'Can_Handle');
    handle.position.set(0, h * 0.5, -r * 0.92); handle.rotation.set(0, Math.PI / 2, -Math.PI / 2, 'YXZ');

    const from = new THREE.Vector3(0, h * 0.25, r * 0.85), tip = new THREE.Vector3(0, h * 1.05, r + 0.075), along = tip.clone().sub(from);
    const spout = mesh(new THREE.CylinderGeometry(0.006, 0.012, along.length(), 14), body, 'Can_Spout');
    spout.position.copy(from).addScaledVector(along, 0.5); spout.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), along.clone().normalize());
    const rose = mesh(new THREE.CylinderGeometry(0.018, 0.008, 0.014, 18), body, 'Can_Rose');
    rose.position.copy(tip); rose.quaternion.copy(spout.quaternion);
    g.add(handle, spout, rose);

    // 水: 動きの `<持ち手>.water` を 1 にしている間だけ出る
    const water = new THREE.Group(), wet = material(P.water);
    water.position.copy(tip); water.visible = false;
    for (const [x, z] of [[0, 0], [0.01, 0.004], [-0.01, 0.003], [0.003, -0.01], [-0.004, 0.011]]) {
      const thread = mesh(new THREE.CylinderGeometry(0.0012, 0.0016, P.fall, 6), wet, 'Can_Water');
      thread.position.set(x, -P.fall / 2, z); water.add(thread);
    }
    g.add(water);
    const turn = new THREE.Quaternion();
    return {
      object: g,
      parts: { water: (v) => { water.visible = v > 0.02; water.scale.set(1, Math.max(v, 0.02), 1); } },
      // 持って傾けても、水はまっすぐ下へ落ちる
      tick: () => { water.quaternion.copy(g.getWorldQuaternion(turn)).invert(); },
    };
  },
};
