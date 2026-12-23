// Packs read from disk as the page reads them: what a pack extends is laid under it.
import fs from 'node:fs';
import path from 'node:path';
import { overlay } from '../app/js/core/config.js';

const FILES = ['glb', 'materialsFile', 'light', 'module'];

/** The whole pack of a pack.json. The files it inherits come as absolute paths, its own as written: path.resolve(folder, name) finds both. */
export function readPack(file) {
  const { extends: from, ...own } = JSON.parse(fs.readFileSync(file, 'utf8'));
  if (!from) return own;
  const below = path.resolve(path.dirname(file), from), base = readPack(below);
  const files = FILES.filter((k) => typeof base[k] === 'string').map((k) => [k, path.resolve(path.dirname(below), base[k])]);
  return overlay({ ...base, ...Object.fromEntries(files) }, own);
}

/** The first instance of APP that uses the pack: { name, instance }, or null. kind: character, room, behavior or memory. */
export function userOf(app, kind, file) {
  const dir = path.join(app, 'instances');
  for (const f of fs.readdirSync(dir).filter((n) => n.endsWith('.json')).sort()) {
    const instance = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')), used = instance.packs?.[kind];
    if (used && path.resolve(dir, used) === path.resolve(file)) return { name: f.slice(0, -5), instance };
  }
  return null;
}
