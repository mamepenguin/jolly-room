"""What the window looks out on: the roofs across the street, with their windows lit after dark."""
import random

from kit.geo import Builder, box, extrude, pad
from .shell import EDGE, HX, WIN

# x, y of the middle, depth, width, height of the eaves, height of the ridge over them, material of the wall
HOUSES = ((4.35, -0.80, 0.50, 0.62, 1.34, 0.24, 'town_brick'), (4.65, 0.00, 0.50, 0.80, 1.78, 0.20, 'town_plaster'),
          (4.25, 0.80, 0.46, 0.66, 1.52, 0.26, 'town_slate'))


def _roof(b, x, y, d, w, z, rise, mat, over=0.04):
    half = d / 2 + over
    gable = extrude([(-half, 0), (half, 0), (0, rise)], w + over, 0.006)
    b.add(gable.at(x, y, z), mat)


def houses():
    b = Builder('Town', lm=0.5)
    rnd = random.Random(6)
    for x, y, d, w, high, rise, wall in HOUSES:
        b.add(box(d, w, high + EDGE, 0.008).at(x, y, -EDGE), wall)
        _roof(b, x, y, d, w, high, rise, 'town_roof')
        b.add(box(0.09, 0.09, 0.17, 0.006).at(x + 0.06, y + w / 4, high + rise * 0.45), 'town_brick')       # chimney
        for row in range(2):
            for i in (-1, 1):
                z, yy = high - 0.22 - 0.34 * row, y + i * w / 4
                lit = rnd.random() < 0.65
                b.add(box(0.012, 0.15, 0.20, 0.003).at(x - d / 2 - 0.004, yy, z - 0.012), 'paint_white')
                b.add(box(0.008, 0.12, 0.17, 0.001).at(x - d / 2 - 0.012, yy, z), 'town_light' if lit else 'town_dark')
    return b


def snow():
    """Snow on the roofs and on the sill outside, when snow lies."""
    b = Builder('Snow_Roofs', lm=0.5, default_visible=False)
    for x, y, d, w, high, rise, _ in HOUSES:
        _roof(b, x, y, d, w, high + 0.022, rise + 0.012, 'snow', 0.025)
    b.add(pad(0.10, WIN['w'] + 0.16, 0.06, 0.028, 8, 0.008).at(HX + 0.21, WIN['y'], WIN['z0'] - 0.005), 'snow', lm=1.5)
    return b
