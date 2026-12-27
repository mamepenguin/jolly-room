// Logic for commemorative items (keepsakes). Pure: no Three.js; usable in Node for validation.
// The memory pack may carry a "keepsakes" array alongside "memories":
//   keepsakes: [{
//     id, name, date: "YYYY-MM-DD", text, photo?, icon?, when?, lines: [...], moves?, parcel?
//   }]
// Either "photo" or "icon" must be present. "when" is an optional display condition.
// "parcel": { from?, open? } brings it by parcel (parcel.js).

import { holds, checkCondition } from './rules.js';
import { checkParcel } from './parcel.js';

/** Throws on keepsake data that would display incorrectly. */
export function checkKeepsakeItems(pack, { ids, needs, gestures }) {
  if (!pack.keepsakes) return;
  if (!Array.isArray(pack.keepsakes)) throw new Error(`memory pack ${pack.id}: keepsakes is a list`);
  const seen = new Set();
  pack.keepsakes.forEach((k, i) => {
    const at = `memory pack ${pack.id}: keepsakes[${i}]`;
    if (typeof k.id !== 'string' || !k.id) throw new Error(`${at}.id is a text`);
    if (seen.has(k.id)) throw new Error(`${at}: id "${k.id}" twice`);
    seen.add(k.id);
    const d = typeof k.date === 'string' ? k.date.match(/^(\d{4})-(\d{2})-(\d{2})$/) : null;
    if (!d || Number(d[2]) < 1 || Number(d[2]) > 12 || Number(d[3]) < 1 || Number(d[3]) > 31) throw new Error(`${at}.date is "YYYY-MM-DD"`);
    for (const f of ['name', 'text']) if (typeof k[f] !== 'string' || !k[f]) throw new Error(`${at}.${f} is a text`);
    if (k.photo !== undefined) {
      if (typeof k.photo !== 'string' || !k.photo) throw new Error(`${at}.photo is a text`);
      if (/^([a-z]+:|\/)/i.test(k.photo) || k.photo.split('/').includes('..')) throw new Error(`${at}.photo is a path inside the memory pack`);
    }
    if (k.icon !== undefined && typeof k.icon !== 'string') throw new Error(`${at}.icon is a text`);
    if (k.photo === undefined && k.icon === undefined) throw new Error(`${at}: one of "photo" or "icon" is required`);
    if (k.when !== undefined) checkCondition(k.when, `${at}.when`, ids, needs);
    if (!Array.isArray(k.lines) || !k.lines.length) throw new Error(`${at}.lines is a list`);
    k.lines.forEach((l, j) => {
      if (typeof l === 'string') return;
      if (typeof l?.text !== 'string' || !l.text) throw new Error(`${at}.lines[${j}] is a text or { text, when }`);
      checkCondition(l.when, `${at}.lines[${j}]`, ids, needs);
    });
    checkParcel(k.parcel, `${at}.parcel`, { ids, needs });
    if (k.moves !== undefined) {
      if (!Array.isArray(k.moves) || !k.moves.length) throw new Error(`${at}.moves is a list`);
      k.moves.flat().forEach((g) => {
        if (typeof g !== 'string') throw new Error(`${at}.moves: each gesture is a text`);
        if (!gestures.includes(g)) throw new Error(`${at}.moves names "${g}", not in the behaviour pack's memories.gestures`);
      });
    }
  });
}

export function makeKeepsakeItems(pack) {
  const items = pack.keepsakes ?? [];
  const order = [...items].sort((a, b) => a.date < b.date ? 1 : a.date > b.date ? -1 : 0);
  const last = new Map();
  return {
    /**
     * The keepsakes to show on a date, up to `slots` items. Items whose date is in the future,
     * or whose `when` condition does not hold, are not shown; nor are those in `waiting`, still to come by parcel.
     */
    shown(date, ctx, slots, waiting = []) {
      return order
        .filter((k) => k.date <= date.key && !waiting.includes(k) && (!k.when || holds(k.when, ctx)))
        .slice(0, slots);
    },
    /** A line for a tapped keepsake, avoiding the last one said if another is available. */
    line(item, ctx, random) {
      const ok = item.lines
        .filter((l) => typeof l === 'string' || holds(l.when, ctx))
        .map((l) => (typeof l === 'string' ? l : l.text));
      if (!ok.length) return null;
      const fresh = ok.length > 1 ? ok.filter((l) => l !== last.get(item.id)) : ok;
      const text = fresh[Math.floor(random() * fresh.length)];
      last.set(item.id, text);
      return text;
    },
    /** The gesture clips for a tapped keepsake (like memory.move). */
    move(item, random) {
      if (!item.moves || !item.moves.length) return [];
      return [item.moves[Math.floor(random() * item.moves.length)]].flat();
    },
  };
}
