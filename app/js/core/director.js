import * as THREE from 'three';
import { makeAnimator, checkClip, sampleClip } from './animator.js';
import { makeWalker } from './locomotion.js';
import { holds, checkCondition } from './rules.js';
import { idleOffset } from './motion.js';
import { holdsOf } from './roles.js';
import { makeUnwrap } from './unwrap.js';
import { reachBend } from './reach.js';
import { resolveTemplate } from './clock.js';
import { makeLinger, checkLinger } from './linger.js';
import { makeFollow, checkFollow, GAZE_PER_RAD } from './follow.js';
import { makeFlow, checkFlow, aloneParts } from './flow.js';
import { makeLayers, checkLayers } from './layers.js';

// Runs a character's motion from its behaviour pack ("motion", "reactions"): the activity's loop
// and actions, random actions, small motions (blink, gaze, sway, twitches, breath), walking between
// places, and reactions with lines when it or a room part is tapped. Nothing here knows a clip,
// activity or line; it only follows the pack.
// An activity with "linger" (linger.js) also has a prop taken and held for minutes.
//
// behaviour pack "motion":
//   clips: { name: clip }                                     (animator.js)
//   activities: { id: { loop: clip, gaze?: [x, y], sway?: scale of micro.sway (0 = none),
//                       twitch?: scale of micro.twitch (0 = none),
//                       actions?: { every: [s, s], pick: [[clip or errand, weight, when?], ...] } } }
//   errands: { name: { place, pose, clip, loop?, close?: { azimuthDeg, elevationDeg } } }   walk to a
//            place of the room's walk.stand, play the clip there (over the loop), walk back; close is
//            the close-up there. One with "carry" (a slot held in one hand) stands in the "pick" of a "linger" that holds it: the
//            prop goes along, is used there for "stay" [s, s] with a gesture of "pick" "every" [s, s] ("first" [s, s] after
//            arriving), and comes back to be put down where it was taken. "back": m to stand short of the place, for the prop held out. "stow": a clip that puts it away for the walk there and back
//   props: { prop: { hand, held } }   (props.js); a clip holding a prop starts and ends with it put down
//   random: { every: [s, s], pick: [[clip, weight, when?], ...], skip: [activity id] }
//   going: { every: [s, s], pick: [[clip, weight, when?], ...] }   on the way: what leaves the arms, the legs and the body to the walk
//   micro: { blink: { every, length, double }, gaze: { every, x, y, viewer: 0-1, how often at the one who watches }, sway: { roll, yaw, period, yawPeriod },
//            twitch: { every, amount, length } }   (the character pack's rig.twitch parts)
//            a loop, or a clip with "keep" while it is kept, may say its own with "look": { x?, y?, viewer? }
//   walk: gait (locomotion.js)
//   follow: how the head and the back go after the eyes (follow.js)
//   activities.<id>.layers: loops that go on for a while under the gestures (layers.js)
//   flow: gestures beside and after one another (flow.js)
// behaviour pack "idle": the breath (motion.js), on the body
// behaviour pack "reactions":
//   character: [{ when?, clip?, lines: [line] }]   the first whose condition holds
//   targets: { room target id | "*": reaction or [reaction, ...] }   reaction: { when?, clip?, lines };
//            the first that holds of: the "*" ones with a "when", the target's, the other "*" ones
//   (clip: a name, or a list to pick from)
//   arrive: { activity id: { chance: 0-1, lines } }
//   leave: { activity id: { chance: 0-1, lines } }   said on setting off from it (an away one: on coming back)
//   actions: { clip: { chance: 0-1, lines } }   a line as an activity's action, a random one or an errand's starts
//   bubbleSeconds: s
// behaviour pack "memories" (with a memory pack, memory.js):
//   fit: how many times likelier a memory that fits the moment comes to mind
//   old: 0-1, how often the talk brings up an older memory   keep: how many times likelier a kept one
//   talk: { activities: [id], every: [s, s], chance: 0-1, quiet: s }   now and then, in these
//         activities, a line of a memory; not within `quiet` s of another line
//   visit: { errand, activities: [id], every: [s, s], chance: 0-1 }   now and then the errand to the
//          photos: there it looks at one, says its line and plays its moves
//   gestures: { name: clip }   the moves memories name
//   tap: { clip?, skip?: [id] }   a tapped photo: it turns to it and says a line of it, but not in
//         the `skip` activities (asleep)
//   ask: { label, clip? }   the button, in the menu of furniture with a memory, that asks for it
// An anniversary of the memory pack is said in the talk activities, awake, after talk.quiet of quiet.
// A line is "text" or { text, when }.
// An activity with "away" puts the character out of sight at its place until the next one starts.

export { seededRandom } from './random.js';

/** Throws on motion or reaction settings that name what the packs do not have. */
export function checkMotion({ behavior, character, room, channels, places }) {
  const M = behavior.motion, X = behavior.reactions;
  const where = `behaviour pack ${behavior.id}`;
  if (!M || !X) throw new Error(`${where}: needs "motion" and "reactions"`);
  const ids = behavior.activities.map((a) => a.id);
  const needs = Object.keys(behavior.day?.needs ?? {});
  const moodExtra = { moodIds: Object.keys(behavior.moods?.moods ?? {}), buffIds: Object.keys(behavior.moods?.buffs ?? {}) };
  for (const [name, clip] of Object.entries(M.clips)) {
    checkClip(name, clip, channels);
    if (clip.look === undefined) continue;
    if (!clip.loop && !clip.keep) throw new Error(`${where}: motion.clips.${name}.look is for a loop or a clip with "keep"`);
    for (const [k, v] of Object.entries(clip.look)) if (!['x', 'y', 'viewer'].includes(k) || !(v >= 0)) throw new Error(`${where}: motion.clips.${name}.look has x, y and viewer, numbers ≥ 0`);
  }
  const clip = (name, at) => { if (!M.clips[name]) throw new Error(`${where}: ${at} names clip "${name}", not in motion.clips`); };
  const errands = M.errands ?? {};
  const picks = (list, at, errandsToo = false) => list.forEach(([name, w, when], i) => {
    if (errandsToo && errands[name]) {
      if (errands[name].carry) throw new Error(`${where}: ${at}[${i}] "${name}" carries a prop: it goes in the "pick" of a "linger" that holds it`);
      if (M.clips[name]) throw new Error(`${where}: "${name}" is both a clip and an errand`);
    } else {
      clip(name, `${at}[${i}]`);
      if (!M.clips[name].length) throw new Error(`${where}: ${at}[${i}] "${name}" is a loop; actions need a length`);
    }
    if (!(w > 0)) throw new Error(`${where}: ${at}[${i}] weight must be > 0`);
    checkCondition(when, `${where}: ${at}[${i}]`, ids, needs, moodExtra);
  });
  const num = (v, at, min = -Infinity) => { if (typeof v !== 'number' || !Number.isFinite(v) || v < min) throw new Error(`${where}: ${at} is a number${min > -Infinity ? ` ≥ ${min}` : ''}`); };
  const positive = (v, at) => { if (!(typeof v === 'number' && v > 0 && Number.isFinite(v))) throw new Error(`${where}: ${at} is a number > 0`); };
  const pair = (v, at) => { if (!Array.isArray(v) || v.length !== 2 || !v.every(Number.isFinite)) throw new Error(`${where}: ${at} is [x, y]`); };
  const span = (v, at) => { if (!Array.isArray(v) || v.length !== 2 || !(v[0] > 0) || v[1] < v[0]) throw new Error(`${where}: ${at} is [min s, max s]`); };
  for (const id of ids) if (!M.activities[id]) throw new Error(`${where}: motion.activities has no "${id}"`);
  for (const [id, a] of Object.entries(M.activities)) {
    if (!ids.includes(id)) throw new Error(`${where}: motion.activities.${id} is not an activity`);
    clip(a.loop, `motion.activities.${id}.loop`);
    if (a.sway !== undefined) num(a.sway, `motion.activities.${id}.sway`, 0);
    if (a.twitch !== undefined) num(a.twitch, `motion.activities.${id}.twitch`, 0);
    if (a.gaze !== undefined) pair(a.gaze, `motion.activities.${id}.gaze`);
    if (a.actions) { span(a.actions.every, `motion.activities.${id}.actions.every`); picks(a.actions.pick, `motion.activities.${id}.actions.pick`, true); }
  }
  checkFollow(M, where);
  checkFlow(M.flow, where);
  if (M.going) {
    span(M.going.every, 'motion.going.every');
    picks(M.going.pick, 'motion.going.pick');
    for (const [name] of M.going.pick) {
      const other = Object.keys(M.clips[name].tracks ?? {}).find((ch) => !['head', 'spine', 'gaze', 'eyes', 'mouth', 'blush', 'earL', 'earR'].includes(ch.split('.')[0]));
      if (other) throw new Error(`${where}: motion.going.pick "${name}" moves ${other}, and the walk does`);
    }
  }
  span(M.random.every, 'motion.random.every');
  picks(M.random.pick, 'motion.random.pick');
  for (const id of M.random.skip ?? []) if (!ids.includes(id)) throw new Error(`${where}: motion.random.skip "${id}" is not an activity`);
  for (const [name, E] of Object.entries(errands)) {
    const at = `motion.errands.${name}`;
    if (!room.walk?.stand?.[E.place]) throw new Error(`room pack ${room.id}: walk.stand has no "${E.place}" (${where}: ${at}.place)`);
    if (character.poses[E.pose]?.kind !== 'stand') throw new Error(`${where}: ${at}.pose is a pose of kind "stand" of character pack ${character.id}`);
    if (E.carry !== undefined) {
      const P = M.props?.[E.carry], S = E.stow === undefined ? null : M.clips[E.stow];
      if (!P || (P.hand === 'both' && !(E.stow && P.single))) throw new Error(`${where}: ${at}.carry is a slot of motion.props held in one hand, or in both with "single", and "stow" here`);
      if (E.stow !== undefined && !(S?.stow > 0 && S.stow < S.length && S.with === E.carry)) throw new Error(`${where}: ${at}.stow "${E.stow}" is a clip of motion.clips "with" ${E.carry} that has "stow", a time within it`);
      if (P.hand === 'both' && !(sampleClip(S, S.stow)[`${E.carry}.single`] >= 1)) throw new Error(`${where}: clips.${E.stow} has ${E.carry}.single at 1 at its "stow"`);
      if (E.back !== undefined && !(E.back >= 0)) throw new Error(`${where}: ${at}.back is a number of metres, 0 or more`);
      if (E.clip !== undefined) throw new Error(`${where}: ${at} has "carry", which plays its "pick", or "clip"`);
      for (const k of ['stay', 'every', ...(E.first ? ['first'] : [])]) span(E[k], `${at}.${k}`);
    } else {
      clip(E.clip, `${at}.clip`);
      if (!M.clips[E.clip].length) throw new Error(`${where}: ${at}.clip "${E.clip}" is a loop; an errand's clip needs a length`);
    }
    if (E.loop !== undefined) { clip(E.loop, `${at}.loop`); if (!M.clips[E.loop].loop) throw new Error(`${where}: ${at}.loop "${E.loop}" is not a loop`); }
    if (E.close !== undefined && (!Number.isFinite(E.close?.azimuthDeg) || !Number.isFinite(E.close?.elevationDeg))) throw new Error(`${where}: ${at}.close needs azimuthDeg and elevationDeg`);
  }
  // a held prop goes back to rest only by its clip: a loop never ends, and a clip that ends holding
  // would drop it where it is
  const holdTracks = new Set(Object.keys(M.props ?? {}).map((p) => `${p}.hold`));
  for (const [name, c] of Object.entries(M.clips)) {
    for (const [ch, track] of Object.entries(c.tracks ?? {})) {
      if (!holdTracks.has(ch)) continue;
      if (c.loop || !Array.isArray(track)) throw new Error(`${where}: clips.${name}.tracks.${ch}: a hold is keyframes of an action clip`);
      if (track[0][1] !== 0 || track[track.length - 1][1] !== 0 || track[track.length - 1][0] > c.length) throw new Error(`${where}: clips.${name}.tracks.${ch} starts and ends at 0 within the clip`);
    }
  }
  const condition = (when, at) => checkCondition(when, at, ids, needs, moodExtra);
  checkLinger({ behavior, character, condition });
  checkLayers({ behavior, condition });
  for (const k of ['blink', 'gaze', 'twitch']) span(M.micro[k]?.every, `motion.micro.${k}.every`);
  positive(M.micro.blink.length, 'motion.micro.blink.length');
  num(M.micro.blink.double, 'motion.micro.blink.double', 0);
  for (const k of ['x', 'y', 'viewer']) num(M.micro.gaze[k], `motion.micro.gaze.${k}`, 0);
  for (const k of ['roll', 'yaw']) num(M.micro.sway?.[k], `motion.micro.sway.${k}`, 0);
  for (const k of ['period', 'yawPeriod']) positive(M.micro.sway?.[k], `motion.micro.sway.${k}`);
  for (const k of ['amount', 'length']) positive(M.micro.twitch[k], `motion.micro.twitch.${k}`);
  for (const k of ['speed', 'stepRate', 'ease', 'turnRate']) positive(M.walk[k], `motion.walk.${k}`);
  for (const k of ['legSwing', 'armSwing', 'roll', 'twist', 'bounce', 'sink']) num(M.walk[k], `motion.walk.${k}`, 0);
  for (const k of ['lift', 'elbow', 'tall']) num(M.walk[k] ?? 0, `motion.walk.${k}`, 0);
  if (M.walk.run) {
    const R = M.walk.run, at = 'motion.walk.run';
    for (const k of ['speed', 'stepRate', 'ease']) positive(R[k] ?? M.walk[k], `${at}.${k}`);
    for (const k of ['legSwing', 'armSwing', 'roll', 'twist', 'bounce', 'sink', 'lift', 'lean']) num(R[k] ?? 0, `${at}.${k}`, 0);
    num(R.min, `${at}.min`, 0);
    if (!Array.isArray(R.odds) || R.odds.some((o) => !(o?.chance >= 0 && o.chance <= 1))) throw new Error(`${where}: ${at}.odds is a list of { when, chance 0-1 }`);
    R.odds.forEach((o, i) => condition(o.when, `${where}: ${at}.odds[${i}]`));
  }
  if (M.walk.steps) {
    for (const k of ['angle', 'time']) positive(M.walk.steps[k], `motion.walk.steps.${k}`);
    num(M.walk.steps.lift, 'motion.walk.steps.lift', 0);
  }
  if (M.walk.door) {
    for (const k of ['speed', 'reach']) positive(M.walk.door[k], `motion.walk.door.${k}`);
    pair(M.walk.door.fold, 'motion.walk.door.fold');
  }
  if (M.walk.quilt) for (const k of ['reach', 'step', 'seat', 'back']) if (k !== 'back' || M.walk.quilt.back !== undefined) positive(M.walk.quilt[k], `motion.walk.quilt.${k}`);
  if (M.walk.join) {
    for (const k of ['lead', 'turnRate', 'slide', 'headTurn']) positive(M.walk.join[k], `motion.walk.join.${k}`);
    num(M.walk.join.lean, 'motion.walk.join.lean', 0);
  }
  for (const k of ['time', 'height']) positive(M.walk.hop?.[k], `motion.walk.hop.${k}`);
  num(M.walk.hop.sink, 'motion.walk.hop.sink', 0);
  // the breath runs every frame: a slip in it would only show after loading
  const breath = idleOffset(behavior.idle, 1);
  if (![breath.x, breath.y, breath.z].every(Number.isFinite)) throw new Error(`${where}: idle needs numbers (amplitude, speed)`);
  const lines = (list, at) => {
    if (!Array.isArray(list) || !list.length) throw new Error(`${where}: ${at} is a list of lines`);
    list.forEach((l, i) => { if (typeof l !== 'string') checkCondition(l.when, `${where}: ${at}[${i}]`, ids, needs, moodExtra); });
  };
  // a reaction plays its clip once: a loop would never end; and it does not pick things up
  const clips = (c, at) => [c ?? []].flat().forEach((n) => {
    clip(n, at);
    if (M.clips[n].loop) throw new Error(`${where}: ${at} "${n}" is a loop; reactions need a length`);
    if (Object.keys(M.clips[n].tracks ?? {}).some((ch) => holdTracks.has(ch))) throw new Error(`${where}: ${at} "${n}" holds a prop; reactions do not`);
  });
  X.character.forEach((r, i) => { checkCondition(r.when, `${where}: reactions.character[${i}]`, ids, needs, moodExtra); clips(r.clip, `reactions.character[${i}]`); clips(r.pet, `reactions.character[${i}].pet`); lines(r.lines, `reactions.character[${i}].lines`); });
  for (const [id, list] of Object.entries(X.targets)) {
    if (id !== '*' && !room.stage && !room.targets[id]) throw new Error(`${where}: reactions.targets.${id} is not a target of room pack ${room.id}`);
    [list].flat().forEach((r, i) => {
      const at = `reactions.targets.${id}${Array.isArray(list) ? `[${i}]` : ''}`;
      checkCondition(r.when, `${where}: ${at}`, ids, needs, moodExtra);
      clips(r.clip, at);
      lines(r.lines, `${at}.lines`);
    });
  }
  for (const [name, r] of Object.entries(X.actions ?? {})) {
    if (!M.clips[name]) throw new Error(`${where}: reactions.actions.${name} is not a clip`);
    num(r.chance, `reactions.actions.${name}.chance`, 0);
    lines(r.lines, `reactions.actions.${name}.lines`);
  }
  for (const key of ['arrive', 'leave']) {
    for (const [id, r] of Object.entries(X[key] ?? {})) {
      if (!ids.includes(id)) throw new Error(`${where}: reactions.${key}.${id} is not an activity`);
      if (r.chance !== undefined) num(r.chance, `reactions.${key}.${id}.chance`, 0);
      lines(r.lines, `reactions.${key}.${id}.lines`);
    }
  }
  for (const place of new Set(places)) {
    if (!room.walk?.stand?.[place]) throw new Error(`room pack ${room.id}: walk.stand has no "${place}"`);
  }
  for (const [place, P] of Object.entries(room.walk?.perch ?? {})) {
    const ok = room.walk.stand[place] && Array.isArray(P.at) && P.at.length === 3 && P.at.every(Number.isFinite) && Number.isFinite(P.yaw);
    if (!ok) throw new Error(`room pack ${room.id}: walk.perch.${place} needs a place of walk.stand, "at": [x, y, z] and "yaw"`);
    if (!Object.values(character.poses).some((p) => p.kind === 'seat')) throw new Error(`character pack ${character.id}: a perch needs a pose of kind "seat"`);
    if (!(M.walk.hop.settle > 0)) throw new Error(`${where}: motion.walk.hop.settle is needed for walk.perch`);
  }
  for (const place of room.walk?.tight ?? []) if (!room.walk.stand[place]) throw new Error(`room pack ${room.id}: walk.tight names "${place}", not in walk.stand`);
  for (const g of room.walk?.gaps ?? []) if (!(g.at?.length === 2 && g.at.every(Number.isFinite) && g.wide > 0)) throw new Error(`room pack ${room.id}: walk.gaps is a list of { at: [x, z], wide: m }`);
  for (const pair of room.walk?.direct ?? []) {
    if (!Array.isArray(pair) || pair.length !== 2 || pair.some((p) => !room.walk.stand[p])) throw new Error(`room pack ${room.id}: walk.direct ${JSON.stringify(pair)} is not two places of walk.stand`);
  }
  if (!character.poses.stand || character.poses.stand.kind !== 'stand') throw new Error(`character pack ${character.id}: poses.stand of kind "stand" is needed to walk`);
  const MB = behavior.memories;
  if (MB) {
    const at = (k) => `memories.${k}`;
    positive(MB.fit, at('fit'));
    if (MB.old !== undefined && !(MB.old >= 0 && MB.old <= 1)) throw new Error(`${where}: ${at('old')} is 0-1`);
    if (MB.keep !== undefined && !(MB.keep >= 1)) throw new Error(`${where}: ${at('keep')} is 1 or more`);
    const acts = (list, k) => { if (!Array.isArray(list) || list.some((id) => !ids.includes(id))) throw new Error(`${where}: ${at(k)} is a list of activity ids`); };
    const chance = (v, k) => { if (!(v >= 0 && v <= 1)) throw new Error(`${where}: ${at(k)} is 0-1`); };
    if (MB.talk) {
      acts(MB.talk.activities, 'talk.activities'); span(MB.talk.every, at('talk.every')); chance(MB.talk.chance, 'talk.chance');
      if (MB.talk.quiet !== undefined) num(MB.talk.quiet, at('talk.quiet'), 0);
    }
    if (MB.visit) {
      if (errands[MB.visit.errand]?.carry) throw new Error(`${where}: ${at('visit.errand')} "${MB.visit.errand}" carries a prop`);
      if (!errands[MB.visit.errand]) throw new Error(`${where}: ${at('visit.errand')} "${MB.visit.errand}" is not in motion.errands`);
      acts(MB.visit.activities, 'visit.activities'); span(MB.visit.every, at('visit.every')); chance(MB.visit.chance, 'visit.chance');
      for (const id of MB.visit.activities) if (behavior.activities.find((a) => a.id === id).away) throw new Error(`${where}: ${at('visit.activities')} "${id}" is away`);
    }
    if (!MB.gestures || typeof MB.gestures !== 'object') throw new Error(`${where}: ${at('gestures')} is { name: clip }`);
    for (const [g, c] of Object.entries(MB.gestures)) clips(c, at(`gestures.${g}`));
    if (MB.tap?.clip !== undefined) clips(MB.tap.clip, at('tap.clip'));
    if (MB.tap?.skip !== undefined) acts(MB.tap.skip, 'tap.skip');
    if (MB.ask !== undefined) {
      if (typeof MB.ask.label !== 'string' || !MB.ask.label.trim() || (MB.ask.clip !== undefined && typeof MB.ask.clip !== 'string')) throw new Error(`${where}: ${at('ask')} is { label, clip? }`);
      if (MB.ask.clip !== undefined) clips(MB.ask.clip, at('ask.clip'));
    }
  }
}

// s before a hand is at a thing hidden with its wall, when it begins to come into sight
const SOUGHT = 0.35;
// s until all of it, the body last, has turned toward a tap
const LOOKING = 1.05;

// a walk with something in hand: how much is left of what would spill it
const CAREFUL = { 'body.roll': 0.5, 'body.yaw': 0.5, 'body.y': 0.6 };

/**
 * memories (optional, with a memory pack): what the core recalls for it
 *   { random, any(), talk(ctx) → line | null, visit(ctx) → { id, point, line, clips } | null,
 *     anniversary() → line | null }
 */
export function makeDirector({ behavior, character, arms = null, rig, props, group, room, camera, bubble, random, flowRandom = random, conditionContext, memories = null, clockNow = null, mood = null, onEvent = null }) {
  const M = behavior.motion, X = behavior.reactions;
  const MB = memories && behavior.memories;
  // a thing given to a hand is where it was made until the hand is posed
  let unseen = null;
  const unveil = () => { if (unseen) unseen.object.visible = true; unseen = null; };
  const pose = (ch, dt) => { walker.stand(ch, dt); rig.apply(ch, dt); props?.apply(ch); if (dt !== undefined) unveil(); };
  const rest = () => pose({});
  // clips that hold a prop: what they pick up they put down only at their end
  const holdTracks = Object.keys(M.props ?? {}).map((p) => `${p}.hold`);
  const holding = new Set(Object.entries(M.clips).filter(([, c]) => holdTracks.some((h) => c.tracks?.[h])).map(([n]) => n));
  const slotsHeld = holdsOf(M);
  const armsOf = (slot) => (M.props[slot].hand === 'both' ? [arms.L, arms.R] : [arms[M.props[slot].hand]]);
  const busy = () => holding.has(anim.action);
  let bindLater = null;   // the activity whose props to bind once the prop in hand is put back
  let errand = null;     // { name, stage: 'out' | 'use' | 'back' } on an errand of the activity
                         // or, coming in (bring): { bring, stage: 'in' | 'hello' | 'story' | 'out' | 'there' | 'show' | 'turn' | 'put' | 'done' }
  let off = false;       // come in and not yet on the way to the activity: at its place no longer, though it is an away one
  let deferred = null;   // { act, then }: a goTo waiting for a held prop to be put down
  const linger = makeLinger({ random });
  const anim = makeAnimator(M.clips, rig.restOf, rig.tied, (mark) => { linger.mark(mark); log('mark', mark); });
  const parts = aloneParts(rig, Object.keys(M.props ?? {}));
  const flow = makeFlow({ F: M.flow, clips: M.clips, parts, legs: rig.walk.legs, holding, random: flowRandom });
  const layers = makeLayers({ clips: M.clips, alone: parts.alone, restOf: rig.restOf, random: flowRandom });
  const follow = makeFollow(M.follow, character.pack.rig.bends);
  const walker = makeWalker({ character, group, room, gait: M.walk, limbs: rig.walk });
  const events = [];
  let t = 0;
  let frozen = false;
  let quiet = false;     // breath only: no actions or small motions (tests measure the breath)
  let paused = false;    // nothing advances; the pose stays where it was (tests pose it in place)
  let last = {};
  let swayK = 1;         // the activity's sway scale, eased
  let activity = null;
  let walking = false;
  let nextAction = Infinity, nextRandom = Infinity, nextGoing = Infinity;
  let blink = { next: 0, t: -1, double: false };
  let gaze = { next: 0, x: 0, y: 0, tx: 0, ty: 0 };
  let twitch = { next: 0, t: -1, which: [] };
  let attention = null;      // { yaw, gx, gy, t, length } turning toward something tapped
  const lastLine = new Map();
  let lastSaid = -Infinity;
  let nextTalk = null, nextVisit = null;   // memories: when to think of saying or visiting next
  let nextAnniversary = 0;                 // and not before when to say another anniversary
  const head = character.anchors[character.pack.rig.head];

  const smooth = (x) => { const u = Math.max(0, x); return u * u * (3 - 2 * u); };
  const between = ([a, b]) => a + random() * (b - a);
  const log = (type, name) => { events.push({ t: +t.toFixed(2), type, name }); if (events.length > 500) events.shift(); };
  // On the way the character is awake: it answers as the activity it left, unless that one
  // sleeps (eyes closed), then as the one it goes to.
  let from = null;
  const awakeIn = (a) => a && !character.pack.poses[a.pose]?.eyesClosed;
  // asleep in its activity's pose (a nap as well as the night): no random moves, memories or tap talk
  const asleep = () => Boolean(activity && !awakeIn(activity));
  // whether this way is run; nobody runs straight out of lying down
  const inHurry = (leaving, act) => {
    if (!M.walk.run || leaving?.pose === 'lie') return false;
    const o = M.walk.run.odds.find((x) => holds(x.when, conditionContext(act.id)));
    return Boolean(o) && random() < o.chance;
  };
  const ctx = () => conditionContext((walking && awakeIn(from) ? from : activity)?.id);
  // a gesture that takes room is left out where there is none, unless there is no other
  const placeNow = () => (errand ? M.errands?.[errand.name]?.place ?? errand.place : activity?.place);
  const fits = (name) => !(M.clips[name]?.wide && character.poseState.kind === 'stand' && room.pack.walk.tight?.includes(placeNow()));
  const picked = new WeakMap();   // list → the name last picked from it, or from a part of it
  const sum = (list) => list.reduce((s, [, w]) => s + w, 0);
  const pick = (list, draw = random, whole = list) => {
    const may = list.filter(([, , when]) => holds(when, ctx())), fitting = may.filter(([name]) => fits(name)), all = fitting.length ? fitting : may;
    // the same twice in a row only where it is most of what is done there
    const other = all.filter(([name, w]) => name !== picked.get(whole) || 2 * w > sum(all)), ok = other.length ? other : all;
    let r = draw() * sum(ok);
    const name = (ok.find(([, w]) => (r -= w) <= 0) ?? ok.at(-1))?.[0] ?? null;
    if (name) picked.set(whole, name);
    return name;
  };
  const lineFrom = (key, list) => {
    const ok = list.filter((l) => typeof l === 'string' || holds(l.when, ctx())).map((l) => (typeof l === 'string' ? l : l.text));
    if (!ok.length) return null;
    // not the same line twice in a row
    const fresh = ok.length > 1 ? ok.filter((l) => l !== lastLine.get(key)) : ok;
    const line = fresh[Math.floor(random() * fresh.length)];
    lastLine.set(key, line);
    return line;
  };
  const say = (line) => {
    if (!line) return;
    const text = clockNow ? resolveTemplate(line, clockNow) : line;
    bubble.show(text, (v) => head.getWorldPosition(v), X.bubbleSeconds ?? 3, t);
    lastSaid = t;
    log('line', text);
  };
  const oneOf = (c) => (Array.isArray(c) ? c[Math.floor(random() * c.length)] : c);
  const actionLine = (name) => {
    const a = X.actions?.[name];
    if (a && random() < a.chance) say(lineFrom(`action:${name}`, a.lines));
  };
  const playAction = (name, kind, onEnd, opts) => {
    if (!name) return;
    flow?.stop();
    if (flow && anim.gesturing && (holding.has(name) || !flow.together(name, anim.gesturing))) anim.dropGesture();
    const reaches = Object.fromEntries((slotsHeld[name] ?? []).filter((s) => activity?.reach?.[s]).map((s) => [s, activity.reach[s]]));
    anim.play(name, onEnd, Object.keys(reaches).length ? reachBend(M.clips[name], reaches, armsOf) : null, opts);
    log(kind, name);
    // a take is quiet: what is done with the prop speaks, as gestures
    if (kind !== 'reaction' && kind !== 'play' && kind !== 'take') actionLine(name);
  };

  // lingering (linger.js): the key of where the activity is done, so the same one at another hour goes on
  const armLinger = (act) => {
    const at = `${act.id}/${act.way}/${act.place}`;
    linger.arm(act.motion.linger, act.id, at);
    layers.arm(act.motion.layers, at);
  };
  const keeping = () => anim.phase === 'keep';
  // the channels a gesture leaves alone: the arms holding the prop (with what hangs on them) and the
  // props, but for the ones it says it is "with"
  const leaves = (held, gesture) => {
    const slots = slotsHeld[held] ?? [];
    const own = slots.includes(M.clips[gesture].with) ? M.clips[gesture].with : null;
    const arm = slots.filter((s) => s !== own).flatMap(armsOf).map((a) => `${a}.`);
    const hung = rig.tied.filter(({ of }) => of.some((ch) => arm.some((a) => ch.startsWith(a)))).flatMap(({ are }) => are);
    const fixed = new Set(hung);
    return (ch) => {
      const part = ch.slice(0, ch.indexOf('.'));
      if (M.props?.[part]) return part !== own || ch === `${part}.hold`;
      return fixed.has(ch) || arm.some((a) => ch.startsWith(a));
    };
  };
  // a gesture or a reaction over the held prop; the next gesture waits for it to end
  const playOver = (name, kind, onEnd) => {
    if (!name || !(M.clips[name].length > 0)) return;
    anim.gesture(name, leaves(anim.action, name), (done) => { linger.gestureDone(t); if (done) flow?.settle(); onEnd?.(done); });
    log(kind, name);
    if (kind === 'gesture') actionLine(name);
  };
  // gestures that run into each other (flow.js): one of the character's own, with what goes beside and after it
  const playOwn = (name, kind, row = 0) => {
    playAction(name, kind, (done = true) => { if (done) flow?.settle(); }, { follow: row > 0 });
    if (name) flow?.begin(name, kind, t, row);
  };
  const playBeside = (name, kind, onEnd) => {
    anim.gesture(name, undefined, (done) => { if (done) flow.settle(); onEnd?.(done); }, true);
    log(kind, name);
  };
  let following = null;   // { name, row, at, after }: the gesture to follow the one under way
  const mayRandom = () => !asleep() && activity.motion.random !== false && !(M.random.skip ?? []).includes(activity.id);
  function updateFlow() {
    if (!flow || attention || flow.running !== anim.action || !anim.action || followsUpTo() === 'none') return;
    const pool = [...(activity.motion.actions?.pick ?? []), ...(mayRandom() ? M.random.pick : [])];
    if (flow.besideDue(t) && !anim.gesturing) {
      const name = pick(pool.filter(([n]) => flow.fitsBeside(n, followsUpTo() !== 'body')), flow.random);
      if (name) playBeside(name, 'beside');
    }
    const next = flow.nextDue(t);
    if (next) {
      const name = pick(pool.filter(([n]) => flow.fitsNext(n, anim.gesturing)), flow.random, activity.motion.actions?.pick);
      following = name && { name, row: next.row, at: flow.nextAt(name, t), after: flow.running };
    }
    if (following?.after !== flow.running || t < following.at || !flow.fitsNext(following.name, anim.gesturing)) return;
    const { name, row } = following;
    following = null;
    playOwn(name, 'next', row);
    flow.settle();
    nextAction += M.clips[name].length;
  }
  // on the way: a look round, a smile
  function updateGoing() {
    if (!M.going || quiet || walker.segment !== 'walk' || walker.running || busy() || deferred || errand?.bring) { nextGoing = Infinity; return; }
    if (nextGoing === Infinity) nextGoing = t + M.going.every[0] * flowRandom();
    if (t < nextGoing || anim.action || attention) return;
    const name = pick(M.going.pick, flowRandom);
    if (name) playAction(name, 'going');
    nextGoing = t + (name ? M.clips[name].length : 0) + M.going.every[0] + flowRandom() * (M.going.every[1] - M.going.every[0]);
  }
  // whether a clip can answer now: as the action, or over a kept one, also where a thing in hand was carried to
  const free = () => !walker.moving && (errand ? Boolean(errand.carry) && errand.stage === 'use' && keeping() : !busy() || keeping());
  /** Answers with one of the clips; returns its name, or null when it has no time to. */
  const react = (clip) => { const ok = [clip ?? []].flat().filter(fits), name = ok.length && free() ? oneOf(ok) : null; if (name) answer(name); return name; };
  const tapped = () => activity?.tap ?? X.character.find((x) => holds(x.when, ctx()));
  // eyes on the one who watches, for as long as the clip it answers with
  const lookBack = (clip) => {
    const toCam = directionOf(camera.position);
    // touched again, it is looking already
    const t0 = follow && attention && Math.abs(attention.yaw - toCam.yaw) < 0.2 ? Math.max(0, Math.min(attention.t, attention.length - attention.t, LOOKING)) : 0;
    attention = { yaw: toCam.yaw, gx: follow ? eyesTo(toCam)[0] : Math.sign(toCam.yaw), gy: 0.2, t: t0, length: t0 + Math.max(2.5, M.clips[clip]?.length ?? 0) };
  };
  // an answer takes the place of a gesture only where the two need the same part
  const answer = (name, kind = 'reaction', onEnd) => {
    if (keeping()) playOver(name, kind, onEnd);
    else if (flow && name && anim.action && followsUpTo() === 'body' && flow.together(anim.action, name)) playBeside(name, kind, onEnd);
    else playAction(name, kind, onEnd);
  };
  const release = () => { anim.release(); anim.dropGesture(); };
  const lingering = () => linger.stage !== 'rest';

  function takeUp(entry) {
    playAction(entry.clip, 'take', (done = true) => {
      anim.dropGesture();
      if (!done) { linger.cut(); return; }
      linger.down(t);
      log('rest', entry.clip);
      const actions = activity.motion.actions;
      if (actions) nextAction = t + between(actions.every);
    }, { keep: true });
  }
  // keeps the stages in step with the clip, and picks the gestures
  function updateLinger(idle) {
    if (!lingering()) {
      const entry = idle && !anim.action && !(flow && anim.gesturing) && !attention ? linger.take(t) : null;
      if (entry) takeUp(entry);
      return;
    }
    if (linger.stage === 'take' && anim.phase === 'keep') { linger.kept(t); log('keep', linger.entry.clip); }
    if (linger.stage !== 'put' && anim.phase === 'put') { linger.putting(); log('put', linger.entry.clip); }
    if (!idle || !keeping() || anim.gesturing) return;
    if (linger.over(t)) release();
    else if (linger.gestureDue(t)) {
      const name = pick(linger.entry.pick);
      if (M.errands?.[name]) { linger.gestureDone(t); startErrand(name); }
      else if (name) playOver(name, 'gesture'); else linger.gestureDone(t);
    }
  }

  // the eyes reach 1; what they are asked for goes further when the head can take the rest
  const reach = follow ? 1.5 : 1;
  const within = (v, most) => Math.max(-most, Math.min(most, v));
  const eyesTo = (d) => [within(d.yaw * GAZE_PER_RAD.yaw, reach), within(d.up * GAZE_PER_RAD.pitch, reach)];
  const lookAt = (point, length) => {
    const d = directionOf(point), [gx, gy] = eyesTo(d);
    attention = { yaw: d.yaw, gx, gy, t: 0, length };
  };
  // how much of its own turn the head has given up for a tap: a second one goes on from where the first has come to
  let yielded = 0;
  // rad, how far the body has turned toward a tap and the head has come up from what is in the hands: a second tap, a thing put away
  // or the first step may end either at once
  let faced = 0, lifted = 0;
  const ahead = () => { follow?.reset(); faced = 0; lifted = 0; };
  // how far the look toward what was tapped has come, begun `after` seconds into it
  const toward = (after = 0, over = 0.25) => smooth(Math.max(0, Math.min((attention.t - after) / over, (attention.length - attention.t) / over, 1)));
  // how much may go after the eyes now, by axis: what a clip turns itself is left to it, but for
  // the turn toward a tap
  function followsUpTo() {
    const loop = M.clips[anim.base]?.follow ?? 'head';
    if (walker.moving || character.poseState.eyesClosed || character.poseState.kind === 'lie') return 'none';
    // a prop on its way, to the mouth too: the face stays where the clip has it
    if ((busy() && !keeping()) || M.clips[anim.gesturing]?.with) return 'none';
    return busy() && loop === 'body' ? 'head' : loop;
  }
  function mayFollow() {
    const most = followsUpTo();
    const playing = [keeping() ? null : anim.action, anim.gesturing].filter(Boolean).map((n) => M.clips[n].tracks ?? {});
    const turns = (names) => playing.some((tracks) => names.some((ch) => ch in tracks));
    return {
      yaw: !attention && turns(['body.yaw', 'spine.yaw', 'head.yaw', 'gaze.x']) ? 'none' : most,
      pitch: busy() || turns(['body.pitch', 'spine.pitch', 'head.pitch', 'gaze.y']) ? 'none' : most,
    };
  }
  // clips one after another, then `then` (stops if interrupted: done === false)
  const playInTurn = (names, then, ok) => {
    if (!names.length) { then(); return; }
    answer(names[0], 'memory', (done = true) => { if (done && ok()) playInTurn(names.slice(1), then, ok); });
  };

  // an errand: walk to its place, play its clip, walk back to the activity's place; the memories'
  // errand also looks at a photo, says its line and plays its moves after the clip
  // the arm that has let go of what the other carries alone
  const alone = () => errand && (errand.single ?? M.errands?.[errand.name]?.carry);
  const freed = (k) => {
    const P = M.props?.[alone()];
    return Boolean(P?.single) && /^(arm|elbow)/.test(k) && !k.split('.')[0].endsWith(P.single.hand);
  };
  // `then` once what is carried is stowed (or out again, with `out`)
  function stowed(mine, out, then) {
    const clip = M.errands[mine.name].stow;
    mine.wait = () => {
      const now = anim.stowing;
      if (!clip || !keeping() || (out ? !now : now === 'in')) { mine.wait = null; then(); return; }
      if (out) anim.unstow(); else if (!now) anim.stow(clip);
    };
    mine.wait();
  }
  // see: { at, yaw, clip } something to look at there until watchEnd(), instead of the errand's clip; clip: played first
  function startErrand(name, see = null) {
    const E = M.errands[name];
    // an errand that more places can take goes to one the character is not at
    const others = (E.places ?? [E.place]).filter((p) => p !== activity.place);
    const place = others.length > 1 ? others[Math.floor(random() * others.length)] : others[0] ?? E.place;
    const mine = { name, stage: 'out', place, carry: Boolean(E.carry), home: goBack, see };
    errand = mine;
    from = activity;
    walking = true;
    nextAction = nextRandom = Infinity;
    log('errand', name);
    stowed(mine, false, () => walker.goTo({ place, pose: E.pose, back: E.back, ...(see && { yaw: see.yaw(place) }) }, () => {
      if (errand !== mine) return;
      walking = false;
      mine.stage = 'use';
      anim.setBase(E.loop ?? null);
      if (see) {
        if (mine.over) { mine.home(); return; }
        if (M.clips[see.clip]) answer(see.clip, 'memory');
        return;
      }
      const recall = MB?.visit?.errand === name ? memories.visit(ctx()) : null;
      if (recall) {
        const length = [E.clip, ...recall.clips].reduce((s, c) => s + M.clips[c].length, 0);
        lookAt(recall.point, length);
        say(recall.line);
        log('memory', recall.id);
      }
      if (mine.carry) {
        mine.until = mine.next = Infinity;
        stowed(mine, true, () => {
          mine.until = t + between(E.stay);
          mine.next = t + between(E.first ?? E.every);
        });
        return;
      }
      const alive = () => errand === mine && !deferred && !frozen;
      playAction(E.clip, 'errand', () => {
        if (!alive()) return;
        playInTurn(recall?.clips ?? [], goBack, alive);
      });
    }, { held: mine.carry }));
    hands();
    function goBack() {
      mine.stage = 'back';
      walking = true;
      const home = () => {
        errand = null;
        walking = false;
        log('back', name);
        settle();
        // the wait for the next gesture ran out on the way: left so, the same way may be set off on again at once
        if (mine.carry) linger.gestureDone(t);
        if (deferred || bindLater) release();
      };
      stowed(mine, false, () => walker.goTo(spotFor(activity), () => {
        if (errand === mine) stowed(mine, true, home);
      }, { held: mine.carry }));
      hands();
    }
  }
  const bubbleFor = X.bubbleSeconds ?? 3;
  function carryTo(mine, goal, then) {
    attention = null;
    walking = true;
    walker.goTo(goal, () => {
      if (errand !== mine) return;
      walking = false;
      then();
    }, { held: true });
    hands();
  }
  // brings a thing in: see bring() below
  function updateBring() {
    const mine = errand;
    if (!mine?.bring) return;
    const { to } = mine;
    const walkTo = (goal, then) => carryTo(mine, goal, then);
    if (mine.step) mine.step();
    else if (mine.stage === 'in') {
      if (mine.entering) return;
      mine.entering = true;
      // on to the shelf from the door as it stands there; else round to whoever is told of it
      walkTo(to?.place ? { place: mine.from.place, pose: mine.from.pose } : mine.from, () => { mine.stage = 'hello'; });
    } else if (!to && mine.stage === 'hello' && t >= mine.next) {
      mine.stage = 'story';
      say(mine.lines[1]);
      mine.next = t + (mine.lines[1] ? bubbleFor : 0);
    } else if (!to) {
      if (mine.stage === 'story' && t >= mine.next) mine.stage = 'done';
      else if (mine.stage !== 'done') return;
    } else if (mine.stage === 'hello' && t >= mine.next && to.place) {
      mine.stage = 'out';
      log('walk', 'bring');
      walkTo({ ...to, ...to.show }, () => { mine.stage = 'there'; });
    } else if (mine.stage === 'there' || (mine.stage === 'hello' && t >= mine.next)) {
      mine.stage = 'show';
      lookAt(camera.position, M.clips[mine.show].length);
      say(mine.lines[1]);
      mine.next = t + M.clips[mine.show].length;
      playOver(mine.show, 'gesture');
    } else if (mine.stage === 'show' && t >= mine.next && !anim.gesturing) {
      if (to.place && !to.pop) {
        mine.stage = 'turn';
        walkTo(to, () => { mine.stage = 'put'; anim.release(); });
      } else {
        anim.cut();
        mine.stage = 'done';
      }
    }
    if (mine.stage === 'done') {
      if (to) props.setDown(mine.slot);
      errand = null;
      log('back', 'bring');
      if (mine.then) {
        off = true;
        mine.then();
        return;
      }
      // what waited for the hands to be empty goes first; else back to where the activity is done
      if (deferred) return;
      from = activity;
      walking = true;
      walker.goTo(spotFor(activity), () => {
        walking = false;
        show(activity);
        settle();
      });
      hands();
    }
  }
  // what is done with the thing carried, where it was carried to
  function updateCarry() {
    errand?.wait?.();
    if (errand?.stage !== 'use' || !errand.carry || anim.gesturing) return;
    if (t >= errand.until || !keeping()) { errand.home(); return; }
    if (t < errand.next) return;
    const E = M.errands[errand.name], name = pick(E.pick);
    errand.next = Infinity;
    const mine = errand;
    playOver(name, 'gesture', () => { mine.next = t + between(E.every); });
  }
  // a thing in hand is put down where it was taken: home with it first
  // (what is being brought in is on its way to where it is put down already)
  const letGo = () => { if (errand?.bring) return; if (errand?.carry) { if (errand.stage !== 'back') { anim.dropGesture(); errand.home(); } } else release(); };
  // ends an errand where it is; `home` puts the character back at the activity's place
  function dropErrand(home) {
    if (!errand) return;
    unveil();
    // what was being brought in is where it was going at once
    if (errand.bring) { if (errand.cut) errand.cut(); else if (errand.to) props.setDown(errand.slot); show(activity); }
    if (errand.see) attention = null;
    errand = null;
    if (home) { walker.place(spotFor(activity)); walking = false; }
  }

  function settle(instant = false) {
    const A = activity.motion;
    anim.setBase(A.loop, instant, activity.arms ?? null);
    nextAction = t + (A.actions ? between(A.actions.every) : Infinity);
    nextRandom = t + between(M.random.every);
  }

  // where an activity is done, as a goal of the walk: an away one beyond the door there, if it opens
  const inBed = new Set(Object.entries(room.pack.states ?? {}).filter(([, s]) => s.show?.includes('Prop_Duvet_Sleep')).map(([n]) => n));
  const spotFor = (act, pose = act.pose) => ({ place: act.place, pose, outside: Boolean(act.away), covered: pose === act.pose && Boolean(act.roomState?.some((s) => inBed.has(s))) });
  // out of sight at an away activity's place; back in sight on setting off
  const show = (act) => { group.visible = !act?.away; };
  // the hands leave what they do when the walker says so, and begin what is next as early
  function hands() {
    if (!walker.moving) return;
    const now = walker.hands;
    if (now === 'free') anim.setBase(null);
    else if (now === 'settle') anim.setBase(activity.motion.loop, false, activity.arms ?? null);
  }
  const away = () => Boolean(activity?.away) && !off && !walking && !walker.moving && !deferred && !errand?.bring;

  function arrived() {
    walking = false;
    show(activity);
    log('arrive', activity.id);
    settle();
    const a = !activity.quiet && (activity.arrive ?? X.arrive?.[activity.id]);
    if (a && random() < (a.chance ?? 1)) say(lineFrom(`arrive:${activity.id}`, a.lines));
    onArrive?.(activity);
  }
  let onArrive = null;

  const local = new THREE.Vector3();
  const inv = new THREE.Matrix4();
  // yaw (rad, + to the character's left) and height of a world point seen from the character
  function directionOf(point) {
    group.updateMatrixWorld(true);
    local.copy(point).applyMatrix4(inv.copy(group.matrixWorld).invert());
    return { yaw: Math.atan2(local.x, local.z), up: Math.atan2(local.y - head.position.y * 0.6, Math.hypot(local.x, local.z)) };
  }

  // memories draw from their own random numbers: the rest of the motion stays as it was without them
  const betweenM = ([a, b]) => a + memories.random() * (b - a);
  function recallNow() {
    const id = activity.id;
    // said once: not while nobody is there to say it
    if (MB.talk && t >= nextAnniversary && MB.talk.activities.includes(id) && !asleep() && !away() && !bubble.text && t - Math.max(0, lastSaid) >= (MB.talk.quiet ?? 0)) {
      const line = memories.anniversary();
      if (line !== null) {
        nextAnniversary = t + betweenM(MB.talk.every);
        say(line);
        log('memory', 'anniversary');
      }
    }
    if (MB.talk) {
      nextTalk ??= t + betweenM(MB.talk.every);
      if (t >= nextTalk) {
        nextTalk = t + betweenM(MB.talk.every);
        if (MB.talk.activities.includes(id) && !asleep() && !bubble.text && t - lastSaid >= (MB.talk.quiet ?? 0) && memories.random() < MB.talk.chance) {
          const line = memories.talk(ctx());
          if (line) { say(line); log('memory', 'talk'); }
        }
      }
    }
    if (MB.visit) {
      nextVisit ??= t + betweenM(MB.visit.every);
      // one that comes due while a prop is held stays due
      if (t >= nextVisit && !lingering()) {
        nextVisit = t + betweenM(MB.visit.every);
        if (MB.visit.activities.includes(id) && !asleep() && !anim.action && memories.any() && memories.random() < MB.visit.chance) startErrand(MB.visit.errand);
      }
    }
  }

  return {
    events,
    get walking() { return walking || walker.moving || Boolean(deferred); },
    get errand() { return errand?.name ?? null; },
    /** The way (rad, + to its left) it is turning to look, while it does (tests). */
    get looking() { return attention && +attention.yaw.toFixed(3); },
    /** 'out' | 'use' | 'back' on an errand. */
    get errandStage() { return errand?.stage ?? null; },
    /** The place the errand under way goes to. */
    get errandPlace() { return errand?.place ?? null; },
    /** Out of sight at an away activity. */
    get away() { return away(); },
    /** Come in by bring() with "then", and standing where that ended. */
    get off() { return off; },
    get asleep() { return asleep(); },
    get segment() { return walker.segment; },
    /** What it does at the door (doorway.js), or null. */
    get doorStage() { return walker.stage; },
    /** What it does with the quilt (bedding.js), or null. */
    get bedStage() { return walker.bedding; },
    get running() { return walker.running; },
    get action() { return anim.action; },
    /** The gesture over the action. */
    get gesture() { return anim.gesturing; },
    /** The loop that goes on under them for a while. */
    get layer() { return layers.name; },
    /** { clip, stage: 'take' | 'keep' | 'put' | 'rest', marks } or null. */
    get linger() { return linger.state; },
    /** The clip the way lingers on, else its first action that holds a prop, else its first one (sheets). */
    get mainAction() {
      if (linger.state) return linger.state.clip;
      const list = (activity?.motion.actions?.pick ?? []).filter(([c]) => M.clips[c]);
      return (list.find(([c]) => holding.has(c)) ?? list[0])?.[0] ?? null;
    },
    get activity() { return activity?.id ?? null; },
    /** First placement, without walking. */
    place(act, poseName) {
      activity = act;
      walking = false;
      off = false;
      deferred = null;
      if (errand) dropErrand(false);
      twitch.t = -1;
      ahead();
      flow?.reset();
      layers.cut();
      anim.cut();
      armLinger(act);
      props?.bind(act.bind);
      bindLater = null;
      walker.place(spotFor(act, poseName));
      show(act);
      settle(true);
    },
    /** A new activity: walk there (rest of the day) and settle. `then` runs on arrival. */
    goTo(act, then) {
      if (!frozen && busy()) {
        deferred = { act, then };
        nextAction = nextRandom = Infinity;
        // a kept prop is not put down by itself for minutes
        letGo();
        return;
      }
      deferred = null;
      off = false;
      if (errand) { dropErrand(false); walking = false; }
      if (!walking) from = activity;
      const leaving = activity;
      activity = act;
      armLinger(act);
      props?.bind(act.bind);
      bindLater = null;
      if (frozen) {
        walker.place(spotFor(act));
        show(act);
        log('arrive', act.id);
        settle();
        then?.(act);
        rest();
        return;
      }
      onArrive = then;
      anim.stop();
      nextAction = nextRandom = Infinity;
      const wasAway = !group.visible;
      group.visible = true;
      walking = true;
      log('walk', act.id);
      const l = leaving && !leaving.quiet && X.leave?.[leaving.id];
      if (l && (wasAway || !leaving.away) && random() < (l.chance ?? 1)) say(lineFrom(`leave:${leaving.id}`, l.lines));
      walker.goTo(spotFor(act), arrived, { run: inHurry(leaving, act) });
      hands();
    },
    /** Ends a walk at once and stops every motion until thaw(); the character is at rest. */
    freeze() {
      frozen = true;
      ahead();
      flow?.reset();
      layers.cut();
      const d = deferred;
      deferred = null;
      dropErrand(true);
      anim.cut();
      if (d) this.goTo(d.act, d.then);
      walker.finish();
      bubble.hide();
      rest();
    },
    thaw() { frozen = false; },
    set paused(v) { paused = v; },
    set quiet(v) { quiet = v; if (v) { if (errand?.bring) { dropErrand(true); anim.cut(); } ahead(); flow?.reset(); layers.cut(); if (busy()) anim.cut(); else anim.stop(); } },
    /** The same activity at another hour, or a new one at the same place: no walk. */
    setActivity(act) {
      if (deferred) { deferred.act = act; return; }
      // a prop in hand is let go first: the new way's props come to hand after
      if (!busy()) { props?.bind(act.bind); bindLater = null; } else bindLater = act;
      if (activity?.id === act.id && activity?.way === act.way && activity?.place === act.place) { activity = act; return; }
      if (!errand?.carry) release();
      activity = act;
      armLinger(act);
      if (errand) return;
      if (!walker.moving) settle();
    },
    get frozen() { return frozen; },
    /** Outside, with the door shut: what is brought comes in through it. */
    get outside() { return walker.outside; },
    /** [x, z] where it turns round on its way in, or null where nobody goes through the door. */
    get sill() { return walker.sill; },
    /** Whether the door before this place is gone through: where nobody fits, one is out of sight there instead. */
    goesOut(place) { return walker.goesOut(place); },
    finishWalk() {
      const d = deferred, away = Boolean(errand);
      deferred = null;
      dropErrand(true);
      if (d || away || lingering()) anim.cut();
      if (d) this.goTo(d.act, d.then);
      else if (away) settle();
      walker.finish();
    },
    play(name) {
      // a kept prop cannot fade out with its clip: it goes back first
      if (errand?.bring) { dropErrand(true); anim.cut(); }
      if (lingering()) anim.cut();
      playAction(name, 'play');
    },
    /** Plays a clip as a gesture over the prop held now, or as play() with none (tests). */
    playOver(name) { if (keeping()) playOver(name, 'play'); else playAction(name, 'play'); },
    /** Starts one of the behaviour pack's errands now (tests). */
    runErrand(name) {
      if (!M.errands?.[name]) throw new Error(`errand "${name}" is not in the behaviour pack`);
      if (walker.moving || errand || deferred) return;
      if (M.errands[name].carry) { if (keeping()) { anim.dropGesture(); startErrand(name); } } else if (!busy()) { anim.stop(); startErrand(name); }
    },
    /**
     * Appears at `from` (a goal of the walk, as `to` is), or comes in there through the door it went out by, with `prop` in the hand of the slot, says lines[0], shows
     * it to `to`, first as `to.show` ({ side, yaw }) has it for showing it with the gesture `show` and lines[1], then
     * sets it down there and walks back to where the activity is done. With `to.place` null there is no such place: it is shown where
     * one appears and is at `to.rest` at once; `to.pop` shows it before the place and then has it at `to.rest` at once.
     * `clip` takes and puts down a prop of the slot and has "keep": it begins there, and its end is
     * how the thing gets to `to.rest` ({ position, quaternion }), where it stays. `to`: a goal of the walk
     * (locomotion.js goTo), with `reach` ({ lift, out, pitch, yaw }) that the clip's putting down is bent toward and
     * `clear` m the thing rises on its way from the hand. Without `prop` nothing is carried: lines[0] and then
     * lines[1] are said where one appears. With `then` there is no walk back: it is called instead, and what comes
     * next is a walk from where one stands. False when something else is under way.
     */
    bring({ from: start, to = null, slot, prop = null, clip, show: gesture, lines, then = null }) {
      if (frozen || paused || quiet || walker.moving || errand || deferred || (busy() && !keeping())) return false;
      anim.cut();
      linger.cut();
      flow?.reset();
      layers.cut();
      ahead();
      attention = null;
      anim.setBase(prop ? null : activity.motion.loop, true);
      const enters = walker.outside;
      if (!enters) walker.place(start);
      group.visible = !enters;
      off = false;
      const mine = { bring: true, name: 'bring', stage: enters ? 'in' : 'hello', from: start, carry: Boolean(prop), place: to?.place ?? null, slot, to, show: gesture, lines, then, next: t + bubbleFor };
      errand = mine;
      nextAction = nextRandom = Infinity;
      walking = false;
      if (prop) {
        prop.rest = { position: to.rest.position, quaternion: to.rest.quaternion };
        prop.clear = to.clear ?? 0;
        unseen = prop;
        props.give(slot, prop);
        anim.play(clip, (done) => { if (done && errand === mine) mine.stage = 'done'; },
          reachBend(M.clips[clip], to.reach ? { [slot]: to.reach } : {}, armsOf), { keep: true, kept: true });
      }
      log('errand', 'bring');
      if (enters) updateBring(); else lookAt(camera.position, bubbleFor);
      group.visible = true;
      say(lines[0]);
      return true;
    },
    /**
     * Appears with a parcel, or comes in through the door with it, sets it down, and opens it when asked (openParcel)
     * or `wait` s later; then shows what was in it and sets that on the shelf (unwrap.js).
     * @param from  where one comes in, a goal of the walk
     * @param box   { slot, prop, clip: holds it from its "keep" on, tuck: has it under one arm, loop: once it stands there, open, pack: gestures, to: a goal with "rest" }
     * @param card  { slot, prop, clip, show, reach: the hand's in the box, to: as bring() has it }
     * @param lines { guess, open }
     * @param opens called as it begins to be opened: from then on, broken off, what was in it is on the shelf
     */
    deliver({ from: start, box, card, lines, wait, opens = null, then = null }) {
      if (frozen || paused || quiet || walker.moving || errand || deferred || (busy() && !keeping())) return false;
      anim.cut();
      linger.cut();
      flow?.reset();
      layers.cut();
      ahead();
      attention = null;
      anim.setBase(null, true);
      const enters = walker.outside;
      if (!enters) walker.place(start);
      off = false;
      nextAction = nextRandom = Infinity;
      walking = false;
      const mine = makeUnwrap({
        clips: M.clips, anim, props, now: () => t, say, lookAt, viewer: camera, bubble: bubbleFor, walk: carryTo,
        over: (name, done) => playOver(name, 'gesture', (ended) => { if (ended && errand === mine) done?.(); }),
        hold: (name, reaches, done) => anim.play(name, (ended) => { if (ended && errand === mine) done(); }, reachBend(M.clips[name], { [card.slot]: reaches }, armsOf), { keep: true }),
      }, { from: start, box, card, lines, wait, opens, then }, enters);
      errand = mine;
      box.prop.rest = { position: box.to.rest.position, quaternion: box.to.rest.quaternion };
      unseen = box.prop;
      props.give(box.slot, box.prop);
      anim.play(box.clip, (ended) => { if (ended && errand === mine) { anim.setBase(box.loop); mine.down(); } }, null, { keep: true, kept: true });
      if (enters) anim.stow(box.tuck, true);
      group.visible = true;
      log('errand', 'deliver');
      updateBring();
      return true;
    },
    /** Opens the parcel that was brought in; false when there is none, or it is open. */
    openParcel() { if (!errand?.open || errand.opened) return false; errand.open(); return true; },
    /** Has the parcel on the floor folded away unopened; false when none waits there. */
    dismissParcel() { if (!errand?.waiting) return false; errand.leave(); return true; },
    /** The parcel is on the floor and waits to be opened. */
    get parcelWaits() { return Boolean(errand?.waiting); },
    /** Starts the memories' errand now (tests); false when it cannot. */
    visitPhotos() {
      if (!MB?.visit || walker.moving || errand || deferred || busy() || away()) return false;
      anim.stop();
      startErrand(MB.visit.errand);
      return true;
    },
    /** Says a memory line now, as the talk would (sheets and videos); false when it has none. */
    talkNow() {
      if (!MB || away() || frozen) return false;
      const line = memories.talk(ctx());
      if (line) { say(line); log('memory', 'talk'); }
      return Boolean(line);
    },
    /** A tapped photo or keepsake ({ point, line, clips? }): turns to it, plays clips (or tap.clip) and says the line; false when it does not answer. */
    recall({ point, line, clips = null }) {
      if (!MB || away() || frozen || asleep() || (MB.tap?.skip ?? []).includes(activity?.id)) return false;
      const list = Array.isArray(clips) && clips.length ? clips : null;
      if (free()) {
        if (list) {
          const alive = () => !walker.moving && !errand && !frozen && !asleep();
          playInTurn(list, () => {}, alive);
        } else if (MB.tap?.clip) {
          answer(oneOf(MB.tap.clip));
        }
      }
      const dur = list ? Math.max(3, list.reduce((s, c) => s + (M.clips[c]?.length ?? 0), 0)) : 3;
      lookAt(point, dur);
      log('react', 'photo');
      onEvent?.('recall');
      say(line);
      return true;
    },
    /** Gone to look at something by watch(), until it turns back. */
    get watching() { return Boolean(errand?.see) && errand.stage !== 'back' && !errand.over; },
    /**
     * Looks at something that moves: at() gives where it is. With `errand` it goes to the place of that errand of
     * motion.errands first, turned by yaw(place), and looks until watchEnd(); without, from where it is for `seconds`.
     * `clip` is played as it begins to look. False when it cannot now; what it holds it puts down, to be asked again.
     */
    watch(at, { errand: name = null, yaw = () => undefined, clip = null, seconds = 3 } = {}) {
      if (away() || off || frozen || paused || quiet || asleep() || walker.moving || errand || deferred) return false;
      if (name && M.errands?.[name]) {
        if (keeping()) { release(); return false; }
        if (busy()) return false;
        anim.stop();
        startErrand(name, { at, yaw, clip });
        return true;
      }
      if (busy() && !keeping()) return false;
      lookAt(at(), seconds);
      attention.at = at;
      if (M.clips[clip]) answer(clip, 'memory');
      return true;
    },
    /** Enough of what is watched: `clip`, if any, still looking after it, then back. */
    watchEnd(clip = null) {
      const mine = errand;
      if (!mine?.see || mine.over || mine.stage === 'back') return;
      if (mine.stage !== 'use') { mine.over = true; return; }
      const alive = () => errand === mine && mine.stage === 'use' && !deferred && !frozen;
      mine.over = true;
      const home = () => { if (alive()) { attention = null; mine.home(); } };
      if (M.clips[clip]) answer(clip, 'memory', home); else home();
    },
    /** Speaks a line with an optional reaction clip and gaze toward `point` or camera. */
    sayText(text, { clip = null, point = null, look = true } = {}) {
      if (away() || frozen || !text) return false;
      if (clip && M.clips[clip] && free()) answer(clip);
      if (look && !asleep()) {
        const to = point ? directionOf(point) : directionOf(camera.position);
        const [gx, gy] = eyesTo(to);
        attention = { yaw: to.yaw, gx, gy: point ? gy : 0.2, t: 0, length: 2.5 };
      }
      say(text);
      return true;
    },
    /** Gentle petting interaction: plays shy/cheerSit (or sleep mumble) and says a warm line. */
    pet() {
      if (away() || frozen) return false;
      if (asleep()) {
        if (!walker.moving && !busy() && M.clips.sleepShift) playAction('sleepShift', 'reaction');
        onEvent?.('pet');
        say(oneOf(['すぅ…くすぐったい…', 'むにゃ…なでなで…']));
        log('react', 'pet');
        return true;
      }
      if (free()) {
        // with a thing in hand as to a tap: a shy one would put its face in the book
        const held = keeping(), clip = react((held ? tapped()?.clip : tapped()?.pet) ?? (M.clips.shy ? 'shy' : (M.clips.wave ? 'wave' : null)));
        if (held) lookBack(clip);
      }
      onEvent?.('pet');
      say(oneOf(['えへへ、くすぐったいよ', 'なでてくれるの？', 'ふわふわでしょ？']));
      log('react', 'pet');
      return true;
    },
    /** A tap on the character or on a room target id. */
    react(hit) {
      if (away()) return;
      if (hit.kind === 'character') {
        const r = tapped();
        if (!r) return;
        log('react', 'character');
        onEvent?.('react');
        lookBack(react(r.clip));
        say(lineFrom('character', r.lines));
        return;
      }
      const star = [X.targets['*'] ?? []].flat();
      const r = [...star.filter((x) => x.when), ...[X.targets[hit.id] ?? []].flat(), ...star.filter((x) => !x.when)]
        .find((x) => holds(x.when, ctx()));
      if (!r) return;
      log('react', hit.id);
      onEvent?.('react');
      react(r.clip);
      lookAt(hit.point, 3);
      say(lineFrom(`target:${hit.id}`, r.lines));
    },
    /** Advances dt seconds; poses the rig. */
    update(dt) {
      if (paused) return;
      t += dt;
      bubble.update(t);
      if (frozen || !activity) return;
      const walkCh = walker.update(dt);
      hands();
      props?.seek((ch) => anim.soon(ch, SOUGHT));
      const hum = layers.update(t, dt, !walker.moving && !quiet && !errand && !deferred, [anim.action, anim.gesturing].filter(Boolean), (when) => holds(when, ctx()));
      if (hum) { log('layer', hum); actionLine(hum); }
      let turned = 0;
      yielded = Math.min(1, Math.max(0, yielded + (attention ? dt : -dt) / 0.25));
      const ch = anim.update(dt, (loop) => {
        layers.apply(loop);
        turned = loop['spine.yaw'] ?? 0;
        // the back stays turned, with the hands on what they rest on
        if (follow && 'head.yaw' in loop) loop['head.yaw'] *= 1 - smooth(yielded);
      }, !walker.moving && !errand);
      const add = (k, v) => { ch[k] = (ch[k] ?? 0) + v; };
      const still = busy() && (walker.moving || errand?.carry) ? leaves(anim.action, anim.action) : null;
      for (const [k, v] of Object.entries(walkCh)) {
        if (!still?.(k)) add(k, still && CAREFUL[k] ? v * CAREFUL[k] : v);
        else if (freed(k)) add(k, v * Math.min(1, Math.max(0, ch[`${alone()}.single`] ?? 0)));
      }
      const awake = !character.poseState.eyesClosed;
      const A = activity?.motion;

      if (deferred && !busy()) { const d = deferred; deferred = null; this.goTo(d.act, d.then); }
      if (bindLater && !busy()) { props?.bind(bindLater.bind); bindLater = null; }
      const idle = !walker.moving && !quiet && !errand && !deferred;
      updateLinger(idle);
      updateCarry();
      updateBring();
      updateGoing();
      if (idle) {
        updateFlow();
        if (t >= nextAction && !anim.action && !(flow && anim.gesturing)) {
          const name = pick(A.actions.pick);
          if (M.errands?.[name]) startErrand(name);
          else playOwn(name, 'action');
          nextAction = t + between(A.actions.every);
        }
        if (t >= nextRandom) {
          if (!anim.action && !(flow && anim.gesturing) && mayRandom()) playOwn(pick(M.random.pick), 'random');
          nextRandom = t + between(M.random.every);
        }
        if (MB) recallNow();
      }

      const o = idleOffset(behavior.idle, t);
      add('body.x', o.x); add('body.y', o.y); add('body.z', o.z);
      if (quiet) { pose(ch, dt); last = ch; return; }
      // sway (scaled by live mood, eased cleanly so mood changes never snap)
      const moodNow = mood?.current?.() ?? null;
      const S = M.micro.sway;
      const targetSway = (walker.moving ? 1 : (A?.sway ?? 1)) * (moodNow?.swayScale ?? 1);
      swayK += (targetSway - swayK) * (1 - Math.exp(-dt / 0.6));
      const sway = swayK;
      add('body.roll', sway * S.roll * Math.sin((2 * Math.PI * t) / S.period));
      add('body.yaw', sway * S.yaw * Math.sin((2 * Math.PI * t) / S.yawPeriod + 1));
      // blink (interval scaled by live mood)
      const K = M.micro.blink;
      if (awake && t >= blink.next) { blink = { t: 0, next: t + between(K.every) * (moodNow?.blinkScale ?? 1), double: random() < K.double }; log('blink', ''); }
      if (blink.t >= 0) {
        blink.t += dt;
        const n = blink.double ? 2 : 1;
        const u = blink.t / K.length;
        if (u >= n) blink.t = -1;
        else ch['eyes.open'] = (ch['eyes.open'] ?? 1) * (1 - Math.sin(Math.PI * (u % 1)));
      }
      // gaze: hold, then move to a new point; sometimes at the viewer
      const G = { ...M.micro.gaze, ...M.clips[keeping() ? anim.action : anim.base]?.look };
      if (t >= gaze.next) {
        const base = A?.gaze ?? [0, 0];
        if (random() < G.viewer) {
          [gaze.tx, gaze.ty] = eyesTo(directionOf(camera.position));
        } else {
          gaze.tx = base[0] + (random() * 2 - 1) * G.x; gaze.ty = base[1] + (random() * 2 - 1) * G.y;
        }
        gaze.next = t + between(G.every);
      }
      const k = 1 - Math.exp(-dt * 12);
      gaze.x += (gaze.tx - gaze.x) * k; gaze.y += (gaze.ty - gaze.y) * k;
      let look = [gaze.x, gaze.y];
      if (!follow) { add('gaze.x', gaze.x); add('gaze.y', gaze.y); }
      // twitches: one of the parts, or all of them together
      const E = M.micro.twitch;
      if (t >= twitch.next) {
        const n = rig.twitch.length;
        const k = Math.floor(random() * (n + 1));
        twitch = { t: 0, next: t + between(E.every), which: (k === n ? rig.twitch : [rig.twitch[k]]).filter((c) => !still?.(c)) };
      }
      if (twitch.t >= 0) {
        twitch.t += dt;
        const u = twitch.t / E.length;
        if (u >= 1) twitch.t = -1;
        else for (const c of twitch.which) add(c, (A?.twitch ?? 1) * E.amount * Math.sin(Math.PI * u) ** 2);
      }
      // whatever else it looked at meanwhile, it turns back to what it came to see
      if (errand?.see && errand.stage === 'use' && !attention) { lookAt(errand.see.at(), Infinity); attention.at = errand.see.at; }
      // turning toward what was tapped
      let facing = 0, lifting = 0;
      if (attention) {
        if (attention.at) { const d = directionOf(attention.at()); attention.yaw = d.yaw; [attention.gx, attention.gy] = eyesTo(d); }
        attention.t += dt;
        const u = attention.t / attention.length;
        if (u >= 1) attention = null;
        else {
          const yaw = within(attention.yaw, 0.5) * 0.6;
          if (follow) {
            // the eyes at once, the body (standing) last; the head has what is left of the way
            const w = toward();
            if (!walker.moving && character.poseState.kind === 'stand') facing = yaw * toward(0.25, 0.8);
            // the head comes up from what is in the hands
            if (keeping()) lifting = -Math.max(0, anim.held('head.pitch')) * w;
            for (const k of ['gaze.x', 'gaze.y']) if (k in ch) ch[k] *= 1 - w;
            look = [look[0] * (1 - w) + (within((attention.yaw - turned) * GAZE_PER_RAD.yaw, reach) - faced * GAZE_PER_RAD.yaw) * w, look[1] * (1 - w) + attention.gy * w];
          } else {
            const w = attention.length === Infinity ? smooth(Math.min(attention.t / 0.4, 1)) : Math.sin(Math.PI * Math.min(1, u * 1.6)) ** 2 * (u < 0.6 ? 1 : 1 - (u - 0.6) / 0.4);
            // lying, a yaw would roll the body over in bed
            if (!walker.moving && character.poseState.kind !== 'lie') add('body.yaw', yaw * w);
            ch['gaze.x'] = ch['gaze.x'] * (1 - w) + attention.gx * w;
            ch['gaze.y'] = ch['gaze.y'] * (1 - w) + attention.gy * w;
          }
        }
      }
      if (follow) {
        const near = 1 - Math.exp(-dt / 0.1);
        faced += (facing - faced) * near;
        lifted += (lifting - lifted) * near;
        add('body.yaw', faced);
        add('head.pitch', lifted);
      }
      if (flow) for (const [k, v] of Object.entries(flow.pose(errand ? 'none' : followsUpTo(), character.poseState.kind === 'seat', dt))) add(k, v);
      if (follow) {
        follow.update({ yaw: look[0] / GAZE_PER_RAD.yaw, pitch: -look[1] / GAZE_PER_RAD.pitch }, mayFollow(), dt);
        for (const [k, v] of Object.entries(follow.channels)) add(k, v);
        add('gaze.x', within(look[0] - follow.total('yaw') * GAZE_PER_RAD.yaw, 1));
        add('gaze.y', within(look[1] + follow.total('pitch') * GAZE_PER_RAD.pitch, 1));
      }
      if (moodNow?.expr && awake && (!anim.action || keeping()) && !anim.gesturing && !walker.moving && !attention) {
        for (const [key, val] of Object.entries(moodNow.expr)) {
          if (key === 'blush.boost') add(key, val);
          else if (ch[key] === undefined) ch[key] = val;
        }
      }
      pose(ch, dt);
      last = ch;
    },
    /** Poses the rig and the props at these channel values. */
    pose,
    /** The channel values of the last frame. */
    get channels() { return last; },
  };
}
