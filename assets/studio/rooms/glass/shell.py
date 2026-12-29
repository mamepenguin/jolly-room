"""The shell of the glass room: a white wall with a panel of slats and one window behind, glass from floor to beam on the right.
Blender axes: x right, y away from the viewer, z up; the open sides are -x and -y."""
import math

from kit.geo import Builder, box, grid, quad, tube

HX, HY, WALL, T = 3.3, 2.6, 2.75, 0.16
HEAD = 0.18                                     # the beam over the glass
WIN = dict(x0=1.55, x1=HX - 0.15, z0=0.45, z1=2.45)      # of the wall behind
DOOR = dict(x=-0.48)
SLATS = dict(x0=-HX + 0.05, n=46, pitch=0.047, deep=0.035)
BASE_H = 0.26
FRAME = 'iron_black'


def floor():
    b = Builder('Floor', lm=1.5)
    b.add(quad((-HX, -HY, 0), (HX, -HY, 0), (HX, HY, 0), (-HX, HY, 0), nu=12, nv=10), 'floor')
    return b


def plinth():
    """The edge of the floor; the room stands on the ground with it."""
    b = Builder('Plinth', lm=0.6)
    x0, x1, y0, y1 = -HX - 0.06, HX + T + 0.02, -HY - 0.06, HY + T + 0.02
    b.add(box(x1 - x0, y1 - y0, BASE_H, 0.015, 3).at((x0 + x1) / 2, (y0 + y1) / 2, -BASE_H - 0.004), 'wood_base')
    return b


def footing():
    """The top of the base where the walls stand, seen when a wall has given way; lit by the probes."""
    b = Builder('Footing', lm=0)
    b.add(quad((-HX - 0.06, HY - 0.012, 0.0015), (HX + T, HY - 0.012, 0.0015), (HX + T, HY + T, 0.0015), (-HX - 0.06, HY + T, 0.0015)), 'wood_base')
    b.add(quad((HX - 0.012, -HY - 0.06, 0.001), (HX + T, -HY - 0.06, 0.001), (HX + T, HY + T, 0.001), (HX - 0.012, HY + T, 0.001)), 'wood_base')
    return b


def walls_back():
    b = Builder('Walls_Back', lm=1.0)
    x0, x1, z0, z1 = WIN['x0'], WIN['x1'], WIN['z0'], WIN['z1']
    for a, e, low, high in ((-HX, x0, 0, WALL), (x1, HX, 0, WALL), (x0, x1, 0, z0), (x0, x1, z1, WALL)):
        b.add(quad((a, HY, low), (e, HY, low), (e, HY, high), (a, HY, high), nu=6 if e - a > 1 else 1, nv=3), 'wallpaper')
    for a, e, low, high in ((-HX, x0, 0, WALL), (x1, HX + T, 0, WALL), (x0, x1, 0, z0), (x0, x1, z1, WALL)):
        b.add(quad((e, HY + T, low), (a, HY + T, low), (a, HY + T, high), (e, HY + T, high)), 'siding', lm=0.08)
    for x, s in ((x0, 1), (x1, -1)):
        q = [(x, HY, z0), (x, HY + T, z0), (x, HY + T, z1), (x, HY, z1)]
        b.add(quad(*(q if s > 0 else [q[1], q[0], q[3], q[2]])), 'paint_white')
    b.add(quad((x0, HY, z0), (x1, HY, z0), (x1, HY + T, z0), (x0, HY + T, z0)), 'paint_white')
    b.add(quad((x0, HY + T, z1), (x1, HY + T, z1), (x1, HY, z1), (x0, HY, z1)), 'paint_white')
    b.add(box(0.03, T + 0.02, WALL, 0.006).at(-HX - 0.012, HY + T / 2, 0), 'paint_white')
    b.add(box(2 * HX + T + 0.10, T + 0.10, 0.09, 0.008).at(T / 2, HY + T / 2, WALL), 'wood_table')
    return b


def slats():
    """Narrow uprights painted as the wall, behind where the bed stands."""
    b = Builder('Wall_Slats', lm=0.6)
    for i in range(SLATS['n']):
        b.add(box(0.028, SLATS['deep'], 2.5, 0.004, 1).at(SLATS['x0'] + i * SLATS['pitch'], HY - SLATS['deep'] / 2, 0.02), 'wallpaper')
    return b


def _frame(b, at, u0, u1, z0, z1, n, bar=0.045):
    """A frame of n panes in a wall that runs along u; at(shape, u, z) puts a shape there."""
    for i in range(n + 1):
        b.add(at(box(0.07, bar, z1 - z0, 0.005), u0 + (u1 - u0) * i / n, z0), FRAME)
    for z in (z0, z1 - bar):
        b.add(at(box(0.07, u1 - u0, bar, 0.005), (u0 + u1) / 2, z), FRAME)


def back_window():
    b = Builder('Back_Window', lm=1.0)
    _frame(b, lambda c, u, z: c.at(rz=90).at(u, HY + 0.08, z), WIN['x0'], WIN['x1'], WIN['z0'], WIN['z1'], 2)
    return b


def back_glass():
    b = Builder('Back_Glass', lm=0.0)
    x0, x1, z0, z1, y = WIN['x0'], WIN['x1'], WIN['z0'], WIN['z1'], HY + 0.095
    b.add(quad((x0, y, z0), (x1, y, z0), (x1, y, z1), (x0, y, z1), (1, 1)), 'glass')
    return b


def walls_right():
    """What holds the glass: the beam over it and the post in the corner."""
    b = Builder('Walls_Right', lm=1.0)
    b.add(box(T, 2 * HY + T, HEAD, 0.006).at(HX + T / 2, T / 2, WALL - HEAD), 'paint_white')
    b.add(box(0.12, 0.12, WALL - HEAD, 0.006).at(HX + T / 2, HY + T / 2, 0), FRAME)
    y0, y1 = -HY - T / 2, HY - 0.05              # up to the board on the wall behind: two tops at one height bake black where they cross
    b.add(box(T + 0.10, y1 - y0, 0.09, 0.008).at(HX + T / 2, (y0 + y1) / 2, WALL), 'wood_table')
    return b


def window():
    b = Builder('Window', lm=1.0)
    _frame(b, lambda c, u, z: c.at(HX + 0.08, u, z), -HY, HY, 0.0, WALL - HEAD, 5, 0.05)
    return b


def window_glass():
    b = Builder('Window_Glass', lm=0.0)
    x, z1 = HX + 0.095, WALL - HEAD
    b.add(quad((x, HY, 0.0), (x, -HY, 0.0), (x, -HY, z1), (x, HY, z1), (1, 1)), 'glass')
    return b


def curtains():
    """One drawn back at each end of the glass, from the rail to the floor."""
    b = Builder('Curtains', lm=0.9)
    x, top = HX - 0.10, WALL - HEAD - 0.02
    b.add(box(0.05, 2 * HY - 0.05, 0.03, 0.004).at(x, 0, top), FRAME)
    for y0, y1 in ((-HY + 0.02, -HY + 0.55), (HY - 0.75, HY - 0.10)):
        def fold(u, v, y0=y0, y1=y1):
            a = 0.035 * math.cos(u * math.pi * 2 * round((y1 - y0) / 0.085))
            return x + a, y0 + (y1 - y0) * u, top - (top - 0.03) * v
        b.add(grid(fold, 90, 8, (y1 - y0, top)).facing((-1, 0, 0)).as_sheet(), 'linen_curtain')
    return b
