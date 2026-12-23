"""The files a new character's room begins with. Everything runs at once with Jolly's body in the shipped room, and is then changed piece by piece.

    python3 scripts/start_instance.py duck --name あひる            a character of its own in the shipped room
    python3 scripts/start_instance.py duck --name あひる --room     and a room of its own, a copy to rebuild
    python3 scripts/start_instance.py duck --name あひる --room pond   the same, the room under another name; one that exists is moved into

The second and third may follow the first. Nothing that exists is overwritten, but the instance is pointed at the room. Ids are a-z, 0-9 and -."""
import argparse
import json
import os
import re
import shutil

import packs

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
FIGURE = '''"""{name}. Metres before the instance's scale; what is not named here is Jolly's (figures/jolly.py, figures/bear.py for more)."""
import copy

from figures import jolly


def spec():
    s = copy.deepcopy(jolly.spec())
    return s
'''


def put(path, data):
    p = os.path.normpath(os.path.join(ROOT, path))
    if os.path.exists(p):
        print('kept   ', path)
        return
    os.makedirs(os.path.dirname(p), exist_ok=True)
    with open(p, 'w') as f:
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


def rewrite(path, change):
    p = os.path.join(ROOT, path); was = json.load(open(p)); now = change(was)
    if now != was:
        packs.write(p, now)
        print('changed', path)


ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
ap.add_argument('id'); ap.add_argument('--name', required=True); ap.add_argument('--room', nargs='?', const='', metavar='ID')
a = ap.parse_args()
room = 'diorama' if a.room is None else a.room or a.id
for name in (a.id, room):
    if not re.fullmatch('[a-z0-9][a-z0-9-]*', name):
        raise SystemExit(f'an id is a-z, 0-9 and -, not {name}')
base = json.load(open(os.path.join(ROOT, 'app/instances/jolly.json')))
its = {'character': f'../packs/characters/{a.id}/pack.json', 'room': f'../packs/rooms/{room}/pack.json',
       'behavior': f'../packs/behaviors/{a.id}-day/pack.json', 'memory': f'../packs/memories/{a.id}-diary/pack.json'}
put(f'app/instances/{a.id}.json', {**base, 'name': a.name, 'title': f'{a.name}の部屋', 'packs': its, 'ui': {**base['ui'], 'closer': f'{a.name}に寄る'}})
put(f'app/packs/characters/{a.id}/pack.json', {'id': a.id, 'extends': '../jolly/pack.json'})
put(f'app/packs/behaviors/{a.id}-day/pack.json', {'id': f'{a.id}-day', 'extends': '../everyday/pack.json'})
put(f'app/packs/memories/{a.id}-diary/pack.json', {'id': f'{a.id}-diary', 'memories': [], 'keepsakes': []})
put(f'assets/studio/figures/{a.id}.py', FIGURE.format(name=a.name))
if a.room is not None:
    if copy('assets/studio/rooms/diorama', f'assets/studio/rooms/{room}'):
        # the quilt and the blanket fall over the body of who lives here
        for name in ('bedding', 'cozy'):
            p = os.path.join(ROOT, f'assets/studio/rooms/{room}/{name}.py'); s = open(p).read()
            with open(p, 'w') as f:
                f.write(s.replace("'figures.jolly'", f"'figures.{a.id}'"))
    if copy('app/packs/rooms/diorama', f'app/packs/rooms/{room}'):
        rewrite(f'app/packs/rooms/{room}/pack.json', lambda s: {**s, 'id': room})
    rewrite(f'app/instances/{a.id}.json', lambda s: {**s, 'packs': {**s['packs'], 'room': its['room']}})
print(f'open    index.html?instance={a.id}')
