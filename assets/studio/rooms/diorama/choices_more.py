"""Three more pieces for each of the chair, the shelf, the desk and the bed; pieces for the back corner, for the table with its rug,
and for the seat on the floor. The first four keep the measures that choices.py keeps."""
import math
import random

from mathutils import Matrix, Vector

from kit.geo import Builder, Chunk, box, boxmap, cushion, disc_uv, ellipsoid, extrude, fbm, grid, lathe, pad, round_profile, seam, smooth_path, tube
from . import furniture as F
from .choices import AT, BOARDS, D, TOP, W, _books, _rails
from .decor import _pot, leaf


def _wide(x, z, r, n=8):
    """The outline of a rounded rectangle 2x by z in the x-z plane, counter-clockwise from -y."""
    out = []
    for cx, cz, a0 in ((x - r, r, -90), (x - r, z - r, 0), (-x + r, z - r, 90), (-x + r, r, 180)):
        out += [(cx + r * math.cos(math.radians(a0 + 90 * i / n)), cz + r * math.sin(math.radians(a0 + 90 * i / n))) for i in range(n + 1)]
    return out


# ---- armchairs ------------------------------------------------------------------------------------

def armchair_steel():
    """Leather cushions slung in a frame of bent steel tube."""
    b = Builder('Armchair_Steel', (-0.75, 0.60, 0), lm=1.1)
    k, g = 'steel', 'leather'
    for s in (-1, 1):
        x = s * 0.465
        loop = [(x, -0.295, 0.014), (x, 0.435, 0.014), (x, 0.455, 0.036), (x, 0.455, 0.500), (x, 0.433, 0.522), (x, -0.293, 0.522), (x, -0.315, 0.500), (x, -0.315, 0.036)]
        pts = []
        for i in range(8):
            p, q = Vector(loop[i]), Vector(loop[(i + 1) % 8])
            pts += [p.lerp(q, t) for t in ((0.0, 0.5) if (q - p).length < 0.05 else [j / 8 for j in range(8)])]
        b.add(tube(pts, 0.0135, 14, closed=True), k)
        b.add(pad(0.052, 0.50, 0.020, 0.009, 5).at(x, 0.040, 0.530), g)
    for y, z in ((-0.240, 0.235), (0.330, 0.200), (0.455, 0.330)):
        b.add(tube([(-0.465, y, z), (0.465, y, z)], 0.0120, 12), k)
    b.add(pad(0.88, 0.70, 0.150, 0.040, 14, 0.012, drop=0.012).at(0, 0.030, 0.246), g)
    for x in (-0.147, 0.147):
        b.add(box(0.004, 0.62, 0.004, 0.0015).at(x, 0.030, 0.4025), g, lm=0.4)
    m = Matrix.Translation((0, 0.300, 0.375)) @ Matrix.Rotation(math.radians(-15), 4, 'X')
    for i in (-1, 0, 1):
        b.add(pad(0.291, 0.130, 0.430, 0.040, 12, 0.014).at(i * 0.2935, 0, 0).xf(m), g)
    return b


def armchair_rattan():
    """A round-backed cane chair with a thick seat cushion."""
    b = Builder('Armchair_Rattan', (-0.75, 0.60, 0), lm=1.1)
    c = 'wicker'
    span = 118

    def at(deg, z, r=0.455):
        a = math.radians(deg)
        k = 0.5 + 0.5 * math.cos(math.radians(deg) * 180 / span)
        return Vector((r * 1.06 * math.sin(a), 0.045 + (r + 0.10 * k * z / 0.9) * math.cos(a) * 0.88, z))

    def rim(deg):
        return 0.525 + 0.375 * (0.5 + 0.5 * math.cos(math.radians(deg) * 180 / span)) ** 1.15
    degs = [i * span / 24 for i in range(-24, 25)]
    b.add(tube([at(a, rim(a)) for a in degs], 0.026, 14), c)
    b.add(tube([at(a, rim(a) - 0.052) for a in degs], 0.010, 10), c)
    for z in (0.205, 0.250):
        b.add(tube([at(a, z) for a in range(-180, 180, 6)], 0.017, 12, closed=True), c)
    # canes that lean both ways and cross
    n = 26
    for i in range(n + 1):
        a = -span + 2 * span * i / n
        for s in (-1, 1):
            e = a + s * 17
            if abs(e) > span:
                continue
            b.add(tube([at(a + (e - a) * t, 0.255 + (rim(e) - 0.255) * t) for t in [j / 6 for j in range(7)]], 0.0062, 7), c, lm=0.6)
    for z in (0.45,):
        b.add(tube([at(a, z) for a in degs], 0.0085, 8), c)
    b.add(lathe(round_profile(0.43, 0.222, 0.262, 0.012, 4), 48).at(s=(1.04, 0.90, 1)).at(0, 0.045, 0), c)
    b.add(lathe([(0, 0.262), (0.355, 0.262), (0.400, 0.275), (0.418, 0.318), (0.408, 0.368), (0.36, 0.392), (0.20, 0.401), (0, 0.403)], 56).at(s=(1.03, 0.88, 1)).at(0, 0.030, 0), 'linen_sage')
    b.add(cushion(0.46, 0.38, 0.03, 26, 0.45, 0.10, 0.012, 5, 0.15).at(rx=70).at(0.0, 0.270, 0.560), 'velvet_mustard')
    for s in (-1, 1):
        for y, yy in ((-0.215, -0.265), (0.300, 0.380)):
            b.add(tube(smooth_path([(s * 0.355, y, 0.225), (s * 0.375, (y + yy) / 2, 0.11), (s * 0.395, yy, 0.0)], 5), 0.020, 14), c)
        b.add(tube([(s * 0.380, -0.235, 0.105), (s * 0.380, 0.330, 0.105)], 0.010, 10), c)
    b.add(tube([(-0.380, 0.045, 0.105), (0.380, 0.045, 0.105)], 0.010, 10), c)
    return b


def armchair_wing():
    """A high-backed reading chair with wings."""
    b = Builder('Armchair_Wing', (-0.75, 0.60, 0), lm=1.1)
    g = 'velvet_teal'
    b.add(pad(0.92, 0.70, 0.150, 0.040, 10, 0.004).at(0, 0.085, 0.115), g)
    b.add(pad(0.72, 0.68, 0.150, 0.045, 14, 0.018, drop=0.018).at(0, 0.020, 0.254), g)
    m = Matrix.Translation((0, 0.375, 0.250)) @ Matrix.Rotation(math.radians(-10), 4, 'X')
    dim = [('y-', x, z, 0.050, 0.026) for z in (0.17, 0.02) for x in ((-0.19, 0.0, 0.19) if z > 0.1 else (-0.095, 0.095))]
    b.add(pad(0.72, 0.170, 0.790, 0.065, 26, 0.022, dim).xf(m), g)
    for _, x, z, _r, _d in dim:
        b.add(ellipsoid(0.014, 0.008, 0.014, 14, 8).at(x, -0.081, z + 0.395).xf(m), g)
    for s in (-1, 1):
        b.add(pad(0.105, 0.68, 0.290, 0.045, 10, 0.008).at(s * 0.415, 0.080, 0.180), g)
        b.add(pad(0.135, 0.70, 0.095, 0.044, 10, 0.008).at(s * 0.420, 0.075, 0.435), g)
        wing = [(-0.055, 0.0), (0.150, 0.0), (0.165, 0.10), (0.165, 0.46), (0.100, 0.50), (0.020, 0.47), (-0.075, 0.33), (-0.110, 0.18), (-0.095, 0.07)]
        shape = [(p.x, p.y) for p in smooth_path([(x, z, 0) for x, z in wing], 5, closed=True)]
        w = extrude(shape, 0.085, 0.030, 5)
        y = [v.y for v in w.v]
        b.add(w.at(0, -(min(y) + max(y)) / 2, 0).at(rz=90).at(s * 0.395, 0.330, 0.520), g)
        for yy, r in ((-0.210, 0), (0.385, 6)):
            b.add(lathe([(0, 0), (0.014, 0), (0.017, 0.012), (0.027, 0.085), (0.030, 0.120), (0, 0.120)], 18).at(rx=r).at(s * 0.385, yy, 0), 'wood_dark')
    b.add(pad(0.40, 0.115, 0.185, 0.050, 10, 0.015).at(0, 0.235, 0.402), 'linen_rose')
    return b


# ---- bookshelves ----------------------------------------------------------------------------------

def bookshelf_flat():
    """A plain tall cabinet: flush doors without handles below, one open bay above."""
    b = Builder('Bookshelf_Flat', (-0.48, 2.592, 0), lm=1.1)
    p, t = 'paint_white', 0.022
    b.add(box(W - 0.06, D - 0.05, 0.050, 0.0).at(0, 0.015, 0), 'plastic_dark', lm=0.4)
    for s in (-1, 1):
        b.add(box(t, D, TOP - 0.050, 0.002).at(s * (W / 2 - t / 2), 0, 0.050), p)
    b.add(box(W, D, t, 0.002).at(0, 0, TOP - t), p)
    b.add(box(W - 2 * t, 0.012, TOP - 0.09, 0.0).at(0, D / 2 - 0.012, 0.060), p, lm=0.6)
    for z in (0.072, *BOARDS[1:]):
        b.add(box(W - 2 * t, D - 0.012, t, 0.002).at(0, 0, z - t), p)
    # the doors lie inside the sides, with a shadow gap between and round them
    w = (W - 2 * t - 0.012) / 2
    for s in (-1, 1):
        b.add(box(w, 0.018, BOARDS[1] - t - 0.072 - 0.008, 0.0015).at(s * (w / 2 + 0.002), -D / 2 + 0.012, 0.076), p)
        b.add(box(0.012, 0.014, 0.110, 0.003).at(s * 0.016, -D / 2 + 0.0022, 0.62), 'plastic_dark', lm=0.5)
    b.items += _books((2,))
    z = BOARDS[2]
    b.add(lathe([(0, 0), (0.055, 0), (0.075, 0.03), (0.082, 0.09), (0.060, 0.15), (0.030, 0.185), (0.028, 0.215), (0.036, 0.225), (0.030, 0.226), (0.022, 0.21), (0, 0.205)], 36).at(-0.250, -0.02, z), 'ceramic', (0.16, 0.16, 0.17))
    for i, (w1, d1, h1, c) in enumerate(((0.30, 0.21, 0.034, (0.80, 0.78, 0.74)), (0.27, 0.19, 0.028, (0.16, 0.17, 0.19)), (0.25, 0.18, 0.030, (0.62, 0.50, 0.36)))):
        b.add(box(w1, d1, h1 - 0.001, 0.003).at(rz=3 - 3 * i).at(0.150, -0.02, z + (0, 0.034, 0.062)[i]), 'paper', c)
    b.add(ellipsoid(0.044, 0.044, 0.044, 28, 18).at(0.150, -0.02, z + 0.136), 'steel')
    return b


def bookshelf_cube():
    """Boxes of several sizes, some with backs of colour."""
    b = Builder('Bookshelf_Cube', (-0.48, 2.592, 0), lm=1.1)
    o, t = 'wood_oak', 0.026
    for s in (-1, 1):
        b.add(box(t, D, TOP, 0.004).at(s * (W / 2 - t / 2), 0, 0), o)
    b.add(box(W - 2 * t, D, t, 0.003).at(0, 0, TOP - t), o)
    b.add(box(W - 2 * t, D - 0.004, t, 0.003).at(0, 0, 0.015), o)
    for z in BOARDS:
        b.add(box(W - 2 * t, D - 0.008, t, 0.003).at(0, 0, z - t), o)
    lo = (0.041, *BOARDS)
    hi = (*(z - t for z in BOARDS), TOP - t)
    mid = (-0.135, 0.150, -0.150, 0.135)
    tint = {(0, 1): 'velvet_mustard', (1, 0): 'paint_blue', (2, 1): 'paint_blue', (3, 0): 'linen_rose'}
    for r in range(4):
        b.add(box(t, D - 0.010, hi[r] - lo[r], 0.003).at(mid[r], 0, lo[r]), o)
        for e, (x0, x1) in enumerate(((-W / 2 + t, mid[r] - t / 2), (mid[r] + t / 2, W / 2 - t))):
            b.add(box(x1 - x0, 0.012, hi[r] - lo[r], 0.0).at((x0 + x1) / 2, D / 2 - 0.012, lo[r]), tint.get((r, e), o), lm=0.7)
    rnd = random.Random(5)
    for r, x0, x1 in ((3, 0.158, 0.40), (2, -0.415, -0.175), (1, 0.175, 0.40), (0, -0.415, -0.20)):
        x, i = x0, 0
        while x < x1 - 0.045:
            tt, hh, col = rnd.uniform(0.024, 0.045), rnd.uniform(0.215, 0.275), F.BOOK_COLORS[rnd.randrange(len(F.BOOK_COLORS))]
            up = Matrix.Translation((x, -0.060, lo[r] + hh / 2)) @ Matrix(((0, 0, 1, 0), (0, 1, 0, 0), (-1, 0, 0, 0), (0, 0, 0, 1)))
            for c, mat, cc, f, lm in F._book_parts(hh, 0.20, tt, (r * 5 + i) % 16, col):
                b.items.append((c.xf(up), mat, cc, f, lm))
            x += tt + 0.002; i += 1
    # drawers of cane, a bowl, a small globe of glass, a wooden bird
    b.add(pad(0.46, 0.27, 0.235, 0.022, 6, 0.004).at(0.140, -0.020, lo[0]), 'wicker')
    b.add(lathe([(0, 0), (0.040, 0), (0.044, 0.010), (0.092, 0.070), (0.088, 0.072), (0.036, 0.016), (0, 0.014)], 36).at(-0.150, -0.02, lo[1]), 'ceramic', (0.24, 0.40, 0.42))
    b.add(ellipsoid(0.075, 0.055, 0.060, 28, 20).at(0.120, -0.02, lo[2] + 0.075), 'wood_table')
    b.add(ellipsoid(0.036, 0.034, 0.036, 22, 16).at(0.056, -0.02, lo[2] + 0.140), 'wood_table')
    b.add(tube([(0.026, -0.02, lo[2] + 0.138), (0.000, -0.02, lo[2] + 0.130)], [0.010, 0.001], 10), 'brass')
    b.add(tube([(0.175, -0.02, lo[2] + 0.085), (0.255, -0.02, lo[2] + 0.115)], [0.030, 0.012], 12), 'wood_table')
    for s in (-1, 1):
        b.add(ellipsoid(0.0045, 0.0045, 0.0045, 8, 6).at(0.046, -0.02 + s * 0.031, lo[2] + 0.148), 'plastic_black', lm=0.3)
        b.add(tube([(0.115 + s * 0.018, -0.02, lo[2] + 0.025), (0.115 + s * 0.018, -0.02, lo[2])], 0.004, 8), 'wood_dark', lm=0.4)
    b.add(lathe([(0, 0), (0.052, 0), (0.058, 0.010), (0.050, 0.13), (0.026, 0.19), (0.030, 0.21), (0.022, 0.205), (0, 0.195)], 32).at(-0.300, -0.02, lo[3]), 'terracotta')
    return b


def bookshelf_tansu():
    """A chest of drawers in dark wood with iron fittings, open shelves above it."""
    b = Builder('Bookshelf_Tansu', (-0.48, 2.592, 0), lm=1.1)
    o, k, t = 'wood_dark', 'iron_black', 0.028
    for s in (-1, 1):
        b.add(box(t, D, TOP - 0.028, 0.004).at(s * (W / 2 - t / 2), 0, 0), o)
    b.add(box(W + 0.03, D + 0.015, 0.028, 0.005).at(0, -0.005, TOP - 0.028), o)
    b.add(box(W - 2 * t, 0.012, TOP - 0.08, 0.0).at(0, D / 2 - 0.012, 0.050), o, lm=0.6)
    b.add(box(W - 2 * t, D - 0.03, 0.050, 0.003).at(0, 0.006, 0), o)
    for z in BOARDS[1:]:
        b.add(box(W - 2 * t, D - 0.004, 0.026, 0.004).at(0, 0, z - 0.026), o)
    f, inner = -D / 2 + 0.012, W - 2 * t
    rows = ((0.054, 0.246, (1,)), (0.304, 0.226, (0.5, 0.5)), (0.534, 0.118, (1 / 3,) * 3), (0.656, 0.118, (0.62, 0.38)))
    for z, h, parts in rows:
        x = -inner / 2
        for q in parts:
            w = inner * q
            cx = x + w / 2; x += w
            b.add(box(w - 0.006, 0.020, h - 0.006, 0.003).at(cx, f, z + 0.003), 'wood_table')
            for sx in (-1, 1):
                for sz in (0, 1):
                    b.add(box(0.034, 0.003, 0.034, 0.001).at(cx + sx * (w / 2 - 0.021), f - 0.0105, z + 0.005 + sz * (h - 0.044)), k, lm=0.4)
            zz = z + h * 0.56
            b.add(lathe([(0, 0), (0.017, 0), (0.015, 0.003), (0, 0.004)], 20).at(rx=90).at(cx, f - 0.010, zz), k, lm=0.5)
            b.add(tube([(cx + 0.030 * math.cos(a), f - 0.0155, zz - 0.002 + 0.026 * math.sin(a)) for a in [math.radians(180 + i * 15) for i in range(13)]], 0.0033, 8), k, lm=0.5)
    b.items += _books((3,))
    z = BOARDS[1]
    # a tea pot and cups, a round box, a folded cloth
    b.add(lathe([(0, 0), (0.040, 0), (0.066, 0.022), (0.070, 0.050), (0.050, 0.078), (0.022, 0.084), (0.010, 0.088), (0.012, 0.098), (0, 0.102)], 32).at(-0.235, -0.03, z), 'plastic_dark')
    b.add(tube([(-0.172, -0.03, z + 0.040), (-0.128, -0.03, z + 0.072)], [0.012, 0.007], 12), 'plastic_dark')
    b.add(tube(smooth_path([(-0.290, -0.03, z + 0.070), (-0.270, -0.03, z + 0.145), (-0.200, -0.03, z + 0.145), (-0.180, -0.03, z + 0.070)], 6), 0.004, 8), 'wicker', lm=0.5)
    for x, y in ((-0.060, -0.055), (0.015, -0.020)):
        b.add(lathe([(0, 0), (0.018, 0), (0.028, 0.012), (0.031, 0.045), (0.028, 0.045), (0.024, 0.014), (0, 0.010)], 24).at(x, y, z), 'ceramic', (0.42, 0.52, 0.46), lm=0.7)
    for i, c in enumerate(((0.12, 0.17, 0.30), (0.78, 0.73, 0.62), (0.48, 0.12, 0.11))):
        b.add(pad(0.21 - 0.008 * i, 0.20 - 0.008 * i, 0.044, 0.018, 6, 0.003).at(0.235, -0.02, z + 0.043 * i), 'gift', c, lm=0.8)
    return b


# ---- desks ----------------------------------------------------------------------------------------

def desk_slab():
    """One thick board folded down at both ends, with a drawer that shows only as a line."""
    b = Builder('Desk_Slab', *AT, lm=1.1)
    p, t = 'paint_white', 0.050
    b.add(box(1.60, 0.74, t, 0.004, 3).at(0, 0, 0.74 - t), p, lm=1.4)
    for s in (-1, 1):
        b.add(box(t, 0.74, 0.74 - t, 0.004, 3).at(s * (0.80 - t / 2), 0, 0), p)
    b.add(box(1.46, 0.020, 0.250, 0.002).at(0, 0.330, 0.440), p, lm=0.6)
    b.add(box(1.10, 0.50, 0.070, 0.002).at(0, -0.040, 0.620), p, lm=0.7)
    for s in (-1, 1):
        b.add(box(0.545, 0.014, 0.060, 0.0015).at(s * 0.2745, -0.297, 0.624), p)
        b.add(box(0.110, 0.010, 0.007, 0.0015).at(s * 0.2745, -0.305, 0.651), 'plastic_dark', lm=0.5)
    return b


def desk_pipe():
    """A thick board on black iron pipe."""
    b = Builder('Desk_Pipe', *AT, lm=1.1)
    k = 'iron_black'

    b.add(box(1.60, 0.74, 0.052, 0.008, 3).at(0, 0, 0.688), 'wood_table', lm=1.4)
    r = 0.0165
    joint = lambda x, y, z, ax: b.add(lathe([(0, -0.026), (r + 0.004, -0.026), (r + 0.008, -0.020), (r + 0.008, 0.020), (r + 0.004, 0.026), (0, 0.026)], 18).at(**{'x': dict(ry=90), 'y': dict(rx=90), 'z': {}}[ax]).at(x, y, z), k, lm=0.6)
    for s in (-1, 1):
        x = s * 0.665
        for y in (-0.265, 0.265):
            b.add(tube([(x, y, 0.010), (x, y, 0.680)], r, 14), k)
            b.add(lathe([(0, 0), (0.046, 0), (0.046, 0.006), (0.026, 0.010), (0.024, 0.024), (0, 0.024)], 24).at(x, y, 0), k)
            b.add(lathe([(0, 0), (0.046, 0), (0.046, 0.006), (0.026, 0.010), (0.024, 0.024), (0, 0.024)], 24).at(rx=180).at(x, y, 0.688), k)
            joint(x, y, 0.200, 'z')
        b.add(tube([(x, -0.265, 0.200), (x, 0.265, 0.200)], r, 14), k)
        joint(x, 0.0, 0.200, 'y')
    b.add(tube([(-0.665, 0.0, 0.200), (0.665, 0.0, 0.200)], r, 14), k)
    # a crate for papers hangs at one end
    for i in range(3):
        for y in (-0.150, 0.150):
            b.add(box(0.30, 0.012, 0.062, 0.002).at(0.480, y, 0.445 + i * 0.075), 'crate', lm=0.7)
        for sx in (-1, 1):
            b.add(box(0.012, 0.300, 0.062, 0.002).at(0.480 + sx * 0.144, 0, 0.445 + i * 0.075), 'crate', lm=0.7)
    b.add(box(0.30, 0.30, 0.012, 0.0).at(0.480, 0, 0.436), 'crate', lm=0.5)
    for i in range(9):
        b.add(box(0.215, 0.006, 0.190 + 0.010 * (i % 3), 0.001).at(rx=5).at(0.480, -0.105 + 0.024 * i, 0.450), 'paper', ((0.90, 0.84, 0.72), (0.55, 0.62, 0.60), (0.82, 0.62, 0.42))[i % 3], lm=0.4)
    return b


def desk_round():
    """A soft-cornered desk on fat round legs, with an open tray on the top's underside."""
    b = Builder('Desk_Round', *AT, lm=1.1)
    p, w = 'paint_blue', 'wood_oak'
    pts = [(x, z - 0.37) for x, z in _wide(0.80, 0.74, 0.150, 8)]
    top = extrude(pts, 0.044, 0.010, 4)
    y = [v.y for v in top.v]
    b.add(top.at(0, -(min(y) + max(y)) / 2, 0).at(rx=90).at(0, 0, 0.718), w, lm=1.4)
    pts = [(x, z - 0.30) for x, z in _wide(0.72, 0.60, 0.120, 8)]
    apron = extrude(pts, 0.095, 0.006, 2)
    y = [v.y for v in apron.v]
    b.add(apron.at(0, -(min(y) + max(y)) / 2, 0).at(rx=90).at(0, 0.010, 0.650), p, lm=0.9)
    for s in (-1, 1):
        b.add(box(0.46, 0.022, 0.070, 0.010, 3).at(s * 0.300, -0.292, 0.614), w)
        b.add(ellipsoid(0.020, 0.018, 0.020, 20, 14).at(s * 0.300, -0.315, 0.649), 'velvet_mustard')
        for yy in (-0.205, 0.225):
            b.add(lathe([(0, 0), (0.030, 0), (0.038, 0.008), (0.046, 0.30), (0.046, 0.610), (0, 0.610)], 32).at(s * 0.620, yy, 0), p)
            b.add(lathe([(0.0385, 0.0), (0.0400, 0.004), (0.0415, 0.060), (0.0400, 0.064)], 32).at(s * 0.620, yy, 0), w, lm=0.6)
    return b


# ---- beds -----------------------------------------------------------------------------------------

def bed_box():
    """Plain slabs that seem to float on a foot set back in shadow."""
    b = Builder('Bed_Box', (F.BED['x'], F.BED['y'], 0), lm=1.0)
    w, l, o = F.BED['w'], F.BED['l'], 'wood_dark'
    _rails(b, o)
    b.add(box(w + 0.02, 0.060, 0.820, 0.004, 2).at(0, l / 2 - 0.036, 0.085), o)
    b.add(box(w + 0.02, 0.060, 0.455, 0.004, 2).at(0, -l / 2 + 0.036, 0.085), o)
    for s in (-1, 1):
        b.add(box(0.044, l - 0.13, 0.330, 0.004, 2).at(s * (w / 2 - 0.018), 0, 0.085), o)
        b.add(pad(w / 2 - 0.040, 0.045, 0.300, 0.020, 10, 0.008).at(s * (w / 4 - 0.004), l / 2 - 0.084, 0.570), 'linen_sage')
    b.add(box(w - 0.22, l - 0.26, 0.085, 0.0).at(0, 0, 0), 'plastic_dark', lm=0.4)
    return b


def bed_canopy():
    """Four slim posts joined at the top, with a light cloth tied at each side of the head: none above, as the room is seen from there."""
    b = Builder('Bed_Canopy', (F.BED['x'], F.BED['y'], 0), lm=1.0)
    w, l, o, H = F.BED['w'], F.BED['l'], 'wood_oak', 1.78
    _rails(b, o)
    x, y = w / 2 - 0.028, l / 2 - 0.036
    for sx in (-1, 1):
        for sy in (-1, 1):
            b.add(box(0.050, 0.050, H, 0.007, 3).at(sx * x, sy * y, 0), o)
        b.add(box(0.034, 2 * y - 0.05, 0.040, 0.006).at(sx * x, 0, H - 0.045), o)
    for sy in (-1, 1):
        b.add(box(2 * x - 0.05, 0.034, 0.040, 0.006).at(0, sy * y, H - 0.045), o)
    b.add(box(2 * x - 0.05, 0.030, 0.520, 0.006).at(0, y, 0.400), o)
    b.add(box(2 * x - 0.05, 0.040, 0.034, 0.008, 3).at(0, y, 0.918), o)
    b.add(box(2 * x - 0.05, 0.032, 0.270, 0.008).at(0, -y, 0.260), o)
    c = 'linen_curtain'

    for sx in (-1, 1):
        def drop(s, t, sx=sx):
            z = H - 0.010 - t * (H - 0.30)
            tie = math.exp(-((z - 0.86) / 0.20) ** 2)
            wide = 0.30 * (1 - 0.72 * tie) * (0.82 + 0.18 * t)
            return sx * (x + 0.012) + 0.022 * math.sin(s * 2 * math.pi * 5) * (1 - 0.45 * tie), y - 0.045 - wide * s, z
        b.add(grid(drop, 60, 40), c)
        b.add(tube([(sx * (x + 0.012) + 0.024 * math.cos(a), y - 0.090 + 0.052 * math.sin(a), 0.86) for a in [i * math.pi / 10 for i in range(20)]], 0.006, 8, closed=True), 'velvet_mustard', lm=0.5)
    return b


def bed_rattan():
    """A headboard like a rising sun, of cane in a bent frame."""
    b = Builder('Bed_Rattan', (F.BED['x'], F.BED['y'], 0), lm=1.0)
    w, l, c = F.BED['w'], F.BED['l'], 'wicker'
    _rails(b, 'wood_table')
    x, y = w / 2 - 0.030, l / 2 - 0.036
    top = lambda a, k=1.0: Vector((x * math.cos(a) * k, y, 0.520 + 0.560 * math.sin(a) * k))
    arc = [math.pi * i / 36 for i in range(37)]
    b.add(tube([(x, y, 0.0), *[top(a) for a in arc], (-x, y, 0.0)], 0.023, 14), c)
    b.add(tube([top(a, 0.90) for a in arc], 0.010, 10), c)
    b.add(tube([top(a, 0.36) for a in arc], 0.013, 10), c)
    b.add(tube([(-x, y, 0.520), (x, y, 0.520)], 0.016, 12), c)
    for i in range(1, 24):
        a = math.pi * i / 24
        b.add(tube([top(a, 0.36), top(a, 0.985)], 0.0068, 8), c, lm=0.7)
    for i in range(1, 8):
        a = math.pi * i / 8
        b.add(tube([top(a, 0.03), top(a, 0.36)], 0.0068, 8), c, lm=0.7)
    for i in range(1, 12):
        b.add(tube([(-x + 2 * x * i / 12, y, 0.300), (-x + 2 * x * i / 12, y, 0.520)], 0.0068, 8), c, lm=0.6)
    for s in (-1, 1):
        b.add(tube([(s * x, -y, 0.0), (s * x, -y, 0.500)], 0.022, 14), c)
    loop = [(-x, -y, 0.440), (-x + 0.012, -y, 0.490), (-x + 0.060, -y, 0.512), (x - 0.060, -y, 0.512), (x - 0.012, -y, 0.490), (x, -y, 0.440)]
    b.add(tube(smooth_path(loop, 6), 0.021, 14), c)
    b.add(tube([(-x, -y, 0.260), (x, -y, 0.260)], 0.015, 12), c)
    n = 16
    for i in range(n):
        u = -x + 2 * x * (i + 0.5) / n
        for s in (-1, 1):
            b.add(tube([(u, -y, 0.262), (max(-x, min(x, u + s * 0.070)), -y, 0.505)], 0.0062, 7), c, lm=0.6)
    return b


# ---- the corner by the door --------------------------------------------------------------------------

CORNER = (-1.80, 1.16, 0)


def corner_plant():
    """A tall plant with broad leaves in a basket."""
    b = Builder('Corner_Greenery', CORNER, lm=1.0)
    for i in range(15):
        z = 0.012 + i * 0.0225
        r = 0.175 + 0.045 * math.sin((i + 1) / 16 * math.pi * 0.72)
        b.add(tube([((r + 0.003 * math.sin(a * 12 + i * math.pi)) * math.cos(a), (r + 0.003 * math.sin(a * 12 + i * math.pi)) * math.sin(a), z) for a in [j * math.pi / 24 for j in range(48)]], 0.0135, 8, closed=True), 'wicker')
    for s in (-1, 1):
        b.add(tube(smooth_path([(s * 0.200, -0.05, 0.300), (s * 0.262, -0.03, 0.350), (s * 0.262, 0.03, 0.350), (s * 0.200, 0.05, 0.300)], 6), 0.011, 10), 'wicker')
    b.add(lathe([(0, 0.300), (0.195, 0.296), (0.195, 0.280), (0, 0.280)], 32), 'soil')
    rnd = random.Random(4)
    stems = (((0.02, 0.03), (0.09, 0.05), 1.42), ((-0.05, 0.02), (-0.15, 0.05), 1.16), ((0.03, -0.05), (0.05, -0.17), 0.93))
    k = 0
    for (x0, y0), (dx, dy), h in stems:
        path = smooth_path([(x0, y0, 0.28), (x0 + dx * 0.25, y0 + dy * 0.2, 0.28 + (h - 0.28) * 0.35), (x0 + dx * 0.55, y0 + dy * 0.6, 0.28 + (h - 0.28) * 0.7), (x0 + dx, y0 + dy, h)], 6)
        b.add(tube(path, [0.019 - 0.010 * i / (len(path) - 1) for i in range(len(path))], 10), 'bark')
        n = 11 if h > 1.3 else 9 if h > 1 else 7
        for i in range(n):
            q = i / (n - 1)
            j = 0.42 + 0.58 * q
            p = path[min(len(path) - 1, int(j * (len(path) - 1)))]
            a = k * 2.399 + 0.5
            out = Vector((math.cos(a), math.sin(a), 0))
            el = 0.15 + 0.95 * q + rnd.uniform(-0.1, 0.1)
            ln = 0.11 + 0.05 * (1 - q)
            p2 = p + (out * math.cos(el) + Vector((0, 0, math.sin(el)))) * ln
            b.add(tube([p, (p + p2) / 2 + Vector((0, 0, 0.012)), p2], [0.0060, 0.0050, 0.0042], 7, cap=False), 'stem', lm=0.5)
            size = (0.30 - 0.07 * q) * rnd.uniform(0.92, 1.08)
            m = Matrix.Translation(p2) @ Matrix.Rotation(a - math.pi / 2, 4, 'Z') @ Matrix.Rotation(el - 0.55 + rnd.uniform(-0.12, 0.12), 4, 'X') @ Matrix.Rotation(rnd.uniform(-0.25, 0.25), 4, 'Y')
            g = rnd.uniform(0.72, 1.10)
            b.add(leaf(size, size * 0.72, rnd.uniform(0.55, 0.85), 0.12, 1 + k % 2, 6, 11, 0.10, k).xf(m), 'leaf', (g * 0.92, g, g * 0.86), lm=0.8)
            k += 1
    return b


def corner_tent():
    """A small cloth tent on five poles, a nest of cushions in it."""
    b = Builder('Corner_Tent', CORNER, yaw=0, lm=1.0)
    n, R, H, top = 5, 0.560, 1.36, 0.050
    # the way in looks at the viewer and the room
    ang = [math.radians(-98 + 36 + 72 * i) for i in range(n)]
    ang[-1] = math.radians(-98 - 36)
    foot = [Vector((R * math.cos(a), R * math.sin(a), 0)) for a in ang]
    head = [Vector((top * math.cos(a), top * math.sin(a), H)) for a in ang]
    for p, q in zip(foot, head):
        d = (q - p).normalized()
        cross = Vector((0, 0, H + 0.02))
        tip = cross + (cross - p).normalized() * 0.20
        b.add(tube([p, cross.lerp(q, 0.4), tip], [0.0135, 0.0125, 0.0105], 10), 'wood_table')
    for i in range(n):
        j = (i + 1) % n
        if i == n - 1:
            continue
        out = (foot[i] + foot[j]).normalized()

        def side(s, t, i=i, j=j, out=out):
            p = foot[i].lerp(foot[j], s) * 1.0
            q = head[i].lerp(head[j], s)
            v = p.lerp(q, 0.012 + 0.95 * t)
            return v + out * (0.016 - 0.030 * math.sin(s * math.pi) * (1 - t) + 0.004 * math.sin(s * 26) * (1 - t))
        b.add(grid(side, 26, 26).facing(out), 'linen_curtain')
    # the front: closed at the top, drawn aside below and tied
    i, j = n - 1, 0
    out = (foot[i] + foot[j]).normalized()
    for a, c, s0 in ((i, j, 1), (j, i, -1)):
        def flap(s, t, a=a, c=c):
            z = 0.012 + 0.95 * t
            p, q = foot[a].lerp(head[a], z), foot[c].lerp(head[c], z)
            tie = math.exp(-((t - 0.30) / 0.16) ** 2)
            reach = (0.20 + 0.32 * max(0, (t - 0.30) / 0.45) if t > 0.30 else 0.20 + 0.10 * (0.30 - t) / 0.30) * (1 - 0.35 * tie)
            reach = min(0.505, reach)
            v = p.lerp(q, s * reach)
            return v + out * (0.018 + 0.016 * math.sin(s * math.pi * 5) * (1 - t) * (1 - 0.3 * tie))
        b.add(grid(flap, 30, 30).facing(out), 'linen_curtain')
        p = foot[a].lerp(head[a], 0.012 + 0.95 * 0.30)
        q = p.lerp(foot[c].lerp(head[c], 0.30), 0.13) + out * 0.03
        b.add(tube([p + out * 0.036, q + out * 0.012, q - out * 0.03], 0.0085, 8), 'velvet_mustard', lm=0.5)
    # flags round the top
    b.add(lathe([(0.066, -0.020), (0.072, -0.012), (0.072, 0.012), (0.066, 0.020)], 24).at(0, 0, H - 0.015), 'hessian')
    # what lies in it
    b.add(lathe([(0, 0.004), (0.34, 0.004), (0.375, 0.020), (0.365, 0.046), (0.32, 0.058), (0, 0.062)], 44), 'boucle_cream')
    for x, y, rx, rz, s, m, seed in ((0.02, 0.17, 62, 4, 0.32, 'velvet_teal', 3), (-0.17, 0.05, 58, 48, 0.27, 'velvet_mustard', 6), (0.17, 0.03, 56, -46, 0.25, 'linen_rose', 9)):
        b.add(cushion(s, s, 0.02, 22, 0.45, 0.12, 0.014, seed, 0.12).at(rx=rx).at(rz=rz).at(x, y, 0.175), m)
    return b


def corner_clock():
    """A long-case clock and a small stool with a plant."""
    b = Builder('Corner_Clock', (-1.86, 1.16, 0), yaw=-24, lm=1.0)
    o, w = 'wood_dark', 'wood_table'
    b.add(box(0.46, 0.30, 0.075, 0.010, 3).at(0, 0, 0), o)
    b.add(box(0.41, 0.26, 0.330, 0.008, 3).at(0, 0, 0.075), o)
    b.add(box(0.29, 0.014, 0.230, 0.006).at(0, -0.131, 0.125), w)
    b.add(box(0.44, 0.285, 0.028, 0.010, 3).at(0, 0, 0.405), o)
    for s in (-1, 1):
        b.add(box(0.050, 0.210, 0.720, 0.005).at(s * 0.135, 0, 0.433), o)
        b.add(tube([(s * 0.148, -0.112, 0.450), (s * 0.148, -0.112, 1.135)], 0.010, 12), w)
    b.add(box(0.230, 0.012, 0.720, 0.0).at(0, 0.095, 0.433), w)
    b.add(box(0.24, 0.200, 0.045, 0.004).at(0, 0, 0.433), o)
    b.add(box(0.24, 0.200, 0.045, 0.004).at(0, 0, 1.108), o)
    b.add(box(0.212, 0.004, 0.630, 0.0).at(0, -0.088, 0.478), 'glass')
    # pendulum and weights
    b.add(tube([(0, -0.010, 1.110), (0.030, -0.010, 0.640)], 0.0042, 8), 'brass', lm=0.5)
    b.add(lathe([(0, -0.010), (0.044, -0.007), (0.050, 0), (0.044, 0.007), (0, 0.010)], 36).at(rx=90).at(0.032, -0.012, 0.620), 'brass')
    for s, z in ((-1, 0.790), (1, 0.900)):
        b.add(tube([(s * 0.066, 0.030, 1.110), (s * 0.066, 0.030, z)], 0.0018, 6), 'brass', lm=0.3)
        b.add(lathe(round_profile(0.017, 0, 0.115, 0.005, 3), 20).at(s * 0.066, 0.030, z - 0.115), 'brass', lm=0.7)
    b.add(box(0.44, 0.285, 0.030, 0.010, 3).at(0, 0, 1.153), o)
    b.add(box(0.40, 0.250, 0.375, 0.006, 3).at(0, 0, 1.183), o)
    # the hood: an arch
    arch = [(0.215, 0.0), *[(0.215 * math.cos(math.radians(a)), 0.020 + 0.115 * math.sin(math.radians(a))) for a in range(0, 181, 10)], (-0.215, 0.0)]
    h = extrude(arch, 0.280, 0.008, 3)
    y = [v.y for v in h.v]
    b.add(h.at(0, -(min(y) + max(y)) / 2, 1.555), o)
    b.add(ellipsoid(0.024, 0.024, 0.028, 20, 14).at(0, 0, 1.714), 'brass')
    f = -0.1255
    b.add(lathe([(0, 0), (0.158, 0), (0.158, 0.006), (0.150, 0.010), (0, 0.010)], 56).at(rx=90).at(0, f, 1.372), 'brass')
    b.add(lathe([(0, 0), (0.146, 0), (0.146, 0.003), (0, 0.003)], 56).at(rx=90).at(0, f - 0.0095, 1.372), 'ceramic', (0.95, 0.91, 0.82))
    for i in range(12):
        a = math.radians(30 * i)
        long = i % 3 == 0
        b.add(box(0.010 if long else 0.006, 0.0016, 0.026 if long else 0.018, 0.0).at(0, 0, 0.106).at(ry=30 * i).at(0, f - 0.0135, 1.372), 'plastic_dark', lm=0.3)
    for deg, r, t in ((-58, 0.076, 0.0085), (62, 0.112, 0.0060)):
        b.add(box(t, 0.002, r, 0.0008).at(ry=deg).at(0, f - 0.0165, 1.372), 'plastic_dark', lm=0.4)
    b.add(ellipsoid(0.010, 0.005, 0.010, 16, 10).at(0, f - 0.018, 1.372), 'brass', lm=0.4)
    # the stool beside it
    x, y = 0.420, -0.060
    b.add(lathe(round_profile(0.140, 0.318, 0.348, 0.009, 4), 40).at(x, y, 0), w)
    for i in range(3):
        a = math.radians(50 + 120 * i)
        b.add(tube([(x + 0.085 * math.cos(a), y + 0.085 * math.sin(a), 0.322), (x + 0.135 * math.cos(a), y + 0.135 * math.sin(a), 0)], [0.015, 0.011], 12), w)
    _pot(b, x, y, 0.348, 0.080, 0.125)
    rnd = random.Random(9)
    for i in range(12):
        a, q = i * 2.399, i / 11
        p = Vector((x, y, 0.450))
        el = 1.35 - 0.75 * q
        out = Vector((math.cos(a), math.sin(a), 0))
        p2 = p + (out * math.cos(el) + Vector((0, 0, math.sin(el)))) * (0.15 - 0.03 * q)
        b.add(tube([p, p2], [0.0035, 0.0025], 6, cap=False), 'stem', lm=0.4)
        l = rnd.uniform(0.105, 0.135)
        b.add(leaf(l, l * 0.62, 0.8, 0.14, 1 + i % 2, 5, 8, 0.1, i).xf(Matrix.Translation(p2) @ Matrix.Rotation(a - math.pi / 2, 4, 'Z') @ Matrix.Rotation(el - 0.6, 4, 'X')), 'leaf', lm=0.7)
    return b


# ---- the table and its rug: the top at 0.56 --------------------------------------------------------

TABLE = (-0.75, -0.45, 0)


def table_square():
    """A low square table with a shelf under it, on a woven rug with fringes."""
    b = Builder('Table_Square', TABLE, lm=1.2)
    o, w, h = 'wood_oak', 0.84, 0.56
    b.add(box(w, w, 0.036, 0.012, 3).at(0, 0, h - 0.036), o)
    for s in (-1, 1):
        for e in (-1, 1):
            b.add(box(0.058, 0.058, h - 0.036, 0.010, 3).at(s * (w / 2 - 0.052), e * (w / 2 - 0.052), 0), o)
        b.add(box(w - 0.16, 0.024, 0.062, 0.004).at(0, s * (w / 2 - 0.052), h - 0.098), o)
        b.add(box(0.024, w - 0.16, 0.062, 0.004).at(s * (w / 2 - 0.052), 0, h - 0.098), o)
    for i in range(8):
        b.add(box(0.062, w - 0.10, 0.016, 0.003).at(-0.287 + i * 0.082, 0, 0.170), o, lm=0.7)
    for s in (-1, 1):
        b.add(box(w - 0.16, 0.024, 0.030, 0.004).at(0, s * (w / 2 - 0.052), 0.141), o, lm=0.7)
    return b


def rug_woven():
    b = Builder('Rug_Woven', TABLE, lm=0.9)
    wx, wy = 1.13, 0.92
    bands = [(-wx, -0.98, 'rug_edge'), (-0.98, -0.88, 'rug_ring'), (-0.88, -0.78, 'rug'), (-0.78, -0.72, 'rug_ring'), (-0.72, 0.72, 'rug'), (0.72, 0.78, 'rug_ring'), (0.78, 0.88, 'rug'), (0.88, 0.98, 'rug_ring'), (0.98, wx, 'rug_edge')]
    parts = []
    for x0, x1, m in bands:
        def f(s, t, x0=x0, x1=x1):
            y = (t - 0.5) * 2 * wy
            e = min(1, (wy - abs(y)) / 0.02)
            return x0 + (x1 - x0) * s, y, 0.002 + 0.011 * max(0, e)
        parts.append((grid(f, max(2, int((x1 - x0) * 24)), 44).facing((0, 0, 1)), m))
    b.lay(parts)
    for s in (-1, 1):
        for i in range(60):
            y = -wy + 0.02 + (2 * wy - 0.04) * i / 59
            b.add(tube([(s * (wx - 0.005), y, 0.010), (s * (wx + 0.030), y + 0.004 * math.sin(i * 2.1), 0.007), (s * (wx + 0.062), y + 0.007 * math.sin(i * 1.3), 0.003)], [0.0050, 0.0045, 0.0055], 6), 'throw_yarn', lm=0.3)
    return b


def table_drum():
    """A round of marble on a fluted drum."""
    b = Builder('Table_Drum', TABLE, lm=1.2)
    r, h = 0.50, 0.56
    b.add(disc_uv(lathe(round_profile(r, h - 0.034, h, 0.008, 4), 96)), 'slab')

    def flute(s, t):
        a = 2 * math.pi * s
        k = 0.262 - 0.020 * (1 - abs(math.sin(a * 14))) ** 1.6
        return k * math.cos(a), k * math.sin(a), 0.022 + (h - 0.034 - 0.022) * t
    b.add(grid(flute, 336, 4).outward(), 'wood_dark')
    b.add(lathe(round_profile(0.262, 0.0, 0.024, 0.005, 3), 72), 'wood_dark')
    return b


def rug_plain():
    b = Builder('Rug_Plain', TABLE, lm=0.9)
    wx, wy, r = 1.16, 0.95, 0.22

    def f(s, t):
        a, q = 2 * math.pi * s, t
        c, d = math.cos(a), math.sin(a)
        # a rectangle with round corners, from its middle outwards
        k = (abs(c / wx) ** 7 + abs(d / wy) ** 7) ** (-1 / 7)
        e = max(0, (q - 0.965) / 0.035)
        return q * k * c, q * k * d, 0.001 + 0.013 * (1 - e ** 3)
    inner = lambda s, t: f(s, t * 0.955)
    outer = lambda s, t: f(s, 0.955 + 0.045 * t)
    flat = lambda g: Chunk(g.v, g.f, [[(g.v[i].x, g.v[i].y) for i in q] for q in g.f], g.smooth)
    return b.lay([(flat(grid(inner, 96, 12)).facing((0, 0, 1)), 'rug'), (flat(grid(outer, 96, 4)).facing((0, 0, 1)), 'rug_ring')])


def table_stump():
    """A slice of a trunk on its own stump."""
    b = Builder('Table_Stump', TABLE, lm=1.2)
    h = 0.56

    def r_of(a, r):
        return r * (1 + 0.035 * math.sin(a * 2 + 0.6) + 0.022 * math.sin(a * 5 + 2) + 0.010 * math.sin(a * 11))

    def slab(s, t):
        a = 2 * math.pi * s
        r, z = ((0, h), (0.475, h), (0.487, h - 0.006), (0.494, h - 0.028), (0.480, h - 0.062), (0.468, h - 0.066), (0, h - 0.066))[round(t * 6)]
        return r_of(a, r) * math.cos(a), r_of(a, r) * math.sin(a), z
    g = grid(slab, 96, 6)
    top = g.only(lambda p: p.z > h - 0.004)
    b.add(disc_uv(top).facing((0, 0, 1)), 'wood_table')
    b.add(g.only(lambda p: h - 0.064 < p.z <= h - 0.004).outward(), 'bark')
    b.add(disc_uv(g.only(lambda p: p.z <= h - 0.064)).facing((0, 0, -1)), 'wood_table', lm=0.6)
    for i, r in enumerate((0.06, 0.125, 0.19, 0.25, 0.305, 0.355, 0.40, 0.44)):
        b.add(tube([(r_of(a, r) * math.cos(a) + 0.02 * (1 - r / 0.48), r_of(a, r) * math.sin(a), h - 0.0016) for a in [j * math.pi / 36 for j in range(72)]], 0.0026, 6, closed=True), 'wood_dark', lm=0.25)

    def trunk(s, t):
        a = 2 * math.pi * s
        r = 0.175 + 0.085 * (1 - t) ** 3.2 * (1 + 0.55 * math.sin(a * 5 + 1)) + 0.012 * math.sin(a * 9) + 0.035 * t ** 4
        return r_of(a, r) * math.cos(a), r_of(a, r) * math.sin(a), (h - 0.064) * t
    b.add(grid(trunk, 96, 24).outward(), 'bark')
    return b


def rug_braid():
    """An oval of thick braid wound outwards from its middle."""
    b = Builder('Rug_Braid', TABLE, yaw=8, lm=0.9)
    n, wide, wx, flat = 16, 0.058, 0.34, 0.30

    def edge(s, r):
        """A point of the line that runs at r round a straight middle; `flat` of its way is straight."""
        s = s % 1
        half, u = s >= 0.5, (s % 0.5) * 2
        if u < flat:
            x, y = wx - 2 * wx * u / flat, r
        else:
            a = math.pi / 2 + math.pi * (u - flat) / (1 - flat)
            x, y = -wx + r * math.cos(a), r * math.sin(a)
        return (-x, -y) if half else (x, y)
    parts = []
    look = ('rug', 'rug', 'rug_edge', 'rug_edge', 'rug_ring', 'rug', 'rug', 'rug_edge')
    for i in range(n):
        beat = round((4 * wx + 2 * math.pi * (i + 0.5) * wide) / 0.075)

        def ring(s, t, i=i, beat=beat):
            x, y = edge(s, (i + t) * wide)
            plait = 0.0035 * abs(math.sin(math.pi * (s * beat + 0.5 * t)))
            return x, y, 0.002 + (0.010 + plait) * math.sin(math.pi * (0.06 + 0.88 * t)) ** 0.6
        g = grid(ring, max(60, beat * 6), 5).facing((0, 0, 1))
        parts.append((Chunk(g.v, g.f, [[(g.v[k].x, g.v[k].y) for k in q] for q in g.f], g.smooth), look[i % len(look)] if i < n - 1 else 'rug_ring'))
    return b.lay(parts)


# ---- the seat on the floor --------------------------------------------------------------------------

def zabuton():
    """Flat square cushions in a pile, as high as the round one so that sitting stays the same: thick woven cloth,
    drawn into creases at the corners and the middle, with tassels of yarn."""
    b = Builder('Pouf_Zabuton', (-1.62, -1.10, 0), yaw=12, lm=1.1)
    w, step, yarn = 0.58, 0.0885, 'throw_yarn'
    half = w / 2

    def creased(seed, middle):
        def at(p):
            side = 1 if p.z > 0.012 else -1
            dz, e = 0.0, half - max(abs(p.x), abs(p.y))
            for cx in (-1, 1):
                for cy in (-1, 1):
                    dx, dy = cx * half - p.x, cy * half - p.y
                    r = math.hypot(dx, dy)
                    a = math.atan2(dy * cy, dx * cx)
                    dz += 0.0075 * math.sin(a * 11 + seed + cx) * math.exp(-r / 0.085) * min(1, r / 0.03)
            t = p.x if abs(p.y) > abs(p.x) else p.y
            dz += 0.0035 * math.sin(t * 95 + 5 * fbm((t * 9 + seed, seed, 0), 2)) * math.exp(-max(0, e) / 0.030) * min(1, max(0, e) / 0.010)
            dz += 0.006 * fbm((p.x * 6 + seed, p.y * 6, side * 2.0), 3) * min(1, max(0, e) / 0.05)
            if middle and side > 0:
                r = math.hypot(p.x, p.y)
                dz += 0.0065 * math.sin(math.atan2(p.y, p.x) * 9 + 1) * math.exp(-(r / 0.075) ** 2) * min(1, r / 0.02) - 0.030 * math.exp(-(r / 0.052) ** 2)
            return p.x, p.y, p.z + side * dz
        return at
    for i, (m, r) in enumerate((('zabuton_plain', -6), ('zabuton', 5), ('zabuton_warm', -3), ('zabuton', 6))):
        z = 0.037 + i * step
        c = cushion(w, w, 0.024, 56 if i == 3 else 40, 0.15 if i < 3 else 0.24, 0.05, 0.0, 4 + i, 0.096)
        c = boxmap(c.warp(creased(i * 2.3, i == 3))).at(rz=r).at(0, 0, z)
        b.add(c, m)
        for q in range(4):
            a = math.radians(r + 45 + 90 * q)
            d, side = Vector((math.cos(a), math.sin(a), 0)), Vector((-math.sin(a), math.cos(a), 0))
            p = d * (w * 0.703) + Vector((0, 0, z + 0.012))
            b.add(tube([p + d * 0.013 + (side * math.cos(t) + Vector((0, 0, 1)) * math.sin(t)) * 0.0075 for t in [k * math.pi / 5 for k in range(10)]], 0.0032, 6, closed=True), yarn, lm=0.3)
            for k in range(15):
                t = k * 2.399
                o = (side * math.cos(t) + Vector((0, 0, 1)) * math.sin(t)) * 0.0075 * math.sqrt((k + 0.5) / 15)
                b.add(tube([p + o * 0.7, p + d * 0.013 + o, p + d * 0.021 + o * 1.25 - Vector((0, 0, 0.009)), p + d * 0.024 + o * 1.5 - Vector((0, 0, 0.026)), p + d * 0.023 + o * 1.7 - Vector((0, 0, 0.046 + 0.003 * math.sin(k * 3)))], [0.0028, 0.0028, 0.0031, 0.0031, 0.0028], 5), yarn, lm=0.25)
    crown = max(v.z for v in c.v if math.hypot(v.x, v.y) < 0.014)
    for k in range(8):
        a = k * math.pi / 4 + 0.4 + 0.15 * math.sin(k * 5)
        d = Vector((math.cos(a), math.sin(a), 0))
        b.add(tube([Vector((0, 0, crown)), d * 0.012 + Vector((0, 0, crown + 0.011)), d * (0.034 + 0.006 * math.sin(k * 2.7)) + Vector((0, 0, crown + 0.012))], 0.0027, 6), yarn, lm=0.3)
    return b


ALL = dict(chair=dict(steel=armchair_steel, rattan=armchair_rattan, wing=armchair_wing),
           shelf=dict(flat=bookshelf_flat, cube=bookshelf_cube, tansu=bookshelf_tansu),
           desk=dict(slab=desk_slab, pipe=desk_pipe, round=desk_round),
           bed=dict(box=bed_box, canopy=bed_canopy, rattan=bed_rattan),
           corner=dict(plant=corner_plant, tent=corner_tent, clock=corner_clock),
           table=dict(square=(table_square, rug_woven), drum=(table_drum, rug_plain), stump=(table_stump, rug_braid)),
           pouf=dict(zabuton=zabuton))
