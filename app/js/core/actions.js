// Context action definitions, room-aware resolution, and a bounded FIFO action queue.
// Nothing here names a character, room part, mood, or action string; the behaviour pack
// declares `interactions`, and the room's resolved `roles` decide which activities fit.
import { holds, checkCondition } from './rules.js';
import { outingOpen } from './outing.js';

const KINDS = new Set(['quick', 'pet', 'moodLine', 'autoPick', 'talkTarget', 'activity', 'mumble', 'wake', 'outing', 'bird']);

const waysOf = (behavior) => {
  const map = new Map();
  for (const a of behavior.activities ?? []) {
    const set = new Set((a.ways ?? []).map((w) => w.id));
    if (!set.size) set.add(a.id);
    map.set(a.id, set);
  }
  return map;
};

/** Validates behavior.interactions against the behaviour and room packs. Throws with the exact pack path on error. */
export function checkInteractions(behavior, room = null, where = `behaviour pack ${behavior.id}: interactions`) {
  const cfg = behavior.interactions;
  if (cfg == null) return;
  if (typeof cfg !== 'object' || Array.isArray(cfg)) throw new Error(`${where} must be an object`);
  const ids = (behavior.activities ?? []).map((a) => a.id);
  const needs = Object.keys(behavior.day?.needs ?? {});
  const moodExtra = {
    moodIds: Object.keys(behavior.moods?.moods ?? {}),
    buffIds: Object.keys(behavior.moods?.buffs ?? {}),
  };
  const clips = behavior.motion?.clips ?? {};
  const holdTracks = new Set(Object.keys(behavior.motion?.props ?? {}).map((p) => `${p}.hold`));
  const buffs = behavior.moods?.buffs ?? {};
  const ambientBuffs = new Set(Object.values(behavior.moods?.weatherBuffs ?? {}));
  const actWays = waysOf(behavior);
  const roomTargets = room?.targets ?? null;

  const checkItem = (item, at, expectedKind = null) => {
    if (!item || typeof item !== 'object' || Array.isArray(item)) throw new Error(`${at} must be an object`);
    if (typeof item.id !== 'string' || !item.id.trim()) throw new Error(`${at}.id must be a non-empty string`);
    if (typeof item.label !== 'string' || !item.label.trim()) throw new Error(`${at}.label must be a non-empty string`);
    if (!KINDS.has(item.kind)) throw new Error(`${at}.kind "${item.kind}" is not one of ${[...KINDS].join(', ')}`);
    if (expectedKind && item.kind !== expectedKind) throw new Error(`${at}.kind must be "${expectedKind}"`);
    if (item.when !== undefined) checkCondition(item.when, `${at}.when`, ids, needs, moodExtra);
    if (item.clip !== undefined) {
      const clip = clips[item.clip];
      if (!clip) throw new Error(`${at}.clip "${item.clip}" is not in motion.clips`);
      if (clip.loop || !clip.length) throw new Error(`${at}.clip "${item.clip}" is a loop; interaction clips need a length`);
      if (Object.keys(clip.tracks ?? {}).some((ch) => holdTracks.has(ch))) {
        throw new Error(`${at}.clip "${item.clip}" holds a prop and cannot be used as an interaction reaction clip`);
      }
    }
    if (item.buff !== undefined) {
      if (!buffs[item.buff]) throw new Error(`${at}.buff "${item.buff}" is not in moods.buffs`);
      if (ambientBuffs.has(item.buff)) throw new Error(`${at}.buff "${item.buff}" is an ambient buff from weatherBuffs`);
      if (buffs[item.buff].minutes === 0) throw new Error(`${at}.buff "${item.buff}" has minutes 0; interaction buffs must expire`);
    }
    if (item.lines !== undefined) {
      if (!Array.isArray(item.lines) || !item.lines.length) throw new Error(`${at}.lines must be a non-empty array`);
      item.lines.forEach((l, i) => {
        if (typeof l === 'string') return;
        if (!l || typeof l.text !== 'string') throw new Error(`${at}.lines[${i}] must be a string or { text, when? }`);
        if (l.when !== undefined) checkCondition(l.when, `${at}.lines[${i}].when`, ids, needs, moodExtra);
      });
    }
    if (item.kind === 'mumble' && !item.lines?.length) {
      throw new Error(`${at}.lines is required for kind "mumble"`);
    }
    if (item.kind === 'activity') {
      if (!actWays.has(item.activity)) throw new Error(`${at}.activity "${item.activity}" is not in behaviour pack activities`);
      if (!actWays.get(item.activity).has(item.way)) {
        throw new Error(`${at}.way "${item.way}" is not a way of activity "${item.activity}"`);
      }
      if (typeof item.minutes !== 'number' || !Number.isFinite(item.minutes) || item.minutes <= 0) {
        throw new Error(`${at}.minutes must be a positive number`);
      }
    }
    if (item.kind === 'wake') {
      if (!actWays.has('wakeUp')) throw new Error(`${at}: kind "wake" requires activity "wakeUp" in behaviour pack`);
      if (typeof item.minutes !== 'number' || !Number.isFinite(item.minutes) || item.minutes <= 0) {
        throw new Error(`${at}.minutes must be a positive number`);
      }
    }
  };

  const checkUniqueIds = (list, at) => {
    const seen = new Set();
    for (const item of list) {
      if (seen.has(item.id)) throw new Error(`${at}: duplicate interaction id "${item.id}"`);
      seen.add(item.id);
    }
  };

  if (cfg.character !== undefined) {
    if (!Array.isArray(cfg.character)) throw new Error(`${where}.character must be an array`);
    cfg.character.forEach((it, i) => checkItem(it, `${where}.character[${i}]`));
    checkUniqueIds(cfg.character, `${where}.character`);
  }
  if (cfg.targets !== undefined) {
    if (!cfg.targets || typeof cfg.targets !== 'object' || Array.isArray(cfg.targets)) {
      throw new Error(`${where}.targets must be an object`);
    }
    for (const [tid, list] of Object.entries(cfg.targets)) {
      if (tid !== '*' && roomTargets && !roomTargets[tid]) {
        throw new Error(`${where}.targets.${tid} is not a target of room pack ${room.id ?? ''}`);
      }
      if (!Array.isArray(list)) throw new Error(`${where}.targets.${tid} must be an array`);
      list.forEach((it, i) => checkItem(it, `${where}.targets.${tid}[${i}]`));
      checkUniqueIds(list, `${where}.targets.${tid}`);
    }
  }
  if (cfg.asleep !== undefined) {
    if (!cfg.asleep || typeof cfg.asleep !== 'object' || Array.isArray(cfg.asleep)) {
      throw new Error(`${where}.asleep must be an object`);
    }
    if (cfg.asleep.mumble !== undefined) checkItem(cfg.asleep.mumble, `${where}.asleep.mumble`, 'mumble');
    if (cfg.asleep.wake !== undefined) checkItem(cfg.asleep.wake, `${where}.asleep.wake`, 'wake');
  }
}

/**
 * Whether a walk can be asked for now. way: the way the walk's activity is done in this room; out: the
 * character is out already, or a walk is written down; preview: another time or date is on the screen.
 */
export const offersOuting = ({ config, ctx, way, out, preview, asleep = false }) =>
  Boolean(config && way?.away && !out && !preview && !asleep && outingOpen(config, ctx));

/**
 * Resolves available actions for a clicked hit given live context, sleep state, and room roles.
 * outing: offersOuting(); without it no item that asks for a walk is offered. bird: the same for calling one.
 * extra: actions of the hit alone, after its own and before those of all furniture.
 */
export function resolveActions({ config, hit, ctx, asleep = false, roles = null, outing = false, bird = false, extra = [] }) {
  if (!config || !hit) return [];
  if (asleep) {
    const out = [];
    if (config.asleep?.mumble) out.push(config.asleep.mumble);
    if (config.asleep?.wake) out.push(config.asleep.wake);
    return out.filter((it) => holds(it.when, ctx));
  }
  const raw = hit.kind === 'character'
    ? (config.character ?? [])
    : [...(config.targets?.[hit.id] ?? []), ...extra, ...(config.targets?.['*'] ?? [])];
  const seen = new Set();
  const out = [];
  for (const item of raw) {
    if (seen.has(item.id)) continue;
    if (!holds(item.when, ctx)) continue;
    if (item.kind === 'outing' && !outing) continue;
    if (item.kind === 'bird' && !bird) continue;
    if (item.kind === 'activity') {
      const fits = roles?.ways?.get(item.activity)?.some((w) => w.way === item.way);
      if (!fits) continue;
    }
    seen.add(item.id);
    out.push(item);
  }
  return out;
}

/** Picks all currently runnable activity actions across targets (for "autoPick" surprise). */
export function collectRunnableActivities({ config, ctx, roles }) {
  if (!config?.targets) return [];
  const out = [];
  const seen = new Set();
  for (const list of Object.values(config.targets)) {
    for (const item of list) {
      if (item.kind !== 'activity') continue;
      const key = `${item.activity}/${item.way}`;
      if (seen.has(key)) continue;
      if (!holds(item.when, ctx)) continue;
      const fits = roles?.ways?.get(item.activity)?.some((w) => w.way === item.way);
      if (!fits) continue;
      seen.add(key);
      out.push(item);
    }
  }
  return out;
}

/** Bounded FIFO queue for user-requested activity actions (no mutation leaks). */
export function makeActionQueue({ max = 3, onChange = () => {} } = {}) {
  let items = [];
  let seq = 0;

  const list = () => items.map((x) => ({ ...x }));
  const keyOf = (item) => `${item.kind}:${item.activity ?? ''}/${item.way ?? item.id ?? ''}/${item.place ?? ''}`;

  return {
    enqueue(item) {
      if (!item || items.length >= max) return false;
      const tail = items[items.length - 1];
      if (tail && keyOf(tail) === keyOf(item)) return false;
      const entry = { ...item, queueId: ++seq };
      items = [...items, entry];
      onChange(list());
      return { ...entry };
    },
    shift() {
      if (!items.length) return null;
      const [head, ...rest] = items;
      items = rest;
      onChange(list());
      return { ...head };
    },
    remove(queueId) {
      const next = items.filter((x) => x.queueId !== queueId);
      if (next.length === items.length) return false;
      items = next;
      onChange(list());
      return true;
    },
    clear() {
      if (!items.length) return;
      items = [];
      onChange([]);
    },
    list,
  };
}
