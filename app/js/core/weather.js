// The season and the weather of a date: the one place they are decided. What the room shows and what
// the character chooses take only the result of at(): the season and how much of each of the four
// kinds of weather there is at that minute (shares adding up to 1).
//
// This source is a pseudo weather: each date draws its weather from the instance's "climate" with a
// seed of the date alone, so a date has the same weather every time and for every Muse. A source of
// real weather would give the same shape from at(date, minute); the day plan is made for whole days
// and the "next" line looks into tomorrow, so it would have to give a forecast for any minute of
// today and tomorrow.
//
// instance "climate":
//   seasons: [["MM-DD", season], ...]   from that day on (the last one wraps past the new year)
//   odds: { season: { kind: weight } }  how often a day's weather is each kind; a kind left out never
//                                        comes in that season
//   change: 0-1                          of the days whose weather turns into another during the day
//   changeAt: ["HH:MM", "HH:MM"]         when that turn starts
//   ease: minutes                        how long a turn takes; a turn between two kinds other than
//                                        "cloudy" passes through it, so the turn takes twice as long
// A day starts with the weather the day before ended with and turns into its own over the night.
import { seededRandom } from './random.js';

export const KINDS = ['sunny', 'cloudy', 'rain', 'snow'];
export const SEASONS = ['spring', 'summer', 'autumn', 'winter'];
const DAY = 1440;

const minuteOf = (s) => { const [h, m] = s.split(':').map(Number); return h * 60 + m; };
const isMonthDay = (s) => typeof s === 'string' && /^(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(s);
const monthDay = (date) => `${String(date.month).padStart(2, '0')}-${String(date.day).padStart(2, '0')}`;

function hash(s) {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193) >>> 0;
  return h;
}

/** Throws on a climate that names an unknown season or kind, or could leave a day without weather. */
export function checkClimate(C, where = 'instance: climate') {
  if (!C || typeof C !== 'object') throw new Error(`${where} is needed`);
  if (!Array.isArray(C.seasons) || !C.seasons.length) throw new Error(`${where}.seasons is [["MM-DD", season], ...]`);
  C.seasons.forEach(([d, s], i) => {
    if (!isMonthDay(d)) throw new Error(`${where}.seasons[${i}][0] is "MM-DD"`);
    if (!SEASONS.includes(s)) throw new Error(`${where}.seasons[${i}][1] is one of ${SEASONS.join(', ')}`);
    if (i && d <= C.seasons[i - 1][0]) throw new Error(`${where}.seasons: the days must go up`);
  });
  for (const s of new Set(C.seasons.map(([, n]) => n))) {
    const o = C.odds?.[s];
    if (!o || typeof o !== 'object') throw new Error(`${where}.odds.${s} is { kind: weight }`);
    for (const [k, v] of Object.entries(o)) {
      if (!KINDS.includes(k)) throw new Error(`${where}.odds.${s}.${k} is not one of ${KINDS.join(', ')}`);
      if (!(typeof v === 'number' && v >= 0)) throw new Error(`${where}.odds.${s}.${k} is a weight ≥ 0`);
    }
    if (!Object.values(o).some((v) => v > 0)) throw new Error(`${where}.odds.${s}: some weight above 0`);
  }
  if (!(typeof C.change === 'number' && C.change >= 0 && C.change <= 1)) throw new Error(`${where}.change is 0-1`);
  if (!Array.isArray(C.changeAt) || C.changeAt.length !== 2 || !C.changeAt.every((t) => /^\d\d:\d\d$/.test(t)) || minuteOf(C.changeAt[0]) > minuteOf(C.changeAt[1])) {
    throw new Error(`${where}.changeAt is ["HH:MM", "HH:MM"], in order`);
  }
  if (!(Number.isInteger(C.ease) && C.ease >= 10 && C.ease <= 240)) throw new Error(`${where}.ease is 10-240 minutes`);
  if (minuteOf(C.changeAt[1]) + 2 * C.ease > DAY) throw new Error(`${where}: a turn from changeAt must end before midnight`);
  if (minuteOf(C.changeAt[0]) < 2 * C.ease) throw new Error(`${where}: the night's turn (2 x ease from 00:00) must end before changeAt`);
}

const share = (kind) => Object.fromEntries(KINDS.map((k) => [k, k === kind ? 1 : 0]));
/** The kind with the largest share. */
export const kindOf = (w) => KINDS.reduce((a, k) => (w[k] > w[a] ? k : a), KINDS[0]);

/**
 * The pseudo weather of an instance's climate.
 * @returns {{ season(date): string, day(date): [minute, kind][], at(date, minute): { season, kind, sunny, cloudy, rain, snow } }}
 *   date is life.js dayInfo(); day() gives the turning points of the date, with straight blends between
 */
export function makeWeather(C) {
  const seasons = C.seasons;
  const cache = new Map();
  const ease = C.ease;
  const [from, to] = C.changeAt.map(minuteOf);

  function season(date) {
    const md = monthDay(date);
    let hit = seasons[seasons.length - 1][1];
    for (const [d, s] of seasons) if (md >= d) hit = s;
    return hit;
  }
  // the date's own draw: its weather, and where the day goes with its time
  function draw(date) {
    const random = seededRandom(hash(`weather|${date.key}`));
    const odds = Object.entries(C.odds[season(date)]).filter(([, v]) => v > 0);
    const pick = (list) => {
      const total = list.reduce((a, [, v]) => a + v, 0);
      let r = random() * total;
      for (const [k, v] of list) { if ((r -= v) < 0) return k; }
      return list[list.length - 1][0];
    };
    const first = pick(odds);
    const turns = random() < C.change && odds.length > 1;
    const last = turns ? pick(odds.filter(([k]) => k !== first)) : first;
    const at = Math.round((from + random() * (to - from)) / 10) * 10;
    return { first, last, at };
  }
  // a turn from one kind to another starting at a minute: the points after the start
  const turn = (a, b, start) => {
    if (a === b) return [];
    if (a === 'cloudy' || b === 'cloudy') return [[start + ease, b]];
    return [[start + ease, 'cloudy'], [start + 2 * ease, b]];
  };
  function day(date) {
    if (cache.has(date.key)) return cache.get(date.key);
    const d = draw(date);
    const y = new Date(Date.UTC(date.year, date.month - 1, date.day - 1));
    const yesterday = draw({ key: y.toISOString().slice(0, 10), month: y.getUTCMonth() + 1, day: y.getUTCDate() }).last;
    // a kind this season does not have (the last snow of winter on the first of spring) clears to cloudy
    const before = C.odds[season(date)][yesterday] > 0 ? yesterday : 'cloudy';
    const points = [[0, before], ...turn(before, d.first, 0), [d.at, d.first], ...turn(d.first, d.last, d.at), [DAY, d.last]];
    cache.set(date.key, points);
    return points;
  }
  function at(date, minute) {
    const p = day(date);
    let i = 0;
    while (i < p.length - 2 && minute >= p[i + 1][0]) i++;
    const [m0, a] = p[i], [m1, b] = p[i + 1];
    const u = m1 > m0 ? Math.min(1, Math.max(0, (minute - m0) / (m1 - m0))) : 1;
    const w = Object.fromEntries(KINDS.map((k) => [k, +((a === k ? 1 - u : 0) + (b === k ? u : 0)).toFixed(4)]));
    return { season: season(date), kind: kindOf(w), ...w };
  }
  return { season, day, at };
}

/**
 * A weather with a season or a kind held for previews (?season=, ?weather=): the held kind all day,
 * the held season's looks; the other part still comes from `source`.
 */
export function holdWeather(source, { season, kind }) {
  if (!season && !kind) return source;
  return {
    season: (date) => season ?? source.season(date),
    day: (date) => (kind ? [[0, kind], [DAY, kind]] : source.day(date)),
    at: (date, minute) => {
      const r = source.at(date, minute);
      return kind ? { ...r, ...share(kind), kind, season: season ?? r.season } : { ...r, season };
    },
  };
}
