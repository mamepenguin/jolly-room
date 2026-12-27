// A bird's visit: it flies in from the sky, sits a while and flies off. From the time alone, without drawing.

const lerp = (a, b, t) => a + (b - a) * t;
const clamp = (v) => Math.min(1, Math.max(0, v));
const smooth = (t) => { const x = clamp(t); return x * x * (3 - 2 * x); };
const add = (a, b, k = 1) => a.map((v, i) => v + b[i] * k);
const bezier = (p, t) => p[0].map((_, i) => (1 - t) ** 3 * p[0][i] + 3 * (1 - t) ** 2 * t * p[1][i] + 3 * (1 - t) * t * t * p[2][i] + t ** 3 * p[3][i]);

export const FLY_IN = 3.4, FLY_OUT = 2.6;
const HOP = 0.26, START = 0.45;

/**
 * @param {{ at: number[], out: number[], along: number[], yaw: number, stay: number, random: () => number }} how
 *   at: the point it stands on; out: level, away from the room; along: level, the way of the wall that is nearer the
 *   viewer; yaw: rad, the way it faces sitting; stay: s
 * @returns {{ at: (t: number) => object|null, leave: (t: number) => void, poke: (t: number) => void }}
 *   at: { stage: 'in'|'sit'|'out', position, yaw, pose }, null once gone; leave: it flies off now; poke: it starts at a tap
 */
export function makeVisit({ at, out, along, yaw, stay, random }) {
  const up = [0, 1, 0];
  const off = (o, u, a) => add(add(add(at, out, o), up, u), along, a);
  const came = [off(5.2, 2.3, 1.2), off(3.2, 1.0, 1.6), off(1.0, 0.75, 0.5), at];
  const left = [at, off(0.7, 0.75, -0.3), off(2.4, 1.0, -1.3), off(6, 2.9, -2.6)];
  let poked = -Infinity;
  // what it does while it sits: looks about, hops along the wall and turns
  const acts = [];
  let side = 0;
  for (let t = 0.7; t < stay - 0.8;) {
    const hop = random() < 0.45, to = hop ? (Math.abs(side) > 0.12 ? 0 : (random() < 0.5 ? -1 : 1) * lerp(0.1, 0.17, random())) : side;
    acts.push({ t, hop, from: side, to, turn: lerp(-0.9, 0.9, random()), tilt: random() < 0.35 ? lerp(0.25, 0.45, random()) * (random() < 0.5 ? -1 : 1) : 0, nod: lerp(-0.15, 0.3, random()), body: hop ? lerp(-0.35, 0.35, random()) : null });
    side = to;
    t += lerp(0.6, 1.7, random());
  }
  const heading = (path, t) => { const a = bezier(path, Math.max(0, t - 0.01)), b = bezier(path, Math.min(1, t + 0.01)); return Math.atan2(b[0] - a[0], b[2] - a[2]); };
  const turned = (a, b, k) => a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * k;
  // small birds beat their wings in bursts and dart on with them closed in between
  const beat = (t, on) => ({ flap: on * (0.15 + 0.95 * Math.sin(t * 2 * Math.PI * 7)), spread: lerp(0.45, 1, on) });
  const burst = (t) => smooth((Math.sin(t * 2 * Math.PI * 1.15) + 0.55) * 1.8);

  function sitting(s) {
    let now = { turn: 0, tilt: 0, nod: 0 }, was = now, body = yaw, bodyWas = yaw, k = 1, act = null;
    for (const a of acts) {
      if (a.t > s) break;
      was = now; bodyWas = body; now = a; act = a;
      if (a.body !== null) body = yaw + a.body;
      k = smooth((s - a.t) / 0.13);
    }
    const hopping = act?.hop ? clamp((s - act.t) / HOP) : 1;
    const place = act ? lerp(act.from, act.to, smooth(hopping)) : 0;
    const settle = Math.max(0, 1 - s / 0.5);
    return {
      position: add(add(at, along, place), up, hopping < 1 ? 0.055 * Math.sin(Math.PI * hopping) : 0),
      yaw: lerp(bodyWas, body, act?.hop ? smooth(hopping) : 1),
      pose: { spread: settle * 0.6, flap: settle * 0.6, fan: settle * 0.7, turn: lerp(was.turn, now.turn, k), tilt: lerp(was.tilt, now.tilt, k), nod: lerp(was.nod, now.nod, k),
        squash: 0.07 * settle * Math.cos(s * 16) + (hopping < 1 ? -0.05 * Math.sin(Math.PI * hopping) : 0) + 0.008 * Math.sin(s * 5), pitch: 0.12 * settle },
    };
  }

  // wings half out and a jump on the spot
  function startled(now, s) {
    if (s < 0 || s > START) return now;
    const k = Math.sin(Math.PI * s / START);
    return { ...now, position: add(now.position, up, 0.09 * k), pose: { ...now.pose, spread: Math.max(now.pose.spread, 0.75 * k), flap: 0.7 * Math.sin(s * 2 * Math.PI * 9) * k, fan: k } };
  }

  return {
    leave(t) { stay = Math.min(stay, Math.max(0.6, t - FLY_IN)); },
    poke(t) { poked = t; },
    at(t) {
      if (t < 0 || t > FLY_IN + stay + FLY_OUT) return null;
      if (t < FLY_IN) {
        const u = t / FLY_IN, p = 1 - (1 - u) ** 1.7, brake = smooth((u - 0.72) / 0.22), end = smooth((u - 0.86) / 0.14);
        const { flap, spread } = beat(t, Math.max(burst(t), brake));
        const position = add(bezier(came, p), up, 0.09 * Math.sin(t * 2 * Math.PI * 1.15) * (1 - brake));
        return { stage: 'in', position, yaw: turned(heading(came, Math.min(p, 0.97)), yaw, end), pose: { spread: lerp(spread, 0.8, end), flap, fan: brake, pitch: brake * 0.75 * (1 - end * 0.8), nod: brake * 0.35 * (1 - end), tuck: 1 - brake } };
      }
      if (t < FLY_IN + stay) return { stage: 'sit', ...startled(sitting(t - FLY_IN), t - poked) };
      const s = t - FLY_IN - stay, u = s / FLY_OUT, last = sitting(stay), p = u ** 1.6;
      const { flap, spread } = beat(s, Math.max(burst(s), 1 - smooth((s - 0.7) / 0.4)));
      const crouch = Math.sin(Math.PI * clamp(s / 0.16));
      const path = [last.position, ...left.slice(1)];
      return { stage: 'out', position: bezier(path, p), yaw: turned(last.yaw, heading(path, Math.max(0.05, p)), smooth(s / 0.45)), pose: { spread: spread * smooth(s / 0.14), flap, fan: 1 - u, pitch: 0.5 * (1 - smooth(u * 2)) * smooth(s / 0.15), squash: 0.16 * crouch, tuck: smooth((s - 0.12) / 0.25) } };
    },
  };
}
