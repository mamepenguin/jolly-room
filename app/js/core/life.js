// The day plan: which activity when. A plan is made once per date from a seed of the date and the
// behaviour pack, so a reload, the preview tabs and the "next" line agree; every day starts at
// 00:00 with the pack's start needs (asleep, by a "must"), so two days meet at midnight.
// Nothing here knows an activity or a need: the behaviour pack's "day" names them.
//
// behaviour pack "day":
//   slot: minutes; every segment starts and ends on one
//   noise: 0+; the spread added to scores (0 = the same plan every day)
//   stayMax?: minutes at one spot (place and pose) before a choice there is passed over (not a must
//             or a due one)
//   needs: { name: { start: 0-1 at 00:00, perHour } }
//   must: [{ activity, window: ["HH:MM", "HH:MM"] }]   inside the window this activity and no other
//   choices: { activity id: {
//     window: ["HH:MM", "HH:MM"]   when it may run (wraps past midnight when from > to)
//     length: [min, max] minutes, or until: ["HH:MM", "HH:MM"]: it ends at a time in that span (the
//             next one; the day's end at the latest)
//     base?, wants?: { need: weight }   score = base + sum of weight x level + noise x random
//     weather?: { kind: add }           added to the score in the share of that weather at the time
//                                       (weather.js)
//     weatherChance?: { kind: factor }  "chance" times the factors (1 for a kind not named) in the
//                                       shares of the weather at the window's start; a score alone
//                                       does not keep out a choice with no rival at its hour
//     effects?: { need: per hour }      added to the need's perHour while it runs
//     once?: true    at most once a day
//     due?: "HH:MM"  an undone once choice runs from then on, and nothing else runs across it
//     chance?: 0-1   of the days it may run at all
//     after?: [id]   only right after one of these;  requires?: [id]  only once these ran today
//     when?: condition (rules.js; no "portrait", "activities" or "needs": a plan is the same everywhere;
//            "weather" is the kind with the largest share at the time)
//   } }
// An activity with more than one way (roles.js) is done one of them, drawn when it starts from
// numbers of its own (an activity with one way draws none, so the plan stays as it was): like x the
// prefer factors that hold then, the day's needs included. stayMax passes over an activity only if every way of it is at the spot, and then picks a way elsewhere.
import { holds, checkCondition } from './rules.js';
import { seededRandom } from './random.js';
import { KINDS } from './weather.js';

const DAY = 1440;
const minuteOf = (s) => { const [h, m] = s.split(':').map(Number); return h * 60 + m; };
const isTime = (s) => typeof s === 'string' && /^([01]\d|2[0-4]):[0-5]\d$/.test(s) && minuteOf(s) <= DAY;
const inside = ([from, to], t) => (from <= to ? t >= from && t < to : t >= from || t < to);
// minutes from t to the end of a window holding at t
const leftIn = ([from, to], t) => (from <= to ? to - t : (t >= from ? DAY - t + to : to - t));

/** "HH:MM" of a minute of the day. */
export const clockText = (m) => `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;

/** The date `delta` days after year/month/day, with its weekday (0 = Sunday). */
export function dayInfo(year, month, day, delta = 0) {
  const d = new Date(Date.UTC(year, month - 1, day + delta));
  const key = d.toISOString().slice(0, 10);
  return { key, year: d.getUTCFullYear(), month: d.getUTCMonth() + 1, day: d.getUTCDate(), weekday: d.getUTCDay() };
}

function hash(s) {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193) >>> 0;
  return h;
}

/** Throws on a "day" that names what the pack does not have, or that could leave a time unplanned. */
export function checkDay(behavior) {
  const D = behavior.day;
  const where = `behaviour pack ${behavior.id}: day`;
  if (!D) throw new Error(`${where} is needed`);
  const ids = behavior.activities.map((a) => a.id);
  const needs = Object.keys(D.needs ?? {});
  const num = (v, at, lo = -Infinity, hi = Infinity) => { if (typeof v !== 'number' || !Number.isFinite(v) || v < lo || v > hi) throw new Error(`${where}.${at} is a number${lo > -Infinity ? ` from ${lo}` : ''}${hi < Infinity ? ` to ${hi}` : ''}`); };
  const time = (v, at) => { if (!isTime(v)) throw new Error(`${where}.${at} is "HH:MM"`); };
  const span = (v, at) => { if (!Array.isArray(v) || v.length !== 2) throw new Error(`${where}.${at} is ["HH:MM", "HH:MM"]`); v.forEach((s, i) => time(s, `${at}[${i}]`)); };
  const known = (list, at) => { if (!Array.isArray(list) || list.some((id) => !ids.includes(id))) throw new Error(`${where}.${at} is a list of activity ids`); };
  const byNeed = (o, at) => { for (const [k, v] of Object.entries(o ?? {})) { if (!needs.includes(k)) throw new Error(`${where}.${at}.${k} is not a need of day.needs`); num(v, `${at}.${k}`); } };
  num(D.slot, 'slot', 1, 120);
  if (!Number.isInteger(D.slot) || DAY % D.slot) throw new Error(`${where}.slot divides a day into whole minutes`);
  num(D.noise, 'noise', 0);
  if (D.stayMax !== undefined) num(D.stayMax, 'stayMax', D.slot);
  if (!needs.length) throw new Error(`${where}.needs: at least one need`);
  for (const [k, n] of Object.entries(D.needs)) { num(n.start, `needs.${k}.start`, 0, 1); num(n.perHour, `needs.${k}.perHour`); }
  if (!Array.isArray(D.must)) throw new Error(`${where}.must is a list`);
  D.must.forEach((m, i) => {
    if (!D.choices?.[m.activity]) throw new Error(`${where}.must[${i}].activity "${m.activity}" is not in day.choices`);
    span(m.window, `must[${i}].window`);
  });
  if (!D.must.some((m) => inside(m.window.map(minuteOf), 0))) throw new Error(`${where}.must: one must hold at 00:00 (each day starts there)`);
  for (const id of ids) if (!D.choices?.[id]) throw new Error(`${where}.choices has no "${id}"`);
  for (const [id, C] of Object.entries(D.choices)) {
    const at = `choices.${id}`;
    if (!ids.includes(id)) throw new Error(`${where}.${at} is not an activity`);
    span(C.window, `${at}.window`);
    if ((C.length === undefined) === (C.until === undefined)) throw new Error(`${where}.${at}: "length" or "until", one of them`);
    if (C.length !== undefined) {
      if (!Array.isArray(C.length) || C.length.length !== 2 || !(C.length[0] >= D.slot) || C.length[1] < C.length[0]) throw new Error(`${where}.${at}.length is [min, max] minutes, min ≥ slot`);
    } else span(C.until, `${at}.until`);
    if (C.base !== undefined) num(C.base, `${at}.base`);
    byNeed(C.wants, `${at}.wants`);
    byNeed(C.effects, `${at}.effects`);
    if (C.once !== undefined && typeof C.once !== 'boolean') throw new Error(`${where}.${at}.once is true or false`);
    if (C.due !== undefined) { time(C.due, `${at}.due`); if (!C.once) throw new Error(`${where}.${at}.due needs once`); }
    if (C.chance !== undefined) num(C.chance, `${at}.chance`, 0, 1);
    for (const [k, v] of Object.entries(C.weatherChance ?? {})) {
      if (C.chance === undefined) throw new Error(`${where}.${at}.weatherChance needs chance`);
      if (!KINDS.includes(k)) throw new Error(`${where}.${at}.weatherChance.${k} is not one of ${KINDS.join(', ')}`);
      num(v, `${at}.weatherChance.${k}`, 0);
    }
    for (const [k, v] of Object.entries(C.weather ?? {})) {
      if (!KINDS.includes(k)) throw new Error(`${where}.${at}.weather.${k} is not one of ${KINDS.join(', ')}`);
      num(v, `${at}.weather.${k}`);
    }
    if (C.after !== undefined) known(C.after, `${at}.after`);
    if (C.requires !== undefined) known(C.requires, `${at}.requires`);
    if (C.when !== undefined) {
      checkCondition(C.when, `${where}.${at}.when`, ids);
      for (const k of ['portrait', 'activities', 'needs', 'mood', 'buffs', 'ways']) if (C.when?.[k] !== undefined) throw new Error(`${where}.${at}.when: "${k}" would make the plan differ by screen, live state, or by itself`);
    }
  }
}

/**
 * The day plans of a behaviour pack: { plan(date), at(date, minute) }; date is dayInfo(). `weather`
 * (weather.js makeWeather or holdWeather) gives the weather the choices see; without it there is none.
 */
export function makeLife(behavior, weather = null, ways = null) {
  const D = behavior.day;
  const waysOf = ways ?? new Map(behavior.activities.map((a) => [a.id, [a]]));
  const names = Object.keys(D.needs);
  const must = D.must.map((m) => ({ id: m.activity, window: m.window.map(minuteOf) }));
  const choices = Object.entries(D.choices).filter(([id]) => waysOf.has(id)).map(([id, C]) => ({
    id, C, window: C.window.map(minuteOf), until: C.until?.map(minuteOf), due: C.due && minuteOf(C.due), spots: new Set(waysOf.get(id).map(spotOf)),
  }));
  const actOf = new WeakMap();   // segment -> the way it is done
  function spotOf(a) { return `${a.place}|${a.pose}`; }
  const forced = new Map();      // "date|start" -> a way set by force() (sheets and tests)
  const byId = new Map(choices.map((c) => [c.id, c]));
  const cache = new Map();
  const slots = (m) => Math.max(D.slot, Math.round(m / D.slot) * D.slot);

  function plan(date) {
    if (cache.has(date.key)) return cache.get(date.key);
    const random = seededRandom(hash(`${date.key}|${behavior.id}`));
    const wayRandom = seededRandom(hash(`${date.key}|${behavior.id}|ways`));
    const sky = (m) => weather?.at(date, m) ?? null;
    const chanceOf = (c) => {
      const w = c.C.weatherChance && sky(c.window[0]);
      return w ? c.C.chance * KINDS.reduce((a, k) => a + w[k] * (c.C.weatherChance[k] ?? 1), 0) : c.C.chance;
    };
    const today = new Set(choices.filter((c) => c.C.chance === undefined || random() < chanceOf(c)).map((c) => c.id));
    const level = Object.fromEntries(names.map((k) => [k, D.needs[k].start]));
    const levels = [];          // needs at the start of each slot
    const segments = [];
    const done = new Set();
    let t = 0, prev = null, stay = 0;
    const monthDay = `${String(date.month).padStart(2, '0')}-${String(date.day).padStart(2, '0')}`;
    const ctx = (m) => ({ hour: Math.floor(m / 60), dayOfMonth: date.day, weekday: date.weekday, monthDay, season: sky(m)?.season, weather: sky(m)?.kind });
    const mustAt = (m) => must.find((x) => inside(x.window, m));
    const nextMust = (m, id) => {
      let best = DAY;
      for (const x of must) if (x.id !== id) { const s = x.window[0]; if (s > m) best = Math.min(best, s); }
      return best;
    };
    while (t < DAY) {
      const forced = mustAt(t);
      let pick = forced && byId.get(forced.id);
      if (!pick) {
        const ok = choices.filter((c) => c.id !== prev && today.has(c.id) && inside(c.window, t)
          && !(c.C.once && done.has(c.id))
          && (!c.C.after || c.C.after.includes(prev))
          && (c.C.requires ?? []).every((r) => done.has(r))
          && holds(c.C.when, ctx(t))
          && (c.until || leftIn(c.window, t) >= c.C.length[0]));
        const due = ok.find((c) => c.due !== undefined && t >= c.due);
        if (due) pick = due;
        else {
          const here = segments.at(-1)?.spot;
          const fresh = D.stayMax === undefined ? ok : ok.filter((c) => [...c.spots].some((s) => s !== here) || stay + (c.C.length?.[0] ?? 0) <= D.stayMax);
          let best = -Infinity;
          const w = sky(t);
          for (const c of fresh.length ? fresh : ok) {
            const s = (c.C.base ?? 0) + Object.entries(c.C.wants ?? {}).reduce((a, [k, v]) => a + v * level[k], 0)
              + (w ? Object.entries(c.C.weather ?? {}).reduce((a, [k, v]) => a + v * w[k], 0) : 0) + D.noise * random();
            if (s > best) { best = s; pick = c; }
          }
        }
      }
      // nothing may start: the one before goes on for a slot
      if (!pick) pick = byId.get(prev);
      let end;
      if (pick.until) {
        const u = slots(pick.until[0] + random() * (pick.until[1] - pick.until[0]));
        end = u > t ? u : u + DAY;
      } else if (forced) {
        end = t + leftIn(forced.window, t);
      } else {
        end = Math.min(t + slots(pick.C.length[0] + random() * (pick.C.length[1] - pick.C.length[0])), t + leftIn(pick.window, t));
      }
      end = Math.min(end, DAY, nextMust(t, pick.id));
      for (const c of choices) if (c !== pick && c.C.once && !done.has(c.id) && today.has(c.id) && c.due > t) end = Math.min(end, c.due);
      end = Math.max(end, t + D.slot);
      const last = segments.at(-1);
      const avoid = D.stayMax !== undefined && last && stay + (end - t) > D.stayMax ? last.spot : null;
      const way = last?.id === pick.id ? actOf.get(last) : wayFor(pick.id, { ...ctx(t), needs: level }, wayRandom, avoid);
      for (let m = t; m < end && m < DAY; m += D.slot) {
        levels.push({ ...level });
        for (const k of names) level[k] = Math.min(1, Math.max(0, level[k] + (D.needs[k].perHour + (pick.C.effects?.[k] ?? 0) + (way.effects?.[k] ?? 0)) * D.slot / 60));
      }
      const spot = spotOf(way);
      stay = last?.spot === spot ? stay + (end - t) : end - t;
      if (last?.id === pick.id) last.end = Math.min(end, DAY);
      else {
        const seg = { start: t, end: Math.min(end, DAY), id: pick.id, spot, way: way.way ?? pick.id, place: way.place };
        actOf.set(seg, way);
        segments.push(seg);
      }
      done.add(pick.id);
      prev = pick.id;
      t = end;
    }
    const out = { date: date.key, segments, levels, today: [...today] };
    cache.set(date.key, out);
    return out;
  }

  // a way at another spot than `avoid` when the activity has one
  function wayFor(id, ctx, random, avoid) {
    const all = waysOf.get(id);
    const away = avoid ? all.filter((a) => spotOf(a) !== avoid) : all;
    const list = away.length ? away : all;
    if (list.length === 1) return list[0];
    const w = list.map((a) => (a.prefer ?? []).reduce((x, p) => (holds(p.when, ctx) ? x * p.times : x), a.like ?? 1));
    const total = w.reduce((a, b) => a + b, 0);
    if (!(total > 0)) return list[0];
    let r = random() * total;
    for (let i = 0; i < list.length; i++) if ((r -= w[i]) <= 0) return list[i];
    return list[list.length - 1];
  }

  /** The segment at a minute of a date, its activity, the next change (into the next day) and the needs. */
  function at(date, minute) {
    const p = plan(date);
    const i = p.segments.findIndex((s) => minute >= s.start && minute < s.end);
    const seg = p.segments[i];
    let next = p.segments[i + 1];
    let nextDay = false;
    if (!next) {
      const q = plan(dayInfo(date.year, date.month, date.day, 1));
      next = q.segments.find((s) => s.id !== seg.id) ?? q.segments[0];
      nextDay = true;
    }
    const k = Math.min(p.levels.length - 1, Math.floor(minute / D.slot));
    const u = (minute % D.slot) / D.slot;
    const after = p.levels[k + 1] ?? p.levels[k];
    const needs = Object.fromEntries(names.map((n) => [n, +(p.levels[k][n] + (after[n] - p.levels[k][n]) * u).toFixed(3)]));
    return { index: i, segment: seg, act: forced.get(`${date.key}|${seg.start}`) ?? actOf.get(seg), next: { start: next.start, act: actOf.get(next), nextDay }, needs };
  }

  /** Has the segment at a minute of a date done by `act`, one of its activity's ways (null: as planned). */
  function force(date, minute, act) {
    const seg = at(date, minute).segment;
    if (act && act.id !== seg.id) throw new Error(`way ${act.way} is not one of activity ${seg.id}'s`);
    if (act) forced.set(`${date.key}|${seg.start}`, act); else forced.delete(`${date.key}|${seg.start}`);
  }

  return { plan, at, force, reset: () => cache.clear(), needNames: names };
}
