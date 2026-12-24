#!/usr/bin/env python3
"""Small copies of the large textures, which phones and tablets read: half the width and height.

    python3 scripts/half_textures.py        needs Pillow

Writes app/textures/half/, marks the sets in textures.json with "half", and notes in half/made.json what each copy was
made from, so that a picture changed without its copy is found. assets/studio/textures/prep.py runs this itself."""
import glob
import hashlib
import json
import os

from PIL import Image

TEXTURES = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'app', 'textures')
LARGE = 1024


def make(textures=TEXTURES):
    half = os.path.join(textures, 'half')
    os.makedirs(half, exist_ok=True)
    table_path = os.path.join(textures, 'textures.json')
    with open(table_path, encoding='utf-8') as f:
        table = json.load(f)
    notes_path = os.path.join(half, 'made.json')
    had = {}
    if os.path.exists(notes_path):
        with open(notes_path, encoding='utf-8') as f:
            had = json.load(f)
    paths = sorted(glob.glob(os.path.join(textures, '*.webp')))
    large = set()
    for path in paths:
        with Image.open(path) as im:
            if max(im.size) >= LARGE:
                large.add(os.path.basename(path).rsplit('_', 1)[0])
    made = {}
    for path in paths:
        name = os.path.basename(path)
        # a set is read small or not at all, so each of its pictures needs a copy
        if name.rsplit('_', 1)[0] not in large:
            continue
        with open(path, 'rb') as f:
            stamp = hashlib.sha1(f.read()).hexdigest()
        with Image.open(path) as im:
            made[name] = stamp
            to = os.path.join(half, name)
            if had.get(name) != stamp or not os.path.exists(to):
                im.resize((max(1, im.width // 2), max(1, im.height // 2)), Image.LANCZOS).save(to, 'WEBP', quality=90, alpha_quality=92, exact=True, method=6)
    for path in glob.glob(os.path.join(half, '*.webp')):
        if os.path.basename(path) not in made:
            os.remove(path)
    for name, entry in table.items():
        entry.pop('half', None)
        if name in large:
            entry['half'] = True
    with open(table_path, 'w', encoding='utf-8') as f:
        json.dump(table, f, indent=1, sort_keys=True)
    with open(notes_path, 'w', encoding='utf-8') as f:
        json.dump(made, f, indent=1, sort_keys=True)
    return len(made)


if __name__ == '__main__':
    print(f'{make()} small copies')
