// The clock and the calendar on the wall tell the app's time: a drawn face with real hands, and a
// page redrawn each day.
import * as THREE from 'three';

const canvasTexture = (w, h, flip) => {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; t.flipY = flip;
  return { c, g: c.getContext('2d'), t };
};

const findMesh = (root, name) => { let m = null; root.getObjectByName(name)?.traverse((o) => { if (o.isMesh) m = o; }); return m; };

export function makeClockFace(root, lib, F) {
  const face = findMesh(root, 'Clock_Face'), host = root.getObjectByName('Wall_Clock');
  if (!face || !host) return null;
  const { g, t } = canvasTexture(512, 512, false);
  const R = 256;
  g.fillStyle = F.face ?? '#f3ecdc'; g.fillRect(0, 0, 512, 512);
  g.translate(R, R);
  for (let i = 0; i < 60; i++) {
    const hour = i % 5 === 0;
    g.save(); g.rotate(i * Math.PI / 30);
    g.fillStyle = hour ? (F.mark ?? '#2b211a') : 'rgba(70,52,38,0.55)';
    g.fillRect(hour ? -4 : -1.5, -R + 26, hour ? 8 : 3, hour ? (i % 15 ? 26 : 38) : 12);
    g.restore();
  }
  t.needsUpdate = true;
  face.material = lib.picture(t, { rough: 0.6 });
  face.name = 'Wall_Clock_Face';
  const pivot = new THREE.Group();
  pivot.position.copy(host.position); pivot.position.z += 0.020; pivot.name = 'Wall_Clock_Hands';
  const mat = lib.surface({ color: F.hand ?? '#1d1613', rough: 0.35 }, false);
  const hand = (w, l, tail, z) => {
    const s = new THREE.Shape(); s.moveTo(-w / 2, -tail); s.lineTo(w / 2, -tail); s.lineTo(w * 0.32, l); s.lineTo(-w * 0.32, l); s.closePath();
    const h = new THREE.Mesh(new THREE.ExtrudeGeometry(s, { depth: 0.002, bevelEnabled: false }), mat); h.position.z = z; pivot.add(h); return h;
  };
  const hourHand = hand(0.012, 0.078, 0.018, 0), minuteHand = hand(0.008, 0.118, 0.022, 0.004);
  const cap = new THREE.Mesh(new THREE.SphereGeometry(0.008, 16, 10), mat); cap.position.z = 0.006; pivot.add(cap);
  host.parent.add(pivot);
  return { set(h, m) { hourHand.rotation.z = -((h % 12) + m / 60) / 12 * Math.PI * 2; minuteHand.rotation.z = -(m / 60) * Math.PI * 2; } };
}

const DAYS = ['日', '月', '火', '水', '木', '金', '土'];

export function makeCalendarPage(root, lib, F) {
  const page = findMesh(root, 'Calendar_Page');
  if (!page) return null;
  const { g, t } = canvasTexture(440, 400, false);
  page.material = lib.picture(t, { rough: 0.9 });
  let key = '';
  return {
    set(year, month, day, weekday) {
      if (key === `${year}-${month}-${day}`) return;
      key = `${year}-${month}-${day}`;
      g.fillStyle = F.paper ?? '#faf7ef'; g.fillRect(0, 0, 440, 400);
      g.fillStyle = F.ink ?? '#3a3f4c'; g.textBaseline = 'middle'; g.textAlign = 'left'; g.font = '600 46px "Hiragino Sans", sans-serif'; g.fillText(String(month), 24, 40);
      g.font = '500 22px "Hiragino Sans", sans-serif'; g.fillText(String(year), 24 + (month > 9 ? 66 : 40), 48);
      const first = (weekday - ((day - 1) % 7) + 7) % 7, count = new Date(year, month, 0).getDate();
      g.textAlign = 'center';
      for (let i = 0; i < 7; i++) { g.fillStyle = i === 0 ? (F.red ?? '#b8463c') : i === 6 ? (F.blue ?? '#3b66a0') : '#7d7a72'; g.font = '500 19px "Hiragino Sans", sans-serif'; g.fillText(DAYS[i], 42 + i * 59, 92); }
      for (let d = 1; d <= count; d++) {
        const k = first + d - 1, x = 42 + (k % 7) * 59, y = 134 + Math.floor(k / 7) * 47;
        if (d === day) { g.fillStyle = F.today ?? '#d3553f'; g.beginPath(); g.arc(x, y, 21, 0, 7); g.fill(); }
        g.fillStyle = d === day ? '#fff' : k % 7 === 0 ? '#b8463c' : k % 7 === 6 ? '#3b66a0' : '#3a3f4c'; g.font = `${d === day ? 700 : 500} 25px "Hiragino Sans", sans-serif`; g.fillText(String(d), x, y + 1);
      }
      t.needsUpdate = true;
    },
  };
}
