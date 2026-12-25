"""Takes out of a room pack copied from another room what the new room does not have, and says what went.

    python3 scripts/prune_pack.py ROOM                          after `studio.py export` and `pack_light.py`
    python3 scripts/prune_pack.py ROOM --behavior NEW [--from everyday]

The names of nodes come from ROOM/room.glb and the names of light layers from ROOM/light/light.json. Positions are not
changed: places, walk, props, touch, photos and the like are written by hand. What still stands where it stood beside a piece
that has gone or moved since the room this one was copied from (--was, diorama) is named under `see to it`.
--behavior writes packs/behaviors/NEW/pack.json, which extends another and leaves out the reactions to furniture that is gone;
a button for something the room cannot do hides itself."""
import argparse
import json
import math
import os
import re
import struct

import packs

PACKS = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'app', 'packs')
MADE_BY_CODE = ['Snowfall', 'Rainfall', 'Wall_Clock_Hands']


def node_names(path):
    d = open(path, 'rb').read()
    j = json.loads(d[20:20 + struct.unpack('<I', d[12:16])[0]])
    nodes = {n['name']: n for n in j['nodes']}
    for n in nodes.values():
        for c in n.get('children', []):
            m = j['nodes'][c]
            if 'mesh' in m and n['name'] != 'Room_Root':
                n['box'] = box_of(j, n, m)
    return nodes


def box_of(j, node, m):
    """[lo, hi] of a piece in the room's axes, from the bounds its accessors state."""
    q = node.get('rotation', [0, 0, 0, 1]); yaw = 2 * math.atan2(q[1], q[3]); c, s = math.cos(yaw), math.sin(yaw)
    pts = []
    for p in j['meshes'][m['mesh']]['primitives']:
        a = j['accessors'][p['attributes']['POSITION']]; k = 1 / 32767 if a.get('normalized') else 1
        for i in range(8):
            v = [(a['max'] if i >> n & 1 else a['min'])[n] * k * m.get('scale', [1, 1, 1])[n] + m.get('translation', [0, 0, 0])[n] for n in range(3)]
            t = node.get('translation', [0, 0, 0])
            pts.append((v[0] * c + v[2] * s + t[0], v[1] + t[1], -v[0] * s + v[2] * c + t[2]))
    return [[min(p[n] for p in pts) for n in range(3)], [max(p[n] for p in pts) for n in range(3)]]


def left_behind(p, nodes, was, old):
    """What the pack still has where it was in the room it was copied from, though the piece it went with has gone or moved."""
    pieces = {n: d['box'] for n, d in old.items() if 'box' in d and max(d['box'][1][i] - d['box'][0][i] for i in (0, 2)) < 2.6 and d['box'][1][1] > 0.14}
    fate = {}
    for n, (lo, hi) in pieces.items():
        now = nodes.get(n, {}).get('box')
        if now is None:
            fate[n] = 'gone'
        elif max(abs(now[k][i] - [lo, hi][k][i]) for k in (0, 1) for i in range(3)) > 0.05:
            fate[n] = 'moved'

    def at(x, z, y0=0.0, y1=1.3, r=0.02):
        return {n for n, (lo, hi) in pieces.items() if lo[0] - r < x < hi[0] + r and lo[2] - r < z < hi[2] + r and lo[1] < y1 and hi[1] > y0}

    def spot(q, s):
        if isinstance(s, str) or 'anchor' in s:
            return old[s if isinstance(s, str) else s['anchor']].get('translation', [0, 0, 0])
        return s['at']
    found = []

    def tell(what, same, beside):
        told = sorted(n for n in beside if n in fate)
        if same and told:
            found.append(f'{what} is still where it was, but {" and ".join(f"{n} has {fate[n]}" for n in told)}')
    for k, s in was['places'].items():
        o = spot(was, s); a = s if isinstance(s, str) else s.get('anchor')
        same = p['places'].get(k) == s and (not a or a in nodes and math.dist(nodes[a].get('translation', [0, 0, 0]), o) < 0.05)
        tell(f'places.{k}', same, {n for n in at(o[0], o[2], o[1] - 0.25, o[1] + 0.3) if not n.startswith('Prop_')})
    for k, s in was['walk']['stand'].items():
        f = math.radians(was['walk'].get('face', {}).get(k, 0))
        ahead = set() if k not in was['walk'].get('face', {}) else set().union(*(at(s[0] + d * math.sin(f), s[1] + d * math.cos(f)) for d in (0.2, 0.35, 0.5, 0.65, 0.8)))
        tell(f'walk.stand.{k}', p['walk']['stand'].get(k) == s, ahead)
    for k, q in was.get('props', {}).items():
        if 'at' in q:
            tell(f'props.{k}', p.get('props', {}).get(k, {}).get('at') == q['at'], {n for n in at(q['at'][0], q['at'][2], q['at'][1] - 0.05, q['at'][1] + 0.05)})
    for k, y in (('photos', 0.3), ('keepsakes', 0.05)):
        b = was.get(k, {}).get('board')
        if b:
            tell(f'{k}.board', p.get(k, {}).get('board', {}).get('at') == b['at'], at(b['at'][0], b['at'][2], b['at'][1] - y, b['at'][1] + y, 0.06))
    for i, t in enumerate(was.get('touch', [])):
        tell(f'touch {t["at"]}', t in p.get('touch', []), at(t['at'][0], t['at'][2], t['at'][1] - 0.05, t['at'][1] + 0.05))
    return found


def write(path, data):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    packs.write(path, data)


def merged(kind, name):
    """A pack with what it extends laid under it."""
    path = os.path.join(PACKS, kind, name, 'pack.json')

    def read(path):
        p = json.load(open(path, encoding='utf-8'))
        if 'extends' not in p:
            return p
        base = read(os.path.normpath(os.path.join(os.path.dirname(path), p.pop('extends'))))

        def over(a, b):
            return {k: v for k, v in {**a, **{k: over(a.get(k), v) for k, v in b.items()}}.items() if v is not None} if isinstance(a, dict) and isinstance(b, dict) else b
        return over(base, p)
    return read(path)


def prune(p, nodes, layers):
    gone = []
    names = {*nodes, *MADE_BY_CODE, *(f'Prop_{n}' for n in p.get('props', {}))}
    if 'photos' in p:
        names |= {p['photos']['names']['board'], p['photos']['names']['slot'].replace('#', '1')}
    if 'keepsakes' in p:
        names |= {v.replace('#', '1') for v in p['keepsakes']['names'].values()}

    def drop(d, k, where):
        gone.append(f'{where}.{k}'); del d[k]

    def lit(light, where):
        for k in [k for k in light if k != 'sun' and k not in layers]:
            drop(light, k, where)

    looks = p['looks']
    for k in [k for k, L in looks.items() if L.get('sunLayer') and L['sunLayer'] not in layers]:
        drop(looks, k, 'looks')
    for k in [k for k, L in looks.items() if L.get('like') and L['like'] not in looks]:
        drop(looks, k, 'looks')
    for k, L in looks.items():
        lit(L.get('light', {}), f'looks.{k}.light')

    shifted = []

    def hours(table, where):
        kept = [list(h) for h in table if h[1] in looks]
        if len(kept) == len(table):
            return table
        gone.extend(f'{where} {h}' for h in table if h[1] not in looks)
        # before the first hour the last look of the day before holds: the night would come back in the morning
        kept[0][0] = table[0][0]
        shifted.append(f'{where} is now {", ".join(f"{h}:00 {n}" for h, n in kept)}: are these the hours you want?')
        return kept
    p['lookByHour'] = hours(p['lookByHour'], 'lookByHour')
    for s, t in list(p.get('lookBySeason', {}).items()):
        p['lookBySeason'][s] = hours(t, f'lookBySeason.{s}')
    for g in ('seasons', 'weather'):
        for s, by in p.get(g, {}).items():
            for k in [k for k in by if k != '*' and k not in looks]:
                drop(by, k, f'{g}.{s}')
            for k, mods in by.items():
                lit(mods.get('light', {}), f'{g}.{s}.{k}.light')

    def only(holder, key, where):
        if key in holder:
            gone.extend(f'{where}.{key} {n}' for n in holder[key] if n not in names)
            holder[key] = [n for n in holder[key] if n in names]
    for s, st in p.get('states', {}).items():
        for k in ('show', 'hide'):
            only(st, k, f'states.{s}')
        lit(st.get('light', {}), f'states.{s}.light')
    for k, d in list(p.get('decorations', {}).items()):
        only(d, 'show', f'decorations.{k}')
        if not d['show']:
            drop(p['decorations'], k, 'decorations')
    if 'snowCover' in p:
        for k in ('show', 'hide'):
            only(p['snowCover'], k, 'snowCover')
    for i, c in enumerate(p.get('cutaway', [])):
        only(c, 'nodes', f'cutaway[{i}]')
    for k, n in list(p.get('layerNeeds', {}).items()):
        if n not in names or k not in layers:
            drop(p['layerNeeds'], k, 'layerNeeds')
    for k in list(p.get('worn', {})):
        if k not in names:
            drop(p['worn'], k, 'worn')
    for k in [k for k in p['roles'].get('props', {}) if k not in p.get('props', {})]:
        drop(p['roles']['props'], k, 'roles.props')
    if 'meal' in p:
        if p['meal']['node'] in nodes:
            names |= {f'Meal_{n}' for n in p['meal']['foods']}
        else:
            gone.append('meal'); del p['meal']
    if 'steam' in p:
        gone.extend(f'steam {s["node"]}' for s in p['steam'] if s['node'] not in names)
        p['steam'] = [s for s in p['steam'] if s['node'] in names]
    for k, rx in list(p.get('targets', {}).items()):
        if not any(re.search(rx, n) for n in names):
            drop(p['targets'], k, 'targets')
    for k in list(p.get('targetsLabel', {})):
        if k not in p['targets']:
            drop(p['targetsLabel'], k, 'targetsLabel')
    left = shifted + [f'places.{k} stands on the anchor {a}, not in the GLB' for k, s in p['places'].items()
            for a in [s if isinstance(s, str) else s.get('anchor')] if a and a not in nodes]
    left += [f'roles.places.{k} has neither a places nor a walk.stand entry' for k in p['roles']['places'] if k not in p['places'] and k not in p['walk']['stand']]
    named = {m for m in re.findall(r'\w+', ' '.join(p.get('targets', {}).values()))}
    left += [f'{n} answers to no tap (targets)' for n, d in nodes.items() if 'children' in d and n != 'Room_Root' and n not in named
             and not re.match(r'(Floor|Plinth|Turf|Island|Footing|Walls|Prop_|Season_|Snow|Garland|Stones|Rug|Doormat)', n)]
    return gone, left


ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
ap.add_argument('room'); ap.add_argument('--was', default='diorama'); ap.add_argument('--behavior'); ap.add_argument('--from', dest='base', default='everyday')
a = ap.parse_args()
here = os.path.join(PACKS, 'rooms', a.room)
pack = json.load(open(os.path.join(here, 'pack.json'), encoding='utf-8'))
if 'extends' in pack:
    raise SystemExit(f'{a.room} extends another pack: put null there for what it leaves out')
light = os.path.join(here, pack['light'])
if not os.path.exists(light):
    raise SystemExit(f'{light} is missing: bake the room and run pack_light.py first')
nodes = node_names(os.path.join(here, pack['glb']))
gone, left = prune(pack, nodes, list(json.load(open(light, encoding='utf-8'))['layers']))
first = os.path.join(PACKS, 'rooms', a.was, 'pack.json')
if a.was != a.room and os.path.exists(first):
    was = json.load(open(first, encoding='utf-8')); old = node_names(os.path.join(os.path.dirname(first), was['glb']))
    left = left_behind(pack, nodes, was, old) + [t for t in left if not (t.endswith('(targets)') and t.split()[0] in old)]
pack['id'] = a.room
write(os.path.join(here, 'pack.json'), pack)
print('\n'.join(f'took out  {g}' for g in gone) or 'nothing to take out')
print('\n'.join(f'see to it: {t}' for t in left))
if a.behavior:
    base = merged('behaviors', a.base)
    lost = {g: {k: None for k in base.get(g, {}).get('targets', {}) if k != '*' and k not in pack['targets']} for g in ('interactions', 'reactions')}
    path = os.path.join(PACKS, 'behaviors', a.behavior, 'pack.json')
    mine = json.load(open(path, encoding='utf-8')) if os.path.exists(path) else {'id': a.behavior, 'extends': f'../{a.base}/pack.json'}
    ways = {(q['id'], w.get('id')) for q in (merged('behaviors', a.behavior) if os.path.exists(path) else base)['activities'] for w in [{}, *q.get('ways', [])]}
    # a menu whose ways the behaviour leaves out is rightly null, whatever the room has
    left_out = lambda g, k: g == 'interactions' and all('activity' in i and (i['activity'], i.get('way')) not in ways for i in base[g]['targets'].get(k, []))
    for g, nulls in lost.items():
        own = mine.get(g, {}).get('targets', {})
        for k in sorted(own):
            if k in nulls and own[k]:
                print(f'see to it: {g}.targets.{k} is your own writing, for a piece the room has no target for')
            elif own[k] is None and k in pack['targets'] and not left_out(g, k):
                print(f'see to it: {g}.targets.{k} is null, though the room has it')
        if nulls:
            mine[g] = {**mine.get(g, {}), 'targets': {**nulls, **{k: v for k, v in own.items() if v or k not in nulls}}}
    write(path, mine)
    print(f'{os.path.relpath(path)} leaves out {", ".join(sorted({*lost["interactions"], *lost["reactions"]})) or "nothing"}')
