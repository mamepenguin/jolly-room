// What a clip can move: the channels of a body, told in rig.js.
const BODY = ['x', 'y', 'z', 'roll', 'pitch', 'yaw'];
const OTHER = ['eyes.open', 'eyes.lid', 'eyes.wink', 'gaze.x', 'gaze.y', 'mouth.open', 'eyes.happy', 'eyes.serious', 'mouth.sad', 'mouth.grin', 'blush.boost'];

export const BEND_AXES = ['pitch', 'roll', 'yaw'];
export const zonesOf = (R) => Object.entries(R.bends ?? {}).filter(([name]) => name !== 'arms');

/** Throws on a "rig.bends" that cannot be used; a rig without one is fine. */
export function checkBends(R, where) {
  if (R.bends === undefined) return;
  const at = `${where}.bends`;
  if (!Number.isFinite(R.bends?.arms)) throw new Error(`${at}.arms is a height (m)`);
  if (!zonesOf(R).length) throw new Error(`${at} needs a zone`);
  for (const [zone, spec] of zonesOf(R)) {
    if (R.parts[zone] || ['body', ...OTHER.map((c) => c.split('.')[0])].includes(zone)) throw new Error(`${at}.${zone}: the name is taken by other channels`);
    if (!(Number.isFinite(spec?.from) && Number.isFinite(spec.to) && spec.from < spec.to)) throw new Error(`${at}.${zone}: "from" and "to" are heights, "from" the lower`);
    for (const axis of BEND_AXES) {
      const a = spec[axis];
      if (!(Array.isArray(a) && a.length === 2 && a.every(Number.isFinite) && a[0] <= 0 && a[1] >= 0)) throw new Error(`${at}.${zone}.${axis} is [min, max] with 0 between`);
    }
  }
}

/** What a clip may add to a leg that stands on the floor (rig.js). */
const ON_FLOOR = ['x', 'z', 'up', 'turn', 'tip'];

/** How far each arm goes with the head (rig.js), left and right. */
export const ridesOf = (R) => (R.walk?.arms ?? []).map((arm) => `${arm.split('.')[0]}.ride`);

/** Every channel a behaviour pack may write for a character pack's "rig". */
export const channelsOf = (R) => [...BODY.map((k) => `body.${k}`), ...OTHER,
  ...Object.entries(R.parts).flatMap(([part, spec]) => Object.keys(spec.axes).map((axis) => `${part}.${axis}`)),
  ...(R.walk?.legs ?? []).flatMap((leg) => ON_FLOOR.map((c) => `${leg.split('.')[0]}.${c}`)),
  ...ridesOf(R), ...zonesOf(R).flatMap(([zone]) => BEND_AXES.map((axis) => `${zone}.${axis}`)), ...(R.absent ?? [])];
