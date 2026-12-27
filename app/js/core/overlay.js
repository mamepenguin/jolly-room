// How a pack is laid on the pack it extends: tables merge key by key, a list is replaced, null takes a key
// away, "key+" adds to the list below or changes entries of it, "key-" takes entries out of it.
// scripts/packs.py does the same; tests/overlay.mjs holds the two together.

const isTable = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const signed = (k) => k.length > 1 && (k.endsWith('+') || k.endsWith('-'));
const ORDER = (k) => (!signed(k) ? 0 : k.endsWith('-') ? 1 : 2);

const BY_ID = ['activities', 'activities.ways', 'interactions.character', 'interactions.targets.*', 'reactions.character', 'reactions.targets.*', 'memories', 'keepsakes', 'people', 'outings.places', 'outings.places.finds', 'birds.kinds'];
// the first entry that fits is the one used
const IN_FRONT = ['reactions.character', 'reactions.targets.*'];
const BY_WORDS = ['lines', 'skip', 'protected', 'activities', 'at', 'roomState', 'requires', 'after', 'uses', 'parts', 'about', 'anniversary', 'season', 'weather', 'mood', 'seat', 'lie', 'stand', 'can', 'near'];

// lists of words only here: the same names are tables elsewhere (reactions.leave)
const WORDS_AT = ['outings.home', 'outings.places.leave', 'outings.places.finds.back', 'outings.places.stories', 'birds.kinds.notice', 'parcels.knock', 'parcels.guess', 'parcels.open', 'keepsakes.parcel.open'];

const isWords = (v) => typeof v === 'string' || typeof v?.text === 'string';

/** How the entries of the list at `path` are told apart, and where new ones go; null where a list takes no sign. */
export function rule(path, entries) {
  const key = path.at(-1), at = path.join('.'), any = `${path.slice(0, -1).join('.')}.*`;
  const table = BY_ID.includes(at) ? at : BY_ID.includes(any) ? any : null;
  if (table) return { of: (x) => x?.id, front: IN_FRONT.includes(table), needs: 'id' };
  if (key === 'pick') return { of: (x) => x?.[0], needs: 'a name first' };
  if (key === 'linger' || key === 'layers') return { of: (x) => x?.clip, needs: 'clip' };
  if (at === 'autonomy.choices') return { of: (x) => (typeof x === 'string' ? x : x?.activity && `${x.activity}/${x.way}`), needs: 'activity and way' };
  if (key === 'label' || key === 'close') return { front: true };
  if (at === 'day.must' || key === 'prefer') return {};
  if (key === 'clip') return entries.every((x) => typeof x === 'string') ? { of: (x) => x } : { front: true };
  if (BY_WORDS.includes(key) || WORDS_AT.includes(at)) return { of: (x) => (typeof x === 'string' ? x : x?.text), needs: 'text', words: isWords };
  return null;
}

const listed = (v) => (v === undefined ? [] : Array.isArray(v) ? v : [v]);

function sign(out, key, value, path) {
  const name = key.slice(0, -1), at = [...path, name], adds = key.endsWith('+');
  if (!adds && out[name] === undefined) return;
  const below = listed(out[name]), how = rule(at, [...below, ...listed(value)]);
  if (!how) throw new Error(`${at.join('.')}: "${key}" is not for this list; write "${name}" whole`);
  if (!Array.isArray(value)) throw new Error(`${at.join('.')}: "${key}" takes a list`);
  if (!adds) {
    if (!how.of) throw new Error(`${at.join('.')}: its entries have no names to take out; write "${name}" whole`);
    out[name] = below.filter((x) => { const id = how.of(x); return id === undefined || !value.includes(id); });
    return;
  }
  let list = [...below];
  const fresh = [], done = new Set();
  for (const entry of value) {
    const id = how.of?.(entry);
    if (how.of && id === undefined) throw new Error(`${at.join('.')}: an entry of "${key}" has no ${how.needs}`);
    const i = how.of ? list.findIndex((x) => how.of(x) === id) : -1;
    if (Array.isArray(entry)) {
      // one move may stand there several times, each under its own condition: they change together
      if (done.has(id)) continue;
      done.add(id);
      const mine = value.filter((x) => how.of(x) === id);
      if (i < 0) fresh.push(...mine);
      else list = [...list.slice(0, i), ...mine, ...list.slice(i).filter((x) => how.of(x) !== id)];
      continue;
    }
    if (i < 0) fresh.push(isTable(entry) ? overlay({}, entry, at) : entry);
    else list[i] = isTable(entry) && isTable(list[i]) ? overlay(list[i], entry, at) : how.words && typeof entry === 'string' ? list[i] : entry;
  }
  out[name] = how.front ? [...fresh, ...list] : [...list, ...fresh];
}

const hasSign = (v) => isTable(v) && Object.entries(v).some(([k, w]) => signed(k) || hasSign(w));

/** `over` laid on `base`. Neither is changed. `path`: the keys that lead to them from the top of the pack. */
export function overlay(base, over, path = []) {
  const out = { ...base };
  for (const [k, v] of Object.entries(over).sort(([a], [b]) => ORDER(a) - ORDER(b))) {
    if (signed(k)) sign(out, k, v, path);
    else if (v === null) delete out[k];
    else if (isTable(v) && isTable(base[k])) out[k] = overlay(base[k], v, [...path, k]);
    else out[k] = hasSign(v) ? overlay({}, v, [...path, k]) : v;
  }
  return out;
}

/** A pack that extends none, with its own signs worked out. */
export const resolve = (own) => (hasSign(own) ? overlay({}, own) : own);

/** The files of shapes a pack's props may use: those of the packs below, then its own. `find`: a name in the pack as an address that holds everywhere. */
export function shapeFiles(base, own, find) {
  if (own.shapes === null) return {};
  const all = [...(base?.shapes ?? []), ...(own.shapes ? [find(own.shapes)] : [])];
  return all.length ? { shapes: all } : {};
}

/** The preset a pack stands on, laid out: itself when it says "preset", else the one below. `laid`: the whole pack.
 * `written`: the channels the packs over the preset give its moves, { <clip>: [<channel>] }. */
export function presetUnder(base, own, laid) {
  const { preset: _, written: __, ...plain } = laid;
  if (own.preset === true) return { ...plain, preset: plain };
  if (!base?.preset) return plain;
  const mine = Object.entries(own.motion?.clips ?? {}).map(([n, c]) => [n, [...(base.written?.[n] ?? []), ...Object.keys(c?.tracks ?? {})]]);
  return { ...plain, preset: base.preset, written: { ...base.written, ...Object.fromEntries(mine) } };
}
