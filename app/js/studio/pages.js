// The pages of a storybook, drawn once for every book of the room: words nobody has to read, and pictures in thin washes.
import * as THREE from 'three';

const PAGE = [512, 596], COLS = 3, ROWS = 2, EDGES = 104;
const WIDE = PAGE[0] * COLS, HIGH = PAGE[1] * ROWS + EDGES, INSET = 3;
const PAGES = COLS * ROWS;

/** Where on the picture things are, as uv: `of` a page (u to its right, v up from its foot), `edge` of the stacked sheets (u along, v up). */
export const INKED = {
  of(n, u, v) {
    const i = n % PAGES, x = (i % COLS) * PAGE[0] + INSET + u * (PAGE[0] - 2 * INSET), y = Math.floor(i / COLS) * PAGE[1] + INSET + (1 - v) * (PAGE[1] - 2 * INSET);
    return [x / WIDE, 1 - y / HIGH];
  },
  edge: (u, v) => [0.02 + 0.96 * u, (4 + v * (EDGES - 8)) / HIGH],
};

const STORY = [
  'At the edge of the wood, where the last lamp of the village gives out, there stood a house no larger than a haystack. Whoever passed it at night saw a yellow window, and in the window a cup, and beside the cup two paws folded as if in thought.',
  'Nobody knew how long it had lived there. The baker said ten winters. The owl, who was older, said only that the house had not been there and then it had, the way mushrooms are.',
  'That evening the snow came early. It came without wind, straight down, and covered the path, the gate, and the bucket by the well. When it had covered everything it could reach it went on falling, for the pleasure of it.',
  'Then somebody knocked. It was a very small knock, low on the door, and it was followed by a sneeze.',
  '“You had better come in,” said the voice inside, “before you are the same colour as everything else.” And the door opened, and the light lay down across the snow like a rug.',
  'They drank their tea without a word, for it was too hot to say anything about. The star on the sill had stopped shivering. It gave off a little light now, about as much as a match, and smelled faintly of iron and oranges.',
  '“I was on my way down,” it said at last, “to see what it is that you all look at from there.” They went to the window together. There was the wood, and the snow, and over it, very far away, the place the star had come from.',
  '“Well,” said the star after a while. “It is better from here.” In the morning the path had two rows of footprints, and one of them did not come back.',
];

const INK = '#3b322b', FAINT = 'rgba(59,50,43,0.55)';

/** Lines of `text` as wide as `w`, spread to both edges; returns where the next line goes. */
function setText(g, text, x, y, w, size, { drop = 0 } = {}) {
  g.font = `${size}px Georgia, "Times New Roman", serif`; g.fillStyle = INK; g.textBaseline = 'alphabetic';
  const lead = size * 1.52;
  let row = 0;
  const words = text.split(' ');
  for (let from = 0; from < words.length; row++) {
    const indent = drop && row < 3 ? drop : row === 0 ? size * 1.2 : 0, room = w - indent;
    let to = from + 1;
    while (to < words.length && g.measureText(words.slice(from, to + 1).join(' ')).width <= room) to++;
    const line = words.slice(from, to), wide = line.map((s) => g.measureText(s).width), last = to >= words.length;
    const gap = last ? size * 0.28 : (room - wide.reduce((a, b) => a + b, 0)) / Math.max(1, line.length - 1);
    let at = x + indent;
    line.forEach((s, i) => { g.fillText(s, at, y + row * lead); at += wide[i] + gap; });
    from = to;
  }
  return y + row * lead;
}

const wash = (g, colour, alpha, path) => { g.save(); g.globalAlpha = alpha; g.fillStyle = colour; g.beginPath(); path(g); g.fill(); g.restore(); };
const star = (g, x, y, r) => { for (let i = 0; i < 10; i++) { const a = i * Math.PI / 5 - Math.PI / 2, k = i % 2 ? r * 0.42 : r; g[i ? 'lineTo' : 'moveTo'](x + Math.cos(a) * k, y + Math.sin(a) * k); } g.closePath(); };
const fir = (g, x, y, h) => { for (let k = 0; k < 4; k++) { const top = y - h + k * h * 0.2, foot = top + h * 0.36, r = h * (0.13 + k * 0.055); g.moveTo(x, top); g.lineTo(x + r, foot); g.lineTo(x - r, foot); g.closePath(); } };

/** A night over the wood in a rounded frame: `snow` with the house in it, or the lake. */
function picture(g, x, y, w, h, kind, rand) {
  g.save();
  g.beginPath(); g.roundRect(x, y, w, h, 14); g.clip();
  const sky = g.createLinearGradient(0, y, 0, y + h); sky.addColorStop(0, '#4f6c93'); sky.addColorStop(0.62, '#a9bccb'); sky.addColorStop(1, '#e9d9bd');
  g.fillStyle = sky; g.fillRect(x, y, w, h);
  for (let i = 0; i < 46; i++) wash(g, '#fff8e2', 0.35 + 0.5 * rand(), (c) => c.arc(x + rand() * w, y + rand() * h * 0.6, 0.8 + 1.6 * rand(), 0, 7));
  wash(g, '#fbeec2', 0.28, (c) => c.arc(x + w * 0.74, y + h * 0.24, w * 0.15, 0, 7)); wash(g, '#fdf3d0', 0.95, (c) => c.arc(x + w * 0.74, y + h * 0.24, w * 0.085, 0, 7));
  for (const [far, colour, a] of [[0, '#6c8794', 0.55], [1, '#48656b', 0.7], [2, '#2f4a4c', 0.85]]) for (let i = 0; i < 9 - far * 2; i++) {
    const at = x + w * ((i + 0.2 + 0.6 * rand()) / (9 - far * 2)); if (far === 2 && Math.abs(at - x - w * 0.45) < w * 0.2) continue;
    wash(g, colour, a, (c) => fir(c, at, y + h * (0.7 + far * 0.055), h * (0.2 + 0.09 * far + 0.08 * rand())));
  }
  if (kind === 'snow') {
    wash(g, '#f4f1ea', 1, (c) => { c.moveTo(x, y + h * 0.78); c.bezierCurveTo(x + w * 0.3, y + h * 0.68, x + w * 0.6, y + h * 0.84, x + w, y + h * 0.72); c.lineTo(x + w, y + h); c.lineTo(x, y + h); });
    const [a, b, s] = [x + w * 0.45, y + h * 0.79, w * 0.13];
    wash(g, '#7d5a45', 1, (c) => c.rect(a - s, b - s * 1.1, s * 2, s * 1.2)); wash(g, '#f7f4ee', 1, (c) => { c.moveTo(a - s * 1.35, b - s); c.lineTo(a, b - s * 2.2); c.lineTo(a + s * 1.35, b - s); });
    wash(g, '#ffd277', 0.35, (c) => c.arc(a, b - s * 0.45, s * 0.9, 0, 7)); wash(g, '#ffdf96', 1, (c) => c.rect(a - s * 0.32, b - s * 0.75, s * 0.64, s * 0.6));
    g.strokeStyle = '#7d5a45'; g.lineWidth = 2.5; g.beginPath(); g.moveTo(a, b - s * 0.75); g.lineTo(a, b - s * 0.15); g.moveTo(a - s * 0.32, b - s * 0.45); g.lineTo(a + s * 0.32, b - s * 0.45); g.stroke();
    for (let i = 0; i < 7; i++) wash(g, '#b9c4cc', 0.8, (c) => c.ellipse(a + s * 0.2 + i * 13, b + s * 0.35 + i * 9 + (i % 2) * 6, 4, 2.4, 0.4, 0, 7));
  } else {
    wash(g, '#5f84a0', 0.9, (c) => c.rect(x, y + h * 0.74, w, h)); wash(g, '#fdf3d0', 0.5, (c) => { for (let i = 0; i < 9; i++) { const k = w * (0.1 - i * 0.008); c.rect(x + w * 0.74 - k, y + h * (0.77 + i * 0.025), 2 * k, 2.4); } });
    wash(g, '#6b4a36', 1, (c) => { c.moveTo(x + w * 0.2, y + h * 0.83); c.quadraticCurveTo(x + w * 0.36, y + h * 0.95, x + w * 0.52, y + h * 0.83); }); wash(g, '#ffe49b', 1, (c) => star(c, x + w * 0.33, y + h * 0.795, w * 0.045)); wash(g, '#efe6d6', 1, (c) => { c.ellipse(x + w * 0.42, y + h * 0.8, w * 0.032, h * 0.045, 0, 0, 7); });
  }
  // thin colour, with the paper in it
  wash(g, '#fffaf0', 0.26, (c) => c.rect(x, y, w, h));
  g.restore();
  g.strokeStyle = FAINT; g.lineWidth = 1.6; g.beginPath(); g.roundRect(x, y, w, h, 14); g.stroke();
}

/** @returns {THREE.CanvasTexture}  on white, for the colour of the paper to tint */
export function drawPages() {
  const c = document.createElement('canvas'); c.width = WIDE; c.height = HIGH;
  const g = c.getContext('2d');
  let seed = 7; const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  g.fillStyle = '#ffffff'; g.fillRect(0, 0, WIDE, HIGH);
  for (let n = 0; n < PAGES; n++) {
    const X = (n % COLS) * PAGE[0], Y = Math.floor(n / COLS) * PAGE[1], onLeft = n % 2 === 0, inner = 62, outer = 46, x = X + (onLeft ? outer : inner), w = PAGE[0] - inner - outer, y = Y + 62;
    g.save(); g.beginPath(); g.rect(X, Y, ...PAGE); g.clip();
    if (n === 0) picture(g, x, y, w, 330, 'snow', rand), setText(g, STORY[3], x, y + 376, w, 21);
    if (n === 1) {
      g.textAlign = 'center'; g.fillStyle = INK; g.font = 'italic 27px Georgia, "Times New Roman", serif'; g.fillText('The Lamp at the Edge', x + w / 2, y + 22); g.textAlign = 'left';
      wash(g, '#a8443a', 1, (k) => star(k, x + w / 2, y + 52, 8));
      g.fillStyle = '#a8443a'; g.font = '74px Georgia, "Times New Roman", serif'; g.fillText('A', x - 2, y + 142);
      setText(g, STORY[1], x, setText(g, STORY[0].slice(1), x, y + 100, w, 20, { drop: 58 }), w, 20);
    }
    if (n === 2) setText(g, STORY[4], x, setText(g, STORY[2], x, y + 16, w, 21), w, 21);
    if (n === 3) picture(g, x, y, w, 420, 'lake', rand);
    if (n === 4) { const end = setText(g, STORY[5], x, y + 16, w, 21); wash(g, '#d79a3a', 0.9, (k) => star(k, x + w / 2, end + 54, 34)); wash(g, '#e9c069', 0.35, (k) => k.arc(x + w / 2, end + 54, 58, 0, 7)); }
    if (n === 5) setText(g, STORY[7], x, setText(g, STORY[6], x, y + 16, w, 21), w, 21);
    g.fillStyle = FAINT; g.font = '15px Georgia, "Times New Roman", serif'; g.textAlign = 'center'; g.fillText(String(24 + n), x + w / 2, Y + PAGE[1] - 28); g.textAlign = 'left';
    // it goes down into the gutter
    const dim = g.createLinearGradient(onLeft ? X + PAGE[0] : X, 0, onLeft ? X + PAGE[0] - 88 : X + 88, 0); dim.addColorStop(0, 'rgba(78,58,40,0.42)'); dim.addColorStop(0.35, 'rgba(78,58,40,0.13)'); dim.addColorStop(1, 'rgba(78,58,40,0)');
    g.fillStyle = dim; g.fillRect(X, Y, ...PAGE);
    g.restore();
  }
  // the edges of the sheets, one line each
  for (let y = PAGE[1] * ROWS; y < HIGH; y++) { g.fillStyle = `rgba(96,72,48,${(0.06 + 0.34 * rand() ** 2).toFixed(3)})`; g.fillRect(0, y, WIDE, 1); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}
