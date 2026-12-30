"""Puts together the room that was picked on the setup page, from the line the page gives.

    python3 scripts/pick_room.py duck --name あひる '[jolly-room room=diorama colors=retro chair=wood shelf=white]'
    python3 scripts/pick_room.py duck '[jolly-room colors=retro floor=herring:#3a3a3c wall=#cfe3da seat=leather]'      single things besides
    python3 scripts/pick_room.py duck '[jolly-room chair=round]'      later: only what is named changes
    python3 scripts/pick_room.py duck '[jolly-room picture=wave]'     the picture on the wall; for one of your own scripts/wall_picture.py
    python3 scripts/pick_room.py                                      what there is to pick from

In quotes: the shell takes [ ] for its own. Words around the brackets do not matter. Nothing is written if one of the picks is not there.
Furniture needs numpy and Pillow. colors=basic is the room as it ships.
A line with colors= tells of all colours: what was picked for a single thing before, and is not in it, goes back to that set.
Without it only what is named changes, and seat=#445566 keeps the leather. What was picked and painted is noted in picked.json beside the
room's pack.json; what is written otherwise in the pack was changed by hand, and stays until that thing is picked for again."""
import argparse
import json
import os
import re
import struct
import subprocess
import sys

import packs

ROOT = os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
ROOMS = ('diorama', 'attic', 'loft', 'glass')
BASIC = 'basic'
WORD = '[a-z0-9][a-z0-9-]*'
HEX = '#[0-9a-f]{6}'


def read(path):
    with open(f'{ROOT}/{path}', encoding='utf-8') as f:
        return json.load(f)


def choices(room):
    """({slot: pieces}, {id of colours: what they are}, the materials of the furniture, the places to colour one by one) that a room can take.
    One table of colours and one of places serve all rooms: a place is offered where the shape of the room is made of it."""
    at = f'app/packs/furniture/{room}/index.json'
    if not all(os.path.exists(f'{ROOT}/{n}') for n in (at, f'app/packs/rooms/{room}/room.glb')):
        return {}, {}, {}, {'follow': {}, 'places': {}}
    index, says = read(at), read('app/packs/furniture/places.json')
    made = {m['name'] for m in shape_of(room)['materials']}
    here = lambda of: {**of, **{n: of[k] for n, k in says['like'].items() if k in of and n in made}}
    colors = {k: {**c, **{h: here(c[h]) for h in ('colors', 'surfaces') if h in c}} for k, c in read('app/packs/furniture/colors.json').items()}
    places = {k: p if 'slot' in p else {**p, 'materials': [n for n in p['materials'] if n in made]} for k, p in says['places'].items()}
    return ({k: list(s['pieces']) for k, s in index['slots'].items()}, {BASIC: {'colors': {}}, **colors}, index['materials'],
            {'follow': says['follow'], 'places': {k: p for k, p in places.items() if p['materials']}})


def shape_of(room):
    """What the room.glb of a room says of itself."""
    with open(f'{ROOT}/app/packs/rooms/{room}/room.glb', 'rb') as f:
        head = f.read(20)
        return json.loads(f.read(struct.unpack('<I', head[12:16])[0]))


def furniture_of(room):
    """(kind, layout) of the furniture that the shape of a room is made for; (None, None) where it takes none."""
    says = shape_of(room)['asset'].get('extras', {})
    return says.get('furniture'), says.get('layout')


def lies_on(room):
    """Which room of the kit a room is, extends, or is a copy of; None for one of another making."""
    if room in ROOMS:
        return room
    own = read(f'app/packs/rooms/{room}/pack.json')
    if 'extends' in own:
        return next((r for r in ROOMS if own['extends'] == f'../{r}/pack.json'), None)
    of = furniture_of(room)[0] if os.path.exists(f'{ROOT}/app/packs/rooms/{room}/room.glb') else None
    return of if of in ROOMS else None


def picks(text):
    """{'room': 'loft', ...} from the text that was pasted."""
    lines = re.findall(r'\[jolly-room\s([^\[\]]*)\]', text)
    if len(lines) != 1:
        raise SystemExit(f'one [jolly-room …] is needed, and there {"is none" if not lines else f"are {len(lines)}"}: ask for the whole text of the page again')
    out = {}
    for w in lines[0].split():
        m = re.fullmatch(rf'({WORD})=({WORD}|{HEX}|{WORD}:{HEX})', w, re.I)
        if not m or m[1] in out:
            raise SystemExit(f'{w}: {"named twice" if m else "not of the form chair=wood"}; ask for the whole text of the page again')
        out[m[1]] = m[2].lower() if '#' in m[2] else m[2]
    return out


def lacking(want, slots, colors, places, room):
    """What was picked and is not there, a line each, with what there is instead."""
    there = {**({'colors': list(colors)} if colors else {}), **slots}
    for k, v in want.items():
        if k in places:
            surface, has, plain = v.split(':')[0], places[k]['surfaces'], places[k].get('hung')
            if (not surface.startswith('#') and surface not in has) or (plain and '#' in v):
                yield f'{k}={v}: there is {", ".join([*has, *([] if plain else ["a colour like #cfe3da"])])}'
        elif k not in there:
            yield f'{k}={v}: the room {room} has no choice of {k}' + (f'; there is {", ".join([*there, *places])}' if there else '')
        elif v not in there[k]:
            yield f'{k}={v}: there is {", ".join(there[k])}'


def dressed(palette, tints, chosen, places):
    """{material: all that was picked for it}: a set of colours with single things picked over it. chosen: {slot: piece} in the room."""
    out = {n: {**({'color': palette['colors'][n]} if n in palette['colors'] else {}), **palette.get('surfaces', {}).get(n, {})}
           for n in dict.fromkeys([*palette['colors'], *palette.get('surfaces', {})])}
    for k, v in tints.items():
        place, (surface, _, color) = places['places'][k], v.partition(':')
        if surface.startswith('#'):
            surface, color = '', surface
        for n in of_place(place, chosen):
            was = out.get(n, {})
            if surface:
                was = {**({'color': was['color']} if 'color' in was else {}), **{a: b for a, b in place['surfaces'][surface].items() if a != 'name'}}
            out[n] = {**was, **({'color': color} if color else {})}
    return {**out, **{n: out[of] for n, of in places['follow'].items() if of in out}}


def halves(v):
    """(surface, colour) of what is picked for a thing; '' for the one that is not named."""
    return ('', v) if (v or '').startswith('#') else tuple((v or '').partition(':')[::2])


def both(was, now):
    """What was picked for a thing, with the half that is not named now kept: the surface, or the colour."""
    (a, b), (c, d) = halves(was), halves(now)
    return ':'.join(x for x in (c or a, d or b) if x)


def of_place(place, chosen):
    """The materials a place is made of, with the furniture that stands in the room."""
    return place['materials'] if 'slot' not in place else place['materials'].get(chosen.get(place['slot']), [])


def painted(own, table, furniture, was, now, asked):
    """(the materials of a pack, what of them was painted) with now picked. was: what was painted before; asked: {(name, 0 for the
    surface or 1 for the colour)} that this line picks for. The colour and the surface of a thing each stay if they were changed by hand and nothing else was asked for."""
    out, note, nothing = dict(own), {}, object()
    for n in dict.fromkeys([*was, *now]):
        if n not in table and n not in own:
            continue
        # a material that only the furniture brings has no table below it to fall back on
        base, have, old, new = {} if n in table else furniture.get(n, {}), own.get(n, {}), was.get(n, {}), now.get(n, {})
        made, done = {}, {}
        for half in (0, 1):
            of = lambda d: {k: v for k, v in d.items() if (k == 'color') == half}
            hand = {k: v for k, v in of(have).items() if v not in (old.get(k, nothing), base.get(k, nothing))}
            gone = [k for k in of(old) if k not in have]
            if (hand or gone) and (n, half) not in asked:
                made.update(of(have))
                done.update(of(old))     # so that it is still known for a change by hand at the next line
            else:
                made.update({**of(base), **hand, **of(new)})
                done.update(of(new))
        out = {**{k: v for k, v in out.items() if k != n}, **({n: made} if made else {})} if made != have else out
        note = {**note, **({n: done} if done else {})}
    return out, note


def standing(room, slots, base):
    """{slot: piece} that stand in a room."""
    at = f'app/packs/rooms/{room}/light/light.json'
    index = f'app/packs/furniture/{base}/index.json'
    first = {k: s['default'] for k, s in read(index)['slots'].items()} if slots else {}
    return {**first, **(read(at).get('furniture', {}) if os.path.exists(f'{ROOT}/{at}') else {})}


def living(who):
    """The room somebody lives in, or None."""
    at = f'app/instances/{who}.json'
    return os.path.basename(os.path.dirname(read(at)['packs']['room'])) if os.path.exists(f'{ROOT}/{at}') else None


def home(who, room):
    """(id, whether it is new) of the room of its own that lies on `room`: another when the first lies on something else, so that nothing
    made in it is lost."""
    for r in dict.fromkeys([living(who), who, f'{who}-{room}']):
        if r is None or r in ROOMS:
            continue
        if not os.path.exists(f'{ROOT}/app/packs/rooms/{r}/pack.json'):
            return r, True
        if lies_on(r) == room:
            return r, False
    raise SystemExit(f'{who} and {who}-{room} are rooms of another making: change them by hand, or pick for a new id')


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('id', nargs='?'); ap.add_argument('text', nargs='*'); ap.add_argument('--name'); ap.add_argument('--body')
    a = ap.parse_args()
    if not a.id:
        for r in ROOMS:
            slots, colors, _, places = choices(r)
            if not slots:
                continue
            print(f'room={r}', *(f'   {k}= {" ".join(v)}' for k, v in {**({'colors': colors} if colors else {}), **slots, **{k: [*p['surfaces'], *([] if p.get('hung') else ['#colour', *(f'{x}:#colour' for x in list(p['surfaces'])[:1])])] for k, p in places['places'].items()}}.items()), sep='\n')
        return
    if not re.fullmatch(WORD, a.id) or a.id in ROOMS:
        raise SystemExit(f'{a.id}: an id is a-z, 0-9 and -, and not the name of a room of the kit')
    want = picks(' '.join(a.text))
    made = os.path.exists(f'{ROOT}/app/instances/{a.id}.json')
    if not made and not a.name:
        raise SystemExit(f'{a.id} is new: say its name with --name')
    if made and lies_on(living(a.id)) is None:
        raise SystemExit(f'nothing was changed: {a.id} lives in app/packs/rooms/{living(a.id)}, a room of its own making, which a pick would leave. '
                         f'Change that room by hand, or leave it first: python3 scripts/start_instance.py {a.id} --name … --room diorama')
    room = want.pop('room', None) or (lies_on(living(a.id)) if made else None)
    there = [r for r in ROOMS if os.path.exists(f'{ROOT}/app/packs/rooms/{r}/pack.json')]
    if room not in there:
        raise SystemExit(f'room={room or "?"}: there is {", ".join(there)}')
    slots, colors, furniture, places = choices(room)
    wrong = list(lacking(want, slots, colors, places['places'], room))
    if wrong:
        raise SystemExit('\n'.join(['nothing was changed', *wrong]))
    theme = want.pop('colors', None)
    tints = {k: want.pop(k) for k in list(want) if k in places['places']}
    if want:
        try:
            import furnish
        except ImportError as e:
            raise SystemExit(f'nothing was changed: {e.name} is missing. pip install numpy pillow') from None
    mine, fresh = home(a.id, room)
    if want:
        shape = mine if os.path.exists(f'{ROOT}/app/packs/rooms/{mine}/room.glb') else room
        if furniture_of(shape) != (room, read(f'app/packs/furniture/{room}/index.json')['layout']):
            raise SystemExit(f'nothing was changed: the furniture does not fit the light of app/packs/rooms/{shape}, which is of another version of the kit or was rebuilt. '
                             'See 家具を選ぶ in .claude/skills/new-room/references/room.md')
    if 'picture' in tints and not fresh and 'picture' not in packs.made_of(f'{ROOT}/app/packs/rooms/{mine}/pack.json'):
        raise SystemExit(f'nothing was changed: {mine} has the shape of an earlier kit, whose wall has no picture of its own: see 絵と写真を自分の子にする in .claude/skills/new-room/references/textures.md')
    if want:
        furnish.plan(shape, want, f'{ROOT}/app')
    path = f'{ROOT}/app/packs/rooms/{mine}/pack.json'
    # a picture of one's own goes along to another room
    hung = read(f'app/packs/rooms/{living(a.id)}/pack.json').get('materials', {}).get('picture', {}) if made else {}
    hung = hung if hung.get('map', '').startswith('picture_of_') else {}
    if fresh:
        os.makedirs(os.path.dirname(path), exist_ok=True)
        packs.write(path, {'id': mine, 'extends': f'../{room}/pack.json', 'materials': {'picture': hung} if hung and 'picture' in packs.made_of(f'{ROOT}/app/packs/rooms/{room}/pack.json') else {}})
    if hung and read(f'app/packs/rooms/{mine}/pack.json').get('materials', {}).get('picture', {}).get('map') != hung['map']:
        print(f'the picture of its own stays in {living(a.id)}: scripts/wall_picture.py hangs it here, if the wall has one')
    name = a.name or read(f'app/instances/{a.id}.json')['name']
    start = subprocess.run([sys.executable, f'{ROOT}/scripts/start_instance.py', a.id, '--name', name, '--room', mine, *(['--body', a.body] if a.body else [])], capture_output=True, text=True)
    if start.returncode:
        raise SystemExit(start.stdout + start.stderr)
    for l in start.stdout.splitlines():
        if l.startswith(('silent', 'size')):
            print(l)
    if want:
        furnish.furnish(mine, want, f'{ROOT}/app')
    own = read(f'app/packs/rooms/{mine}/pack.json')
    has = own.get('materials', {})
    note = f'app/packs/rooms/{mine}/picked.json'
    last = read(note) if os.path.exists(f'{ROOT}/{note}') else {'colors': BASIC, 'tints': {}, 'painted': {}}
    told = {k: v for k, v in last['tints'].items() if k in places['places']}
    now, named = theme or last['colors'], tints
    tints = tints if theme else {**told, **{k: both(told.get(k), v) for k, v in tints.items()}}
    if colors:
        stand = standing(mine, slots, room)
        table = read(f'app/packs/rooms/{mine if "extends" not in own else room}/materials.json')
        look = dressed(colors.get(now, colors[BASIC]), tints, stand, places)
        asked = {(n, i) for k, v in named.items() for i, h in enumerate(halves(v)) if h and (not theme or h != halves(told.get(k))[i]) for n in of_place(places['places'][k], stand)}
        asked |= {(n, i) for n, of in places['follow'].items() for i in (0, 1) if (of, i) in asked} | ({(n, i) for n in look for i in (0, 1)} if now != last['colors'] else set())
        paint, done = painted(has, table, furniture, last['painted'], look, asked)
        if paint != has:
            packs.write(path, {**own, 'materials': paint})
        if {'colors': now, 'tints': tints, 'painted': done} != last:
            packs.write(f'{ROOT}/{note}', {'colors': now, 'tints': tints, 'painted': done})
        if set(told) - set(tints):
            print(f'back to the set of colours, as the line names colors= and not these: {", ".join(k for k in told if k not in tints)}')
    print(f'{a.id}: room={room}', *([f'colors={now}'] if colors else []), *(f'{k}={v}' for k, v in {**want, **tints}.items()), f'  in app/packs/rooms/{mine}')


if __name__ == '__main__':
    main()
