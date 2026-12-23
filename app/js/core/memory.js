// Memories: the one place that says which memories a day has and which comes to mind. The room
// hangs the photos it is given; the behaviour pack says when and how often the character recalls
// one; the memory pack (instance "packs.memory") holds the memories themselves:
//
//   { id, memories: [{
//       id, date: "YYYY-MM-DD", place, text      the diary's day, place and words (the tap card)
//       photo: "photos/<file>"                    relative to the memory pack
//       lines: [line]                             what the character says of it: "text" or { text, when }
//       fits?: condition or [condition]           when it comes to mind more readily (any one holding)
//       moves?: [gesture or [gesture, ...]]       what it does at the photo: one entry, picked at random
//                                                 (a list plays in turn); gestures are keys of the
//                                                 behaviour pack's memories.gestures
//   }] }
//
// On a date, the photos on the wall are the newest memories of that day or before, as many as the
// room has slots. When more memories exist than slots, the last slot prefers an older memory whose
// fits.season or fits.dates matches the current season; otherwise newest order holds throughout.

import { holds, checkCondition } from './rules.js';

const DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

/** True when cond has a season or dates key that matches ctx ({ season, monthDay: "MM-DD" }). */
function seasonFits(cond, ctx) {
  if (!cond || !cond.season && !cond.dates) return false;
  return holds({ season: cond.season, dates: cond.dates }, ctx);
}

/** Throws on a memory pack the core would read wrongly; ids and needs are the behaviour pack's. */
export function checkMemories(pack, { ids, needs, gestures }) {
  const where = `memory pack ${pack.id}`;
  if (!Array.isArray(pack.memories)) throw new Error(`${where}: memories is a list`);
  const seen = new Set();
  pack.memories.forEach((m, i) => {
    const at = `${where}: memories[${i}]`;
    if (typeof m.id !== 'string' || !m.id) throw new Error(`${at}.id is a text`);
    if (seen.has(m.id)) throw new Error(`${at}: id "${m.id}" twice`);
    seen.add(m.id);
    const d = m.date?.match?.(DATE);
    if (!d || Number(d[2]) < 1 || Number(d[2]) > 12 || Number(d[3]) < 1 || Number(d[3]) > 31) throw new Error(`${at}.date is "YYYY-MM-DD"`);
    for (const k of ['place', 'text', 'photo']) if (typeof m[k] !== 'string' || !m[k]) throw new Error(`${at}.${k} is a text`);
    if (/^([a-z]+:|\/)/i.test(m.photo) || m.photo.split('/').includes('..')) throw new Error(`${at}.photo is a path inside the memory pack`);
    if (!Array.isArray(m.lines) || !m.lines.length) throw new Error(`${at}.lines is a list of lines`);
    m.lines.forEach((l, j) => {
      if (typeof l === 'string') return;
      if (typeof l?.text !== 'string') throw new Error(`${at}.lines[${j}] is "text" or { text, when }`);
      checkCondition(l.when, `${at}.lines[${j}]`, ids, needs);
    });
    if (m.fits !== undefined) [m.fits].flat().forEach((c, j) => checkCondition(c, `${at}.fits${Array.isArray(m.fits) ? `[${j}]` : ''}`, ids, needs));
    if (m.moves !== undefined) {
      if (!Array.isArray(m.moves) || !m.moves.length) throw new Error(`${at}.moves is a list of gestures`);
      m.moves.flat().forEach((g) => { if (!gestures.includes(g)) throw new Error(`${at}.moves names "${g}", not in the behaviour pack's memories.gestures`); });
    }
  });
}

/**
 * @param {object} pack  the memory pack
 * @returns {{ shown(date, slots, season?), pick(list, ctx, random, fit), line(memory, ctx, random), move(memory, random) }}
 */
export function makeMemories(pack) {
  // newest first; on one day, as the file lists them
  const order = pack.memories.map((m, i) => [m, i]).sort((a, b) => (a[0].date === b[0].date ? a[1] - b[1] : a[0].date < b[0].date ? 1 : -1)).map(([m]) => m);
  const fitting = (m, ctx) => m.fits !== undefined && [m.fits].flat().some((c) => holds(c, ctx));
  const last = new Map();
  return {
    /** The memories on the wall on a date, newest first. When season is given and there are more
     *  memories than slots, the last slot prefers an older memory whose fits match the season. */
    shown(date, slots, season = null) {
      const eligible = order.filter((m) => m.date <= date.key);
      if (eligible.length <= slots || season == null) return eligible.slice(0, slots);
      const fixed = eligible.slice(0, slots - 1);
      const fifth = eligible[slots - 1];
      const older = eligible.slice(slots);
      const ctx = { season, monthDay: date.key.slice(5) };
      const seasonal = older.find((m) =>
        m.fits !== undefined && [m.fits].flat().some((c) => seasonFits(c, ctx))
      );
      return fifth ? [...fixed, seasonal ?? fifth] : fixed;
    },
    /** One of `list`, those that fit the moment `fit` times as likely. */
    pick(list, ctx, random, fit) {
      if (!list.length) return null;
      const w = list.map((m) => (fitting(m, ctx) ? fit : 1));
      let r = random() * w.reduce((a, b) => a + b, 0);
      for (let i = 0; i < list.length; i++) if ((r -= w[i]) <= 0) return list[i];
      return list[list.length - 1];
    },
    /** A line of a memory whose condition holds, not the one it said last if it has another. */
    line(m, ctx, random) {
      const ok = m.lines.filter((l) => typeof l === 'string' || holds(l.when, ctx)).map((l) => (typeof l === 'string' ? l : l.text));
      if (!ok.length) return null;
      const fresh = ok.length > 1 ? ok.filter((l) => l !== last.get(m.id)) : ok;
      const text = fresh[Math.floor(random() * fresh.length)];
      last.set(m.id, text);
      return text;
    },
    /** The gestures a memory plays at its photo, in turn ([] without moves). */
    move(m, random) {
      if (!m.moves) return [];
      return [m.moves[Math.floor(random() * m.moves.length)]].flat();
    },
  };
}
