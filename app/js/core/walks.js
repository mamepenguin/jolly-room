// The walk the character is invited on, on the page: asking for one, the time out, the coming home and what
// then stands on the shelf. outing.js draws a walk and keeps its record; director.js moves the character.
import { canCarry, drawTrip, findOf, outingLine, placeOf } from './outing.js';
import { offersOuting } from './actions.js';
import { bringFind, comingIn } from './bringing.js';

/**
 * @param {object} how
 *   packs: { room, character, behavior }, the behaviour pack having "outings"; record: makeOutingRecord();
 *   random: a source of the walk's own; way: how the walk's activity is done in this room, or undefined;
 *   director, room, camera, shelf (makeShelf, or null without one);
 *   page: { today(), live(), busy(), ctx(), current(), take(item, act, { instant }), drop(), finish(), render() }
 *     live: the page shows the present; busy: something is on that no walk is asked for in; current: the walk that is the user's action now, or null;
 *     take: makes a walk that action; drop: ends it without a word; finish: ends it and goes on to what is next
 */
export function makeWalks({ packs, record, random, way, director, room, camera, shelf, page }) {
  const config = packs.behavior.outings;
  // its own arrive and leave lines would push the walk's out of the bubble
  const act = way && { ...way, quiet: true };
  const carries = Boolean(shelf && room.find && packs.character.reach?.stand && canCarry(packs.behavior, packs.room));
  let returning = null;   // { find, prop } while coming home; find: what is in the hand, or null

  const status = () => record.status({ date: page.today(), now: Date.now() });
  const itemOf = (id) => {
    const place = placeOf(config, id);
    return { id: 'outing', kind: 'outing', place: id, label: `${place.label}へ散歩`, going: place.going };
  };
  const going = (item) => ({ ...item, label: item.going, asked: item.label });
  const offered = (asleep = false) => {
    const live = page.live();
    const out = live && Boolean(returning || page.busy() || page.current() || director.away || status().trip);
    return offersOuting({ config, ctx: page.ctx(), way: act, out, preview: !live, asleep });
  };

  // what was in the hand stands on the shelf
  const settle = () => {
    if (returning?.prop) shelf.adopt(returning.find, returning.prop);
    returning = null;
  };
  const arrived = () => { settle(); page.finish(); };

  function comeHome(trip) {
    const find = carries ? findOf(config, trip) : null, ctx = page.ctx(), from = act.place;
    const home = outingLine(config.home, ctx, random);
    let prop = null;
    if (find) {
      const brang = bringFind({ packs, room, director, camera, from, slot: shelf.slot, shape: find.shape, lines: [home, outingLine(find.back, ctx, random)], then: arrived });
      if (!brang) return;
      prop = brang.prop;
    } else if (!director.bring({ from: comingIn(packs, camera, from), lines: [home, trip.story], then: arrived })) return;
    returning = { find, prop };
    record.comeBack(page.today());
    page.render();
  }

  return {
    itemOf,
    offered,
    /** While the character is on the way in. */
    get returning() { return Boolean(returning); },
    /** Sets off on a walk asked for (itemOf); false when it cannot be asked for now. */
    start(item) {
      const place = placeOf(config, item.place);
      if (!place || !offered()) return false;
      const ctx = page.ctx();
      if (!record.depart(page.today(), drawTrip(config, { place: place.id, now: Date.now(), ctx, random, carry: carries }))) return false;
      page.take(going(item), act);
      director.sayText(outingLine(place.leave, ctx, random), { look: false });
      return true;
    },
    /** Gives the walk up: before the character is gone it stays; from out it comes back with nothing to tell. */
    cancel() {
      if (returning) return;
      record.cancel(page.today());
      if (director.away && director.bring({ from: comingIn(packs, camera, act.place), lines: [outingLine(config.home, page.ctx(), random)], then: arrived })) {
        returning = { find: null, prop: null };
        page.render();
        return;
      }
      page.finish();
    },
    /** Makes the page agree with the record and the time: when it opens, comes into view, leaves a preview, and on the way. */
    sync() {
      if (returning) {
        if (director.errand !== 'bring') arrived();
        return;
      }
      if (!page.live() || !act) return;
      const mine = page.current(), { phase, trip } = status();
      if (!mine) {
        if (!trip) return;
        page.take(going(itemOf(trip.place)), act, { instant: true });
      } else if (!trip) {
        page.drop();
        return;
      }
      if (phase === 'back' && director.away) comeHome(trip);
    },
    /** Another time is to be shown: what was on the way in is where it was going. The walk itself stays written down. */
    interrupt: settle,
    /** What the shelf holds of the walks, as makeShelf's show() takes it. */
    shelfView() {
      if (!carries) return { find: null, held: false };
      if (returning?.find) return { find: null, held: true };
      const { trip, shelf: kept } = status();
      if (page.current() && director.away && trip?.find) return { find: null, held: true };
      const find = findOf(config, kept);
      return { find, held: Boolean(find) };
    },
  };
}
