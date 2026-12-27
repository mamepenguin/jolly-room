// Where a card goes by what it tells of.

/**
 * @param {{ left: number, top: number, right: number, bottom: number }} seen: of the window, what the card keeps clear of
 * @param {{ w: number, h: number }} card
 * @param {{ width: number, top: number, bottom: number }} room: of the window, what a card may take
 * @param {number} gap between the card and what is seen
 * @returns {number[]} [x, y] of the card's upper left corner: above, else below, else beside
 */
export function cardSpot({ left, top: upper, right, bottom: lower }, { w, h }, { width, top, bottom }, gap) {
  const within = (v, min, max) => Math.min(max, Math.max(min, v));
  const x = within((left + right - w) / 2, 8, width - w - 8);
  if (upper - gap - h >= top) return [x, upper - gap - h];
  if (lower + gap + h <= bottom) return [x, lower + gap];
  const beside = right + gap + w <= width - 8 ? right + gap : Math.max(8, left - gap - w);
  return [beside, within((upper + lower - h) / 2, top, bottom - h)];
}

const EDGE = 8;        // px kept to the edges of the window
const CLEAR = 6;       // px kept to what a moved box was moved off
const KEEP = 40;       // px a held spot may be farther than the nearest before it is given up

/**
 * Where a box goes that would rather be at [x, y] (its upper left corner) and is covered or out of the window
 * there: the free spot nearest to that. For a box placed anew every frame, "held" of the frame before goes in,
 * so that it does not go to and fro between two spots about as near.
 *
 * @param {number[]} at [x, y], x already within the window
 * @param {{ w: number, h: number }} box
 * @param {{ left: number, top: number, right: number, bottom: number }[]} taken
 * @param {{ width: number, height: number }} screen
 * @param {number[] | null} held
 * @param {{ left: number, top: number, right: number, bottom: number }[]} besides: what a box that has to move is not to land on either, where there is room for that
 * @returns {{ spot: number[], held: number[] | null }} held: null when the box is where it would rather be
 */
export function clearSpot([x, y], { w, h }, taken, { width, height }, held, besides = []) {
  const over = (rects, px, py, by) => rects.some((r) => px < r.right + by && px + w > r.left - by && py < r.bottom + by && py + h > r.top - by);
  const rather = (by) => y + h <= height && !over(taken, x, y, by);
  // once moved it goes back only with room to spare
  if (rather(held ? CLEAR : 0)) return { spot: [x, y], held: null };
  const all = [...taken, ...besides];
  const xs = [x, EDGE, width - EDGE - w, ...all.flatMap((r) => [r.left - CLEAR - w, r.right + CLEAR])];
  const ys = [y, height - EDGE - h, ...all.flatMap((r) => [r.bottom + CLEAR, r.top - CLEAR - h])];
  // half a pixel short of CLEAR: a spot laid against an edge is not to fail by rounding
  const free = (px, py) => px >= EDGE && py >= EDGE && px + w <= width - EDGE && py + h <= height - EDGE && !over(all, px, py, CLEAR - 0.5);
  const far = (i, j) => Math.hypot(xs[i] - x, ys[j] - y);
  let best = null;
  xs.forEach((px, i) => ys.forEach((py, j) => { if (free(px, py) && (!best || far(i, j) < far(...best))) best = [i, j]; }));
  if (held && held[0] < xs.length && held[1] < ys.length && free(xs[held[0]], ys[held[1]]) && (!best || far(...held) <= far(...best) + KEEP)) best = held;
  if (!best && besides.length) return clearSpot([x, y], { w, h }, taken, { width, height }, held);
  return best ? { spot: [xs[best[0]], ys[best[1]]], held: best } : { spot: [x, y], held: null };
}
