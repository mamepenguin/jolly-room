"""How the tools write a pack: what fits on a line stays on it, so that a person can read the file and a diff shows what changed.

    python3 scripts/packs.py FILE.json ...        writes the file that way"""
import json
import sys

WIDTH = 150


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
