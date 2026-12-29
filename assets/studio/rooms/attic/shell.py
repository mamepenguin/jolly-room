"""The shell of the attic: a gable with a round window behind, a low wall with a wide window on the right, the beams of a roof
that is left away. Blender axes: x right, y away from the viewer, z up; the open sides are -x and -y."""
import math

from kit.geo import Builder, box, grid, quad, tube
from ..diorama import shell as D

HX, HY, T = 2.8, 2.25, 0.16
FRONT = -2.45                                 # the floor goes further to the front than to the back: a body has to get between the bed and the desk
LOW, TOP = 1.75, 3.45                       # the walls under the roof at its eaves and at its ridge
WIN = dict(y0=-1.15, y1=0.05, z0=0.90, z1=1.60)
ROUND = dict(x=0.05, z=2.55, r=0.42)        # the window of the gable
DOOR = dict(x=-1.72)
BASE_H = 0.26
PITCH = math.degrees(math.atan2(TOP - LOW, HX))
BEAM = 'wood_dark'


def floor():
    b = Builder('Floor', lm=1.5)
    b.add(quad((-HX, FRONT, 0), (HX, FRONT, 0), (HX, HY, 0), (-HX, HY, 0), nu=10, nv=8), 'floor')
    return b


def plinth():
    """The edge of the floor; the room stands on the ground with it."""
    b = Builder('Plinth', lm=0.6)
    x0, x1, y0, y1 = -HX - 0.06, HX + T + 0.02, FRONT - 0.06, HY + T + 0.02
    b.add(box(x1 - x0, y1 - y0, BASE_H, 0.015, 3).at((x0 + x1) / 2, (y0 + y1) / 2, -BASE_H - 0.004), 'wood_base')
    return b


def footing():
    """The top of the base where the walls stand, seen when a wall has given way; lit by the probes."""
    b = Builder('Footing', lm=0)
    b.add(quad((-HX - 0.06, HY - 0.012, 0.0015), (HX + T, HY - 0.012, 0.0015), (HX + T, HY + T, 0.0015), (-HX - 0.06, HY + T, 0.0015)), 'wood_base')
    b.add(quad((HX - 0.012, FRONT - 0.06, 0.001), (HX + T, FRONT - 0.06, 0.001), (HX + T, HY + T, 0.001), (HX - 0.012, HY + T, 0.001)), 'wood_base')
    return b


def _roof(x):
    return TOP - (TOP - LOW) * abs(x) / HX


def _hole(x):
    """Half the height of the round window at x."""
    return math.sqrt(max(0.0, ROUND['r'] ** 2 - (x - ROUND['x']) ** 2))


def _gable(b, y, towards, mat, lm=1.0):
    """One face of the back wall, up to the roof, round its window: what lies under the window and what over it."""
    z = ROUND['z']
    for low, high in ((lambda x: 0.0, lambda x: min(z - _hole(x), _roof(x))), (lambda x: min(z + _hole(x), _roof(x)), _roof)):
        def f(s, t, low=low, high=high):
            x = -HX + 2 * HX * s
            return x, y, low(x) + (high(x) - low(x)) * t
        face = grid(f, 112, 8, (2 * HX, 2.0)).only(lambda p: p.z < _roof(p.x) - 0.001)          # past the eaves there is nothing over the window
        b.add(face.facing((0, towards, 0)).as_sheet(), mat, lm=lm)


def walls_back():
    b = Builder('Walls_Back', lm=1.0)
    x, z, r = ROUND['x'], ROUND['z'], ROUND['r']
    _gable(b, HY, -1, 'wallpaper')
    _gable(b, HY + T, 1, 'siding', 0.08)

    def reveal(s, t):
        a = 2 * math.pi * s
        return x + r * math.cos(a), HY + T * t, z + r * math.sin(a)
    ring = grid(reveal, 48, 1)
    b.add(ring if ring._area(ring.f[0]).x < 0 else ring.flipped(), 'paint_white')
    # the frame of the round window and its cross
    b.add(tube([(x + (r + 0.02) * math.cos(a), HY + 0.03, z + (r + 0.02) * math.sin(a)) for a in [2 * math.pi * i / 48 for i in range(48)]], 0.055, 10, closed=True), 'paint_white')
    for dx, dz in ((r, 0), (0, r)):
        b.add(tube([(x - dx, HY + 0.06, z - dz), (x + dx, HY + 0.06, z + dz)], 0.018, 8), 'paint_white')
    # the ends of the roof along the slopes of the gable
    long = math.hypot(HX, TOP - LOW)
    for s, deep in ((-1, T + 0.12), (1, T + 0.10)):          # not one depth: two faces in one plane bake black where they cross, at the ridge
        b.add(box(long + 0.22, deep, 0.13, 0.012).at(ry=s * PITCH).at(s * HX / 2, HY + T / 2, (LOW + TOP) / 2), BEAM)
    # half-timber on the plaster: posts, a tie beam, a skirting that stops at the door
    for px in (-HX + 0.06, HX - 0.06):
        b.add(box(0.12, 0.05, LOW, 0.008).at(px, HY - 0.02, 0), BEAM)
    b.add(box(2 * HX, 0.10, 0.13, 0.01).at(0, HY - 0.05, 1.98), BEAM)
    for s in (-1, 1):
        b.add(box(0.10, 0.05, _roof(1.15) - 2.05, 0.008).at(s * 1.15, HY - 0.02, 2.05), BEAM)
    half = D.DOOR['w'] / 2 + 0.075
    for x0, x1 in ((-HX, DOOR['x'] - half), (DOOR['x'] + half, HX)):
        b.add(box(x1 - x0, 0.018, 0.10, 0.004).at((x0 + x1) / 2, HY - 0.009, 0), BEAM)
    b.add(box(0.03, T + 0.02, LOW, 0.006).at(-HX - 0.012, HY + T / 2, 0), BEAM)
    return b


def gable_glass():
    b = Builder('Gable_Glass', lm=0.0)
    r = ROUND['r']

    def pane(s, t):
        a = 2 * math.pi * s
        return ROUND['x'] + r * t * math.cos(a), HY + 0.095, ROUND['z'] + r * t * math.sin(a)
    b.add(grid(pane, 48, 1, (1, 1)).facing((0, -1, 0)), 'glass')
    return b


def walls_right():
    b = Builder('Walls_Right', lm=1.0)
    x, w = HX, WIN
    wy0, wy1, z0, z1 = w['y0'], w['y1'], w['z0'], w['z1']
    for y0, y1, low, high in ((FRONT, wy0, 0, LOW), (wy1, HY, 0, LOW), (wy0, wy1, 0, z0), (wy0, wy1, z1, LOW)):
        b.add(quad((x, y1, low), (x, y0, low), (x, y0, high), (x, y1, high), nu=3, nv=2), 'wallpaper')
    for y0, y1, low, high in ((FRONT, wy0, 0, LOW), (wy1, HY + T, 0, LOW), (wy0, wy1, 0, z0), (wy0, wy1, z1, LOW)):
        b.add(quad((x + T, y0, low), (x + T, y1, low), (x + T, y1, high), (x + T, y0, high)), 'siding', lm=0.08)
    for y, s in ((wy0, 1), (wy1, -1)):
        q = [(x, y, z0), (x + T, y, z0), (x + T, y, z1), (x, y, z1)]
        b.add(quad(*(q if s < 0 else [q[1], q[0], q[3], q[2]])), 'paint_white')
    b.add(quad((x, wy0, z1), (x, wy1, z1), (x + T, wy1, z1), (x + T, wy0, z1)), 'paint_white')
    b.add(box(T, 0.03, LOW, 0.006).at(x + T / 2, FRONT - 0.012, 0), 'paint_white')
    b.add(box(0.018, HY - FRONT, 0.10, 0.004).at(x - 0.009, (HY + FRONT) / 2, 0), BEAM)
    b.add(box(T + 0.10, HY - FRONT + T, 0.10, 0.012).at(x + T / 2, (HY + FRONT + T) / 2, LOW), BEAM)
    # rafters: they show the pitch of the roof
    for y in (FRONT + 0.10, -0.60, 0.95):
        b.add(box(1.0, 0.09, 0.12, 0.01).at(ry=PITCH).at(x - 0.38, y, LOW + 0.24), BEAM)
    return b


def window():
    b = Builder('Window', lm=1.0)
    wy0, wy1, z0, z1 = WIN['y0'], WIN['y1'], WIN['z0'], WIN['z1']
    x, c = HX + 0.08, 'paint_white'
    for i in range(4):
        b.add(box(0.07, 0.05, z1 - z0, 0.005).at(x, wy0 + (wy1 - wy0) * i / 3, z0), c)
    for i in range(2):
        b.add(box(0.07, wy1 - wy0, 0.05, 0.005).at(x, (wy0 + wy1) / 2, z0 + (z1 - z0 - 0.05) * i), c)
    # a deep shelf along it
    b.add(box(0.30, 1.40, 0.04, 0.01).at(HX, (wy0 + wy1) / 2, z0 - 0.04), 'wood_table')
    return b


def window_glass():
    b = Builder('Window_Glass', lm=0.0)
    wy0, wy1, z0, z1 = WIN['y0'], WIN['y1'], WIN['z0'], WIN['z1']
    x = HX + 0.095
    b.add(quad((x, wy1, z0), (x, wy0, z0), (x, wy0, z1), (x, wy1, z1), (1, 1)), 'glass')
    return b
