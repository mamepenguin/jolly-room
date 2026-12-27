// Memories: the one place that says which memories a day has and which comes to mind. The room
// hangs the photos it is given; the behaviour pack says when and how often the character recalls
// one, and how often an older one; the memory pack (instance "packs.memory") holds the memories themselves:
//
//   { id, memories: [{
//       id, date: "YYYY-MM-DD", text, place?      the diary's day, words and place (the tap card)
//       photo?: "photos/<file>"                   relative to the memory pack; without one it is not hung
//       lines: [line]                             what the character says of it: "text" or { text, when }
//       fits?: condition or [condition]           when it comes to mind more readily (any one holding)
//       keep?: true                               comes to mind more readily at any time
//       about?: [room target]                     asked for at this furniture
//       anniversary?: ["text" | { days, text }]   said on the day every year, or so many days after it
//       moves?: [gesture or [gesture, ...]]       what it does at the photo: one entry, picked at random
//                                                 (a list plays in turn); gestures are keys of the
//                                                 behaviour pack's memories.gestures
//   }] }
//
// On a date, the photos on the wall are the newest memories with a photo of that day or before, as
// many as the room has slots. When more of them exist than slots, the last slot prefers an older one
// whose fits.season or fits.dates matches the current season; otherwise newest order holds throughout.
// The recent memories are those on the wall and the newest ones, photo or not, as many as the slots;
// all the others of that day or before are the older ones.
//
// Anniversaries are counted from a memory's "date" and from a person's "since".

import { holds, checkCondition } from './rules.js';
import { checkAnniversary } from './people.js';

const DATE = /^(\d{4})-(\d{2})-(\d{2})$/;
// tapping one of these shows a card, not the menu
const WITH_CARDS = ['photos', 'keepsakes'];

// in UTC throughout: the time zone of the viewer and its summer time must not move a day
const utc = (y, m, d) => Date.UTC(y, m - 1, d);
const ymd = (s) => s.split('-').map(Number);

/** The lines of an "anniversary" counted from the day `from` that fall on the day `on`. */
function falling(list, from, on) {
  const [y0, m0, d0] = ymd(from), [y, m, d] = ymd(on);
  const days = (utc(y, m, d) - utc(y0, m0, d0)) / 86400000, years = y - y0;
  // the 29th of February is the 28th in a year without it
  const sameDay = m === m0 && d === Math.min(d0, new Date(utc(y, m + 1, 0)).getUTCDate());
  return list.flatMap((l) => {
    const text = typeof l === 'string' ? (years >= 1 && sameDay ? l : null) : (l.days === days ? l.text : null);
    return text === null ? [] : [text.replaceAll('{days}', days).replaceAll('{years}', years)];
  });
}

/** What "about" names that gets no button in this room; the room opens all the same. */
export function aboutNotes(pack, room) {
  return (Array.isArray(pack.memories) ? pack.memories : []).flatMap((m, i) => (Array.isArray(m?.about) ? m.about : []).flatMap((name) => {
    const at = `memory pack ${pack.id}: memories[${i}].about names "${name}"`;
    if (WITH_CARDS.includes(name)) return [`${at}, which shows a card when tapped: no button there`];
    return Object.hasOwn(room.targets ?? {}, name) ? [] : [`${at}, not a target of room pack ${room.id}: no button for it`];
  }));
}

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
    for (const k of ['text', 'place', 'photo']) if ((k === 'text' || m[k] !== undefined) && (typeof m[k] !== 'string' || !m[k])) throw new Error(`${at}.${k} is a text`);
    if (m.photo !== undefined && (/^([a-z]+:|\/)/i.test(m.photo) || m.photo.split('/').includes('..'))) throw new Error(`${at}.photo is a path inside the memory pack`);
    if (m.keep !== undefined && typeof m.keep !== 'boolean') throw new Error(`${at}.keep is true or false`);
    if (m.about !== undefined && (!Array.isArray(m.about) || m.about.some((t) => typeof t !== 'string' || !t))) throw new Error(`${at}.about is a list of room targets`);
    checkAnniversary(m.anniversary, at);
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

/** Throws when the behaviour pack recalls nothing, or a memory has a photo and the room no board to hang it on. */
export function checkRecall(pack, behavior, room) {
  if (!behavior.memories) throw new Error(`memory pack ${pack.id}: behaviour pack ${behavior.id} has no "memories" to recall them`);
  if (!room.photos && Array.isArray(pack.memories) && pack.memories.some((m) => m.photo)) throw new Error(`memory pack ${pack.id}: room pack ${room.id} has no "photos" to hang them`);
}

/**
 * @param {object} pack  the memory pack
 * @returns {{ shown(date, slots, season?), recent(date, slots, season?), recall(date, slots, season, ctx, random, rates),
 *   pick(list, ctx, random, fit), line(memory, ctx, random), move(memory, random), askable(target, date, ctx),
 *   ask(target, date, ctx, random, rates), anniversary(date, random) }}
 */
export function makeMemories(pack) {
  const people = pack.people ?? [];
  // newest first; on one day, as the file lists them
  const order = pack.memories.map((m, i) => [m, i]).sort((a, b) => (a[0].date === b[0].date ? a[1] - b[1] : a[0].date < b[0].date ? 1 : -1)).map(([m]) => m);
  const fitting = (m, ctx) => m.fits !== undefined && [m.fits].flat().some((c) => holds(c, ctx));
  const sayable = (m, ctx) => m.lines.filter((l) => typeof l === 'string' || holds(l.when, ctx)).map((l) => (typeof l === 'string' ? l : l.text));
  const upTo = (date) => order.filter((m) => m.date <= date.key);
  const last = new Map();
  let spoken = null;   // the id of the memory a line was last taken from
  const asked = new Map();   // target -> { told: ids of this round, last }
  const about = (target, date, ctx) => upTo(date).filter((m) => m.about?.includes(target) && sayable(m, ctx).length);
  const unsaid = new Map();   // date -> the anniversaries of that date not said yet
  function fallingOn(key) {
    const of = (list, from, memory = null) => ({ memory, lines: list?.length ? falling(list, from, key) : [] });
    return [...people.map((p) => of(p.anniversary, p.since)), ...order.map((m) => of(m.anniversary, m.date, m.id))].filter((a) => a.lines.length);
  }

  /** The memories on the wall on a date, newest first. When season is given and there are more
   *  memories with a photo than slots, the last slot prefers an older one whose fits match the season. */
  function shown(date, slots, season = null) {
    const eligible = upTo(date).filter((m) => m.photo);
    if (eligible.length <= slots || season == null) return eligible.slice(0, slots);
    const fixed = eligible.slice(0, slots - 1);
    const fifth = eligible[slots - 1];
    const older = eligible.slice(slots);
    const ctx = { season, monthDay: date.key.slice(5) };
    const seasonal = older.find((m) =>
      m.fits !== undefined && [m.fits].flat().some((c) => seasonFits(c, ctx))
    );
    return fifth ? [...fixed, seasonal ?? fifth] : fixed;
  }

  /** Those on the wall and the newest `slots` of the date, photo or not, newest first. */
  function recent(date, slots, season = null) {
    const eligible = upTo(date), near = new Set([...shown(date, slots, season), ...eligible.slice(0, slots)]);
    return eligible.filter((m) => near.has(m));
  }

  /** One of `list`, those that fit the moment `fit` times and those kept `keep` times as likely. */
  function pick(list, ctx, random, fit, keep = 1) {
    if (!list.length) return null;
    const w = list.map((m) => (fitting(m, ctx) ? fit : 1) * (m.keep ? keep : 1));
    let r = random() * w.reduce((a, b) => a + b, 0);
    for (let i = 0; i < list.length; i++) if ((r -= w[i]) <= 0) return list[i];
    return list[list.length - 1];
  }

  return {
    shown,
    recent,
    pick,
    /** What the talk brings up: a recent memory, or `old` of the times an older one, that has a line for
     *  now; not the one last spoken of while there is another. */
    recall(date, slots, season, ctx, random, { fit, keep = 1, old = 0 }) {
      const near = recent(date, slots, season);
      let lately = near.filter((m) => sayable(m, ctx).length);
      let older = old > 0 ? upTo(date).filter((m) => !near.includes(m) && sayable(m, ctx).length) : [];
      if ([...lately, ...older].some((m) => m.id !== spoken)) {
        lately = lately.filter((m) => m.id !== spoken);
        older = older.filter((m) => m.id !== spoken);
      }
      // the group is drawn before the memory, so that many older ones do not crowd out the recent
      const list = lately.length && older.length ? (random() < old ? older : lately) : lately.length ? lately : older;
      return pick(list, ctx, random, fit, keep);
    },
    /** Whether this furniture has a memory to tell, however old, with a line for now. */
    askable: (target, date, ctx) => about(target, date, ctx).length > 0,
    /** The memory this furniture tells: each of its own once before any again. */
    ask(target, date, ctx, random, { fit, keep = 1 }) {
      const all = about(target, date, ctx);
      if (!all.length) return null;
      const at = asked.get(target) ?? { told: new Set(), last: null };
      let fresh = all.filter((m) => !at.told.has(m.id));
      if (!fresh.length) {
        at.told.clear();
        fresh = all.length > 1 ? all.filter((m) => m.id !== at.last) : all;
      }
      const m = pick(fresh, ctx, random, fit, keep);
      at.told.add(m.id);
      at.last = m.id;
      asked.set(target, at);
      return m;
    },
    /** The next anniversary line of the date, each person's and memory's once: people first, then the newer
     *  memories. null, with nothing drawn, when there is none. */
    anniversary(date, random) {
      if (!unsaid.has(date.key)) unsaid.set(date.key, fallingOn(date.key));
      const next = unsaid.get(date.key).shift();
      if (!next) return null;
      if (next.memory !== null) spoken = next.memory;
      return next.lines[Math.floor(random() * next.lines.length)];
    },
    /** A line of a memory whose condition holds, not the one it said last if it has another. */
    line(m, ctx, random) {
      const ok = sayable(m, ctx);
      if (!ok.length) return null;
      const fresh = ok.length > 1 ? ok.filter((l) => l !== last.get(m.id)) : ok;
      const text = fresh[Math.floor(random() * fresh.length)];
      last.set(m.id, text);
      spoken = m.id;
      return text;
    },
    /** The gestures a memory plays at its photo, in turn ([] without moves). */
    move(m, random) {
      if (!m.moves) return [];
      return [m.moves[Math.floor(random() * m.moves.length)]].flat();
    },
  };
}
