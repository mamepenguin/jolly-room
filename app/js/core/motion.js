// Idle motions from the behaviour pack, as an offset from the character's resting place.
//   { "type": "bob", "amplitude": m, "speed": rad/s }   up and down

const MOTIONS = {
  bob: (m, t, out) => { out.y += Math.sin(t * m.speed) * m.amplitude; },
};

export function idleOffset(idle, t) {
  const out = { x: 0, y: 0, z: 0 };
  for (const m of idle ?? []) {
    const run = MOTIONS[m.type];
    if (!run) throw new Error(`idle motion "${m.type}": not one of ${Object.keys(MOTIONS).join(', ')}`);
    run(m, t, out);
  }
  return out;
}
