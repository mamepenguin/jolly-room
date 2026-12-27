"""Other furniture for the places of the diorama. A piece keeps what the room holds on to: where it stands, the height of the
seat, the desk top, the shelf boards and the mattress."""
import math

from mathutils import Matrix, Vector

from kit.geo import Builder, box, cushion, ellipsoid, extrude, grid, lathe, pad, round_profile, smooth_path, tube
from . import furniture as F


# ---- armchairs: seat at 0.40, front towards -y ---------------------------------------------------

def armchair_wood():
    """An open wooden frame with loose cushions."""
    b = Builder('Armchair_Wood', (-0.75, 0.60, 0), lm=1.1)
    w, g = 'wood_table', 'velvet_mustard'
    for s in (-1, 1):
        x = s * 0.475
        b.add(lathe([(0, 0), (0.014, 0), (0.017, 0.01), (0.027, 0.30), (0.024, 0.525), (0, 0.525)], 20).at(rx=-5).at(x, -0.285, 0), w)
        b.add(lathe([(0, 0), (0.014, 0), (0.017, 0.01), (0.027, 0.30), (0.024, 0.525), (0, 0.525)], 20).at(rx=7).at(x, 0.445, 0), w)
        b.add(box(0.030, 0.70, 0.055, 0.008, 3).at(x, 0.075, 0.205), w)
        b.add(pad(0.085, 0.86, 0.034, 0.015, 6).at(x, 0.055, 0.520), w)
    for y in (-0.255, 0.405):
        b.add(box(0.93, 0.030, 0.055, 0.008, 3).at(0, y, 0.205), w)
    for i in range(6):
        b.add(box(0.92, 0.060, 0.014, 0.003).at(0, -0.19 + i * 0.105, 0.240), w)
    m = Matrix.Translation((0, 0.400, 0.235)) @ Matrix.Rotation(math.radians(-14), 4, 'X')
    for s in (-1, 1):
        b.add(box(0.034, 0.028, 0.60, 0.008, 3).at(s * 0.40, 0, 0).xf(m), w)
    b.add(pad(0.88, 0.030, 0.075, 0.013, 6).at(0, 0, 0.555).xf(m), w)
    for i in range(7):
        b.add(box(0.026, 0.014, 0.54, 0.004).at(-0.30 + i * 0.10, 0, 0.02).xf(m), w)
    b.add(pad(0.86, 0.70, 0.140, 0.050, 14, 0.018, drop=0.018).at(0, 0.035, 0.256), g)
    m2 = Matrix.Translation((0, 0.285, 0.385)) @ Matrix.Rotation(math.radians(-14), 4, 'X')
    for s in (-1, 1):
        b.add(pad(0.425, 0.150, 0.440, 0.060, 14, 0.024).at(s * 0.216, 0, 0).xf(m2), g)
    return b


def armchair_round():
    """A tub chair: one curved back that runs round into the arms."""
    b = Builder('Armchair_Round', (-0.75, 0.60, 0), lm=1.1)
    c = 'boucle_cream'
    span = 122

    def shell(s, t):
        a = math.radians(-span + 2 * span * s)
        back = 0.5 + 0.5 * math.cos(a * 180 / span)
        top = 0.545 + 0.275 * back ** 1.3
        # round the section: outside up, over the rim, inside down
        q = 2 * math.pi * t
        thick, mid = 0.060, (0.135 + top) / 2
        r = 0.445 + thick * math.copysign(abs(math.cos(q)) ** 0.55, math.cos(q)) + 0.05 * (0.5 + 0.5 * math.sin(q)) * back
        z = mid + (top - 0.135) / 2 * math.copysign(abs(math.sin(q)) ** 0.55, math.sin(q))
        e = min(s, 1 - s) / 0.035
        if e < 1:
            k = math.sqrt(max(0.0, 1 - (1 - e) ** 2))
            r = 0.445 + (r - 0.445) * k
            z = mid + (z - mid) * (0.90 + 0.10 * k)
        return r * math.sin(a), 0.03 + r * math.cos(a) * 0.93, z
    g = grid(shell, 72, 40)
    b.add(g if _outward(g) else g.flipped(), c)
    b.add(lathe(round_profile(0.415, 0.135, 0.265, 0.030, 5), 56).at(0, 0.0, 0), c)
    b.add(lathe([(0, 0.262), (0.33, 0.262), (0.385, 0.275), (0.408, 0.315), (0.402, 0.362), (0.36, 0.388), (0.20, 0.399), (0, 0.402)], 56).at(0, -0.030, 0), c)
    b.add(cushion(0.44, 0.34, 0.03, 26, 0.45, 0.10, 0.012, 7, 0.15).at(rx=72).at(0.0, 0.235, 0.545), 'linen_rose')
    for sx in (-1, 1):
        for sy in (-1, 1):
            x, y = sx * 0.27, 0.01 + sy * 0.25
            b.add(tube([(x, y, 0.145), (x * 1.16, y + sy * 0.035, 0.0)], [0.023, 0.014], 14), 'wood_dark')
    return b


def _outward(g):
    """Whether the faces of a closed skin look out of it."""
    c = sum(g.v, Vector()) / len(g.v)
    f = max(g.f, key=lambda f: g.v[f[0]].y)
    return g._area(f).dot(g.v[f[0]] - c) > 0


# ---- bookshelves: boards at 0.440, 0.805 and 1.165, the top at 1.592 -----------------------------

W, D, BOARDS, TOP = 0.90, 0.36, (0.440, 0.805, 1.165), 1.592


def _books(rows):
    """The books of the oak shelf, those of the rows asked for."""
    edges = (0.0, *BOARDS, 9.0)
    out = []
    for it in F.bookshelf().items:
        if it[1] == 'wood_oak':
            continue
        z = sum(v.z for v in it[0].v) / len(it[0].v)
        if any(edges[r] < z < edges[r + 1] for r in rows):
            out.append(it)
    return out


def bookshelf_white():
    """A painted dresser: panelled doors below, open shelves above."""
    b = Builder('Bookshelf_White', (-0.48, 2.592, 0), lm=1.1)
    p, t = 'paint_white', 0.030
    for s in (-1, 1):
        b.add(box(t, D, TOP - 0.032, 0.005).at(s * (W / 2 - t / 2), 0, 0), p)
    b.add(box(W + 0.07, D + 0.045, 0.032, 0.010, 3).at(0, -0.012, TOP - 0.032), p)
    b.add(box(W + 0.03, D + 0.020, 0.030, 0.008, 3).at(0, -0.008, TOP - 0.062), p)
    b.add(box(W + 0.02, D + 0.004, 0.075, 0.006).at(0, 0, 0), p)
    b.add(box(W - 2 * t, 0.012, TOP - 0.10, 0.0).at(0, D / 2 - 0.012, 0.07), 'paint_blue', lm=0.6)
    for z in BOARDS[1:]:
        b.add(box(W - 2 * t, D - 0.02, 0.024, 0.004).at(0, 0, z - 0.024), p)
    b.add(box(W + 0.03, D + 0.004, 0.028, 0.008, 3).at(0, 0, BOARDS[1] - 0.028), p)
    # the doors stand inside the sides: whoever walks up leans in, and a front further out goes into the body
    w = (W - 2 * t - 0.002) / 2
    for s in (-1, 1):
        x = s * w / 2
        y = -D / 2 + 0.032
        b.add(box(w - 0.006, 0.020, 0.690, 0.004).at(x, y, 0.082), p)
        for dx, dz, sx, sz in ((0, 0, w - 0.006, 0.070), (0, 0.620, w - 0.006, 0.070), (-(w / 2 - 0.038), 0.070, 0.070, 0.550), (w / 2 - 0.038, 0.070, 0.070, 0.550)):
            b.add(box(sx, 0.014, sz, 0.004).at(x + dx, y - 0.015, 0.082 + dz), p)
        b.add(ellipsoid(0.014, 0.014, 0.014, 18, 12).at(-s * 0.036, y - 0.034, 0.470), 'brass')
    b.items += _books((2, 3))
    return b


def bookshelf_iron():
    """Dark boards in an open frame of black iron."""
    b = Builder('Bookshelf_Iron', (-0.48, 2.592, 0), lm=1.1)
    k, o = 'iron_black', 'wood_dark'
    x, y = W / 2 - 0.013, D / 2 - 0.013
    for sx in (-1, 1):
        for sy in (-1, 1):
            b.add(box(0.026, 0.026, TOP - 0.030, 0.003).at(sx * x, sy * y, 0), k)
        for z in (0.045, *(h - 0.052 for h in BOARDS), TOP - 0.056):
            b.add(box(0.022, D - 0.052, 0.022, 0.002).at(sx * x, 0, z), k)
    for z in (0.070, *BOARDS):
        b.add(box(W - 0.054, D - 0.010, 0.030, 0.004, 3).at(0, 0, z - 0.030), o)
    b.add(box(W + 0.03, D + 0.02, 0.034, 0.006, 3).at(0, -0.006, TOP - 0.034), o)
    for a, c in (((-x, 0.09), (x, 0.80)), ((x, 0.09), (-x, 0.80))):
        b.add(tube([(a[0], y + 0.004, a[1]), (c[0], y + 0.004, c[1])], 0.0055, 8), k)
    b.items += _books((1, 2, 3))
    for x0 in (-0.213, 0.213):
        w, d, h = 0.35, 0.29, 0.24
        n = 9
        for i in range(n):
            z = 0.082 + h * i / n
            g = 1 + 0.10 * i / n
            q = [(sx * w / 2 * g, sy * d / 2 * g, z) for sx, sy in ((-1, -1), (0, -1), (1, -1), (1, 0), (1, 1), (0, 1), (-1, 1), (-1, 0))]
            b.add(tube(smooth_path([(px * (0.94 if abs(px) > 0.01 and abs(py) > 0.01 else 1), py * (0.94 if abs(px) > 0.01 and abs(py) > 0.01 else 1), pz) for px, py, pz in q], 5, closed=True), 0.0150, 8, closed=True).at(x0, -0.005, 0), 'wicker')
        b.add(box(w * 0.92, d * 0.9, 0.01, 0.0).at(x0, -0.005, 0.072), 'wicker', lm=0.3)
        b.add(pad(w * 0.96, d * 0.94, 0.060, 0.028, 8, 0.012).at(x0, -0.005, 0.250), 'linen_sage')
    return b


# ---- desks: 1.60 by 0.74, the top at 0.74, the sitter at -y ---------------------------------------

AT = ((1.92, -1.48, 0), -90)


def _knob(b, x, y, z, m='brass', r=0.012):
    b.add(ellipsoid(r, r, r, 16, 10).at(x, y - 0.014, z), m)


def desk_trestle():
    """An oak top on two trestles, a shallow tray of drawers under it."""
    b = Builder('Desk_Trestle', *AT, lm=1.1)
    o = 'wood_oak'
    b.add(box(1.60, 0.74, 0.036, 0.008, 3).at(0, 0, 0.704), o, lm=1.4)
    for s in (-1, 1):
        x = s * 0.60
        b.add(box(0.075, 0.62, 0.045, 0.006, 3).at(x, 0, 0.659), o)
        for sy in (-1, 1):
            for e in (-1, 1):
                b.add(tube([(x + e * 0.022, sy * 0.245, 0.665), (x + e * 0.125, sy * 0.300, 0.0)], [0.021, 0.015], 14), o)
        b.add(box(0.030, 0.50, 0.030, 0.006).at(x + 0.070, 0, 0.270), o)
        b.add(box(0.030, 0.50, 0.030, 0.006).at(x - 0.070, 0, 0.270), o)
        for i in range(5):
            b.add(box(0.150, 0.055, 0.012, 0.003).at(x, -0.18 + i * 0.09, 0.300), o)
    for i in range(3):
        x = -0.34 + i * 0.34
        b.add(box(0.334, 0.36, 0.082, 0.003).at(x, -0.115, 0.622), o, lm=0.8)
        b.add(box(0.322, 0.014, 0.070, 0.005).at(x, -0.300, 0.628), 'paint_white')
        _knob(b, x, -0.306, 0.663)
    for i, (w, h, col) in enumerate(((0.24, 0.036, (0.16, 0.30, 0.42)), (0.22, 0.030, (0.72, 0.30, 0.20)), (0.23, 0.040, (0.85, 0.74, 0.52)))):
        z = 0.312 + sum((0.036, 0.030, 0.040)[:i])
        b.add(box(0.17, w, h - 0.001, 0.003).at(rz=3 - 4 * i).at(0.60, 0.02, z), 'plastic_white', col)
    return b


def desk_walnut():
    """A dark writing desk on tapered, splayed legs, with a pair of drawers either side."""
    b = Builder('Desk_Walnut', *AT, lm=1.1)
    o = 'wood_dark'
    b.add(box(1.60, 0.74, 0.030, 0.010, 3).at(0, 0, 0.710), o, lm=1.4)
    for s in (-1, 1):
        x = s * 0.555
        b.add(box(0.43, 0.64, 0.235, 0.010, 3).at(x, 0.005, 0.477), o)
        for z, h in ((0.488, 0.100), (0.596, 0.100)):
            b.add(box(0.395, 0.016, h, 0.006).at(x, -0.320, z), o)
            b.add(tube(smooth_path([(x - 0.045, -0.328, z + h / 2), (x - 0.040, -0.348, z + h / 2), (x + 0.040, -0.348, z + h / 2), (x + 0.045, -0.328, z + h / 2)], 5), 0.0045, 8), 'brass')
        for sy in (-1, 1):
            b.add(tube([(s * 0.690, sy * 0.250, 0.490), (s * 0.735, sy * 0.300, 0.050)], [0.027, 0.0165], 16), o)
            b.add(tube([(s * 0.735, sy * 0.300, 0.050), (s * 0.7401, sy * 0.3057, 0.0)], [0.0172, 0.0145], 16), 'brass')
    b.add(box(0.70, 0.60, 0.060, 0.006).at(0, 0.02, 0.652), o, lm=0.8)
    b.add(box(1.36, 0.018, 0.20, 0.004).at(0, 0.300, 0.480), o)
    return b


# ---- beds: the mattress and all that lies on it stay as they are ----------------------------------

def _rails(b, m):
    """What bears the mattress. The open side's oak rail belongs to the sheets, so this one is cased round it."""
    w, l = F.BED['w'], F.BED['l']
    b.add(box(0.032, l - 0.14, 0.17, 0.008).at(w / 2 - 0.035, 0, 0.23), m)
    b.add(box(0.038, l - 0.13, 0.176, 0.008).at(-(w / 2 - 0.035), 0, 0.227), m)
    b.add(box(w - 0.10, l - 0.12, 0.02, 0.0).at(0, 0, 0.30), 'wood_oak', lm=0.3)


def bed_iron():
    """White iron tube, arched at the head and at the foot, with brass knobs."""
    b = Builder('Bed_Iron', (F.BED['x'], F.BED['y'], 0), lm=1.0)
    w, l, k = F.BED['w'], F.BED['l'], 'iron_white'
    _rails(b, k)
    for y, post, rise, mid in ((l / 2 - 0.036, 0.900, 0.210, 0.600), (-l / 2 + 0.036, 0.560, 0.0, 0.330)):
        x = w / 2 - 0.035
        for s in (-1, 1):
            b.add(tube([(s * x, y, 0.0), (s * x, y, post)], 0.021, 16), k)
            b.add(ellipsoid(0.030, 0.030, 0.030, 22, 14).at(s * x, y, post + 0.024), 'brass')
            b.add(lathe(round_profile(0.027, 0, 0.012, 0.004, 3), 20).at(s * x, y, post - 0.012), 'brass')
        crown = [(x * math.sin(math.radians(a)), y, post - 0.045 + rise * math.cos(math.radians(a))) for a in range(-90, 91, 6)]
        b.add(tube(crown if rise else [(-x, y, post - 0.045), (x, y, post - 0.045)], 0.015, 12), k)
        b.add(tube([(-x, y, mid), (x, y, mid)], 0.013, 12), k)
        for i in range(1, 8):
            u = -x + 2 * x * i / 8
            top = post - 0.045 + rise * math.sqrt(max(0.0, 1 - (u / x) ** 2))
            b.add(tube([(u, y, mid), (u, y, top)], 0.0085, 10), k)
            b.add(ellipsoid(0.015, 0.015, 0.018, 14, 10).at(u, y, (mid + top) / 2), 'brass')
    return b


def bed_padded():
    """An upholstered bed: a high buttoned head, a low padded foot."""
    b = Builder('Bed_Padded', (F.BED['x'], F.BED['y'], 0), lm=1.0)
    w, l, c = F.BED['w'], F.BED['l'], 'velvet_teal'
    _rails(b, c)
    y = l / 2 - 0.036
    b.add(pad(w + 0.01, 0.072, 1.000, 0.032, 10).at(0, y, 0.100), c)
    n, m = 5, 2
    cw, ch = (w - 0.05) / n, 0.235
    for i in range(n):
        for j in range(m):
            b.add(pad(cw - 0.002, 0.050, ch - 0.002, 0.024, 10, 0.014).at(-(w - 0.05) / 2 + cw * (i + 0.5), y - 0.034, 0.600 + ch * j), c)
    b.add(pad(w + 0.01, 0.080, 0.440, 0.036, 10, 0.004).at(0, -l / 2 + 0.036, 0.100), c)
    for s in (-1, 1):
        for yy in (y, -l / 2 + 0.036):
            b.add(lathe([(0, 0), (0.016, 0), (0.024, 0.105), (0, 0.105)], 18).at(s * (w / 2 - 0.07), yy, 0), 'wood_dark')
    return b
