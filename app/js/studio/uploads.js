// Pictures on their way to the GPU. On some iPads a decoded picture handed over as it is arrives as black, without an error,
// and so do its pixels read back from a canvas. Which way works there cannot be told from here: each is tried until a picture has arrived.

const load = (url) => new Promise((ok, no) => {
  const img = new Image();
  img.crossOrigin = 'anonymous';
  img.onload = () => ok(img); img.onerror = () => no(new Error(`${url} did not load as an image`));
  img.src = url;
});
function drawn(source, width, height, grow = 0) {
  const c = document.createElement('canvas');
  c.width = width; c.height = height;
  const g = c.getContext('2d');
  g.imageSmoothingQuality = 'high';
  g.drawImage(source, -grow, -grow, width + 2 * grow, height + 2 * grow);
  return c;
}
/** From a texture whose image is as it was decoded to what is handed over in its place. */
const WAYS = [
  ['そのまま', async (t) => t.image],
  ['img', async (t) => { const img = await load(t.userData.url), { width, height } = t.image; return img.naturalWidth === width && img.naturalHeight === height ? img : drawn(img, width, height); }],
  ['canvas', async (t) => drawn(t.image, t.image.width, t.image.height)],
  // not copied one to one, which a browser may do in another way
  ['canvas+', async (t) => drawn(t.image, t.image.width, t.image.height, 0.5)],
  ['img+canvas', async (t) => drawn(await load(t.userData.url), t.image.width, t.image.height)],
];

/** @param {THREE.WebGLRenderer} renderer */
export function makeUploads(renderer) {
  const gl = renderer.getContext(), given = new Set(), asked = [];
  let way = 0, sure = null, moving = null, lost = false, begun;
  // one with small copies tells best whether it arrived, and one that was scaled down has been by way of a canvas already: the others wait for it, but not for good
  const first = new Promise((r) => { begun = r; });

  /** Whether nothing of a picture arrived: its smallest copy is the mean of it all; of one without copies some spots are looked at. */
  function empty(t) {
    const tex = renderer.properties.get(t).__webglTexture;
    if (!tex) return false;
    const { width, height } = t.image, was = gl.getParameter(gl.FRAMEBUFFER_BINDING), fb = gl.createFramebuffer(), px = new Uint8Array(4 * 256);
    const spots = t.generateMipmaps ? [[0, 0, 1]] : [[0.5, 0.5, 16], [0.25, 0.25, 16], [0.75, 0.25, 16], [0.25, 0.75, 16], [0.75, 0.75, 16]];
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, t.generateMipmaps ? Math.floor(Math.log2(Math.max(width, height))) : 0);
    const whole = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
    const none = whole && spots.every(([x, y, n]) => { gl.readPixels(Math.floor(x * width), Math.floor(y * height), n, n, gl.RGBA, gl.UNSIGNED_BYTE, px); return px.every((v, i) => i % 4 === 3 || v === 0); });
    gl.bindFramebuffer(gl.FRAMEBUFFER, was); gl.deleteFramebuffer(fb);
    return none;
  }

  async function hand(t) {
    const own = t.image, source = await WAYS[way][1](t);
    if (source !== own || renderer.properties.get(t).__webglTexture) t.needsUpdate = true;
    t.image = source;
    try { renderer.initTexture(t); } finally { t.image = own; }
    if (source instanceof HTMLCanvasElement && source !== own) source.width = source.height = 0;
    if (way) uploads.again++;
  }
  /** Tries the ways from the present one on until this picture arrives. */
  async function find(t) {
    for (; way < WAYS.length; way++) {
      const ok = await hand(t).then(() => !empty(t), (err) => { console.warn(`pictures: ${err.message}`); return false; });
      uploads.tried.push(`${WAYS[way][0]}${ok ? '○' : '×'}`);
      if (ok) return;
      console.warn(`pictures do not arrive on the GPU (${WAYS[way][0]})`);
    }
    way = 0; lost = true;
  }

  const uploads = {
    /** How many pictures went another way than the first. */
    again: 0,
    /** What was found about the ways, in order. */
    tried: [],
    /** @returns resolves when the picture is on the GPU */
    async put(t) {
      if (!sure && !(t.generateMipmaps && !(t.image instanceof HTMLCanvasElement))) await Promise.race([first, new Promise((r) => { setTimeout(r, 3000); })]);
      given.add(t);
      if (!sure) { sure = find(t); begun(); await sure; return; }
      await sure; await moving;
      await hand(t);
      asked.push(t);
    },
    /** What was handed over the present way did not arrive after all: all of it goes the next that works. */
    doubt(t = [...given].find((g) => g.image?.width)) {
      if (moving || lost || !t || way + 1 >= WAYS.length) return moving ?? Promise.resolve();
      asked.length = 0; way++;
      moving = find(t).then(async () => { for (const o of given) if (o !== t && o.image?.width) await hand(o).catch(() => {}); }).finally(() => { moving = null; });
      return moving;
    },
    /** A picture that is no longer needed. */
    drop(t) { given.delete(t); },
    /** Once a frame: looks after one picture at a time. */
    tick() { if (moving) return; const t = asked.shift(); if (t?.image?.width && given.has(t) && empty(t)) uploads.doubt(t); },
    /** After the graphics context was lost three hands all of them over by itself, as they are. */
    async restore() { if (way) for (const t of given) if (t.image?.width) await hand(t); },
  };
  return uploads;
}
