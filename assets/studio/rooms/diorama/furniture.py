"""Furniture. Every builder models in its own frame (front towards -y) and is placed by its node."""
import math
import random

import numpy as np
from mathutils import Matrix, Vector

from kit import cloth
from kit.geo import (Builder, Chunk, box, cushion, disc_uv, ellipsoid, extrude, fbm, grid, image_quad, lathe, pad, quad,
                     round_profile, seam, smooth_path, tube)

R = random.Random(21)


def _turned(points, n=6):
    """A smooth turned profile through (r, z) points."""
    return [(max(0.0, p.x), p.y) for p in smooth_path([(r, z, 0) for r, z in points], n)]


# ---- bed ----------------------------------------------------------------------------------------

BED = dict(x=1.58, y=1.76, w=1.30, l=2.06)


def bed_sheet(name, visible, lying=None):
    """The mattress, the pillow and the rail on the open side. One for the made bed, one for the night, its pillow
    pressed in by the one who lies there: lying(x, y) is the height of the back over the bed's frame, inf beside it."""
    b = Builder(name, (BED['x'], BED['y'], 0), lm=1.0, default_visible=visible)
    b.add(box(0.032, BED['l'] - 0.14, 0.17, 0.008).at(-(BED['w'] / 2 - 0.035), 0, 0.23), 'wood_oak')
    b.add(pad(BED['w'] - 0.085, BED['l'] - 0.115, 0.225, 0.055, 12, 0.012).at(0, 0, 0.315), 'sheet')

    # by day it leans on the rest, at night it lies under the head
    w, d, thick, lean, rz, at = (1.08, 0.60, 0.30, 4, -1.5, (-0.015, 0.615, 0.560)) if lying else (0.74, 0.44, 0.16, 17, -4, (-0.06, BED['l'] / 2 - 0.36, 0.575))

    def press(p):
        if not lying:
            return p
        top, k = lying(p.x, p.y), 0.045
        if top > p.z + 0.12:
            return p
        # it gives way under the head and rises round it
        t = min(max(0.5 + 0.5 * (top - p.z) / k, 0), 1)
        return Vector((p.x, p.y, max(top + (p.z - top) * t - k * t * (1 - t), 0.545) + 0.030 * math.exp(-((top - p.z - 0.05) / 0.05) ** 2)))
    n = 56 if lying else 38
    c = cushion(w, d, 0.03, n, 0.30 if lying else 0.42, 0.10, 0.026 if lying else 0.020, 3, thick).at(rx=lean).at(rz=rz).at(*at).warp(press)
    if lying:
        # the ticking spans the brink of the hollow; its rim stays with the seam
        top = (n + 1) ** 2
        P, k = np.array(c.v[:top]).reshape(n + 1, n + 1, 3), np.minimum(np.arange(n + 1), np.arange(n, -1, -1))
        k = np.clip(np.minimum.outer(k, k) / 3, 0, 1)[..., None]
        c = Chunk([Vector(p) for p in (P + (cloth.relax(P, 5) - P) * k).reshape(-1, 3)] + c.v[top:], c.f, c.uv, c.smooth)
    b.add(c.as_sheet(), 'pillow')
    b.add(seam(w, d, 0.015, 0.0045, 0.10, 18).at(rx=lean).at(rz=rz).at(*at).warp(press), 'pillow')
    return b


def bed():
    b = Builder('Bed', (BED['x'], BED['y'], 0), lm=1.0)
    w, l = BED['w'], BED['l']
    o = 'wood_oak'
    for s in (-1, 1):
        x = s * (w / 2 - 0.035)
        b.add(box(0.072, 0.072, 1.04, 0.014, 3).at(x, l / 2 - 0.036, 0), o)
        b.add(box(0.072, 0.072, 0.60, 0.014, 3).at(x, -l / 2 + 0.036, 0), o)
        for y, z in ((l / 2 - 0.036, 1.04), (-l / 2 + 0.036, 0.60)):
            b.add(pad(0.062, 0.062, 0.022, 0.010, 4).at(x, y, z - 0.002), o)
        if s > 0:
            b.add(box(0.032, l - 0.14, 0.17, 0.008).at(x, 0, 0.23), o)
    b.add(box(w - 0.14, 0.044, 0.085, 0.012, 3).at(0, l / 2 - 0.036, 0.925), o)
    b.add(box(w - 0.14, 0.034, 0.060, 0.008).at(0, l / 2 - 0.036, 0.52), o)
    b.add(box(w - 0.14, 0.030, 0.20, 0.008).at(0, l / 2 - 0.036, 0.30), o)
    n = 9
    for i in range(n):
        b.add(box(0.070, 0.020, 0.352, 0.006).at(-w / 2 + 0.07 + (w - 0.14) * (i + 0.5) / n, l / 2 - 0.036, 0.577), o)
    b.add(box(w - 0.14, 0.032, 0.25, 0.010).at(0, -l / 2 + 0.036, 0.25), o)
    b.add(box(w - 0.12, 0.048, 0.042, 0.010, 3).at(0, -l / 2 + 0.036, 0.498), o)
    b.add(box(w - 0.10, l - 0.12, 0.02, 0.0).at(0, 0, 0.30), o, lm=0.3)
    return b


# ---- nightstand ---------------------------------------------------------------------------------

def nightstand():
    b = Builder('Nightstand', (0.62, 2.555, 0), lm=1.0)
    o = 'wood_oak'
    w, d, h = 0.46, 0.40, 0.52
    b.add(box(w, d, 0.026, 0.008, 3).at(0, -0.004, h - 0.026), o)
    for s in (-1, 1):
        b.add(box(0.026, d - 0.02, h - 0.076, 0.004).at(s * (w / 2 - 0.022), 0, 0.05), o)
        for e in (-1, 1):
            b.add(box(0.040, 0.040, 0.06, 0.006).at(s * (w / 2 - 0.030), e * (d / 2 - 0.036), 0), o)
    b.add(box(w - 0.07, d - 0.03, 0.022, 0.003).at(0, 0, 0.055), o)
    b.add(box(w - 0.07, d - 0.03, 0.018, 0.003).at(0, 0, 0.268), o)
    b.add(box(w - 0.07, 0.012, h - 0.10, 0.0).at(0, d / 2 - 0.02, 0.06), o, lm=0.5)
    b.add(box(w - 0.086, 0.020, 0.176, 0.005).at(0, -d / 2 + 0.010, 0.298), 'paint_white')
    b.add(box(w - 0.146, 0.006, 0.116, 0.005).at(0, -d / 2 - 0.002, 0.328), 'paint_white')
    b.add(lathe(_turned([(0.007, 0), (0.007, 0.010), (0.016, 0.018), (0.016, 0.026), (0, 0.031)]), 16).at(rx=90).at(0, -d / 2 - 0.005, 0.386), 'wood_oak')
    z = 0.078
    for i, (bw, bd, bh, col, rz) in enumerate(((0.25, 0.17, 0.034, (0.09, 0.13, 0.28), 3), (0.22, 0.16, 0.028, (0.55, 0.42, 0.25), -6), (0.20, 0.15, 0.030, (0.30, 0.07, 0.06), 5))):
        b.add(book(bw, bd, bh, i + 6, lying=True), None)
        b.items[-1:] = [(c.at(rz=rz).at(0.0, -0.06, z), m, k or col, f, lm) for c, m, k, f, lm in _book_parts(bw, bd, bh, i + 6, col)]
        z += bh + 0.001
    # a small dish with two rings of shells
    dish = lathe(round_profile(0.036, 0, 0.008, 0.003)[:-1] + [(0.036, 0.008), (0.046, 0.022), (0.043, 0.023), (0.030, 0.010), (0, 0.009)], 24)
    b.add(dish.at(-0.135, -0.085, h), 'ceramic', (0.20, 0.23, 0.24))
    b.add(ellipsoid(0.013, 0.011, 0.009, 12, 8).at(-0.142, -0.090, h + 0.017), 'ceramic', (0.95, 0.82, 0.70))
    b.add(ellipsoid(0.011, 0.012, 0.008, 12, 8).at(-0.124, -0.078, h + 0.017), 'ceramic', (0.85, 0.66, 0.34))
    return b


def book(*_a, **_k):
    return []


def _book_parts(w, d, t, cell, col, stand=False):
    """A cloth-bound book lying flat: w spine length (x), d cover depth (y, spine at -y), t thickness."""
    cu, cv = (cell % 4) / 4, 1 - (cell // 4 % 4) / 4 - 0.25
    e = 0.004
    out = []

    def cover(c):
        def uv(face):
            pts = [c.v[i] for i in face]
            n = (pts[1] - pts[0]).cross(pts[2] - pts[0])
            spine = abs(n.y) > max(abs(n.z), abs(n.x))
            r = []
            for p in pts:
                a = min(max(p.x / w + 0.5, 0.0), 1.0)
                q = min(max(p.z / t, 0), 1) if spine else min(max(p.y / d + 0.5, 0), 1)
                r.append((cu + 0.25 * (0.03 + 0.94 * q), cv + 0.25 * (0.02 + 0.96 * a)))
            return r
        c.uv = [uv(f) for f in c.f]
        return c
    # boards, and a rounded spine
    out.append((cover(box(w, d, 0.0035, 0.0012, 1)), 'book', col, False, 0.40))
    out.append((cover(box(w, d, 0.0035, 0.0012, 1).at(0, 0, t - 0.0035)), 'book', col, False, 0.40))

    def spine(s, q):
        a = math.pi * q
        return ((s - 0.5) * w, -d / 2 + 0.004 - 0.008 * math.sin(a), t / 2 - math.cos(a) * (t / 2 - 0.0002))
    out.append((cover(grid(spine, 1, 6)), 'book', col, False, 0.44))
    out.append((box(w - 2 * e, d - 0.006, t - 0.007, 0.0, 1).at(0, -0.001, 0.0035), 'paper', (0.86, 0.80, 0.66), False, 0.30))
    return out


# ---- bookshelf ----------------------------------------------------------------------------------

BOOK_COLORS = [(0.34, 0.045, 0.04), (0.05, 0.10, 0.24), (0.06, 0.17, 0.10), (0.46, 0.17, 0.045), (0.10, 0.17, 0.30),
               (0.42, 0.30, 0.10), (0.16, 0.045, 0.07), (0.05, 0.17, 0.19), (0.55, 0.47, 0.34), (0.20, 0.10, 0.055),
               (0.08, 0.22, 0.17), (0.50, 0.09, 0.05)]


def bookshelf():
    b = Builder('Bookshelf', (-0.48, 2.592, 0), lm=1.1)
    w, h, d = 0.90, 1.56, 0.36
    o = 'wood_oak'
    t = 0.030
    for s in (-1, 1):
        b.add(box(t, d, h, 0.005).at(s * (w / 2 - t / 2), 0, 0), o)
    b.add(box(w + 0.05, d + 0.03, 0.032, 0.009, 3).at(0, -0.010, h), o)
    b.add(box(w - 2 * t, d - 0.01, 0.07, 0.004).at(0, 0.0, 0.0), o)
    b.add(box(w - 2 * t, 0.012, h - 0.07, 0.0).at(0, d / 2 - 0.012, 0.07), o, lm=0.6)
    b.add(box(w - 2 * t, 0.018, 0.05, 0.004).at(0, -d / 2 + 0.014, h - 0.05), o)
    shelves = [0.070, 0.440, 0.805, 1.165]
    for z in shelves[1:]:
        b.add(box(w - 2 * t, d - 0.02, 0.024, 0.004).at(0, 0, z - 0.024), o)
    rnd = random.Random(3)
    x0, x1 = -w / 2 + t + 0.006, w / 2 - t - 0.006
    k = 0
    for row, z in enumerate(shelves):
        top = (shelves[row + 1] - 0.024 if row < 3 else h - 0.05) - z
        x = x0
        lean = 0.0
        while x < x1 - 0.03:
            if row in (1, 2) and abs(x - (x0 + (0.42 if row == 2 else 0.30))) < 0.03:
                # a pile laid flat
                zz = z
                for _ in range(rnd.randint(4, 5)):
                    tt = rnd.uniform(0.026, 0.044)
                    if zz + tt > z + top - 0.05:
                        break
                    col = BOOK_COLORS[k % len(BOOK_COLORS)]
                    bw, bd = rnd.uniform(0.22, 0.27), rnd.uniform(0.17, 0.20)
                    m = Matrix.Translation((x + 0.14, -0.05 + rnd.uniform(-0.01, 0.01), zz)) @ Matrix.Rotation(rnd.uniform(-0.09, 0.09), 4, 'Z')
                    for c, mat, cc, f, lm in _book_parts(bw, bd, tt, k % 16, col):
                        b.items.append((c.xf(m), mat, cc, f, lm))
                    zz += tt + 0.0006; k += 1
                x += 0.285
                lean = 0
                continue
            tt = rnd.uniform(0.024, 0.052)
            bh = min(rnd.uniform(0.21, 0.285), top - 0.018)
            bd = rnd.uniform(0.17, 0.215)
            if x + tt > x1:
                break
            tilt = 0.0
            r = rnd.random()
            if r < 0.13 and x + 0.10 < x1 and x > x0 + 0.05:
                tilt = -rnd.uniform(0.12, 0.24)
            col = BOOK_COLORS[rnd.randrange(len(BOOK_COLORS))]
            col = tuple(c * rnd.uniform(0.75, 1.3) for c in col)
            # stand the flat book up: its x → z, its z → x, the spine stays at -y
            up = Matrix(((0, 0, 1, 0), (0, 1, 0, 0), (-1, 0, 0, 0), (0, 0, 0, 1))) @ Matrix.Rotation(math.pi, 4, 'Z') @ Matrix.Rotation(math.pi, 4, 'Z')
            extra = math.sin(-tilt) * bh if tilt else 0
            m = (Matrix.Translation((x + (0 if not tilt else 0.004), -0.055 - (0.2 - bd) / 2 + rnd.uniform(-0.012, 0.006), z)) @ Matrix.Rotation(-tilt, 4, 'Y')
                 @ Matrix.Translation((0, 0, bh / 2)) @ up)
            if tilt:
                m = Matrix.Translation((extra * 0, 0, 0)) @ m
            for c, mat, cc, f, lm in _book_parts(bh, bd, tt, k % 16, col):
                b.items.append((c.xf(m), mat, cc, f, lm))
            x += tt + 0.0015 + (extra + 0.004 if tilt else 0)
            k += 1
            if row == 3 and x > x0 + 0.36 and x < x0 + 0.44:
                x += 0.10
            if row == 0 and x > x1 - 0.308:
                break
    # a glass float and a wooden box fill the gaps a real shelf has
    b.add(ellipsoid(0.052, 0.052, 0.050, 24, 16).at(x0 + 0.435 - 0.03, -0.09, shelves[3] + 0.05), 'ceramic', (0.10, 0.26, 0.30))
    b.add(box(0.20, 0.15, 0.10, 0.006).at(x1 - 0.12, -0.08, shelves[0]), 'wood_table')
    b.add(box(0.206, 0.156, 0.022, 0.006).at(x1 - 0.12, -0.08, shelves[0] + 0.10), 'wood_table')
    b.add(box(0.022, 0.008, 0.030, 0.002).at(x1 - 0.12, -0.160, shelves[0] + 0.088), 'brass')
    return b


def shelf_top():
    """What stands on the bookshelf: two portraits, and three small things between the plants."""
    b = Builder('Shelf_Top', (-0.48, 2.592, 1.592), lm=1.0)
    fr = _frame(0.20, 0.25, 0.018, 0.016, 'paint_white', (0, 0, 0.5, 0.5), mat_w=0.018)
    b.items += [(c.at(rx=-10).at(rz=8).at(0.10, 0.02, 0.006), m, k, f, lm) for c, m, k, f, lm in fr]
    b.add(box(0.05, 0.10, 0.004, 0.001).at(rx=62).at(0.11, 0.07, 0.03), 'wood_dark')
    for i, (x, col) in enumerate(((-0.165, (0.10, 0.07, 0.075)), (-0.095, (0.62, 0.50, 0.44)))):
        b.add(ellipsoid(0.030, 0.026, 0.028, 18, 12).at(x, -0.02 - 0.01 * i, 0.027), 'ceramic', col)
        b.add(ellipsoid(0.022, 0.020, 0.020, 18, 12).at(x, -0.028 - 0.01 * i, 0.066), 'ceramic', col)
        b.add(ellipsoid(0.015, 0.006, 0.013, 14, 10).at(x, -0.046 - 0.01 * i, 0.064), 'ceramic', (0.92, 0.88, 0.80))
        for s in (-1, 1):
            b.add(ellipsoid(0.006, 0.005, 0.009, 8, 6).at(x + s * 0.013, -0.026 - 0.01 * i, 0.086), 'ceramic', col)
            b.add(ellipsoid(0.0024, 0.002, 0.003, 8, 6).at(x + s * 0.006, -0.0525 - 0.01 * i, 0.066), 'plastic_black')
    return b


def _frame(w, h, bar, dep, mat, rect, mat_w=0.0, inner='print'):
    """A picture frame standing in x-z with its foot at z = 0, face to -y."""
    out = []
    for z in (0, h - bar):
        out.append((box(w, dep, bar, 0.004).at(0, 0, z), mat, (1, 1, 1), False, 1.0))
    for s in (-1, 1):
        out.append((box(bar, dep, h - 2 * bar, 0.004).at(s * (w / 2 - bar / 2), 0, bar), mat, (1, 1, 1), False, 1.0))
    if mat_w:
        out.append((quad((-w / 2 + bar, -dep * 0.10, bar), (w / 2 - bar, -dep * 0.10, bar), (w / 2 - bar, -dep * 0.10, h - bar), (-w / 2 + bar, -dep * 0.10, h - bar)),
                    'paper', (1, 1, 1), False, 1.0))
    out.append((image_quad(w - 2 * bar - 2 * mat_w, h - 2 * bar - 2 * mat_w, rect).at(0, -dep * 0.14, h / 2), inner, (1, 1, 1), False, 1.4))
    out.append((box(w - 0.01, 0.004, h - 0.01, 0.0).at(0, dep / 2 - 0.004, 0.005), 'wood_dark', (1, 1, 1), False, 0.3))
    return out


# ---- lamps --------------------------------------------------------------------------------------

def floor_lamp():
    b = Builder('Floor_Lamp', (0.20, 2.46, 0), lm=1.0)
    b.add(lathe(round_profile(0.125, 0, 0.018, 0.006) [:-1] + [(0.05, 0.020), (0.026, 0.030), (0.014, 0.050), (0, 0.05)], 40), 'brass')
    b.add(tube([(0, 0, 0.04), (0, 0, 1.40)], 0.0105, 14), 'brass')
    b.add(lathe(_turned([(0.0105, 0), (0.020, 0.012), (0.020, 0.026), (0.0105, 0.038)]), 16).at(z=0.72), 'brass')
    b.add(lathe(_turned([(0.0105, 0), (0.022, 0.01), (0.026, 0.05), (0.018, 0.07), (0.018, 0.10), (0, 0.10)]), 16).at(z=1.26), 'brass')
    z0, z1, r0, r1 = 1.19, 1.52, 0.185, 0.128
    shade = lathe([(r0, z0), (r0 - (r0 - r1) * 0.5, (z0 + z1) / 2), (r1, z1)], 56)
    b.add(shade, 'lampshade')
    for r, z in ((r0, z0), (r1, z1)):
        b.add(tube([(r * math.cos(a), r * math.sin(a), z) for a in [2 * math.pi * i / 56 for i in range(56)]], 0.0045, 6, closed=True), 'lampshade_trim')
    for i in range(3):
        a = 2 * math.pi * i / 3 + 0.4
        b.add(tube([(0, 0, z1 - 0.03), (r1 * math.cos(a), r1 * math.sin(a), z1 - 0.004)], 0.0028, 6), 'brass')
    b.add(lathe(_turned([(0.004, 0), (0.012, 0.008), (0.010, 0.020), (0, 0.026)]), 12).at(z=z1 - 0.03), 'brass')
    b.add(ellipsoid(0.034, 0.034, 0.044, 18, 12).at(z=1.40), 'bulb_lamp')
    # the flex, and a pull chain with a bead
    b.add(tube([(0.055, -0.03, 1.36 - 0.012 * i) for i in range(18)], 0.0016, 5), 'brass')
    b.add(ellipsoid(0.007, 0.007, 0.009, 10, 8).at(0.055, -0.03, 1.145), 'brass')
    b.add(tube(smooth_path([(0.10, 0.06, 0.008), (0.18, 0.16, 0.006), (0.12, 0.27, 0.006), (0.02, 0.322, 0.010)], 6), 0.0036, 6), 'plastic_dark')
    return b


def bed_lamp():
    b = Builder('Nightstand_Lamp', (0.66, 2.60, 0.52), lm=1.0)
    b.add(lathe(_turned([(0, 0), (0.062, 0.0), (0.070, 0.008), (0.060, 0.022), (0.036, 0.045), (0.030, 0.085), (0.034, 0.115)]), 36), 'ceramic', (0.96, 0.90, 0.80))
    b.add(lathe(_turned([(0.034, 0.112), (0.090, 0.118), (0.128, 0.142), (0.132, 0.176), (0.112, 0.216), (0.066, 0.243), (0, 0.250)], 5), 44), 'opal')
    b.add(tube(smooth_path([(0.03, 0.05, 0.006), (0.06, 0.12, 0.006), (0.03, 0.155, -0.02)], 6), 0.003, 6), 'plastic_white')
    return b


# ---- armchair -----------------------------------------------------------------------------------

def armchair():
    b = Builder('Armchair', (-0.75, 0.60, 0), lm=1.1)
    g = 'velvet_green'
    # the frame under the cushion
    b.add(pad(1.02, 0.74, 0.21, 0.045, 10, 0.004).at(0, 0.10, 0.055), g)
    # seat cushion with a crowned, sagging top and piping
    b.add(pad(0.80, 0.70, 0.145, 0.045, 14, 0.020, drop=0.022).at(0, 0.045, 0.258), g)
    for z in (0.262, 0.396):
        n = 20
        pts = []
        for i in range(4 * n):
            s, t = divmod(i, n); t /= n
            c = [(-1, -1), (1, -1), (1, 1), (-1, 1)]
            p, q = c[s], c[(s + 1) % 4]
            u = (p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t)
            k = (abs(u[0]) ** 7 + abs(u[1]) ** 7) ** (1 / 7)
            bulge = 0.010 * (1 - min(abs(u[0]), abs(u[1])) ** 2)
            pts.append((u[0] / k * (0.394 + bulge), 0.045 + u[1] / k * (0.344 + bulge), z))
        b.add(tube(pts, 0.0055, 6, closed=True), g)
    # scroll arms: a rounded roll over a slab
    for s in (-1, 1):
        b.add(pad(0.150, 0.80, 0.40, 0.055, 10, 0.010).at(s * 0.475, 0.075, 0.075), g)
        b.add(pad(0.190, 0.82, 0.115, 0.055, 10, 0.012).at(s * 0.485, 0.070, 0.425), g)
    # the back, raked and buttoned
    dim = [('y-', x, z, 0.055, 0.032) for z in (0.10, -0.075) for x in ((-0.26, 0.0, 0.26) if z > 0 else (-0.13, 0.13))]
    back = pad(0.84, 0.19, 0.56, 0.075, 26, 0.026, dim)
    m = Matrix.Translation((0, 0.405, 0.345)) @ Matrix.Rotation(math.radians(-11), 4, 'X')
    b.add(back.xf(m), g)
    b.add(pad(1.00, 0.13, 0.66, 0.055, 12, 0.008).xf(Matrix.Translation((0, 0.475, 0.10)) @ Matrix.Rotation(math.radians(-9), 4, 'X')), g)
    for _, x, z, _r, _d in dim:
        b.add(ellipsoid(0.016, 0.009, 0.016, 14, 8).at(x, -0.088, z + 0.28).xf(m), g)
    for x in (-0.43, 0.43):
        for y in (-0.22, 0.42):
            b.add(lathe([(0, 0), (0.018, 0), (0.026, 0.060), (0, 0.060)], 16).at(x, y, 0), 'wood_dark')
    # a loose linen cushion in the corner
    c = cushion(0.36, 0.36, 0.02, 22, 0.40, 0.14, 0.018, 8, 0.145)
    mm = Matrix.Translation((-0.255, 0.200, 0.545)) @ Matrix.Rotation(math.radians(14), 4, 'Z') @ Matrix.Rotation(math.radians(66), 4, 'X') @ Matrix.Rotation(math.radians(9), 4, 'Z')
    b.add(c.xf(mm).as_sheet(), 'linen_sage')
    b.add(seam(0.36, 0.36, 0.010, 0.0065, 0.14, 28).xf(mm), 'linen_sage')
    return b


# ---- table, rug, pouf ---------------------------------------------------------------------------

def table():
    b = Builder('Table', (-0.75, -0.45, 0), lm=1.3)
    w = 'wood_table'
    r, h = 0.50, 0.56
    b.add(disc_uv(lathe(round_profile(r, h - 0.036, h, 0.012, 5), 72)), w)
    b.add(disc_uv(lathe(round_profile(r - 0.05, h - 0.066, h - 0.034, 0.006, 3), 56)), w)
    b.add(lathe(_turned([(0.150, 0.505), (0.120, 0.470), (0.072, 0.430), (0.060, 0.36), (0.078, 0.27), (0.092, 0.20), (0.080, 0.13), (0.110, 0.085)][::-1]), 36), w)
    b.add(disc_uv(lathe(round_profile(0.265, 0.0, 0.050, 0.014, 4), 56)), w)
    b.add(disc_uv(lathe(round_profile(0.200, 0.046, 0.090, 0.016, 4), 48)), w)
    # a candle tin
    b.add(lathe([(0, 0), (0.032, 0.0), (0.034, 0.003), (0.034, 0.040), (0.031, 0.041), (0.031, 0.034), (0, 0.033)], 28).at(-0.275, -0.245, h), 'tin')
    b.add(tube([(-0.275, -0.245, h + 0.032), (-0.274, -0.245, h + 0.042)], 0.0012, 5), 'plastic_black')
    return b


def rug():
    b = Builder('Rug', (-0.75, -0.30, 0), lm=0.9)
    r = 1.22
    rings = [(0.0, 0.66, 'rug'), (0.66, 0.93, 'rug_ring'), (0.93, 1.11, 'rug'), (1.11, 1.22, 'rug_edge')]
    at = [0, 0.24, 0.46, 0.66, 0.80, 0.93, 1.02, 1.11, 1.159, 1.19, 1.22]
    nu, nv = 80, len(at) - 1

    def top(s, t):
        a, q = 2 * math.pi * s, at[round(t * nv)]
        z = 0.012 + 0.004 * fbm((q * math.cos(a) * 2, q * math.sin(a) * 2, 3), 2)
        edge = max(0, (q / r - 0.95) / 0.05)
        rr = q * (1 + 0.006 * fbm((math.cos(a) * 2.5, math.sin(a) * 2.5, 0), 3))
        return rr * math.cos(a), rr * math.sin(a), z * (1 - edge ** 3) + 0.001
    g, parts = disc_uv(grid(top, nu, nv)).facing((0, 0, 1)), []
    for a, z, mat in rings:
        fs = [i for i in range(len(g.f)) if a <= (at[i // nu] + at[i // nu + 1]) / 2 < z]
        used = sorted({v for i in fs for v in g.f[i]})
        ix = {v: k for k, v in enumerate(used)}
        parts.append((Chunk([g.v[v] for v in used], [[ix[v] for v in g.f[i]] for i in fs], [g.uv[i] for i in fs]), mat))
    return b.lay(parts)


def pouf():
    b = Builder('Pouf', (-1.62, -1.10, 0), lm=1.0)
    prof = _turned([(0, 0.0), (0.24, 0.0), (0.315, 0.055), (0.340, 0.155), (0.318, 0.265), (0.22, 0.335), (0.08, 0.352), (0, 0.346)], 5)
    p = lathe(prof, 64)

    def ribs(v):
        a, r = math.atan2(v.y, v.x), math.hypot(v.x, v.y)
        k = 1 - 0.045 * (0.5 - 0.5 * math.cos(a * 16)) ** 3 * min(1, r / 0.12)
        return v.x * k, v.y * k, v.z + 0.006 * math.sin(a * 3 + 1) * (r / 0.3)
    # four repeats of the knit round the middle, and half as many stitches each time the round has grown half as wide
    whole = 2 * math.pi * 0.340
    halved = [0.5 ** math.floor(math.log2(0.36 / max(sum(math.hypot(p.v[i].x, p.v[i].y) for i in q) / len(q), 0.012))) for q in p.f]
    p.uv = [[(u / whole * 4 * 0.62 * k, v) for u, v in t] for t, k in zip(p.uv, halved)]
    b.add(p.warp(ribs), 'knit_pouf')
    b.add(ellipsoid(0.034, 0.034, 0.012, 18, 8).at(z=0.350), 'knit_pouf')
    return b


# ---- desk ---------------------------------------------------------------------------------------

def desk():
    b = Builder('Desk', (1.92, -1.48, 0), -90, lm=1.1)
    w, d, h = 1.60, 0.74, 0.74                      # x runs along the wall, the sitter is at -y
    p = 'paint_white'
    b.add(box(w, d, 0.034, 0.007, 3).at(0, 0, h - 0.034), p, lm=1.4)
    b.add(box(w - 0.08, 0.02, 0.085, 0.003).at(0, d / 2 - 0.05, h - 0.119), p, lm=0.5)
    b.add(box(0.036, d - 0.06, h - 0.034, 0.005).at(-w / 2 + 0.045, 0, 0), p)
    b.add(box(0.44, d - 0.06, h - 0.074, 0.005).at(w / 2 - 0.25, 0.0, 0.040), p)
    b.add(box(0.41, d - 0.10, 0.042, 0.0).at(w / 2 - 0.25, 0.01, 0.0), 'plastic_dark', lm=0.4)
    f = -d / 2 + 0.030
    for z, hh in ((0.062, 0.225), (0.297, 0.185), (0.492, 0.185)):
        b.add(box(0.400, 0.020, hh, 0.006).at(w / 2 - 0.25, f - 0.008, z), p)
        b.add(box(0.340, 0.006, hh - 0.060, 0.006).at(w / 2 - 0.25, f - 0.019, z + 0.030), p)
        zz = z + hh * 0.58
        b.add(tube(smooth_path([(w / 2 - 0.29, f - 0.020, zz), (w / 2 - 0.285, f - 0.038, zz), (w / 2 - 0.215, f - 0.038, zz), (w / 2 - 0.21, f - 0.020, zz)], 5), 0.0045, 8), 'steel')
    b.add(box(w - 0.58, 0.020, 0.080, 0.005).at(-0.185, f + 0.004, h - 0.120), p)
    b.add(box(w - 0.66, 0.018, 0.070, 0.005).at(-0.185, f - 0.004, h - 0.114), p)
    b.add(lathe(_turned([(0.006, 0), (0.006, 0.010), (0.013, 0.018), (0.010, 0.026), (0, 0.028)]), 14).at(rx=90).at(-0.185, f - 0.012, h - 0.079), 'brass')
    return b


def desk_top():
    """What lies on the desk."""
    b = Builder('Desk_Things', (1.92, -1.48, 0.74), -90, lm=1.0)
    # monitor on its stand
    b.add(box(0.27, 0.18, 0.010, 0.004).at(-0.02, 0.20, 0), 'plastic_black')
    b.add(box(0.050, 0.022, 0.22, 0.006).at(rx=-6).at(-0.02, 0.245, 0.006), 'plastic_black')
    m = Matrix.Translation((-0.02, 0.215, 0.135)) @ Matrix.Rotation(math.radians(-4), 4, 'X')
    b.add(box(0.78, 0.028, 0.455, 0.007, 3).xf(m), 'plastic_black')
    b.add(box(0.44, 0.022, 0.24, 0.02, 3).at(0, 0.022, 0.10).xf(m), 'plastic_black')
    b.add(box(0.010, 0.002, 0.003, 0.0).at(0.36, -0.0150, 0.010).xf(m), 'steel')
    # speakers
    for x in (-0.60, 0.545):
        s = Matrix.Translation((x, 0.20, 0)) @ Matrix.Rotation(math.radians(9 if x < 0 else -9), 4, 'Z')
        b.add(box(0.115, 0.125, 0.205, 0.010, 3).xf(s), 'plastic_dark')
        for z, r in ((0.068, 0.040), (0.150, 0.022)):
            b.add(lathe([(r + 0.006, 0), (r + 0.006, 0.004), (r, 0.004), (r * 0.8, -0.004), (r * 0.35, -0.012), (0, -0.006)], 26).at(rx=90).at(0, -0.0625, z).xf(s), 'plastic_black')
    # keyboard: a case and its keys
    k = Matrix.Translation((-0.06, -0.205, 0.0)) @ Matrix.Rotation(math.radians(2.0), 4, 'Z') @ Matrix.Rotation(math.radians(2.5), 4, 'X')
    b.add(box(0.440, 0.150, 0.016, 0.006).at(0, 0, 0.002).xf(k), 'plastic_dark')
    for row in range(5):
        y = 0.052 - row * 0.0262
        x = -0.207
        widths = [[1] * 15, [1.5] + [1] * 12 + [1.5], [1.8] + [1] * 11 + [2.2], [2.3] + [1] * 10 + [2.7], [1.3, 1.3, 1.3, 6.2, 1.3, 1.3, 1.3, 1]][row]
        u = 0.414 / sum(widths)
        for i, q in enumerate(widths):
            kw = u * q
            c = (0.93, 0.92, 0.90) if (row, i) not in ((0, 0), (2, 12)) else (0.20, 0.36, 0.72)
            b.add(box(kw - 0.0035, 0.0225, 0.0085, 0.0030, 1).at(x + kw / 2, y, 0.0165).xf(k), 'plastic_white', c, lm=0.4)
            x += kw
    # mouse
    b.add(ellipsoid(0.030, 0.050, 0.030, 22, 14).warp(lambda v: (v.x, v.y, max(v.z, 0) * (1 - 0.25 * v.y / 0.05))).at(rz=-8).at(0.285, -0.160, 0.001), 'plastic_white', (0.88, 0.87, 0.85))
    b.add(tube([(0.2885, -0.137, 0.024), (0.291, -0.127, 0.0215)], 0.0042, 8), 'plastic_dark')
    # pens in a pot
    b.add(lathe([(0, 0), (0.038, 0), (0.040, 0.004), (0.040, 0.105), (0.036, 0.105), (0.035, 0.010), (0, 0.009)], 28).at(0.46, -0.03, 0), 'plastic_black')
    for i, (a, t, mat, col) in enumerate(((0.3, 0.17, 'wood_table', None), (1.6, 0.20, 'plastic_white', (0.75, 0.16, 0.12)), (2.7, 0.17, 'wood_table', None),
                                          (3.9, 0.16, 'plastic_white', (0.10, 0.22, 0.55)), (5.1, 0.19, 'wood_oak', None))):
        p0 = Vector((0.46 - 0.016 * math.cos(a), -0.03 - 0.016 * math.sin(a), 0.012))
        dr = Vector((0.18 * math.cos(a), 0.18 * math.sin(a), 1)).normalized()
        b.add(tube([p0, p0 + dr * (t - 0.022), p0 + dr * t], [0.0038, 0.0038, 0.0008], 7), mat, col)
    # memo pad, and a ruler
    n = Matrix.Translation((-0.50, -0.14, 0)) @ Matrix.Rotation(math.radians(-12), 4, 'Z')
    b.add(box(0.150, 0.105, 0.012, 0.002).xf(n), 'wood_table')
    b.add(box(0.140, 0.095, 0.006, 0.001).at(0, 0, 0.012).xf(n), 'paper', (0.95, 0.93, 0.86))
    b.add(image_quad(0.13, 0.085, (0.5, 0.75, 0.75, 1.0)).at(rx=-90).at(0, 0, 0.0186).xf(n), 'print')
    b.add(box(0.17, 0.024, 0.0025, 0.0008).at(rz=14).at(0.36, -0.235, 0), 'wood_oak')
    return b


def screen():
    b = Builder('Monitor_Screen', (1.92, -1.48, 0.74), -90, lm=0.0)
    m = Matrix.Translation((-0.02, 0.215, 0.135)) @ Matrix.Rotation(math.radians(-4), 4, 'X')
    b.add(image_quad(0.755, 0.425, (0, 0, 1, 1)).at(0, -0.0145, 0.2325).xf(m), 'screen')
    return b


def office_chair_base():
    b = Builder('Office_Chair_Base', (1.14, -1.48, 0), 90, lm=1.0)
    k = 'plastic_dark'
    for i in range(5):
        a = 2 * math.pi * i / 5 + 0.35
        d = Vector((math.cos(a), math.sin(a), 0))
        pts = [d * 0.03 + Vector((0, 0, 0.115)), d * 0.12 + Vector((0, 0, 0.105)), d * 0.24 + Vector((0, 0, 0.083)), d * 0.305 + Vector((0, 0, 0.074))]
        b.add(tube(smooth_path(pts, 4), [0.027 - 0.0008 * j for j in range(13)], 10, flat=0.72), k)
        sd = Vector((-d.y, d.x, 0))
        for e in (-1, 1):
            q = d * 0.305 + sd * e * 0.014
            rz = math.degrees(math.atan2(sd.y, sd.x))
            b.add(lathe(round_profile(0.030, -0.009, 0.009, 0.004, 2), 20).at(ry=90).at(rz=rz).at(q.x, q.y, 0.031), 'plastic_black')
        b.add(tube([d * 0.305 + Vector((0, 0, 0.034)), d * 0.305 + Vector((0, 0, 0.082))], 0.010, 8), k)
    b.add(lathe(_turned([(0.045, 0.09), (0.045, 0.125), (0.030, 0.140), (0.030, 0.27), (0.020, 0.275), (0.020, 0.40)], 4), 24), k)
    return b


def office_chair():
    b = Builder('Office_Chair', (1.14, -1.48, 0), 190.2, lm=1.0)   # left turned to where one gets off
    k, c = 'plastic_dark', 'chair_blue'
    b.add(box(0.22, 0.24, 0.030, 0.008).at(0, 0, 0.385), k)
    b.add(pad(0.54, 0.52, 0.075, 0.036, 14, 0.012, drop=0.012).at(0, 0.00, 0.420), c)
    b.add(pad(0.50, 0.48, 0.026, 0.012, 6).at(0, 0, 0.405), k)
    m = Matrix.Translation((0, 0.285, 0.560)) @ Matrix.Rotation(math.radians(-7), 4, 'X')

    def bow(v):
        return v.x, v.y - 0.045 * (v.x / 0.24) ** 2 * 0.6 - 0.020 * math.cos((v.z - 0.18) * 5), v.z
    b.add(pad(0.48, 0.075, 0.56, 0.036, 16, 0.010).warp(bow).xf(m), c)
    b.add(pad(0.44, 0.026, 0.50, 0.012, 10).warp(bow).at(0, 0.042, 0.03).xf(m), k)
    b.add(tube(smooth_path([(0, 0.08, 0.392), (0, 0.24, 0.392), (0, 0.33, 0.44), (0, 0.345, 0.56), (0, 0.352, 0.72)], 5), 0.021, 10, flat=0.6), k)
    return b


# ---- telescope, basket, box of plans, slippers ----------------------------------------------------

def telescope():
    b = Builder('Telescope', (-1.715, -2.300, 0), lm=1.0)
    lac, br, wd = 'lacquer_blue', 'brass', 'wood_dark'
    H = 0.273                                         # how far the legs are drawn out
    apex = Vector((0, 0, 0.66 + H))
    for i in range(3):
        a = math.radians(-100 + 120 * i)
        d = Vector((math.cos(a), math.sin(a), 0))
        s = Vector((-d.y, d.x, 0))
        foot, knee = d * 0.31, d * 0.165 + Vector((0, 0, 0.40))
        for e in (-1, 1):
            b.add(tube([apex - Vector((0, 0, 0.02)) + d * 0.03 + s * e * 0.023, knee + s * e * 0.017], 0.0118, 10), wd)
        b.add(tube([knee + Vector((0, 0, 0.07)) - d * 0.03, foot + Vector((0, 0, 0.022))], 0.0150, 12), wd)
        b.add(tube([knee + Vector((0, 0, 0.012)) - d * 0.006, knee - Vector((0, 0, 0.016)) + d * 0.008], 0.027, 14), lac)
        b.add(tube([foot + Vector((0, 0, 0.034)) - d * 0.006, foot], [0.018, 0.013], 12), lac)
        b.add(tube([Vector((0, 0, 0.445)), knee + Vector((0, 0, 0.02))], 0.0075, 8), lac)
    b.add(lathe(round_profile(0.034, -0.012, 0.012, 0.004, 2), 24).at(z=0.445), lac)
    b.add(lathe(_turned([(0.050, 0), (0.054, 0.020), (0.040, 0.045), (0.024, 0.065), (0.024, 0.110), (0.030, 0.120), (0.030, 0.150), (0, 0.155)], 4), 24).at(z=0.635 + H), lac)
    # the tube, looking up over the open edge of the floor
    az, el = math.radians(214.6), math.radians(15)
    d = Vector((math.cos(az) * math.cos(el), math.sin(az) * math.cos(el), math.sin(el)))
    m = Matrix.Translation(Vector((0, 0, 0.865 + H)) - d * 0.02) @ d.to_track_quat('Z', 'Y').to_matrix().to_4x4()
    b.add(lathe([(0.0, -0.30), (0.030, -0.30), (0.030, -0.262), (0.043, -0.255), (0.046, -0.245), (0.046, 0.23), (0.060, 0.245), (0.060, 0.400), (0.056, 0.404), (0.053, 0.400),
                 (0.052, 0.30), (0.0, 0.30)], 40).xf(m), lac)
    # the saddle that carries the tube on the head
    under = lambda z, h: m @ Vector((0, 0, z)) - (Vector((0, 0, 1)) - d * d.z).normalized() * h
    b.add(tube([under(-0.125, 0.052), under(0.085, 0.052)], 0.0125, 12), 'steel')
    b.add(tube([(0, 0, 0.775 + H), under(-0.02, 0.056)], 0.0165, 16), lac)
    for z, r in ((-0.248, 0.048), (0.236, 0.0615), (0.392, 0.0625), (-0.10, 0.0475), (0.06, 0.0475)):
        b.add(lathe([(r - 0.004, -0.008), (r + 0.001, -0.007), (r + 0.001, 0.007), (r - 0.004, 0.008)], 40).at(z=z).xf(m), br if abs(z) > 0.2 else lac)
    b.add(lathe([(0, 0), (0.052, 0.0), (0.045, 0.006), (0, 0.010)], 32).at(z=0.335).xf(m), 'lens')
    # focuser, diagonal, eyepiece, finder
    b.add(tube([(0, 0, -0.350), (0, 0, -0.29)], 0.022, 18).xf(m), 'steel')
    b.add(lathe([(0.0, -0.372), (0.026, -0.372), (0.0275, -0.368), (0.0275, -0.346), (0.026, -0.342), (0.0, -0.342)], 24).xf(m), lac)
    b.add(lathe([(0.0, -0.418), (0.013, -0.418), (0.016, -0.424), (0.0215, -0.426), (0.0225, -0.420), (0.0205, -0.408), (0.0185, -0.400), (0.0185, -0.372), (0.0, -0.372)], 24).xf(m), 'plastic_black')
    side = Vector((0, 0, 1)) - d * d.z
    side.normalize()
    q = m @ Vector((0, 0, -0.13))
    for e in (0.0, 0.10):
        b.add(tube([q + d * e + side * 0.044, q + d * e + side * 0.078], 0.006, 8), lac)
    b.add(tube([q - d * 0.05 + side * 0.090, q + d * 0.13 + side * 0.090, q + d * 0.135 + side * 0.090, q + d * 0.175 + side * 0.090], [0.012, 0.012, 0.018, 0.018], 16), lac)
    r = Vector((-d.y, d.x, 0)).normalized()
    f = m @ Vector((0, 0, -0.275))
    b.add(tube([f - r * 0.048, f + r * 0.048], 0.005, 8), 'steel')
    for e in (-1, 1):
        b.add(tube([f + r * e * 0.046, f + r * e * 0.060], 0.0125, 14), 'plastic_black')
    # all of it, not the legs alone, as much smaller as the body this is laid out for: a standing figure of 0.65 meets the eyepiece
    # as one of 0.95 met it before
    b.items = [(c.at(s=0.65 / 0.95), *rest) for c, *rest in b.items]
    return b


def basket():
    b = Builder('Basket', (-1.85, 0.02, 0), lm=1.0)
    prof = _turned([(0.165, 0.0), (0.205, 0.035), (0.232, 0.100), (0.240, 0.165), (0.236, 0.200)], 5)
    b.add(lathe([(0, 0.004)] + prof, 56), 'wicker')
    b.add(lathe([(0.228, 0.198), (0.222, 0.15), (0.20, 0.05), (0, 0.045)], 40), 'wicker', lm=0.5)
    n = 44
    for k in range(2):                                # a plaited rim: two strands round each other
        pts = []
        for i in range(n * 3):
            a = 2 * math.pi * i / (n * 3)
            ph = a * n / 2 + k * math.pi
            r = 0.234 + 0.010 * math.cos(ph)
            pts.append((r * math.cos(a), r * math.sin(a), 0.204 + 0.010 * math.sin(ph)))
        b.add(tube(pts, 0.0105, 5, closed=True), 'wicker')
    for a, c in (((-0.03, 0.02, 0.24), (0.105, 0.150, 0.50)), ((0.02, 0.0, 0.24), (0.150, 0.075, 0.49))):
        b.add(tube([a, c], 0.0048, 8), 'wood_table')
        b.add(ellipsoid(0.010, 0.010, 0.010, 10, 8).at(*c), 'wood_dark')
    return b


def yarn_balls():
    """The wool in the basket, lit by the probes: turns this fine would each be a texel wide in the light map."""
    b = Builder('Yarn_Balls', (-1.85, 0.02, 0), lm=0)
    for i, (x, y, z, r, col) in enumerate(((-0.090, -0.050, 0.205, 0.100, (0.86, 0.80, 0.70)), (0.092, -0.045, 0.205, 0.102, (0.16, 0.36, 0.58)), (0.005, 0.105, 0.200, 0.098, (0.62, 0.24, 0.26)))):
        for c, m, k, f, lm in _yarn(r, i):
            b.items.append((c.at(x, y, z), m, tuple(v * k for v in col), f, lm))
    return b


def _yarn(r, seed):
    """A ball of wool: a core and turns of yarn wound round it in changing planes, the lower the darker."""
    rnd = random.Random(seed + 40)
    out = [(ellipsoid(r * 0.945, r * 0.945, r * 0.93, 18, 12), 'yarn', 0.42, False, 1.0)]
    for k in range(9):
        ax = Vector((rnd.uniform(-1, 1), rnd.uniform(-1, 1), rnd.uniform(-0.6, 1))).normalized()
        q = Vector((0, 0, 1)).rotation_difference(ax)
        turns = 6
        pts = []
        for i in range(turns * 18):
            a = 2 * math.pi * i / 18
            h = (i / (turns * 18) - 0.5) * 0.62 * r
            rr = math.sqrt(max(r * r - h * h, 0)) * 0.985
            pts.append(q @ Vector((rr * math.cos(a), rr * math.sin(a), h)))
        out.append((tube([p * (0.966 + 0.005 * k) for p in pts], r * 0.052, 4), 'yarn', 0.62 + 0.38 * k / 8, False, 1.0))
    return out


def paper_rolls():
    b = Builder('Paper_Rolls', (0.92, -2.50, 0), 6, lm=1.0)
    w, d, h = 0.42, 0.28, 0.20
    m = 'crate'
    for s in (-1, 1):
        for z in (0.0, 0.101):
            b.add(box(w, 0.016, 0.097, 0.004).at(0, s * (d / 2 - 0.008), z), m)
            b.add(box(0.016, d - 0.034, 0.097, 0.004).at(s * (w / 2 - 0.008), 0, z), m)
    b.add(box(w - 0.034, d - 0.034, 0.012, 0.0).at(0, 0, 0.006), m)
    rnd = random.Random(2)
    for i, (x, y, l, rx, ry) in enumerate(((-0.150, -0.055, 0.50, 2, -4), (-0.075, 0.050, 0.56, -3, -2), (0.0, 0.068, 0.62, -3, 1), (0.010, -0.050, 0.44, 4, 1), (0.085, 0.030, 0.48, -2, 3), (0.140, -0.040, 0.58, 2, 7))):
        r = rnd.uniform(0.026, 0.031)
        # paper wound on itself: the end shows a spiral
        turns = 3.5
        n = 64
        pr = [(r * (0.45 + 0.55 * k / n) * math.cos(2 * math.pi * turns * k / n), r * (0.45 + 0.55 * k / n) * math.sin(2 * math.pi * turns * k / n)) for k in range(n + 1)]
        roll = grid(lambda s, t: (*pr[int(round(s * n))], t * l), n, 1)
        mm = Matrix.Translation((x, y, 0.014)) @ Matrix.Rotation(math.radians(rx), 4, 'X') @ Matrix.Rotation(math.radians(ry), 4, 'Y') @ Matrix.Rotation(i * 1.1, 4, 'Z')
        b.add(roll.outward().xf(mm), 'paper_roll', (0.95, 0.95, 0.94))
        if i % 2 == 0:
            b.add(tube([(1.02 * r * math.cos(a), 1.02 * r * math.sin(a), l * 0.62) for a in [2 * math.pi * k / 24 for k in range(24)]], 0.0018, 5, closed=True).xf(mm), 'felt_red')
    return b


def slippers(name, spots, visible):
    b = Builder(name, lm=1.0, default_visible=visible)
    for x, y, rz, mir in spots:
        n = 28
        sole = [(0.046 * math.cos(a) * (1 + 0.12 * math.sin(a)), 0.108 * math.sin(a)) for a in [2 * math.pi * i / n for i in range(n)]]

        def slab(s, t, z0=0.0, z1=0.018, g=1.0):
            i = s * n
            p = sole[int(round(i)) % n]
            k = [0.0, 0.93, 1.0, 1.0, 0.93, 0.0][int(round(t * 5))]
            z = [z0, z0, z0 + 0.004, z1 - 0.004, z1, z1][int(round(t * 5))]
            return p[0] * k * g, p[1] * k * g, z
        m = Matrix.Translation((x, y, 0)) @ Matrix.Rotation(math.radians(rz), 4, 'Z') @ Matrix.Diagonal((mir, 1, 1, 1))
        b.add(grid(slab, n, 5).outward().xf(m), 'slipper_sole')

        def upper(s, t, off=0.0):
            """Arched band over the toes, open at the heel."""
            y0 = 0.102 - 0.115 * t - 0.012 * math.sin(math.pi * s)
            a = math.pi * s
            wd = 0.047 * math.sqrt(max(1 - (min(max(y0, 0), 0.107) / 0.110) ** 2, 0)) + 0.002
            hh = (0.020 + 0.036 * t ** 0.7)
            return (-math.cos(a) * (wd + off), y0, 0.013 + math.sin(a) ** 0.8 * (hh + off))
        b.add(grid(upper, 18, 10).facing((0, 0, 1)).xf(m), 'slipper')
        b.add(tube([Vector(upper(i / 18, 1.0)) for i in range(19)], 0.0052, 7).xf(m), 'slipper_sole')
        b.add(quad((-0.036, -0.085, 0.0188), (0.036, -0.085, 0.0188), (0.036, 0.04, 0.0188), (-0.036, 0.04, 0.0188)).xf(m), 'slipper')
    return b


# ---- on the walls -------------------------------------------------------------------------------

def clock():
    b = Builder('Wall_Clock', (1.58, 2.8, 2.05), lm=1.0)
    r = 0.165
    ring = lathe([(r - 0.012, 0.012), (r - 0.010, 0.030), (r - 0.004, 0.040), (r + 0.010, 0.040), (r + 0.018, 0.030), (r + 0.020, 0.010), (r + 0.018, 0.0), (0, 0.0)][::-1], 64).at(rx=90)
    b.add(ring, 'wood_table')
    return b


def clock_face():
    b = Builder('Clock_Face', (1.58, 2.8 - 0.014, 2.05), lm=0.6)
    r = 0.155
    b.add(disc_uv(lathe([(r, 0), (0, 0.0001)], 48)).uvmap(lambda t: (0.5 + t[0] / (2 * r), 0.5 + t[1] / (2 * r))).at(rx=90), 'clock_face')
    return b


def painting(k=1.0):
    b = Builder('Wall_Painting', (-0.48, 2.8 - 0.014, 2.02), lm=1.0)
    b.items += [(c.at(rx=-1.5), m, col, f, lm) for c, m, col, f, lm in _frame(0.50 * k, 0.40 * k, 0.030 * k, 0.024, 'wood_table', (0, 0, 1, 1), inner='picture')]
    return b


def calendar():
    b = Builder('Calendar', (2.3 - 0.008, -1.05, 1.60), -90, lm=1.0)
    b.add(box(0.235, 0.006, 0.36, 0.001).at(0, 0, 0.0), 'paper', (0.97, 0.96, 0.93))
    b.add(image_quad(0.225, 0.13, (0.5, 0.5, 0.75, 0.65)).at(0, -0.0036, 0.285), 'print')
    b.add(box(0.235, 0.012, 0.014, 0.003).at(0, -0.001, 0.355), 'steel')
    b.add(ellipsoid(0.008, 0.010, 0.008, 12, 8).at(0, -0.006, 0.386), 'brass')
    b.add(tube([(-0.05, -0.002, 0.366), (0, -0.004, 0.386), (0.05, -0.002, 0.366)], 0.0012, 5), 'steel')
    return b


def calendar_page():
    b = Builder('Calendar_Page', (2.3 - 0.008, -1.05, 1.60), -90, lm=0.7)
    b.add(image_quad(0.225, 0.205, (0, 0, 1, 1)).at(0, -0.0038, 0.112), 'calendar_page')
    return b


def corkboard():
    b = Builder('Corkboard', (0.62, 2.8 - 0.014, 1.93), lm=1.0)
    w, h = 0.98, 0.56
    b.add(quad((-w / 2, -0.004, -h / 2), (w / 2, -0.004, -h / 2), (w / 2, -0.004, h / 2), (-w / 2, -0.004, h / 2)), 'cork')
    for z in (-h / 2, h / 2):
        b.add(box(w + 0.05, 0.026, 0.030, 0.006).at(0, 0, z - 0.015), 'wood_table')
    for s in (-1, 1):
        b.add(box(0.030, 0.026, h - 0.03, 0.006).at(s * (w / 2 + 0.010), 0, -h / 2 + 0.015), 'wood_table')
    return b


# ---- the meal -----------------------------------------------------------------------------------

def meal():
    b = Builder('Prop_Meal', (-0.75, -0.45, 0.56), lm=1.0, default_visible=False)
    rnd = random.Random(9)
    b.add(pad(0.40, 0.27, 0.006, 0.0025, 3).at(-0.10, 0.225, 0), 'linen_sage')
    c = 'ceramic'
    plate = [(0, 0.002), (0.055, 0.002), (0.060, 0.0), (0.064, 0.003), (0.100, 0.014), (0.103, 0.017), (0.100, 0.019), (0.062, 0.008), (0, 0.007)]
    b.add(lathe(plate, 44).at(-0.09, 0.225, 0.006), c, (0.93, 0.90, 0.84))

    # an omelette: a folded leaf of egg, plump in the middle, its lap along one side, browned on top
    L, W, ox, oy, turn = 0.066, 0.036, -0.100, 0.236, 14

    def egg(x, y):
        """Height of the top of the omelette over the plate at (x, y) in its own frame, below 0 outside it."""
        bow = y + 0.010 * (x / L) ** 2 - 0.002
        q = (abs(x) / L) ** 2.3 + (abs(bow) / W) ** 2.1
        h = 0.031 * max(0, 1 - q) ** 0.42
        lap = bow + 0.014 - 0.003 * math.sin(x * 70)
        h *= 1 - 0.13 / (1 + math.exp(lap / 0.0013))
        return h + (0.0011 * fbm((x * 90, y * 90, 2), 3) if q < 1 else 0)

    def omelette(s, t):
        a = 2 * math.pi * s
        r = math.sin(math.pi / 2 * t) ** 0.8
        x, y = L * math.copysign(abs(math.cos(a)) ** 0.87, math.cos(a)) * r, W * math.copysign(abs(math.sin(a)) ** 0.95, math.sin(a)) * r + 0.002 - 0.010 * (math.cos(a) * r) ** 2
        return x, y, egg(x, y) if t < 1 else -0.002
    top = grid(omelette, 64, 26).facing((0, 0, 1))

    def fried(p):
        k = min(max(0.5 + 1.5 * fbm((p.x * 42, p.y * 60, 1), 3), 0), 1) * min(max((p.z - 0.012) / 0.016, 0), 1)
        return tuple(x * (1 - 0.62 * k) + y * 0.62 * k for x, y in zip((0.95, 0.67, 0.19), (0.70, 0.33, 0.07)))
    seat = 0.013
    b.add(top.at(rz=turn).at(ox, oy, seat), 'food', lambda p: fried(Vector((*(Matrix.Rotation(-math.radians(turn), 2) @ (p - Vector((ox, oy, 0))).xy), p.z - seat))), lm=1.6)

    # ketchup squeezed over it to and fro: a flat ribbon that lies on the egg and thins out at both ends
    line = smooth_path([(-0.047, -0.012, 0), (-0.036, 0.014, 0), (-0.022, -0.014, 0), (-0.006, 0.016, 0), (0.010, -0.013, 0), (0.026, 0.013, 0), (0.040, -0.009, 0)], 9)
    n = len(line) - 1

    def ribbon(s, t):
        i = min(int(round(s * n)), n)
        d = (line[min(i + 1, n)] - line[max(i - 1, 0)]).normalized()
        w = 0.0042 * min(1, 5 * s + 0.15, 5 * (1 - s) + 0.10) * (1 + 0.22 * math.sin(i * 0.9))
        q = line[i] + Vector((-d.y, d.x, 0)) * w * math.cos(math.pi * t)
        return q.x, q.y, egg(q.x, q.y) + 0.0032 * math.sin(math.pi * t) ** 0.7 * min(1, w / 0.003) - 0.0004
    b.add(grid(ribbon, n, 8).facing((0, 0, 1)).at(rz=turn).at(ox, oy, seat), 'sauce', lm=0.8)

    # broccoli: a pale stalk that forks, crowned with heads of tiny buds
    for x, y, s in ((-0.030, 0.183, 1.0), (-0.052, 0.166, 0.82)):
        z = 0.014
        b.add(tube([(x, y - 0.004 * s, z), (x, y, z + 0.010 * s)], [0.0052 * s, 0.0062 * s], 9), 'food', (0.55, 0.66, 0.30), lm=0.4)
        for j in range(7):
            a, q = j * 2.399 + x * 90, math.sqrt(j / 7)
            hx, hy, hz = x + 0.0125 * s * q * math.cos(a), y + 0.0125 * s * q * math.sin(a), z + (0.021 - 0.007 * q * q) * s
            b.add(tube([(x, y, z + 0.008 * s), (hx, hy, hz)], 0.0026 * s, 6), 'food', (0.48, 0.60, 0.26), lm=0.2)
            head = ellipsoid(0.0078 * s, 0.0078 * s, 0.0062 * s, 18, 11)
            bumps = lambda p, j=j: p * (1 + 0.16 * fbm((p.x * 420 + j * 7, p.y * 420, p.z * 420), 2) + 0.07 * math.sin(p.x * 2600) * math.sin(p.y * 2600 + j))
            b.add(head.warp(bumps).at(hx, hy, hz), 'food', lambda p, hz=hz, s=s: tuple(v * (0.70 + 0.45 * min(max((p.z - hz) / (0.006 * s), -0.6), 1)) for v in (0.135, 0.285, 0.075)), lm=0.5)
    # two halves of a small tomato
    for x, y, a in ((-0.006, 0.216, 30), (-0.010, 0.243, 160)):
        b.add(ellipsoid(0.0130, 0.0130, 0.0118, 20, 12).at(rx=24, rz=a).at(x, y, 0.025), 'sauce', lm=0.5)
        b.add(ellipsoid(0.0046, 0.0046, 0.0010, 8, 4).at(rx=24, rz=a).at(x, y, 0.0365), 'stem', lm=0.2)
    # a bowl of soup with croutons and a leaf of parsley
    bowl = [(0, 0.004), (0.022, 0.004), (0.025, 0.0), (0.029, 0.0), (0.031, 0.004)] + _turned([(0.032, 0.008), (0.044, 0.016), (0.054, 0.030), (0.0595, 0.048)], 5) + _turned([(0.0605, 0.0515), (0.0595, 0.0530), (0.0580, 0.0520)], 3) + _turned([(0.0565, 0.046), (0.051, 0.028), (0.038, 0.016), (0.0, 0.012)], 4)
    b.add(lathe(bowl, 72).at(0.055, 0.311, 0.006), c, (0.86, 0.60, 0.42), lm=2.6)
    b.add(disc_uv(lathe([(0.0562, 0.0012), (0.0540, 0), (0, 0.0002)], 72)).at(0.055, 0.311, 0.046), 'food', (0.90, 0.50, 0.17))
    for i in range(5):
        a, r = i * 2.399 + 1, 0.010 + 0.0065 * i
        b.add(pad(0.0085, 0.0085, 0.0070, 0.0016, 3).at(rz=rnd.uniform(0, 90), rx=rnd.uniform(-14, 14)).at(0.055 + r * math.cos(a), 0.311 + r * math.sin(a), 0.0430), 'food', (0.80, 0.52, 0.22), lm=0.4)
    # toast on a plate of its own: the crumb framed by its crust, butter melting into it
    b.add(lathe([(r * 0.78, z * 0.8) for r, z in plate], 40).at(0.136, 0.150, 0), c, (0.93, 0.90, 0.84))
    t = [(-0.030, 0), (0.030, 0), (0.0325, 0.004), (0.0325, 0.036), (0.0385, 0.044), (0.0375, 0.054), (0.028, 0.0605), (0.012, 0.0625), (0, 0.0615), (-0.012, 0.0625), (-0.028, 0.0605), (-0.0375, 0.054), (-0.0385, 0.044), (-0.0325, 0.036), (-0.0325, 0.004)]
    place = lambda c: c.at(rz=24).at(0.136, 0.150, 0.0085)
    b.add(place(extrude(t, 0.0130, 0.0030, 3).at(rx=-90).at(0, -0.031, 0.0130)), 'food', (0.60, 0.29, 0.09))
    k = 0.90
    crumb = [Vector((x * k, (z - 0.031) * k, 0)) for x, z in t]
    m = len(crumb)

    def face(s, q):
        i = int(round(s * m)) % m
        p = crumb[i] * q
        return p.x, p.y, 0.0133 + 0.0007 * fbm((p.x * 260, p.y * 260, 5), 2) * min(1, (1 - q) * 6)
    toasted = lambda p: tuple(x * (1 - w) + y * w for x, y in zip((0.93, 0.68, 0.36), (0.66, 0.34, 0.11)) for w in [min(1, max(0, 0.35 + 1.1 * fbm((p.x * 60, p.y * 60, 3), 3)))])
    b.add(place(grid(face, m, 12).facing((0, 0, 1))), 'food', toasted, lm=1.5)
    b.add(place(pad(0.0165, 0.0165, 0.0065, 0.0022, 4).at(rz=18).at(0.003, 0.002, 0.0128)), 'food', (0.98, 0.86, 0.46), lm=0.8)
    b.add(place(ellipsoid(0.0150, 0.0130, 0.0011, 22, 5).at(0.004, -0.001, 0.0135)), 'food', (0.98, 0.78, 0.34), lm=0.5)
    return b
