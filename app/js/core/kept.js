// A host may forbid the browser to keep any file (Cache-Control: no-store). The heavy ones are then kept by
// hand, and asked after at every visit by the name the host gave their content.

const NAME = 'muse.files';
const told = { storage: '応答なし', used: 0, got: 0, failed: 0 };
let opening = null, waiting = [];

function open() {
  opening ??= Promise.resolve().then(() => caches.open(NAME)).then((c) => { told.storage = 'あり'; return c; }, () => { told.storage = '使えない'; return null; });
  return Promise.race([opening, new Promise((late) => { setTimeout(late, 1000, null); })]);
}

/** For the meter. */
export const filesLine = () => `ファイルの保存: ${told.storage}、使った ${told.used}・受信 ${told.got}${told.failed ? `・残せず ${told.failed}` : ''}`;

/** fetch(), which does not receive again what an earlier visit kept and the host says is unchanged. */
export async function fetchKept(url) {
  const cache = await open();
  const had = await cache?.match(url, { ignoreVary: true }).catch(() => undefined);
  const tag = had?.headers.get('etag');
  const res = await fetch(url, tag ? { cache: 'no-store', headers: { 'If-None-Match': tag } } : undefined);
  if (tag && res.status === 304) { told.used++; return had; }
  told.got++;
  // a file the browser may keep by itself costs no request at all there: only what it may not is kept here
  if (cache && res.status === 200 && res.headers.get('etag') && res.headers.get('cache-control')?.includes('no-store')) {
    const copy = res.clone(), put = () => cache.put(url, copy).catch(() => { told.failed++; });
    if (waiting) waiting.push(put); else put();
  }
  return res;
}

/** Writes what has come in so far, and from now on each file as it comes: until the room is shown the device has enough to do. */
export function keepNow() {
  const due = waiting ?? [];
  waiting = null;
  for (const put of due) put();
}

/** The bytes of a file, unpacked if it was written gzipped. */
async function bytes(url) {
  const res = await fetchKept(url);
  if (!res.ok) throw new Error(`${new URL(url, location.href).pathname}: ${res.status} ${res.statusText}`);
  const data = await res.arrayBuffer(), head = new Uint8Array(data, 0, Math.min(2, data.byteLength));
  if (head[0] !== 0x1f || head[1] !== 0x8b) return data;
  return new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
}

/** As loader.loadAsync(url) of a GLTFLoader. */
export async function loadModel(loader, url) {
  return loader.parseAsync(await bytes(url), new URL('.', new URL(url, location.href)).href);
}
