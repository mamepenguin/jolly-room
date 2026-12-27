// The parcels: the behaviour pack's "parcels" and a keepsake's "parcel" checked, which one comes on a day, and the
// record on this device of those that were opened. Pure: no Three.js, no page.

import { holds, checkCondition } from './rules.js';
import { outingLine } from './outing.js';

/** From its date on a parcel may come for so many days, that one the first; after them it is on the shelf from the start. */
export const DAYS = 7;

const FROM = '{from}';
const CARRY = { props: ['box', 'slot'], clips: ['bring', 'tuck', 'loop', 'open', 'pack', 'clip', 'far', 'show'] };

const isTable = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const isText = (v) => typeof v === 'string' && v.trim() !== '';
const textOf = (l) => (typeof l === 'string' ? l : l.text);

function checkLines(list, at, condition) {
  if (!Array.isArray(list) || !list.length) throw new Error(`${at} is a list of lines`);
  list.forEach((l, i) => {
    if (isText(l)) return;
    if (!isText(l?.text)) throw new Error(`${at}[${i}] is a text or { text, when }`);
    condition(l.when, `${at}[${i}].when`);
  });
}

/** Throws on "parcels" the page would read wrongly, naming the pack and the key. */
export function checkParcels(behavior, where = `behaviour pack ${behavior.id}: parcels`) {
  const cfg = behavior.parcels;
  if (cfg == null) return;
  if (!isTable(cfg)) throw new Error(`${where} is a table`);
  const activities = behavior.activities ?? [], ids = activities.map((a) => a.id);
  const moods = { moodIds: Object.keys(behavior.moods?.moods ?? {}), buffIds: Object.keys(behavior.moods?.buffs ?? {}) };
  const condition = (c, at) => checkCondition(c, at, ids, Object.keys(behavior.day?.needs ?? {}), moods);

  const goes = activities.find((a) => a.id === cfg.activity);
  if (!goes) throw new Error(`${where}.activity "${cfg.activity}" is not in behaviour pack activities`);
  if (![goes, ...(goes.ways ?? [])].some((w) => w.away)) throw new Error(`${where}.activity "${cfg.activity}" does not go out through the door ("away": true)`);
  if (cfg.hours !== undefined) condition({ hours: cfg.hours }, where);
  const [from, to] = Array.isArray(cfg.after) && cfg.after.length === 2 ? cfg.after : [];
  if (!(Number.isFinite(from) && Number.isFinite(to) && from >= 0 && from <= to)) throw new Error(`${where}.after is [from, to] in seconds`);
  if (!(Number.isFinite(cfg.wait) && cfg.wait > 0)) throw new Error(`${where}.wait is a number of seconds above 0`);
  if (cfg.knock !== undefined) checkLines(cfg.knock, `${where}.knock`, condition);
  for (const k of ['guess', 'open']) checkLines(cfg[k], `${where}.${k}`, condition);
  if (cfg.guess.every((l) => textOf(l).includes(FROM))) throw new Error(`${where}.guess needs a line without ${FROM}, for a parcel that does not say whom it is from`);
  if (!isTable(cfg.carry)) throw new Error(`${where}.carry is a table`);
  for (const k of [...CARRY.props, ...CARRY.clips]) {
    if (cfg.carry[k] === undefined && k === 'far') continue;
    if (!isText(cfg.carry[k])) throw new Error(`${where}.carry.${k} is a text`);
  }
}

/** Throws on a keepsake's "parcel" the page would read wrongly. `at`: where it stands. */
export function checkParcel(parcel, at, { ids, needs }) {
  if (parcel === undefined) return;
  if (!isTable(parcel)) throw new Error(`${at} is a table, {} at the least`);
  for (const k of Object.keys(parcel)) if (!['from', 'open'].includes(k)) throw new Error(`${at}: nothing reads "${k}" (use from, open)`);
  if (parcel.from !== undefined && !isText(parcel.from)) throw new Error(`${at}.from is a text`);
  if (parcel.open !== undefined) checkLines(parcel.open, `${at}.open`, (c, where) => checkCondition(c, where, ids, needs));
}

/** The names of "parcels.carry" the behaviour pack has no prop or clip for: [[key, name]]. With any of them no parcel comes. */
export function missingMoves(behavior) {
  const { carry } = behavior.parcels, motion = behavior.motion ?? {};
  return Object.entries(CARRY).flatMap(([kind, keys]) => keys.filter((k) => carry[k] !== undefined && !motion[kind]?.[carry[k]]).map((k) => [k, carry[k]]));
}

/** Whether these packs have what it takes to bring a parcel in and set what is in it on a shelf. */
export function canDeliver(behavior, room) {
  return Boolean(behavior.parcels && room?.keepsakes && !missingMoves(behavior).length);
}

const dayOf = (key) => { const [y, m, d] = key.split('-').map(Number); return Date.UTC(y, m - 1, d) / 86_400_000; };

/**
 * The keepsakes still to come by parcel, the oldest first: these are not on the shelf.
 * @param {{ date: { key: string }, opened: Map<string, string> }} how  opened: makeParcelRecord().opened()
 */
export function parcelsWaiting(items, { date, opened }) {
  return items
    .filter((k) => {
      const day = dayOf(date.key) - dayOf(k.date);
      return k.parcel && !opened.has(k.id) && day >= 0 && day < DAYS;
    })
    .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
}

/** The keepsake whose parcel comes now, or null: one a day, within the hours. ctx: as rules.holds() takes it. */
export function parcelDue(config, items, { date, ctx, opened }) {
  if (!holds({ hours: config.hours }, ctx) || [...opened.values()].includes(date.key)) return null;
  return parcelsWaiting(items, { date, opened }).find((k) => holds(k.when, ctx)) ?? null;
}

/** What is said of a parcel: on hearing the knock, on setting it down and on opening it; null for none. */
export function parcelLines(config, { parcel }, ctx, random) {
  const guesses = config.guess.filter((l) => parcel.from || !textOf(l).includes(FROM));
  return {
    knock: outingLine(config.knock, ctx, random),
    guess: outingLine(guesses, ctx, random)?.replaceAll(FROM, () => parcel.from) ?? null,
    open: outingLine(parcel.open, ctx, random) ?? outingLine(config.open, ctx, random),
  };
}

/**
 * The parcels opened on this device, { <keepsake id>: "YYYY-MM-DD" }.
 * @param {{ storage?: Storage|null, name?: string, ids: string[] }} where  ids: the keepsakes of the pack; others are dropped as it is written
 */
export function makeParcelRecord({ storage = null, name = 'muse', ids }) {
  const key = `${name}:parcels`;
  // what the storage did not take
  const held = new Map();

  const stored = () => {
    try {
      const r = JSON.parse(storage.getItem(key));
      return isTable(r) ? Object.entries(r).filter(([, on]) => /^\d{4}-\d{2}-\d{2}$/.test(on)) : [];
    } catch {
      return [];
    }
  };

  const usable = (() => {
    const probe = `${key}:probe`;
    try {
      storage.setItem(probe, '1');
      const kept = storage.getItem(probe) === '1';
      storage.removeItem(probe);
      return kept;
    } catch {
      return false;
    }
  })();

  const opened = () => new Map([...stored(), ...held]);

  return {
    /** false where nothing can be written down: a parcel would come again at every visit. */
    usable,
    /** Map of keepsake id → the day it was opened. */
    opened,
    /** Writes down that a parcel is being opened. */
    open(id, date) {
      held.set(id, date.key);
      const all = [...opened()].filter(([k]) => ids.includes(k));
      try {
        storage.setItem(key, JSON.stringify(Object.fromEntries(all)));
        held.clear();
      } catch { /* `held` has it while the page is open */ }
    },
  };
}
