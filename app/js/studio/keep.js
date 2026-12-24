// What a device has once worked out from a room's own data, for its next visit. A record is used only when
// what it was made from, the code that made it included, is the same to the byte.

const DB = 'muse.kept', STORE = 'made';
const held = new Map();
let opening = null;
/** For the meter: a phone has no console. */
const told = { storage: '応答なし', waited: 0, used: 0, made: 0 };

const asked = (request) => new Promise((ok, no) => { request.onsuccess = () => ok(request.result); request.onerror = () => no(request.error); });

async function open() {
  const request = indexedDB.open(DB, 1);
  request.onupgradeneeded = () => request.result.createObjectStore(STORE);
  const db = await asked(request);
  const store = db.transaction(STORE).objectStore(STORE);
  const [names, records] = await Promise.all([asked(store.getAllKeys()), asked(store.getAll())]);
  names.forEach((name, i) => held.set(name, records[i]));
  told.storage = 'あり';
  return db;
}

/** Reads what was kept. Without storage, or with storage that does not answer, everything is worked out anew. */
export function recall() {
  const from = performance.now();
  opening ??= open().catch(() => { told.storage = '使えない'; return null; });
  return Promise.race([opening, new Promise((late) => { setTimeout(late, 1000, null); })]).then(() => { told.waited = performance.now() - from; });
}

export const keptLine = () => `毛の保存: ${told.storage}、使った ${told.used}・作った ${told.made}、読み ${(told.waited / 1000).toFixed(2)}秒`;

/** FNV-1a over the bytes of texts and typed arrays. */
function print(parts) {
  let h = 0x811c9dc5;
  const take = (v) => { h = Math.imul(h ^ v, 0x01000193); };
  for (const part of parts) {
    if (typeof part === 'string') for (let i = 0; i < part.length; i++) take(part.charCodeAt(i));
    else {
      let bytes = new Uint8Array(part.buffer, part.byteOffset, part.byteLength);
      // words can only be read from a multiple of four
      if (part.byteOffset % 4) bytes = bytes.slice();
      const words = new Uint32Array(bytes.buffer, bytes.byteOffset, bytes.length >> 2);
      for (let i = 0; i < words.length; i++) take(words[i]);
      for (let i = words.length * 4; i < bytes.length; i++) take(bytes[i]);
    }
    take(part.length);
  }
  return h >>> 0;
}

/**
 * @template T
 * @param {string} name  the place of the record: a new one under the same name replaces the old
 * @param {(string | ArrayBufferView)[]} from  everything the result depends on
 * @param {() => T} make  the result must be what IndexedDB can store
 * @returns {T}
 */
export function keep(name, from, make) {
  const key = print(from), had = held.get(name);
  if (had?.key === key) { told.used++; return had.value; }
  told.made++;
  const value = make();
  held.set(name, { key, value });
  opening?.then((db) => db?.transaction(STORE, 'readwrite').objectStore(STORE).put({ key, value }, name)).catch(() => {});
  return value;
}
