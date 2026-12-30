// Packs read from disk as the page reads them: what a pack extends is laid under it.
import fs from 'node:fs';
import path from 'node:path';
import { overlay, presetUnder, resolve, shapeFiles } from '../app/js/core/overlay.js';

const FILES = ['glb', 'materialsFile', 'light', 'module'];

/** The whole pack of a pack.json. The files it inherits come as absolute paths, its own as written: path.resolve(folder, name) finds both. */
export function readPack(file) {
  const { extends: from, ...own } = JSON.parse(fs.readFileSync(file, 'utf8'));
  const find = (rel) => path.resolve(path.dirname(file), rel);
  if (!from) return presetUnder(null, own, { ...resolve(own), ...shapeFiles(null, own, find) });
  const below = path.resolve(path.dirname(file), from), base = readPack(below);
  const files = FILES.filter((k) => typeof base[k] === 'string').map((k) => [k, path.resolve(path.dirname(below), base[k])]);
  return presetUnder(base, own, { ...overlay({ ...base, ...Object.fromEntries(files) }, own), ...shapeFiles(base, own, find) });
}

/** packs.quilt() of scripts/packs.py: { size, left } of the night's quilt of the room of a pack.json. */
export function quiltOf(file) {
  const own = JSON.parse(fs.readFileSync(file, 'utf8')), below = own.extends && path.resolve(path.dirname(file), own.extends);
  if (below && !own.glb) return quiltOf(below);
  const left = Boolean(below) && own.bedFor === undefined && quiltOf(below).size !== 0.95;
  return { size: own.bedFor ?? 0.95, left: left ? path.basename(path.dirname(path.resolve(file))) : null };
}

/** The instances of APP that use the pack: [{ name, instance }]. kind: character, room, behavior or memory. */
export function usersOf(app, kind, file) {
  const dir = path.join(app, 'instances'), users = [];
  for (const f of fs.readdirSync(dir).filter((n) => n.endsWith('.json')).sort()) {
    const instance = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')), used = instance.packs?.[kind];
    if (used && path.resolve(dir, used) === path.resolve(file)) users.push({ name: f.slice(0, -5), instance });
  }
  return users;
}

const TOKEN = /\/\/.*|\/\*[\s\S]*?\*\/|'(?:\\.|[^'\\\n])*'|"(?:\\.|[^"\\\n])*"|`(?:\\[\s\S]|[^`\\])*`/g;
/** The strings of a program, without their quotes. */
export const stringsOf = (text) => [...text.matchAll(TOKEN)].map(([t]) => t).filter((t) => !t.startsWith('/')).map((t) => t.slice(1, -1));

/** What is wrong with the text of a file of shapes: what works while the room is made, and not once it is exported. */
export function slipsInShapes(text) {
  const code = text.replace(TOKEN, (t) => (t.startsWith('/') ? ' ' : "''"));
  return [
    ...(/\bimport\s*(\(|\{|\*|''|\w+\s*(,|from\b))|\bexport\s*(\*|\{[^}]*\})[^;'\n]*\bfrom\b/.test(code) ? ['has an "import": an exported room has nothing to import from; use what the shape is handed (THREE, mesh, turned, roundBox, material)'] : []),
    ...(/\bimport\.meta\b|\b(Texture|Image|ImageBitmap|File)Loader\b|\bfetch\s*\(|\.src\s*=[^=]/.test(code) ? ['reads a file (import.meta, a loader, fetch or src), which would not be exported: draw it in the code, or use a texture of app/textures by its name in the pack'] : []),
  ];
}
