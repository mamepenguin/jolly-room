// The code a pack names. A file of its own because scripts/bundle.mjs puts a table in its place:
// a bundler cannot follow a path that is known only when the pack has been read.
import { packFile } from './config.js';

export const loadModule = (pack) => import(packFile(pack, pack.module));
