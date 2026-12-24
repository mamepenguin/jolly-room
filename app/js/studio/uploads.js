// Pictures on their way to the GPU. On some iPads a decoded picture handed over as it is arrives as black, without an error;
// by way of a canvas the same picture arrives whole. That way is slower and takes more memory, so it is for those devices only.

/** @param {THREE.WebGLRenderer} renderer */
export function makeUploads(renderer) {
  const gl = renderer.getContext(), given = new Set(), asked = [];
  let distrust = false, sure = false, canvas = null;

  /** Whether nothing of a picture arrived: its smallest copy is the mean of it all. */
  function empty(t) {
    const tex = renderer.properties.get(t).__webglTexture;
    if (!tex || !t.generateMipmaps) return false;
    const { width, height } = t.image, was = gl.getParameter(gl.FRAMEBUFFER_BINDING), fb = gl.createFramebuffer(), px = new Uint8Array(4);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, Math.floor(Math.log2(Math.max(width, height))));
    const whole = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
    if (whole) gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
    gl.bindFramebuffer(gl.FRAMEBUFFER, was); gl.deleteFramebuffer(fb);
    return whole && px.every((v) => v === 0);
  }

  function byCanvas(t) {
    const own = t.image, { width, height } = own;
    canvas ??= document.createElement('canvas');
    canvas.width = width; canvas.height = height;
    const g = canvas.getContext('2d', { willReadFrequently: true });
    g.drawImage(own, 0, 0);
    t.image = g.getImageData(0, 0, width, height); t.needsUpdate = true;
    renderer.initTexture(t);
    // the pixels are on the GPU: only the small original is kept
    t.image = own;
    uploads.again++;
  }
  const direct = (t) => typeof ImageBitmap !== 'undefined' && t.image instanceof ImageBitmap;

  const uploads = {
    /** How many pictures had to be handed over again or by the other way. */
    again: 0,
    put(t) {
      if (!direct(t)) { renderer.initTexture(t); return; }
      if (distrust) { byCanvas(t); return; }
      renderer.initTexture(t);
      given.add(t);
      if (sure || !t.generateMipmaps) { asked.push(t); return; }
      if (empty(t)) uploads.doubt(); else sure = true;
    },
    /** What was handed over so far did not arrive: all of it goes the other way. */
    doubt() {
      if (distrust) return;
      distrust = true; asked.length = 0;
      console.warn('pictures do not arrive on the GPU as they are; they go by way of a canvas');
      for (const t of given) if (t.image?.width) byCanvas(t);
      given.clear();
    },
    /** Once a frame: looks after one picture at a time. */
    tick() { const t = asked.shift(); if (t?.image?.width && empty(t)) uploads.doubt(); },
    /** After the graphics context was lost three hands all of them over by itself. */
    restore(all) { if (distrust) for (const t of all) if (t && direct(t)) byCanvas(t); },
  };
  return uploads;
}
