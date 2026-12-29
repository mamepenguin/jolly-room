// What the body and the arms do as the legs walk.

/**
 * The gait of a pack without "walk.steps": the legs swing with the body, by the phase of the walk.
 * @param limbs  { legs: [left, right], arms: [left, right] } channels
 * @param ph  rad, a step to every pi;  k: 0-1, how much of it
 */
export function gaitChannels(gait, limbs, ph, k) {
  const s = Math.sin(ph), c = Math.cos(ph);
  return {
    // each leg forward as the arm on its side goes back
    [limbs.legs[0]]: gait.legSwing * s * k,
    [limbs.legs[1]]: -gait.legSwing * s * k,
    // the leg on its way forward is off the floor
    [`${limbs.legs[0].split('.')[0]}.up`]: (gait.lift ?? 0) * Math.max(0, c) ** 2 * k,
    [`${limbs.legs[1].split('.')[0]}.up`]: (gait.lift ?? 0) * Math.max(0, -c) ** 2 * k,
    [limbs.arms[0]]: -gait.armSwing * s * k,
    [limbs.arms[1]]: gait.armSwing * s * k,
    'body.roll': gait.roll * c * k,
    'body.yaw': gait.twist * s * k,
    'body.pitch': (gait.lean ?? 0) * k,
    // the legs are furthest apart at |s| = 1 (a foot lands) and pass at s = 0 (one leg carries
    // the body): up and leaning over that leg as they pass, down a little as the foot lands
    'body.y': (gait.bounce * c * c - gait.sink * s ** 6) * k,
  };
}

const LATE = 0.14;   // of a step, the forearm after the arm
const INWARD = 0.6;  // of the bend: the hand comes before the belly, not straight ahead
const TRAIL = 0.09;  // rad of the arms for every rad/s the body turns: they come after it
const AHEAD = 0.65;  // of the swing back, how far an arm swings forward, where the elbow bends
const CLOSE = 0.13;  // rad the arms are kept in on the way: the passages between the furniture are no wider than arms that hang

/**
 * The same over feet that stand on the floor (feet.js).
 * gait.tall? m the hips are carried higher than standing, which shows the legs.
 * @param c  steps since the left foot came down, 0-2: the right one comes down at 1
 * @param drag  rad/s, how fast the body turns as the arms feel it
 * @param arms  the same as c, for the arms: a foot put down in a hurry does not hurry them
 * @param wide  0-1, how far they swing
 */
export function carriedChannels(gait, limbs, c, k, drag = 0, arms = c, wide = 1) {
  const swing = Math.cos(Math.PI * arms), after = Math.cos(Math.PI * (arms - LATE)), out = {};
  limbs.arms.forEach((lift, i) => {
    const arm = lift.split('.')[0], elbow = arm.replace('arm', 'elbow'), side = i ? 1 : -1;
    out[lift] = gait.armSwing * side * swing * (side * swing > 0 ? AHEAD : 1) * k * wide - side * TRAIL * drag;
    out[`${arm}.out`] = -CLOSE * k + Math.abs(drag) * TRAIL / 2;
    const ahead = Math.max(0, side * after), bent = (gait.elbow ?? 0) * (0.25 + 0.75 * ahead * ahead * (2 - ahead) * wide) * k;   // begins to bend from rest
    out[`${elbow}.bend`] = bent;
    out[`${elbow}.in`] = bent * INWARD;
  });
  // lowest as it takes the weight, just after a foot is down
  const rise = ((gait.tall ?? 0) + gait.bounce * (0.5 - 0.5 * Math.cos(2 * Math.PI * (c - 0.12))) - gait.sink) * k;
  for (const leg of limbs.legs) out[`${leg.split('.')[0]}.rise`] = Math.max(0, rise);
  return {
    ...out,
    // over the foot that carries it
    'body.roll': -gait.roll * Math.sin(Math.PI * c) * k,
    'body.yaw': gait.twist * Math.cos(Math.PI * c) * k,
    'body.pitch': (gait.lean ?? 0) * k,
    'body.y': rise,
  };
}
