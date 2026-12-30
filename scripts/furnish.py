"""Puts other large furniture into a room that comes with a choice of it. No baking: the light of every piece was baked beforehand.

    python3 scripts/furnish.py ROOM                                   what there is to choose from, and what stands in the room
    python3 scripts/furnish.py ROOM chair=wood shelf=white bed=iron   puts these in; the places not named stay as they are

ROOM is the id of a pack in app/packs/rooms. One that extends another gets a shape and light of its own; the other stays as it is. Needs numpy and Pillow; with uv: uv run --with numpy --with pillow python3 scripts/furnish.py ...
"""
import io
import json
import os
import struct
import subprocess
import sys
from concurrent.futures import ProcessPoolExecutor

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

import packs
import parts

APP = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'app')
QUALITY = 90
# A piece can lighten a wall by its reflection, up to this. A ratio of 1 has to be a step that WebP gives back as it was (200 of 255 is one,
# 202 comes back as 203): the ratios of all the pieces are multiplied, and so is what each is off by.
SHADE_MOST = (255 / 200) ** 2
OFF = 0.12                                    # metres off a surface at which the light in front of it is asked for
DARK = 1e-3                                   # light below this has no ratio worth the name
BED = ('Prop_Duvet_Sleep', 'Prop_Sheet_Sleep')  # the things of the night that are laid over a body
BLEED = 5                                     # texels across which the light round a chart is widened


def for_grown(said):
    """Whether the quilt of a room, by its pack.json, is for a body of the size packs.BODY and not for a smaller one."""
    return packs.quilt(said)[0] >= packs.BODY


def as_grown(slots):
    """The pieces as they go into such a room: one that has another shape for it ("before" in the index) goes in that shape, and none
    says where a smaller body is to stand."""
    def one(m):
        m = {**m, **m.get('before', {})}
        return {**m, 'says': {k: v for k, v in m['says'].items() if not k.startswith('walk.about.')}} if 'says' in m else m
    return {k: {**s, 'pieces': {p: one(m) for p, m in s['pieces'].items()}} for k, s in slots.items()}


def folder(meta, slot, piece):
    """Where the shape and the light of a piece lie, beside the index."""
    return meta['slots'][slot]['pieces'][piece].get('folder', f'{slot}-{piece}')


# ---- light: a texel is (value / scale) ^ (1 / 2.2), rows from the top ----------------------------

def encode_light(a, quality=QUALITY):
    """(webp bytes, scale, mean of what is lit) of an array of light, rows from the bottom."""
    a = np.maximum(a.astype(np.float32), 0)
    lum = a.max(-1)
    lit = lum > 0
    top = float(np.percentile(lum[lit], 99.7)) if lit.any() else 1.0
    scale = max(min(top * 1.15, float(lum.max())), 1e-3)
    v = np.clip(a / scale, 0, 1) ** (1 / 2.2)
    v = v + (np.random.default_rng(1).random(v.shape[:2])[..., None] - 0.5) / 255
    if lum.max() < 1e-5:
        v = np.full_like(v, 8 / 255)          # next to no light: a picture of nothing but black passes for one that never reached the GPU
    mean = [round(float(x), 5) for x in a[lit].mean(0)] if lit.any() else [0, 0, 0]
    return webp(np.clip(v, 0, 1), quality), round(scale, 5), mean


def webp(v, quality):
    b = io.BytesIO()
    Image.fromarray((v * 255 + 0.5).astype(np.uint8)[::-1]).save(b, 'WEBP', quality=quality, method=5)
    return b.getvalue()


def picture(path):
    return np.asarray(Image.open(path).convert('RGB'))[::-1].astype(np.float32) / 255


def decode_light(path, scale):
    return picture(path) ** 2.2 * scale


def encode_shade(ratio, quality):
    return webp(np.sqrt(np.clip(ratio, 0, SHADE_MOST) / SHADE_MOST), quality)


def decode_shade(path):
    return picture(path) ** 2 * SHADE_MOST


# Of the sun two things are kept: how much of it reaches a texel by itself, one number, and what the room throws back. The browser
# gets their sum, and beside it the part of the sum that is the sun itself.

def encode_part(a, quality):
    """A picture of one number a texel, 0 to 1, rows from the bottom."""
    return webp(np.repeat(np.clip(a, 0, 1)[..., None], 3, -1), quality)


def decode_part(path):
    return picture(path)[..., 1]


def sun_part(sun, whole):
    # never quite none: a picture that is black where it is looked at counts as one that did not reach the GPU (uploads.js)
    return np.maximum(np.where(whole.mean(-1) > DARK, sun / np.maximum(whole.mean(-1), DARK), 0), 0.016)


def at_floor(a, lies):
    """What a (from the row `low` of the atlas up) has where a rug lies: a picture of the rug's chart."""
    x, y, w, h = lies['at']
    t = np.array(lies['to'], np.float32)
    px, py = np.meshgrid(np.arange(w) + x + 0.5, np.arange(h) + y + 0.5)
    fx, fy = (t[i, 0] * px + t[i, 1] * py + t[i, 2] - 0.5 for i in (0, 1))
    fy = fy - lies['low']
    fx, fy = np.clip(fx, 0, a.shape[1] - 1.001), np.clip(fy, 0, a.shape[0] - 1.001)
    ix, iy = fx.astype(int), fy.astype(int)
    kx, ky = ((v.reshape(v.shape + (1,) * (a.ndim - 2))) for v in (fx - ix, fy - iy))
    return (a[iy, ix] * (1 - kx) + a[iy, ix + 1] * kx) * (1 - ky) + (a[iy + 1, ix] * (1 - kx) + a[iy + 1, ix + 1] * kx) * ky


# ---- probes ---------------------------------------------------------------------------------------

def probe_bytes(a, ok, n):
    """What the browser loads of probes a (layer, probe, face, rgb) in Blender's order: half floats by layer, face, depth, up, x."""
    nx, ny, nz = n
    z, y, x = np.meshgrid(np.arange(nz) * 1.4, np.arange(ny), np.arange(nx), indexing='ij')
    at = np.stack([z.ravel(), y.ravel(), x.ravel()], 1).astype(np.float32)
    ok = np.asarray(ok).ravel().astype(bool)
    # a probe inside something takes the light of its nearest open neighbour
    near = np.nonzero(ok)[0][((at[:, None] - at[None, ok]) ** 2).sum(-1).argmin(1)]
    a = a[:, near].reshape(len(a), nz, ny, nx, 6, 3)
    # Blender's +y -y +z -z are glTF's -z +z +y -y; its y runs against glTF's z
    a = a[:, :, ::-1, :, [0, 1, 4, 5, 3, 2], :]
    return np.maximum(a, 0).astype(np.float16).transpose(0, 4, 2, 1, 3, 5).tobytes()


# ---- shapes ---------------------------------------------------------------------------------------

def read_glb(path):
    b = open(path, 'rb').read()
    n = struct.unpack_from('<I', b, 12)[0]
    return json.loads(b[20:20 + n]), b[28 + n:28 + n + struct.unpack_from('<I', b, 20 + n)[0]]


def write_glb(j, body):
    js = json.dumps(j, separators=(',', ':'), ensure_ascii=False).encode()
    js += b' ' * (-len(js) % 4)
    return (struct.pack('<III', 0x46546C67, 2, 28 + len(js) + len(body)) + struct.pack('<II', len(js), 0x4E4F534A) + js
            + struct.pack('<II', len(body), 0x004E4942) + body)


PACKED = 'EXT_meshopt_compression'


def _bytes_of(view):
    """Where the bytes of a buffer view lie in the file: packed, they are told of by the extension."""
    return view.get('extensions', {}).get(PACKED, view)


def swap_nodes(room, pieces):
    """The room with each node of `pieces` ({name: glb}) taken out and that of the glb put in its place. Every glb is (json, body)."""
    j, body = json.loads(json.dumps(room[0])), room[1]
    packed = PACKED in j.get('extensionsUsed', [])
    out = {**j, 'nodes': [], 'meshes': [], 'accessors': [], 'bufferViews': [], 'materials': []}
    data, plain, names = bytearray(), 0, {}

    def take(src, src_body, i):
        """Copies a node with all that hangs from it; the shapes only once reached, so what is taken out leaves nothing behind."""
        nonlocal plain
        node = json.loads(json.dumps(src['nodes'][i]))
        if 'mesh' in node:
            mesh = json.loads(json.dumps(src['meshes'][node['mesh']]))
            seen = {}

            def accessor(k):
                nonlocal plain
                if k not in seen:
                    a = dict(src['accessors'][k])
                    view = json.loads(json.dumps(src['bufferViews'][a['bufferView']]))
                    v = _bytes_of(view)
                    at = v.get('byteOffset', 0)
                    data.extend(b'\0' * (-len(data) % 4))
                    v['byteOffset'] = len(data)
                    data.extend(src_body[at:at + v['byteLength']])
                    if packed:
                        view['byteOffset'] = plain
                        plain += view['byteLength'] + (-view['byteLength'] % 4)
                    out['bufferViews'].append(view)
                    out['accessors'].append({**a, 'bufferView': len(out['bufferViews']) - 1})
                    seen[k] = len(out['accessors']) - 1
                return seen[k]
            for p in mesh['primitives']:
                p['attributes'] = {n: accessor(k) for n, k in p['attributes'].items()}
                p['indices'] = accessor(p['indices'])
                m = src['materials'][p['material']]
                if m['name'] not in names:
                    names[m['name']] = len(out['materials']); out['materials'].append(m)
                p['material'] = names[m['name']]
            out['meshes'].append(mesh)
            node['mesh'] = len(out['meshes']) - 1
        kids = [k for k in (change(src, src_body, c) for c in node.pop('children', [])) if k is not None]
        out['nodes'].append({**node, **({'children': kids} if kids else {})})
        return len(out['nodes']) - 1

    def change(src, src_body, i):
        new = pieces.get(src['nodes'][i]['name']) if src is j else None
        if new is None:
            return take(src, src_body, i)
        if (PACKED in new[0].get('extensionsUsed', [])) != packed:
            raise SystemExit('the room and the furniture are not packed alike: run node scripts/pack_glb.mjs on the room.glb first')
        return take(new[0], new[1], next(n for n in new[0]['scenes'][0]['nodes'] if new[0]['nodes'][n]['name'] == src['nodes'][i]['name']))

    out['scenes'] = [{**s, 'nodes': [change(j, body, i) for i in s['nodes']]} for s in j['scenes']]
    data.extend(b'\0' * (-len(data) % 4))
    out['buffers'] = [{'byteLength': len(data)}]
    if packed:
        out['buffers'].append({**j['buffers'][1], 'byteLength': plain})
    return out, bytes(data)


# ---- a quilt of another shape ---------------------------------------------------------------------

def texels_of(shape, names, size):
    """The texels of the light atlas that the things `names` of a GLB are drawn with, rows from the bottom."""
    r = subprocess.run(['node', os.path.join(os.path.dirname(os.path.abspath(__file__)), 'pack_glb.mjs'), '--open', shape], capture_output=True)
    if r.returncode:
        raise SystemExit(f'nothing was changed: {shape} could not be unpacked. {r.stderr.decode()[-300:]}')
    n = struct.unpack_from('<I', r.stdout, 12)[0]
    j, body = json.loads(r.stdout[20:20 + n]), r.stdout[28 + n:]

    def read(i):
        a = j['accessors'][i]; view = j['bufferViews'][a['bufferView']]
        kind = {5121: np.uint8, 5123: np.uint16, 5125: np.uint32, 5126: np.float32}[a['componentType']]
        wide = {'SCALAR': 1, 'VEC2': 2}[a['type']]
        step = view.get('byteStride', wide * kind().itemsize)
        at = view.get('byteOffset', 0) + a.get('byteOffset', 0)
        out = np.ndarray((a['count'], wide), kind, body, at, (step, kind().itemsize))
        return out / np.iinfo(kind).max if a.get('normalized') else out

    mask = Image.new('L', (size, size))
    draw, left = ImageDraw.Draw(mask), [i for i, node in enumerate(j['nodes']) if node.get('name') in names]
    while left:
        node = j['nodes'][left.pop()]
        left += node.get('children', [])
        for p in j['meshes'][node['mesh']]['primitives'] if 'mesh' in node else []:
            uv = read(p['attributes']['TEXCOORD_1']) * size
            for t in uv[read(p['indices']).reshape(-1, 3)]:
                draw.polygon([tuple(map(float, x)) for x in t], fill=255, outline=255)
    return np.asarray(mask.filter(ImageFilter.MaxFilter(BLEED)))[::-1] > 0


# ---- putting it together --------------------------------------------------------------------------

def beside_it(at, meta, chosen):
    """What the other pieces take from the light on each: {(slot, name of a light): a picture to multiply with, or None}. A piece was
    baked alone in the room, so its light knows nothing of its neighbours; the probes round it do."""
    n, lo, hi = np.array(meta['probes']), np.array(meta['probesFrom'], np.float32), np.array(meta['probesTo'], np.float32)
    names = meta['layers']
    suns = [n for n in meta['suns'] if n in names]
    grid = np.stack(np.meshgrid(*(np.arange(k) for k in n[::-1]), indexing='ij'), -1).reshape(-1, 3)[:, ::-1] * (1, 1, 1.4)
    shades = {}
    for k, p in chosen.items():
        if meta['slots'][k]['pieces'][p].get('empty'):
            continue
        z = np.load(f'{at}/{folder(meta, k, p)}/probes.npz')
        ok = z['valid']
        # a probe inside a piece is dark, which says nothing of the light beside it
        near = np.nonzero(ok)[0][((grid[:, None] - grid[None, ok]) ** 2).sum(-1).argmin(1)]
        every, sun = list(z['layers']), list(z['suns'])
        whole, rest, straight = z['shade'], z['rest'], z['sun']
        one = [rest[sun.index(n)] if n in suns else whole[every.index(n)] for n in names] + [np.repeat(straight[sun.index(n)][..., None], 3, -1) for n in suns]
        shades[k] = np.stack(one, 1).astype(np.float32)[near]
    out = {}
    for k, p in chosen.items():
        m = meta['slots'][k]['pieces'][p]
        if m.get('empty') or m.get('shade'):
            continue
        t = np.load(f'{at}/{folder(meta, k, p)}/texels.npz')
        on, looks = t['on'], t['looks'].astype(np.float32) / 127
        others = np.prod([s for j, s in shades.items() if j != k], axis=0)
        if np.ndim(others) == 0:
            continue
        q = np.clip((t['at'] / 1000 + looks * OFF - lo) / (hi - lo) * (n - 1), 0, n - 1.001)
        i = q.astype(int); f = q - i
        side = np.maximum(np.stack([looks, -looks], -1).reshape(-1, 6), 0) ** 2
        side /= np.maximum(side.sum(1, keepdims=True), 1e-6)
        got = 0
        for d in np.ndindex(2, 2, 2):
            c = i + d
            weight = side * np.where(d, f, 1 - f).prod(1)[:, None]
            got = got + (others[c[:, 2] * n[0] * n[1] + c[:, 1] * n[0] + c[:, 0]] * weight[:, None, :, None]).sum(2)
        for l, name in enumerate([*names, *(f'{s}_sun' for s in suns)]):
            a = np.zeros((*on.shape, 3), np.float32); a[on] = got[:, l]
            out[k, name] = finer(a, on, meta['slots'][k]['at'])
    return out


def finer(a, on, at):
    """A coarse picture brought to the size of its place, without what lies between the charts coming in."""
    x, y, w, h = at
    big = lambda v: np.asarray(Image.fromarray(v.astype(np.float32)).resize((w, h), Image.BILINEAR))
    much = big(on)
    return np.where(much[..., None] > 0.02, np.stack([big(a[..., c]) for c in range(3)], -1) / np.maximum(much, 0.02)[..., None], 1)


def spread(at, name, meta, chosen, light, shade, beside=None):
    """The atlas of one kind of light with the chosen pieces in the room. light(path, scale) and shade(path) read the pictures."""
    size, low = meta['atlas'], meta['roomFrom']
    has = {k: meta['slots'][k]['pieces'][p] for k, p in chosen.items()}
    room = light(f'{at}/bare/{name}.webp', meta['bare'][name])
    a = np.zeros((size, *room.shape[1:]), np.float32)
    rugs = {k: ({**m['lies'], 'low': low}, 1.0) for k, m in has.items() if 'lies' in m}
    for k, m in has.items():
        if m.get('empty'):
            continue
        s = shade(f'{at}/{folder(meta, k, chosen[k])}/shade_{name}.webp')
        room = room * s
        # a rug hides the floor, so what stands on the floor beside it darkens the rug
        rugs = {r: (lies, on if r == k else on * at_floor(s, lies)) for r, (lies, on) in rugs.items()}
        if not m.get('shade'):
            x, y, w, h = meta['slots'][k]['at']
            own = light(f'{at}/{folder(meta, k, chosen[k])}/self_{name}.webp', m['scale'][name])
            if beside and (k, name) in beside:
                own = own * (beside[k, name] if own.ndim == 3 else beside[k, name][..., 0])
            a[y:y + h, x:x + w] = own
    for lies, on in rugs.values():
        x, y, w, h = lies['at']
        a[y:y + h, x:x + w] *= on
    a[low:] = room
    return a


def layer(job):
    """One layer of light of the room with the chosen pieces in it: (name, webp, scale, mean, webp of the sun's part or None).
    keep: None, or (texels, the light the room has, its scale, its sun's part or None) for what stays as it is."""
    at, name, meta, chosen, beside, keep = job
    a = spread(at, name, meta, chosen, decode_light, decode_shade, beside)
    on, was = None, None
    if keep:
        on, path, scale, part = keep
        was = decode_light(path, scale)
    if name not in meta['suns']:
        if keep:
            a[on] = was[on]
        return name, *encode_light(a), None
    sun = spread(at, f'{name}_sun', meta, chosen, lambda p, scale: decode_part(p) * scale, decode_part, beside)
    a += sun[..., None]
    if keep:
        a[on] = was[on]
        sun[on] = decode_part(part)[on] * was.mean(-1)[on]
    return name, *encode_light(a), encode_part(sun_part(sun, a), QUALITY)


def no_shape(node, like):
    """A GLB of nodes with nothing in them, packed as another is."""
    return {'asset': {'version': '2.0'}, 'scene': 0, 'scenes': [{'nodes': list(range(len(node)))}], 'nodes': [{'name': n} for n in node],
            'extensionsUsed': like[0].get('extensionsUsed', [])}, b''


def put_touch(have, was, now):
    """What a body can lean on, with the parts of the old piece replaced by those of the new."""
    if not was and not now:
        return have
    left, first = [t for t in have if t not in was], next((i for i, t in enumerate(have) if t in was), len(have))
    if len(left) != len(have) - len(was):
        print('note: "touch" of the pack was changed by hand and is left alone; look at the arms of the new chair in it')
        return have
    return left[:first] + now + left[first:]


def put_says(spec, was, now):
    """The pack with what it says of the old piece ({'a.b.c': value}, None for nothing) made to say it of the new. A place that was
    written anew by hand stays."""
    for at, value in now.items():
        *way, last = at.split('.')
        spec = here = {**spec}
        for k in way:
            here[k] = {**here.get(k, {})}
            here = here[k]
        if here.get(last) != was.get(at) and here.get(last) != value:
            print(f'note: "{at}" of the pack was changed by hand and is left alone')
        elif value is None:
            here.pop(last, None)
        else:
            here[last] = value
    return spec


def beside(path, key):
    """The file that a pack.json names under key, itself or through what it extends."""
    own = json.load(open(path, encoding='utf-8'))
    if key in own:
        return os.path.normpath(os.path.join(os.path.dirname(path), own[key]))
    return beside(os.path.normpath(os.path.join(os.path.dirname(path), own['extends'])), key)


def plan(room, want, app=APP):
    """What a room is made of and what is to stand in it, with the parts of the kit that takes brought here; None as the last where nothing is wanted."""
    pack = os.path.normpath(f'{app}/packs/rooms/{room}')
    said = f'{pack}/pack.json'
    if not os.path.exists(said):
        raise SystemExit(f'{room}: there is no such room in app/packs/rooms')
    if want and (left := packs.quilt(said)[1]):
        raise SystemExit(f'nothing was changed: app/packs/rooms/{left} still has the quilt of an earlier kit, under a room that is now for a smaller body. '
                         'A room of the kit is copied from the new kit (step 1), one of your own is rebuilt (step 2); see 前の版の部屋で暮らす子を小さくする in .claude/skills/new-room/references/room.md')
    shape, lit, table = (beside(said, k) for k in ('glb', 'light', 'materialsFile'))
    glb = read_glb(shape)
    mark = glb[0]['asset'].get('extras', {})
    at = f"{app}/packs/furniture/{mark.get('furniture')}"
    if not mark.get('furniture') or not os.path.exists(f'{at}/index.json'):
        raise SystemExit(f'{room}: this room has no furniture to choose from. It is there for rooms made from a diorama that says so in its room.glb')
    meta = json.load(open(f'{at}/index.json', encoding='utf-8'))
    if mark.get('layout') != meta['layout']:
        raise SystemExit(f'{room}: the light of this room is laid out differently from that of the furniture; the shape of the room was changed or it is of another version')
    if for_grown(said):
        meta = {**meta, 'slots': as_grown(meta['slots'])}
    slots = meta['slots']
    light = json.load(open(lit, encoding='utf-8'))
    now = {**{k: s['default'] for k, s in slots.items()}, **light.get('furniture', {})}
    if not want:
        return pack, said, table, glb, at, meta, light, now, None
    for k, p in want.items():
        if k not in slots or p not in slots[k]['pieces']:
            raise SystemExit(f"{k}={p}: there is no such piece. " + '; '.join(f"{k}: {', '.join(s['pieces'])}" for k, s in slots.items()))
    new = {**now, **want}
    root = os.path.normpath(f'{app}/..')
    parts.bring({os.path.relpath(f'{at}/{d}', root) for d in ('bare', *(folder(meta, k, p) for k, p in new.items()))}, root)
    return pack, said, table, glb, at, meta, light, now, new


def furnish(room, want, app=APP):
    pack, said, table, glb, at, meta, light, now, new = plan(room, want, app)
    slots = meta['slots']
    if new is None:
        for k, s in slots.items():
            print(f"{k:6s}", '  '.join(f'[{p}]' if p == now[k] else p for p in s['pieces']))
        return

    writes, near = {}, beside_it(at, meta, new)
    spec, keep = packs.read(said), {}
    # The bare light was baked on the quilt that lies over a smaller body. The quilt of a room for a body of BODY has another
    # shape, on which that light lays dark patches: its texels keep the light the room has.
    if set(BED) <= set(meta.get('standing', {})) and for_grown(said):
        on, lit = texels_of(beside(said, 'glb'), BED, meta['atlas']), os.path.dirname(beside(said, 'light'))
        keep = {n: (on, f"{lit}/{m['file']}", m['scale'], f"{lit}/{m['sun']}" if 'sun' in m else None) for n, m in light['layers'].items()}
    with ProcessPoolExecutor(min(4, os.cpu_count() or 1)) as ex:
        for name, data, scale, mean, sun in ex.map(layer, [(at, n, meta, new, {k: v for k, v in near.items() if k[1] in (n, f'{n}_sun')}, keep.get(n)) for n in meta['layers']]):
            writes[f'light/{name}.webp'] = data
            light['layers'][name] = {'file': f'{name}.webp', 'scale': scale, 'mean': mean}
            if sun:
                writes[f'light/{name}_sun.webp'] = sun
                light['layers'][name]['sun'] = f'{name}_sun.webp'
    bare = np.load(f'{at}/bare/probes.npz')
    a, ok = bare['light'].astype(np.float32), bare['valid']
    for k, p in new.items():
        if slots[k]['pieces'][p].get('empty'):
            continue
        z = np.load(f'{at}/{folder(meta, k, p)}/probes.npz')
        a = a * z['shade'].astype(np.float32); ok = ok & z['valid']
    writes['light/probes.bin'] = probe_bytes(a, ok, meta['probes'])
    light['furniture'] = new
    writes['light/light.json'] = json.dumps(light, indent=1).encode()
    shapes = {}
    for k, p in new.items():
        m, nodes = slots[k]['pieces'][p], slots[k]['nodes']
        shapes |= dict.fromkeys(nodes, no_shape(nodes, glb) if m.get('empty') or m.get('shade') else read_glb(f'{at}/{folder(meta, k, p)}/shape.glb'))
    writes['room.glb'] = write_glb(*swap_nodes(glb, shapes))

    own = json.load(open(said, encoding='utf-8'))
    low = own.pop('extends', None)
    touch = spec.get('touch', [])
    for k, p in new.items():
        if p != now[k]:
            touch = put_touch(touch, slots[k]['pieces'][now[k]].get('touch', []), slots[k]['pieces'][p].get('touch', []))
    told = spec
    for k, p in new.items():
        if p != now[k]:
            told = put_says(told, slots[k]['pieces'][now[k]].get('says', {}), slots[k]['pieces'][p].get('says', {}))
    below = packs.read(os.path.normpath(f'{pack}/{low}')) if low else {}
    says = {**(own if told == spec else packs.edited(own, below, told)), 'glb': 'room.glb', 'light': 'light/light.json'}
    # the shape goes into this pack, and the size its quilt is for with it: that of the room below may change later
    size = packs.quilt(said)[0]
    says.pop('bedFor', None)
    if size != packs.BODY:
        says['bedFor'] = size
    if touch != spec.get('touch', []):
        says = {**{k: v for k, v in says.items() if k not in ('touch+', 'touch-')}, 'touch': touch}
    mats = json.load(open(table, encoding='utf-8'))
    drawn = {n for k, p in new.items() for n in slots[k]['pieces'][p]['materials']}
    lack = {n: m for n, m in meta['materials'].items() if n in drawn and n not in mats and n not in spec.get('materials', {})}
    if lack and os.path.dirname(table) == pack:
        writes[os.path.basename(table)] = (packs.text({**mats, **lack}) + '\n').encode()
    elif lack:
        says['materials'] = {**says.get('materials', {}), **lack}
    if says != own:
        writes['pack.json'] = (packs.text({'id': own['id'], **({'extends': low} if low else {}), **says}) + '\n').encode()
    os.makedirs(f'{pack}/light', exist_ok=True)
    for n, data in writes.items():
        with open(f'{pack}/{n}.tmp', 'wb') as f:
            f.write(data)
    for n in writes:
        os.replace(f'{pack}/{n}.tmp', f'{pack}/{n}')
    print(room + ':', ', '.join(f'{k}={p}' for k, p in new.items()))
    # a room is named here, not a child: one who has moved lives in another room than the one of its id
    child = f'{app}/instances/{room}.json'
    if os.path.exists(child):
        lives = os.path.basename(os.path.dirname(json.load(open(child, encoding='utf-8'))['packs']['room']))
        if lives != room:
            print(f'{room} lives in the room {lives}')


if __name__ == '__main__':
    if len(sys.argv) < 2 or not all('=' in a for a in sys.argv[2:]):
        raise SystemExit(__doc__)
    furnish(sys.argv[1], dict(a.split('=', 1) for a in sys.argv[2:]))
