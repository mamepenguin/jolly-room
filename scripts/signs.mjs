// The least a pack has to say to be what it is on the pack below: scripts/packs.py diff(), for tools that have only Node.
import { isDeepStrictEqual } from 'node:util';
import { overlay, rule } from '../app/js/core/overlay.js';

const isTable = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

/** The value with the lists whose order says nothing put in one order. */
export function unordered(v, path = []) {
  if (Array.isArray(v)) {
    const list = v.map((x) => unordered(x, path)), how = path.length ? rule(path, v) : null;
    return how?.of && !how.front ? list.sort((a, b) => (JSON.stringify(a) < JSON.stringify(b) ? -1 : 1)) : list;
  }
  return isTable(v) ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, unordered(v[k], [...path, k])])) : v;
}

/** { "key-", "key+" } that turn the list `below` into `now`, or null where only the whole list can say it. loose: its order may come out another where it says nothing. */
export function listSigns(below, now, path, loose = false) {
  const how = rule(path, [...below, ...now]);
  if (!how?.of) return null;
  const key = path.at(-1), was = below.map(how.of), words = now.map(how.of), once = (l) => new Set(l).size === l.length && !l.includes(undefined);
  if (!once(was) || !once(words) || !was.some((w) => words.includes(w))) return null;
  const names = how.needs === 'activity and way' ? ['activity', 'way'] : [how.needs], add = [];
  words.forEach((w, i) => {
    const x = now[i], b = below[was.indexOf(w)];
    if (b === undefined) add.push(x);
    else if (!isDeepStrictEqual(b, x)) add.push(isTable(x) && isTable(b) ? { ...Object.fromEntries(names.filter((k) => k in x).map((k) => [k, x[k]])), ...diff(b, x, path, loose) } : x);
  });
  const gone = was.filter((w) => !words.includes(w)), signs = { ...(gone.length ? { [`${key}-`]: gone } : {}), ...(add.length ? { [`${key}+`]: add } : {}) };
  const got = overlay({ [key]: below }, signs, path.slice(0, -1))[key], as = (v) => (loose ? unordered(v, path) : v);
  return isDeepStrictEqual(as(got), as(now)) ? signs : null;
}

/** The least to lay over `below` to have `now`. */
export function diff(below, now, path = [], loose = false) {
  const out = Object.fromEntries(Object.keys(below).filter((k) => !(k in now)).map((k) => [k, null]));
  for (const [k, v] of Object.entries(now)) {
    const b = below[k], at = [...path, k];
    if (k in below && isDeepStrictEqual(b, v)) continue;
    if (isTable(b) && isTable(v)) out[k] = diff(b, v, at, loose);
    else Object.assign(out, (Array.isArray(b) && Array.isArray(v) && listSigns(b, v, at, loose)) || { [k]: v });
  }
  return out;
}

/** What a pack says, with the lists it gives whole told by signs instead where they can be: what is added below later then comes in. The rest stays as written. */
export function bySigns(own, below, path = []) {
  const out = {};
  for (const [k, v] of Object.entries(own)) {
    const b = below?.[k], at = [...path, k];
    if (isTable(v) && isTable(b)) out[k] = bySigns(v, b, at);
    else Object.assign(out, (Array.isArray(v) && Array.isArray(b) && !(`${k}+` in own) && !(`${k}-` in own) && listSigns(b, v, at, true)) || { [k]: v });
  }
  return out;
}

const WIDTH = 150;
const line = (v) => (Array.isArray(v) ? `[${v.map(line).join(', ')}]` : isTable(v) ? (Object.keys(v).length ? `{ ${Object.entries(v).map(([k, x]) => `${JSON.stringify(k)}: ${line(x)}`).join(', ')} }` : '{}') : JSON.stringify(v));
/** A pack as scripts/packs.py writes it. */
export function text(v, depth = 0, used = 0) {
  if (v === null || typeof v !== 'object' || !Object.keys(v).length || (depth && used + [...line(v)].length <= WIDTH)) return line(v);
  const pad = ' '.repeat(depth + 1), end = `\n${' '.repeat(depth)}`;
  return Array.isArray(v) ? `[\n${v.map((x) => pad + text(x, depth + 1, depth + 1)).join(',\n')}${end}]`
    : `{\n${Object.entries(v).map(([k, x]) => `${pad}${JSON.stringify(k)}: ${text(x, depth + 1, depth + [...k].length + 5)}`).join(',\n')}${end}}`;
}
