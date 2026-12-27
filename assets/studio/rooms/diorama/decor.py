"""Plants, the Christmas tree and everything strung with lights. Each lit piece returns the points
of its lamps as well, so that the light bake can put real light sources there."""
import math
import random

from mathutils import Matrix, Vector

from kit.geo import (Builder, box, disc_uv, ellipsoid, extrude, fbm, grid, image_quad, lathe, pad, quad,
                     round_profile, smooth_path, tube)
from .shell import DOOR, HX, HY, floor_shade


# ---- leaves -------------------------------------------------------------------------------------

def leaf(l, w, arch=0.35, fold=0.18, cell=0, nu=4, nv=7, wave=0.0, seed=0):
    """A blade from the origin along +y, drooping by arch; the leaf atlas has 4 cells across."""
    def f(s, t):
        x = 2 * s - 1
        prof = (math.sin(math.pi * min(t, 1) ** 0.72) ** 0.85) * (1 - 0.12 * t) if 0 < t < 1 else 0.0
        half = w / 2 * max(prof, 0.02)
        a = arch * t
        y = l * (math.sin(a * 1.5) / (arch * 1.5) if arch else t)
        z = -l * (1 - math.cos(a * 1.5)) / (arch * 1.5) if arch else 0
        z += abs(x) * half * fold * 2 - fold * half * 0.4 + wave * math.sin(t * 9 + seed + x) * abs(x) * half
        return x * half, y, z
    c = grid(f, nu, nv, (1, 1))
    return c.uvmap(lambda q: ((cell + 0.03 + 0.94 * q[0]) / 4, 0.02 + 0.96 * q[1]))


def _pot(b, x, y, z, r, h, mat='terracotta', color=None):
    prof = [(0, 0.0), (r * 0.68, 0.0), (r * 0.72, h * 0.03), (r * 0.90, h * 0.76), (r * 1.0, h * 0.77), (r * 1.03, h * 0.80), (r * 1.03, h * 0.97), (r * 1.0, h), (r * 0.91, h), (r * 0.90, h * 0.80), (0, h * 0.78)]
    b.add(lathe(prof, 36 if r > 0.05 else 26).at(x, y, z), mat, color)
    soil = grid(lambda s, t: (t * r * 0.905 * math.cos(2 * math.pi * s), t * r * 0.905 * math.sin(2 * math.pi * s),
                              h * 0.86 + 0.05 * r * fbm((t * math.cos(6.28 * s) * 4, t * math.sin(6.28 * s) * 4, r * 40), 2)), 20, 4)
    b.add(disc_uv(soil).facing((0, 0, 1)).at(x, y, z), 'soil')


def bush(b, x, y, z, r, h, seed, n=22, size=0.075, spread=0.13, cell=0, trail=0, tall=0.10, mat='terracotta', color=None):
    """A pothos in a pot: leaves on arching stalks, some trailing over the rim."""
    rnd = random.Random(seed)
    _pot(b, x, y, z, r, h, mat, color)
    top = z + h * 0.88
    for i in range(n + trail):
        a = i * 2.399 + rnd.uniform(-0.3, 0.3)
        q = ((i + 0.5) / n) ** 0.6 if i < n else 1.0
        el = 1.25 - 0.95 * q + rnd.uniform(-0.12, 0.12)
        ln = (tall + spread * q) * rnd.uniform(0.8, 1.15)
        d = Vector((math.cos(a) * math.cos(el), math.sin(a) * math.cos(el), math.sin(el)))
        p0 = Vector((x + r * 0.35 * math.cos(a) * q, y + r * 0.35 * math.sin(a) * q, top))
        if i < n:
            p1 = p0 + d * ln * 0.6
            p2 = p1 + (d + Vector((0, 0, -0.55 * q))) * ln * 0.42
        else:
            out = Vector((math.cos(a), math.sin(a), 0))
            p1 = p0 + out * r * 0.95 + Vector((0, 0, 0.02))
            p2 = p1 + out * 0.018 + Vector((0, 0, -rnd.uniform(0.05, 0.16)))
        path = smooth_path([p0, p1, p2], 4)
        b.add(tube(path, [0.0024 - 0.0011 * k / (len(path) - 1) for k in range(len(path))], 5, cap=False), 'stem', lm=0.3)
        dr = (p2 - p1).normalized()
        yaw = math.atan2(dr.y, dr.x) - math.pi / 2
        pitch = math.asin(max(-1, min(1, dr.z))) * 0.55 + rnd.uniform(-0.15, 0.25)
        s = size * rnd.uniform(0.75, 1.2)
        g = rnd.uniform(0.78, 1.2)
        m = Matrix.Translation(p2) @ Matrix.Rotation(yaw, 4, 'Z') @ Matrix.Rotation(pitch, 4, 'X') @ Matrix.Rotation(rnd.uniform(-0.4, 0.4), 4, 'Y')
        b.add(leaf(s * 1.25, s, rnd.uniform(0.3, 0.7), 0.16, cell, 6, 8, 0.1, i).xf(m), 'leaf', (g, g * rnd.uniform(0.95, 1.05), g * 0.95), lm=0.35)


def shelf_plants():
    b = Builder('Shelf_Plants', (-0.48, 2.592, 1.592), lm=1.0)
    bush(b, -0.39, -0.02, 0, 0.060, 0.100, 1, 26, 0.070, 0.105, 0, 5, 0.085)
    bush(b, 0.38, -0.01, 0, 0.066, 0.110, 2, 22, 0.098, 0.150, 1, 0, 0.13, color=None)
    return b


def sill_plants():
    b = Builder('Sill_Plants', (HX - 0.06, 0.10, 0.95), lm=1.0)
    bush(b, 0.0, 0.38, 0, 0.058, 0.088, 5, 30, 0.062, 0.095, 0, 3, 0.09, 'ceramic', (0.42, 0.10, 0.12))
    # none of its leaves hangs into the board it stands on
    b.items = [(c.warp(lambda p: (p.x, p.y, max(p.z, 0.004 + 0.0006 * (p.x + p.y)))), *rest) for c, *rest in b.items]
    # two succulents and a candle glass
    for x, y, r, col in ((0.03, 0.185, 0.030, (0.30, 0.45, 0.40)), (0.03, 0.100, 0.026, (0.72, 0.66, 0.58))):
        _pot(b, x, y, 0, r, r * 1.1, 'ceramic', col)
        for i in range(17):
            a, q = i * 2.399, (i / 17) ** 0.6
            el = 1.45 - 1.25 * q
            m = (Matrix.Translation((x, y, r * 1.02)) @ Matrix.Rotation(a, 4, 'Z') @ Matrix.Rotation(el, 4, 'X'))
            b.add(ellipsoid(r * 0.24, r * 0.52, r * 0.11, 8, 6).at(0, r * 0.52, 0).xf(m), 'stem', (0.9, 1.0, 0.9), lm=0.3)
    b.add(lathe([(0, 0), (0.030, 0), (0.033, 0.005), (0.035, 0.062), (0.032, 0.062), (0.030, 0.044), (0, 0.043)], 40).at(0.0, -0.47, 0), 'ceramic', (0.56, 0.12, 0.26))
    b.add(tube([(0.0, -0.47, 0.042), (0.001, -0.47, 0.054)], 0.0013, 5), 'plastic_black')
    return b


def corner_plant():
    b = Builder('Corner_Plant', (1.93, -2.52, 0), lm=1.0)
    _pot(b, 0, 0, 0, 0.155, 0.27)
    rnd = random.Random(14)
    n = 13
    for i in range(n):
        a = i * 2.399 + 0.7
        q = (i + 0.4) / n
        el = 1.42 - 0.62 * q + rnd.uniform(-0.06, 0.06)
        ln = 0.40 - 0.10 * q + rnd.uniform(-0.05, 0.05)
        out = Vector((math.cos(a), math.sin(a), 0))
        if out.x > 0.3:
            ln *= 0.86; el += 0.10
        p0 = Vector((out.x * 0.035, out.y * 0.035, 0.225))
        p1 = p0 + (out * math.cos(el) + Vector((0, 0, math.sin(el)))) * ln * 0.55
        p2 = p1 + (out * math.cos(el - 0.25) + Vector((0, 0, math.sin(el - 0.25)))) * ln * 0.5
        path = smooth_path([p0, p1, p2], 5)
        b.add(tube(path, [0.0085 - 0.0045 * k / (len(path) - 1) for k in range(len(path))], 7, cap=False), 'stem', (1.0, 1.05, 0.9), lm=0.5)
        yaw = a - math.pi / 2
        l = rnd.uniform(0.235, 0.30) * (1 - 0.12 * q)
        m = Matrix.Translation(p2) @ Matrix.Rotation(yaw, 4, 'Z') @ Matrix.Rotation(el - 0.62 + rnd.uniform(-0.12, 0.12), 4, 'X') @ Matrix.Rotation(rnd.uniform(-0.25, 0.25), 4, 'Y')
        g = rnd.uniform(0.80, 1.15)
        b.add(leaf(l, l * 0.56, rnd.uniform(0.75, 1.05), 0.14, 1 + i % 2, 6, 11, 0.13, i).xf(m), 'leaf', (g, g, g * 0.9), lm=0.8)
    return b


# ---- the tree -----------------------------------------------------------------------------------

TREE = dict(x=-1.78, y=1.18, h=1.72, r=0.53)


def _tree_r(t):
    """Radius of the crown at height share t (0 at the lowest boughs, 1 at the tip)."""
    return TREE['r'] * ((1 - t) ** 0.86) + 0.012


def tree(lamps):
    b = Builder('Xmas_Tree', (TREE['x'], TREE['y'], 0), lm=1.0)
    floor_shade(b, 1.0)
    rnd = random.Random(8)
    z0, z1 = 0.40, 0.24 + TREE['h']
    b.add(tube([(0, 0, 0.0), (0, 0, 0.6), (0.004, 0, 1.5)], [0.040, 0.034, 0.012], 12), 'bark')
    # a dark heart, so that no gap looks through the crown
    b.add(lathe([(0.0, z0 + 0.03), (_tree_r(0.03) * 0.46, z0 + 0.05), (_tree_r(0.4) * 0.44, z0 + (z1 - z0) * 0.4), (_tree_r(0.72) * 0.30, z0 + (z1 - z0) * 0.72), (0.0, z1 - 0.20)], 18), 'fir_core', lm=0.4)
    b.add(tube([(0, 0, z1 - 0.34), (0, 0, z1 + 0.05)], [0.011, 0.007], 8), 'bark', lm=0.4)

    tips = []

    def bough(t, a, k=1.0, lift=0.0, bias=0.0, shade=1.0, roll=0.25):
        """A bent card of a fir branch, ridged along its spine, hanging a little at the tip."""
        r = _tree_r(t) * k
        z = z0 + t * (z1 - z0)
        l = r * 1.02 + 0.045
        wd = l * rnd.uniform(0.62, 0.78) if t < 0.85 else l * 0.8
        droop = 0.42 - 0.75 * t + lift + rnd.uniform(-0.10, 0.10)
        cell = rnd.randrange(2)
        tone = rnd.uniform(0.66, 1.12) * shade

        def f(s, q):
            x = (2 * s - 1) * wd / 2
            y = q * l
            sag = -math.sin(droop) * y - 0.16 * l * q * q + 0.24 * l * max(0, q - 0.55) ** 2 * 2
            return x * (1 - 0.10 * q), y * math.cos(droop), sag - abs(x) * 0.42 + bias
        c = grid(f, 4, 4, (1, 1)).uvmap(lambda u: ((cell + 0.01 + 0.98 * u[0]) / 2, 0.01 + 0.98 * u[1]))
        m = Matrix.Translation((0, 0, z + 0.05 * l)) @ Matrix.Rotation(a - math.pi / 2, 4, 'Z') @ Matrix.Rotation(rnd.uniform(-roll, roll), 4, 'Y')
        g = tone
        if shade == 1.0:
            tips.extend(m @ Vector(f(0.5, q)) for q in (0.70, 0.80, 0.90))

        def tone_at(p):
            # little light reaches the stem
            k = g * (0.30 + 0.70 * min(max((math.hypot(p.x, p.y) / _tree_r(t) - 0.35) / 0.55, 0), 1))
            return k, k, k * 0.95
        b.add(c.xf(m), 'fir', tone_at, lm=0.18)
    tiers = 21
    for i in range(tiers):
        t = (i / tiers) ** 0.95
        n = max(5, int(round(19 * (1 - t) + 5)))
        for j in range(n):
            a = 2 * math.pi * (j + 0.5 * (i % 2)) / n + rnd.uniform(-0.12, 0.12)
            bough(t + rnd.uniform(-0.012, 0.012), a, rnd.uniform(0.90, 1.06))
            # inner boughs, in the shade of the outer ones, fill the crown to its heart
            if j % 2 == 0 and t < 0.86:
                bough(t + 0.02, a + math.pi / n, rnd.uniform(0.62, 0.78), -0.22, shade=0.45)
    # towards the top it is seen from the side, and a flat bough is a line: these are turned on edge
    for i in range(13):
        t = 0.58 + 0.40 * i / 13
        for j in range(6):
            bough(t, 2 * math.pi * (j + 0.5 * (i % 2)) / 6 + rnd.uniform(-0.25, 0.25), rnd.uniform(0.72, 0.98), rnd.uniform(-0.35, 0.10), shade=0.85, roll=1.15)
    for j in range(7):
        a = 2 * math.pi * j / 7
        bough(0.955, a, 1.5, -0.95, shade=0.95, roll=1.0)
    # skirt
    sk = grid(lambda s, t: ((0.05 + 0.45 * t) * (1 + 0.035 * t * math.sin(14 * 2 * math.pi * s) + 0.02 * math.sin(5 * 6.28 * s)) * math.cos(2 * math.pi * s),
                            (0.05 + 0.45 * t) * (1 + 0.035 * t * math.sin(14 * 2 * math.pi * s) + 0.02 * math.sin(5 * 6.28 * s)) * math.sin(2 * math.pi * s),
                            0.052 * (1 - t) ** 2 + 0.010 + 0.010 * t * (0.5 + 0.5 * math.sin(14 * 2 * math.pi * s))), 112, 8)
    b.add(disc_uv(sk).facing((0, 0, 1)), 'felt_red')
    rim = [Vector(sk.v[8 * 113 + i]) + Vector((0, 0, 0.003)) for i in range(112)]
    b.add(tube(rim, 0.0085, 6, closed=True), 'tinsel_cloth')

    def on(t, a, k=1.0):
        r = _tree_r(t) * k
        return Vector((r * math.cos(a), r * math.sin(a), z0 + t * (z1 - z0) - 0.04 * (1 - t)))

    def twig(t, a, k):
        """The free spot on a bough nearest to where one would like to hang something."""
        want = on(t, a, k)
        p = min(tips, key=lambda q: (q - want).length)
        tips.remove(p)
        return p
    # bead garland: laid in a spiral from bough to bough, hanging a little between them
    turns, held, u = 5.6, [], 0.0
    while u < 1:
        want = on(0.045 + 0.86 * u, 2 * math.pi * turns * u + 0.6)
        p = min(tips, key=lambda q: (q - want).length) + Vector((0, 0, 0.010))
        if not held or (p - held[-1]).length > 0.03:
            held.append(p)
        u += 0.105 / (2 * math.pi * turns * max(_tree_r(0.045 + 0.86 * u), 0.05))
    pts = []
    for p, q in zip(held, held[1:]):
        l = (q - p).length
        pts += [p.lerp(q, k / 24) - Vector((0, 0, min(0.9 * l * l, 0.16 * l) * 4 * (k / 24) * (1 - k / 24))) for k in range(24)]
    ds, last = 0.0, pts[0]
    for i, p in enumerate(pts):
        ds += (p - last).length; last = p
        if ds >= 0.0215:
            ds = 0.0
            b.add(ellipsoid(0.0084, 0.0084, 0.0084, 7, 5).at(*p), 'tinsel', lm=0.25)
    # lamps all over the crown
    k = 60
    for i in range(k):
        t = 0.02 + 0.93 * (1 - (1 - (i + 0.5) / k) ** 0.62)
        a = i * 2.399 + 0.3
        p = twig(t, a, rnd.uniform(0.96, 1.06))
        s = 0.0165
        b.add(lathe([(0, 0), (s, s * 0.8), (s * 0.95, s * 1.7), (s * 0.4, s * 2.9), (0, s * 3.2)], 12).at(*p), 'treebulb', lm=0.2)
        q = p + Vector((TREE['x'], TREE['y'], 0.012))
        lamps.append(('tree', tuple(q), 1.6, tuple(q + Vector((p.x, p.y, 0)).normalized() * 0.12)))
    # glass balls
    cols = [(0.62, 0.030, 0.035), (0.050, 0.16, 0.62), (0.62, 0.62, 0.68), (0.08, 0.26, 0.66), (0.72, 0.46, 0.12), (0.58, 0.05, 0.07), (0.14, 0.44, 0.52)]
    for i in range(46):
        t = 0.03 + 0.86 * (1 - (1 - (i + 0.5) / 46) ** 0.66)
        a = i * 2.399 * 1.0 + 1.55
        p = twig(t, a, 1.03)
        r = rnd.uniform(0.040, 0.052) * (1 - 0.34 * t)
        p = p + Vector((p.x, p.y, 0)).normalized() * r * 0.9      # clear of the needles
        b.add(ellipsoid(r, r, r, 28, 18).at(p.x, p.y, p.z - r), 'ornament', cols[i % len(cols)], lm=0)
        b.add(lathe([(0.006, 0), (0.006, 0.007), (0, 0.008)], 8).at(p.x, p.y, p.z - 0.002), 'brass', lm=0.3)
    # star
    pts = []
    for i in range(10):
        a = math.pi / 2 + math.pi * i / 5
        r = 0.105 if i % 2 == 0 else 0.046
        pts.append((r * math.cos(a), r * math.sin(a)))
    for s in (-1, 1):
        v = [(x, 0, z) for x, z in pts] + [(0, s * 0.030, 0)]
        f = [[i, (i + 1) % 10, 10] if s < 0 else [(i + 1) % 10, i, 10] for i in range(10)]
        from kit.geo import Chunk
        uv = [[(v[j][0], v[j][2]) for j in q] for q in f]
        b.add(Chunk(v, f, uv, False).facing((0, s, 0)).at(rz=28).at(0.0, 0, z1 + 0.075), 'star', flat=True)
    b.add(tube([(0, 0, z1 - 0.06), (0, 0, z1 + 0.05)], 0.006, 8), 'brass')
    lamps.append(('tree', (TREE['x'], TREE['y'], z1 + 0.075), 6.0, (TREE['x'], TREE['y'], z1 + 0.15)))
    presents(b)
    return b


def _gift(b, x, y, w, d, h, rz, paper, rib):
    m = Matrix.Translation((x, y, 0.024)) @ Matrix.Rotation(math.radians(rz), 4, 'Z')
    b.add(pad(w, d, h, 0.007, 4, 0.0015).xf(m), 'gift', paper)
    rw = 0.024
    b.add(box(rw, d + 0.003, h + 0.003, 0.002).at(0, 0, -0.0006).xf(m), 'ribbon', rib)
    b.add(box(w + 0.003, rw, h + 0.0034, 0.002).at(0, 0, -0.0008).xf(m), 'ribbon', rib)
    bow(b, m @ Matrix.Translation((0, 0, h + 0.004)), 0.052, 'ribbon', rib)


def bow(b, m, s, mat, col=None, tails=True, loops=2):
    """A tied ribbon bow lying in the x-y plane of m, its loops along x."""
    def loop(u, v, sg, tilt):
        a = 2 * math.pi * u
        r = s * (0.52 - 0.5 * math.cos(a)) * 1.05
        z = s * 0.42 * math.sin(a) * (0.35 + 0.65 * min(1, r / s))
        wd = s * (0.16 + 0.36 * min(1, r / s))
        return sg * r, (v - 0.5) * wd + tilt * r, z + s * 0.10 + r * 0.18
    for sg in (-1, 1):
        for t in ((0.0,) if loops == 2 else (-0.45, 0.45)):
            b.add(grid(lambda u, v, sg=sg, t=t: loop(u, v, sg, t), 18, 3).xf(m), mat, col)
        if tails:
            def tail(u, v, sg=sg):
                w = s * (0.20 + 0.16 * u)
                notch = 0.16 * s * (1 - abs(2 * v - 1)) if u > 0.99 else 0
                return sg * (s * 0.10 + s * 0.70 * u) + (v - 0.5) * w * 0.7, -s * 0.12 - s * 1.0 * u + notch + (v - 0.5) * sg * w * 0.5, s * 0.10 * math.sin(u * 5) + 0.002
            b.add(grid(tail, 8, 2).xf(m), mat, col)
    b.add(ellipsoid(s * 0.17, s * 0.20, s * 0.17, 12, 8).at(0, 0, s * 0.13).xf(m), mat, col)


def presents(b):
    for q in ((0.10, -0.40, 0.19, 0.15, 0.14, 14, (0.05, 0.27, 0.11), (0.66, 0.42, 0.14)), (0.315, -0.285, 0.21, 0.15, 0.11, -24, (0.52, 0.30, 0.13), (0.60, 0.06, 0.05)),
              (0.435, -0.085, 0.13, 0.13, 0.21, 32, (0.50, 0.030, 0.035), (0.70, 0.48, 0.18)), (0.415, 0.125, 0.16, 0.19, 0.16, 12, (0.05, 0.15, 0.38), (0.66, 0.46, 0.18)),
              (-0.155, -0.365, 0.17, 0.15, 0.13, -12, (0.36, 0.09, 0.24), (0.74, 0.62, 0.42)), (0.19, -0.18, 0.14, 0.17, 0.09, 40, (0.66, 0.60, 0.46), (0.44, 0.04, 0.04)),
              (-0.345, -0.205, 0.15, 0.13, 0.12, 42, (0.07, 0.25, 0.27), (0.70, 0.52, 0.24))):
        _gift(b, *q)


def wreath():
    b = Builder('Door_Wreath', (DOOR['x'], HY - 0.045, 1.52), lm=1.0)
    rnd = random.Random(31)
    r = 0.150
    b.add(tube([(r * math.cos(a), 0, r * math.sin(a)) for a in [2 * math.pi * i / 40 for i in range(40)]], 0.030, 9, closed=True), 'fir_core')
    for i in range(150):
        a = i * 2.399
        t = rnd.uniform(-1.4, 1.4)                     # round the tube, towards the viewer
        d = Vector((math.cos(a), 0, math.sin(a)))
        out = (d * math.sin(t) + Vector((0, -1, 0)) * math.cos(t)).normalized()
        tang = Vector((-math.sin(a), 0, math.cos(a)))
        p = d * r + out * 0.022
        dr = (out * 0.75 + tang * rnd.uniform(0.6, 1.1)).normalized()
        nrm = (out - dr * out.dot(dr)).normalized()
        sd = dr.cross(nrm)
        m = Matrix((sd, dr, nrm)).transposed().to_4x4(); m.translation = p
        l = rnd.uniform(0.060, 0.085)
        g = rnd.uniform(0.75, 1.15)
        c = grid(lambda s, q: ((s - 0.5) * l * 0.62, q * l, -abs(s - 0.5) * l * 0.25 - 0.10 * l * q * q), 2, 2, (1, 1)).uvmap(lambda u: ((0.01 + 0.98 * u[0]) / 2, 0.01 + 0.98 * u[1]))
        b.add(c.xf(m), 'fir', (g, g, g), lm=0.3)
    for i in range(22):
        a = 2 * math.pi * i / 22 + rnd.uniform(-0.1, 0.1)
        rr = r + rnd.uniform(-0.026, 0.026)
        q = rnd.uniform(0.0085, 0.013)
        col = (1, 1, 1) if i % 3 else (2.4, 9.0, 1.6)
        b.add(ellipsoid(q, q, q, 12, 8).at(rr * math.cos(a), -0.045 - rnd.uniform(0, 0.01), rr * math.sin(a)), 'berry', col, lm=0.4)
    up = Matrix.Rotation(math.radians(90), 4, 'X')
    bow(b, Matrix.Translation((0, -0.052, r + 0.004)) @ up, 0.074, 'ribbon_red', None)
    bow(b, Matrix.Translation((0.004, -0.052, -r + 0.010)) @ up, 0.060, 'ribbon_red', None)
    b.add(tube([(0, 0.004, r + 0.02), (0, 0.016, r + 0.09)], 0.004, 6), 'ribbon_red')
    return b


# ---- string lights ------------------------------------------------------------------------------

def garland(name, a, c, hooks, sag, lamps, n_axis, seed):
    """String lights from a to c, held at `hooks` points; n_axis points into the room."""
    b = Builder(name, lm=0.8)
    a, c, n = Vector(a), Vector(c), Vector(n_axis)
    rnd = random.Random(seed)
    path = []
    spans = hooks + 1
    for k in range(spans):
        p, q = a.lerp(c, k / spans), a.lerp(c, (k + 1) / spans)
        s0 = sag * rnd.uniform(0.85, 1.15)
        for i in range(16):
            t = i / 16
            z = -s0 * 4 * t * (1 - t)
            path.append(p.lerp(q, t) + Vector((0, 0, z)) + n * (0.022 + 0.010 * math.sin(math.pi * t)))
        b.add(tube([p + Vector((0, 0, 0.006)), p + n * 0.026 + Vector((0, 0, 0.004)), p + n * 0.030 + Vector((0, 0, 0.012))], 0.0022, 6), 'brass', lm=0.3)
    path.append(c + n * 0.022)
    b.add(tube(path, 0.0038, 6), 'wire', lm=0.4)
    acc, last = 0.055, path[0]
    step = 0.118
    k = 0
    for p, q in zip(path, path[1:]):
        l = (q - p).length
        while acc < l:
            o = p.lerp(q, acc / l)
            r = 0.0215
            b.add(lathe([(0.0062, 0.0), (0.0066, -0.004), (0.0066, -0.018), (0.0052, -0.022)][::-1], 10).at(o.x, o.y, o.z), 'plastic_dark', lm=0.25)
            bulb = lathe([(0, -r * 1.12), (r * 0.52, -r * 0.98), (r * 0.88, -r * 0.55), (r, 0), (r * 0.86, r * 0.52), (r * 0.50, r * 0.92), (0.0056, r * 1.25)], 14)
            z = o.z - 0.020 - r * 1.25
            b.add(bulb.at(o.x, o.y, z), 'bulb', lm=0.3)
            lamps.append(('fairy', (o.x, o.y, z), 1.0, (o.x + n.x * 0.24, o.y + n.y * 0.24, z)))
            acc += step
            k += 1
        acc -= l
    return b


def garlands(lamps):
    z = 2.595                     # the lowest bulb clears the curtain rod
    return [garland('Garland_Back', (-HX + 0.14, HY - 0.002, z), (HX - 0.02, HY - 0.002, z + 0.02), 3, 0.14, lamps, (0, -1, 0), 1),
            garland('Garland_Right', (HX - 0.002, HY - 0.03, z + 0.02), (HX - 0.002, -HY + 0.16, z), 4, 0.105, lamps, (-1, 0, 0), 2)]
