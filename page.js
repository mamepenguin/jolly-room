// The page where a room is picked. Everything there is to pick, and where each layer lies, comes from room.json, which cut.py makes.
import { makePainter } from './paint.js';

const $ = (i) => document.getElementById(i);
const D = await (await fetch('room.json')).json();
const KEPT = 'jolly-room-picks-2', SLOTS = Object.keys(D.slots), FIRST = 'basic';
const painter = makePainter($('picture'), D, () => draw());

const colourOf = (v) => /#[0-9a-f]{6}$/.exec(v ?? '')?.[0] ?? '', surfaceOf = (v) => (v ?? '').replace(/:?#[0-9a-f]{6}$/, '');
/** What was picked, without what is no longer there. tints: { set of colours: { place: 'surface:#colour' } } */
function sound(o) {
  const ofPlace = (k, v) => typeof v === 'string' && (colourOf(v) || surfaceOf(v)) && (!surfaceOf(v) || surfaceOf(v) in D.places[k].surfaces);
  return {
    colors: o?.colors in D.colors ? o.colors : FIRST,
    ...Object.fromEntries(SLOTS.map((k) => [k, o?.[k] in D.slots[k].pieces ? o[k] : D.slots[k].default])),
    tints: Object.fromEntries(Object.keys(D.colors).map((c) => [c, Object.fromEntries(Object.entries(o?.tints?.[c] ?? {}).filter(([k, v]) => k in D.places && ofPlace(k, v)))])),
  };
}
let kept = null;
try { kept = JSON.parse(localStorage.getItem(KEPT)); } catch { /* a page that may keep nothing starts anew */ }
let s = sound(kept), tab = 'colors', place = D.order[0], turn = 0;

const tints = () => s.tints[s.colors];
const lies = (k) => surfaceOf(tints()[k]) || D.bySeat[s.chair].stands[s.colors][k];
const shows = (k) => colourOf(tints()[k]) || D.paint[s.colors][s.chair][k];
export const line = (p = s) => `[jolly-room room=${D.room} colors=${p.colors} ${[...SLOTS.map((k) => `${k}=${p[k]}`), ...Object.entries(p.tints[p.colors]).map(([k, v]) => `${k}=${v}`)].join(' ')}]`;

async function draw() {
  const me = ++turn;
  $('view').ariaBusy = 'true';
  $('again').hidden = true;
  for (const wait of [500, 1500, null]) {
    try {
      if (await painter.draw({ ...s, tints: tints(), lies, shows }, () => me === turn)) $('view').ariaBusy = 'false';
      return;
    } catch (e) {
      if (me !== turn) return;
      // the picture is still that of the room before, and says so
      if (wait === null) { console.warn(e); $('again').hidden = false; $('view').ariaBusy = 'false'; return; }
      await new Promise((r) => { setTimeout(r, wait); });
      if (me !== turn) return;
    }
  }
}

function tint(k, { surface = surfaceOf(tints()[k]), colour = colourOf(tints()[k]) }) {
  const plain = surface === D.bySeat[s.chair].stands[s.colors][k] ? '' : surface;
  const v = [plain, colour === D.paint[s.colors][s.chair][k] ? '' : colour].filter(Boolean).join(':');
  const { [k]: _, ...rest } = tints();
  s = { ...s, tints: { ...s.tints, [s.colors]: v ? { ...rest, [k]: v } : rest } };
}

/** A row of which one is picked, by mouse, touch or arrow keys. */
function radio(box, list, cur, inside, set) {
  const had = box.contains(document.activeElement), at = Math.max(0, list.findIndex(([id]) => id === cur));
  box.replaceChildren(...list.map(([id, name], i) => {
    const b = document.createElement('button');
    b.role = 'radio'; b.ariaChecked = String(id === cur); b.tabIndex = i === at ? 0 : -1; b.dataset.id = id;
    b.append(...inside(id), name);
    b.onclick = () => { b.focus(); set(id); show(); };
    return b;
  }));
  box.onkeydown = (e) => {
    const d = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
    if (!d) return;
    e.preventDefault(); set(list[(at + d + list.length) % list.length][0]); show();
  };
  if (had) box.children[at]?.focus();
}

const picture = (src) => { const p = document.createElement('span'), i = new Image(); p.className = 'pic'; i.src = `img/small/${src}.webp`; i.alt = ''; p.append(i); return [p]; };

function tune() {
  $('tune').hidden = tab !== 'colors' || !painter.tunes;
  const own = tints()[place], P = D.places[place], none = () => [];
  radio($('places'), D.order.map((k) => [k, D.places[k].name]), place, none, (k) => { place = k; });
  const surfaces = Object.entries(P.surfaces);
  $('surfaces').hidden = !surfaces.length;
  radio($('surfaces'), surfaces, lies(place), none, (v) => tint(place, { surface: v }));
  const now = shows(place), offered = [...new Set([D.paint[s.colors][s.chair][place], ...Object.values(D.paint).map((c) => c[s.chair][place])])];
  $('swatches').replaceChildren(...offered.map((c) => {
    const b = document.createElement('button');
    b.style.background = c; b.ariaLabel = c; b.ariaPressed = String(c === now);
    b.onclick = () => { tint(place, { colour: c }); show(); [...$('swatches').children].find((x) => x.ariaPressed === 'true')?.focus(); };
    return b;
  }));
  $('colour').value = now;
  $('undo').hidden = !own;
}

/** Scrolls a row sideways to the one that is picked, and nothing else: scrollIntoView would take the whole list back up. */
function bring(row, which) {
  const b = row.querySelector(which).getBoundingClientRect(), r = row.getBoundingClientRect();
  if (b.left < r.left || b.right > r.right) row.scrollLeft += (b.left + b.right - r.left - r.right) / 2;
}

function show() {
  try { localStorage.setItem(KEPT, JSON.stringify(s)); } catch { /* it is only not kept */ }
  $('tabs').replaceChildren(...[['colors', '色'], ...SLOTS.map((k) => [k, D.slots[k].name])].map(([k, n]) => {
    const b = document.createElement('button');
    b.role = 'tab'; b.ariaSelected = String(k === tab); b.textContent = n; b.onclick = () => { tab = k; show(); };
    return b;
  }));
  bring($('tabs'), '[aria-selected=true]');
  const colours = tab === 'colors', list = Object.entries(colours ? D.colors : D.slots[tab].pieces);
  $('opts').ariaLabel = colours ? '色' : D.slots[tab].name;
  radio($('opts'), list, s[tab], (id) => picture(colours ? `${id}/base` : `${s.colors}/${tab}-${id}`), (v) => { s = { ...s, [tab]: v }; });
  bring($('opts'), '[aria-checked=true]');
  $('dots').replaceChildren(...Object.entries(D.box).map(([k, [x0, y0, x1, y1]]) => {
    const b = document.createElement('button');
    b.style.left = `${(x0 + x1) / 20}%`; b.style.top = `${(y0 + y1) / 20}%`;
    b.ariaLabel = D.slots[k].name; b.ariaPressed = String(k === tab); b.onclick = () => { tab = k; show(); };
    return b;
  }));
  tune();
  draw();
}

const [left] = D.edge;
document.documentElement.style.setProperty('--sky', left[0]); document.documentElement.style.setProperty('--grass', left.at(-1));
['--left', '--right'].forEach((n, i) => document.documentElement.style.setProperty(n, `linear-gradient(${D.edge[i]})`));
$('colour').oninput = (e) => { tint(place, { colour: e.target.value }); draw(); };
$('colour').onchange = show;
$('undo').onclick = () => { tint(place, { surface: '', colour: '' }); show(); $('places').querySelector('[aria-checked=true]').focus(); };
$('send').onclick = async () => {
  $('msg').value = `部屋を選んだよ。これでお願い！\n${line()}`;
  let ok = true;
  try { await navigator.clipboard.writeText($('msg').value); } catch { ok = false; }
  $('dt').textContent = ok ? 'コピーしました。Muse に送ってください' : 'この文を Muse に送ってください';
  $('dlg').showModal();
  if (!ok) $('msg').select();
};
$('again').onclick = draw;
$('shut').onclick = () => $('dlg').close();
// for dev/setup-page/check.mjs
window.setupPage = { D, line, pick: (o) => { s = sound({ ...o, tints: { [o.colors]: o.tints ?? {} } }); show(); }, busy: () => $('view').ariaBusy === 'true' };
show();
