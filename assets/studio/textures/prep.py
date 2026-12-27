"""Turns CC0 scans (Poly Haven) and drawn patterns into the app's shared texture library.

    uv run --with numpy --with pillow --with scipy python3 textures/prep.py SCANS_DIR OUT_DIR [name ...]

Each set becomes <name>_d.webp (colour) and <name>_n.webp (normal x, normal y, roughness), and one
entry in textures.json: metres per tile and the mean linear colour, so that a material's "color" is
the colour the surface averages to whatever the scan looked like.
"""
import json
import os
import sys

import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageOps
from scipy import ndimage as ndi

SRC, OUT, *ONLY = sys.argv[1:]
rng = np.random.default_rng(11)


def lin(c):
    c = np.asarray(c, dtype=np.float32)
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)


def srgb(c):
    c = np.clip(c, 0, 1)
    return np.where(c <= 0.0031308, c * 12.92, 1.055 * c ** (1 / 2.4) - 0.055)


def load(asset, m, n, mode='RGB'):
    for ext in ('jpg', 'png'):
        p = f'{SRC}/{asset}/{m}.{ext}'
        if os.path.exists(p):
            im = Image.open(p)
            if im.mode.startswith('I'):
                a = np.asarray(im, dtype=np.float32) / 65535
                return np.asarray(Image.fromarray(a).resize((n, n), Image.LANCZOS))
            return np.asarray(im.convert(mode).resize((n, n), Image.LANCZOS), dtype=np.float32) / 255
    raise FileNotFoundError(f'{asset}/{m}')


def tile_noise(n, freq, seed, octaves=4):
    r = np.random.default_rng(seed)
    out = np.zeros((n, n), np.float32); amp = 1
    for o in range(octaves):
        f = max(1, int(freq * 2 ** o))
        g = r.random((f, f)).astype(np.float32)
        out += amp * ndi.zoom(np.pad(g, ((0, 1), (0, 1)), 'wrap'), n / f, order=1, grid_mode=False)[:n, :n]
        amp *= 0.5
    out = ndi.gaussian_filter(out, n / freq / 2 ** octaves / 2, mode='wrap')
    return (out - out.min()) / (np.ptp(out) + 1e-9)


def normal_of(h, strength):
    """Tangent normal (OpenGL y up) of a height field in texels."""
    gx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) * 0.5 * strength
    gy = (np.roll(h, -1, 0) - np.roll(h, 1, 0)) * 0.5 * strength
    z = np.ones_like(h); k = 1 / np.sqrt(gx * gx + gy * gy + 1)
    return np.stack([-gx * k, gy * k, z * k], -1)


META = {}


def emit(name, col, nrm, rough, size, alpha=None, q=86, qn=88):
    """col linear rgb, nrm -1..1, rough 0..1."""
    rgb = (srgb(col) * 255 + 0.5).astype(np.uint8)
    im = Image.fromarray(rgb)
    if alpha is not None:
        im.putalpha(Image.fromarray((np.clip(alpha, 0, 1) * 255 + 0.5).astype(np.uint8)))
    im.save(f'{OUT}/{name}_d.webp', quality=q, method=6, alpha_quality=92, exact=True)
    if nrm is not None:
        nr = np.stack([nrm[..., 0] * 0.5 + 0.5, nrm[..., 1] * 0.5 + 0.5, rough], -1)
        Image.fromarray((np.clip(nr, 0, 1) * 255 + 0.5).astype(np.uint8)).save(f'{OUT}/{name}_n.webp', quality=qn, method=6)
    w = np.ones(col.shape[:2]) if alpha is None else alpha
    mean = [float((col[..., i] * w).sum() / w.sum()) for i in range(3)]
    META[name] = {'size': size, 'mean': [round(x, 4) for x in mean], 'normal': nrm is not None, 'alpha': alpha is not None}
    print(name, META[name])


def scan(name, asset, size, n=1024, gray=0.0, contrast=1.0, rot=False, rough=(0, 1), flat=0.0, nscale=1.0, tint=None, q=86):
    """gray: pull the colour to its luminance; flat: remove slow brightness drift, so tiles repeat unseen."""
    c = lin(load(asset, 'Diffuse', n)); nm = load(asset, 'nor_gl', n) * 2 - 1; r = load(asset, 'Rough', n, 'L')
    if flat:
        lum = c.mean(-1, keepdims=True)
        slow = ndi.gaussian_filter(lum, (n / 6, n / 6, 0), mode='wrap')
        c = c * (1 + flat * (lum.mean() / slow - 1))
    m = c.mean((0, 1), keepdims=True)
    c = np.clip(m * (np.maximum(c / m, 1e-3)) ** contrast, 0, 1)
    if gray:
        l = c @ np.array([0.2126, 0.7152, 0.0722], np.float32)
        c = c * (1 - gray) + l[..., None] * gray
    if tint is not None:
        c = c * np.asarray(tint, np.float32)
    if rot:   # grain ran along v: turn it to run along u
        c = np.rot90(c, 1).copy(); r = np.rot90(r, 1).copy()
        nm = np.rot90(nm, 1).copy(); nm = np.stack([-nm[..., 1], nm[..., 0], nm[..., 2]], -1)
    nm[..., :2] *= nscale
    r = rough[0] + (rough[1] - rough[0]) * r
    emit(name, c, nm, r, size, q=q)


def planks():
    """Oak boards laid along u: each cut from another part of the veneer, with its own tone, and dark
    eased joints between them. 2.1 m a tile: 14 rows of two boards."""
    n, rows = 2048, 14
    m = 1072
    c0 = lin(load('oak_veneer_01', 'Diffuse', m)); r0 = load('oak_veneer_01', 'Rough', m, 'L')
    lum = c0.mean(-1, keepdims=True)
    c0 = c0 * (1 + 0.7 * (lum.mean() / ndi.gaussian_filter(lum, (m / 6, m / 6, 0), mode='wrap') - 1))
    mean = c0.mean((0, 1), keepdims=True)
    c0 = np.clip(mean * (c0 / mean) ** 1.55, 0, 1)
    # the scan is of narrow veneer: drawn together across the grain it has the pores of a board
    fine = lambda q: q[::2] * 0.5 + q[1::2] * 0.5
    c0 = fine(np.rot90(c0, 1)); r0 = fine(np.rot90(r0, 1))
    edge = np.round(np.linspace(0, n, rows + 1)).astype(int)
    col = np.zeros((n, n, 3), np.float32); rough = np.zeros((n, n), np.float32); h = np.zeros((n, n), np.float32)
    x = np.arange(n)
    for k in range(rows):
        y0, y1 = edge[k], edge[k + 1]
        cut = int(((k * 0.382) % 1) * n)
        for b in range(2):
            a0 = cut + b * n // 2
            xs = (a0 + np.arange(n // 2)) % n
            oy, ox = rng.integers(0, m, 2)
            f = -1 if rng.random() < 0.5 else 1
            src = np.ix_((oy + f * np.arange(y1 - y0)) % (m // 2), (ox + np.arange(n // 2)) % m)
            tone = np.exp(rng.normal(0, 0.17)); warm = rng.normal(0, 0.05)
            tint = np.array([1 + warm, 1, 1 - warm], np.float32) * tone
            yy, xx = np.mgrid[0:y1 - y0, 0:n // 2]
            near = np.minimum(np.minimum(yy, y1 - y0 - 1 - yy) + 0.5, np.minimum(xx, n // 2 - 1 - xx) + 0.5)
            ease = np.clip(near / 5.0, 0, 1) ** 0.6
            gap = np.clip((near - 0.6) / 1.4, 0, 1)
            at = np.ix_(np.arange(y0, y1), xs)
            col[at] = c0[src] * tint * (0.10 + 0.90 * gap)[..., None] * (0.80 + 0.20 * ease)[..., None]
            rough[at] = r0[src]
            h[at] = 3.2 * ease + (c0[src].mean(-1) / mean.mean() - 1) * 0.35
    emit('floor_oak', col, normal_of(h, 0.8), 0.30 + 0.42 * rough, 2.1, q=88)


def wallpaper():
    n = 1024                                                       # one tile = 0.48 m: four stripe pairs
    x = (np.arange(n) + 0.5) / n
    s = 0.5 + 0.5 * np.tanh(np.sin(x * 2 * np.pi * 4) * 9)
    base, stripe = lin([0.955, 0.905, 0.815]), lin([0.900, 0.835, 0.730])
    col = base * (1 - s[:, None]) + stripe * s[:, None]
    col = np.repeat(col[None], n, 0)
    pin = np.exp(-((np.abs(np.sin(x * 2 * np.pi * 4)) / 0.05) ** 2))
    col = col * (1 - 0.07 * pin[None, :, None])
    fibre = ndi.gaussian_filter(rng.random((n, n)), (7, 0.7), mode='wrap') - 0.5
    weave = ndi.gaussian_filter(rng.random((n, n)), (0.7, 5), mode='wrap') - 0.5
    slow = tile_noise(n, 5, 3)
    h = fibre * 2.4 + weave * 1.6
    col = col * (1 + 0.16 * fibre + 0.10 * weave + 0.05 * (slow - 0.5))[..., None]
    emit('wallpaper', col.astype(np.float32), normal_of(h, 1.5), np.full((n, n), 0.86), 0.48)


def herring():
    """Herringbone parquet: planks four widths long, 9 cm wide; the tile is two planks' length of them."""
    n, k = 1024, 4
    cells = 2 * k
    px = n // cells
    wood = lin(load('plywood', 'Diffuse', n))
    wood = wood / wood.mean((0, 1))
    y, x = np.mgrid[0:n, 0:n]
    cx, cy = x // px, y // px
    m = (cx - cy) % cells
    flat = m < k
    start = np.where(flat, (cx - m) % cells, (cy - (cells - 1 - m)) % cells)
    ident = np.where(flat, cy * cells + start, cells * cells + cx * cells + start)
    along = np.where(flat, m * px + x % px, (cells - 1 - m) * px + y % px)
    across = np.where(flat, y % px, x % px)
    r = np.random.default_rng(5)
    num = 2 * cells * cells
    shade, du, dv = r.uniform(0.72, 1.22, num), r.integers(0, n, num), r.integers(0, n, num)
    col = wood[(across + dv[ident]) % n, (along + du[ident]) % n] * shade[ident][..., None]
    col = np.clip(col * lin([0.62, 0.42, 0.24]), 0, 1)
    edge = np.minimum(np.minimum(across, px - 1 - across), np.minimum(along, k * px - 1 - along))
    bevel = np.clip(edge / 4.0, 0, 1)
    col = col * (0.45 + 0.55 * bevel)[..., None]
    rough = 0.45 + 0.3 * (1 - bevel)
    emit('herring', col.astype(np.float32), normal_of(bevel.astype(np.float32) * 2.5, 1.0), rough, 0.72)


def paint():
    """Brushed eggshell paint on wood: faint streaks along u."""
    n = 512
    streak = ndi.gaussian_filter(rng.random((n, n)), (0.9, 26), mode='wrap'); streak = (streak - streak.mean()) / streak.std()
    slow = tile_noise(n, 4, 5) - 0.5
    col = np.ones((n, n, 3)) * 0.72 * (1 + 0.018 * streak + 0.05 * slow)[..., None]
    emit('paint', col, normal_of(streak * 0.35 + slow, 0.5), 0.46 + 0.05 * streak + 0.1 * slow, 0.6)


def ceramic():
    n = 512
    a = tile_noise(n, 6, 8) - 0.5
    sp = ndi.gaussian_filter((rng.random((n, n)) > 0.9985).astype(float), 1.1, mode='wrap'); sp = np.clip(sp * 6, 0, 1)
    col = np.ones((n, n, 3)) * 0.7 * (1 + 0.08 * a)[..., None] * (1 - 0.35 * sp)[..., None]
    emit('ceramic', col, normal_of(a * 3, 0.6), 0.32 + 0.12 * a, 0.2)


def terracotta():
    n = 512
    a, b = tile_noise(n, 5, 9) - 0.5, tile_noise(n, 60, 10, 2) - 0.5
    rings = ndi.gaussian_filter(rng.random((n, n)), (1.5, 60), mode='wrap'); rings = (rings - rings.mean()) / rings.std()
    lime = np.clip((tile_noise(n, 4, 12) - 0.62) * 4, 0, 1)
    col = lin([0.76, 0.40, 0.27]) * (1 + 0.28 * a + 0.16 * b)[..., None]
    col = col * (1 - 0.35 * lime[..., None]) + lin([0.86, 0.74, 0.66]) * 0.35 * lime[..., None]
    emit('terracotta', col, normal_of(b * 2 + rings * 0.5, 0.9), 0.84 + 0.1 * a, 0.35)


def fleck(n):
    """The pale fibres spun into a melange yarn: short, sparse, lying either way."""
    out = np.zeros((n, n), np.float32)
    for ang in (-28, 28):
        g = ndi.gaussian_filter(rng.random((n, n)), (7, 0.9), mode='wrap')
        yy, xx = np.mgrid[0:n, 0:n]
        # sheared by whole texels, so that the pattern still repeats
        g = g[yy, (xx + np.sign(ang) * (yy // 2)) % n]
        g = (g - g.mean()) / g.std()
        out = np.maximum(out, np.clip(g - 1.25, 0, 1.2) / 1.2)
    return out


def knit(name='knit', nx=10, ny=13, size=0.30, hand=0.0):
    """Stocking stitch: columns of V loops built as yarn segments with ply twist.
    hand, 0 to 1: how far it is from even: stitches out of line, each its own shade, pale hairs in the yarn, shallow furrows."""
    n = 1024
    sx, sy = n / nx, n / ny
    yy, xx = np.mgrid[0:n, 0:n].astype(np.float32)
    if hand:
        xx = xx + hand * 0.4 * sx * (tile_noise(n, nx, 21, 2) - 0.5); yy = yy + hand * 0.8 * sy * (tile_noise(n, nx, 22, 2) - 0.5)
        shade = np.random.default_rng(23).random((ny, nx * 2)) ** 2.2
    h = np.zeros((n, n), np.float32); tw = np.zeros((n, n), np.float32); sid = np.zeros((n, n), np.float32)
    for side in (-1, 1):
        for row in (-1, 0, 1):
            cx = (np.floor(xx / sx) + 0.5) * sx
            cy = (np.floor(yy / sy) + 0.5 + row) * sy
            # each leg leans out as it rises, from the stitch's foot to its shoulder
            px, py = (xx - cx) * side / sx, (yy - cy) / sy
            ax, ay, bx, by = 0.09, 0.60, 0.29, -0.52
            dx, dy = bx - ax, by - ay
            t = np.clip(((px - ax) * dx * sx * sx + (py - ay) * dy * sy * sy) / (dx * dx * sx * sx + dy * dy * sy * sy), 0, 1)
            bow = 0.035 * np.sin(np.pi * t)
            ex, ey = (px - (ax + dx * t + bow)) * sx, (py - (ay + dy * t)) * sy
            d = np.hypot(ex, ey) / (0.212 * sx)
            z = np.sqrt(np.clip(1 - d * d, 0, 1)) * (0.75 + 0.5 * np.sin(np.pi * np.clip(t * 0.9 + 0.08, 0, 1)))
            up = z > h
            ply = np.sin((t * 7.5 + ex / (0.212 * sx) * 0.85) * 2 * np.pi * 0.5)
            h = np.where(up, z, h); tw = np.where(up, ply, tw)
            sid = np.where(up, ((np.floor(xx / sx) * 7 + (np.floor(yy / sy) + row) * 13 + side) % 17) / 17, sid)
    fibre = ndi.gaussian_filter(rng.random((n, n)), (2.2, 0.6), mode='wrap'); fibre = (fibre - fibre.mean()) / fibre.std()
    hh = ndi.gaussian_filter(h + 0.10 * tw * (h > 0) + 0.035 * fibre, 0.8, mode='wrap')
    # the furrow between two columns is what the eye reads first
    if hand:
        s = shade[np.floor(yy / sy).astype(int) % ny, np.floor(xx / sx * 2).astype(int) % (nx * 2)]
        # only the crown of a loop catches the light
        s = s * np.exp(-(((xx / sx * 2) % 1 - 0.5) ** 2 / 0.07 + ((yy / sy) % 1 - 0.5) ** 2 / 0.06))
    furrow = np.clip((0.5 - np.abs((xx / sx) % 1 - 0.5)) / 0.13, 0, 1)
    occ = ndi.gaussian_filter(np.clip(h * 1.05, 0, 1) ** 1.3 * (0.35 + 0.65 * (furrow + (1 - furrow) * hand * 0.7)), 1.2, mode='wrap')
    melange = np.clip(1 + 0.24 * fibre + 0.10 * tw + 0.30 * (sid - 0.5), 0.3, 2) + 1.5 * fleck(n)
    if hand:
        melange = melange * (1 - 0.55 * hand + 2.6 * hand * ndi.gaussian_filter(s, 1.5, mode='wrap')) + 0.6 * hand * fleck(n)
    col = np.ones((n, n, 3)) * (0.045 * melange + 0.46 * occ * melange)[..., None]
    emit(name, col.astype(np.float32), normal_of(hh, 15), 0.96 - 0.1 * occ, size)


def quilt():
    """Cotton stitched in squares, four by four: the cloth puckers where the thread draws it in."""
    n, k = 1024, 4
    yy, xx = np.mgrid[0:n, 0:n].astype(np.float32) / n
    u, v = xx * k, yy * k
    du, dv = np.abs(u - np.round(u)), np.abs(v - np.round(v))            # to the nearest seam, in squares
    puff = (np.abs(np.sin(np.pi * u)) * np.abs(np.sin(np.pi * v))) ** 0.45
    h = 0.0022 * puff
    for d, along, seed in ((du, 0, 3), (dv, 1, 4)):
        # wrinkles run away from the seam and die out; each has its own reach
        a = ndi.gaussian_filter(rng.random((n, n)), (5, 34) if along == 0 else (34, 5), mode='wrap')
        a = (a - a.mean()) / a.std()
        r = tile_noise(n, 10, seed, 2); r = (r - r.mean()) / max(r.std(), 1e-6)
        h = h + 0.00075 * a * np.exp(-d / (0.10 + 0.035 * np.clip(r, -1.5, 2)))
    # the thread: short stitches sunk into the seam
    thread = np.zeros((n, n), np.float32)
    for d, t in ((du, v), (dv, u)):
        on = np.clip(1.6 - np.abs(((t * 17) % 1) - 0.5) * 4.4, 0, 1)
        line = np.exp(-(d / 0.010) ** 2)
        thread = np.maximum(thread, on * np.exp(-(d / 0.0075) ** 2))
        h = h - 0.0009 * line + 0.0008 * on * np.exp(-(d / 0.006) ** 2)
    weave = ndi.gaussian_filter(rng.random((n, n)), (0.5, 2.4), mode='wrap') + ndi.gaussian_filter(rng.random((n, n)), (2.4, 0.5), mode='wrap')
    weave = (weave - weave.mean()) / weave.std()
    slub = ndi.gaussian_filter(rng.random((n, n)), (0.7, 14), mode='wrap'); slub = (slub - slub.mean()) / slub.std()
    h = ndi.gaussian_filter(h, 0.8, mode='wrap') + 0.000035 * weave
    seam = np.exp(-np.minimum(du, dv) / 0.035)
    col = 0.62 * (1 - 0.20 * seam) * (1 + 0.055 * weave + 0.035 * slub) * (1 + 0.28 * thread)
    emit('quilt', (np.ones((n, n, 3)) * col[..., None]).astype(np.float32), normal_of(h, 2226), np.clip(0.93 + 0.02 * weave, 0, 1).astype(np.float32), 0.46)


def rib():
    """Knit-one purl-one ribbing: raised columns of stitches with deep furrows between. 10 ribs x 20 rows."""
    n, nx, ny = 1024, 10, 24
    yy, xx = np.mgrid[0:n, 0:n].astype(np.float32) / n
    u, v = (xx * nx) % 1 - 0.5, yy * ny
    side = np.where(u < 0, -1, 1)
    ridge = np.clip(1 - np.abs(u / 0.41) ** 3.2, 0, 1) ** 0.6
    # the V of a stitch: two legs meeting on the crest
    ph = (v + 1.5 * np.abs(u)) % 1 - 0.5
    leg = np.sqrt(np.clip(1 - (ph / 0.5) ** 2, 0, 1))
    ply = np.sin((v * 2.0 + side * u * 3.0) * 2 * np.pi)
    fibre = ndi.gaussian_filter(rng.random((n, n)), (2.4, 0.6), mode='wrap'); fibre = (fibre - fibre.mean()) / fibre.std()
    bar = np.where(np.abs(u) > 0.40, 0.18 + 0.10 * np.cos(v * 2 * np.pi), 0)
    h = ridge * (0.50 + 0.50 * leg) * (1 - 0.22 * np.exp(-(u / 0.05) ** 2)) + bar
    hh = ndi.gaussian_filter(h * 1.5 + 0.05 * ply * ridge + 0.035 * fibre, 0.8, mode='wrap')
    occ = np.clip(h * 1.1, 0, 1) ** 1.1
    melange = np.clip(1 + 0.24 * fibre + 0.08 * ply, 0.3, 2) + 1.2 * fleck(n)
    col = np.ones((n, n, 3)) * (0.07 + 0.42 * occ * melange)[..., None]
    emit('rib', col.astype(np.float32), normal_of(hh, 13), 0.96 - 0.1 * occ, 0.10)


def wicker():
    n, nx, ny = 1024, 12, 24
    yy, xx = np.mgrid[0:n, 0:n].astype(np.float32) / n
    row = np.floor(yy * ny)
    ph = (xx * nx + 0.5 * (row % 2)) * 2 * np.pi
    v = (yy * ny) % 1 - 0.5
    over = np.cos(ph)
    strand = np.sqrt(np.clip(1 - (v / 0.5) ** 2, 0, 1))
    h = strand * (0.62 + 0.38 * over)
    g = ndi.gaussian_filter(rng.random((n, n)), (0.8, 14), mode='wrap'); g = (g - g.mean()) / g.std()
    rowtone = rng.random(ny)[row.astype(int)]
    col = lin([0.80, 0.60, 0.36]) * ((0.22 + 0.95 * np.clip(h, 0, 1)) * (1 + 0.14 * g + 0.25 * (rowtone - 0.5)))[..., None]
    emit('wicker', col.astype(np.float32), normal_of(ndi.gaussian_filter(h + 0.03 * g, 1), 16), 0.7 - 0.12 * h, 0.36)


def cork():
    n = 512
    a = tile_noise(n, 70, 21, 3); b = tile_noise(n, 26, 22, 3)
    g = np.clip((b - 0.62) * 5, 0, 1)
    col = lin([0.80, 0.58, 0.36]) * (0.72 + 0.5 * a)[..., None] * (1 - 0.55 * g)[..., None]
    emit('cork', col.astype(np.float32), normal_of(a * 1.2 - g, 3), np.full((n, n), 0.92), 0.30)


def soil():
    n = 512
    a, b = tile_noise(n, 40, 31, 3), tile_noise(n, 14, 32, 4)
    h = np.maximum(a, b)
    col = lin([0.27, 0.19, 0.14]) * (0.35 + 1.1 * h)[..., None]
    emit('soil', col.astype(np.float32), normal_of(h * 6, 3), np.full((n, n), 0.96), 0.2)


def books():
    """A 4x4 atlas of cloth-bound book covers: each cell is spine (left third) and cover, drawn light so
    that a vertex colour gives the binding its hue."""
    n, c = 1024, 256
    im = Image.new('RGB', (n, n), (226, 226, 226)); mask = Image.new('L', (n, n), 0)
    d, m = ImageDraw.Draw(im), ImageDraw.Draw(mask)
    r = np.random.default_rng(4)
    for k in range(16):
        x, y = k % 4 * c, k // 4 * c
        style = k % 5
        for band in ([(0.10, 0.014), (0.13, 0.006), (0.87, 0.014), (0.84, 0.006)] if style != 3 else [(0.16, 0.05), (0.80, 0.05)]):
            m.rectangle([x, y + band[0] * c, x + c, y + (band[0] + band[1]) * c], fill=255)
        if style in (0, 2):
            d.rectangle([x, y + 0.24 * c, x + c, y + 0.46 * c], fill=(120, 112, 104))
        for ln in range(r.integers(2, 4)):       # a title of small strokes up the spine
            yy0 = y + (0.27 + 0.055 * ln) * c
            xx = x + 0.12 * c
            while xx < x + 0.88 * c:
                w = r.uniform(0.04, 0.12) * c
                m.rectangle([xx, yy0, min(xx + w, x + 0.88 * c), yy0 + 0.022 * c], fill=230); xx += w + 0.03 * c
        if style in (1, 4):
            cx, cy = x + c / 2, y + 0.64 * c
            m.ellipse([cx - 22, cy - 22, cx + 22, cy + 22], outline=255, width=4); m.ellipse([cx - 8, cy - 8, cx + 8, cy + 8], fill=255)
    a = np.asarray(im, np.float32) / 255; g = np.asarray(mask.filter(ImageFilter.GaussianBlur(0.6)), np.float32) / 255
    cloth = ndi.gaussian_filter(rng.random((n, n)), 0.8, mode='wrap'); cloth = (cloth - cloth.mean()) / cloth.std()
    col = lin(a) * (1 + 0.10 * cloth)[..., None]
    emit('books', np.clip(col, 0, 1).astype(np.float32), normal_of(cloth * 0.12 - g * 0.6, 1.2), 0.78 - 0.4 * g, 1.0)
    # where the foil is, the colour is brass whatever the binding: kept in its own small map
    Image.fromarray((g * 255).astype(np.uint8)).save(f'{OUT}/books_foil.webp', quality=80)


def _dilate(col, a, it=24):
    """Bleed colour under the transparent texels, so that mip levels carry no dark fringe."""
    c, w = col * a[..., None], a.copy()
    out, ow = c.copy(), w.copy()
    for k in range(it):
        s = 2 ** (k * 6 / it)
        b = ndi.gaussian_filter(c, (s, s, 0)); bw = ndi.gaussian_filter(w, s)
        out += b * (ow < 1e-3)[..., None] * (bw > 1e-6)[..., None]; ow = np.where(ow < 1e-3, bw, ow)
    return out / np.maximum(ow, 1e-6)[..., None]


def fir():
    """Two sprays of a fir branch seen from above, stem along v, needles drawn one by one."""
    S = 2
    W, H = 512 * S, 1024 * S
    cols, alphas, norms = [], [], []
    for cell in range(2):
        r = np.random.default_rng(70 + cell)
        im, al, nm = Image.new('RGB', (W, H)), Image.new('L', (W, H), 0), Image.new('RGB', (W, H), (128, 128, 255))
        d, da, dn = ImageDraw.Draw(im), ImageDraw.Draw(al), ImageDraw.Draw(nm)
        twigs = [((W / 2, H * 0.995), (W / 2 + r.uniform(-14, 14) * S, H * 0.055), 1.0)]
        for i in range(17):
            t = 0.03 + 0.90 * (i + r.uniform(0.2, 0.8)) / 17
            side = 1 if i % 2 else -1
            y0 = H * (0.995 - 0.94 * t)
            l = W * 0.50 * (np.sin(np.pi * min(1, t * 0.72 + 0.27)) ** 0.75) * r.uniform(0.84, 1.0)
            a = np.radians(r.uniform(36, 48))
            twigs.append(((W / 2, y0), (W / 2 + side * l * np.cos(a), max(H * 0.03, y0 - l * np.sin(a) * 1.25)), 0.72))
            if l > W * 0.30:
                for q in (0.45, 0.68):
                    bx, by = W / 2 + side * l * np.cos(a) * q, y0 - l * np.sin(a) * 1.25 * q
                    for e in (-1, 1):
                        aa = np.arctan2(l * np.sin(a) * 1.25, side * l * np.cos(a)) + e * np.radians(42)
                        ll = l * 0.34 * (1.1 - q * 0.6)
                        twigs.append(((bx, by), (bx + ll * np.cos(aa), by - ll * np.sin(aa)), 0.62))
        needles = []
        for (x0, y0), (x1, y1), k in twigs:
            L = np.hypot(x1 - x0, y1 - y0)
            ta = np.arctan2(-(y1 - y0), x1 - x0)
            n = int(L / (2.05 * S))
            for i in range(n):
                t = (i + r.uniform(0, 1)) / n
                for side in (-1, 1, 0):
                    if side == 0 and r.random() < 0.45:
                        continue
                    spread = np.radians(r.uniform(42, 62) * (1 - 0.55 * t ** 3)) * side + (r.uniform(-0.35, 0.35) if side == 0 else 0)
                    ln = S * r.uniform(23, 33) * (k ** 0.55) * (1 - 0.30 * t ** 2)
                    a = ta + spread
                    bx, by = x0 + (x1 - x0) * t, y0 + (y1 - y0) * t
                    needles.append((0 if side else 1, r.random(), bx, by, bx + ln * np.cos(a), by - ln * np.sin(a), a, t))
        needles.sort(key=lambda q: (q[0], q[1]))
        for (x0, y0), (x1, y1), k in twigs:
            w = int((5.5 if k == 1 else 3.4) * S)
            for t in np.linspace(0, 1, 12)[:-1]:
                p0, p1 = (x0 + (x1 - x0) * t, y0 + (y1 - y0) * t), (x0 + (x1 - x0) * (t + 0.1), y0 + (y1 - y0) * (t + 0.1))
                d.line([p0, p1], fill=(74, 58, 40), width=max(2, int(w * (1 - 0.6 * t))))
                da.line([p0, p1], fill=255, width=max(2, int(w * (1 - 0.6 * t))))
        for top, z, bx, by, ex, ey, a, t in needles:
            g = (0.55 + 0.5 * z) * (1.18 if top else 1.0)
            for j in range(4):                       # each needle lightens towards its tip
                q0, q1 = j / 4, (j + 1) / 4
                c = np.array([46, 92, 44]) * (0.55 + 0.75 * q1) * g + np.array([26, 26, 4]) * q1 * z
                seg = [(bx + (ex - bx) * q0, by + (ey - by) * q0), (bx + (ex - bx) * q1, by + (ey - by) * q1)]
                w = max(2, int(round((2.9 - 0.45 * j) * S * 0.78)))
                d.line(seg, fill=tuple(int(min(255, v)) for v in c), width=w); da.line(seg, fill=255, width=w)
                px, py = -np.sin(a), np.cos(a)
                for e in (-1, 1):
                    o = (e * px * w * 0.25, -e * py * w * 0.25)
                    dn.line([(seg[0][0] + o[0], seg[0][1] + o[1]), (seg[1][0] + o[0], seg[1][1] + o[1])], width=max(1, w // 2 + 1),
                            fill=(int(128 + 88 * e * px), int(128 + 88 * e * py), 200))
        sz = (W // S, H // S)
        cols.append(np.asarray(im.resize(sz, Image.LANCZOS), np.float32) / 255); alphas.append(np.asarray(al.resize(sz, Image.LANCZOS), np.float32) / 255)
        norms.append(np.asarray(nm.resize(sz, Image.LANCZOS), np.float32) / 255 * 2 - 1)
    c, a, n = np.concatenate(cols, 1), np.concatenate(alphas, 1), np.concatenate(norms, 1)
    c = lin(np.clip(c / np.maximum(a, 0.02)[..., None], 0, 1))
    c = _dilate(c, np.clip(a, 0, 1))
    emit('fir', c.astype(np.float32), n * a[..., None], np.full(a.shape, 0.62), 1, alpha=a)


def sprigs():
    """Six ends of branches, three across and two up: a round bunch of cherry blossom with one bloom by itself
    in the corner, lemon leaves, maple in autumn. Stem along v."""
    S, C = 2, 512
    n = C * S
    cols, alphas, norms = [[], []], [[], []], [[], []]
    for row in range(2):
        for kind in range(3):
            r = np.random.default_rng(500 + 10 * row + kind)
            im, al, nm = Image.new('RGB', (n, n)), Image.new('L', (n, n), 0), Image.new('RGB', (n, n), (128, 128, 255))
            d, da, dn = ImageDraw.Draw(im), ImageDraw.Draw(al), ImageDraw.Draw(nm)

            def shape(pts, col, nx=0.0, ny=0.0):
                pts = [tuple(p) for p in pts]
                d.polygon(pts, fill=tuple(int(np.clip(c, 0, 255)) for c in col)); da.polygon(pts, fill=255)
                dn.polygon(pts, fill=(int(128 + 105 * nx), int(128 + 105 * ny), 215))

            def stick(p, q, w, col=(92, 66, 48)):
                for g in (d, da):
                    g.line([p, q], fill=255 if g is da else col, width=max(2, int(w * S)))

            # a bent stem and its side shoots; `ends` are where something grows, with the way it points
            pts = [(n / 2 + (r.uniform(-0.05, 0.05) * n if k else 0), n * (0.995 - 0.80 * k / 4)) for k in range(5)]
            ends = [(pts[4], np.pi / 2)]
            for k in range(4 if kind else 0):
                stick(pts[k], pts[k + 1], 5.5 - k)
            for k in range(1, 4 if kind else 1):
                for e in (-1, 1):
                    a = np.pi / 2 + e * r.uniform(0.7, 1.15); l = n * r.uniform(0.15, 0.27) * (1.15 - 0.12 * k)
                    q = (pts[k][0] + l * np.cos(a), pts[k][1] - l * np.sin(a))
                    stick(pts[k], q, 2.6); ends.append((q, a)); ends.append((((pts[k][0] + q[0]) / 2, (pts[k][1] + q[1]) / 2), a + 0.5 * e))
            if kind == 0:
                # from the outside in, so that the middle of the bunch stands out
                q = [(0.335 * n * np.sqrt((i + 0.5) / 26), i * 2.399 + r.uniform(-0.2, 0.2)) for i in range(26)][::-1]
                bed = [(0.5 * n + l * np.cos(a), 0.5 * n + l * np.sin(a)) for l, a in q] + [(0.095 * n, 0.095 * n)]
                for i, (x, y) in enumerate(bed):
                    alone = i == len(bed) - 1
                    R = n * (0.080 if alone else r.uniform(0.100, 0.122)); a0 = r.uniform(0, 6.28); deep = i / len(bed); sq = 1.0 if alone else r.uniform(0.72, 1.0); ta = r.uniform(0, 3.14)
                    tone = 0.74 + 0.26 * deep + r.uniform(-0.03, 0.03)

                    def put(u, v):
                        # each flower looks its own way: squeezed along a random axis
                        c, s = np.cos(ta), np.sin(ta); p, q = u * c + v * s, (-u * s + v * c) * sq
                        return x + p * c - q * s, y + p * s + q * c
                    for ring, (k0, k1) in enumerate(((1.0, 0.0), (0.72, 0.5), (0.42, 1.0))):
                        for j in range(5):
                            a = a0 + j * 2 * np.pi / 5
                            o = []
                            for t in np.linspace(-1, 1, 15):
                                rad = R * k0 * (np.cos(t * 1.30) ** 0.45) * (1 - 0.16 * np.exp(-(t / 0.16) ** 2))
                                o.append(put(rad * np.cos(a + t * 0.62), rad * np.sin(a + t * 0.62)))
                            base = np.array([253, 214, 226]) * (1 - k1) + np.array([238, 138, 172]) * k1
                            shape([put(0, 0)] + o, base * np.array([tone ** 0.35, tone ** 1.15, tone ** 0.85]) * (0.94 + 0.06 * np.cos(a)), 0.45 * np.cos(a) * (1 if ring == 0 else 0.3), -0.45 * np.sin(a) * (1 if ring == 0 else 0.3))
                    for j in range(11):
                        a = r.uniform(0, 6.28); l = R * r.uniform(0.26, 0.48); p, q = put(l * np.cos(a), l * np.sin(a))
                        d.line([put(0, 0), (p, q)], fill=(226, 120, 146), width=S); d.ellipse([p - 1.6 * S, q - 1.6 * S, p + 1.6 * S, q + 1.6 * S], fill=(240, 200, 96))
            else:
                blades = [((x, y), a + r.uniform(-0.5, 0.5)) for (x, y), a in ends for _ in range(2 if kind == 1 else 1)] + ([(((x + n / 2) / 2, (y + n / 2) / 2), a + r.uniform(-1, 1)) for (x, y), a in ends[::3]])
                r.shuffle(blades)
                for i, ((x, y), a) in enumerate(blades):
                    tone = 0.70 + 0.42 * i / len(blades) + r.uniform(-0.05, 0.05)
                    ax, ay = np.array([np.cos(a), -np.sin(a)]), np.array([np.sin(a), np.cos(a)])
                    o = np.array([x, y])
                    if kind == 1:
                        l, w = n * r.uniform(0.20, 0.27), 0.40
                        o = np.clip(o + ax * l, 0.04 * n, 0.96 * n) - ax * l
                        for s in (-1, 1):
                            for b in range(5):       # bands lighten towards the rib, so that the blade reads as folded
                                k = 1 - b / 5
                                edge = [o + ax * l * t + ay * s * l * w * 0.5 * k * np.sin(np.pi * t ** 0.8) ** 0.8 for t in np.linspace(0, 1, 13)]
                                shape(edge + [o + ax * l, o], np.array([62, 112, 40]) * tone * (0.92 + 0.10 * b / 5 + 0.07 * s) + np.array([10, 14, 0]) * b, s * 0.35 * ay[0], s * 0.35 * ay[1])
                        d.line([tuple(o), tuple(o + ax * l * 0.96)], fill=tuple(int(v * tone) for v in (150, 176, 92)), width=2 * S)
                        for t in np.linspace(0.18, 0.82, 6):
                            for s in (-1, 1):
                                p = o + ax * l * t; q = p + ax * l * 0.13 + ay * s * l * w * 0.40 * np.sin(np.pi * t ** 0.8)
                                d.line([tuple(p), tuple(q)], fill=tuple(int(v * tone) for v in (92, 138, 58)), width=S)
                    else:
                        l = n * r.uniform(0.155, 0.215)
                        o = np.clip(o, 0.20 * n, 0.80 * n)
                        hue = r.random()
                        base = np.array([206, 46, 26]) * (1 - hue) + np.array([238, 128, 30]) * hue
                        stick(tuple(o - ax * l * 0.5), tuple(o), 1.6, (140, 60, 40))
                        lobes = [(-2.25, 0.42), (-1.45, 0.72), (-0.72, 0.92), (0.0, 1.0), (0.72, 0.92), (1.45, 0.72), (2.25, 0.42)]
                        ring = []
                        for j, (t, k) in enumerate(lobes):
                            f = lambda u, v: o + ax * l * u * np.cos(v) + ay * l * u * np.sin(v)
                            ring += [f(0.30 * k + 0.05, t - 0.36), f(0.58 * k, t - 0.17), f(0.62 * k, t - 0.185), f(0.80 * k, t - 0.09), f(k, t), f(0.80 * k, t + 0.09), f(0.62 * k, t + 0.185), f(0.58 * k, t + 0.17)]
                        shape(ring, base * tone, 0.2 * ay[0], 0.2 * ay[1])
                        for j, (t, k) in enumerate(lobes):
                            tip = o + ax * l * k * np.cos(t) + ay * l * k * np.sin(t)
                            side = [o, o + ax * l * 0.60 * k * np.cos(t + 0.18) + ay * l * 0.60 * k * np.sin(t + 0.18), tip]
                            shape(side, base * tone * 1.13, 0.4 * np.sin(t), 0.4 * np.cos(t))
                            d.line([tuple(o), tuple(o + (tip - o) * 0.92)], fill=tuple(int(min(255, v)) for v in base * tone * 1.25 + 24), width=max(2, int(1.4 * S)))
            cols[row].append(np.asarray(im.resize((C, C), Image.LANCZOS), np.float32) / 255); alphas[row].append(np.asarray(al.resize((C, C), Image.LANCZOS), np.float32) / 255)
            norms[row].append(np.asarray(nm.resize((C, C), Image.LANCZOS), np.float32) / 255 * 2 - 1)
    c, a, m = (np.concatenate([np.concatenate(x, 1) for x in q], 0) for q in (cols, alphas, norms))
    c = _dilate(lin(np.clip(c / np.maximum(a, 0.02)[..., None], 0, 1)), np.clip(a, 0, 1))
    emit('sprig', c.astype(np.float32), m * a[..., None], np.full(a.shape, 0.6), 1, alpha=a)


def leaves():
    """Four blades across: a variegated pothos, two broad plain leaves, a dark one. Midrib along v."""
    n = 1024
    out, nrm, rgh = [], [], []
    for cell in range(4):
        w = n // 4
        yy, xx = np.mgrid[0:n, 0:w].astype(np.float32)
        x, y = (xx + 0.5) / w * 2 - 1, 1 - (yy + 0.5) / n
        slant = y - np.abs(x) * (0.20 if cell else 0.26)
        k = 9 if cell else 7
        ph = slant * k
        vein = np.exp(-(((ph % 1) - 0.5) / 0.045) ** 2) * np.clip(1.15 - np.abs(x), 0, 1)
        rib = np.exp(-(x / 0.035) ** 2)
        puffy = np.cos((ph % 1 - 0.5) * 2 * np.pi) * -0.5
        big = np.tile(tile_noise(512, 5, 80 + cell), (2, 1))[:n, :w]; fine = np.tile(tile_noise(512, 40, 90 + cell, 3), (2, 1))[:n, :w]
        base = [np.array([0.085, 0.215, 0.055]), np.array([0.075, 0.200, 0.040]), np.array([0.095, 0.235, 0.045]), np.array([0.04, 0.12, 0.045])][cell]
        light = np.array([0.42, 0.52, 0.17])
        m = np.clip(0.18 * (1 - np.abs(x)) + 0.35 * vein + 0.8 * rib, 0, 1)
        if cell == 0:
            m = np.clip(m + np.clip((big + 0.35 * fine - 0.72) * 5, 0, 0.75), 0, 1)
        else:
            m = np.clip(m + 0.30 * np.exp(-(x / 0.35) ** 2) * (0.5 + 0.5 * big), 0, 1)
        c = base * (0.75 + 0.5 * big + 0.15 * fine)[..., None]
        c = c * (1 - 0.72 * m[..., None]) + light * 0.72 * m[..., None]
        edge = np.clip((np.abs(x) - 0.88) / 0.12, 0, 1)
        c = c * (1 - 0.25 * edge[..., None]) + np.array([0.30, 0.30, 0.08]) * 0.25 * edge[..., None]
        out.append(c); nrm.append(normal_of(ndi.gaussian_filter(puffy * 1.2 - vein * 1.5 - rib * 2.5, 1.2), 2.0)); rgh.append(0.42 + 0.18 * fine)
    emit('leaf', np.concatenate(out, 1).astype(np.float32), np.concatenate(nrm, 1), np.concatenate(rgh, 1), 1)


def prints(name='print'):
    """Pictures of the room in one sheet: the hill portrait, the shelf portrait, a memo, a calendar scene.
    A picture of your own, SCANS_DIR/<name>/hill|garden|snow .png or .jpg, takes the place of the drawn one. A room with
    pictures of its own has a sheet of its own: any name that begins with print_ makes one."""
    n = 1024
    r = np.random.default_rng(6)
    sheet = Image.new('RGB', (n, n), (240, 236, 226))

    def scene(w, h, kind):
        for ext in ('png', 'jpg'):
            if os.path.exists(f'{SRC}/{name}/{kind}.{ext}'):
                return ImageOps.fit(Image.open(f'{SRC}/{name}/{kind}.{ext}').convert('RGB'), (w, h), Image.LANCZOS)
        S = 3
        im = Image.new('RGB', (w * S, h * S)); d = ImageDraw.Draw(im)
        W, H = w * S, h * S
        for y in range(H):
            t = y / H
            a, b = {'hill': ((150, 196, 232), (238, 240, 226)), 'garden': ((186, 214, 224), (244, 232, 210)), 'snow': ((96, 132, 178), (226, 214, 218))}[kind]
            d.line([(0, y), (W, y)], fill=tuple(int(a[i] + (b[i] - a[i]) * min(1, t * 1.5)) for i in range(3)))
        for _ in range(9):
            x, y, s = r.uniform(0, W), r.uniform(0, H * 0.35), r.uniform(0.05, 0.12) * W
            for _ in range(7):
                q = s * r.uniform(0.3, 0.6)
                cx, cy = x + r.uniform(-s, s), y + r.uniform(-s, s) * 0.25
                d.ellipse([cx - q, cy - q * 0.5, cx + q, cy + q * 0.5], fill=(250, 250, 246))
        im = im.filter(ImageFilter.GaussianBlur(W / 130)); d = ImageDraw.Draw(im)
        ground = {'hill': ((112, 168, 62), (78, 134, 48)), 'garden': ((120, 160, 78), (88, 128, 62)), 'snow': ((236, 240, 246), (200, 212, 230))}[kind]
        for k in range(2):
            pts = [(x, H * (0.62 + 0.10 * k) - H * 0.07 * np.sin(x / W * 3.1 + 0.6 + 2.2 * k)) for x in range(0, W + 8, 8)]
            d.polygon(pts + [(W, H), (0, H)], fill=ground[k])
        for _ in range(900 if kind != 'snow' else 0):
            x, y = r.uniform(0, W), r.uniform(H * 0.66, H)
            l = r.uniform(4, 12) * W / 500
            c = ground[int(r.integers(2))]; g = r.uniform(0.75, 1.25)
            d.line([(x, y), (x + r.uniform(-3, 3), y - l)], fill=tuple(int(min(255, v * g)) for v in c), width=max(1, W // 400))
        if kind == 'garden':
            for _ in range(70):
                x, y, q = r.uniform(0, W), r.uniform(H * 0.7, H), W * r.uniform(0.008, 0.016)
                d.ellipse([x - q, y - q, x + q, y + q], fill=[(236, 120, 130), (246, 206, 96), (250, 246, 240), (150, 130, 206)][int(r.integers(4))])
        if kind == 'snow':
            for _ in range(16):
                x, y, s = r.uniform(0, W), r.uniform(H * 0.58, H * 0.72), W * r.uniform(0.05, 0.10)
                for j in range(4):
                    d.polygon([(x - s * (0.5 - 0.1 * j), y - s * 0.5 * j), (x + s * (0.5 - 0.1 * j), y - s * 0.5 * j), (x, y - s * (0.5 * j + 0.9))], fill=(58 + 8 * j, 92 + 8 * j, 92 + 6 * j))
        else:
            # a round furry friend on the grass: many short strokes over soft bodies
            col = (240, 230, 210) if kind == 'hill' else (238, 196, 194)
            cx, cy, s = W * 0.5, H * 0.50, H * 0.20
            body = [(cx, cy + s * 1.35, s * 0.86, s * 1.0), (cx, cy, s, s * 0.95)] + [(cx + e * s * 0.95, cy + s * 1.2, s * 0.28, s * 0.62) for e in (-1, 1)]
            for x, y, a, b in body:
                d.ellipse([x - a, y - b, x + a, y + b], fill=col)
                for _ in range(900):
                    q, m = r.uniform(0, 6.283), r.uniform(0, 1) ** 0.5
                    px, py = x + a * m * np.cos(q), y + b * m * np.sin(q)
                    g = r.uniform(0.82, 1.14) * (1.06 - 0.25 * (py - y) / b * 0.5)
                    l = s * 0.10
                    d.line([(px, py), (px + l * np.cos(q) * 0.7, py + l * (np.sin(q) * 0.7 + 0.35))], fill=tuple(int(min(255, v * g)) for v in col), width=max(1, W // 350))
            d.ellipse([cx - s * 0.70, cy - s * 0.42, cx + s * 0.70, cy + s * 0.62], fill=(247, 226, 196))
            for e in (-1, 1):
                d.ellipse([cx + e * s * 0.34 - s * 0.075, cy - s * 0.10, cx + e * s * 0.34 + s * 0.075, cy + s * 0.05], fill=(24, 22, 26))
                d.ellipse([cx + e * s * 0.50 - s * 0.13, cy + s * 0.13, cx + e * s * 0.50 + s * 0.13, cy + s * 0.29], fill=(240, 176, 156))
            d.arc([cx - s * 0.16, cy + s * 0.06, cx + s * 0.16, cy + s * 0.28], 20, 160, fill=(40, 30, 30), width=max(2, W // 180))
        return im.resize((w, h), Image.LANCZOS)
    sheet.paste(scene(512, 410, 'hill'), (0, 102))
    sheet.paste(scene(512, 512, 'garden'), (0, 512))
    sheet.paste(scene(256, 154, 'snow'), (512, 358))
    memo = Image.new('RGB', (256, 256), (248, 243, 224)); d = ImageDraw.Draw(memo)
    for i in range(8):
        d.line([(16, 34 + i * 27), (240, 34 + i * 27)], fill=(196, 206, 214), width=1)
        x = 20
        while x < r.uniform(120, 235):
            w = r.uniform(5, 16)
            pts = [(x + q * w / 5, 28 + i * 27 + r.uniform(-7, 2)) for q in range(6)]
            d.line(pts, fill=(62, 74, 110), width=2); x += w + 5
    sheet.paste(memo, (512, 0))
    a = lin(np.asarray(sheet, np.float32) / 255)
    canvas = ndi.gaussian_filter(rng.random((n, n)), 0.8, mode='wrap'); canvas = (canvas - canvas.mean()) / canvas.std()
    emit(name, np.clip(a * (1 + 0.03 * canvas)[..., None], 0, 1).astype(np.float32), normal_of(canvas * 0.10, 1.0), np.full((n, n), 0.72), 1)


def marble():
    """White stone with grey veins that run aslant, branch and fade; one polished slab without joints."""
    n = 1024
    yy, xx = np.mgrid[0:n, 0:n]

    def cloud(seed, *widths):
        """Noise that joins at the edges, as wide as `widths` (down, across) says, each finer one half as strong."""
        out = np.zeros((n, n), np.float32)
        for i, w in enumerate(widths):
            f = ndi.gaussian_filter(np.random.default_rng(seed + i).standard_normal((n, n)).astype(np.float32), w, mode='wrap')
            out += f / f.std() * 0.5 ** i
        return out / out.std()

    def veins(seed, wide, thin, bend):
        f = cloud(seed, wide, (wide[0] / 2.6, wide[1] / 2.6), (wide[0] / 7, wide[1] / 7))
        f = f[(yy + xx) % n, xx]
        f = ndi.map_coordinates(f, [(yy + cloud(seed + 20, 34, 12, 5) * bend) % n, (xx + cloud(seed + 30, 34, 12, 5) * bend) % n], order=1, mode='grid-wrap')
        gy, gx = np.gradient(f)
        # as wide everywhere, whatever the slope of the field
        return np.exp(-(np.abs(f) / (np.hypot(gx, gy) + 2e-3) / thin) ** 1.1)
    strong = np.clip(0.42 + 0.42 * cloud(91, 80, 40), 0, 1)
    v = np.clip(veins(41, (46, 210), 3.4, 9) * strong + 0.50 * veins(141, (26, 120), 1.7, 7) * np.clip(strong[::-1], 0, 1), 0, 1)
    haze = np.clip(ndi.gaussian_filter(v, 15, mode='wrap') * 1.8, 0, 1)
    tone = cloud(191, 70, 30, 12)
    l = 0.80 * (1 + 0.018 * tone) * (1 - 0.50 * v) * (1 - 0.34 * haze)
    col = np.clip(np.stack([l, l, l * (1 + 0.03 * haze)], -1), 0, 1).astype(np.float32)
    emit('marble', col, normal_of(tone * 0.03, 1.0), np.full((n, n), 0.30, np.float32), 2.4, q=90)


def tile():
    """Square glazed tiles of 20 cm with a narrow joint, each a little out of true."""
    n, k = 1024, 4
    c = n // k
    yy, xx = np.mgrid[0:n, 0:n]
    near = np.minimum(np.minimum(yy % c, c - 1 - yy % c), np.minimum(xx % c, c - 1 - xx % c)) + 0.5
    body = np.clip((near - 3.5) / 1.5, 0, 1)
    tone = np.repeat(np.repeat(rng.normal(1, 0.018, (k, k)), c, 0), c, 1)
    tilt = [np.repeat(np.repeat(rng.normal(0, 0.010, (k, k)), c, 0), c, 1) for _ in 'xy']
    l = (0.78 * tone * body + 0.42 * (1 - body)) * (1 + 0.03 * (tile_noise(n, 6, 51, 4) - 0.5))
    nm = normal_of(5.0 * np.clip((near - 3) / 7, 0, 1) ** 0.5 + 1.2 * tile_noise(n, 10, 52, 2), 0.9)
    nm[..., 0] += tilt[0] * body; nm[..., 1] += tilt[1] * body
    emit('tile', np.repeat(l[..., None], 3, -1).astype(np.float32), nm, (0.22 * body + 0.85 * (1 - body)).astype(np.float32), 0.8, q=90)


def weave(name, marks):
    """Cloth of thick hand-spun yarn, 64 threads to 20 cm; `marks` are resist-dyed figures along the threads."""
    n, k = 1024, 64
    c = n // k
    yy, xx = np.mgrid[0:n, 0:n]
    r = np.random.default_rng(77)

    def threads(across, along):
        i = across // c
        slub = ndi.gaussian_filter(r.standard_normal((k, n)).astype(np.float32), (0, 34), mode='wrap')
        slub = np.clip(slub / slub.std(), -2.2, 2.2)[i, along]
        tone = r.normal(1, 0.10, k)[i] * (1 + 0.07 * slub)
        w = 0.80 + 0.10 * slub
        d = np.abs((across % c + 0.5) / c - 0.5) * 2 / w
        return np.sqrt(np.clip(1 - d * d, 0, 1)), tone
    up, tu = threads(xx, yy)
    over, to = threads(yy, xx)
    check = (xx // c + yy // c) % 2
    a = up * (0.62 + 0.38 * np.cos(np.pi * ((yy % c + 0.5) / c - 0.5)) * np.where(check == 0, 1, -1))
    b = over * (0.62 + 0.38 * np.cos(np.pi * ((xx % c + 0.5) / c - 0.5)) * np.where(check == 1, 1, -1))
    top = a > b
    h = np.maximum(a, b)
    ply = 0.05 * np.sin((np.where(top, yy + xx, xx - yy)) * 2 * np.pi / 8)
    l = (0.34 + 0.66 * h ** 0.8) * np.where(top, tu, to) + ply * h
    if marks:
        m = np.zeros((k, k), np.float32)
        for cx, cy, arm in ((16, 16, 9), (48, 48, 9), (48, 16, 3), (16, 48, 3)):
            m[cy - 1:cy + 2, cx - arm:cx + arm + 1] = 1
            m[cy - arm:cy + arm + 1, cx - 1:cx + 2] = 1
        # each thread was dyed before it was woven, so that the figure's ends do not line up
        slip = r.integers(-7, 8, k), r.integers(-7, 8, k)
        ink = np.where(top, m[((yy + slip[0][xx // c]) % n) // c, xx // c], m[yy // c, ((xx + slip[1][yy // c]) % n) // c])
        l = l * (0.20 + 0.80 * ndi.gaussian_filter(ink, 1.6, mode='wrap'))
    fuzz = r.normal(0, 0.035, (n, n))
    l = np.clip(l * 0.80 * (1 + fuzz), 0, 1)
    emit(name, np.repeat(l[..., None], 3, -1).astype(np.float32), normal_of(ndi.gaussian_filter(h, 0.8, mode='wrap') * 5.5 + ply * 3, 0.9), np.full((n, n), 0.95, np.float32), 0.2, q=88)


SETS = {
    'tsumugi': lambda: weave('tsumugi', False), 'kasuri': lambda: weave('kasuri', True),
    'fir': fir, 'leaf': leaves, 'sprig': sprigs, 'print': prints,
    'floor_oak': planks,
    'oak': lambda: scan('oak', 'plywood', 0.9, 1024, flat=0.7, contrast=1.05, rough=(0.2, 0.75)),
    'cherry': lambda: scan('cherry', 'cherry_veneer', 0.9, 1024, contrast=1.35, rough=(0.15, 0.7)),
    'veneer': lambda: scan('veneer', 'oak_veneer_01', 1.1, 1024, rot=True, flat=0.6, contrast=0.9, rough=(0.2, 0.75)),
    'linen': lambda: scan('linen', 'rough_linen', 0.32, 1024, gray=1, contrast=1.1),
    'jersey': lambda: scan('jersey', 'cotton_jersey', 0.22, 512, gray=1, contrast=1.1),
    'velvet': lambda: scan('velvet', 'velour_velvet', 0.6, 1024, gray=1, contrast=1.5),
    'boucle': lambda: scan('boucle', 'curly_teddy_natural', 0.5, 1024, gray=1),
    'chairwool': lambda: scan('chairwool', 'knitted_fleece', 0.25, 512, gray=1, contrast=1.2),
    'terry': lambda: scan('terry', 'terry_cloth', 0.3, 512, gray=1, contrast=1.2),
    'rock': lambda: scan('rock', 'rock_face_03', 1.8, 1024, flat=0.5),
    'moss': lambda: scan('moss', 'aerial_grass_rock', 1.2, 1024, flat=0.6),
    'snow': lambda: scan('snow', 'snow_02', 0.9, 1024, gray=1, flat=1.0, contrast=0.35),
    'bark': lambda: scan('bark', 'pine_bark', 0.6, 512),
    'hessian': lambda: scan('hessian', 'hessian_230', 0.2, 512),
    'leather': lambda: scan('leather', 'brown_leather', 0.5, 1024, gray=1, contrast=1.25, rough=(0.25, 0.7)),
    'herring': herring, 'marble': marble, 'tile': tile,
    'concrete': lambda: scan('concrete', 'concrete_wall_008', 2.7, 1024, gray=0.85, flat=0.6, rough=(0.35, 0.9)),
    'tatami': lambda: scan('tatami', 'tatami_mat', 1.8, 1024, flat=0.6, contrast=1.15, rough=(0.45, 0.95), q=90),
    'wallpaper': wallpaper, 'paint': paint, 'ceramic': ceramic, 'terracotta': terracotta, 'knit': knit, 'handknit': lambda: knit('handknit', 16, 21, 0.152, 1.0), 'rib': rib, 'quilt': quilt,
    'wicker': wicker, 'cork': cork, 'soil': soil, 'books': books,
}

def run(k):
    global rng
    rng = np.random.default_rng(sum(map(ord, k)))
    prints(k) if k.startswith('print_') else SETS[k]()
    return META


if __name__ == '__main__':
    from concurrent.futures import ProcessPoolExecutor
    os.makedirs(OUT, exist_ok=True)
    p = f'{OUT}/textures.json'
    META.update(json.load(open(p, encoding='utf-8')) if os.path.exists(p) else {})
    with ProcessPoolExecutor(8) as ex:
        for part in ex.map(run, ONLY or list(SETS)):
            META.update(part)
    json.dump(META, open(p, 'w', encoding='utf-8'), indent=1, sort_keys=True)
    sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', '..', 'scripts'))
    from half_textures import make
    make(OUT)
