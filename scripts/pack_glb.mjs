// Packs the shapes of a GLB for the way to the browser (EXT_meshopt_compression), without changing a byte of them.
//   node scripts/pack_glb.mjs FILE.glb ...        in place; a file already packed stays as it is
//   node scripts/pack_glb.mjs --open FILE.glb     the plain GLB to standard output, for tools that read shapes
import fs from 'node:fs';
import { MeshoptDecoder } from '../app/vendor/three/examples/jsm/libs/meshopt_decoder.module.js';

const EXT = 'EXT_meshopt_compression';
const pad4 = (n) => (n + 3) & ~3;

function read(file) {
  const b = fs.readFileSync(file);
  if (b.toString('latin1', 0, 4) !== 'glTF') throw new Error(`${file}: not a GLB`);
  const n = b.readUInt32LE(12);
  return { json: JSON.parse(b.toString('utf8', 20, 20 + n)), bin: b.subarray(28 + n, 28 + n + b.readUInt32LE(20 + n)) };
}

function glb(json, bin) {
  const text = Buffer.from(JSON.stringify(json)), j = Buffer.alloc(pad4(text.length), 0x20), body = Buffer.alloc(pad4(bin.length));
  text.copy(j); bin.copy(body);
  const head = Buffer.alloc(20), mid = Buffer.alloc(8);
  head.write('glTF', 0, 'latin1'); head.writeUInt32LE(2, 4); head.writeUInt32LE(28 + j.length + body.length, 8);
  head.writeUInt32LE(j.length, 12); head.write('JSON', 16, 'latin1');
  mid.writeUInt32LE(body.length, 0); mid.write('BIN\0', 4, 'latin1');
  return Buffer.concat([head, j, mid, body]);
}

/** Lays the parts one after the other, each at a multiple of four. */
function lay(parts) {
  const at = [];
  let end = 0;
  for (const p of parts) { at.push(end); end = pad4(end + p.length); }
  const bin = Buffer.alloc(end);
  parts.forEach((p, i) => bin.set(p, at[i]));
  return { at, bin };
}

function decode(e, bin) {
  const out = new Uint8Array(e.count * e.byteStride);
  MeshoptDecoder.decodeGltfBuffer(out, e.count, e.byteStride, bin.subarray(e.byteOffset, e.byteOffset + e.byteLength), e.mode, e.filter);
  return out;
}

const isPacked = (json) => Boolean(json.extensionsUsed?.includes(EXT));

function open({ json, bin }) {
  if (!isPacked(json)) return { json, bin };
  const parts = json.bufferViews.map((v) => decode(v.extensions[EXT], bin));
  const { at, bin: plain } = lay(parts);
  const without = (list) => { const rest = list?.filter((x) => x !== EXT); return rest?.length ? rest : undefined; };
  return {
    json: {
      ...json, extensionsUsed: without(json.extensionsUsed), extensionsRequired: without(json.extensionsRequired), buffers: [{ byteLength: plain.length }],
      bufferViews: json.bufferViews.map(({ extensions, ...v }, i) => ({ ...v, buffer: 0, byteOffset: at[i], byteLength: parts[i].length })),
    },
    bin: plain,
  };
}

async function pack({ json, bin }, file) {
  const { MeshoptEncoder } = await import('meshoptimizer');
  await MeshoptEncoder.ready;
  const indices = new Map(json.meshes.flatMap((m) => m.primitives).map((p) => json.accessors[p.indices]).map((a) => [a.bufferView, a.componentType === 5125 ? 4 : 2]));
  const views = json.bufferViews.map((v, i) => {
    const raw = bin.subarray(v.byteOffset ?? 0, (v.byteOffset ?? 0) + v.byteLength), size = indices.get(i) ?? v.byteStride;
    if (!size || raw.length % size) throw new Error(`${file}: bufferView ${i} is not a plain list of vertices or indices`);
    // INDICES, not the smaller TRIANGLES: that one turns the corners of a triangle, and the hairs are planted by them
    const mode = indices.has(i) ? 'INDICES' : 'ATTRIBUTES', count = raw.length / size;
    return { raw, data: MeshoptEncoder.encodeGltfBuffer(new Uint8Array(raw), count, size, mode), e: { mode, count, byteStride: size } };
  });
  const { at, bin: packed } = lay(views.map((v) => v.data));
  const e = views.map((v, i) => ({ buffer: 0, byteOffset: at[i], byteLength: v.data.length, ...v.e }));
  views.forEach((v, i) => { if (Buffer.compare(v.raw, decode(e[i], packed))) throw new Error(`${file}: bufferView ${i} does not come back as it was`); });
  return {
    json: {
      ...json, extensionsUsed: [...(json.extensionsUsed ?? []), EXT], extensionsRequired: [...(json.extensionsRequired ?? []), EXT],
      buffers: [{ byteLength: packed.length }, { byteLength: bin.length, extensions: { [EXT]: { fallback: true } } }],
      bufferViews: json.bufferViews.map((v, i) => ({ ...v, buffer: 1, extensions: { [EXT]: e[i] } })),
    },
    bin: packed,
  };
}

const args = process.argv.slice(2);
await MeshoptDecoder.ready;
if (args[0] === '--open') {
  const { json, bin } = open(read(args[1]));
  fs.writeFileSync(1, glb(json, bin));
} else for (const file of args) {
  const was = read(file);
  if (isPacked(was.json)) { console.log(`${file}: packed already`); continue; }
  const { json, bin } = await pack(was, file), out = glb(json, bin);
  fs.writeFileSync(`${file}.tmp`, out); fs.renameSync(`${file}.tmp`, file);
  console.log(`${file}: ${(fs.statSync(file).size / 1e6).toFixed(2)} MB`);
}
