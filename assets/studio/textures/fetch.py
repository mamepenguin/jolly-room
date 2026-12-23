"""Downloads the CC0 scans of Poly Haven that prep.py works from.

    python3 fetch.py SCANS_DIR                 the scans the shipped textures are made of
    python3 fetch.py SCANS_DIR rough_linen ... these, for a texture of your own (names: https://polyhaven.com/textures)

Writes SCANS_DIR/<asset>/Diffuse.jpg nor_gl.jpg Rough.jpg. What is there already is kept.
"""
import concurrent.futures as cf
import json
import os
import re
import sys
import urllib.request

MAPS = ('Diffuse', 'nor_gl', 'Rough')
FINE = {'oak_veneer_01', 'cherry_veneer'}                  # seen in large pieces: 2k, the others 1k


def fetch(url):
    return urllib.request.urlopen(urllib.request.Request(url, headers={'User-Agent': 'asset-fetcher/1.0'}), timeout=60).read()


def shipped():
    """The assets named in prep.py."""
    s = open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'prep.py'), encoding='utf-8').read()
    return sorted(set(re.findall(r"scan\('\w+', '(\w+)'", s)) | set(re.findall(r"load\('(\w+)'", s)))


def one(root, asset):
    files = json.loads(fetch(f'https://api.polyhaven.com/files/{asset}'))
    res = '2k' if asset in FINE else '1k'
    for m in MAPS:
        path = os.path.join(root, asset, f'{m}.jpg')
        if os.path.exists(path):
            continue
        if m not in files:
            raise SystemExit(f'{asset} has no {m}; it has {", ".join(files)}')
        os.makedirs(os.path.dirname(path), exist_ok=True)
        data = fetch(files[m][res]['jpg']['url'])
        with open(path, 'wb') as f:
            f.write(data)
    return asset


if __name__ == '__main__':
    root, *names = sys.argv[1:]
    with cf.ThreadPoolExecutor(6) as ex:
        for a in ex.map(lambda a: one(root, a), names or shipped()):
            print(a)
