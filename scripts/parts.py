"""Brings the parts of the kit that are too heavy to go along with it: the baked light and the shapes of the furniture, a piece at a time.

kit/parts.json, which dev/release.py writes, says where they are and what each is: { "from": URL, "files": { path: git hash } }. At the URL a
file goes by its hash, so that an older kit still finds its own. Without a kit/parts.json everything is here already."""
import hashlib
import http.client
import json
import os
import urllib.request
from concurrent.futures import ThreadPoolExecutor

ROOT = os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
TRIES = 3


def git_hash(data):
    return hashlib.sha1(b'blob %d\0' % len(data) + data).hexdigest()


def fetched(url, sha):
    for n in range(TRIES):
        try:
            with urllib.request.urlopen(url, timeout=60) as r:
                data = r.read()
            if git_hash(data) == sha:
                return data
            why = 'what came is not the whole file'
        except (OSError, http.client.HTTPException) as e:
            why = str(e) or type(e).__name__
    raise OSError(f'{url}: {why}')


def bring(folders, root=ROOT):
    """Has every file of these folders (paths under the kit) here; those that are, and are right, stay. All of them or none is written.
    Furniture that was baked anew by its owner, whose index.json is then none that the kit ever had, stays as it is."""
    said = f'{root}/kit/parts.json'
    if not os.path.exists(said):
        return
    with open(said, encoding='utf-8') as f:
        parts = json.load(f)
    with open(f'{root}/kit/known.json', encoding='utf-8') as f:
        known = json.load(f)

    def hash_of(path):
        with open(f'{root}/{path}', 'rb') as f:
            return git_hash(f.read())

    indexes = {os.path.dirname(d) + '/index.json' for d in folders}
    own = {os.path.dirname(n) for n in indexes if hash_of(n) not in known.get(n, [])}

    def lacks(path, sha):
        if not os.path.exists(f'{root}/{path}'):
            return True
        return os.path.dirname(os.path.dirname(path)) not in own and hash_of(path) != sha

    want = {p: sha for p, sha in parts['files'].items() if os.path.dirname(p) in folders and lacks(p, sha)}
    if not want:
        return
    print(f'fetching {len(want)} files of the furniture')
    try:
        with ThreadPoolExecutor(8) as ex:
            got = dict(zip(want, ex.map(lambda sha: fetched(parts['from'] + sha, sha), want.values())))
    except OSError as e:
        raise SystemExit(f'nothing was changed: the furniture could not be fetched. {e}') from None
    for p, data in got.items():
        at = f'{root}/{p}'
        os.makedirs(os.path.dirname(at), exist_ok=True)
        with open(f'{at}.part', 'wb') as f:
            f.write(data)
        os.replace(f'{at}.part', at)
