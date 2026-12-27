// The walk the character is invited on: the behaviour pack's "outings" checked, what a walk brings home
// drawn, and the day's record of it. Pure: no Three.js, no page.

import { holds, checkCondition } from './rules.js';

/** The shapes a find may have: those studio/finds.js makes. */
export const SHAPES = ['acorn', 'leaf', 'shell', 'seaglass', 'cookie', 'flower'];
/** For this long after "backAt" the walk is still shown coming home. */
export const WELCOME_MS = 60_000;

const isTable = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const isText = (v) => typeof v === 'string' && v.trim() !== '';
const isPositive = (v) => Number.isFinite(v) && v > 0;

/** Throws on "outings" the page would read wrongly, naming the pack and the key. */
export function checkOutings(behavior, where = `behaviour pack ${behavior.id}: outings`) {
  const cfg = behavior.outings;
  if (cfg == null) return;
  const ids = (behavior.activities ?? []).map((a) => a.id);
  const needs = Object.keys(behavior.day?.needs ?? {});
  const moods = { moodIds: Object.keys(behavior.moods?.moods ?? {}), buffIds: Object.keys(behavior.moods?.buffs ?? {}) };
  const condition = (c, at) => checkCondition(c, at, ids, needs, moods);
  const table = (v, at) => { if (!isTable(v)) throw new Error(`${at} is a table`); };
  const text = (v, at) => { if (!isText(v)) throw new Error(`${at} is a text`); };
  const minutes = (v, at) => { if (!isPositive(v)) throw new Error(`${at} is a number of minutes above 0`); };
  const lines = (v, at) => {
    if (v === undefined) return;
    if (!Array.isArray(v) || !v.length) throw new Error(`${at} is a list of lines`);
    v.forEach((l, i) => {
      if (isText(l)) return;
      if (!isText(l?.text)) throw new Error(`${at}[${i}] is a text or { text, when }`);
      condition(l.when, `${at}[${i}].when`);
    });
  };
  const named = (list, at, each) => {
    const seen = new Set();
    list.forEach((x, i) => {
      table(x, `${at}[${i}]`);
      text(x.id, `${at}[${i}].id`);
      if (seen.has(x.id)) throw new Error(`${at}: id "${x.id}" twice`);
      seen.add(x.id);
      each(x, `${at}[${i}]`);
    });
  };

  table(cfg, where);
  if (!ids.includes(cfg.activity)) throw new Error(`${where}.activity "${cfg.activity}" is not in behaviour pack activities`);
  if (cfg.hours !== undefined) condition({ hours: cfg.hours }, where);
  minutes(cfg.minutes, `${where}.minutes`);
  if (cfg.short !== undefined) {
    table(cfg.short, `${where}.short`);
    table(cfg.short.when, `${where}.short.when`);
    condition(cfg.short.when, `${where}.short.when`);
    minutes(cfg.short.minutes, `${where}.short.minutes`);
  }
  if (cfg.empty !== undefined && !(Number.isFinite(cfg.empty) && cfg.empty >= 0 && cfg.empty <= 1)) throw new Error(`${where}.empty is from 0 to 1`);
  lines(cfg.home, `${where}.home`);
  if (cfg.carry !== undefined) {
    table(cfg.carry, `${where}.carry`);
    for (const k of ['slot', 'clip', 'show']) text(cfg.carry[k], `${where}.carry.${k}`);
    if (cfg.carry.far !== undefined) text(cfg.carry.far, `${where}.carry.far`);
  }
  if (!Array.isArray(cfg.places) || !cfg.places.length) throw new Error(`${where}.places is a list of places`);
  named(cfg.places, `${where}.places`, (p, at) => {
    text(p.label, `${at}.label`);
    text(p.going, `${at}.going`);
    lines(p.leave, `${at}.leave`);
    lines(p.stories, `${at}.stories`);
    if (p.finds === undefined) return;
    if (!Array.isArray(p.finds)) throw new Error(`${at}.finds is a list`);
    named(p.finds, `${at}.finds`, (f, it) => {
      if (!SHAPES.includes(f.shape)) throw new Error(`${it}.shape "${f.shape}" is one of ${SHAPES.join(', ')}`);
      text(f.name, `${it}.name`);
      text(f.text, `${it}.text`);
      if (f.weight !== undefined && !isPositive(f.weight)) throw new Error(`${it}.weight is a number above 0`);
      condition(f.when, `${it}.when`);
      lines(f.back, `${it}.back`);
      lines(f.lines, `${it}.lines`);
    });
  });
}

/** Whether the character can be invited at this hour. ctx: as rules.holds() takes it. */
export const outingOpen = (config, ctx) => holds({ hours: config.hours }, ctx);

/** Whether this pack and room have what it takes to bring a thing home and set it on a shelf. */
export function canCarry(behavior, room) {
  const carry = behavior.outings?.carry, clips = behavior.motion?.clips;
  return Boolean(carry && room?.keepsakes && behavior.motion?.props?.[carry.slot] && clips?.[carry.clip] && clips?.[carry.show]
    && (carry.far === undefined || clips[carry.far]));
}

export const placeOf = (config, id) => config.places.find((p) => p.id === id) ?? null;

/** The find that a { place, find } of the record names, or null. */
export const findOf = (config, kept) => (kept ? placeOf(config, kept.place)?.finds?.find((f) => f.id === kept.find) ?? null : null);

/** One of the lines whose condition holds, or null. */
export function outingLine(list, ctx, random) {
  const ok = (list ?? []).filter((l) => typeof l === 'string' || holds(l.when, ctx));
  if (!ok.length) return null;
  const line = ok[Math.floor(random() * ok.length)];
  return typeof line === 'string' ? line : line.text;
}

function byWeight(list, random) {
  let r = random() * list.reduce((sum, x) => sum + (x.weight ?? 1), 0);
  return list.find((x) => (r -= x.weight ?? 1) < 0) ?? list[list.length - 1];
}

/**
 * The whole outcome of a walk, decided as it begins.
 * @param {object} config  behaviour pack "outings"
 * @param {{ place: string, now: number, ctx: object, random: () => number, carry: boolean }} how
 *   now: epoch ms; random: a source of the walk's own; carry: canCarry()
 * @returns {{ place: string, leftAt: number, backAt: number, find: string|null, story: string|null }}
 */
export function drawTrip(config, { place, now, ctx, random, carry }) {
  const to = placeOf(config, place);
  if (!to) throw new Error(`outings: there is no place "${place}"`);
  const minutes = config.short && holds(config.short.when, ctx) ? config.short.minutes : config.minutes;
  const fitting = carry ? (to.finds ?? []).filter((f) => holds(f.when, ctx)) : [];
  const find = fitting.length && random() >= (config.empty ?? 0) ? byWeight(fitting, random).id : null;
  return { place, leftAt: now, backAt: now + minutes * 60_000, find, story: find ? null : outingLine(to.stories, ctx, random) };
}

const isKept = (v) => v === null || isTable(v) && isText(v.place) && isText(v.find);
const isTrip = (v) => v === null || isTable(v) && isText(v.place) && Number.isFinite(v.leftAt) && Number.isFinite(v.backAt)
  && (v.find === null || isText(v.find)) && (v.story === null || isText(v.story));

/**
 * The day's record, { shelf: { place, find } | null, trip: drawTrip() | null }. "date" is the room's own
 * date: the record of one date says nothing on another.
 * @param {{ config: object, storage?: Storage|null, name?: string }} where
 *   storage: null to remember only while the page is open (?date=)
 */
export function makeOutingRecord({ config, storage = null, name = 'muse' }) {
  // what the storage did not take; it is newer than whatever the storage still has
  const held = new Map();
  const keyOf = (date) => `${name}:outing:${date}`;

  const stored = (key) => {
    if (held.has(key)) return held.get(key);
    try {
      const r = JSON.parse(storage.getItem(key));
      return isTable(r) && isKept(r.shelf) && isTrip(r.trip) ? r : null;
    } catch {
      return null;
    }
  };

  // the pack may have lost a place or a find since it was written down
  const read = (date) => {
    const { shelf = null, trip = null } = stored(keyOf(date)) ?? {};
    return {
      shelf: findOf(config, shelf) ? { ...shelf } : null,
      trip: trip && placeOf(config, trip.place) ? { ...trip, find: findOf(config, trip) ? trip.find : null } : null,
    };
  };

  const write = (date, record) => {
    const key = keyOf(date);
    try {
      storage.setItem(key, JSON.stringify(record));
      held.delete(key);
    } catch {
      held.set(key, record);
    }
  };

  /** Ends the walk as it was drawn: the find, if there is one, takes the shelf. Returns that walk, or null. */
  const comeBack = (date) => {
    const { shelf, trip } = read(date);
    if (!trip) return null;
    write(date, { shelf: trip.find ? { place: trip.place, find: trip.find } : shelf, trip: null });
    return trip;
  };

  return {
    comeBack,
    /** Writes down a walk that begins. false while one is already written. */
    depart(date, trip) {
      const record = read(date);
      if (record.trip) return false;
      write(date, { ...record, trip: { ...trip } });
      return true;
    },
    /** Gives the walk up: nothing of it is kept, and the shelf stays as it was. */
    cancel(date) {
      const record = read(date);
      if (!record.trip) return false;
      write(date, { ...record, trip: null });
      return true;
    },
    /**
     * Where things stand, for when the page opens, comes into view again, or leaves a preview.
     * "away": not back yet. "back": show it coming home, calling comeBack() as that begins.
     * "none": no walk; one that ended too long ago is put on the shelf here, without a word.
     * @returns {{ phase: 'none'|'away'|'back', trip: object|null, shelf: { place: string, find: string }|null }}
     */
    status({ date, now }) {
      const { trip, shelf } = read(date);
      if (trip && now < trip.backAt) return { phase: 'away', trip, shelf };
      if (trip && now <= trip.backAt + WELCOME_MS) return { phase: 'back', trip, shelf };
      if (trip) comeBack(date);
      return { phase: 'none', trip: null, shelf: read(date).shelf };
    },
  };
}
