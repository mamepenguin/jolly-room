// The kit's own days ("preset": true in pack.json) are renewed with the kit, while the characters and rooms they are used with are not. What a
// preset says of a place, a pose, a joint or an activity that is not there is left out here; the same slip in a pack of one's own still stops the page.
import { sampleTrack } from './animator.js';
import { channelsOf } from './channels.js';
import { holdsOf, resolveRoles } from './roles.js';

const STIFF = 0.6;   // of what the back and the head turn, a body without either turns as a whole

/** What a clip that bends the trunk does on one that does not: "body.*" channels, but for those that are `own`. */
function upright(tracks, own) {
  const out = {}, has = (part) => Object.keys(tracks).some((ch) => part.test(ch));
  // the arms go with the back and not with the head: a hand on a table would sink into it with every nod
  const zones = has(/^(arm|elbow)/) && has(/^spine\./) ? ['spine'] : ['spine', 'head'];
  for (const axis of ['pitch', 'roll', 'yaw'].filter((a) => !own(`body.${a}`))) {
    const bent = zones.map((zone) => tracks[`${zone}.${axis}`]).filter((t) => t !== undefined);
    if (!bent.length) continue;
    const parts = [[tracks[`body.${axis}`] ?? 0, 1], ...bent.map((t) => [t, STIFF])], waving = parts.filter(([t]) => t.waves);
    const still = parts.filter(([t]) => !t.waves), times = [...new Set(still.flatMap(([t]) => (Array.isArray(t) ? t.map(([at]) => at) : [])))].sort((a, b) => a - b);
    const sum = (at) => +still.reduce((all, [t, k]) => all + k * sampleTrack(t, at), 0).toFixed(3);
    out[`body.${axis}`] = waving.length
      ? { base: sum(0) + waving.reduce((all, [t, k]) => all + k * (t.base ?? 0), 0), waves: waving.flatMap(([t, k]) => t.waves.map(([amp, ...rest]) => [amp * k, ...rest])) }
      : times.length ? times.map((at) => [at, sum(at)]) : sum(0);
  }
  return out;
}

/**
 * @param {{ behavior: object, character: object, room: object }} packs  behavior.preset: the preset under it, or itself, laid out; behavior.written: see presetUnder (overlay.js)
 * @returns {{ behavior: object, left: string[] }}  left: what was left out, by where it stands in the pack
 */
export function fitPreset({ behavior, character: C, room: R }) {
  const { preset: P, written = {}, ...plain } = behavior;
  if (!P) return { behavior: plain, left: [] };
  const B = structuredClone(plain), M = B.motion, left = [];
  const said = new Set();
  (function all(v) { if (v && typeof v === 'object') { said.add(JSON.stringify(v)); Object.values(v).forEach(all); } }(P));
  const theirs = (v) => said.has(JSON.stringify(v));

  /** Takes out of a list of names those of the preset's that are not there. */
  const names = (table, key, below, ok, at) => {
    const list = table?.[key];
    if (!Array.isArray(list)) return;
    const gone = list.filter((n) => typeof n === 'string' && !ok(n) && below?.includes?.(n));
    if (!gone.length) return;
    table[key] = list.filter((n) => !gone.includes(n));
    left.push(...gone.map((n) => `${at}.${key}: ${n}`));
  };
  const entries = (table, key, ok, at, name) => {
    const list = table?.[key];
    if (!Array.isArray(list)) return;
    table[key] = list.filter((x) => { const keep = ok(x) || !theirs(x); if (!keep) left.push(`${at}.${key}: ${name(x)}`); return keep; });
  };
  const keys = (table, below, ok, at) => {
    for (const k of Object.keys(table ?? {})) if (!ok(k) && below && k in below) { delete table[k]; left.push(`${at}.${k}`); }
  };

  const channels = new Set(channelsOf(C.rig));
  for (const [n, s] of Object.entries(M.props ?? {})) if (s.single && s.hand !== 'both' && theirs(s.single)) { delete s.single; left.push(`motion.props.${n}.single`); }
  const offers = (prop, what) => (what === 'single' ? prop?.single : what === 'steady' ? prop?.hand === 'both' : prop);
  for (const [n, c] of Object.entries(M.clips)) {
    const was = P.motion.clips[n], other = (ch) => JSON.stringify(c.tracks[ch]) !== JSON.stringify(was?.tracks[ch]);
    const own = (ch) => written[n]?.includes(ch) || other(ch);
    if (c.unbent) {
      // arms of one's own were measured to where the face is on a trunk that stays upright
      const toldUpright = was && Object.keys(c.unbent).some((ch) => /^(arm|elbow)/.test(ch) && other(ch));
      if (toldUpright) for (const ch of Object.keys(c.tracks)) if (/^(spine|head)\./.test(ch) && !own(ch)) delete c.tracks[ch];
      if (toldUpright || !C.rig.bends) for (const [ch, keys] of Object.entries(c.unbent)) if (!(ch in c.tracks) || !own(ch)) c.tracks[ch] = keys;
    } else if (!C.rig.bends && was && !c.stow && !M.going?.pick?.some(([g]) => g === n)) {
      // one with "stow" only takes back the lean of a pose, which this body has not; on the way the walk has the body
      Object.assign(c.tracks, upright(c.tracks, own));
    }
    for (const k of ['tracks', 'alive']) keys(c[k], P.motion.clips[n]?.[k], (ch) => channels.has(ch) || offers(M.props?.[ch.split('.')[0]], ch.split('.')[1]), `motion.clips.${n}.${k}`);
  }

  const under = (id, way) => { const a = P.activities.find((x) => x.id === id); return way === undefined ? a : a?.ways?.find((w) => w.id === way); };
  const posed = (w) => C.poses[w.pose] && (w.uses ?? []).every((s) => M.props?.[s]);
  entries(B, 'activities', (a) => a.ways || posed(a), 'activities', (a) => a.id);
  for (const a of B.activities) {
    entries(a, 'ways', posed, `activities.${a.id}`, (w) => w.id);
    for (const w of [undefined, ...(a.ways ?? [])]) names(w ?? a, 'roomState', under(a.id, w?.id)?.roomState, (s) => R.states?.[s], `activities.${a.id}${w ? `.${w.id}` : ''}`);
  }
  B.activities = B.activities.filter((a) => !a.ways || a.ways.length || !under(a.id));

  keys(B.reactions?.targets, P.reactions?.targets, (t) => t === '*' || R.stage || R.targets?.[t], 'reactions.targets');
  keys(B.interactions?.targets, P.interactions?.targets, (t) => t === '*' || R.stage || R.targets?.[t], 'interactions.targets');
  const offered = (E) => Object.values(R.roles?.places ?? {}).some((p) => E.at?.every((w) => p[C.poses[E.pose]?.kind]?.includes(w)));
  const carried = ({ carry, stow }) => !carry || (stow ? M.clips[stow] && M.props?.[carry]?.single : M.props?.[carry] && M.props[carry].hand !== 'both');
  for (const [n, E] of Object.entries(M.errands ?? {})) if (!(offered(E) && carried(E)) && theirs(E)) { delete M.errands[n]; left.push(`motion.errands.${n}`); }
  const errand = (n) => M.errands?.[n] || !P.motion.errands?.[n];
  if (B.memories?.visit && !errand(B.memories.visit.errand)) { delete B.memories.visit; left.push('memories.visit'); }
  const moves = [[M.random, 'motion.random'], ...Object.entries(M.activities).map(([id, m]) => [m?.actions, `motion.activities.${id}.actions`]),
    ...B.activities.flatMap((a) => (a.ways ?? []).map((w) => [w.motion?.actions, `activities.${a.id}.${w.id}.motion.actions`]))];
  for (const [table, at] of moves) entries(table, 'pick', ([n]) => errand(n), at, ([n]) => n);
  const lingers = [...Object.entries(M.activities).map(([id, m]) => [m?.linger, `motion.activities.${id}.linger`]), ...B.activities.flatMap((a) => (a.ways ?? []).map((w) => [w.motion?.linger, `activities.${a.id}.${w.id}.motion.linger`]))];
  for (const [list, at] of lingers) for (const e of Array.isArray(list) ? list : []) entries(e, 'pick', ([n]) => errand(n), `${at}.${e.clip}`, ([n]) => n);

  // a thing that is picked up to be held for a while is not picked up for a moment besides; the preset came to hold it later
  const holds = holdsOf(M), arms = (e) => (holds[e.clip] ?? []).every((s) => (M.props[s].hand === 'both' ? ['R', 'L'] : [M.props[s].hand]).every((h) => C.reach?.arms?.[h]));
  const held = (m, base, at) => {
    entries(m, 'linger', arms, at, (e) => e.clip);
    const all = { ...base, ...m }, clash = Array.isArray(all.linger) ? (all.actions?.pick ?? []).filter(([n]) => all.linger.some((e) => e.clip === n && theirs(e))) : [];
    if (!clash.length) return;
    const pick = all.actions.pick.filter((p) => !clash.includes(p));
    m.actions = pick.length ? { ...all.actions, pick } : undefined;
    left.push(...clash.map(([n]) => `${at}.actions.pick: ${n}`));
  };
  for (const [id, m] of Object.entries(M.activities)) if (m) held(m, {}, `motion.activities.${id}`);
  for (const a of B.activities) for (const w of a.ways ?? []) if (w.motion) held(w.motion, M.activities[a.id], `activities.${a.id}.${w.id}.motion`);

  const listed = new Map(B.activities.map((a) => [a.id, (a.ways ?? [a]).map((w) => w.id)])), known = (id) => listed.has(id);
  const does = (x) => !x.activity || (known(x.activity) && (x.way === undefined || listed.get(x.activity).includes(x.way)));
  // the preset's walk goes with the activity it is made of; one written in a pack of one's own stays, and stops the page
  const walk = B.outings?.activity ?? P.outings?.activity;
  if (walk && !known(walk) && (!B.outings || theirs(B.outings))) {
    if (B.outings) { delete B.outings; left.push('outings'); }
    const stays = (x) => x.kind !== 'outing';
    entries(B.interactions, 'character', stays, 'interactions', (x) => x.id);
    for (const t of Object.keys(B.interactions?.targets ?? {})) entries(B.interactions.targets, t, stays, 'interactions.targets', (x) => x.id);
  }

  const door = B.parcels?.activity, goesOut = (id) => B.activities.some((a) => a.id === id && [a, ...(a.ways ?? [])].some((w) => w.away));
  if (door && !goesOut(door) && theirs(B.parcels)) { delete B.parcels; left.push('parcels'); }

  keys(M.activities, P.motion.activities, known, 'motion.activities');
  names(M.random, 'skip', P.motion.random.skip, known, 'motion.random');
  for (const k of ['arrive', 'leave']) keys(B.reactions?.[k], P.reactions?.[k], known, `reactions.${k}`);
  for (const k of ['talk', 'visit']) names(B.memories?.[k], 'activities', P.memories?.[k]?.activities, known, `memories.${k}`);
  names(B.memories?.tap, 'skip', P.memories?.tap?.skip, known, 'memories.tap');
  names(B.autonomy, 'protected', P.autonomy?.protected, known, 'autonomy');
  entries(B.autonomy, 'choices', does, 'autonomy', (c) => `${c.activity}/${c.way}`);
  entries(B.interactions, 'character', does, 'interactions', (x) => x.id);
  for (const t of Object.keys(B.interactions?.targets ?? {})) entries(B.interactions.targets, t, does, 'interactions.targets', (x) => x.id);
  (function conditions(v, at) {
    if (!v || typeof v !== 'object') return;
    // a condition that names no activity any more never holds
    if (!Array.isArray(v) && at !== 'memories.talk' && at !== 'memories.visit' && theirs(v)) names(v, 'activities', v.activities, known, at);
    for (const [k, x] of Object.entries(v)) conditions(x, at ? `${at}.${k}` : k);
  }({ ...B, activities: { ...B.activities }, motion: { ...M, activities: { ...M.activities } } }, ''));

  // what the room has no place for is not planned (roles.js); a preset that wants it done before something else wants it no more
  keys(B.day?.choices, P.day?.choices, known, 'day.choices');
  let can = known;
  try { const { ways } = resolveRoles({ behavior: { ...B, day: { ...B.day, must: [], choices: {} }, motion: { ...M, errands: {} } }, room: R, character: C }); can = (id) => ways.has(id); } catch { /* the page's own check names it */ }
  for (const [id, c] of Object.entries(B.day?.choices ?? {})) for (const k of ['after', 'requires']) {
    names(c, k, P.day?.choices?.[id]?.[k], can, `day.choices.${id}`);
    if (c[k]?.length === 0) delete c[k];
  }
  // each day starts in the activity that must hold at midnight: without a place for it there is no day
  const midnight = ({ window: [from, to] }) => from > to || from === '00:00';
  entries(B.day, 'must', (m) => can(m.activity) || midnight(m), 'day', (m) => m.activity);
  return { behavior: B, left };
}
