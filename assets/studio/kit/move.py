"""Furniture written for one room, stood somewhere else in another. A Move says round which point it is turned and where that
point goes; Builders, places, touch boxes and what a pack says of a piece all go by the same Move.

`about` and `to` are (x, y) in Blender axes, `turn` is degrees anticlockwise seen from above (the sense of a yaw), `lift` metres up.
"""
import math


def _round(v):
    return round(v, 4) + 0.0                  # + 0.0: no -0.0 in the packs


class Move:
    def __init__(self, about, to, turn=0.0, lift=0.0):
        self.about, self.to, self.turn, self.lift = about, to, turn, lift

    def xy(self, x, y):
        c, s = math.cos(math.radians(self.turn)), math.sin(math.radians(self.turn))
        dx, dy = x - self.about[0], y - self.about[1]
        return _round(self.to[0] + c * dx - s * dy), _round(self.to[1] + s * dx + c * dy)

    def point(self, p):
        """(x, y, z) in Blender axes."""
        return (*self.xy(p[0], p[1]), _round(p[2] + self.lift))

    def yaw(self, deg):
        return _round((deg + self.turn + 180) % 360 - 180)

    def anchor(self, a):
        """(x, y, z, yaw) in Blender axes."""
        return (*self.point(a[:3]), self.yaw(a[3]))

    def seen(self, p):
        """[x, up, towards the viewer], as pack.json writes a point."""
        x, y = self.xy(p[0], -p[2])
        return [x, _round(p[1] + self.lift), _round(-y)]

    def floor(self, p):
        """[x, z] of pack.json's walk."""
        at = self.seen((p[0], 0, p[1]))
        return [at[0], at[2]]

    def touch(self, box):
        """A box of pack.json's `touch`: its halves stay its own, and it is turned by its yaw."""
        out = {**box, 'at': self.seen(box['at'])}
        if yaw := self.yaw(box.get('yawDeg', 0)):
            out['yawDeg'] = yaw
        else:
            out.pop('yawDeg', None)
        return out

    def builder(self, b):
        b.pos, b.yaw = self.point(b.pos), b.yaw + self.turn
        if 'marked' in b.props:                # a place in the room, which the layout goes by instead of the piece's own
            *at, rx, ry, rz = b.props['marked']
            b.props = {**b.props, 'marked': (*self.point(at), rx, ry, rz + math.radians(self.turn))}
        return b

    def slot(self, s, floor):
        """A place for furniture as rooms/diorama/room.py writes one, with every piece of it moved. What it `says` stays: its angles
        are counted from the way the character faces (`azimuthDeg`), so they turn with whoever sits there. floor: as reshade() takes it."""
        def moved(make):
            return make and (lambda: reshade(self.builder(make()), *floor))

        def of(make):
            return tuple(map(moved, make)) if isinstance(make, tuple) else moved(make)
        out = {**s, 'pieces': {k: of(v) for k, v in s['pieces'].items()}}
        if 'shades' in s:
            out['shades'] = {k: of(v) for k, v in s['shades'].items()}
        if 'touch' in s:
            out['touch'] = {k: [self.touch(t) for t in v] for k, v in s['touch'].items()}
        return out


def reshade(b, hx, hy):
    """shell.floor_shade() draws the boards of the room it was written for. After a move, this draws those of a floor whose picture
    starts at (-hx, -hy), and ends the patch at its walls."""
    from kit.geo import Chunk
    c, s = math.cos(math.radians(b.yaw)), math.sin(math.radians(b.yaw))

    def at(v):
        return b.pos[0] + c * v.x - s * v.y + hx, b.pos[1] + s * v.x + c * v.y + hy

    def drawn(q):
        q = q.only(lambda p: abs(at(p)[0] - hx) < hx - 0.01 and abs(at(p)[1] - hy) < hy - 0.01)
        return Chunk(q.v, q.f, [[at(q.v[i]) for i in f] for f in q.f], q.smooth)
    b.items = [(drawn(q), mat, *rest) if mat == 'floor_shade' else (q, mat, *rest) for q, mat, *rest in b.items]
    return b
