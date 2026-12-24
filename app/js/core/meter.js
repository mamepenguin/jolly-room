// What the room costs on this very device: five taps on the clock show and hide it. A phone has no console, and no other machine tells how it fares.
/** The kit's version, the number at the top of CHANGES.md: tells whether a page put up again is the one that runs. */
export const VERSION = 13;

const TAPS = 5, WITHIN = 2500, WINDOW = 120, LATE = 1 / 50;
const s = (ms) => `${(ms / 1000).toFixed(1)}秒`, mb = (n) => `${(n / 1e6).toFixed(1)}MB`;

/** @param {{over: HTMLElement, more: () => string[], measure: (done: (lines: string[]) => void) => void}} o  over: what is tapped; more: lines of the room's own; measure: times the parts of the picture */
export function makeMeter({ over, more, measure }) {
  const marks = {}, box = document.createElement('pre');
  box.id = 'meter'; box.hidden = true;
  box.style.cssText = 'position:fixed;left:16px;bottom:150px;z-index:40;margin:0;padding:10px 12px;border-radius:10px;background:rgba(20,18,28,0.88);color:#fff;font:12px/1.6 ui-monospace,monospace;white-space:pre-wrap;cursor:pointer';
  document.body.append(box);
  let taps = [], frames = [], shown = 0, costs = null, busy = false, resting = false;

  function load() {
    const files = performance.getEntriesByType('resource').filter((r) => r.responseEnd <= (marks.shown ?? Infinity) && r.startTime < (marks.shown ?? Infinity));
    const sum = (k) => files.reduce((n, r) => n + (r[k] || 0), 0);
    const last = Math.max(0, ...files.map((r) => r.responseEnd));
    return [
      `版 ${VERSION}`,
      `表示まで ${s(marks.shown ?? 0)}`,
      ` ${files.length ? `ファイル ${s(last)} / ` : ''}画像 ${s(marks.pictures ?? 0)} / 描画の準備 ${s(marks.programs ?? 0)} / 組み立て ${s(marks.furnished ?? 0)}`,
      files.length ? ` 通信 ${mb(sum('transferSize'))}（全体 ${mb(sum('encodedBodySize'))}、${files.length}個）` : ` 通信の記録なし（ブラウザの記録 ${performance.getEntriesByType('resource').length}件）`,
    ];
  }
  function draw() {
    if (box.hidden || busy || frames.length < 10) return;
    if (costs) { box.textContent = [`版 ${VERSION}　1コマの時間`, ...costs, ...more()].join('\n'); return; }
    const mean = frames.reduce((a, b) => a + b, 0) / frames.length;
    box.textContent = [...load(), `${resting ? '休み中は毎秒20〜30コマ。さわっている間は' : ''}毎秒 ${(1 / mean).toFixed(0)}コマ、遅れ ${Math.round(100 * frames.filter((f) => f > LATE).length / frames.length)}%`, ...more(), '▶ ここをたたくと、部品ごとの重さを測る（約20秒）'].join('\n');
  }
  box.addEventListener('click', () => {
    if (busy) return;
    if (costs) { costs = null; draw(); return; }
    busy = true; box.textContent = '測っています…（約20秒。さわらずに待つ）';
    measure((lines) => { costs = lines; busy = false; draw(); });
  });

  window.addEventListener('pointerdown', (e) => {
    const r = over.getBoundingClientRect(), now = performance.now();
    const on = e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom;
    taps = on ? [...taps.filter((t) => now - t < WITHIN), now] : [];
    if (taps.length >= TAPS) { taps = []; box.hidden = !box.hidden; draw(); }
  }, true);

  return {
    /** Notes when a stage of the loading was reached. */
    mark(name) { marks[name] ??= performance.now(); },
    /** Once a frame, with the seconds since the last; atRest: frames are left out on purpose. */
    tick(dt, atRest = false) {
      if (dt > 0.5) return;
      resting = atRest;
      if (!resting) frames = [...frames.slice(1 - WINDOW), dt];
      if (!box.hidden && ++shown % 30 === 0) draw();
    },
  };
}
