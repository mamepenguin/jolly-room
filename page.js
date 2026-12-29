// The page where a room is picked. The rooms come from rooms.json; everything there is to pick in one, and where each layer lies,
// from the room.json of that room, which cut.py makes.
// All files of the page are asked for with the mark that stamp.py puts in index.html, so that a kept one of another version is not mixed in.
const V = new URL(import.meta.url).search;
const { makePainter } = await import(`./paint.js${V}`);

const $ = (i) => document.getElementById(i);
const load = async (n) => { const r = await fetch(`${n}.json${V}`); if (!r.ok) throw new Error(`${n} did not come`); return r.json(); };
const { rooms: ROOMS } = await load('rooms');
const KEPT = 'jolly-room-picks-3', KEPT_ONE = 'jolly-room-picks-2', FIRST = 'basic';
const painter = makePainter($('picture'), () => draw());
let D = null, SLOTS = [];
/** What a tab offers: a place for furniture, or the picture on the wall. */
const slotOf = (k) => D.slots[k] ?? D.hung[k];

const colourOf = (v) => /#[0-9a-f]{6}$/.exec(v ?? '')?.[0] ?? '', surfaceOf = (v) => (v ?? '').replace(/:?#[0-9a-f]{6}$/, '');
/** What was picked, without what is no longer there. tints: { set of colours: { place: 'surface:#colour' } } */
function sound(o) {
  const ofPlace = (k, v) => typeof v === 'string' && (colourOf(v) || surfaceOf(v)) && (!surfaceOf(v) || surfaceOf(v) in D.places[k].surfaces);
  return {
    colors: o?.colors in D.colors ? o.colors : FIRST,
    ...Object.fromEntries(SLOTS.map((k) => [k, o?.[k] in slotOf(k).pieces ? o[k] : slotOf(k).default])),
    tints: Object.fromEntries(Object.keys(D.colors).map((c) => [c, Object.fromEntries(Object.entries(o?.tints?.[c] ?? {}).filter(([k, v]) => k in D.places && ofPlace(k, v)))])),
  };
}
let kept = null;
try { kept = JSON.parse(localStorage.getItem(KEPT)); } catch { /* a page that may keep nothing starts anew */ }
// what was picked while there was but one room
try { kept ??= { room: 'diorama', of: { diorama: JSON.parse(localStorage.getItem(KEPT_ONE)) } }; } catch { /* as above */ }
const data = new Map(), of = { ...kept?.of };
let s = null, tab = 'room', place = null, turn = 0, asked = 0;

/** Into a room, with what was picked for it before. */
async function enter(room) {
  const me = ++asked;
  turn++;                                     // what is being drawn is of the room before
  $('view').ariaBusy = 'true';
  $('again').hidden = true;
  let got;
  try { got = data.get(room) ?? await load(`${room}/room`); } catch (e) {
    if (me === asked) { console.warn(e); $('again').hidden = false; $('again').onclick = () => enter(room); $('view').ariaBusy = 'false'; }
    return;
  }
  if (me !== asked) return;
  data.set(room, got);
  D = got; SLOTS = [...Object.keys(D.slots), ...Object.keys(D.hung)];
  s = sound(of[room]); of[room] = s;
  [place] = D.order;
  const [left] = D.edge, look = document.documentElement.style;
  look.setProperty('--sky', left[0]); look.setProperty('--grass', left.at(-1));
  ['--left', '--right'].forEach((n, i) => look.setProperty(n, `linear-gradient(${D.edge[i]})`));
  $('again').onclick = draw;
  painter.use(D);
  show();
}

const tints = () => s.tints[s.colors];
const lies = (k) => surfaceOf(tints()[k]) || D.bySeat[s.chair].stands[s.colors][k];
/** The colour a set gives a place; of a place on the furniture, that of the piece that stands there, if it has any. */
const paintOf = (look, k) => { const c = D.paint[look][k]; return D.places[k].slot ? c[s[D.places[k].slot]] : c; };
const shows = (k) => colourOf(tints()[k]) || paintOf(s.colors, k) || '#000000';
export const line = (p = s) => `[jolly-room room=${D.room} colors=${p.colors} ${[...SLOTS.filter((k) => k in D.slots || p[k] !== D.hung[k].default).map((k) => `${k}=${p[k]}`), ...Object.entries(p.tints[p.colors]).map(([k, v]) => `${k}=${v}`)].join(' ')}]`;

/** The places whose colours stand under what is open: those of the whole room, or those of the piece of furniture that is picked. */
const offered = () => (tab === 'colors' ? D.order.filter((k) => !D.apart.includes(k)) : D.made[tab]?.[s[tab]] ?? []);
function go(to) { tab = to; place = offered()[0] ?? place; show(); }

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
  const v = [plain, colour === paintOf(s.colors, k) ? '' : colour].filter(Boolean).join(':');
  const { [k]: _, ...rest } = tints();
  s = { ...s, tints: { ...s.tints, [s.colors]: v ? { ...rest, [k]: v } : rest } };
}

/** A row of which one is picked, by mouse, touch or arrow keys. `set` gives a promise when it shows the page itself, later. */
function radio(box, list, cur, inside, set) {
  const had = box.contains(document.activeElement), at = Math.max(0, list.findIndex(([id]) => id === cur));
  box.replaceChildren(...list.map(([id, name], i) => {
    const b = document.createElement('button');
    b.role = 'radio'; b.ariaChecked = String(id === cur); b.tabIndex = i === at ? 0 : -1; b.dataset.id = id;
    b.append(...inside(id), name);
    b.onclick = () => { b.focus(); if (!set(id)) show(); };
    return b;
  }));
  box.onkeydown = (e) => {
    const d = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
    if (!d) return;
    e.preventDefault(); if (!set(list[(at + d + list.length) % list.length][0])) show();
  };
  if (had) box.children[at]?.focus();
}

const picture = (src) => { const p = document.createElement('span'), i = new Image(); p.className = 'pic'; i.src = `${src}.webp`; i.alt = ''; p.append(i); return [p]; };

function tune() {
  const places = offered();
  $('tune').hidden = !places.length || !painter.tunes;
  $('untuned').hidden = !places.length || painter.tunes;
  if ($('tune').hidden) return;
  if (!places.includes(place)) [place] = places;
  const own = tints()[place], P = D.places[place], none = () => [];
  // the chair's own colour needs no name under the chairs; wood does, as it is that of the whole room
  $('places').hidden = places.length === 1 && D.places[place].slot === tab;
  radio($('places'), places.map((k) => [k, D.places[k].name]), place, none, (k) => { place = k; });
  const surfaces = Object.entries(P.surfaces);
  $('surfaces').hidden = !surfaces.length;
  if (!$('places').hidden) bring($('places'), '[aria-checked=true]');
  radio($('surfaces'), surfaces, lies(place), none, (v) => tint(place, { surface: v }));
  if (surfaces.some(([k]) => k === lies(place))) bring($('surfaces'), '[aria-checked=true]');
  const now = shows(place), colours = [...new Set([...[s.colors, ...Object.keys(D.paint)].map((look) => paintOf(look, place)), ...(P.swatches ?? [])].filter(Boolean))];
  $('swatches').replaceChildren(...colours.map((c) => {
    const b = document.createElement('button');
    b.style.background = c; b.ariaLabel = c; b.ariaPressed = String(c === now);
    b.onclick = () => { tint(place, { colour: c }); show(); [...$('swatches').children].find((x) => x.ariaPressed === 'true')?.focus(); };
    return b;
  }));
  if (colours.includes(now)) bring($('colours'), '[aria-pressed=true]');
  $('colour').value = now;
  $('undo').hidden = !own;
}

/** Scrolls a row sideways to the one that is picked, and nothing else: scrollIntoView would take the whole list back up. */
function bring(row, which) {
  const b = row.querySelector(which).getBoundingClientRect(), r = row.getBoundingClientRect();
  if (b.left < r.left || b.right > r.right) row.scrollLeft += (b.left + b.right - r.left - r.right) / 2;
}

const APART = 104;   // thousandths of the picture: 20 px where it is smallest, 193 px
/** The middle of each box, with those that lie too near moved away from each other. */
function spread(boxes) {
  let at = Object.entries(boxes).map(([k, [x0, y0, x1, y1]]) => [k, (x0 + x1) / 2, (y0 + y1) / 2]);
  for (let turn = 0; turn < 40; turn++) {
    at = at.map(([k, x, y]) => at.reduce(([, px, py], [o, ox, oy]) => {
      const far = Math.hypot(x - ox, y - oy) || 1, by = o === k ? 0 : Math.max(0, APART - far) / 2 / far;
      return [k, px + (x - ox) * by, py + (y - oy) * by];
    }, [k, x, y]));
  }
  return at;
}

function show() {
  of[D.room] = s;
  try { localStorage.setItem(KEPT, JSON.stringify({ room: D.room, of })); } catch { /* it is only not kept */ }
  $('tabs').replaceChildren(...[['room', '部屋'], ['colors', '色'], ...SLOTS.map((k) => [k, slotOf(k).name])].map(([k, n]) => {
    const b = document.createElement('button');
    b.role = 'tab'; b.ariaSelected = String(k === tab); b.textContent = n; b.onclick = () => go(k);
    return b;
  }));
  bring($('tabs'), '[aria-selected=true]');
  const colours = tab === 'colors', rooms = tab === 'room', small = `${D.room}/img/small`;
  $('opts').classList.toggle('rooms', rooms);
  $('opts').classList.toggle('many', !rooms && !colours && Object.keys(slotOf(tab).pieces).length > 12);
  $('opts').ariaLabel = rooms ? '部屋' : colours ? '色' : slotOf(tab).name;
  if (rooms) radio($('opts'), Object.entries(ROOMS), D.room, (id) => picture(`${id}/img/small/${of[id]?.colors in D.colors ? of[id].colors : FIRST}/base`), enter);
  else radio($('opts'), Object.entries(colours ? D.colors : slotOf(tab).pieces), s[tab], (id) => picture(colours ? `${small}/${id}/base` : tab in D.hung ? `${small}/${tab}/${id}` : `${small}/${s.colors}/${tab}-${id}`), (v) => { s = { ...s, [tab]: v }; });
  bring($('opts'), '[aria-checked=true]');
  $('dots').replaceChildren(...spread(D.box).map(([k, x, y]) => {
    const b = document.createElement('button');
    b.style.left = `${x / 10}%`; b.style.top = `${y / 10}%`;
    b.ariaLabel = slotOf(k).name; b.ariaPressed = String(k === tab); b.onclick = () => go(k);
    return b;
  }));
  tune();
  draw();
}

$('colour').oninput = (e) => { tint(place, { colour: e.target.value }); draw(); };
$('colour').onchange = show;
$('undo').onclick = () => { tint(place, { surface: '', colour: '' }); show(); ($('places').hidden ? $('swatches').firstChild : $('places').querySelector('[aria-checked=true]')).focus(); };
$('send').onclick = async () => {
  $('msg').value = `部屋を選んだよ。これでお願い！\n${line()}`;
  let ok = true;
  try { await navigator.clipboard.writeText($('msg').value); } catch { ok = false; }
  $('dt').textContent = ok ? 'コピーしました。Muse に送ってください' : 'この文を Muse に送ってください';
  $('dlg').showModal();
  if (!ok) $('msg').select();
};
$('shut').onclick = () => $('dlg').close();
// for dev/setup-page/check.mjs
window.setupPage = { get D() { return D; }, line, enter, pick: (o) => { s = sound({ ...o, tints: { [o.colors]: o.tints ?? {} } }); show(); }, busy: () => $('view').ariaBusy === 'true' };
await enter(kept?.room in ROOMS ? kept.room : Object.keys(ROOMS)[0]);
