import { checkCondition } from './rules.js';
import { KINDS, SEASONS } from './weather.js';

// Every name one file uses from another must exist there (the table in ARCHITECTURE.md): a missing
// one would otherwise drop a frame, an accessory or a tint without a word.
/** places: the names of the room's seats and beds; decorates: whether the room's code shows decorations; hasPart(rx): whether a part of the room has such a name. */
export function checkContracts({ instance: I, character: CP, room: RP, behavior: BP, roles, needs, places, decorates, hasPart }) {
  const ids = BP.activities.map((a) => a.id);
  const moodExtra = { moodIds: Object.keys(BP.moods?.moods ?? {}), buffIds: Object.keys(BP.moods?.buffs ?? {}) };
  if (new Set(ids).size !== ids.length) throw new Error(`behaviour pack ${BP.id}: activities: an id twice`);
  const lineList = (v, at) => {
    const list = [v].flat();
    if (!list.length || list.some((l) => typeof l !== 'string' && typeof l?.text !== 'string')) throw new Error(`${at} is a line or a list of lines`);
    list.forEach((l, i) => { if (typeof l !== 'string') checkCondition(l.when, `${at}[${i}]`, ids, needs, moodExtra); });
  };
  for (const a of [...roles.ways.values()].flat()) {
    const at = `behaviour pack ${BP.id}: activity "${a.id}" (${a.way} at ${a.place})`;
    if (!CP.poses[a.pose]) throw new Error(`${at}: pose "${a.pose}" is not in the character pack`);
    const kind = CP.poses[a.pose].kind;
    if (!['seat', 'lie', 'stand'].includes(kind)) throw new Error(`character pack ${CP.id}: poses.${a.pose}.kind is "seat", "lie" or "stand"`);
    if (kind === 'stand' ? !RP.walk?.stand?.[a.place] : !places.includes(a.place)) throw new Error(`${at}: place "${a.place}" is not in the room pack's ${kind === 'stand' ? 'walk.stand' : 'places'}`);
    if (a.away && kind !== 'stand') throw new Error(`${at}: away is a pose of kind "stand" (out at that place)`);
    for (const s of a.roomState ?? []) if (!RP.states[s]) throw new Error(`${at}: room state "${s}" is not in the room pack`);
    lineList(a.label, `${at}.label`);
    if (typeof a.soon !== 'string' || !a.soon) throw new Error(`${at}.soon is the text of the "next" line`);
    if (a.endLabel !== undefined && typeof a.endLabel !== 'string') throw new Error(`${at}.endLabel is a text`);
    if (a.close !== undefined) [a.close].flat().forEach((c, i) => {
      if (!Number.isFinite(c?.azimuthDeg) || !Number.isFinite(c?.elevationDeg)) throw new Error(`${at}.close[${i}] needs azimuthDeg and elevationDeg`);
      checkCondition(c.when, `${at}.close[${i}]`, ids, needs, moodExtra);
    });
    a.prefer.forEach((p, i) => {
      checkCondition(p.when, `${at}.prefer[${i}].when`, ids, needs, moodExtra);
      for (const k of ['portrait', 'activities', 'mood', 'buffs']) if (p.when?.[k] !== undefined) throw new Error(`${at}.prefer[${i}].when: "${k}" would make the plan differ by screen, live state, or by itself`);
    });
    if (a.arrive) lineList(a.arrive.lines, `${at}.arrive.lines`);
    if (a.tap) {
      lineList(a.tap.lines, `${at}.tap.lines`);
      for (const k of ['clip', 'pet']) for (const c of [a.tap[k] ?? []].flat()) if (!BP.motion.clips[c]) throw new Error(`${at}.tap.${k} "${c}" is not a clip of the behaviour pack`);
      for (const c of [a.tap.pet ?? []].flat()) if (BP.motion.clips[c].loop) throw new Error(`${at}.tap.pet "${c}" is a loop; an answer needs a length`);
    }
    for (const k of Object.keys(a.effects)) if (!needs.includes(k)) throw new Error(`${at}.effects.${k} is not a need of day.needs`);
  }
  for (const [name, cond] of Object.entries(CP.accessories ?? {})) {
    checkCondition(cond, `character pack ${CP.id}: accessories.${name}`, ids, needs, moodExtra);
  }
  const weatherWanted = Object.values(BP.day.choices).some((c) => c.weather);
  if (weatherWanted && !I.climate) throw new Error(`behaviour pack ${BP.id}: day.choices use "weather"; the instance has no climate`);
  if (I.climate) {
    for (const k of KINDS) {
      const w = I.ui.weather?.[k];
      if (typeof w?.icon !== 'string' || typeof w?.text !== 'string') throw new Error(`instance: ui.weather.${k} is { icon, text }`);
    }
    for (const s of SEASONS) if (typeof I.ui.seasons?.[s] !== 'string') throw new Error(`instance: ui.seasons.${s} is a text`);
  }
  for (const [name, d] of Object.entries(RP.decorations ?? {})) {
    checkCondition(d.when, `room pack ${RP.id}: decorations.${name}.when`, ids, needs, moodExtra);
    for (const k of ['activities', 'needs', 'portrait', 'hours', 'mood', 'buffs']) if (d.when?.[k] !== undefined) throw new Error(`room pack ${RP.id}: decorations.${name}.when: "${k}" (decorations go by the date, the season and the weather)`);
  }
  if (RP.decorations && !decorates) throw new Error(`room pack ${RP.id}: decorations need the pack's code to show them (setSky)`);
  for (const h of I.framing.homes) {
    checkCondition(h.when, `instance: framing.homes "${h.name}".when`, ids, needs, moodExtra);
    if (!RP.framing.boxes[h.box]) throw new Error(`instance: framing.homes "${h.name}" box "${h.box}" is not in the room pack`);
  }
  for (const [id, re] of Object.entries(RP.targets ?? {})) {
    const rx = new RegExp(re);
    if (!hasPart(rx)) throw new Error(`room pack ${RP.id}: targets.${id} matches no part of the room GLB`);
  }
  if (!RP.walk?.hub) throw new Error(`room pack ${RP.id}: walk.hub is needed to walk`);
  for (const [id, hour] of Object.entries(I.ui.tabs ?? {})) {
    if (hour !== null && (!Number.isInteger(hour) || hour < 0 || hour > 23)) throw new Error(`instance: ui.tabs.${id} is not a whole hour 0-23`);
  }
}
