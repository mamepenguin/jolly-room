// Live mood and expiring moodlets ("buffs") without resource penalties.
// The behaviour pack declares moods, buffs, and ambient/event triggers; nothing here
// knows a specific mood, buff, or character name.

/** Validates behavior.moods when present. Throws with the exact pack path on error. */
export function checkMoodConfig(config, where = 'behaviour pack: moods') {
  if (config == null) return;
  if (typeof config !== 'object' || Array.isArray(config)) {
    throw new Error(`${where} must be an object`);
  }
  const { moods, buffs = {}, weatherBuffs = {}, activityBuffs = {}, eventBuffs = {}, default: def } = config;
  if (!moods || typeof moods !== 'object' || Array.isArray(moods) || !Object.keys(moods).length) {
    throw new Error(`${where}.moods must be a non-empty object`);
  }
  if (!def || !moods[def]) {
    throw new Error(`${where}.default "${def}" is not in moods`);
  }
  for (const [id, m] of Object.entries(moods)) {
    if (!m || typeof m.label !== 'string' || !m.label.trim()) throw new Error(`${where}.moods.${id}.label must be a string`);
    if (typeof m.icon !== 'string' || !m.icon.trim()) throw new Error(`${where}.moods.${id}.icon must be a string`);
    for (const k of ['blinkScale', 'swayScale']) {
      if (m[k] !== undefined && (!(typeof m[k] === 'number') || !Number.isFinite(m[k]) || m[k] <= 0)) {
        throw new Error(`${where}.moods.${id}.${k} must be a positive number`);
      }
    }
    if (m.expr !== undefined && (typeof m.expr !== 'object' || Array.isArray(m.expr))) {
      throw new Error(`${where}.moods.${id}.expr must be an object`);
    }
  }
  for (const [id, b] of Object.entries(buffs)) {
    if (!b || typeof b.label !== 'string' || !b.label.trim()) throw new Error(`${where}.buffs.${id}.label must be a string`);
    if (!moods[b.mood]) throw new Error(`${where}.buffs.${id}.mood "${b.mood}" is not in moods`);
    if (typeof b.weight !== 'number' || !Number.isFinite(b.weight) || b.weight <= 0) {
      throw new Error(`${where}.buffs.${id}.weight must be a positive number`);
    }
    if (typeof b.minutes !== 'number' || !Number.isFinite(b.minutes) || b.minutes < 0) {
      throw new Error(`${where}.buffs.${id}.minutes must be a number >= 0`);
    }
  }
  for (const [mapName, map] of [['weatherBuffs', weatherBuffs], ['activityBuffs', activityBuffs], ['eventBuffs', eventBuffs]]) {
    for (const [k, buffId] of Object.entries(map)) {
      if (!buffs[buffId]) throw new Error(`${where}.${mapName}.${k} names unknown buff "${buffId}"`);
    }
  }
  const ambientIds = new Set(Object.values(weatherBuffs));
  for (const [mapName, map] of [['activityBuffs', activityBuffs], ['eventBuffs', eventBuffs]]) {
    for (const [k, buffId] of Object.entries(map)) {
      if (ambientIds.has(buffId)) throw new Error(`${where}.${mapName}.${k} reuses ambient buff "${buffId}" from weatherBuffs`);
      if (buffs[buffId].minutes === 0) throw new Error(`${where}.${mapName}.${k} uses buff "${buffId}" with minutes 0; event/activity buffs must expire`);
    }
  }
}

/** Creates a live mood system driven by ambient conditions and events. */
export function makeMoodSystem(config, { nowMs = () => Date.now(), onChange = () => {} } = {}) {
  if (!config) {
    return {
      enabled: false,
      current: () => null,
      activeBuffIds: () => [],
      syncAmbient: () => false,
      recordActivity: () => false,
      event: () => false,
      addBuff: () => false,
      tick: () => false,
      clear: () => {},
    };
  }
  checkMoodConfig(config);
  const moods = config.moods;
  const buffDefs = config.buffs ?? {};
  const weatherBuffs = config.weatherBuffs ?? {};
  const activityBuffs = config.activityBuffs ?? {};
  const eventBuffs = config.eventBuffs ?? {};
  const ambientIds = new Set(Object.values(weatherBuffs));
  const defaultId = config.default;

  /** @type {Array<{ id: string, source: 'ambient' | 'event', addedAt: number, expiresAt: number | null }>} */
  let active = [];
  let seq = 0;
  let lastAmbientKey = '';
  let lastActivityKey = '';

  const prune = (now) => {
    const next = active.filter((b) => b.expiresAt === null || b.expiresAt > now);
    const changed = next.length !== active.length;
    active = next;
    return changed;
  };

  const upsert = (buffId, source, minutesOverride = null) => {
    const def = buffDefs[buffId];
    if (!def) return false;
    if (source === 'event' && ambientIds.has(buffId)) return false;
    const now = nowMs();
    const minutes = minutesOverride ?? def.minutes;
    const expiresAt = minutes > 0 ? now + minutes * 60 * 1000 : null;
    const entry = { id: buffId, source, addedAt: ++seq, expiresAt };
    active = [...active.filter((b) => b.id !== buffId), entry];
    onChange(current());
    return true;
  };

  const current = () => {
    const now = nowMs();
    const live = active.filter((b) => b.expiresAt === null || b.expiresAt > now);
    const totals = new Map();
    const latestSeq = new Map();
    for (const entry of live) {
      const def = buffDefs[entry.id];
      if (!def) continue;
      totals.set(def.mood, (totals.get(def.mood) ?? 0) + def.weight);
      latestSeq.set(def.mood, Math.max(latestSeq.get(def.mood) ?? 0, entry.addedAt));
    }
    let bestId = defaultId;
    let bestWeight = 0;
    let bestSeq = -1;
    for (const [moodId, total] of totals.entries()) {
      const s = latestSeq.get(moodId) ?? 0;
      if (total > bestWeight || (total === bestWeight && s > bestSeq)) {
        bestId = moodId;
        bestWeight = total;
        bestSeq = s;
      }
    }
    const spec = moods[bestId];
    const buffs = live
      .slice()
      .sort((a, b) => b.addedAt - a.addedAt)
      .map((entry) => {
        const def = buffDefs[entry.id];
        const remainingMin = entry.expiresAt === null ? null : Math.max(1, Math.ceil((entry.expiresAt - now) / 60000));
        return {
          id: entry.id,
          label: def.label,
          mood: def.mood,
          weight: def.weight,
          reason: def.reason ?? '',
          source: entry.source,
          remainingMin,
        };
      });
    return {
      id: bestId,
      label: spec.label,
      icon: spec.icon,
      weight: bestWeight,
      blinkScale: spec.blinkScale ?? 1,
      swayScale: spec.swayScale ?? 1,
      expr: spec.expr ?? null,
      buffs,
    };
  };

  return {
    enabled: true,
    current,
    activeBuffIds: () => current().buffs.map((b) => b.id),
    /** Replaces ambient buffs based on weather, sleep state, and optional ambient keys. */
    syncAmbient({ weather = null, asleep = false } = {}) {
      const wanted = [];
      if (asleep && weatherBuffs.asleep) wanted.push(weatherBuffs.asleep);
      else if (weather && weatherBuffs[weather]) wanted.push(weatherBuffs[weather]);
      const key = wanted.join('|');
      if (key === lastAmbientKey) return false;
      lastAmbientKey = key;
      active = active.filter((b) => b.source !== 'ambient' && !ambientIds.has(b.id));
      for (const id of wanted) {
        active = [...active, { id, source: 'ambient', addedAt: ++seq, expiresAt: null }];
      }
      onChange(current());
      return true;
    },
    /** Grants an activity-linked moodlet when entering a new activity/way. */
    recordActivity(activityId, way = null) {
      const key = `${activityId ?? ''}/${way ?? ''}`;
      if (!activityId || key === lastActivityKey) return false;
      lastActivityKey = key;
      const buffId = activityBuffs[key] ?? activityBuffs[activityId];
      if (!buffId) return false;
      return upsert(buffId, 'event');
    },
    event(eventName) {
      const buffId = eventBuffs[eventName];
      if (!buffId) return false;
      return upsert(buffId, 'event');
    },
    addBuff(buffId, minutesOverride = null) {
      return upsert(buffId, 'event', minutesOverride);
    },
    tick() {
      const changed = prune(nowMs());
      if (changed) onChange(current());
      return changed;
    },
    clear() {
      active = [];
      lastAmbientKey = '';
      lastActivityKey = '';
      onChange(current());
    },
  };
}
