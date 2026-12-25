// How much of a meal is left. A room pack's meal.order lists [t, food, left]: from the fraction t of the
// meal's segment on, that much of the food remains. A "step" is how many entries have been reached.

/** Seconds a change of one step waits for a bite before it is shown without one. */
export const LATEST = 60;

export const stepAt = (order, t) => order.filter(([from]) => t >= from).length;

/** What is left of each food at a step: a share of 1 for "level" and "cut", a number of pieces for "pieces". */
export function leftAt(foods, order, step) {
  const full = Object.fromEntries(Object.entries(foods).map(([name, f]) => [name, f.type === 'pieces' ? f.at.length : 1]));
  return order.slice(0, step).reduce((left, [, name, amount]) => ({ ...left, [name]: amount }), full);
}

const fraction = ({ start, end }, minute) => Math.min(1, Math.max(0, (minute - start) / (end - start)));

/**
 * The step on the table from one frame to the next.
 *   tick({ shown, live, planned, segment: { key, start, end }, minute, preview, bites, now })
 * live is what the character does, planned what the day plan has now, preview the minute previewed or
 * null, now in seconds. Gives the step to draw, or null while no food is out.
 */
export function makeServing(order) {
  let table = null;   // { step, key, preview, bites, since }
  const serve = (next) => { table = next; return next.step; };

  return {
    tick({ shown, live, planned, segment, minute, preview, bites, now }) {
      if (!shown) { table = null; return null; }
      const own = live === planned;
      const target = own ? stepAt(order, fraction(segment, minute)) : 0;
      const fresh = { step: target, key: own ? segment.key : null, preview, bites, since: null };
      if (!table) return serve(fresh);
      // past its segment, or a meal the plan does not have: what is on the table stays
      if (!own) return serve({ ...table, preview, bites });
      if (table.key !== segment.key || table.preview !== preview || target - table.step >= 2) return serve(fresh);
      if (target <= table.step) return serve({ ...table, bites, since: null });
      const since = table.since ?? now;
      const bitten = table.since !== null && bites > table.bites;
      if (bitten || now - since >= LATEST) return serve(fresh);
      return serve({ ...table, bites, since });
    },
  };
}
