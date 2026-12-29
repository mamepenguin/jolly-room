"""Hangs a picture of one's own on the wall of a room. No baking: the frame and its light stay.

    python3 scripts/wall_picture.py ID PICTURE        ID as in app/instances/ID.json; needs Pillow

The middle of the picture is kept where it is not 5 wide by 4 high. Only its dots are copied: when and where a photo was taken stays out.
Whoever can open the room can see the picture, and take it: ask before a photo of somebody goes up. Back to one of the kit's:
python3 scripts/pick_room.py ID '[jolly-room picture=hill]'"""
import json
import os
import re
import sys

from PIL import Image, ImageOps

import packs

ROOT = os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
SIZE = 800, 640
OLD = 'is a room of an earlier kit or of another making, whose wall has no picture of its own: see 絵と写真を自分の子にする in .claude/skills/new-room/references/textures.md'


def linear(v):
    return v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4


def make(name, path, textures=f'{ROOT}/app/textures'):
    """app/textures/<name>_d.webp of a picture, and its line in textures.json."""
    with Image.open(path) as im:
        seen = ImageOps.exif_transpose(im).convert('RGBA')
    flat = Image.new('RGBA', seen.size, 'white')
    flat.alpha_composite(seen)
    out = Image.new('RGB', SIZE)
    out.paste(ImageOps.fit(flat.convert('RGB'), SIZE, Image.LANCZOS))
    out.save(f'{textures}/{name}_d.webp', 'WEBP', quality=86, method=6)
    mean = [round(sum(linear(i / 255) * n for i, n in enumerate(band.histogram())) / (SIZE[0] * SIZE[1]), 4) for band in out.split()]
    table = f'{textures}/textures.json'
    with open(table, encoding='utf-8') as f:
        sets = json.load(f)
    with open(table, 'w', encoding='utf-8') as f:
        json.dump({**sets, name: {'alpha': False, 'mean': mean, 'normal': False, 'size': 1}}, f, indent=1, sort_keys=True)


def main():
    if len(sys.argv) != 3:
        raise SystemExit(__doc__)
    who, path = sys.argv[1:]
    lives = f'{ROOT}/app/instances/{who}.json'
    if not re.fullmatch('[a-z0-9][a-z0-9-]*', who) or not os.path.exists(lives):
        raise SystemExit(f'{who}: there is no app/instances/{who}.json')
    with open(lives, encoding='utf-8') as f:
        said = os.path.normpath(os.path.join(os.path.dirname(lives), json.load(f)['packs']['room']))
    with open(said, encoding='utf-8') as f:
        own = json.load(f)
    room = os.path.basename(os.path.dirname(said))
    if 'picture' not in packs.made_of(said):
        raise SystemExit(f'nothing was changed: {room} {OLD}')
    if room in ('diorama', 'attic', 'loft', 'glass'):
        raise SystemExit(f'{who} lives in {room}, a room of the kit, which others live in too: give it a room of its own first, with scripts/pick_room.py')
    name = f'picture_of_{who.replace("-", "_")}'
    try:
        make(name, path)
    except OSError as e:
        raise SystemExit(f'nothing was changed: {path} is no picture that Pillow reads ({e})') from None
    mats = own.get('materials', {})
    packs.write(said, {**own, 'materials': {**mats, 'picture': {**mats.get('picture', {}), 'map': name}}})
    print(f'{who}: {path} hangs on the wall of {room}. Whoever can open the room can see it.')


if __name__ == '__main__':
    main()
