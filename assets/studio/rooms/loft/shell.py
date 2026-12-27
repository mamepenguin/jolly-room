"""The shell of the loft: an L of floor, a plaster wall behind, a brick wall with a wide window on the right.
Blender axes: x right, y away from the viewer, z up; the open sides are -x and -y."""
import math
import random

from kit.geo import Builder, Chunk, box, fbm, grid, lathe, quad, tube

HX, HY, WALL, T = 3.2, 2.0, 2.50, 0.16
NOTCH = (-1.0, -0.4)                  # the floor is missing left of x and in front of y
EDGE = 0.24                           # how thick the floor is
WIN = dict(y=-0.65, w=1.50, z0=0.95, z1=2.25)
DOOR = dict(x=-0.42, w=1.10, h=1.95)

UP = (0, 0, 1)


def on_floor(x, y):
    return abs(x) < HX - 0.01 and abs(y) < HY - 0.01 and (x > NOTCH[0] or y > NOTCH[1])


def floor():
    b = Builder('Floor', lm=1.5)
    for x0, x1, y0, y1 in ((-HX, NOTCH[0], NOTCH[1], HY), (NOTCH[0], HX, -HY, HY)):
        c = quad((x0, y0, 0), (x1, y0, 0), (x1, y1, 0), (x0, y1, 0), nu=10, nv=8)
        # one set of coordinates for both parts and for floor_shade(), so that the boards run through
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
    b.add(box(2 * HX, 0.018, 0.09, 0.005).at(0, HY - 0.009, 0), 'wood_dark')
    b.add(quad((HX + T, HY + T, 0), (-HX, HY + T, 0), (-HX, HY + T, WALL), (HX + T, HY + T, WALL)), 'siding', lm=0.1)
    b.add(box(0.03, T + 0.02, WALL, 0.006).at(-HX - 0.012, HY + T / 2, 0), 'wood_dark')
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
    b.add(box(T + 0.02, 0.03, WALL, 0.006).at(HX + T / 2, -HY - 0.012, 0), 'wood_dark')
    b.add(box(T + 0.04, 2 * HY + 0.02, 0.07, 0.012, 3).at(HX + T / 2, -0.01, WALL), 'wood_dark')
    return b


def window():
    """A wide steel window of small panes over a deep wooden sill."""
    b = Builder('Window', lm=1.0)
    x, y, w, z0, z1 = HX, WIN['y'], WIN['w'], WIN['z0'], WIN['z1']
    h, fx = z1 - z0, x + 0.095
    for i in range(5):                # uprights: the outer two are heavier
        b.add(box(0.040, 0.050 if i in (0, 4) else 0.026, h, 0.004).at(fx, y - w / 2 + 0.02 + (w - 0.04) * i / 4, z0), 'steel_dark')
    for k, t in enumerate((0.0, 0.34, 0.67, 1.0)):
        high = 0.045 if k in (0, 3) else 0.022
        b.add(box(0.036, w - 0.02, high, 0.004).at(fx, y, z0 + (h - high) * t), 'steel_dark')
    b.add(box(0.36, w + 0.20, 0.045, 0.010, 3).at(x + T / 2 - 0.10, y, z0 - 0.045), 'wood_table')
    for s in (-1, 1):                 # brackets under the sill
        b.add(box(0.11, 0.030, 0.11, 0.008).at(x - 0.055, y + s * (w / 2 - 0.12), z0 - 0.155), 'steel_dark')
    b.add(box(0.05, w + 0.12, 0.09, 0.008).at(x - 0.012, y, z1), 'wood_dark')
    return b


def window_glass():
    b = Builder('Window_Glass', lm=0.0)
    x, y, w, z0, z1 = HX + 0.095, WIN['y'], WIN['w'], WIN['z0'], WIN['z1']
    b.add(quad((x, y + w / 2, z0), (x, y - w / 2, z0), (x, y - w / 2, z1), (x, y + w / 2, z1), (1, 1)), 'glass')
    return b


def doormat():
    return Builder('Doormat', lm=0.9).add(box(0.90, 0.40, 0.012, 0.005).at(DOOR['x'], HY - 0.24, 0.0), 'hessian')


def curtains():
    b = Builder('Curtains', lm=0.9)
    x, y, w, z1 = HX - 0.085, WIN['y'], WIN['w'], WIN['z1']
    zr = z1 + 0.16
    half = w / 2 + 0.27
    long = zr - 0.028 - WIN['z0'] - 0.012                 # to just above the sill
    b.add(tube([(x, y - half, zr), (x, y + half, zr)], 0.013, 12), 'steel_dark')
    for s in (-1, 1):
        b.add(lathe([(0, -0.03), (0.016, -0.028), (0.018, -0.012), (0.012, -0.004), (0.026, 0.012), (0.030, 0.026), (0.022, 0.044), (0, 0.050)], 16)
              .at(rx=-90 * s).at(x, y + s * (half + 0.02), zr), 'steel_dark')
        b.add(box(0.075, 0.02, 0.02, 0.004).at(x + 0.05, y + s * (w / 2 + 0.17), zr - 0.012), 'steel_dark')

        def panel(u, v, s=s):
            """u across the cloth, v from the rod (0) to the hem (1); gathered at the tie."""
            z = zr - 0.028 - v * long
            tie = 0.60
            k = math.exp(-((v - tie) / 0.13) ** 2)
            open_w = 0.31 + (0.09 * v if v < tie else 0.07 * (v - tie) / (1 - tie))
            width = open_w * (1 - k) + 0.12 * k
            wide_in = s * (w / 2 + 0.255)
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
            yy = y + s * (w / 2 + 0.255) - s * (i + 0.4) / 8 * 0.31
            b.add(tube([(x + 0.021 * math.cos(q), yy, zr + 0.021 * math.sin(q) - 0.005) for q in [2 * math.pi * j / 14 for j in range(14)]], 0.0035, 6, closed=True), 'steel_dark')
        tz = zr - 0.028 - 0.60 * long
        cy = y + s * (w / 2 + 0.255 + 0.035 - 0.06)
        loop = [(x - 0.030 + 0.050 * math.cos(q), cy + 0.078 * math.sin(q), tz + 0.012 * math.cos(q)) for q in [2 * math.pi * j / 28 for j in range(28)]]
        for dz in (-0.012, 0.0, 0.012):
            b.add(tube([(p[0], p[1], p[2] + dz) for p in loop], 0.0075, 6, closed=True), 'linen_mustard')
        tx, ty = x - 0.083, cy - s * 0.02
        b.add(tube([(tx, ty, tz), (tx - 0.006, ty, tz - 0.05)], 0.004, 6), 'linen_mustard')
        b.add(lathe([(0, 0), (0.013, -0.004), (0.015, -0.018), (0.009, -0.028), (0.017, -0.05), (0.020, -0.10), (0, -0.10)][::-1], 14).at(tx - 0.006, ty, tz - 0.045), 'linen_mustard')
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
    m = 'door_paint'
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


def floor_shade(b, r, x=0.0, y=0.0):
    """A round of the floor itself just above it, clear at the rim: what stands on it is out only at times, and
    the light on this patch is baked with it there. b must have no yaw. (x, y) is off b's own place."""
    def f(s, t):
        a = 2 * math.pi * s
        return x + r * t * math.cos(a), y + r * t * math.sin(a), 0.0012
    c = grid(f, 48, 10).facing(UP).only(lambda p: on_floor(p.x + b.pos[0], p.y + b.pos[1]))
    c = Chunk(c.v, c.f, [[(c.v[i].x + b.pos[0] + HX, c.v[i].y + b.pos[1] + HY) for i in q] for q in c.f])

    def clear(p):
        k = min(max((1 - math.hypot(p.x - x, p.y - y) / r) / 0.45, 0), 1)
        return (k * k * (3 - 2 * k),) * 3
    b.add(c, 'floor_shade', clear, lm=1.6)
