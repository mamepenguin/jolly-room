// The birds, each by its measures in cm and its colours; birds.js makes them. A body in winter plumage: puffed up, with little neck.
import * as THREE from 'three';
import { step } from './plumage.js';

const named = new Map();
export const hue = (c) => { if (!named.has(c)) named.set(c, new THREE.Color(c)); return named.get(c); };
/** A colour laid on in coats: coats(base, [colour, how much 0-1], ...). */
export const coats = (base, ...over) => over.reduce((c, [k, a]) => c.lerp(hue(k), THREE.MathUtils.clamp(a, 0, 1)), hue(base).clone());
/** Within an oval of half axes r round c, on both sides of the head. */
const oval = (h, c, r, soft = 0.12) => 1 - step(1 - soft, 1 + soft, Math.hypot((Math.abs(h.x) - c[0]) / r[0], (h.y - c[1]) / r[1], (h.z - c[2]) / r[2]));

/** A wing k times as large as a sparrow's, folded and open, from the colours of its rows of feathers. */
const wingOf = (k, C, { open, ...more }) => ({
  primary: { n: 7, a: [2.2 * k, -0.65 * k], b: [7 * k, -0.05 * k], step: [-0.4 * k, 0.02], width: 0.62 * k, colour: C.primary },
  secondary: { n: 6, a: [1.6 * k, -0.65 * k], b: [5 * k, -0.5 * k], step: [-0.12, 0.17 * k], width: 0.72 * k, colour: C.secondary },
  tertial: { n: 3, a: [1.7 * k, 0.35 * k], b: [4.8 * k, 0.4 * k], step: [-0.6 * k, 0.22 * k], width: 1.05 * k, colour: C.tertial },
  greater: { n: 9, a: [k, -0.9 * k], long: 1.6 * k, across: 1.95 * k, width: 0.62 * k, colour: C.greater },
  median: { n: 7, a: [0.45 * k, -0.75 * k], long: k, across: 1.7 * k, width: 0.6 * k, colour: C.median },
  lesser: { rows: 3, n: 7, a: [-0.45, -0.6 * k], long: 0.7 * k, across: 1.25 * k, width: 0.5 * k, colour: C.lesser },
  scapular: { a: [0.65 * k, 1.4 * k], long: 1.35 * Math.max(1, k), width: 0.76 * Math.max(1, k), plain: C.scapular, colour: C.marked ?? C.scapular },
  open: { arm: 2.6 * k, primary: 6.4 * k, secondary: 4 * k, width: 1.25 * k, out: 1.5, ...open },
  ...more,
});
// over 1: under the warm light of the room #ffffff comes out cream
const SNOW = new THREE.Color(1.02, 1.14, 1.42);
/** 0-1, another for every feather but the same each time. */
const chance = (t, a) => { const x = Math.sin(a * 127.1 + t * 911.7) * 43758.5; return x - Math.floor(x); };

export const REAL = {
  suzume: {
    scale: 0.031,
    line: [[-4.3, 1.9, 0.45, 0.35, 0.35], [-3.5, 2.15, 1.2, 0.8, 0.9], [-2.3, 2.6, 2.1, 1.5, 1.7], [-1.0, 3.15, 2.65, 1.95, 2.3], [0.15, 3.9, 2.65, 2.0, 2.45], [0.95, 4.8, 2.25, 1.75, 2.1], [1.45, 5.6, 1.78, 1.5, 1.65], [2.0, 6.25, 1.5, 1.35, 1.35], [2.7, 6.55, 1.22, 1.05, 1.1], [3.3, 6.5, 0.62, 0.5, 0.55]],
    head: { from: 0.58, to: 0.76, pivot: [1.5, 5.6], at: [2.25, 6.3], r: 1.45 }, centre: [-0.3, 3.4], lean: 0.45, up: 0.27, low: 0.72,
    size: (t) => (t > 0.86 ? 0.24 : t > 0.68 ? 0.3 : t > 0.58 ? 0.4 : 0.52),
    look(t, a, p, h) {
      const back = Math.cos(a), under = step(0.3, 0.0, back), soft = Math.max(under, step(0.55, 0.62, t));
      const cap = step(-0.03, 0.09, h.y - 0.2 + step(0.2, -0.8, h.z) * 0.5);
      const face = coats('#e4e6ea', ['#5a3a34', cap], ['#14100f', oval(h, [0.85, 0.06, 0.1], [0.5, 0.09, 0.4]) * 0.6], ['#14100f', oval(h, [0.45, 0.1, 0.72], [0.55, 0.22, 0.36])], ['#14100f', oval(h, [0.95, -0.24, -0.1], [0.6, 0.17, 0.36])], ['#14100f', oval(h, [0, -0.62, 0.55], [0.36, 0.56, 0.7])]);
      const side = step(0.35, 0.8, Math.abs(Math.sin(a)));
      const trunk = coats('#7d6140', ['#b3b5bb', under], ['#8e7f69', side * under * step(0.68, 0.5, t) * 0.8], ['#8a7c66', under * step(0.2, 0.05, t) * 0.6]);
      const k = step(0.61, 0.67, t), color = trunk.lerp(face, k);
      // a white collar goes round behind the brown of the nape
      color.lerp(hue('#e4e6ea'), step(0.05, 0.02, Math.abs(t - 0.655)) * step(0.97, 0.7, back) * step(-0.5, 0.0, back) * 0.95);
      const mantle = soft < 0.3 && t < 0.6;
      return { color, streak: mantle && back > 0.45 && t > 0.3 && Math.sin(a * 21) > 0.1 ? hue('#120c09') : null, tip: mantle ? hue('#957650') : null, soft, loose: soft > 0.5 ? (t < 0.5 ? 0.3 : 0.08) : 0.1 };
    },
    eye: { r: 0.25, at: [2.84, 6.58], color: '#1d0f08', lid: '#2c2522' },
    beak: { at: [3.05, 6.36], long: 1.42, deep: 0.6, wide: 0.56, drop: 0.1, full: 0.85, color: '#4b4846', under: '#1c1918', pale: '#6d6964' },
    wing: {
      from: [0.95, 5.25], to: [-4.7, 1.95],
      primary: { n: 7, a: [2.2, -0.65], b: [7.0, -0.05], step: [-0.4, 0.02], width: 0.62, colour: (u, v) => coats('#33261f', ['#b08a60', step(0.75, 0.95, -v) * 0.9], ['#8a5f3c', step(0.5, 0.2, u) * 0.4]) },
      secondary: { n: 6, a: [1.6, -0.65], b: [5.0, -0.5], step: [-0.12, 0.17], width: 0.72, colour: (u, v) => coats('#30231c', ['#a5794a', step(0.35, 0.8, -v)]) },
      tertial: { n: 3, a: [1.7, 0.35], b: [4.8, 0.4], step: [-0.6, 0.22], width: 1.05, colour: (u, v) => coats('#1d1410', ['#7f5d3b', step(0.4, 0.85, Math.abs(v))], ['#ab9372', step(0.88, 0.99, Math.max(Math.abs(v), u))]) },
      greater: { n: 9, a: [1.0, -0.9], long: 1.6, across: 1.95, width: 0.62, colour: (u, v) => coats('#1d1410', ['#7a5335', step(0.3, 0.8, Math.abs(v))], ['#dcd3c2', step(0.88, 0.96, u)]) },
      median: { n: 7, a: [0.45, -0.75], long: 1.0, across: 1.7, width: 0.6, colour: (u, v) => coats('#17100d', ['#6c4731', step(0.6, 0.2, u)], ['#e2ddd3', step(0.72, 0.84, u)]) },
      lesser: { rows: 3, n: 7, a: [-0.45, -0.6], long: 0.7, across: 1.25, width: 0.5, colour: (u, v) => coats('#654430', ['#7f5c3d', step(0.6, 1, u) * 0.7]) },
      scapular: { a: [0.65, 1.4], long: 1.35, width: 0.62, plain: (u) => coats('#7d6140', ['#957650', step(0.8, 1, u)]), colour: (u, v) => coats('#7d6140', ['#120c09', step(0.6, 0.25, Math.abs(v)) * step(0.15, 0.4, u) * step(0.95, 0.8, u)], ['#957650', step(0.86, 1, u)]) },
      open: { arm: 2.6, primary: 6.4, secondary: 4.0, width: 1.25, out: 1.55 },
    },
    tail: { at: [-3.8, 2.3], long: 5.0, width: 0.72, drop: 0.12, notch: 0.35, colour: (s, u, v) => coats('#4d3d31', ['#a98a66', step(0.7, 0.98, Math.abs(v)) * 0.8]) },
    leg: { hip: [-0.3, 1.5], heel: [-0.55, 1.15], foot: [0.35, 0.2], apart: 1.05, thick: 0.15, toe: 1.05, color: '#ad8271', thigh: '#a3937a' },
  },
  mejiro: {
    scale: 0.0295,
    line: [[-4.1, 2.2, 0.4, 0.32, 0.32], [-3.3, 2.45, 1.0, 0.7, 0.8], [-2.2, 2.85, 1.75, 1.35, 1.5], [-1.0, 3.4, 2.25, 1.75, 2.05], [0.1, 4.1, 2.3, 1.8, 2.2], [0.9, 4.95, 1.95, 1.55, 1.8], [1.4, 5.75, 1.52, 1.32, 1.42], [1.95, 6.4, 1.3, 1.22, 1.22], [2.55, 6.7, 1.05, 0.93, 0.95], [3.1, 6.65, 0.48, 0.4, 0.43]],
    head: { from: 0.58, to: 0.76, pivot: [1.45, 5.75], at: [2.1, 6.42], r: 1.28 }, centre: [-0.3, 3.6], lean: 0.45, up: 0.2, low: 0.7,
    size: (t) => (t > 0.86 ? 0.2 : t > 0.68 ? 0.26 : t > 0.58 ? 0.36 : 0.48),
    look(t, a, p, h) {
      const back = Math.cos(a), under = step(0.3, 0.0, back), side = step(0.3, 0.85, Math.abs(Math.sin(a)));
      const trunk = coats('#686c22', ['#bcb8b0', under], ['#927d68', side * under * step(0.7, 0.5, t) * 0.75], ['#b3aa38', under * step(0.24, 0.1, t)]);
      const face = coats('#82861c', ['#b3b21c', step(0.0, -0.4, h.y) * step(-0.5, 0.1, h.z)], ['#a3a01e', oval(h, [0, 0.3, 0.8], [0.5, 0.3, 0.4], 0.3) * 0.7], ['#3a3a22', oval(h, [0.5, 0.16, 0.74], [0.4, 0.07, 0.3], 0.4) * 0.6]);
      // the yellow of the throat runs out over the breast in an uneven edge
      const k = step(0.595, 0.68, t + 0.02 * Math.sin(a * 9) + under * 0.02 * Math.cos(a * 5)), soft = Math.max(under, step(0.55, 0.62, t));
      return { color: trunk.lerp(face, k), tip: soft < 0.3 ? hue('#7f8230') : null, soft, loose: soft > 0.5 ? (t < 0.5 ? 0.26 : 0.09) : 0.1 };
    },
    eye: { r: 0.24, at: [2.6, 6.72], color: '#1f100a', lid: '#1c1714', ring: { color: '#eceff2', r: 1.1, thick: 0.3 } },
    beak: { at: [2.92, 6.58], long: 1.4, deep: 0.28, wide: 0.27, drop: 0.1, full: 0.8, hook: 0.28, color: '#33363c', under: '#59616c', pale: '#7b838d' },
    wing: {
      from: [0.85, 5.3], to: [-4.4, 2.2],
      primary: { n: 7, a: [2.0, -0.6], b: [6.3, -0.05], step: [-0.38, 0.02], width: 0.56, colour: (u, v) => coats('#26241d', ['#8a8d3a', step(0.7, 0.95, -v) * 0.9]) },
      secondary: { n: 6, a: [1.5, -0.6], b: [4.6, -0.45], step: [-0.12, 0.16], width: 0.66, colour: (u, v) => coats('#29271e', ['#7f832e', step(0.3, 0.8, -v)]) },
      tertial: { n: 3, a: [1.6, 0.35], b: [4.3, 0.4], step: [-0.55, 0.2], width: 0.95, colour: (u, v) => coats('#45471f', ['#74782b', step(0.2, 0.8, Math.abs(v))]) },
      greater: { n: 9, a: [0.95, -0.82], long: 1.45, across: 1.8, width: 0.56, colour: (u, v) => coats('#3f4120', ['#7a7e2a', step(0.15, 0.75, Math.abs(v))]) },
      median: { n: 7, a: [0.4, -0.7], long: 0.95, across: 1.55, width: 0.55, colour: (u, v) => coats('#5b5f22', ['#7d812b', step(0.4, 1, u)]) },
      lesser: { rows: 3, n: 7, a: [-0.42, -0.55], long: 0.65, across: 1.15, width: 0.46, colour: (u) => coats('#686c22', ['#7f832e', step(0.6, 1, u) * 0.8]) },
      scapular: { a: [0.6, 1.3], long: 1.25, width: 0.58, plain: (u) => coats('#686c22', ['#7f8230', step(0.8, 1, u)]), colour: (u) => coats('#656921', ['#7c7f2e', step(0.8, 1, u)]) },
      open: { arm: 2.3, primary: 5.6, secondary: 3.5, width: 1.12, out: 1.35 },
    },
    tail: { at: [-3.6, 2.5], long: 4.1, width: 0.62, drop: 0.16, notch: -0.2, colour: (s, u, v) => coats('#2b2a20', ['#6f7330', step(0.7, 0.98, Math.abs(v)) * 0.8]) },
    leg: { hip: [-0.3, 1.75], heel: [-0.65, 1.3], foot: [0.3, 0.2], apart: 0.92, thick: 0.115, toe: 0.9, color: '#5d6470', nail: '#8b8f94', thigh: '#a39b8a' },
  },
  tsubame: {
    scale: 0.0295, gloss: 0.3,
    line: [[-4.6, 2.3, 0.4, 0.3, 0.3], [-3.7, 2.65, 0.9, 0.65, 0.75], [-2.4, 3.15, 1.52, 1.2, 1.4], [-1.0, 3.8, 1.98, 1.55, 1.85], [0.2, 4.6, 2.05, 1.6, 1.92], [1.0, 5.5, 1.75, 1.42, 1.62], [1.5, 6.25, 1.44, 1.26, 1.35], [2.05, 6.85, 1.32, 1.16, 1.2], [2.7, 7.05, 1.06, 0.84, 0.92], [3.25, 6.95, 0.5, 0.34, 0.4]],
    head: { from: 0.58, to: 0.76, pivot: [1.5, 6.25], at: [2.2, 6.85], r: 1.28 }, centre: [-0.3, 4.1], lean: 0.45, up: 0.16, low: 1.15,
    size: (t) => (t > 0.86 ? 0.2 : t > 0.68 ? 0.26 : t > 0.58 ? 0.36 : 0.48),
    look(t, a, p, h) {
      const back = Math.cos(a), under = step(0.3, 0.0, back), side = step(0.3, 0.85, Math.abs(Math.sin(a)));
      const trunk = coats('#10162b', ['#cdc5ba', under], ['#b39a80', side * under * 0.35]);
      const face = coats('#10162b', ['#12131c', oval(h, [0.6, 0.12, 0.6], [0.6, 0.16, 0.4], 0.25)], ['#5c3023', oval(h, [0, 0.36, 0.84], [0.5, 0.26, 0.42])], ['#5c3023', oval(h, [0, -0.52, 0.55], [0.72, 0.46, 0.62])]);
      // the dark band across the breast ends in an uneven edge
      const k = step(0.565, 0.6, t + 0.01 * Math.sin(a * 9)), soft = Math.max(under, step(0.55, 0.62, t));
      return { color: trunk.lerp(face, k), tip: soft < 0.3 ? hue('#1c2a4e') : null, soft, loose: soft > 0.5 ? (t < 0.5 ? 0.24 : 0.07) : 0.07 };
    },
    eye: { r: 0.23, at: [2.72, 7.02], color: '#170e0a', lid: '#2b2a2e' },
    beak: { at: [3.08, 6.86], long: 1.0, deep: 0.24, wide: 0.42, drop: 0.08, full: 0.85, hook: 0.3, color: '#17161a', under: '#26231f', pale: '#3b3836' },
    wing: {
      from: [0.95, 5.85], to: [-5.0, 2.45], rise: 0.2,
      primary: { n: 8, a: [2.2, -0.55], b: [9.4, 0.05], step: [-0.52, 0.02], width: 0.62, point: 0.5, colour: (u, v) => coats('#1b1a1e', ['#4a4540', step(0.85, 1, -v) * 0.5]) },
      secondary: { n: 6, a: [1.5, -0.55], b: [5.0, -0.4], step: [-0.12, 0.16], width: 0.68, colour: (u, v) => coats('#1c1c24', ['#2a3558', step(0.3, 0.8, -v) * 0.6]) },
      tertial: { n: 3, a: [1.6, 0.35], b: [4.8, 0.35], step: [-0.6, 0.2], width: 0.95, colour: (u, v) => coats('#191b28', ['#56514c', step(0.88, 1, Math.max(Math.abs(v), u)) * 0.7]) },
      greater: { n: 9, a: [0.95, -0.76], long: 1.5, across: 1.65, width: 0.56, colour: (u, v) => coats('#141724', ['#1b2747', step(0.3, 0.9, Math.abs(v))]) },
      median: { n: 7, a: [0.4, -0.65], long: 0.95, across: 1.45, width: 0.55, colour: (u) => coats('#10162a', ['#1f3158', step(0.5, 1, u) * 0.8]) },
      lesser: { rows: 3, n: 7, a: [-0.42, -0.5], long: 0.65, across: 1.05, width: 0.46, colour: (u) => coats('#10162b', ['#20325a', step(0.6, 1, u) * 0.8]) },
      scapular: { a: [0.6, 1.2], long: 1.25, width: 0.58, plain: (u) => coats('#10162b', ['#1c2a4e', step(0.7, 1, u)]), colour: (u) => coats('#0f1428', ['#1a2747', step(0.7, 1, u)]) },
      open: { arm: 2.2, primary: 8.8, secondary: 3.0, width: 1.1, out: 1.2, pointed: true },
    },
    tail: { at: [-4.05, 2.75], long: 4.4, width: 0.6, drop: 0.02, notch: 1.6, streamer: 4.2, colour: (s, u, v) => coats('#16192a', ['#c9c5bf', Math.abs(s) < 0.95 ? step(0.52, 0.58, u) * step(0.74, 0.68, u) * step(0.9, 0.5, Math.abs(v)) * 0.85 : 0]) },
    leg: { hip: [-0.3, 1.6], heel: [-0.5, 1.1], foot: [0.25, 0.18], apart: 0.72, thick: 0.1, toe: 0.78, color: '#2a2220', nail: '#171313', thigh: '#b8ad9c' },
  },
  joubitaki: {
    scale: 0.0295,
    line: [[-4.2, 2.2, 0.45, 0.35, 0.35], [-3.4, 2.45, 1.15, 0.8, 0.9], [-2.3, 2.9, 2.0, 1.5, 1.7], [-1.0, 3.45, 2.5, 1.9, 2.3], [0.1, 4.2, 2.55, 1.9, 2.45], [0.9, 5.1, 2.15, 1.65, 2.0], [1.4, 5.9, 1.62, 1.36, 1.5], [1.95, 6.5, 1.36, 1.24, 1.24], [2.55, 6.8, 1.08, 0.94, 0.97], [3.1, 6.75, 0.48, 0.4, 0.43]],
    head: { from: 0.58, to: 0.76, pivot: [1.45, 5.85], at: [2.1, 6.5], r: 1.3 }, centre: [-0.3, 3.7], lean: 0.45, up: 0.2, low: 0.35,
    size: (t) => (t > 0.86 ? 0.2 : t > 0.68 ? 0.26 : t > 0.58 ? 0.36 : 0.48),
    look(t, a, p, h) {
      const back = Math.cos(a), under = step(0.3, 0.0, back), soft = Math.max(under, step(0.55, 0.62, t));
      const trunk = coats('#17161a', ['#a9571c', step(0.3, 0.2, t)], ['#a9571c', under], ['#b3813c', under * step(0.5, 0.2, t) * 0.8]);
      const cap = step(0.24, 0.36, h.y + step(0.15, -0.7, h.z) * 0.62);
      const face = coats('#121115', ['#93a5cc', cap], ['#b2c2e4', cap * step(0.25, -0.2, h.y) * 0.6]);
      const k = step(0.62, 0.65, t + 0.006 * Math.sin(a * 11));
      return { color: trunk.lerp(face, k), tip: soft < 0.3 && t > 0.3 ? hue('#2c2a2f') : null, soft, loose: soft > 0.5 ? (t < 0.5 ? 0.32 : 0.08) : 0.1 };
    },
    eye: { r: 0.24, at: [2.62, 6.78], color: '#150c08', lid: '#26242a' },
    beak: { at: [2.93, 6.66], long: 1.25, deep: 0.26, wide: 0.26, drop: 0.06, full: 0.78, hook: 0.25, color: '#17161a', under: '#1c1b1f', pale: '#35333a' },
    wing: wingOf(0.92, {
      primary: (u, v) => coats('#1d1a1a', ['#4a3b30', step(0.8, 1, -v) * 0.7]),
      secondary: (u, v) => coats('#1b191a', ['#e6eeff', step(0.3, 0.34, u) * step(0.6, 0.53, u)], ['#40352d', step(0.8, 1, -v) * step(0.6, 0.65, u) * 0.6]),
      tertial: (u, v) => coats('#1b191b', ['#4a3d33', step(0.85, 1, Math.max(Math.abs(v), u)) * 0.6]),
      greater: (u) => coats('#17161a', ['#2c2a2f', step(0.7, 1, u)]), median: (u) => coats('#17161a', ['#2c2a2f', step(0.7, 1, u)]),
      lesser: (u) => coats('#17161a', ['#2c2a2f', step(0.6, 1, u)]), scapular: (u) => coats('#17161a', ['#2c2a2f', step(0.7, 1, u)]),
    }, { from: [0.85, 5.4], to: [-4.5, 2.25], open: { out: 1.45 } }),
    tail: { at: [-3.7, 2.5], long: 4.6, width: 0.66, drop: 0.14, notch: 0, colour: (s, u, v) => (Math.abs(s) < 0.3 ? coats('#2a1c16', ['#8a4a20', step(0.7, 1, Math.abs(v))]) : coats('#a4531b', ['#5c3018', step(0.85, 1, u) * 0.5])) },
    leg: { hip: [-0.3, 2.1], heel: [-0.7, 1.55], foot: [0.3, 0.2], apart: 0.95, thick: 0.105, toe: 0.9, color: '#1c1a1b', nail: '#111011', thigh: '#a97a3c' },
  },
  karasu: {
    scale: 0.043, gloss: 0.1, throat: { from: [2.45, 4.4], to: [3.46, 6.88], wide: [1.4, 0.4], full: 0.18, run: 0.46 },
    line: [[-5.0, 2.5, 0.5, 0.4, 0.4], [-4.0, 2.9, 1.2, 0.9, 0.95], [-2.6, 3.4, 1.95, 1.5, 1.7], [-1.1, 4.0, 2.4, 1.85, 2.15], [0.2, 4.8, 2.4, 1.85, 2.2], [1.1, 5.75, 2.0, 1.6, 1.85], [1.65, 6.6, 1.6, 1.4, 1.35], [2.2, 7.25, 1.38, 1.34, 1.0], [2.85, 7.5, 1.12, 1.06, 0.78], [3.4, 7.35, 0.62, 0.55, 0.55]],
    head: { from: 0.58, to: 0.76, pivot: [1.65, 6.55], at: [2.3, 7.25], r: 1.35 }, centre: [-0.3, 4.2], lean: 0.45, up: 0.14, low: 1.05,
    size: (t) => (t > 0.86 ? 0.22 : t > 0.68 ? 0.3 : t > 0.58 ? 0.42 : 0.56),
    look(t, a) {
      const back = Math.cos(a), under = step(0.3, 0.0, back), soft = Math.max(under, step(0.55, 0.62, t));
      return { color: coats('#0b0f1c', ['#070d24', under], ['#080b16', step(0.7, 0.8, t)]), tip: hue(soft < 0.3 ? '#18203a' : '#0e1528'), soft: soft * 0.7, loose: soft > 0.5 ? (t < 0.5 ? 0.26 : t < 0.7 ? 0.2 : 0.06) : 0.08 };
    },
    eye: { r: 0.21, at: [2.92, 7.5], color: '#120c0a', lid: '#1b1b20' },
    beak: { at: [3.2, 7.3], long: 2.5, deep: 0.62, wide: 0.42, drop: 0.1, full: 0.6, hook: 0.26, color: '#15151a', under: '#121216', pale: '#23252e' },
    wing: wingOf(1.12, {
      primary: (u, v) => coats('#0c0c11', ['#1a2032', step(0.4, 0.9, -v) * 0.8]), secondary: (u, v) => coats('#0d0e14', ['#1c2540', step(0.3, 0.9, -v) * 0.8]),
      tertial: (u, v) => coats('#0d0e14', ['#1d2540', step(0.5, 1, Math.abs(v)) * 0.8]), greater: (u, v) => coats('#0d0e15', ['#1c2540', step(0.4, 1, Math.max(Math.abs(v), u))]),
      median: (u) => coats('#0d0e14', ['#1d2540', step(0.5, 1, u)]), lesser: (u) => coats('#0d0e14', ['#1c2438', step(0.5, 1, u)]), scapular: (u) => coats('#0d0e14', ['#1c2438', step(0.6, 1, u)]),
    }, { from: [1.05, 6.1], to: [-5.2, 2.6], rise: 0.12, open: { out: 1.45, primary: 7.4 } }),
    tail: { at: [-4.5, 2.85], long: 5.0, width: 0.85, drop: 0.08, notch: -0.6, colour: (s, u, v) => coats('#0c0c11', ['#1a2032', step(0.5, 1, Math.abs(v)) * 0.7]) },
    leg: { hip: [-0.3, 2.0], heel: [-0.6, 1.5], foot: [0.3, 0.24], apart: 1.0, thick: 0.17, toe: 1.2, color: '#17171b', nail: '#0c0c0f', thigh: '#0b0f1c' },
  },
  chougenbou: {
    scale: 0.036,
    line: [[-4.6, 1.9, 0.5, 0.4, 0.4], [-3.7, 2.3, 1.2, 0.85, 0.95], [-2.5, 2.95, 1.95, 1.5, 1.65], [-1.2, 3.7, 2.4, 1.85, 2.1], [0.0, 4.7, 2.4, 1.85, 2.15], [0.8, 5.75, 2.02, 1.6, 1.8], [1.25, 6.6, 1.64, 1.42, 1.5], [1.75, 7.25, 1.45, 1.34, 1.3], [2.35, 7.55, 1.2, 1.08, 1.08], [2.95, 7.42, 0.64, 0.52, 0.62]],
    // the eye lies in a hollow under a brow that stands out
    dents: [{ at: [2.54, 7.44], r: [0.6, 0.42], by: -0.32 }, { at: [2.5, 7.86], r: [0.62, 0.2], by: 0.16 }],
    head: { from: 0.58, to: 0.76, pivot: [1.25, 6.55], at: [1.9, 7.25], r: 1.4 }, centre: [-0.4, 4.2], lean: 0.6, up: 0.28, low: 0.75,
    size: (t) => (t > 0.86 ? 0.22 : t > 0.68 ? 0.3 : t > 0.58 ? 0.42 : 0.56),
    look(t, a, p, h) {
      const back = Math.cos(a), under = step(0.3, 0.0, back), soft = Math.max(under, step(0.55, 0.62, t)) * 0.75;
      const trunk = coats('#70412d', ['#b9b4aa', under], ['#cdc3b0', under * step(0.25, 0.1, t)]);
      const cap = step(0.0, 0.2, h.y + step(0.3, -0.7, h.z) * 0.5 - 0.1);
      const face = coats('#c4c0b8', ['#56627a', cap], ['#77777a', oval(h, [1, -0.1, -0.3], [0.7, 0.35, 0.4], 0.35) * 0.6], ['#c4c0b8', oval(h, [0.66, 0.38, 0.5], [0.45, 0.07, 0.4], 0.5) * 0.55], ['#33343c', oval(h, [0.74, 0.1, 0.42], [0.4, 0.28, 0.26], 0.6) * 0.95], ['#1d1d23', oval(h, [0.77, -0.17, 0.43], [0.34, 0.5, 0.18], 0.4)], ['#c9a95a', oval(h, [0, 0.12, 0.98], [0.42, 0.2, 0.3], 0.4) * 0.6]);
      const color = trunk.lerp(face, step(0.6, 0.68, t)), c = chance(t, a);
      const spots = t > 0.62 ? (t < 0.72 && under > 0.5 ? 0.4 : 0) : under > 0.5 ? 0.42 * step(0.12, 0.25, t) : 0.42;
      return { color, spot: c < spots ? hue('#1d1613') : null, streak: t > 0.68 && cap > 0.6 && c < 0.5 ? hue('#3c3f47') : null, soft, loose: soft > 0.4 ? (t < 0.5 ? 0.22 : 0.07) : 0.1 };
    },
    eye: { r: 0.33, deep: 0.5, at: [2.54, 7.44], color: '#160d08', lid: '#1c1712', long: 1.16, ring: { color: '#c49a1e', r: 0.77, thick: 0.085, out: 0.57 } },
    beak: { at: [2.78, 7.26], long: 0.58, deep: 0.48, wide: 0.42, drop: 0.36, full: 0.55, hook: 0.5, color: '#3b434f', under: '#4a525c', pale: '#707a84', cere: '#c49a1e' },
    wing: wingOf(1.05, {
      primary: (u, v) => coats('#241d1b', ['#5a4a40', step(0.85, 1, -v) * 0.6]), secondary: (u, v) => coats('#2a201c', ['#7a4028', step(0.4, 0.9, -v) * 0.8]),
      tertial: (u, v) => coats('#70412d', ['#1d1613', step(0.35, 0.2, Math.hypot((u - 0.72) * 1.8, v * 0.6))], ['#b08a68', step(0.94, 1, u)]),
      greater: (u, v) => coats('#70412d', ['#1d1613', step(0.4, 0.22, Math.hypot((u - 0.68) * 1.4, v * 0.6))]),
      median: (u, v) => coats('#70412d', ['#1d1613', step(0.42, 0.25, Math.hypot((u - 0.7) * 1.2, v * 0.6))]),
      lesser: (u) => coats('#6a3f2e', ['#8a563c', step(0.6, 1, u) * 0.6]), scapular: (u) => coats('#70412d', ['#8a563c', step(0.8, 1, u) * 0.6]),
      marked: (u, v) => coats('#70412d', ['#1d1613', step(0.42, 0.25, Math.hypot((u - 0.7) * 1.2, v * 0.6))]),
    }, { from: [0.7, 6.1], to: [-4.7, 2.15], rise: 0.24, open: { out: 1.45, primary: 8, pointed: true } }),
    tail: { at: [-4.0, 2.95], long: 6.2, width: 0.76, drop: 0.08, notch: -0.9, colour: (s, u, v) => coats('#6b6f78', ['#15130f', step(0.76, 0.79, u) * step(0.94, 0.92, u)], ['#cfcac0', step(0.93, 0.95, u)]) },
    leg: { hip: [-0.4, 1.8], heel: [-0.6, 1.25], foot: [0.35, 0.24], apart: 0.95, thick: 0.19, toe: 1.1, color: '#c0902a', nail: '#16130f', thigh: '#b89a6c' },
  },
  shimaenaga: {
    scale: 0.0305,
    line: [[-3.4, 2.1, 0.5, 0.4, 0.4], [-2.7, 2.3, 1.4, 1.0, 1.1], [-1.7, 2.7, 2.2, 1.65, 1.9], [-0.6, 3.2, 2.6, 2.0, 2.35], [0.4, 3.8, 2.6, 2.05, 2.4], [1.1, 4.4, 2.42, 1.95, 2.15], [1.6, 4.85, 2.22, 1.88, 1.9], [2.1, 5.15, 2.0, 1.76, 1.68], [2.65, 5.25, 1.62, 1.42, 1.38], [3.2, 5.15, 0.92, 0.8, 0.8]],
    head: { from: 0.52, to: 0.74, pivot: [1.3, 4.85], at: [2.1, 5.1], r: 1.95 }, centre: [-0.3, 3.3], lean: 0.45, up: 0.16, low: 0.6,
    size: (t) => (t > 0.86 ? 0.24 : t > 0.68 ? 0.32 : t > 0.55 ? 0.4 : 0.48),
    look(t, a) {
      const back = Math.cos(a), under = step(0.45, 0.15, back), white = Math.max(under, step(0.5, 0.58, t));
      const dark = step(0.86, 0.93, back);
      const color = coats('#8a7a80', ['#17161a', dark], ['#cdb9ba', under * step(0.3, 0.12, t) * 0.5]);
      color.lerp(SNOW, white * (1 - 0.35 * under * step(0.3, 0.12, t)));
      return { color, soft: Math.max(white, 0.5) * step(0.93, 0.78, t), loose: white > 0.5 ? (t < 0.5 ? 0.36 : 0.12) : 0.14 };
    },
    eye: { r: 0.19, at: [2.98, 5.24], color: '#120b08', lid: '#2a2526' },
    beak: { at: [3.32, 4.98], long: 0.6, deep: 0.21, wide: 0.2, drop: 0.12, full: 0.8, hook: 0.3, color: '#17161a', under: '#1c1b1f', pale: '#35333a' },
    wing: wingOf(0.82, {
      primary: (u, v) => coats('#1c1a1e', ['#8d8b8c', step(0.8, 1, -v) * 0.7]), secondary: (u, v) => coats('#1d1b1f', ['#dfe8f8', step(0.35, 0.8, -v)]),
      tertial: (u, v) => coats('#232126', ['#dfe8f8', step(0.45, 0.9, Math.abs(v))]), greater: (u) => coats('#18171b', ['#38353a', step(0.8, 1, u)]),
      median: (u) => coats('#18171b', ['#38353a', step(0.8, 1, u)]), lesser: (u) => coats('#1c1a1e', ['#4a4446', step(0.7, 1, u)]),
      scapular: (u) => coats('#8a7a80', ['#a8999e', step(0.7, 1, u)]), marked: (u) => coats('#94858a', ['#b5a9ae', step(0.7, 1, u)]),
    }, { from: [0.6, 4.5], to: [-3.9, 2.3], open: { out: 1.6 } }),
    tail: { at: [-3.0, 2.45], long: 6.2, width: 0.5, drop: 0.02, notch: -1.6, colour: (s, u, v) => coats('#17161a', ['#dfe8f8', Math.abs(s) > 0.6 ? step(-0.1, 0.4, v * Math.sign(s)) : 0]) },
    leg: { hip: [-0.2, 1.5], heel: [-0.45, 1.1], foot: [0.35, 0.18], apart: 0.9, thick: 0.1, toe: 0.82, color: '#1c1a1b', nail: '#111011', thigh: '#b5b3b2' },
  },
};
