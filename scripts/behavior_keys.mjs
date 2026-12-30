// Every key a behaviour pack may have. The page passes over a key it does not know, so a slip in one changes nothing and says nothing.

const any = true;                                   // a value, or a table another check looks into
const each = (inside) => ({ '*': inside });         // a table whose keys are names
const LINES = { text: any, when: any };
const ANGLE = { azimuthDeg: any, elevationDeg: any, when: any };
const ACTIONS = { every: any, pick: any };
const LINGER = { clip: any, weight: any, for: any, every: any, rest: any, pick: any };
const MOTION = { loop: any, gaze: any, sway: any, twitch: any, random: any, actions: ACTIONS, linger: LINGER, layers: { clip: any, weight: any, for: any, rest: any, when: any } };
const SAID = { chance: any, lines: LINES };
const REACTION = { id: any, when: any, clip: any, lines: LINES };
const ITEM = { id: any, kind: any, label: any, when: any, clip: any, lines: LINES, buff: any, activity: any, way: any, minutes: any };
const PLACE = { id: any, label: LINES, pose: any, at: any, roomState: any, soon: any, close: ANGLE };
const WAY = { ...PLACE, effects: any, motion: MOTION, arrive: SAID, tap: { clip: any, pet: any, lines: LINES }, uses: any, like: any, prefer: { when: any, times: any } };

export const KEYS = {
  id: any, extends: any, preset: any,
  activities: { ...PLACE, endLabel: any, away: any, ways: WAY },
  autonomy: { intervalMin: any, protected: any, repeatFactor: any, choices: { activity: any, way: any, weight: any, label: any, when: any, moodBoost: any, weatherBoost: any } },
  day: {
    slot: any, noise: any, stayMax: any, needs: each({ start: any, perHour: any }), must: { activity: any, window: any },
    choices: each({ window: any, length: any, until: any, base: any, wants: any, weather: any, weatherChance: any, effects: any, once: any, due: any, chance: any, after: any, requires: any, when: any }),
  },
  idle: { type: any, amplitude: any, speed: any },
  interactions: { asleep: { mumble: ITEM, wake: ITEM }, character: ITEM, targets: each(ITEM) },
  memories: {
    fit: any, old: any, keep: any, gestures: any, tap: { clip: any, skip: any }, ask: { label: any, clip: any },
    talk: { activities: any, every: any, chance: any, quiet: any }, visit: { errand: any, activities: any, every: any, chance: any },
  },
  moods: {
    default: any, moods: each({ label: any, icon: any, blinkScale: any, swayScale: any, expr: any }), buffs: each({ label: any, mood: any, weight: any, minutes: any, reason: any }),
    weatherBuffs: { sunny: any, cloudy: any, rain: any, snow: any, asleep: any }, activityBuffs: any, eventBuffs: { pet: any, react: any, recall: any },
  },
  motion: {
    clips: each({ length: any, loop: any, fade: any, wide: any, keep: any, stow: any, marks: any, with: any, follow: any, look: { x: any, y: any, viewer: any }, alive: each({ base: any, waves: any }), tracks: each({ base: any, waves: any }), unbent: each({ base: any, waves: any }) }),
    activities: each(MOTION),
    errands: each({ at: any, pose: any, clip: any, loop: any, close: ANGLE, carry: any, stow: any, back: any, stay: any, first: any, every: any, pick: any }),
    props: each({ role: any, hand: any, held: any, turn: any, single: { hand: any, held: any, grip: any }, parts: any }),
    random: { every: any, pick: any, skip: any },
    going: { every: any, pick: any },
    micro: { blink: { every: any, length: any, double: any }, gaze: { every: any, x: any, y: any, viewer: any }, sway: { roll: any, yaw: any, period: any, yawPeriod: any }, twitch: { every: any, amount: any, length: any } },
    follow: { free: any, head: any, spine: any, lag: any },
    flow: { over: any, next: any, settle: { head: any, spine: any, legs: any } },
    walk: { speed: any, stepRate: any, ease: any, turnRate: any, legSwing: any, armSwing: any, roll: any, twist: any, bounce: any, sink: any, lift: any, elbow: any, tall: any, steps: { angle: any, time: any, lift: any }, door: { speed: any, reach: any, fold: any }, quilt: { reach: any, step: any, seat: any, back: any }, run: { speed: any, stepRate: any, ease: any, legSwing: any, armSwing: any, roll: any, twist: any, bounce: any, sink: any, lift: any, lean: any, min: any, odds: any }, hop: { time: any, height: any, sink: any, settle: any }, join: { lead: any, turnRate: any, slide: any, lean: any, headTurn: any } },
  },
  outings: {
    activity: any, hours: any, minutes: any, short: { when: any, minutes: any }, empty: any, home: LINES, carry: { slot: any, clip: any, far: any, show: any },
    places: { id: any, label: any, going: any, leave: LINES, stories: LINES, finds: { id: any, shape: any, name: any, weight: any, when: any, text: any, back: LINES, lines: LINES } },
  },
  birds: {
    errand: any, hours: any, when: any, visits: any, minutes: any, watch: any, bye: any, call: { after: any, clip: any, lines: LINES },
    kinds: { id: any, shape: any, weight: any, when: any, notice: LINES, lines: LINES },
  },
  parcels: {
    activity: any, hours: any, after: any, wait: any, knock: LINES, guess: LINES, open: LINES,
    carry: { box: any, bring: any, tuck: any, loop: any, open: any, pack: any, slot: any, clip: any, far: any, show: any },
  },
  reactions: { character: { ...REACTION, pet: any }, targets: each(REACTION), arrive: each(SAID), leave: each(SAID), actions: each(SAID), bubbleSeconds: any },
  roles: any,
  words: each(any),
  screen: { chat: { from: any, text: any } },
};

const bare = (k) => k.replace(/(?<=.)[+-]$/, '');

/** How many letters make one word the other. */
function apart(a, b) {
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) row = row.reduce((out, _, j) => [...out, j ? Math.min(out[j - 1] + 1, row[j] + 1, row[j - 1] + (a[i - 1] !== b[j - 1])) : i], []);
  return row.at(-1);
}

/** The keys of a pack, as it is written, that nothing reads: [{ at, like }], like: the known key it is nearest to. */
export function unknownKeys(v, known = KEYS, at = '') {
  if (known === any || v === null || typeof v !== 'object') return [];
  if (Array.isArray(v)) return v.flatMap((x, i) => (Array.isArray(x) ? [] : unknownKeys(x, known, `${at}[${x?.id ?? x?.clip ?? i}]`)));
  return Object.entries(v).flatMap(([k, w]) => {
    const here = at ? `${at}.${k}` : k, inside = known['*'] ?? known[bare(k)];
    if (inside) return k.endsWith('-') && k.length > 1 ? [] : unknownKeys(w, inside, here);
    const near = Object.keys(known).map((n) => [apart(bare(k), n), n]).sort(([a], [b]) => a - b)[0];
    return [{ at: here, like: near && near[0] <= 2 ? near[1] : null }];
  });
}
