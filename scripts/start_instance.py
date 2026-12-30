"""The files a new character's room begins with. Everything runs at once with Jolly's body in the shipped room, and is then changed piece by piece.

    python3 scripts/start_instance.py duck --name あひる              a character of its own in the shipped room
    python3 scripts/start_instance.py duck --name あひる --body cat   the same, begun from another body that ships (jolly, cat, bear)
    python3 scripts/start_instance.py duck --name あひる --paint      and colours of its own on the shipped room: no Blender, no new light
    python3 scripts/start_instance.py duck --name あひる --room       or a room of its own, a copy to rebuild
    python3 scripts/start_instance.py duck --name あひる --room pond  the same, the room under another name; one that exists is moved into

The others may follow the first. Nothing that exists is overwritten, but the instance is pointed at the room. Ids are a-z, 0-9 and -.
A new character, or one moving under another quilt, takes on the size of body that the night's quilt of its room lies over (the room
pack's "bedFor"); a size that the kit never gave is left as it is, and that is said."""
import argparse
import json
import os
import re
import shutil

import packs

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
GIVEN = (packs.BODY, 0.65)    # the sizes the kit gives its characters: any other was chosen by the owner
FIGURE = '''"""{name}. Metres before the instance's scale; what is not named here is as in figures/{body}.py (figures/bear.py for more)."""
import copy

from figures import {body}


def spec():
    s = copy.deepcopy({body}.spec())
    return s
'''


def put(path, data):
    p = os.path.normpath(os.path.join(ROOT, path))
    if os.path.exists(p):
        print('kept   ', path)
        return
    os.makedirs(os.path.dirname(p), exist_ok=True)
    with open(p, 'w', encoding='utf-8') as f:
        f.write(data if isinstance(data, str) else packs.text(data) + '\n')
    print('wrote  ', path)


def copy(src, dst):
    p = os.path.join(ROOT, dst)
    if os.path.exists(p):
        print('kept   ', dst)
        return False
    shutil.copytree(os.path.join(ROOT, src), p, ignore=shutil.ignore_patterns('__pycache__'))
    print('copied ', dst)
    return True


def packed(name):
    return json.load(open(os.path.join(ROOT, f'app/packs/{name}/pack.json'), encoding='utf-8'))


def pack(name):
    """A pack with what it extends laid under it."""
    return packs.read(os.path.join(ROOT, f'app/packs/{name}/pack.json'))


def instance(who):
    p = os.path.join(ROOT, f'app/instances/{who}.json')
    return json.load(open(p, encoding='utf-8')) if os.path.exists(p) else None


def bed_for(room):
    """The size of body for the quilt of a room, given as an instance names it; None where the room is gone."""
    p = os.path.normpath(os.path.join(ROOT, 'app/instances', room))
    return packs.quilt(p)[0] if os.path.exists(p) else None


def fit(who, had):
    """Sizes the body for the quilt it has come to lie under. had: the instance before, None for a new one."""
    now = instance(who)
    room, have = now['packs']['room'], now.get('characterScale', packs.BODY)
    want = bed_for(room)
    if want is None or have == want:
        return
    name = os.path.basename(os.path.dirname(room))
    if left := packs.quilt(os.path.normpath(os.path.join(ROOT, 'app/instances', room)))[1]:
        print(f'size    characterScale stays {have}: app/packs/rooms/{left} still has the quilt of an earlier kit; a room of the kit is copied from the new kit (step 1), one of your own is rebuilt (step 2); see 前の版の部屋で暮らす子を小さくする in room.md')
    elif had and bed_for(had['packs']['room']) == want:
        # who stays big by choice must not shrink when the room is painted; the files of the room may have been swapped under it
        print(f'size    characterScale stays {have}: the quilt of the room {name} is made for {want}; setting characterScale to {want} in app/instances/{who}.json fits it')
    elif have in GIVEN:
        rewrite(f'app/instances/{who}.json', lambda s: {**s, 'characterScale': want})
        print(f'size    characterScale {want}, which the bed of the room {name} is made for (it was {have})')
    else:
        print(f'size    characterScale stays {have}: the bed of the room {name} is made for {want}, and the quilt will not fit')


def quiet(day, has):
    """A day's pack that says nothing of furniture the room has not."""
    if 'extends' not in day:
        return day
    base = pack(os.path.normpath(os.path.join('behaviors', '_', day['extends'], '..')))
    for g in ('interactions', 'reactions'):
        own = day.get(g, {}).get('targets', {})
        lost = {k: None for k, v in base.get(g, {}).get('targets', {}).items() if v is not None and k != '*' and k not in has and k not in own}
        if lost:
            day = {**day, g: {**day.get(g, {}), 'targets': {**own, **lost}}}
    return day


def rewrite(path, change):
    p = os.path.join(ROOT, path); was = json.load(open(p, encoding='utf-8')); now = change(was)
    if now != was:
        packs.write(p, now)
        print('changed', path)


ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
ap.add_argument('id'); ap.add_argument('--name', required=True); ap.add_argument('--room', nargs='?', const='', metavar='ID'); ap.add_argument('--paint', action='store_true')
ap.add_argument('--body', default='jolly', metavar='ID', help='a character with a model of its own to begin from')
a = ap.parse_args()
if a.paint and a.room is not None:
    raise SystemExit('--paint keeps the shape of the shipped room, --room is for another: one of them')
room = a.id if a.paint else 'diorama' if a.room is None else a.room or a.id
for name in (a.id, room):
    if not re.fullmatch('[a-z0-9][a-z0-9-]*', name):
        raise SystemExit(f'an id is a-z, 0-9 and -, not {name}')
if not re.fullmatch('[a-z0-9][a-z0-9-]*', a.body) or a.body == a.id or not all(os.path.exists(os.path.join(ROOT, p)) for p in (f'app/packs/characters/{a.body}/{a.body}.glb', f'assets/studio/figures/{a.body}.py')):
    raise SystemExit(f'--body {a.body}: no character that ships with a model of its own')
base = json.load(open(os.path.join(ROOT, 'app/instances/jolly.json'), encoding='utf-8'))
its = {'character': f'../packs/characters/{a.id}/pack.json', 'room': f'../packs/rooms/{room}/pack.json',
       'behavior': f'../packs/behaviors/{a.id}-day/pack.json', 'memory': f'../packs/memories/{a.id}-diary/pack.json'}
had = instance(a.id)
put(f'app/instances/{a.id}.json', {**base, 'name': a.name, 'title': f'{a.name}の部屋', 'packs': its, 'ui': {**base['ui'], 'closer': f'{a.name}に寄る'}})
put(f'app/packs/characters/{a.id}/pack.json', {'id': a.id, 'extends': f'../{a.body}/pack.json'})
put(f'app/packs/behaviors/{a.id}-day/pack.json', {'id': f'{a.id}-day', 'extends': '../everyday/pack.json'})
put(f'app/packs/memories/{a.id}-diary/pack.json', {'id': f'{a.id}-diary', 'memories': [], 'keepsakes': []})
put(f'assets/studio/figures/{a.id}.py', FIGURE.format(name=a.name, body=a.body))
if a.paint:
    put(f'app/packs/rooms/{room}/pack.json', {'id': room, 'extends': '../diorama/pack.json', 'materials': {}})
elif a.room is not None and os.path.exists(os.path.join(ROOT, f'app/packs/rooms/{room}')):
    print('moves in', f'app/packs/rooms/{room}' + (', which only paints another: delete it first for a room to rebuild' if 'extends' in packed(f'rooms/{room}') else ''))
elif a.room is not None:
    if copy('assets/studio/rooms/diorama', f'assets/studio/rooms/{room}'):
        # the quilt and the blanket fall over the body of who lives here
        for name in ('bedding', 'cozy'):
            p = os.path.join(ROOT, f'assets/studio/rooms/{room}/{name}.py'); s = open(p, encoding='utf-8').read()
            with open(p, 'w', encoding='utf-8') as f:
                f.write(s.replace("'figures.jolly'", f"'figures.{a.id}'"))
    if copy('app/packs/rooms/diorama', f'app/packs/rooms/{room}'):
        rewrite(f'app/packs/rooms/{room}/pack.json', lambda s: {**s, 'id': room})
if a.paint or a.room is not None:
    has = {k for k, v in pack(f'rooms/{room}')['targets'].items() if v is not None}
    path = f'app/packs/behaviors/{a.id}-day/pack.json'
    rewrite(path, lambda s: quiet(s, has))
    mute = sorted({k for g in ('interactions', 'reactions') for k, v in packed(f'behaviors/{a.id}-day').get(g, {}).get('targets', {}).items() if v is None and k in has})
    if mute:
        print('silent ', ', '.join(mute), f'though the room has it: it is null in {path}')
    rewrite(f'app/instances/{a.id}.json', lambda s: {**s, 'packs': {**s['packs'], 'room': its['room']}})
fit(a.id, had)
print(f'open    index.html?instance={a.id}')
