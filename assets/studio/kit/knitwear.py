"""A knitted cardigan laid over a figure: body, sleeves, and the ribbed bands on every edge."""
import math

import numpy as np

from kit import sdf
from kit.figure import Piece, mesh_normals, noise3, oriented, quad_grid, smooth, unit

# a band's section, from where it meets the cloth, over its face, round the free edge, back inside: (across, height)
SECTION = [(1.02, -0.002), (0.985, 0.0030), (0.93, 0.0058), (0.70, 0.0068), (0.45, 0.0068), (0.20, 0.0062), (0.06, 0.0042), (0.0, 0.0), (0.05, -0.0045), (0.30, -0.0065), (0.75, -0.0075)]


class Cardigan:
    """spec['cardigan'] may also give: neck, the heights between which the cloth closes in on the body, and tuck, by what share of its
    offset; shoulder, how softly the shoulder runs into the body; inset, how far inside the root of the arm the body's cloth lies, where the sleeve covers it; rib, how thick the front band and the cuffs are; crook, how deep the elbow creases;
    under, lumps of the figure that the cloth lies over (the shoulders of jolly.py); over, how far up under the neck band the skin ends, for a band that lies too close to hold the pile; meet, how far from the edges the pile has its full length again."""
    def __init__(self, fig):
        self.fig, self.c = fig, fig.s['cardigan']
        self.meet = self.c.get('meet', 0.062)
        arm = fig.arm
        mir = [(-x, y, z, r) for x, y, z, r in arm]
        self.sh = [arm[:5], mir[:5]]
        self.arms = [arm, mir]
        e = np.array(self.c['edge'], float)
        t = np.concatenate([[0], np.cumsum(np.hypot(np.diff(np.radians(e[:, 0])) * 0.36, np.diff(e[:, 1])))])
        q = np.linspace(0, t[-1], 400)
        self.edge_t = q
        self.edge = np.stack([np.radians(sdf.pchip(t, e[:, 0], q)), sdf.pchip(t, e[:, 1], q)], 1)      # (angle, y) by length

    def cloth(self, p):
        """The body under the garment, shoulders drawn in; the cloth lies at `offset` from it."""
        f = self.fig.torso(p)
        for s in self.sh:
            f = sdf.smin(f, sdf.chain(p, s) + self.c.get('inset', 0.0), self.c.get('shoulder', 0.085))
        for u in self.c.get('under', ()):
            f = sdf.smin(f, sdf.chain(p, u['chain']), u['blend'])
        # slack: it hangs in shallow folds and stands off a little towards the hem
        low = smooth(0.05, -0.45, p[:, 1])
        a = np.arctan2(p[:, 0], p[:, 2])
        fold = 0.0045 * np.sin(a * 11 + 2.2 * noise3(p, 0.22, 11)) * low + 0.005 * noise3(p, 0.13, 12)
        # it closes in on the neck, where the pile swells over its edge
        neck = smooth(*self.c.get('neck', (0.02, 0.19)), p[:, 1])
        off = self.c['offset'] * (1 - self.c.get('tuck', 0.48) * neck)
        return f - off - fold * (1 - neck) - 0.006 * low

    def at(self, ang, y):
        d = np.stack([np.sin(ang), np.zeros_like(ang), np.cos(ang)], 1)
        o = np.stack([np.zeros_like(y), y, np.zeros_like(y)], 1)
        r = sdf.cast(self.cloth, o, d, far=0.62, n=70)
        return o + d * r[:, None]

    def edge_at(self, q):
        return np.stack([np.interp(q, self.edge_t, self.edge[:, i]) for i in (0, 1)], 1)

    def body(self):
        nu, nv = 44, 40
        split = np.interp(-0.16, self.edge[:, 1], self.edge_t)
        end = self.edge_t[-1]
        c = np.linspace(0, 1, nu + 1); t = np.linspace(0, 1, nv + 1)
        C, T = np.meshgrid(c, t)
        a0 = self.edge[0, 0]
        foot = np.stack([a0 + (np.pi - a0) * C, np.full_like(C, self.c['hem'])], -1)
        top = self.edge_at((split + (end - split) * C ** 0.9).ravel()).reshape(*C.shape, 2)
        P = foot + (top - foot) * T[..., None]
        first = self.edge_at((split * T[:, 0])) - P[:, 0]
        P = P + first[:, None] * ((1 - C) ** 5)[..., None]
        half = P.reshape(-1, 2)
        ang = np.concatenate([half[:, 0], -half[:, 0]]); y = np.concatenate([half[:, 1]] * 2)
        v = self.at(ang, y)
        f = quad_grid(nu, nv) + [[i + len(half) for i in q] for q in quad_grid(nu, nv, True)]
        n = sdf.normals(self.cloth, v)
        uv = np.stack([ang * 0.375, y], 1)
        return Piece('Cardigan', 'cardigan', v, oriented(v, f, n), n, uv, self.hold(v))

    def hold(self, v):
        """The body of the garment stays with the body, but its shoulder goes some way with the sleeve set into it."""
        out = self.fig.weights(v)
        for k, a in enumerate(self.arms):
            s = self.fig.along(v, k)
            w = 0.5 * smooth(0.075, 0.02, sdf.chain(v, a[:4])) * smooth(-0.12, 0.12, s) * smooth(0.52, 0.22, s)
            on = w > out[:, 2]
            out[on, 0], out[on, 2] = 1 + k, w[on]
        return out

    def covers(self, v, part):
        """Which points of the skin the garment's cut lies over, whatever way the skin faces there."""
        turn = np.abs(np.arctan2(v[:, 0], v[:, 2]))
        up = self.edge[np.argmin(self.edge[:, 0]):]                                 # the edge from the front round to the nape
        out = (turn > up[0, 0]) & (v[:, 1] > self.c['hem']) & (v[:, 1] < np.interp(turn, up[:, 0], up[:, 1]) + self.c.get('over', 0.0))
        for k in range(2):
            out = np.where(part == 1 + k, self.fig.along(v, k) < self.c['arm_end'] - 0.03, out)
        return out

    # ---- sleeves
    def spine(self, k):
        a = np.array(self.arms[k], float)
        t = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(a[:, :3], axis=0), axis=1))])
        q = np.linspace(0, t[-1], 200)
        p = np.stack([sdf.pchip(t, a[:, i], q) for i in range(3)], 1)
        return q, p

    def sleeve_at(self, k, phi, s, extra=0.0):
        """Points of sleeve k at angle phi round the arm and share s of its length."""
        q, p = self.spine(k)
        L = q[-1]
        o = np.stack([np.interp(s * L, q, p[:, i]) for i in range(3)], 1)
        o2 = np.stack([np.interp(np.clip(s * L + 0.02, 0, L), q, p[:, i]) - np.interp(np.clip(s * L - 0.02, 0, L), q, p[:, i]) for i in range(3)], 1)
        T = unit(o2)
        U = unit(np.cross(T, np.tile([0.0, 0, 1], (len(s), 1)))); W = np.cross(T, U)
        d = U * np.cos(phi)[:, None] + W * np.sin(phi)[:, None]
        r = sdf.cast(lambda x: sdf.chain(x, self.arms[k]), o, d, far=0.30, n=50)
        P = o + d * r[:, None]
        # cloth gathers at the crook and rides up above the cuff
        crook = np.exp(-((s - 0.50) / 0.17) ** 2)
        ring = self.c.get('crook', 0.0050) * crook * np.sin(s * 46 + 2.4 * np.sin(phi * 2 + k) + 1.5 * noise3(P, 0.12, 21 + k))
        puff = 0.010 * np.exp(-((s - self.c['arm_end'] + 0.17) / 0.09) ** 2) + 0.004 * noise3(P, 0.11, 23 + k)
        shut = 1 - 0.42 * smooth(self.c['arm_end'] - 0.10, self.c['arm_end'], s)      # the cuff closes on the paw
        off = self.c['sleeve'] * (0.55 + 0.45 * smooth(0.0, 0.35, s)) * shut + ring + puff + extra
        return P + d * off[:, None]

    def sleeve(self, k):
        nu, nv = 40, 36
        ph, s = np.meshgrid(np.linspace(0, 2 * np.pi, nu + 1), np.linspace(0.0, self.c['arm_end'], nv + 1))
        v = self.sleeve_at(k, ph.ravel(), s.ravel())
        f = quad_grid(nu, nv)
        n = mesh_normals(v, f)
        o = self.sleeve_at(k, ph.ravel(), s.ravel(), 0.01) - v
        n = np.where((n * o).sum(1, keepdims=True) < 0, -n, n)
        g = n.reshape(nv + 1, nu + 1, 3); m = unit(g[:, 0] + g[:, -1]); g[:, 0] = m; g[:, -1] = m
        L = self.spine(k)[0][-1]
        uv = np.stack([ph.ravel() * 0.108, -s.ravel() * L], 1)
        return Piece(f'Sleeve_{"LR"[k]}', 'cardigan', v, oriented(v, f, n), n, uv, self.fig.weights(v, k))

    # ---- bands
    def strip(self, name, at, nu, width, closed, weights, section=SECTION):
        """at(u, across in metres, height) gives points for u in 0..1 along the band."""
        nv = len(section) - 1
        u, j = np.meshgrid(np.linspace(0, 1, nu + 1), np.arange(nv + 1))
        S = np.array(section)
        v = at(u.ravel(), S[j.ravel(), 0] * width, S[j.ravel(), 1])
        f = quad_grid(nu, nv)
        n = mesh_normals(v, f)
        up = at(u.ravel(), S[j.ravel(), 0] * width, S[j.ravel(), 1] + 0.004) - v
        mid = (j.ravel() == 4)
        if (n[mid] * up[mid]).sum() < 0:
            f = [q[::-1] for q in f]; n = -n
        if closed:
            g = n.reshape(nv + 1, nu + 1, 3); m = unit(g[:, 0] + g[:, -1]); g[:, 0] = m; g[:, -1] = m
        row = v.reshape(nv + 1, nu + 1, 3)[4]
        run = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(row, axis=0), axis=1))])
        run = run * (max(1, round(run[-1] / 0.1)) * 0.1 / run[-1]) if closed else run
        across = np.concatenate([[0], np.cumsum(np.hypot(np.diff(S[:, 0]) * width, np.diff(S[:, 1])))])
        uv = np.stack([np.tile(run, nv + 1), np.repeat(across, nu + 1)], 1)
        return Piece(name, 'cardigan_rib', v, f, n, uv, weights(v))

    def push(self, p, h):
        n = sdf.normals(self.cloth, p)
        return p + n * h[:, None]

    def edge_band(self):
        L = self.edge_t[-1]

        def at(u, x, h):
            # u runs up one side, round the neck and down the other
            q = np.abs(1 - 2 * u); side = np.where(u < 0.5, 1.0, -1.0)
            e, e1, e0 = (self.edge_at(np.clip((1 - q) * L + d, 0, L)) for d in (0, 0.012, -0.012))
            pt = lambda e: self.at(e[:, 0] * side, e[:, 1])
            p = pt(e); T = unit(pt(e1) - pt(e0))
            n = sdf.normals(self.cloth, p)
            B = np.cross(n, T) * side[:, None]
            # B leads out of the cloth, so the free edge lies a band's width beyond it and the other laps over it
            w = p + B * (self.c['band'] * 0.86 - x)[:, None]
            w = sdf.project(self.cloth, w, steps=4)
            return self.push(w, h * self.c.get('rib', 1.0))
        return self.strip('Cardigan_Band', at, 150, self.c['band'], False, self.hold)

    def hem_band(self):
        a0 = self.edge[0, 0] + 0.03

        def at(u, x, h):
            ang = a0 + (2 * np.pi - 2 * a0) * u
            return self.push(self.at(ang, self.c['hem'] + 0.002 + x), h * 0.8)
        return self.strip('Cardigan_Hem', at, 110, self.c['band'] * 1.05, False, self.hold)

    def cuff(self, k):
        L = self.spine(k)[0][-1]

        def at(u, x, h):
            return self.sleeve_at(k, u * 2 * np.pi, self.c['arm_end'] - x / L, h * self.c.get('rib', 1.0) + 0.001)
        return self.strip(f'Cuff_{"LR"[k]}', at, 44, self.c['cuff'], True, lambda v: self.fig.weights(v, k))

    def edges(self):
        """Points along every free edge of the garment."""
        k, m = [s[0] for s in SECTION].index(0.0), len(SECTION)
        return np.concatenate([p.v.reshape(m, -1, 3)[k] for p in (self.edge_band(), self.hem_band(), self.cuff(0), self.cuff(1))])

    def pieces(self):
        return [self.body(), self.sleeve(0), self.sleeve(1), self.edge_band(), self.hem_band(), self.cuff(0), self.cuff(1)]
