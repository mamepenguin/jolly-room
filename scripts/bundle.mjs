// The engine (app/js and three) as one file, for places that only serve files. It is the same for every character and room.
//   node scripts/bundle.mjs [OUT]          OUT = kit/engine.js; needs esbuild (npm i)
// Its first line says which sources it was made from; scripts/export_space.mjs compares that with app/js.
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const ROOT = path.resolve(import.meta.dirname, '..'), JS = path.join(ROOT, 'app/js'), THREE = path.join(ROOT, 'app/vendor/three');
export const ENGINE = path.join(ROOT, 'kit/engine.js');
/** The modules a pack may name and still run from the bundle. */
export const MODULES = ['js/studio/room.js', 'js/studio/character.js'];

const files = (dir) => fs.readdirSync(dir, { recursive: true }).filter((n) => n.endsWith('.js')).map((n) => path.join(dir, n));

export function stampOf() {
  const h = createHash('sha256');
  for (const f of [...files(JS), path.join(THREE, 'build/three.module.js')].map((f) => path.relative(ROOT, f).split(path.sep).join('/')).sort()) h.update(`${f}\0`).update(fs.readFileSync(path.join(ROOT, f), 'utf8').replaceAll('\r\n', '\n'));
  return h.digest('hex').slice(0, 16);
}

export const firstLine = () => `// made by scripts/bundle.mjs from ${stampOf()}`;

/** The text of the bundle. It must be served two folders below the files it reads, as app/js/core/main.js is. */
export async function bundle() {
  const { build } = await import('esbuild');
  const table = `${MODULES.map((m, i) => `import * as m${i} from ${JSON.stringify(path.join(ROOT, 'app', m))};`).join('\n')}
const TABLE = { ${MODULES.map((m, i) => `${JSON.stringify(m)}: m${i}`).join(', ')} };
export async function loadModule(pack) {
  const name = Object.keys(TABLE).find((n) => pack.module.endsWith(n));
  if (!name) throw new Error(\`pack \${pack.id}: the module \${pack.module} is not in the bundle\`);
  return TABLE[name];
}`;
  const out = await build({
    entryPoints: [path.join(JS, 'core/main.js')], bundle: true, write: false, format: 'esm', target: 'es2022', minify: true, legalComments: 'inline', charset: 'utf8', logLevel: 'warning',
    alias: { 'three/addons': path.join(THREE, 'examples/jsm'), three: path.join(THREE, 'build/three.module.js') },
    plugins: [{ name: 'modules', setup: (b) => b.onLoad({ filter: /[\\/]core[\\/]modules\.js$/ }, () => ({ contents: table, resolveDir: JS })) }],
  });
  return `${firstLine()}\n${out.outputFiles[0].text}`;
}

if (process.argv[1] && import.meta.url === pathToFileURL(fs.realpathSync(process.argv[1])).href) {
  const to = path.resolve(process.argv[2] ?? ENGINE), text = await bundle();
  fs.mkdirSync(path.dirname(to), { recursive: true });
  fs.writeFileSync(to, text);
  console.log(`${path.relative(process.cwd(), to)}: ${(text.length / 1e3).toFixed(0)} kB`);
}
