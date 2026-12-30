"""How the tools write a pack: what fits on a line stays on it, so that a person can read the file and a diff shows what changed.

    python3 scripts/packs.py FILE.json ...        writes the file that way"""
import json
import os
import sys

WIDTH = 150
BODY = 0.95   # the size of body for the quilt of a room that says no "bedFor", and of an instance that says no "characterScale"

# How a pack is laid on the pack it extends; app/js/core/overlay.js does the same and says what each sign means.
BY_ID = ('activities', 'activities.ways', 'interactions.character', 'interactions.targets.*', 'reactions.character', 'reactions.targets.*', 'memories', 'keepsakes', 'people', 'outings.places', 'outings.places.finds', 'birds.kinds')
IN_FRONT = ('reactions.character', 'reactions.targets.*')
BY_WORDS = ('lines', 'skip', 'protected', 'activities', 'at', 'roomState', 'requires', 'after', 'uses', 'parts', 'about', 'anniversary', 'season', 'weather', 'mood', 'seat', 'lie', 'stand', 'can', 'near')
# lists of words only here: the same names are tables elsewhere (reactions.leave)
WORDS_AT = ('outings.home', 'outings.places.leave', 'outings.places.finds.back', 'outings.places.stories', 'birds.kinds.notice', 'parcels.knock', 'parcels.guess', 'parcels.open', 'keepsakes.parcel.open')


def signed(k):
    return len(k) > 1 and k[-1] in '+-'


def rule(path, entries):
    """(name of an entry or None, whether new ones go in front, what an entry lacks without a name); None where a list takes no sign."""
    key, at, any_ = path[-1], '.'.join(path), '.'.join(path[:-1]) + '.*'
    table = at if at in BY_ID else any_ if any_ in BY_ID else None
    got = lambda x, k: x.get(k) if isinstance(x, dict) else None
    if table:
        return lambda x: got(x, 'id'), table in IN_FRONT, 'id'
    if key == 'pick':
        return lambda x: x[0] if isinstance(x, list) and x else None, False, 'a name first'
    if key in ('linger', 'layers'):
        return lambda x: got(x, 'clip'), False, 'clip'
    if at == 'autonomy.choices':
        return lambda x: x if isinstance(x, str) else f"{x['activity']}/{x.get('way')}" if got(x, 'activity') else None, False, 'activity and way'
    if key in ('label', 'close'):
        return None, True, None
    if at == 'day.must' or key == 'prefer':
        return None, False, None
    if key == 'clip':
        return (lambda x: x, False, None) if all(isinstance(x, str) for x in entries) else (None, True, None)
    if key in BY_WORDS or at in WORDS_AT:
        return lambda x: x if isinstance(x, str) else got(x, 'text'), False, 'text'
    return None


def listed(v):
    return v if isinstance(v, list) else [v]


def sign(out, key, value, path):
    name, adds = key[:-1], key[-1] == '+'
    at = [*path, name]
    where = '.'.join(at)
    if not adds and name not in out:
        return
    below = listed(out[name]) if name in out else []
    how = rule(at, below + (listed(value)))
    if not how:
        raise ValueError(f'{where}: "{key}" is not for this list; write "{name}" whole')
    of, front, needs = how
    if not isinstance(value, list):
        raise ValueError(f'{where}: "{key}" takes a list')
    if not adds:
        if not of:
            raise ValueError(f'{where}: its entries have no names to take out; write "{name}" whole')
        out[name] = [x for x in below if of(x) is None or of(x) not in value]
        return
    entries, fresh, done = list(below), [], set()
    for entry in value:
        word = of(entry) if of else None
        if of and word is None:
            raise ValueError(f'{where}: an entry of "{key}" has no {needs}')
        i = next((i for i, x in enumerate(entries) if of(x) == word), -1) if of else -1
        if isinstance(entry, list):
            # one move may stand there several times, each under its own condition: they change together
            if word in done:
                continue
            done.add(word)
            mine = [x for x in value if of(x) == word]
            if i < 0:
                fresh += mine
            else:
                entries = [*entries[:i], *mine, *(x for x in entries[i:] if of(x) != word)]
            continue
        if i < 0:
            fresh.append(lay({}, entry, at) if isinstance(entry, dict) else entry)
        elif isinstance(entry, dict) and isinstance(entries[i], dict):
            entries[i] = lay(entries[i], entry, at)
        elif not (needs == 'text' and isinstance(entry, str)):
            entries[i] = entry
    out[name] = fresh + entries if front else entries + fresh


def has_sign(v):
    return isinstance(v, dict) and any(signed(k) or has_sign(w) for k, w in v.items())


def resolve(own):
    """A pack that extends none, with its own signs worked out."""
    return lay({}, own) if has_sign(own) else own


def lay(base, over, path=()):
    """over laid on base; neither is changed."""
    out = dict(base)
    for k, v in sorted(over.items(), key=lambda kv: 0 if not signed(kv[0]) else 1 if kv[0][-1] == '-' else 2):
        if signed(k):
            sign(out, k, v, list(path))
        elif v is None:
            out.pop(k, None)
        elif isinstance(v, dict) and isinstance(base.get(k), dict):
            out[k] = lay(base[k], v, [*path, k])
        else:
            out[k] = lay({}, v, [*path, k]) if has_sign(v) else v
    return out


def list_signs(below, now, path):
    """"key-" and "key+" that turn the list below into now, or None where only the whole list can say it."""
    how = rule(path, below + now)
    if not how or not how[0]:
        return None
    of, _, needs = how
    names = ('activity', 'way') if needs == 'activity and way' else (needs,)
    was, words = [of(x) for x in below], [of(x) for x in now]
    if None in was + words or len(set(was)) < len(was) or len(set(words)) < len(words):
        return None
    if not set(was) & set(words):
        return None         # another list altogether: what is added below later is not for it
    had, add = dict(zip(was, below)), []
    for word, x in zip(words, now):
        if word not in had:
            add.append(x)
        elif had[word] != x:
            add.append({**{k: x[k] for k in names if k in x}, **diff(had[word], x, path)} if isinstance(x, dict) and isinstance(had[word], dict) else x)
    key, gone = path[-1], [w for w in was if w not in words]
    signs = {**({f'{key}-': gone} if gone else {}), **({f'{key}+': add} if add else {})}
    return signs if lay({key: below}, signs, path[:-1]) == {key: now} else None


def diff(below, now, path=()):
    """The least to lay over below to have now."""
    out = {k: None for k in below if k not in now}
    for k, v in now.items():
        b = below.get(k)
        if k in below and b == v:
            continue
        if isinstance(b, dict) and isinstance(v, dict):
            out[k] = diff(b, v, [*path, k])
            continue
        signs = list_signs(b, v, [*path, k]) if isinstance(b, list) and isinstance(v, list) else None
        out.update({k: v} if signs is None else signs)
    return out


def edited(own, below, now, path=()):
    """What a pack that says own on below has to say to have now: what does not change stays as it is written."""
    was, least, none, out = lay(below, own, path), diff(below, now, path), object(), {}
    for k in dict.fromkeys(k[:-1] if signed(k) else k for k in [*own, *least]):
        if was.get(k, none) != now.get(k, none) and all(isinstance(v, dict) for v in (own.get(k), below.get(k, {}), now.get(k))):
            out[k] = edited(own[k], below.get(k, {}), now[k], [*path, k])
        else:
            said = own if was.get(k, none) == now.get(k, none) else least
            out.update({n: said[n] for n in (k, f'{k}-', f'{k}+') if n in said})
    return out if lay(below, out, path) == now else least


def read(path):
    """A pack.json with what it extends laid under it."""
    with open(path, encoding='utf-8') as f:
        own = json.load(f)
    low = own.pop('extends', None)
    own.pop('preset', None)     # for the page: this file is the kit's
    if low:
        return lay(read(os.path.normpath(os.path.join(os.path.dirname(path), low))), own)
    return resolve(own)


def quilt(path):
    """(the size of body the night's quilt of a room lies over, the folder of the room where that quilt is one an earlier kit left
    behind, else None). The quilt is in the shape of the room, so the "bedFor" is that of the nearest pack with a "glb" of its own:
    one that such a pack does not say itself is not of its quilt."""
    with open(path, encoding='utf-8') as f:
        own = json.load(f)
    below = os.path.normpath(os.path.join(os.path.dirname(path), own['extends'])) if 'extends' in own else None
    if below and 'glb' not in own:
        return quilt(below)
    size = own.get('bedFor', BODY)
    left = below is not None and 'bedFor' not in own and quilt(below)[0] != BODY
    return size, os.path.basename(os.path.dirname(os.path.abspath(path))) if left else None


def made_of(path):
    """The names of the materials in the shape of a room: that of its pack.json, or of the one it extends."""
    with open(path, encoding='utf-8') as f:
        own = json.load(f)
    at = lambda name: os.path.normpath(os.path.join(os.path.dirname(path), name))
    if 'glb' not in own:
        return made_of(at(own['extends'])) if 'extends' in own else set()
    with open(at(own['glb']), 'rb') as f:
        head = f.read(20)
        return {m['name'] for m in json.loads(f.read(int.from_bytes(head[12:16], 'little')))['materials']}


def line(v):
    if isinstance(v, dict):
        return '{ ' + ', '.join(f'{json.dumps(k, ensure_ascii=False)}: {line(x)}' for k, x in v.items()) + ' }' if v else '{}'
    if isinstance(v, list):
        return '[' + ', '.join(line(x) for x in v) + ']'
    return json.dumps(v, ensure_ascii=False)


def text(v, depth=0, used=0):
    if not isinstance(v, (dict, list)) or not v or depth and used + len(line(v)) <= WIDTH:
        return line(v)
    pad, end = ' ' * (depth + 1), '\n' + ' ' * depth
    if isinstance(v, dict):
        return '{\n' + ',\n'.join(f'{pad}{json.dumps(k, ensure_ascii=False)}: {text(x, depth + 1, depth + len(k) + 5)}' for k, x in v.items()) + end + '}'
    return '[\n' + ',\n'.join(pad + text(x, depth + 1, depth + 1) for x in v) + end + ']'


def write(path, value):
    with open(path, 'w', encoding='utf-8') as f:
        f.write(text(value) + '\n')


if __name__ == '__main__':
    for name in sys.argv[1:]:
        with open(name, encoding='utf-8') as f:
            value = json.load(f)
        write(name, value)
