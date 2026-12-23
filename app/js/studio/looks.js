// Looks: for each time of day the gain and colour of the baked light layers, the sky and the film.
// Weather and season mix towards other values by their share.
import * as THREE from 'three';

const mixHex = (a, b, k) => `#${new THREE.Color(a).lerp(new THREE.Color(b), k).getHexString()}`;

/** { light: { layer: { color: [hex, k], scale, on: [hex, gain] } }, glow: { group: +n }, sky: { key: [hex, k], cover: +n, gain: scale }, film: { exposure: scale, saturation: scale } } */
function apply(L, mods, w) {
  if (!mods || w <= 0) return L;
  const s = (v) => 1 + ((v ?? 1) - 1) * w;
  const light = { ...L.light };
  // "sun" is whichever layer has the sun of this look
  const change = Object.entries(mods.light ?? {}).map(([n, m]) => [n === 'sun' ? L.sunLayer : n, m]);
  for (const [n, m] of change) if (light[n]) light[n] = [m.color ? mixHex(light[n][0], m.color[0], m.color[1] * w) : light[n][0], light[n][1] * s(m.scale)];
  // `on` lights a layer the look leaves out, or adds to it
  for (const [n, m] of change) if (m.on) light[n] = [light[n]?.[0] ?? m.on[0], (light[n]?.[1] ?? 0) + m.on[1] * w];
  const glow = { ...L.glow };
  for (const [k, v] of Object.entries(mods.glow ?? {})) glow[k] = (glow[k] ?? 0) + v * w;
  const sky = { ...L.sky };
  for (const [k, m] of Object.entries(mods.sky ?? {})) {
    if (k === 'cover') sky.cover = Math.min(1, sky.cover + m * w);
    else if (typeof m === 'number') sky[k] = (sky[k] ?? 1) * s(m);
    else sky[k] = mixHex(sky[k], m[0], m[1] * w);
  }
  const film = { ...L.film };
  for (const [k, m] of Object.entries(mods.film ?? {})) film[k] *= s(m);
  return { ...L, light, glow, sky, film };
}

/** The looks with every `like` filled in: such a look is another one with a sun and a light of its own; what it
    says of sky, glow and film is laid over the other's, and the other's seasons and weather are its own too. */
export function expandLooks(looks) {
  return Object.fromEntries(Object.entries(looks).map(([name, L]) => {
    const B = L.like && looks[L.like];
    return [name, B ? { ...B, ...L, glow: { ...B.glow, ...L.glow }, sky: { ...B.sky, ...L.sky }, film: { ...B.film, ...L.film } } : L];
  }));
}

export function composeLook(pack, looks, name, sky) {
  let L = looks[name];
  if (!sky) return L;
  const S = pack.seasons?.[sky.season], as = L.like ?? name;
  L = apply(apply(L, S?.['*'], 1), S?.[as], 1);
  for (const [k, w] of Object.entries(sky.shares)) L = apply(apply(L, pack.weather?.[k]?.['*'], w), pack.weather?.[k]?.[as], w);
  return L;
}
