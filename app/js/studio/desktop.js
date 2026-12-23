// What the monitor shows while it is on: a picture of the island's own sky, a chat and a player.
// The chat is `screen.chat` of the behaviour pack: up to four of { "from": "me" | "friend", "text": "…" }.
import * as THREE from 'three';

const W = 1280, H = 720;

function wallpaper(g) {
  const sky = g.createLinearGradient(0, 0, 0, H);
  sky.addColorStop(0, '#1b2f7a'); sky.addColorStop(0.45, '#4f6fc4'); sky.addColorStop(0.72, '#f0a98c'); sky.addColorStop(1, '#ffdcae');
  g.fillStyle = sky; g.fillRect(0, 0, W, H);
  let s = 7;
  const rnd = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
  for (let i = 0; i < 90; i++) { g.fillStyle = `rgba(255,255,255,${0.2 + 0.6 * rnd()})`; const r = 0.6 + rnd() * 1.3; g.beginPath(); g.arc(rnd() * W, rnd() * H * 0.45, r, 0, 7); g.fill(); }
  for (let k = 0; k < 4; k++) {
    g.fillStyle = ['rgba(255,214,190,0.55)', 'rgba(246,190,190,0.65)', 'rgba(196,160,206,0.8)', 'rgba(120,116,186,0.95)'][k];
    g.beginPath(); g.moveTo(0, H);
    const y = 470 + k * 58;
    for (let x = 0; x <= W; x += 8) g.lineTo(x, y + 26 * Math.sin(x * 0.006 + k * 2.1) + 15 * Math.abs(Math.sin(x * 0.021 + k)) * -1 + 6 * Math.sin(x * 0.05 + k * 5));
    g.lineTo(W, H); g.fill();
  }
}

const card = (g, x, y, w, h, r, fill) => { g.fillStyle = fill; g.beginPath(); g.roundRect(x, y, w, h, r); g.fill(); };

function windows(g, chat) {
  const font = (px, w = 500) => { g.font = `${w} ${px}px -apple-system, "Hiragino Sans", "Noto Sans JP", sans-serif`; };
  g.save(); g.shadowColor = 'rgba(10,14,50,0.45)'; g.shadowBlur = 44; g.shadowOffsetY = 16;
  card(g, 92, 70, 640, 500, 20, 'rgba(250,250,253,0.97)');
  card(g, 800, 330, 388, 238, 22, 'rgba(26,30,58,0.92)');
  g.restore();
  // chat
  card(g, 92, 70, 190, 500, 20, '#e8ebf5');
  ['#ff6b5e', '#ffbf4a', '#52c96a'].forEach((c, i) => { g.fillStyle = c; g.beginPath(); g.arc(120 + i * 24, 98, 7.5, 0, 7); g.fill(); });
  [['#f3efe6', 0.9], ['#3f8ff0', 0.6], ['#f2a7b8', 0.7], ['#8ac08f', 0.5]].forEach(([c, l], i) => {
    if (i === 0) card(g, 104, 132, 166, 56, 12, '#cfd8f2');
    g.fillStyle = c; g.beginPath(); g.arc(134, 160 + i * 66, 18, 0, 7); g.fill();
    card(g, 162, 149 + i * 66, 88 * l, 9, 4, '#5a6488'); card(g, 162, 165 + i * 66, 78 * l + 10, 7, 3, '#aab2cc');
  });
  font(21, 600);
  chat.slice(0, 4).forEach(({ from, text }, i) => {
    const me = from === 'me', w = Math.min(Math.ceil(g.measureText(text).width), 330);
    const y = 122 + i * 84, x = me ? 708 - w - 34 : 340;
    if (!me) { g.fillStyle = '#f3efe6'; g.beginPath(); g.arc(318, y + 24, 17, 0, 7); g.fill(); g.strokeStyle = '#d9d2c4'; g.lineWidth = 2; g.stroke(); }
    card(g, x + 4, y, w + 30, 50, 22, me ? '#3f7ff0' : '#e6e9f3');
    g.fillStyle = me ? '#ffffff' : '#283050'; g.fillText(text, x + 20, y + 32, 330);
  });
  card(g, 306, 500, 402, 46, 23, '#eceff7');
  // player
  const art = g.createLinearGradient(824, 354, 924, 454); art.addColorStop(0, '#ff9f7a'); art.addColorStop(1, '#6a58d8');
  card(g, 824, 354, 100, 100, 16, art);
  g.fillStyle = 'rgba(255,255,255,0.9)'; g.beginPath(); g.arc(874, 404, 21, 0, 7); g.fill(); g.fillStyle = '#5b4bb8'; g.beginPath(); g.arc(874, 404, 7, 0, 7); g.fill();
  g.fillStyle = '#ffffff'; font(23, 700); g.fillText('雪あかり', 946, 392);
  g.fillStyle = 'rgba(255,255,255,0.6)'; font(17); g.fillText('くもの島ラジオ', 946, 422);
  card(g, 824, 482, 340, 7, 3, 'rgba(255,255,255,0.22)'); card(g, 824, 482, 146, 7, 3, '#ffffff');
  g.fillStyle = '#ffffff'; g.beginPath(); g.arc(970, 485.5, 8, 0, 7); g.fill();
  g.fillRect(984, 514, 7, 26); g.fillRect(998, 514, 7, 26);
  for (const d of [-1, 1]) { const x = 994 + d * 74; g.beginPath(); g.moveTo(x + d * 14, 527); g.lineTo(x - d * 8, 514); g.lineTo(x - d * 8, 540); g.fill(); }
  // dock
  card(g, 452, 636, 376, 62, 20, 'rgba(255,255,255,0.32)');
  ['#4aa3ff', '#ff8a6a', '#ffd257', '#7fd08a', '#b08cff', '#f3f3f7'].forEach((c, i) => card(g, 468 + i * 58, 646, 42, 42, 12, c));
}

export function makeDesktop(chat = []) {
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d');
  wallpaper(g); windows(g, chat);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.flipY = false; t.anisotropy = 8;
  return t;
}
