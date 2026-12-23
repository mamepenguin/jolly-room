"""The arm channels that bring a hand to a point, for clips (motion.clips) and a place's roles.places.*.arms.

    uv run --with numpy python3 scripts/arm_ik.py FIGURE x y z [low|out|in] [--hand R]
    uv run --with numpy python3 scripts/arm_ik.py FIGURE --of 1.33 -0.53 0.90 0.59 [--hand R]      the way back: the point that lift, out, bend and in give

FIGURE: assets/studio/figures/FIGURE.py. The point is in the figure's own axes, before the instance's scale: x to its left, y up
from the middle of the body, z forward; for the right hand x is negative. low, out, in: where the elbow would rather be."""
import argparse
import importlib
import json
import os
import sys
import types

import numpy as np

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'assets', 'studio'))


class Blender(types.ModuleType):
    """Stands in for Blender's modules: a figure's numbers are read, nothing is built."""
    def __getattr__(self, name):
        if name.startswith('__'):
            raise AttributeError(name)
        return type(name, (), {})


for m in ('bpy', 'bmesh', 'mathutils', 'mathutils.bvhtree'):
    sys.modules.setdefault(m, Blender(m))
GRIP = np.array([-0.03, 0, 0.05])                       # rig.hands.L.offset of the jolly pack
LO, HI = np.array([-0.3, -0.7, 0, -0.2]), np.array([2.6, 0.85, 2.0, 1.6])          # rig.parts: lift, out, bend, in
WISH = {'low': (0.6, 0), 'out': (0, 0.5), 'in': (0.3, -0.3)}


def rx(a):
    c, s = np.cos(a), np.sin(a); return np.array([[1, 0, 0], [0, c, -s], [0, s, c]])


def rz(a):
    c, s = np.cos(a), np.sin(a); return np.array([[c, -s, 0], [s, c, 0], [0, 0, 1]])


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('figure'); ap.add_argument('at', nargs='*', metavar='x y z [low|out|in]');
    ap.add_argument('--of', type=float, nargs=4, metavar=('LIFT', 'OUT', 'BEND', 'IN')); ap.add_argument('--hand', default='L', choices='LR')
    a = ap.parse_args()
    elbow = a.at.pop() if a.at and a.at[-1] in WISH else 'low'
    if not a.of and len(a.at) != 3:
        ap.error('a point is x y z')
    s = importlib.import_module(f'figures.{a.figure}').spec()
    S, E, H = (np.array(p, float) for p in (s['joints']['Joint_Arm'], s['joints']['Joint_Elbow'], s['hand']))
    body = np.array(s['body'])[::-1]
    side = np.array([1, 1, 1] if a.hand == 'L' else [-1, 1, 1])
    goal, wish = np.array(a.at, float) * (1 if a.of else side), WISH[elbow]

    def fk(q):
        A = rx(-q[0]) @ rz(q[1]); e = S + A @ (E - S)
        h = e + A @ rx(-q[2]) @ rz(-q[3]) @ (H - E)
        return e, h, h + GRIP

    if a.of:
        return print(*(round(float(v), 3) for v in fk(np.array(a.of))[2] * side))

    def cost(q):
        e, h, g = fk(q)
        c = ((g - goal) ** 2).sum() * 400 + wish[0] * e[1] - wish[1] * e[0]
        for p, r in ((e, 0.075), (h, 0.06), ((e + h) / 2, 0.07)):                     # they stay out of the trunk
            w, d = (np.interp(p[1], body[:, 0], body[:, k]) for k in (1, 2))
            if w > 0.05:
                c += max(0, 1 - ((p[0] / (w + r)) ** 2 + (p[2] / (d + r)) ** 2) ** 0.5) ** 2 * 60
        return c + 0.02 * ((q - [0.6, -0.2, 0.6, 0.5]) ** 2).sum()

    best, rng = (np.inf, None), np.random.default_rng(1)
    for _ in range(40):
        q = LO + (HI - LO) * rng.random(4); c, step = cost(q), 0.4
        while step > 1e-3:
            better = False
            for j in range(4):
                for d in (step, -step):
                    r = q.copy(); r[j] = np.clip(r[j] + d, LO[j], HI[j]); k = cost(r)
                    if k < c:
                        q, c, better = r, k, True
            if not better:
                step *= 0.6
        if c < best[0]:
            best = (c, q)
    q = best[1]; miss = np.linalg.norm(fk(q)[2] - goal)
    print(json.dumps({f'{n}{a.hand}.{ax}': round(float(v), 2) for (n, ax), v in zip((('arm', 'lift'), ('arm', 'out'), ('elbow', 'bend'), ('elbow', 'in')), q)}))
    print(f'the hand ends {miss * 100:.1f} cm from the point' + ('' if miss < 0.03 else ': out of reach'), file=sys.stderr)


main()
