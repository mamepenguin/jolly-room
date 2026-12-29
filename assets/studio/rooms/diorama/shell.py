"""The shell of the room: floor, walls, window, door, trims, and the island it stands on.
Blender axes: x right, y away from the viewer, z up; the open sides are -x and -y."""
import math
import random

from mathutils import Vector

from kit.geo import (Builder, Chunk, box, ellipsoid, extrude, fbm, grid, image_quad, lathe, pad, quad, rock,
                     round_profile, smooth_path, tube)

HX, HY, WALL, T = 2.3, 2.8, 2.7, 0.16
DADO = 0.82
BASE_H = 0.27
WIN = dict(y=0.10, w=1.30, z0=0.95, z1=2.25)
DOOR = dict(x=-1.61, w=1.10, h=1.95)


UP = (0, 0, 1)

def floor():
    b = Builder('Floor', lm=1.5)
    b.add(quad((-HX, -HY, 0), (HX, -HY, 0), (HX, HY, 0), (-HX, HY, 0), nu=8, nv=10), 'floor')
    return b


def plinth():
    """Timber edging under the floor on the two open sides, and a plain one behind."""
    b = Builder('Plinth', lm=0.7)
    x0, x1, y0, y1 = -HX - 0.14, HX + T + 0.02, -HY - 0.14, HY + T + 0.02
    for z, h in ((-BASE_H, 0.13), (-BASE_H + 0.136, 0.134)):
        b.add(box(x1 - x0, 0.05, h, 0.008).at((x0 + x1) / 2, y0 + 0.025, z), 'wood_base')
        b.add(box(0.05, y1 - y0 - 0.05, h, 0.008).at(x0 + 0.025, (y0 + y1) / 2 + 0.025, z), 'wood_base')
        b.add(box(x1 - x0 - 0.06, 0.05, h, 0.008).at((x0 + x1) / 2 + 0.03, y1 - 0.025, z), 'wood_base')
        b.add(box(0.05, y1 - y0 - 0.1, h, 0.008).at(x1 - 0.025, (y0 + y1) / 2, z), 'wood_base')
    # bed of the turf edging
    b.add(box(x1 - x0 - 0.01, 0.23, 0.02, 0.0).at((x0 + x1) / 2, y0 + 0.12, -0.0235), 'moss')
    b.add(box(0.23, y1 - y0 - 0.01, 0.02, 0.0).at(x0 + 0.12, (y0 + y1) / 2, -0.0235), 'moss')
    return b


def strips():
    """The two rolls of turf along the open edges, as [((s, t) -> (point, normal), length)]."""
    def strip(p, d, n, length, seed):
        def f(s, t):
            a = math.pi * t
            w = 0.066 + 0.012 * fbm((s * length * 2.2 + seed, t * 2, 1.7), 2)
            h = (0.036 + 0.016 * fbm((s * length * 1.7 + seed, 4.2, t), 3)) * min(1, (1 - s) * length / 0.05) ** 0.5
            q = Vector(p) + Vector(d) * (s * length)
            out = Vector(n) * -math.cos(a)
            return q + out * w + Vector((0, 0, math.sin(a) * h - 0.008)), (out + Vector((0, 0, math.sin(a)))).normalized()
        return f, length
    return [strip((-HX - 0.075, -HY - 0.07, 0), (1, 0, 0), (0, 1, 0), 2 * HX + T + 0.082, 3),
            strip((-HX - 0.072, -HY - 0.02, 0), (0, 1, 0), (1, 0, 0), 2 * HY + 0.16, 9)]


def turf_edge():
    """The strip of turf along the open edges of the floor."""
    b = Builder('Turf_Edge', lm=0.9)

    for f, length in strips():
        b.add(grid(lambda s, t: f(s, t)[0], int(length * 14), 7).facing(UP), 'turf')

    def corner(s, t):
        a, r = 2 * math.pi * s, 0.080 * math.sin(math.pi / 2 * t) * (1 + 0.10 * fbm((math.cos(2 * math.pi * s) * 2, math.sin(2 * math.pi * s) * 2, 3), 2))
        return (-HX - 0.073 + r * math.cos(a), -HY - 0.070 + r * math.sin(a), 0.044 * math.cos(math.pi / 2 * t) - 0.006)
    b.add(grid(corner, 24, 6).facing(UP), 'turf')
    return b


def outline(a, grow=0.0):
    """Plan of the island at angle a: the house's rectangle with rounded, uneven corners."""
    n = 5.5
    ca, sa = math.cos(a), math.sin(a)
    e = grow + 0.09 * fbm((ca * 1.6 + 7, sa * 1.6, 0.3), 3)
    ax, ay = HX + 0.40 + e, HY + 0.40 + e
    r = (abs(ca / ax) ** n + abs(sa / ay) ** n) ** (-1 / n)
    return r * ca + 0.05, r * sa + 0.02


def ground(s, t):
    """The turf of the island: s once round it, t from under the floor to the rim."""
    a = -2 * math.pi * s
    x, y = outline(a, 0.54 * t - 0.40)
    t = max(0.0, (0.54 * t - 0.12) / 0.42)
    k = max(0, t - 0.66) / 0.34
    return x, y, -BASE_H - 0.03 + 0.05 * fbm((x * 1.5, y * 1.5, 5), 3) - 0.10 * t * t - 0.16 * k * k


def island():
    b = Builder('Island', lm=0.35)
    b.add(grid(ground, 110, 15).facing(UP), 'turf_ground', lm=1.45)

    def rockface(s, t):
        a = -2 * math.pi * s
        x0, y0 = outline(a, 0.085)
        d = t ** 0.9
        shrink = 1 - 0.05 * math.sin(min(t * 3, 1) * math.pi / 2) - 0.78 * max(0, t - 0.10) ** 2.1 / 0.9 ** 2.1
        n = Vector((math.cos(a), math.sin(a), 0))
        crag = 0.20 * fbm((n.x * 2.2 + 3, n.y * 2.2, d * 2.4), 4, 2.1, 0.55) * math.sin(min(t * 5, 1) * math.pi / 2) * (1 - 0.55 * t)
        ledge = 0.05 * math.sin(d * 21 + 5 * fbm((n.x * 1.5, n.y * 1.5, 2.0), 2)) * min(t * 6, 1) * (1 - t)
        x, y = x0 * shrink + n.x * (crag + ledge), y0 * shrink + n.y * (crag + ledge)
        z = -BASE_H - 0.24 - 2.32 * d + 0.16 * fbm((x * 1.1, y * 1.1, 9), 3) * min(t * 4, 1)
        return x, y, z
    b.add(grid(rockface, 110, 22).outward(), 'rock', lm=0.55)
    tip = [rockface(i / 110, 1.0) for i in range(110)]
    c = sum((Vector(p) for p in tip), Vector()) / 110
    b.add(grid(lambda s, t: Vector(rockface(s, 1.0)).lerp(c - Vector((0, 0, 0.12)), t), 110, 3).facing((0, 0, -1)), 'rock', lm=0.1)
    return b


RIM_X, RIM_Y = -HX - 0.14, -HY - 0.14              # the outer face of the timber


def height(x, y):
    """The bare ground of the island under (x, y), and how far across the strip of turf it is."""
    a = math.atan2(y - 0.02, x - 0.05)
    want = math.hypot(x - 0.05, y - 0.02)
    lo, hi = -0.40, 0.14
    for _ in range(18):
        mid = (lo + hi) / 2
        px, py = outline(a, mid)
        lo, hi = (mid, hi) if math.hypot(px - 0.05, py - 0.02) < want else (lo, mid)
    t = (lo + 0.40) / 0.54
    return ground(-a / (2 * math.pi), t)[2], t


def edging():
    """The row of stones along the foot of the timber, on the two open sides: (x, y, half depth, length over depth,
    yaw). In winter each lies under a cushion of snow."""
    rnd, row = random.Random(5), []
    for front in (True, False):
        s, end = 0.10, (2 * HX if front else 2 * HY) - 0.06
        while s < end:
            r = rnd.choice((0.036, 0.050, 0.070, 0.084, 0.096, 0.108)) * rnd.uniform(0.92, 1.08)
            long = rnd.uniform(1.35, 1.85)
            s += r * long
            out = r * rnd.uniform(0.92, 1.12) + rnd.uniform(0.006, 0.030)
            x, y = (RIM_X + s, RIM_Y - out) if front else (RIM_X - out, RIM_Y + s)
            if height(x, y)[1] < 0.98 - r:
                row.append((x, y, r, long, (0 if front else math.pi / 2) + rnd.uniform(-0.16, 0.16)))
            s += r * long + rnd.choice((-0.010, 0.03, 0.07, 0.11, 0.15, 0.20))
    return row


def stones():
    b = Builder('Stones', lm=0.7)
    rnd = random.Random(12)
    for i, (x, y, r, long, yaw) in enumerate(edging()):
        k = (long * rnd.uniform(0.86, 0.94), rnd.uniform(0.80, 0.90), rnd.uniform(0.50, 0.62))
        b.add(rock(r, i, 3, 0.16, k).at(rz=math.degrees(yaw)).at(x, y, height(x, y)[0] + 0.10 * r), 'stone', lm=0.6)
    return b


def floor_shade(b, r, x=0.0, y=0.0, lm=1.6):
    """A round of the floor itself just above it, clear at the rim: what stands on it is out only at times, and
    the light on this patch is baked with it there. b must have no yaw. (x, y) is off b's own place."""
    def f(s, t):
        a = 2 * math.pi * s
        return x + r * t * math.cos(a), y + r * t * math.sin(a), 0.0012
    c = grid(f, 48, 10).facing(UP).only(lambda p: abs(p.x + b.pos[0]) < HX - 0.01 and abs(p.y + b.pos[1]) < HY - 0.01)
    c = Chunk(c.v, c.f, [[(c.v[i].x + b.pos[0] + HX, c.v[i].y + b.pos[1] + HY) for i in q] for q in c.f])

    def clear(p):
        k = min(max((1 - math.hypot(p.x - x, p.y - y) / r) / 0.45, 0), 1)
        return (k * k * (3 - 2 * k),) * 3
    b.add(c, 'floor_shade', clear, lm=lm)


def _dado(b, p0, d, n, length, skip=()):
    """Boarded dado along a wall from p0 in direction d; n points into the room; skip: [(s0, s1)]."""
    rz = math.degrees(math.atan2(d[1], d[0]))
    w = 0.115
    k = int(round(length / w)); w = length / k

    def place(c, s, off, z):
        return c.at(rz=rz).at(p0[0] + d[0] * s + n[0] * off, p0[1] + d[1] * s + n[1] * off, z)
    for i in range(k):
        s = (i + 0.5) * w
        if any(a - w * 0.2 < s < c + w * 0.2 for a, c in skip):
            continue
        b.add(place(box(w - 0.0015, 0.014, DADO - 0.06, 0.0035, 1), s, 0.007, 0.03), 'wainscot')
    spans, at = [], 0
    for a, c in sorted(skip):
        spans.append((at, a)); at = c
    spans.append((at, length))
    for a, c in spans:
        if c - a < 0.02:
            continue
        m, l = (a + c) / 2, c - a
        # a dark ground, or the wall shines through the joints
        b.add(place(box(l - 0.004, 0.003, DADO - 0.07, 0.0), m, 0.0025, 0.035), 'wood_dark', lm=0.15)
        b.add(place(box(l, 0.026, 0.095, 0.005), m, 0.013, 0), 'paint_white')
        b.add(place(box(l, 0.018, 0.022, 0.006), m, 0.020, 0.088), 'paint_white')
        b.add(place(box(l, 0.030, 0.050, 0.006), m, 0.015, DADO - 0.040), 'paint_white')
        b.add(place(box(l, 0.044, 0.018, 0.007), m, 0.022, DADO + 0.006), 'paint_white')


def _siding(b, p0, d, n, length, holes=()):
    """Clapboard on the outside; holes: [(s0, s1, z0, z1)]."""
    rz = math.degrees(math.atan2(d[1], d[0]))
    z, h = 0.0, 0.135
    while z < WALL - 0.02:
        hh = min(h, WALL - z)
        runs = [(0, length)]
        for a, c, z0, z1 in holes:
            if z + hh > z0 and z < z1:
                runs = [r for s, e in runs for r in ((s, min(e, a)), (max(s, c), e)) if r[1] - r[0] > 0.02]
        for s, e in runs:
            m = (s + e) / 2
            c = box(e - s, 0.020, hh - 0.004, 0.004, 1).at(rx=3.0).at(rz=rz)
            b.add(c.at(p0[0] + d[0] * m + n[0] * 0.012, p0[1] + d[1] * m + n[1] * 0.012, z), 'siding', lm=0.12)
        z += h


# paper and boards stop where the end post begins: what runs on behind it is baked black and shows as a dashed line
POST = 0.004


def walls_back():
    b = Builder('Walls_Back', lm=1.0)
    y = HY
    x0 = -HX + POST
    b.add(quad((x0, y, DADO), (HX, y, DADO), (HX, y, WALL), (x0, y, WALL), nu=8, nv=4), 'wallpaper')
    d0 = DOOR['x'] - DOOR['w'] / 2 - 0.075 - x0
    _dado(b, (x0, y), (1, 0), (0, -1), HX - x0, [(d0, d0 + DOOR['w'] + 0.15)])
    b.add(box(2 * HX, 0.022, 0.05, 0.006).at(0, y - 0.011, WALL - 0.05), 'paint_white')
    b.add(box(2 * HX, 0.036, 0.018, 0.006).at(0, y - 0.018, WALL - 0.018), 'paint_white')
    # core, outside boards and the painted end post
    b.add(quad((HX + T, y + T - 0.01, 0), (-HX, y + T - 0.01, 0), (-HX, y + T - 0.01, WALL), (HX + T, y + T - 0.01, WALL)), 'siding', lm=0.05)
    _siding(b, (HX + T, y + T), (-1, 0), (0, 1), 2 * HX + T)
    b.add(box(0.03, T + 0.05, WALL, 0.006).at(-HX - 0.012, y + T / 2, 0), 'paint_white')
    b.add(box(0.014, 0.05, WALL - 0.02, 0.005).at(-HX - 0.03, y + 0.005, 0), 'paint_white')
    b.add(box(0.014, 0.05, WALL - 0.02, 0.005).at(-HX - 0.03, y + T - 0.005, 0), 'paint_white')
    _cap(b, (-HX - 0.05, y + T / 2), (HX + T + 0.035, y + T / 2))
    return b


def _cap(b, a, c):
    d = Vector((c[0] - a[0], c[1] - a[1], 0))
    rz = math.degrees(math.atan2(d.y, d.x))
    m = ((a[0] + c[0]) / 2, (a[1] + c[1]) / 2)
    b.add(box(d.length, T + 0.07, 0.10, 0.012, 3).at(rz=rz).at(m[0], m[1], WALL + 0.005), 'paint_red')


def walls_right():
    b = Builder('Walls_Right', lm=1.0)
    x, w = HX, WIN
    wy0, wy1 = w['y'] - w['w'] / 2, w['y'] + w['w'] / 2

    def paper(y0, y1, z0, z1, nu=3, nv=2):
        c = quad((x, y1, z0), (x, y0, z0), (x, y0, z1), (x, y1, z1), nu=nu, nv=nv)
        return c.uvmap(lambda t: (t[0] + HY - y1, t[1] + z0 - DADO))
    b.add(paper(wy1, HY, DADO, WALL), 'wallpaper')
    b.add(paper(-HY + POST, wy0, DADO, WALL), 'wallpaper')
    b.add(paper(wy0, wy1, w['z1'], WALL), 'wallpaper')
    b.add(paper(wy0, wy1, DADO, w['z0']), 'wallpaper')
    _dado(b, (x, HY), (0, -1), (-1, 0), 2 * HY - POST)
    b.add(box(0.022, 2 * HY, 0.05, 0.006).at(x - 0.011, 0, WALL - 0.05), 'paint_white')
    b.add(box(0.036, 2 * HY, 0.018, 0.006).at(x - 0.018, 0, WALL - 0.018), 'paint_white')
    # reveal of the window
    for y, s in ((wy0, 1), (wy1, -1)):
        q = [(x, y, w['z0']), (x + T, y, w['z0']), (x + T, y, w['z1']), (x, y, w['z1'])]
        b.add(quad(*(q if s < 0 else [q[1], q[0], q[3], q[2]])), 'paint_white')
    b.add(quad((x, wy0, w['z1']), (x, wy1, w['z1']), (x + T, wy1, w['z1']), (x + T, wy0, w['z1'])), 'paint_white')
    for y0, y1, z0, z1 in ((-HY, wy0, 0, WALL), (wy1, HY + T, 0, WALL), (wy0, wy1, 0, w['z0']), (wy0, wy1, w['z1'], WALL)):
        b.add(quad((x + T - 0.01, y0, z0), (x + T - 0.01, y1, z0), (x + T - 0.01, y1, z1), (x + T - 0.01, y0, z1)), 'siding', lm=0.05)
    _siding(b, (x + T, -HY), (0, 1), (1, 0), 2 * HY + T, [(wy0 + HY - 0.07, wy1 + HY + 0.07, w['z0'] - 0.08, w['z1'] + 0.07)])
    b.add(box(T + 0.05, 0.03, WALL, 0.006).at(x + T / 2, -HY - 0.012, 0), 'paint_white')
    for dx in (0.005, T - 0.005):
        b.add(box(0.05, 0.014, WALL - 0.02, 0.005).at(x + dx, -HY - 0.03, 0), 'paint_white')
    b.add(box(0.05, 0.05, WALL, 0.006).at(x + T + 0.012, HY + T + 0.012, 0), 'paint_white')
    _cap(b, (x + T / 2, -HY - 0.05), (x + T / 2, HY + T / 2 - 0.115))
    return b


def window():
    b = Builder('Window', lm=1.0)
    x, y, w, z0, z1 = HX, WIN['y'], WIN['w'], WIN['z0'], WIN['z1']
    h = z1 - z0
    c = 'paint_white'
    # inner casing, with a deeper head
    for s in (-1, 1):
        b.add(box(0.026, 0.07, h + 0.02, 0.006).at(x - 0.013, y + s * (w / 2 + 0.035), z0 - 0.01), c)
        b.add(box(0.026, 0.07, h + 0.14, 0.006).at(x + T + 0.02, y + s * (w / 2 + 0.035), z0 - 0.07), c)
    b.add(box(0.030, w + 0.17, 0.085, 0.006).at(x - 0.015, y, z1), c)
    b.add(box(0.050, w + 0.21, 0.022, 0.008).at(x - 0.024, y, z1 + 0.082), c)
    b.add(box(0.030, w + 0.17, 0.08, 0.006).at(x + T + 0.02, y, z1), c)
    # the deep sill and its apron
    b.add(box(0.36, w + 0.24, 0.036, 0.010, 3).at(x + T / 2 - 0.10, y, z0 - 0.036), c)
    b.add(box(0.022, w + 0.12, 0.075, 0.006).at(x - 0.011, y, z0 - 0.112), c)
    b.add(box(0.12, w + 0.2, 0.04, 0.008).at(x + T + 0.05, y, z0 - 0.05), c)
    # two casements, a meeting stile, one glazing bar each
    fx = x + 0.095
    leaf = w / 2
    for s in (-1, 1):
        cy = y + s * leaf / 2
        for e in (-1, 1):
            b.add(box(0.044, 0.052, h, 0.007).at(fx, cy + e * (leaf / 2 - 0.026), z0), c)
        b.add(box(0.044, leaf - 0.09, 0.062, 0.007).at(fx, cy, z0), c)
        b.add(box(0.044, leaf - 0.09, 0.052, 0.007).at(fx, cy, z1 - 0.052), c)
        b.add(box(0.030, leaf - 0.09, 0.028, 0.006).at(fx, cy, z0 + h * 0.54), c)
    b.add(box(0.03, 0.05, h, 0.008).at(fx - 0.024, y, z0), c)
    # the catch
    b.add(box(0.016, 0.022, 0.07, 0.005).at(fx - 0.046, y, z0 + h * 0.50), 'brass')
    b.add(tube([(fx - 0.055, y, z0 + h * 0.535), (fx - 0.072, y, z0 + h * 0.535), (fx - 0.076, y - 0.055, z0 + h * 0.525)], 0.0065, 8), 'brass')
    return b


def window_glass():
    b = Builder('Window_Glass', lm=0.0)
    x, y, w, z0, z1 = HX + 0.095, WIN['y'], WIN['w'], WIN['z0'], WIN['z1']
    b.add(quad((x, y + w / 2, z0), (x, y - w / 2, z0), (x, y - w / 2, z1), (x, y + w / 2, z1), (1, 1)), 'glass')
    return b


def curtains():
    b = Builder('Curtains', lm=0.9)
    x, y, w, z1 = HX - 0.085, WIN['y'], WIN['w'], WIN['z1']
    zr = z1 + 0.16
    half = w / 2 + 0.27
    long = zr - 0.028 - WIN['z0'] - 0.012                 # to just above the sill
    b.add(tube([(x, y - half, zr), (x, y + half, zr)], 0.013, 12), 'wood_table')
    for s in (-1, 1):
        b.add(lathe([(0, -0.03), (0.016, -0.028), (0.018, -0.012), (0.012, -0.004), (0.026, 0.012), (0.030, 0.026), (0.022, 0.044), (0, 0.050)], 16)
              .at(rx=-90 * s).at(x, y + s * (half + 0.02), zr), 'wood_table')
        b.add(box(0.075, 0.02, 0.02, 0.004).at(x + 0.05, y + s * (w / 2 + 0.17), zr - 0.012), 'wood_table')

        def panel(u, v, s=s):
            """u across the cloth, v from the rod (0) to the hem (1); gathered at the tie."""
            z = zr - 0.028 - v * long
            tie = 0.60
            k = math.exp(-((v - tie) / 0.13) ** 2)
            open_w = 0.31 + (0.09 * v if v < tie else 0.07 * (v - tie) / (1 - tie))
            width = open_w * (1 - k) + 0.12 * k
            wide_in = s * (w / 2 + 0.255)
            shift = -s * 0.0 + s * 0.035 * k
            pleats = 8.0
            amp = (0.026 + 0.006 * math.sin(v * 3 + s)) * (1 - 0.35 * k)
            ph = pleats * 2 * math.pi * u + 0.8 * fbm((u * 4, v * 2.2, s), 2)
            yy = wide_in - s * u * width + shift + 0.010 * math.sin(ph * 0.5 + v * 4) * (1 - k)
            xx = x - 0.004 + amp * math.cos(ph) * (0.55 + 0.45 * min(1, v * 5)) - 0.030 * k
            return xx, y + yy, z
        g = grid(panel, 96, 26, (0.95, long)).facing((-1, 0, 0))
        b.add(g.as_sheet(), 'linen_curtain')
        # rings, tie-back and tassel
        for i in range(8):
            yy = y + s * (w / 2 + 0.255) - s * (i + 0.4) / 8 * 0.31
            b.add(tube([(x + 0.021 * math.cos(q), yy, zr + 0.021 * math.sin(q) - 0.005) for q in [2 * math.pi * j / 14 for j in range(14)]], 0.0035, 6, closed=True), 'brass')
        tz = zr - 0.028 - 0.60 * long
        cy = y + s * (w / 2 + 0.255 + 0.035 - 0.06)
        loop = [(x - 0.030 + 0.050 * math.cos(q), cy + 0.078 * math.sin(q), tz + 0.012 * math.cos(q)) for q in [2 * math.pi * j / 28 for j in range(28)]]
        for dz in (-0.012, 0.0, 0.012):
            b.add(tube([(p[0], p[1], p[2] + dz) for p in loop], 0.0075, 6, closed=True), 'linen_sage')
        tx, ty = x - 0.083, cy - s * 0.02
        b.add(tube([(tx, ty, tz), (tx - 0.006, ty, tz - 0.05)], 0.004, 6), 'linen_sage')
        b.add(lathe([(0, 0), (0.013, -0.004), (0.015, -0.018), (0.009, -0.028), (0.017, -0.05), (0.020, -0.10), (0, -0.10)][::-1], 14).at(tx - 0.006, ty, tz - 0.045), 'linen_sage')
    return b


def doormat():
    return Builder('Doormat', lm=0.9).add(box(0.90, 0.40, 0.012, 0.005).at(DOOR['x'], HY - 0.002 - 0.24, 0.0), 'hessian')


def footing():
    """The top of the base where the walls stand, seen when a wall has given way; lit by the probes."""
    b = Builder('Footing', lm=0)
    b.add(quad((-HX - 0.14, HY - 0.012, 0.0015), (HX + T + 0.02, HY - 0.012, 0.0015), (HX + T + 0.02, HY + T + 0.02, 0.0015), (-HX - 0.14, HY + T + 0.02, 0.0015)), 'wood_base')
    b.add(quad((HX - 0.012, -HY - 0.14, 0.001), (HX + T + 0.02, -HY - 0.14, 0.001), (HX + T + 0.02, HY + T, 0.001), (HX - 0.012, HY + T, 0.001)), 'wood_base')
    return b


def door():
    b = Builder('Door', lm=0.9)
    x, w, h = DOOR['x'], DOOR['w'], DOOR['h']
    y = HY
    # architrave, two steps
    for s in (-1, 1):
        b.add(box(0.075, 0.034, h + 0.075, 0.007).at(x + s * (w / 2 + 0.0375), y - 0.017, 0), 'paint_white')
        b.add(box(0.018, 0.012, h + 0.06, 0.004).at(x + s * (w / 2 + 0.062), y - 0.038, 0), 'paint_white')
    b.add(box(w + 0.15, 0.034, 0.075, 0.007).at(x, y - 0.0172, h), 'paint_white')
    b.add(box(w + 0.17, 0.046, 0.020, 0.007).at(x, y - 0.022, h + 0.072), 'paint_white')
    t, d = 0.105, 0.026
    f = y - 0.004
    m = 'wood_door'
    for s in (-1, 1):
        b.add(box(t, d, h - 0.012, 0.005).at(x + s * (w / 2 - t / 2 - 0.003), f - d / 2, 0.006), m)
    b.add(box(0.09, d - 0.002, h - 0.30, 0.005).at(x, f - d / 2, 0.16), m)
    rails = [(0.006, 0.18), (0.86, 0.15), (h - 0.126, 0.12)]
    for z, hh in rails:
        b.add(box(w - 2 * t, d - 0.001, hh, 0.005).at(x, f - d / 2, z), m)
    pw = (w - 2 * t - 0.09) / 2
    for z0, z1 in ((0.186, 0.86), (1.01, h - 0.126)):
        for s in (-1, 1):
            cx = x + s * (0.045 + pw / 2)
            b.add(quad((cx - pw / 2, f - 0.006, z0), (cx + pw / 2, f - 0.006, z0), (cx + pw / 2, f - 0.006, z1), (cx - pw / 2, f - 0.006, z1))
                  .uvmap(lambda q: (q[1], q[0])), m)
            b.add(box(pw - 0.05, 0.016, z1 - z0 - 0.05, 0.012, 3).at(cx, f - 0.010, z0 + 0.025), m)
    # knob on its rose, keyhole, hinges
    kx, kz = x - w / 2 + 0.055, 0.98
    b.add(box(0.034, 0.006, 0.12, 0.003).at(kx, f - d - 0.003, kz - 0.075), 'brass')
    b.add(lathe([(0.012, 0), (0.010, 0.012), (0.009, 0.026), (0.022, 0.036), (0.029, 0.050), (0.025, 0.066), (0, 0.072)], 20).at(rx=90).at(kx, f - d - 0.005, kz), 'brass')
    b.add(box(0.005, 0.004, 0.016, 0.001).at(kx, f - d - 0.007, kz - 0.058), 'plastic_black')
    for z in (0.22, 1.0, 1.72):
        b.add(tube([(x + w / 2 + 0.002, f - d - 0.004, z), (x + w / 2 + 0.002, f - d - 0.004, z + 0.08)], 0.007, 8), 'brass')
    return b
