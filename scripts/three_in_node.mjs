// Imported first, lets Node read the page's modules that import three: it finds the copy in app/vendor, as index.html's import map does.
import { registerHooks } from 'node:module';

const THREE = new URL('../app/vendor/three/', import.meta.url);
registerHooks({
  resolve: (name, context, next) => (name === 'three' ? next(new URL('build/three.module.js', THREE).href, context)
    : name.startsWith('three/addons/') ? next(new URL(`examples/jsm/${name.slice(13)}`, THREE).href, context) : next(name, context)),
});
