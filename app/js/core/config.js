// Reads an instance file and the packs it names (character, room, behaviour and an optional memory pack). Each path is relative to the file that names it.

import { overlay, presetUnder, resolve, shapeFiles } from './overlay.js';
import { fitPreset } from './preset.js';
import { checkPeople, fillPeople } from './people.js';
import { BODY, fitBehavior, fitReach, fitRoom } from './size.js';

const INSTANCE_NAME = /^[a-z0-9][a-z0-9-]*$/;

async function getJson(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${new URL(url).pathname}: ${res.status} ${res.statusText}`);
  try {
    return await res.json();
  } catch (err) {
    throw new Error(`${new URL(url).pathname}: ${err.message}`);
  }
}

export { overlay };

const FILES = ['glb', 'materialsFile', 'light', 'module'];

/** A pack may say "extends": "<path of another pack.json>" and hold only what differs. Files stay beside the pack that names them;
 * "shapes" comes out as a list, one file of each pack that has one. */
async function getPack(url) {
  const { extends: from, ...own } = await getJson(url), find = (rel) => new URL(rel, url).href;
  if (!from) return presetUnder(null, own, { ...resolve(own), ...shapeFiles(null, own, find) });
  const baseUrl = new URL(from, url).href, base = await getPack(baseUrl);
  const files = FILES.filter((k) => typeof base[k] === 'string').map((k) => [k, new URL(base[k], baseUrl).href]);
  return presetUnder(base, own, { ...overlay({ ...base, ...Object.fromEntries(files) }, own), ...shapeFiles(base, own, find) });
}

/**
 * @param {string} name  instances/<name>.json
 * @returns {Promise<{instance: object, character: object, room: object, behavior: object, memory?: object}>}
 *   each pack carries `url`, the address its own relative paths resolve against; the room, the character's reaches
 *   and the behaviour's lengths are those for the instance's characterScale (size.js)
 */
export async function loadConfig(name) {
  if (!name) throw new Error('no instance: set <meta name="muse-instance"> or ?instance=');
  if (!INSTANCE_NAME.test(name)) throw new Error(`instance name "${name}": use a-z, 0-9 and -`);
  const instanceUrl = new URL(`../../instances/${name}.json`, import.meta.url).href;
  const instance = await getJson(instanceUrl);
  // a memory pack is optional: without one the room hangs no photos
  const kinds = ['character', 'room', 'behavior', ...(instance.packs?.memory ? ['memory'] : [])];
  const packs = await Promise.all(kinds.map(async (kind) => {
    if (!instance.packs?.[kind]) throw new Error(`${name}.json: packs.${kind} is missing`);
    const url = new URL(instance.packs[kind], instanceUrl).href;
    return { ...(await getPack(url)), url };
  }));
  const cfg = Object.fromEntries(kinds.map((k, i) => [k, packs[i]]));
  if (cfg.memory) checkPeople(cfg.memory);
  // only now that the packs are laid: "lines-" takes a line out by its words as they are written
  // the room and the reaches first: what a preset leaves out is judged by where they are. Its moves last: fitPreset
  // tells what is the preset's own by its values
  const scale = instance.characterScale ?? BODY;
  const sized = { ...cfg, room: fitRoom(cfg.room, scale), character: { ...cfg.character, ...(cfg.character.reach ? { reach: fitReach(cfg.character.reach, scale) } : {}) } };
  const { packs: named, unknown } = fillPeople({ instance, ...sized, behavior: fitBehavior(fitPreset(sized).behavior, scale) });
  if (unknown.length) throw new Error(unknown.join('\n'));
  return named;
}

/** The pack's material table: its materialsFile with the pack's own "materials" laid on it. `drawn`: the material names of the GLB. */
export function materialsOf(pack, file, drawn) {
  for (const name of Object.keys(pack.materials ?? {})) if (!file[name] && !drawn.has(name)) throw new Error(`pack ${pack.id}: materials names "${name}", neither in ${pack.materialsFile} nor in the GLB`);
  return overlay(file, pack.materials ?? {});
}

/** A path inside a pack, as a full URL. */
export const packFile = (pack, rel) => new URL(rel, pack.url).href;
