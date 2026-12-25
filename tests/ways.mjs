// The ways an instance's activities can take in its room (roles.js), for scripts that plan days in node.
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { readPack } from '../scripts/packs.mjs';

export async function waysOf(app, instance, behavior) {
  const { resolveRoles } = await import(pathToFileURL(path.join(app, 'js/core/roles.js')).href);
  const inst = JSON.parse(fs.readFileSync(path.join(app, `instances/${instance}.json`), 'utf8'));
  const packOf = (k) => readPack(path.resolve(app, 'instances', inst.packs[k]));
  return resolveRoles({ behavior: behavior ?? packOf('behavior'), room: packOf('room'), character: packOf('character') }).ways;
}
