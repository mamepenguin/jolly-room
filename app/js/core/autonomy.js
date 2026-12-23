// Autonomous micro-choice selector and daily event log.
// Breaks out of strict 20-minute schedule blocks while respecting protected activities (sleep/meals),
// active user queues, and preview mode. Nothing here names a character, activity, or mood.
import { holds, checkCondition } from './rules.js';
import { KINDS } from './weather.js';

const waysOf = (behavior) => {
  const map = new Map();
  for (const a of behavior.activities ?? []) {
    const set = new Set((a.ways ?? []).map((w) => w.id));
    if (!set.size) set.add(a.id);
    map.set(a.id, set);
  }
  return map;
};

/** Validates behavior.autonomy when present. Throws with the exact pack path on error. */
export function checkAutonomy(behavior, where = `behaviour pack ${behavior.id}: autonomy`) {
  const cfg = behavior.autonomy;
  if (cfg == null) return;
  if (typeof cfg !== 'object' || Array.isArray(cfg)) throw new Error(`${where} must be an object`);
  const ids = (behavior.activities ?? []).map((a) => a.id);
  const needs = Object.keys(behavior.day?.needs ?? {});
  const moodIds = Object.keys(behavior.moods?.moods ?? {});
  const buffIds = Object.keys(behavior.moods?.buffs ?? {});
  const moodExtra = { moodIds, buffIds };
  const actWays = waysOf(behavior);

  if (!Array.isArray(cfg.intervalMin) || cfg.intervalMin.length !== 2 ||
      !cfg.intervalMin.every((n) => typeof n === 'number' && Number.isFinite(n) && n > 0) ||
      cfg.intervalMin[0] > cfg.intervalMin[1]) {
    throw new Error(`${where}.intervalMin must be [min, max] positive numbers with min <= max`);
  }
  if (cfg.protected !== undefined) {
    if (!Array.isArray(cfg.protected)) throw new Error(`${where}.protected must be an array of activity ids`);
    for (const id of cfg.protected) {
      if (!ids.includes(id)) throw new Error(`${where}.protected names unknown activity "${id}"`);
    }
  }
  if (cfg.repeatFactor !== undefined && (typeof cfg.repeatFactor !== 'number' || !Number.isFinite(cfg.repeatFactor) || cfg.repeatFactor < 0 || cfg.repeatFactor > 1)) {
    throw new Error(`${where}.repeatFactor must be a number between 0 and 1`);
  }
  if (!Array.isArray(cfg.choices) || !cfg.choices.length) {
    throw new Error(`${where}.choices must be a non-empty array`);
  }
  cfg.choices.forEach((c, i) => {
    const at = `${where}.choices[${i}]`;
    if (!c || typeof c !== 'object' || Array.isArray(c)) throw new Error(`${at} must be an object`);
    if (!actWays.has(c.activity)) throw new Error(`${at}.activity "${c.activity}" is not in behaviour pack activities`);
    if (!actWays.get(c.activity).has(c.way)) throw new Error(`${at}.way "${c.way}" is not a way of activity "${c.activity}"`);
    if (typeof c.weight !== 'number' || !Number.isFinite(c.weight) || c.weight <= 0) throw new Error(`${at}.weight must be a positive number`);
    if (c.when !== undefined) checkCondition(c.when, `${at}.when`, ids, needs, moodExtra);
    if (c.moodBoost !== undefined) {
      if (!c.moodBoost || typeof c.moodBoost !== 'object' || Array.isArray(c.moodBoost)) throw new Error(`${at}.moodBoost must be an object`);
      for (const [m, f] of Object.entries(c.moodBoost)) {
        if (!moodIds.includes(m)) throw new Error(`${at}.moodBoost.${m} is not in moods.moods`);
        if (typeof f !== 'number' || !Number.isFinite(f) || f <= 0) throw new Error(`${at}.moodBoost.${m} must be a positive number`);
      }
    }
    if (c.weatherBoost !== undefined) {
      if (!c.weatherBoost || typeof c.weatherBoost !== 'object' || Array.isArray(c.weatherBoost)) throw new Error(`${at}.weatherBoost must be an object`);
      for (const [w, f] of Object.entries(c.weatherBoost)) {
        if (!KINDS.includes(w)) throw new Error(`${at}.weatherBoost.${w} is not one of ${KINDS.join(', ')}`);
        if (typeof f !== 'number' || !Number.isFinite(f) || f <= 0) throw new Error(`${at}.weatherBoost.${w} must be a positive number`);
      }
    }
  });
}

/** Creates an autonomous micro-choice picker driven by mood, weather, and recent history. */
export function makeAutonomy({ config, roles, random = Math.random, nowMs = () => Date.now() } = {}) {
  if (!config) {
    return {
      enabled: false,
      shouldPick: () => false,
      pick: () => null,
      candidates: () => [],
      scheduleNext: () => 0,
      forceDue: () => {},
    };
  }
  const [minM, maxM] = config.intervalMin;
  const protectedIds = new Set(config.protected ?? []);
  const repeatFactor = config.repeatFactor ?? 0.2;
  const drawMinutes = () => minM + (maxM - minM) * random();
  let nextPickAt = nowMs() + drawMinutes() * 60 * 1000;

  const scheduleNext = () => {
    const mins = drawMinutes();
    nextPickAt = nowMs() + mins * 60 * 1000;
    return mins;
  };

  const candidates = (ctx) => {
    const out = [];
    for (const c of config.choices) {
      if (!holds(c.when, ctx)) continue;
      const act = roles?.ways?.get(c.activity)?.find((w) => w.way === c.way);
      if (!act) continue;
      out.push({ choice: c, act });
    }
    return out;
  };

  return {
    enabled: true,
    scheduleNext,
    forceDue() { nextPickAt = nowMs(); },
    shouldPick({ nowActId, isMust = false, hasUserAction = false, isPreview = false } = {}) {
      if (isPreview || hasUserAction || isMust) return false;
      if (protectedIds.has(nowActId)) return false;
      return nowMs() >= nextPickAt;
    },
    candidates,
    pick({ ctx, lastKey = null } = {}) {
      const list = candidates(ctx);
      if (!list.length) return null;
      const weights = list.map(({ choice }) => {
        const key = `${choice.activity}/${choice.way}`;
        const moodMul = choice.moodBoost?.[ctx?.mood] ?? 1;
        const weatherMul = choice.weatherBoost?.[ctx?.weather] ?? 1;
        const repMul = lastKey && key === lastKey ? repeatFactor : 1;
        return choice.weight * moodMul * weatherMul * repMul;
      });
      const total = weights.reduce((a, b) => a + b, 0);
      if (!(total > 0)) return null;
      let r = random() * total;
      let chosen = list[list.length - 1];
      for (let i = 0; i < list.length; i++) {
        r -= weights[i];
        if (r <= 0) { chosen = list[i]; break; }
      }
      const minutes = scheduleNext();
      return { ...chosen.choice, act: chosen.act, minutes };
    },
  };
}

/** Daily event log (newest first) with optional same-day localStorage persistence. */
export function makeEventLog({ max = 30, storage = null, dateKey = () => '', namespace = 'muse' } = {}) {
  let loadedKey = null;
  let entries = [];

  const storageKey = () => `${namespace}:events:${dateKey()}`;

  const ensureLoaded = () => {
    const dk = dateKey();
    if (loadedKey === dk) return;
    loadedKey = dk;
    entries = [];
    if (!storage || !dk) return;
    try {
      const raw = storage.getItem(storageKey());
      const parsed = raw ? JSON.parse(raw) : [];
      if (Array.isArray(parsed)) entries = parsed.slice(0, max);
    } catch {
      entries = [];
    }
  };

  const persist = () => {
    const dk = dateKey();
    if (!storage || !dk) return;
    try {
      storage.setItem(storageKey(), JSON.stringify(entries));
    } catch {
      // Ignore quota/privacy mode failures; keep in-memory log working.
    }
  };

  return {
    record({ time, label, moodLabel = null, source = 'auto' }) {
      ensureLoaded();
      if (!label) return null;
      const entry = { time: String(time ?? ''), label: String(label), moodLabel, source };
      entries = [entry, ...entries].slice(0, max);
      persist();
      return { ...entry };
    },
    list() {
      ensureLoaded();
      return entries.map((e) => ({ ...e }));
    },
    clear() {
      loadedKey = dateKey();
      entries = [];
      persist();
    },
  };
}
