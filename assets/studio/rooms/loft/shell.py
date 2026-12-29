"""The shell of the loft: an L of floor, a painted wall behind, a brick wall with a wide window on the right.
Blender axes: x right, y away from the viewer, z up; the open sides are -x and -y."""
import math
import random

from kit.geo import Builder, box, fbm, grid, lathe, quad, tube

HX, HY, WALL, T = 3.6, 2.2, 2.60, 0.16
NOTCH = (-1.2, -0.95)                 # the floor is missing left of x and in front of y
EDGE = 0.26                           # how thick the floor is
WIN = dict(y=-1.0, w=2.0, z0=0.90, z1=2.30)
DOOR = dict(x=-0.72)


def floor():
    """One sheet over both rectangles, so that the light on it is one chart: a rug takes the shade on the floor from it."""
    b = Builder('Floor', lm=1.5)
    ys = [-HY, (NOTCH[1] - HY) / 2, *(NOTCH[1] + (HY - NOTCH[1]) * i / 6 for i in range(7))]
    c = grid(lambda s, t: (-HX + 2 * HX * s, ys[round(t * (len(ys) - 1))], 0.0), 12, len(ys) - 1).facing((0, 0, 1))
    c = c.only(lambda p: p.x > NOTCH[0] or p.y > NOTCH[1])
    # the same coordinates for the shade under what comes and goes, so that the boards run through
    c.uv = [[(c.v[i].x + HX, c.v[i].y + HY) for i in f] for f in c.f]
    b.add(c, 'floor')
    return b


def plinth():
    """The edge of the floor: one dark beam under each of the two rectangles."""
    b = Builder('Plinth', lm=0.6)
    for x0, x1, y0, y1 in ((-HX - 0.06, NOTCH[0] - 0.06, NOTCH[1] - 0.06, HY + T), (NOTCH[0] - 0.06, HX + T, -HY - 0.06, HY + T)):
        b.add(box(x1 - x0, y1 - y0, EDGE, 0.015, 3).at((x0 + x1) / 2, (y0 + y1) / 2, -EDGE - 0.004), 'wood_base')
    return b


def footing():
    """The top of the base where the walls stand, seen when a wall has given way; lit by the probes."""
    b = Builder('Footing', lm=0)
    b.add(quad((-HX - 0.06, HY - 0.012, 0.0015), (HX + T, HY - 0.012, 0.0015), (HX + T, HY + T, 0.0015), (-HX - 0.06, HY + T, 0.0015)), 'wood_base')
    b.add(quad((HX - 0.012, -HY - 0.06, 0.001), (HX + T, -HY - 0.06, 0.001), (HX + T, HY + T, 0.001), (HX - 0.012, HY + T, 0.001)), 'wood_base')
    return b


def walls_back():
    b = Builder('Walls_Back', lm=1.0)
    # the paper stops short of the end post: what runs on behind it is baked black and shows as a dashed line
    x0 = -HX + 0.004
    b.add(quad((x0, HY, 0), (HX, HY, 0), (HX, HY, WALL), (x0, HY, WALL), nu=12, nv=5), 'plaster')
    b.add(quad((HX + T, HY + T, 0), (-HX, HY + T, 0), (-HX, HY + T, WALL), (HX + T, HY + T, WALL)), 'siding', lm=0.1)
    b.add(box(0.03, T + 0.02, WALL, 0.006).at(-HX - 0.012, HY + T / 2, 0), 'siding')
    b.add(box(2 * HX + T + 0.06, T + 0.04, 0.07, 0.012, 3).at(T / 2, HY + T / 2, WALL), 'wood_dark')
    return b


BRICK = (0.235, 0.070)                # length and height of one, with its joint


def walls_right():
    """Brick laid one by one on a bed of mortar, around the window."""
    b = Builder('Walls_Right', lm=0.8)
    w, rnd = WIN, random.Random(4)
    wy0, wy1 = w['y'] - w['w'] / 2, w['y'] + w['w'] / 2
    wall = ((-HY, wy0, 0, WALL), (wy1, HY, 0, WALL), (wy0, wy1, 0, w['z0']), (wy0, wy1, w['z1'], WALL))
    for y0, y1, z0, z1 in wall:
        b.add(quad((HX, y1, z0), (HX, y0, z0), (HX, y0, z1), (HX, y1, z1), nu=3, nv=2), 'mortar', lm=0.5)
        b.add(quad((HX + T, y0, z0), (HX + T, y1, z0), (HX + T, y1, z1), (HX + T, y0, z1)), 'siding', lm=0.1)
    long, high = BRICK
    for row in range(int(WALL / high)):
        z = row * high
        y = -HY - (row % 2) * long / 2
        while y < HY:
            tone = rnd.uniform(0.78, 1.12)
            runs = [(max(y, -HY), min(y + long - 0.012, HY))]
            if z + high > w['z0'] and z < w['z1']:
                runs = [(a, min(c, wy0)) for a, c in runs] + [(max(a, wy1), c) for a, c in runs]
            for a, c in runs:
                if c - a > 0.02:
                    b.add(box(0.014, c - a, high - 0.012, 0.004, 1).at(HX - 0.007, (a + c) / 2, z), 'brick', (tone, tone * rnd.uniform(0.92, 1.05), tone))
            y += long
    # reveal of the window, and the ends of the wall
    for y0, y1, z0, z1 in ((wy0, wy0, w['z0'], w['z1']), (wy1, wy1, w['z0'], w['z1'])):
        b.add(box(T, 0.012, z1 - z0, 0.003).at(HX + T / 2, y0, z0), 'paint_white')
    b.add(box(T, wy1 - wy0, 0.012, 0.003).at(HX + T / 2, w['y'], w['z1']), 'paint_white')
    b.add(box(T, 0.03, WALL, 0.006).at(HX + T / 2, -HY - 0.012, 0), 'siding')
    b.add(box(T + 0.04, 2 * HY + 0.02, 0.07, 0.012, 3).at(HX + T / 2, -0.01, WALL), 'wood_dark')
    return b


def window():
    """A wide steel window of small panes over a deep wooden sill."""
    b = Builder('Window', lm=1.0)
    x, y, w, z0, z1 = HX, WIN['y'], WIN['w'], WIN['z0'], WIN['z1']
    h, fx = z1 - z0, x + 0.095
    for i in range(6):                # uprights: the outer two are heavier
        b.add(box(0.040, 0.055 if i in (0, 5) else 0.034, h, 0.004).at(fx, y - w / 2 + 0.02 + (w - 0.04) * i / 5, z0), 'steel_dark')
    for k in range(4):
        high = 0.050 if k in (0, 3) else 0.032
        b.add(box(0.036, w - 0.02, high, 0.004).at(fx, y, z0 + (h - high) * k / 3), 'steel_dark')
    b.add(box(0.34, w + 0.20, 0.045, 0.010, 3).at(x - 0.02, y, z0 - 0.045), 'wood_table')
    for s in (-1, 1):                 # brackets under the sill
        b.add(box(0.11, 0.030, 0.11, 0.008).at(x - 0.055, y + s * (w / 2 - 0.12), z0 - 0.155), 'steel_dark')
    b.add(box(0.05, w + 0.12, 0.09, 0.008).at(x - 0.012, y, z1), 'wood_dark')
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
    half = w / 2 + 0.17
    long = zr - 0.028 - WIN['z0'] - 0.012                 # to just above the sill
    b.add(tube([(x, y - half, zr), (x, y + half, zr)], 0.013, 12), 'steel_dark')
    for s in (-1, 1):
        b.add(lathe([(0, -0.03), (0.016, -0.028), (0.018, -0.012), (0.012, -0.004), (0.026, 0.012), (0.030, 0.026), (0.022, 0.044), (0, 0.050)], 16)
              .at(rx=-90 * s).at(x, y + s * (half + 0.02), zr), 'steel_dark')
        b.add(box(0.075, 0.02, 0.02, 0.004).at(x + 0.05, y + s * (w / 2 + 0.07), zr - 0.012), 'steel_dark')

        def panel(u, v, s=s):
            """u across the cloth, v from the rod (0) to the hem (1); gathered at the tie."""
            z = zr - 0.028 - v * long
            tie = 0.60
            k = math.exp(-((v - tie) / 0.13) ** 2)
            open_w = 0.31 + (0.09 * v if v < tie else 0.07 * (v - tie) / (1 - tie))
            width = open_w * (1 - k) + 0.12 * k
            wide_in = s * (w / 2 + 0.155)
            shift = s * 0.035 * k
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
            yy = y + s * (w / 2 + 0.155) - s * (i + 0.4) / 8 * 0.31
            b.add(tube([(x + 0.021 * math.cos(q), yy, zr + 0.021 * math.sin(q) - 0.005) for q in [2 * math.pi * j / 14 for j in range(14)]], 0.0035, 6, closed=True), 'steel_dark')
        tz = zr - 0.028 - 0.60 * long
        cy = y + s * (w / 2 + 0.155 + 0.035 - 0.06)
        loop = [(x - 0.030 + 0.050 * math.cos(q), cy + 0.078 * math.sin(q), tz + 0.012 * math.cos(q)) for q in [2 * math.pi * j / 28 for j in range(28)]]
        for dz in (-0.012, 0.0, 0.012):
            b.add(tube([(p[0], p[1], p[2] + dz) for p in loop], 0.0075, 6, closed=True), 'linen_mustard')
        tx, ty = x - 0.083, cy - s * 0.02
        b.add(tube([(tx, ty, tz), (tx - 0.006, ty, tz - 0.05)], 0.004, 6), 'linen_mustard')
        b.add(lathe([(0, 0), (0.013, -0.004), (0.015, -0.018), (0.009, -0.028), (0.017, -0.05), (0.020, -0.10), (0, -0.10)][::-1], 14).at(tx - 0.006, ty, tz - 0.045), 'linen_mustard')
    return b
