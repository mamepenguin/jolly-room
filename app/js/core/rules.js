// Conditions written in packs and instance files: every key given must hold; {} always holds,
// false never does.
//   dayParity: "even" | "odd"     day of the month
//   hours: [from, to)             wraps past midnight when from > to
//   activities: [id, ...]         the behaviour pack's activity ids
//   weekdays: [0-6, ...]          0 = Sunday
//   portrait: true | false        the screen is taller than wide
//   needs: { name: [lo, hi] }     each named need of the day plan (life.js) is from lo to hi
//   season: [season, ...]         the date's season (weather.js SEASONS)
//   weather: [kind, ...]          the weather with the largest share now (weather.js KINDS)
//   dates: ["MM-DD", "MM-DD"]     the date from the first to the second day, both in; wraps past
//                                 the new year when from > to
//   mood: [moodId, ...]           the live dominant mood (mood.js)
//   buffs: [buffId, ...]          at least one named moodlet is currently active (mood.js)

import { KINDS, SEASONS } from './weather.js';

export function holds(cond, ctx) {
  if (cond === false) return false;
  if (cond == null || cond === true) return true;
  if (cond.dayParity && (ctx.dayOfMonth % 2 === 0 ? 'even' : 'odd') !== cond.dayParity) return false;
  if (cond.hours) {
    const [from, to] = cond.hours;
    const inside = from <= to ? ctx.hour >= from && ctx.hour < to : ctx.hour >= from || ctx.hour < to;
    if (!inside) return false;
  }
  if (cond.activities && !cond.activities.includes(ctx.activityId)) return false;
  if (cond.ways && !cond.ways.includes(ctx.way)) return false;
  if (cond.weekdays && !cond.weekdays.includes(ctx.weekday)) return false;
  if (cond.portrait !== undefined && cond.portrait !== ctx.portrait) return false;
  if (cond.needs && !Object.entries(cond.needs).every(([k, [lo, hi]]) => ctx.needs?.[k] >= lo && ctx.needs?.[k] <= hi)) return false;
  if (cond.season && !cond.season.includes(ctx.season)) return false;
  if (cond.weather && !cond.weather.includes(ctx.weather)) return false;
  if (cond.mood && !cond.mood.includes(ctx.mood)) return false;
  if (cond.buffs && !cond.buffs.some((id) => (ctx.buffs ?? []).includes(id))) return false;
  if (cond.dates) {
    const [from, to] = cond.dates;
    const md = ctx.monthDay;
    if (!(from <= to ? md >= from && md <= to : md >= from || md <= to)) return false;
  }
  return true;
}

const isHour = (h, max = 23) => Number.isInteger(h) && h >= 0 && h <= max;
const isMonthDay = (s) => typeof s === 'string' && /^(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(s);
const oneOf = (all, what) => (v) => (Array.isArray(v) && v.length && v.every((x) => all.includes(x))) || `is a list of ${what} (${all.join(', ')})`;
const CHECKS = {
  dayParity: (v) => v === 'even' || v === 'odd' || 'is "even" or "odd"',
  hours: (v) => (Array.isArray(v) && v.length === 2 && isHour(v[0]) && isHour(v[1], 24)) || 'is [from, to) in whole hours',
  activities: (v, ids) => {
    if (!Array.isArray(v)) return 'is a list of activity ids';
    const unknown = v.filter((id) => !ids.includes(id));
    return !unknown.length || `names ${unknown.join(', ')}, not in the behaviour pack`;
  },
  ways: (v) => (Array.isArray(v) && v.length > 0 && v.every((x) => typeof x === 'string')) || 'is a list of way ids',
  weekdays: (v) => (Array.isArray(v) && v.every((d) => isHour(d, 6))) || 'is a list of 0-6',
  portrait: (v) => typeof v === 'boolean' || 'is true or false',
  needs: (v, ids, needs) => {
    if (!v || typeof v !== 'object' || Array.isArray(v)) return 'is { need: [lo, hi] }';
    for (const [k, r] of Object.entries(v)) {
      if (!(needs ?? []).includes(k)) return `names "${k}", not a need of the behaviour pack's day`;
      if (!Array.isArray(r) || r.length !== 2 || !r.every(Number.isFinite) || r[0] > r[1]) return `.${k} is [lo, hi]`;
    }
    return true;
  },
  season: oneOf(SEASONS, 'seasons'),
  weather: oneOf(KINDS, 'kinds of weather'),
  mood: (v, _ids, _needs, extra) => {
    if (!Array.isArray(v) || !v.length || !v.every((x) => typeof x === 'string')) return 'is a list of mood ids';
    if (extra?.moodIds) {
      const unknown = v.filter((id) => !extra.moodIds.includes(id));
      if (unknown.length) return `names ${unknown.join(', ')}, not in behaviour pack moods.moods`;
    }
    return true;
  },
  buffs: (v, _ids, _needs, extra) => {
    if (!Array.isArray(v) || !v.length || !v.every((x) => typeof x === 'string')) return 'is a list of buff ids';
    if (extra?.buffIds) {
      const unknown = v.filter((id) => !extra.buffIds.includes(id));
      if (unknown.length) return `names ${unknown.join(', ')}, not in behaviour pack moods.buffs`;
    }
    return true;
  },
  dates: (v) => (Array.isArray(v) && v.length === 2 && v.every(isMonthDay)) || 'is ["MM-DD", "MM-DD"]',
};

/**
 * Throws when a condition has a key holds() does not know, a value of the wrong shape, or an
 * activity id the behaviour pack does not have: unchecked, any of these would hold always or never.
 */
export function checkCondition(cond, where, activityIds, needNames, extra = null) {
  if (cond === false || cond === true || cond == null) return;
  if (typeof cond !== 'object' || Array.isArray(cond)) throw new Error(`${where}: a condition is an object`);
  for (const [k, v] of Object.entries(cond)) {
    if (!CHECKS[k]) throw new Error(`${where}: unknown key "${k}" (use ${Object.keys(CHECKS).join(', ')})`);
    const ok = CHECKS[k](v, activityIds, needNames, extra);
    if (ok !== true) throw new Error(`${where}.${k} ${ok}`);
  }
}

/** Throws unless every entry's `key` is a whole hour 0-23, in ascending order. */
export function checkHourList(list, key, where) {
  if (!Array.isArray(list) || !list.length) throw new Error(`${where}: an empty list`);
  list.forEach((e, i) => {
    if (!isHour(e[key])) throw new Error(`${where}[${i}]: ${JSON.stringify(e[key])} is not a whole hour 0-23`);
    if (i && e[key] <= list[i - 1][key]) throw new Error(`${where}[${i}]: hours must go up (${list[i - 1][key]} then ${e[key]})`);
  });
}

/** The entry of a list sorted by `from` (hour) that covers `hour`; before the first, the last one. */
export function byHour(list, hour, key = 'from') {
  for (let i = list.length - 1; i >= 0; i--) {
    if (hour >= list[i][key]) return list[i];
  }
  return list[list.length - 1];
}
