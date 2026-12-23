"""What a behaviour pack says once everything it extends is read in, and how to leave something out of it. Paths are told
from the pack's top.

    python3 scripts/behavior_pack.py duck-day lines [WORD ...]           every line the character can say (with one of the words)
    python3 scripts/behavior_pack.py duck-day without fishing relax/guitar window/starFish window/fishMime

`without` takes activities, single ways as activity/way, or errands (photos: a look at the memories; dust) out of the
pack: with their buttons, whims, moods, motion and place in the day. It writes the pack; commit before. A list replaces the whole list of the pack below, so those it touches
are written out in full."""
import argparse
import json
import os
import re
import sys

import packs

APP = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'app')
PACKS, INSTANCES = os.path.join(APP, 'packs', 'behaviors'), os.path.join(APP, 'instances')


def laid(low, top):
    if not isinstance(top, dict):
        return top
    out = dict(low) if isinstance(low, dict) else {}
    for k, v in top.items():
        if v is None:
            out.pop(k, None)
        else:
            out[k] = laid(out.get(k), v)
    return out


def read(path):
    own = json.load(open(path, encoding='utf-8'))
    low = own.pop('extends', None)
    return laid(read(os.path.normpath(os.path.join(os.path.dirname(path), low))), own) if low else own


def said(v, path=''):
    if isinstance(v, dict):
        for k, w in v.items():
            yield from said(w, f'{path}.{k}' if path else k)
    elif isinstance(v, list):
        for i, w in enumerate(v):
            yield from said(w, f'{path}[{w.get("id", i) if isinstance(w, dict) else i}]')
    elif isinstance(v, str) and re.search('[^\x00-\x7f]', v):
        yield path, v


def without(pack, names):
    """The entries to lay over the pack so that it has none of the names."""
    acts = {a['id']: {w['id'] for w in a.get('ways', [])} for a in pack['activities']}
    whole, ways, trips = set(), set(), set()
    errands = pack.get('motion', {}).get('errands', {})
    for n in names:
        a, _, w = n.partition('/')
        if n in errands:
            trips.add(n)
            continue
        if a not in acts or w and w not in acts[a]:
            sys.exit(f'{n} is not in the pack; there are ' + ', '.join(f'{k}/{x}' if x else k for k in acts for x in (sorted(acts[k]) or [''])) + '; errands ' + ', '.join(errands))
        if w:
            ways.add((a, w))
        else:
            whole.add(a)
    whole |= {a for a in acts if acts[a] and all((a, w) in ways for w in acts[a])}

    def thin(v):
        """v without what is out. An entry of a list that holds only while something out goes on goes with it: Nowhere."""
        if isinstance(v, list):
            if v and isinstance(v[0], str) and v[0] in trips:
                return Nowhere                               # a pick: [errand, weight]
            return [q for q in map(thin, v) if q is not Nowhere]
        if not isinstance(v, dict):
            return v
        if isinstance(v.get('errand'), str) and v['errand'] in trips or v.get('activity') in whole or (v.get('activity'), v.get('way')) in ways:
            return Nowhere
        new = {}
        for k, w in v.items():
            if k in ('activities', 'skip', 'requires', 'after', 'protected') and isinstance(w, list) and w and all(isinstance(x, str) for x in w):
                new[k] = [x for x in w if x not in whole]
                if k == 'activities' and not new[k]:
                    return Nowhere
            else:
                new[k] = thin(w)
                if new[k] is Nowhere:
                    if k == 'when':
                        return Nowhere
                    del new[k]
        return new
    now = thin({k: v for k, v in pack.items() if k != 'activities'})
    now['activities'] = [{**thin(a), **({'ways': [thin(w) for w in a['ways'] if (a['id'], w['id']) not in ways]} if a.get('ways') else {})} for a in pack['activities'] if a['id'] not in whole]
    for k in trips:
        del now['motion']['errands'][k]
    menus = now.get('interactions', {}).get('targets', {})
    for k in [k for k in menus if menus[k] == [] and pack['interactions']['targets'][k]]:
        del menus[k]
    for path in (('day', 'choices'), ('motion', 'activities'), ('reactions', 'arrive'), ('reactions', 'leave'), ('moods', 'activityBuffs')):
        t = now
        for k in path:
            t = t.get(k, {})
        for k in [k for k in t if k in whole or tuple(k.partition('/')[::2]) in ways or k.partition('/')[0] in whole]:
            del t[k]
    # what only the ways that are out did or gave
    before, after = set(words_of(pack)), set(words_of(now))
    for t in (now.get('reactions', {}).get('actions', {}), now.get('moods', {}).get('buffs', {})):
        for k in [k for k in t if k in before and k not in after]:
            del t[k]
    return change(pack, now), whole


def named_in(v, whole, path=''):
    """Where the lists of activities in v name one that is out: path, what is left of the list."""
    if isinstance(v, dict):
        for k, w in v.items():
            at = f'{path}.{k}' if path else k
            if k == 'activities' and isinstance(w, list) and whole & {x for x in w if isinstance(x, str)}:
                yield at, [x for x in w if x not in whole]
            else:
                yield from named_in(w, whole, at)
    elif isinstance(v, list):
        for i, w in enumerate(v):
            yield from named_in(w, whole, f'{path}[{i}]')


def elsewhere(name, whole):
    """The same in the instances that use the pack, their characters and their memories."""
    for f in sorted(os.listdir(INSTANCES)):
        path = os.path.join(INSTANCES, f)
        inst = json.load(open(path, encoding='utf-8')) if f.endswith('.json') else {}
        there = lambda k: os.path.normpath(os.path.join(INSTANCES, inst['packs'][k]))
        if 'behavior' in inst.get('packs', {}) and os.path.basename(os.path.dirname(there('behavior'))) == name:
            yield from ((path, *q) for q in named_in(inst, whole))
            for k in {'character', 'memory'} & set(inst['packs']):
                yield from ((there(k), *q) for q in named_in(read(there(k)), whole))


Nowhere = object()


def words_of(v):
    if isinstance(v, dict):
        for w in v.values():
            yield from words_of(w)
    elif isinstance(v, list):
        for w in v:
            yield from words_of(w)
    elif isinstance(v, str):
        yield v


def change(a, b):
    """What to lay over a to have b."""
    return {k: None if k not in b else change(a[k], b[k]) if isinstance(a[k], dict) and isinstance(b[k], dict) else b[k] for k in a if a[k] != b.get(k)}


def over_own(own, over):
    """The pack's own file with the entries written in; a null stays, for what a pack below has."""
    return {**own, **{k: over_own(own.get(k) or {}, v) if isinstance(v, dict) else v for k, v in over.items()}}


ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
ap.add_argument('pack'); ap.add_argument('do', choices=('lines', 'without')); ap.add_argument('words', nargs='*')
a = ap.parse_args()
sys.stdout.reconfigure(errors='backslashreplace')   # a line may hold an emoji that the terminal's encoding has not
file = os.path.join(PACKS, a.pack, 'pack.json')
pack = read(file)
if a.do == 'lines':
    for path, text in said({k: v for k, v in pack.items() if k != 'roles'}):
        if not a.words or any(w in text for w in a.words):
            print(f'{path}\t{text}')
elif not a.words:
    sys.exit('without what? ' + ' '.join(x['id'] for x in pack['activities']))
else:
    over, whole = without(pack, a.words)
    own = json.load(open(file, encoding='utf-8'))
    # a null takes a thing away from the pack below; where there is none, the thing itself goes
    packs.write(file, over_own(own, over) if 'extends' in own else laid(own, over))
    print(f'{os.path.relpath(file)} leaves out {", ".join(a.words)}')
    for path, at, left in dict.fromkeys((p, q, json.dumps(l)) for p, q, l in elsewhere(a.pack, whole)):
        print(f'see to it: {os.path.relpath(path)}: {at} names what is out; make it {left}' + (', or take the whole entry out' if left == '[]' else ''))
