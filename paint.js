// Lays the chosen room together from its layers. What is in a colour or a surface of one's own is worked out anew from the light: see cut.py.
const SIZE = 1000, GREY = 0xc8;
const VERTEX = `#version 300 es
in vec2 p; out vec2 u; void main() { u = vec2(p.x * .5 + .5, .5 - p.y * .5); gl_Position = vec4(p, 0, 1); }`;
const FRAGMENT = `#version 300 es
precision highp float; in vec2 u; out vec4 o;
uniform sampler2D photo, grey, black, who0, who1, who2, who3, who4, still, stillBlack, seat, seatBlack, bare; uniform highp sampler2DArray shade;
uniform vec3 paint[15], lift; uniform float own[15], onSeat[15], contrast, saturation, most; uniform int shades, ofRug; uniform vec2 stop;
const vec3 Y = vec3(.2126, .7152, .0722);
const mat3 I = mat3(.842479062253094, .0423282422610123, .0423756549057051, .0784335999999992, .878468636469772, .0784336, .0792237451477643, .0791661274605434, .879142973793104);
const mat3 O = mat3(1.19687900512017, -.0528968517574562, -.0529716355144438, -.0980208811401368, 1.15190312990417, -.0980434501171241, -.0990297440797205, -.0989611768448433, 1.15107367264116);
vec3 curve(vec3 v) { vec3 a = v * v, b = a * a; return 15.5 * b * a - 40.14 * b * v + 31.96 * b - 6.868 * a * v + .4298 * a + .1191 * v - .00232; }
float white(float l) { return 1. + .075 * smoothstep(.66, .93, l); }
vec3 film(vec3 c) {
  c = pow(max(curve(clamp((log2(max(I * c, 1e-10)) + 12.47393) / 16.499999, 0., 1.)), 0.), vec3(contrast));
  float l = dot(c, Y); c = max(l + (c - l) * saturation, 0.) + lift * (1. - l);
  return clamp(O * c * white(l), 0., 1.);
}
vec3 light(vec3 p) {
  vec3 c = inverse(O) * p; float t = dot(c, Y), a = 0., b = 1.;
  for (int i = 0; i < 16; i++) { float m = (a + b) * .5; if (m * white(m) < t) a = m; else b = m; }
  c /= white(a); float k = dot(lift, Y), l = (a - k) / (1. - k); c -= lift * (1. - l);
  c = pow(max(l + (c - l) / saturation, 0.), vec3(1. / contrast));
  vec3 x = vec3(0), y = vec3(1);
  for (int i = 0; i < 18; i++) { vec3 m = (x + y) * .5, q = step(curve(m), c); x = mix(x, m, q); y = mix(m, y, q); }
  return max(inverse(I) * exp2(x * 16.499999 - 12.47393), 1e-7);
}
void main() {
  vec3 p = texture(photo, u).rgb, a = texture(who0, u).rgb, b = texture(who1, u).rgb, c = texture(who2, u).rgb, e = texture(who3, u).rgb, f = texture(who4, u).rgb;
  float w[15] = float[15](a.r, a.g, a.b, b.r, b.g, b.b, c.r, c.g, c.b, e.r, e.g, e.b, f.r, f.g, f.b);
  float mine = 0., inRoom = 0., onIt = 0.;
  for (int i = 0; i < 15; i++) { mine += w[i] * own[i]; if (onSeat[i] > .5) onIt += w[i]; else if (onSeat[i] > -.5) inRoom += w[i]; }
  // the bare room takes the shade of every piece; the rug, which was taken with its table, that of all others
  vec2 lies = texture(bare, u).rg; vec3 stops = vec3(0), rug = vec3(0);
  for (int i = 0; i < shades; i++) {
    vec4 s = texture(shade, vec3(u, float(i))); vec3 e = s.a > .5 ? (s.rgb * 255. - stop.x) / stop.y : vec3(0);
    stops += e; if (i != ofRug) rug += e;
  }
  vec3 dim = exp2(stops * lies.r + rug * lies.g);
  bool shaded = any(greaterThan(abs(dim - 1.), vec3(.01)));
  if (shaded) p = film(light(p) * dim);
  if (mine < .02) { o = vec4(p, 1); return; }
  vec3 k = light(texture(black, u).rgb), d = max(light(texture(grey, u).rgb) - k, 0.);
  vec4 r0 = texture(still, u), r1 = texture(seat, u), k0 = texture(stillBlack, u), k1 = texture(seatBlack, u);
  vec3 t0 = mix(vec3(1), r0.rgb * r0.rgb * most, r0.a), t1 = mix(vec3(1), r1.rgb * r1.rgb * most, r1.a), sum = vec3(0);
  if (k0.a > .5) k = mix(k, light(k0.rgb), min(inRoom, 1.));
  if (k1.a > .5) k = mix(k, light(k1.rgb), min(onIt, 1.));
  for (int i = 0; i < 15; i++) sum += w[i] * paint[i] * (onSeat[i] > .5 ? t1 : onSeat[i] > -.5 ? t0 : vec3(1));
  o = vec4(mix(p, film((k + d * sum) * dim), min(mine, 1.)), 1);
}`;
const WHO = ['who0', 'who1', 'who2', 'who3', 'who4'], PLACES = 3 * WHO.length;
const NAMES = ['photo', 'grey', 'black', ...WHO, 'still', 'stillBlack', 'seat', 'seatBlack', 'bare'];
const SHADES = 9;
const linear = (hex) => [1, 3, 5].map((i) => { const c = parseInt(hex.slice(i, i + 2), 16) / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
const G = ((GREY / 255 + 0.055) / 1.055) ** 2.4;

function program(gl) {
  const p = gl.createProgram();
  for (const [type, text] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]]) {
    const h = gl.createShader(type); gl.shaderSource(h, text); gl.compileShader(h); gl.attachShader(p, h);
    if (!gl.getShaderParameter(h, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(h));
  }
  gl.linkProgram(p); gl.useProgram(p);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const at = gl.getAttribLocation(p, 'p'); gl.enableVertexAttribArray(at); gl.vertexAttribPointer(at, 2, gl.FLOAT, false, 0, 0);
  NAMES.forEach((n, i) => {
    gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, gl.createTexture()); gl.uniform1i(gl.getUniformLocation(p, n), i);
    for (const q of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, q, gl.NEAREST);
    for (const q of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, q, gl.CLAMP_TO_EDGE);
  });
  gl.activeTexture(gl.TEXTURE0 + NAMES.length); gl.bindTexture(gl.TEXTURE_2D_ARRAY, gl.createTexture()); gl.uniform1i(gl.getUniformLocation(p, 'shade'), NAMES.length);
  gl.texStorage3D(gl.TEXTURE_2D_ARRAY, 1, gl.RGBA8, SIZE, SIZE, SHADES);
  for (const q of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D_ARRAY, q, gl.NEAREST);
  for (const q of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D_ARRAY, q, gl.CLAMP_TO_EDGE);
  return p;
}

/** `use(D)` before the first drawing, and for another room: D is its room.json.
 *  @param {HTMLCanvasElement} canvas  @param {() => void} restored  the phone took the drawing away and gave it back: draw again */
export function makePainter(canvas, restored) {
  let D = null;
  // a picture on the way is asked for once; one that did not come is asked for again
  let images = new Map();
  const image = (name) => {
    if (!images.has(name)) {
      const i = new Image(), mine = images; i.src = `${D.room}/img/${name}.webp`;
      images.set(name, i.decode().then(() => i, () => { mine.delete(name); throw new Error(`${name} did not come`); }));
    }
    return images.get(name);
  };
  const plain = canvas.getContext('2d'), work = document.createElement('canvas');
  work.width = work.height = SIZE;
  let gl = null, prog = null, lost = false;
  try { gl = work.getContext('webgl2'); prog = gl && program(gl); } catch (e) { console.warn(e); }
  work.addEventListener('webglcontextlost', (e) => { e.preventDefault(); lost = true; });
  work.addEventListener('webglcontextrestored', () => { prog = program(gl); laid.fill(null); lost = false; restored(); });
  const laid = Array(NAMES.length + SHADES).fill(null), sheet = document.createElement('canvas'), on = sheet.getContext('2d', { willReadFrequently: true });
  sheet.width = sheet.height = SIZE;

  /** [[image, box, node]] of a room in one look: the bare room and the pieces from the back to the front. */
  // what is made of the same cloth as the chair takes its colour with it
  const stack = (look, s) => {
    const m = D.seat[s.chair], of = (piece) => (look in D.colors || !D.cloth[piece]?.includes(m) ? look : `${look}@${m}`);
    const wall = look in D.colors ? Object.keys(D.hung).filter((k) => s[k] !== D.hung[k].default).map((k) => [`${k}/${s[k]}`, D.at[`${k}/${s[k]}`]]) : [];
    return [[`${of('empty')}/base`, null], ...wall, ...D.back.map(([node, k]) => [`${k}-${s[k]}`, node]).filter(([p, node]) => D.at[`${p}-${node}`]).map(([p, node]) => [`${of(p)}/${p}-${node}`, D.at[`${p}-${node}`], node])];
  };
  const lay = (to, pics) => { to.clearRect(0, 0, SIZE, SIZE); for (const [i, b] of pics) to.drawImage(i, b?.[0] ?? 0, b?.[1] ?? 0); };
  const got = (list) => Promise.all(list.map(async ([n, b, node]) => [await image(n), b, node]));
  /** Red where the bare room is seen, green where the rug is. */
  const layBare = (to, pics) => {
    to.globalCompositeOperation = 'source-over'; to.fillStyle = '#f00'; to.fillRect(0, 0, SIZE, SIZE);
    for (const [i, b, node] of pics) {
      if (!node) continue;
      const one = document.createElement('canvas'), x = one.getContext('2d');
      one.width = i.naturalWidth; one.height = i.naturalHeight;
      x.drawImage(i, 0, 0); x.globalCompositeOperation = 'source-in'; x.fillStyle = node === 'Rug' ? '#0f0' : '#000'; x.fillRect(0, 0, one.width, one.height);
      to.drawImage(one, b[0], b[1]);
    }
  };
  // what a surface was picked for: the chair, a thing of the room, or, below 0, a place that has no choice of them
  const onSeat = (k) => k === 'seat';

  /** Draws what was picked; false when `wanted` says that something else was picked meanwhile, or when there is nothing to draw with until `restored`. */
  async function draw(s, wanted) {
    const own = Object.keys(s.tints), photo = stack(s.colors, s);
    if (lost) return false;
    if (!gl) {
      const pics = await got(photo);
      if (wanted()) lay(plain, pics);
      return wanted();
    }
    const surfaces = (seat, part) => own.filter((k) => onSeat(k) === seat && s.lies(k) && s.lies(k) !== D.bySeat[s.chair].stands.basic[k])
      .map((k) => `surface/${seat ? `seat-${s.chair}` : k}-${s.lies(k)}-${part}`).filter((n) => D.at[n]).map((n) => [n, D.at[n]]);
    const parts = ['grey', 'black', ...WHO].map((l, i) => (own.length && i - 2 < D.order.length / 3 ? stack(l, s) : []));
    const lists = [photo, ...parts, surfaces(false, 't'), surfaces(false, 'k'), surfaces(true, 't'), surfaces(true, 'k'), photo];
    const shades = Object.keys(D.slots).map((k) => [`shade/${k}-${s[k]}`, k]).filter(([n]) => D.at[n]);
    const [all, dims] = await Promise.all([Promise.all(lists.map(got)), got(shades.map(([n]) => [n, D.at[n]]))]);
    if (!wanted() || lost) return false;
    gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
    const fresh = (i, list) => { const key = list.map(([n]) => n).join(); if (laid[i] === key) return false; laid[i] = key; return true; };
    all.forEach((pics, i) => {
      if (!fresh(i, lists[i])) return;
      if (NAMES[i] === 'bare') layBare(on, pics); else lay(on, pics);
      gl.activeTexture(gl.TEXTURE0 + i); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, sheet);
    });
    gl.activeTexture(gl.TEXTURE0 + NAMES.length);
    dims.forEach((pic, i) => {
      if (!fresh(NAMES.length + i, [shades[i]])) return;
      lay(on, [pic]); gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, i, SIZE, SIZE, 1, gl.RGBA, gl.UNSIGNED_BYTE, sheet);
    });
    const U = (n) => gl.getUniformLocation(prog, n), each = (f) => Array.from({ length: PLACES }, (_, i) => (D.order[i] ? f(D.order[i]) : 0));
    gl.uniform3fv(U('paint'), D.order.flatMap((k) => linear(s.shows(k)).map((x) => x / G)));
    gl.uniform1fv(U('own'), each((k) => Number(own.includes(k)))); gl.uniform1fv(U('onSeat'), each((k) => (onSeat(k) ? 1 : Object.keys(D.places[k].surfaces).length ? 0 : -1)));
    gl.uniform2fv(U('stop'), D.shade); gl.uniform1i(U('shades'), shades.length); gl.uniform1i(U('ofRug'), shades.findIndex(([, k]) => k === D.back.find(([n]) => n === 'Rug')[1]));
    gl.uniform1f(U('contrast'), D.film.contrast); gl.uniform1f(U('saturation'), D.film.saturation); gl.uniform3fv(U('lift'), D.film.lift); gl.uniform1f(U('most'), D.most);
    gl.viewport(0, 0, SIZE, SIZE); gl.drawArrays(gl.TRIANGLES, 0, 3);
    plain.drawImage(work, 0, 0);
    return true;
  }
  /** The pictures of one room are let go with it: a phone has no room for those of all. */
  const use = (of) => { if (of === D) return; D = of; images = new Map(); laid.fill(null); };
  return { draw, use, tunes: Boolean(gl) };
}
