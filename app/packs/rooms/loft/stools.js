// the footstool a small body stands on to reach a window or a nightstand
const put = (g, m, x, y, z, rx = 0, ry = 0, rz = 0) => { m.position.set(x, y, z); m.rotation.set(rx, ry, rz); g.add(m); return m; };
export const shapes = {
  // a round footstool, a knitted cover on turned legs
  hopStool(P, { THREE, mesh, turned, material }) {
    const g = new THREE.Group(), H = P.height, R = 0.235;
    const k = mesh(turned([[0, H - 0.115], [R - 0.03, H - 0.115], [R - 0.006, H - 0.100], [R, H - 0.066], [R - 0.004, H - 0.032], [R - 0.028, H - 0.010], [R - 0.08, H - 0.001], [0, H]], 48), material('throw'), 'cover'); g.add(k);
    put(g, mesh(turned([[0, 0], [R - 0.035, 0], [R - 0.028, 0.010], [R - 0.028, 0.030], [0, 0.030]], 48), material('wood_oak'), 'ring'), 0, H - 0.142, 0);
    for (let i = 0; i < 4; i++) { const a = Math.PI / 4 + i * Math.PI / 2, L = H - 0.13; put(g, mesh(turned([[0, 0], [0.013, 0], [0.017, 0.02], [0.021, L * 0.6], [0.019, L], [0, L]], 20), material('wood_oak'), 'leg'), Math.cos(a) * 0.165, 0, Math.sin(a) * 0.165, -Math.sin(a) * 0.10, 0, Math.cos(a) * 0.10); }
    return { object: g };
  },
};
