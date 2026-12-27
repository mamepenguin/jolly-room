// What each part of the picture costs on this device: it is left out for about a second while the frames are timed.
// A phone's GPU has other limits than a computer's, so what is heavy there cannot be told from here.
const SETTLE = 12, FRAMES = 60, LONG = 1.1;

/**
 * @param {{scene, sky, postfx, pace}} o
 * @returns {{running: boolean, tick(dt: number): boolean, start(done: (lines: string[]) => void): void}}  tick: true when the size of the picture has changed
 */
export function makeParts({ scene, sky, postfx, pace }) {
  const style = document.createElement('style');
  style.textContent = '* { backdrop-filter: none !important; -webkit-backdrop-filter: none !important }';
  const meshes = (is) => (off) => scene.traverse((o) => { if (o.isMesh && is(o)) o.layers.mask = off ? 0 : 1; });
  const drawSky = sky.render;
  const PARTS = [
    ['そのまま', () => {}],
    ['画素を半分', (off) => { pace.hold = off ? 0.5 : 1; }],
    ['毛の層なし', meshes((o) => o.material.name === 'Fur')],
    ['細い毛なし', meshes((o) => o.material.name === 'Strands')],
    ['部屋の起毛なし', meshes((o) => /_Shell$/.test(o.material.name ?? ''))],
    sky.away ? ['部屋の周りなし', sky.away] : ['雲の計算なし', (off) => { sky.render = off ? () => {} : drawSky; }],
    ['輪郭の処理 4→2', (off) => postfx.setSamples(off ? 2 : null)],
    ['輪郭の処理なし', (off) => postfx.setSamples(off ? 0 : null)],
    ['光のにじみなし', (off) => { postfx.plain = off; }],
    ['ボタンのぼかしなし', (off) => { if (off) document.head.append(style); else style.remove(); }],
    ['3Dなし', (off) => { scene.visible = !off; }],
    ['そのまま', () => {}],
  ];
  let at = -1, seen = [], skip = 0, lines = [], done = null, shown = 0;
  const next = () => {
    if (at >= 0) PARTS[at][1](false);
    at++; seen = []; skip = SETTLE;
    if (at < PARTS.length) { PARTS[at][1](true); return; }
    at = -1; pace.hold = null; done(lines);
  };
  return {
    get running() { return at >= 0; },
    start(then) { if (at >= 0) return; done = then; lines = []; shown = pace.share; pace.hold = 1; next(); },
    tick(dt) {
      if (at < 0) return false;
      if (pace.share !== shown) { shown = pace.share; return true; }
      if (skip > 0) { skip--; return false; }
      seen = [...seen, dt];
      const all = seen.reduce((a, b) => a + b, 0);
      if (seen.length < FRAMES && all < LONG) return false;
      lines = [...lines, `${(1000 * all / seen.length).toFixed(1).padStart(5)}ms ${PARTS[at][0]}`];
      const was = pace.share; next();
      return pace.share !== was;
    },
  };
}
