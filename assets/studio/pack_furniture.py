"""Turns the bakes of single pieces of furniture into app/packs/furniture/<room>, from which scripts/furnish.py puts rooms together.

    uv run --with numpy --with pillow python3 pack_furniture.py diorama [chair=wood ...]

Wants out/<room>/sets/none and out/<room>/sets/<slot>=<piece>, as baked by studio.py bake --set, and the shapes that studio.py export wrote.
"""
import json
import os
import sys
from concurrent.futures import ProcessPoolExecutor

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..', '..', 'scripts'))
from furnish import DARK, SHADE_MOST, encode_light, encode_part, encode_shade  # noqa: E402

ROOM, *ONLY = sys.argv[1:]
SRC = os.path.join(HERE, 'out', ROOM, 'sets')
DST = os.path.join(HERE, '..', '..', 'app', 'packs', 'furniture', ROOM)
SUNLESS = 0.02                                # of a sun that gives pi at most
STILL = 0.02                                  # a change of light below this is the grain of the bake


def light(d, n):
    return np.maximum(np.load(f'{SRC}/{d}/lm_{n}.npy').astype(np.float32), 0)


def sun_and_rest(d, n):
    """The sun itself, one number a texel, and what the room throws back of it."""
    sun = light(d, f'{n}_sun')
    return sun, np.maximum(light(d, n) - sun[..., None], 0)


def encode_sun(a):
    top = max(float(a.max()), 1e-3)
    return encode_part(a / top, 92), round(top, 5)


def reaches(with_it, without):
    """How much of the sun a piece lets through: 1 where there was none to begin with, so that its rim does not darken by interpolation."""
    return np.where(without > SUNLESS, np.clip(with_it / np.maximum(without, SUNLESS), 0, 1), 1)


def shade(with_it, without):
    r = np.clip((with_it + DARK) / (without + DARK), 0, SHADE_MOST)
    r[np.abs(r - 1).max(-1) < STILL] = 1
    return r


def write(path, data):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, 'wb') as f:
        f.write(data)
    return len(data)


def stale(d, layers, layout, pieces, standing):
    """What was not baked, or baked on other shapes than those that were exported."""
    p = f'{SRC}/{d}/marks.json'
    marks = json.load(open(p, encoding='utf-8')) if os.path.exists(p) else {}
    return [f'{d}: {n}' for n in layers if n not in marks or marks[n]['layout'] != layout or marks[n]['pieces'] != pieces or marks[n].get('standing', {}) != standing], {marks[n]['spp'] for n in layers if n in marks}


def bare(job):
    n, low, sunny = job
    if sunny:
        sun, rest = sun_and_rest('none', n)
        data, top = encode_sun(sun[low:])
        write(f'{DST}/bare/{n}_sun.webp', data)
    data, scale, _ = encode_light((rest if sunny else light('none', n))[low:], 95)
    write(f'{DST}/bare/{n}.webp', data)
    return {n: scale, **({f'{n}_sun': top} if sunny else {})}


def piece(job):
    slot, name, at, low, layers, suns, only_shade = job
    x, y, w, h = at
    scale, size = {}, 0
    for n in layers:
        if n in suns:
            (sun, a), (sun0, b) = sun_and_rest(f'{slot}={name}', n), sun_and_rest('none', n)
            size += write(f'{DST}/{slot}-{name}/shade_{n}_sun.webp', encode_part(reaches(sun[low:], sun0[low:]), 80))
            if not only_shade:
                data, scale[f'{n}_sun'] = encode_sun(sun[y:y + h, x:x + w])
                size += write(f'{DST}/{slot}-{name}/self_{n}_sun.webp', data)
        else:
            a, b = light(f'{slot}={name}', n), light('none', n)
        size += write(f'{DST}/{slot}-{name}/shade_{n}.webp', encode_shade(shade(a[low:], b[low:]), 80))
        if only_shade:
            continue
        data, scale[n], _ = encode_light(a[y:y + h, x:x + w], 92)
        size += write(f'{DST}/{slot}-{name}/self_{n}.webp', data)
    def pr(d, names, kind):
        part = lambda n: np.load(f'{SRC}/{d}/pr_{n}.npy')
        of = {'all': part, 'sun': lambda n: part(f'{n}_sun'), 'rest': lambda n: part(n) - part(f'{n}_sun')}[kind]
        return np.stack([np.maximum(of(n), 0) for n in names]).reshape(len(names), -1, 6, 3)
    ratio = lambda names, kind: np.clip((pr(f'{slot}={name}', names, kind) + DARK) / (pr('none', names, kind) + DARK), 0, SHADE_MOST).astype(np.float16)
    np.savez_compressed(f'{DST}/{slot}-{name}/probes.npz', layers=layers, suns=suns, shade=ratio(layers, 'all'), sun=ratio(suns, 'sun').mean(-1), rest=ratio(suns, 'rest'),
                        valid=np.load(f'{SRC}/{slot}={name}/pr_valid.npy'))
    return slot, name, scale, size


if __name__ == '__main__':
    shapes = json.load(open(f'{DST}/shapes.json', encoding='utf-8'))
    mp = f'{DST}/index.json'
    old = json.load(open(mp, encoding='utf-8')) if os.path.exists(mp) else {}
    layers, low = shapes['layers'], shapes['roomFrom']
    suns, standing = shapes['suns'], shapes.get('standing', {})
    todo = [(k, p, s['at'], low, layers, suns, m.get('shade', False)) for k, s in shapes['slots'].items() for p, m in s['pieces'].items() if not m.get('empty') and (not ONLY or f'{k}={p}' in ONLY)]
    checks = [stale('none', layers, shapes['layout'], {}, standing)] + [stale(f'{k}={p}', layers, shapes['layout'], {f'{k}={p}': shapes['slots'][k]['pieces'][p]['layout']}, standing) for k, p, *_ in todo]
    if old and ONLY and old['layout'] != shapes['layout']:
        raise SystemExit('the room is laid out anew: every piece has to be baked and packed again, not only ' + ', '.join(ONLY))
    if wrong := [w for c, _ in checks for w in c]:
        raise SystemExit('not baked on the shapes that were exported (studio.py bake --set ...' + (f'; where only {", ".join(standing)} moved, with --only' if standing else '') + '):\n  ' + '\n  '.join(wrong))
    if len(spp := set().union(*(s for _, s in checks))) > 1:
        raise SystemExit(f'baked with different numbers of samples, whose grain does not cancel: {sorted(spp)}')
    with ProcessPoolExecutor(4) as ex:
        scales = dict(old.get('bare', {}))
        for one in ex.map(bare, [(n, low, n in suns) for n in layers]):
            scales |= one
        got = {}
        for k, p, scale, size in ex.map(piece, todo):
            got[k, p] = scale
            print(f'{k}={p}: {size // 1024} KB of light')
    first = [np.maximum(np.load(f'{SRC}/none/pr_{n}.npy'), 0) for n in layers]
    np.savez_compressed(f'{DST}/bare/probes.npz', light=np.stack(first).reshape(len(layers), -1, 6, 3).astype(np.float16), valid=np.load(f'{SRC}/none/pr_valid.npy'))
    slots = {}
    for k, s in shapes['slots'].items():
        pieces = {}
        for p, m in s['pieces'].items():
            before = old.get('slots', {}).get(k, {}).get('pieces', {}).get(p)
            if m.get('empty') or m.get('shade') and ((k, p) in got or before):
                pieces[p] = m
            elif scale := got.get((k, p)) or (before or {}).get('scale'):
                pieces[p] = {**m, 'scale': scale}
            # the shape for a room of before comes of no bake here, and fits only the room as it was laid out then
            if p in pieces and before and 'before' in before and old['layout'] == shapes['layout']:
                pieces[p] = {**pieces[p], 'before': before['before']}
        if pieces:
            slots[k] = {**s, 'pieces': pieces}
    json.dump({**shapes, 'bare': scales, 'slots': slots}, open(mp, 'w', encoding='utf-8'), indent=1)
