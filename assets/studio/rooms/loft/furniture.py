"""Furniture. Every builder models in its own frame (front towards -y) and is placed by its node."""
import math
import random

import numpy as np
from mathutils import Matrix, Vector

from kit import cloth
from kit.geo import (Builder, Chunk, box, cushion, disc_uv, ellipsoid, extrude, fbm, grid, image_quad, lathe, pad, quad,
                     round_profile, seam, smooth_path, tube)
from .shell import DOOR, HY

DOOR_X = DOOR['x']


def _turned(points, n=6):
    """A smooth turned profile through (r, z) points."""
    return [(max(0.0, p.x), p.y) for p in smooth_path([(r, z, 0) for r, z in points], n)]


# ---- bed ----------------------------------------------------------------------------------------

BED = dict(x=-2.00, y=1.32, w=1.30, l=2.06, yaw=90)     # head towards -x, the open side to the front


def bed_sheet(name, visible, lying=None):
    """The mattress, the pillow and the rail on the open side. One for the made bed, one for the night, its pillow
    pressed in by the one who lies there: lying(x, y) is the height of the back over the bed's frame, inf beside it."""
    b = Builder(name, (BED['x'], BED['y'], 0), BED['yaw'], lm=1.0, default_visible=visible)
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
    b = Builder('Bed', (BED['x'], BED['y'], 0), BED['yaw'], lm=1.0)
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
    b = Builder('Floor_Lamp', (-0.83, -1.72, 0), lm=1.0)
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


# ---- armchair -----------------------------------------------------------------------------------

def armchair():
    b = Builder('Armchair', (0.82, -0.45, 0), lm=1.1)
    g = 'cognac'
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
    b.add(c.xf(mm).as_sheet(), 'linen_mustard')
    b.add(seam(0.36, 0.36, 0.010, 0.0065, 0.14, 28).xf(mm), 'linen_mustard')
    return b


# ---- table, rug, pouf ---------------------------------------------------------------------------

def table():
    b = Builder('Table', (0.82, -1.50, 0), lm=1.3)
    w = 'wood_table'
    r, h = 0.47, 0.56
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
    """A woven rug in bands, under the table."""
    b = Builder('Rug', (0.82, -1.30, 0), lm=0.9)
    w, d = 1.80, 1.24
    ochre, cream, ink = (0.62, 0.32, 0.07), (0.78, 0.68, 0.52), (0.07, 0.10, 0.14)
    edges = [-0.90, -0.84, -0.72, -0.66, -0.42, 0.42, 0.66, 0.72, 0.84, 0.90]
    for x0, x1, colour in zip(edges, edges[1:], (cream, ink, cream, ochre, cream, ochre, cream, ink, cream)):
        def top(u, v, x0=x0, x1=x1):
            x, y = x0 + (x1 - x0) * u, (v - 0.5) * d
            edge = min(w / 2 - abs(x), d / 2 - abs(y))
            return x, y, 0.002 + 0.010 * min(edge / 0.04, 1) + 0.002 * fbm((x * 9, y * 9, 3), 2)
        b.add(grid(top, max(int((x1 - x0) * 24), 2), 30, (x1 - x0, d)).facing((0, 0, 1)), 'rug', colour)
    return b


def pouf():
    b = Builder('Pouf', (-0.08, -1.50, 0), lm=1.0)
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
    b = Builder('Desk', (2.82, 1.20, 0), -90, lm=1.1)
    w, d, h = 1.60, 0.74, 0.74                      # x runs along the wall, the sitter is at -y
    p = 'walnut'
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
    b = Builder('Desk_Things', (2.82, 1.20, 0.74), -90, lm=1.0)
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
    b = Builder('Monitor_Screen', (2.82, 1.20, 0.74), -90, lm=0.0)
    m = Matrix.Translation((-0.02, 0.215, 0.135)) @ Matrix.Rotation(math.radians(-4), 4, 'X')
    b.add(image_quad(0.755, 0.425, (0, 0, 1, 1)).at(0, -0.0145, 0.2325).xf(m), 'screen')
    return b


def office_chair_base():
    b = Builder('Office_Chair_Base', (2.04, 1.27, 0), 90, lm=1.0)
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
    b = Builder('Office_Chair', (2.04, 1.27, 0), -11.15, lm=1.0)   # left turned to where one gets off
    k, c = 'plastic_dark', 'cognac'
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
    b = Builder('Wall_Clock', (DOOR_X, HY, 2.24), lm=1.0)
    r = 0.165
    ring = lathe([(r - 0.012, 0.012), (r - 0.010, 0.030), (r - 0.004, 0.040), (r + 0.010, 0.040), (r + 0.018, 0.030), (r + 0.020, 0.010), (r + 0.018, 0.0), (0, 0.0)][::-1], 64).at(rx=90)
    b.add(ring, 'wood_table')
    return b


def clock_face():
    b = Builder('Clock_Face', (DOOR_X, HY - 0.014, 2.24), lm=0.6)
    r = 0.155
    b.add(disc_uv(lathe([(r, 0), (0, 0.0001)], 48)).uvmap(lambda t: (0.5 + t[0] / (2 * r), 0.5 + t[1] / (2 * r))).at(rx=90), 'clock_face')
    return b


def painting():
    b = Builder('Wall_Painting', (-1.85, HY - 0.014, 1.55), lm=1.0)
    b.items += [(c.at(rx=-1.5), m, k, f, lm) for c, m, k, f, lm in _frame(0.50, 0.40, 0.030, 0.024, 'wood_table', (0, 0.5, 0.5, 0.9))]
    return b


CALENDAR = (2.72, HY - 0.008, 1.50)


def calendar():
    b = Builder('Calendar', CALENDAR, lm=1.0)
    b.add(box(0.235, 0.006, 0.36, 0.001).at(0, 0, 0.0), 'paper', (0.97, 0.96, 0.93))
    b.add(image_quad(0.225, 0.13, (0.5, 0.5, 0.75, 0.65)).at(0, -0.0036, 0.285), 'print')
    b.add(box(0.235, 0.012, 0.014, 0.003).at(0, -0.001, 0.355), 'steel')
    b.add(ellipsoid(0.008, 0.010, 0.008, 12, 8).at(0, -0.006, 0.386), 'brass')
    b.add(tube([(-0.05, -0.002, 0.366), (0, -0.004, 0.386), (0.05, -0.002, 0.366)], 0.0012, 5), 'steel')
    return b


def calendar_page():
    b = Builder('Calendar_Page', CALENDAR, lm=0.7)
    b.add(image_quad(0.225, 0.205, (0, 0, 1, 1)).at(0, -0.0038, 0.112), 'calendar_page')
    return b


def corkboard():
    b = Builder('Corkboard', (1.85, HY - 0.014, 1.62), lm=1.0)
    w, h = 0.98, 0.56
    b.add(quad((-w / 2, -0.004, -h / 2), (w / 2, -0.004, -h / 2), (w / 2, -0.004, h / 2), (-w / 2, -0.004, h / 2)), 'cork')
    for z in (-h / 2, h / 2):
        b.add(box(w + 0.05, 0.026, 0.030, 0.006).at(0, 0, z - 0.015), 'wood_table')
    for s in (-1, 1):
        b.add(box(0.030, 0.026, h - 0.03, 0.006).at(s * (w / 2 + 0.010), 0, -h / 2 + 0.015), 'wood_table')
    return b


# ---- the meal -----------------------------------------------------------------------------------

def meal():
    b = Builder('Prop_Meal', (0.82, -1.50, 0.56), lm=1.0, default_visible=False)
    rnd = random.Random(9)
    b.add(pad(0.40, 0.27, 0.006, 0.0025, 3).at(-0.10, 0.225, 0), 'linen_mustard')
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
