// The birds that come to the wall by the window: the behaviour pack's "birds" checked, when one comes of itself in
// the day, and which. Pure: no Three.js, no page.
import { holds, checkCondition } from './rules.js';
import { seededRandom } from './random.js';

/** The shapes a bird may have: those studio/birds.js makes. */
export const BIRD_SHAPES = ['shimaenaga', 'suzume', 'mejiro', 'tsubame', 'joubitaki', 'karasu', 'chougenbou'];

const isTable = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const isText = (v) => typeof v === 'string' && v.trim() !== '';
const isSpan = (v) => Array.isArray(v) && v.length === 2 && v.every((x) => Number.isFinite(x) && x >= 0) && v[0] <= v[1];

/** Throws on "birds" the page would read wrongly, naming the pack and the key. */
export function checkBirds(behavior, where = `behaviour pack ${behavior.id}: birds`) {
  const cfg = behavior.birds;
  if (cfg == null) return;
  const ids = (behavior.activities ?? []).map((a) => a.id), needs = Object.keys(behavior.day?.needs ?? {});
  const moods = { moodIds: Object.keys(behavior.moods?.moods ?? {}), buffIds: Object.keys(behavior.moods?.buffs ?? {}) };
  const condition = (c, at) => checkCondition(c, at, ids, needs, moods);
  const table = (v, at) => { if (!isTable(v)) throw new Error(`${at} is a table`); };
  const span = (v, at) => { if (!isSpan(v)) throw new Error(`${at} is [least, most]`); };
  const lines = (v, at) => {
    if (v === undefined) return;
    if (!Array.isArray(v) || !v.length) throw new Error(`${at} is a list of lines`);
    v.forEach((l, i) => {
      if (isText(l)) return;
      if (!isText(l?.text)) throw new Error(`${at}[${i}] is a text or { text, when }`);
      condition(l.when, `${at}[${i}].when`);
    });
  };
  table(cfg, where);
  if (!Array.isArray(cfg.hours) || cfg.hours.length !== 2) throw new Error(`${where}.hours is [from, to]`);
  condition({ hours: cfg.hours }, where);
  if (cfg.hours[0] >= cfg.hours[1]) throw new Error(`${where}.hours are of one day: the first is the earlier`);
  condition(cfg.when, `${where}.when`);
  span(cfg.visits, `${where}.visits`);
  if (!cfg.visits.every(Number.isInteger)) throw new Error(`${where}.visits is [least, most] times a day`);
  span(cfg.minutes, `${where}.minutes`);
  if (!cfg.minutes[0]) throw new Error(`${where}.minutes is above 0`);
  span(cfg.watch, `${where}.watch`);
  for (const k of ['errand', 'bye']) if (cfg[k] !== undefined && !isText(cfg[k])) throw new Error(`${where}.${k} is a text`);
  if (cfg.call !== undefined) {
    table(cfg.call, `${where}.call`);
    span(cfg.call.after, `${where}.call.after`);
    lines(cfg.call.lines, `${where}.call.lines`);
    if (cfg.call.clip !== undefined && !isText(cfg.call.clip)) throw new Error(`${where}.call.clip is a text`);
  }
  if (!Array.isArray(cfg.kinds) || !cfg.kinds.length) throw new Error(`${where}.kinds is a list of birds`);
  const seen = new Set();
  cfg.kinds.forEach((k, i) => {
    const at = `${where}.kinds[${i}]`;
    table(k, at);
    if (!isText(k.id)) throw new Error(`${at}.id is a text`);
    if (seen.has(k.id)) throw new Error(`${where}.kinds: id "${k.id}" twice`);
    seen.add(k.id);
    if (!BIRD_SHAPES.includes(k.shape)) throw new Error(`${at}.shape "${k.shape}" is one of ${BIRD_SHAPES.join(', ')}`);
    if (k.weight !== undefined && !(Number.isFinite(k.weight) && k.weight > 0)) throw new Error(`${at}.weight is a number above 0`);
    condition(k.when, `${at}.when`);
    lines(k.notice, `${at}.notice`);
    lines(k.lines, `${at}.lines`);
  });
}

/** Whether birds are about now. ctx: as rules.holds() takes it. */
export const birdsAbout = (config, ctx) => holds({ hours: config.hours }, ctx) && holds(config.when, ctx) && config.kinds.some((k) => holds(k.when, ctx));

/** One of the kinds that are about now, by weight, or null. */
export function birdNow(config, ctx, random) {
  const about = config.kinds.filter((k) => holds(k.when, ctx));
  let r = random() * about.reduce((sum, k) => sum + (k.weight ?? 1), 0);
  return about.find((k) => (r -= k.weight ?? 1) < 0) ?? about[about.length - 1] ?? null;
}

/**
 * When birds come of themselves on a date: the same for whoever looks, as nothing is written down.
 * @param {string} date  'YYYY-MM-DD'
 * @returns {{ start: number, minutes: number, seed: number }[]} start: minute of the day; seed: of what else is drawn for it
 */
export function birdDay(config, date, name = '') {
  const random = seededRandom([...`${name}:birds:${date}`].reduce((h, c) => (Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0), 2166136261));
  const between = ([a, b]) => a + (b - a) * random();
  const n = Math.min(config.visits[1], Math.floor(config.visits[0] + random() * (config.visits[1] - config.visits[0] + 1)));
  const from = config.hours[0] * 60, each = (config.hours[1] * 60 - from) / Math.max(1, n);
  return Array.from({ length: n }, (_, i) => {
    const minutes = between(config.minutes);
    return { start: from + each * i + random() * Math.max(0, each - minutes), minutes, seed: Math.floor(random() * 1e9) };
  });
}
