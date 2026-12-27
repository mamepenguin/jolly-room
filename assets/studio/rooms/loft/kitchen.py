"""The kitchen run on the back wall, the open shelf over it, and a small lamp by the bed.

The shelf is the example of a piece of furniture written from nothing: one function returns one Builder."""
from kit.geo import Builder, box, ellipsoid, lathe, round_profile, smooth_path, tube
from .shell import HY

COUNTER = dict(x=0.86, w=1.22, d=0.58, h=0.86)
SHELF = dict(z=1.26, d=0.20)          # pack.json's keepsakes stand on it


def counter():
    w, d, h = COUNTER['w'], COUNTER['d'], COUNTER['h']
    b = Builder('Counter', (COUNTER['x'], HY - d / 2, 0), lm=1.0)
    b.add(box(w, d - 0.04, h - 0.10, 0.006).at(0, 0.02, 0.06), 'cabinet')
    b.add(box(w - 0.04, d - 0.10, 0.06, 0.0).at(0, 0.04, 0), 'plastic_dark', lm=0.3)
    for i in range(3):
        x = -w / 2 + w * (i + 0.5) / 3
        b.add(box(w / 3 - 0.02, 0.022, h - 0.14, 0.006, 3).at(x, -d / 2 + 0.03, 0.08), 'cabinet')
        b.add(tube([(x - 0.06, -d / 2 + 0.002, h - 0.13), (x + 0.06, -d / 2 + 0.002, h - 0.13)], 0.006, 10), 'brass')
    b.add(box(w + 0.03, d + 0.02, 0.040, 0.010, 3).at(0, 0, h - 0.04), 'wood_table', lm=1.3)
    # sink and tap
    b.add(box(0.44, 0.34, 0.012, 0.005, 3).at(0.34, -0.01, h - 0.002), 'steel')
    b.add(box(0.38, 0.28, 0.004, 0.001).at(0.34, -0.01, h + 0.010), 'plastic_dark')
    b.add(tube(smooth_path([(0.34, 0.20, h), (0.34, 0.20, h + 0.20), (0.34, 0.14, h + 0.26), (0.34, 0.05, h + 0.21)], 8), 0.011, 12), 'steel')
    # two rings and a kettle
    for x in (-0.42, -0.14):
        b.add(lathe(round_profile(0.105, 0, 0.012, 0.004), 40).at(x, -0.02, h), 'plastic_black')
    kettle = lathe(round_profile(0.085, 0, 0.13, 0.03, 5)[:-1] + [(0.03, 0.150), (0.012, 0.165), (0, 0.17)], 40)
    b.add(kettle.at(-0.42, -0.02, h + 0.012), 'enamel')
    b.add(tube(smooth_path([(-0.50, -0.02, h + 0.11), (-0.48, -0.02, h + 0.23), (-0.36, -0.02, h + 0.23), (-0.34, -0.02, h + 0.11)], 6), 0.007, 10), 'wood_dark')
    # tiles behind, set half over each other
    for row in range(3):
        for i in range(-1, 9):
            a, c = max(-w / 2 + i * 0.16 + 0.08 * (row % 2), -w / 2), min(-w / 2 + (i + 1) * 0.16 + 0.08 * (row % 2), w / 2)
            if c - a > 0.03:
                b.add(box(c - a - 0.006, 0.010, 0.082, 0.004, 1).at((a + c) / 2, d / 2 - 0.006, h + 0.004 + 0.088 * row), 'tile')
    return b


def shelf():
    """An open shelf with its brackets, mugs and jars, and a strip of light under it."""
    w, d = COUNTER['w'], SHELF['d']
    b = Builder('Wall_Shelf', (COUNTER['x'], HY - d / 2, SHELF['z']), lm=1.0)
    b.add(box(w, d, 0.030, 0.008, 3).at(0, 0, -0.030), 'wood_table')
    for s in (-1, 1):
        x = s * (w / 2 - 0.09)
        b.add(tube([(x, d / 2 - 0.008, -0.15), (x, -d / 2 + 0.04, -0.035)], 0.007, 8), 'steel_dark')
        b.add(box(0.018, 0.012, 0.16, 0.003).at(x, d / 2 - 0.006, -0.19), 'steel_dark')
    b.add(box(w - 0.34, 0.035, 0.008, 0.003).at(0, 0.02, -0.038), 'opal')
    for i, (x, colour) in enumerate(((-0.57, (0.80, 0.42, 0.12)), (-0.46, (0.93, 0.89, 0.80)))):       # mugs
        mug = lathe([(0, 0), (0.036, 0), (0.040, 0.006), (0.040, 0.080), (0.035, 0.080), (0.033, 0.012), (0, 0.010)], 28)
        b.add(mug.at(x, -0.01, 0), 'ceramic', colour)
        b.add(tube(smooth_path([(x, -0.048, 0.062), (x, -0.070, 0.048), (x, -0.048, 0.022)], 5), 0.006, 8), 'ceramic', colour)
    for x, high, fill in ((0.34, 0.15, (0.55, 0.30, 0.12)), (0.45, 0.12, (0.85, 0.70, 0.45)), (0.555, 0.17, (0.30, 0.16, 0.08))):      # jars
        b.add(lathe(round_profile(0.047, 0, high, 0.012), 28).at(x, 0, 0), 'ceramic', fill)
        b.add(lathe(round_profile(0.040, high, high + 0.022, 0.005), 28).at(x, 0, 0), 'wood_table')
    return b


def sconce():
    """A globe on a brass arm over the pillow."""
    b = Builder('Wall_Sconce', (-2.75, HY, 1.36), lm=1.0)
    b.add(lathe(round_profile(0.055, 0, 0.016, 0.006), 32).at(rx=90), 'brass')
    b.add(tube(smooth_path([(0, -0.012, 0), (0, -0.09, -0.01), (0, -0.12, 0.05)], 8), 0.009, 10), 'brass')
    b.add(ellipsoid(0.070, 0.070, 0.066, 32, 20).at(0, -0.12, 0.11), 'opal')
    return b
